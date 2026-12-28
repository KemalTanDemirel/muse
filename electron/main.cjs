const {
  app, BrowserWindow, ipcMain, globalShortcut, protocol, dialog, Tray, Menu,
  nativeImage, screen, shell,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');
const { spawn, spawnSync } = require('child_process');

// Register custom schemes before app ready.
// "stream: true" + range requests are required for reliable seeking/streaming of local & offline files.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'offline-audio',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
  },
  {
    scheme: 'local-audio',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
  },
  {
    scheme: 'local-cover',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true, bypassCSP: true },
  },
]);

// Auto-updater - only available in packaged build with app-update.yml
let autoUpdater = null;
let updateState = { status: 'idle', version: null, progress: 0, error: null };

if (process.platform === 'win32') {
  try { app.setAppUserModelId('com.muse.app'); } catch {}
}

// Single instance lock - focus existing window instead of opening duplicates
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
}

let mainWindow = null;
let discordClient = null;
let tray = null;
let isQuitting = false;
let isMiniPlayer = false;
let prevBounds = null;
let thumbarPlaying = false;
let pendingOpenFiles = [];
// Use env var if provided, otherwise placeholder (RPC will be skipped gracefully)
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1215438888888888888';
const isPlaceholderDiscordId = DISCORD_CLIENT_ID === '1215438888888888888';

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.mp4', '.webm']);
const UNSUPPORTED_LOCAL_EXTS = new Set(['.wma', '.ape', '.aiff', '.aif', '.wv', '.mpc', '.mka', '.dsf', '.dff', '.m4b', '.alac']);
const ALL_LOCAL_EXTS = new Set([...AUDIO_EXTS, ...UNSUPPORTED_LOCAL_EXTS]);
const OFFLINE_AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.wma', '.mp4', '.webm', '.audio']);
const MAX_DOWNLOAD_BYTES = 300 * 1024 * 1024;
const WINDOWS_RESERVED_NAMES = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp', '.gif']);
const COVER_FILE_NAMES = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.jpeg', 'folder.png', 'front.jpg', 'front.png', 'album.jpg', 'albumart.jpg'];

function setupDiscordRPC() {
  if (isPlaceholderDiscordId) {
    console.log('Discord RPC skipped: placeholder Client ID (set DISCORD_CLIENT_ID env)');
    return;
  }
  try {
    const DiscordRPC = require('discord-rpc');
    DiscordRPC.register(DISCORD_CLIENT_ID);
    discordClient = new DiscordRPC.Client({ transport: 'ipc' });

    discordClient.on('ready', () => {
      console.log('Discord RPC connected successfully');
    });

    discordClient.login({ clientId: DISCORD_CLIENT_ID }).catch(err => {
      console.log('Discord RPC ignored (Discord may not be running):', err.message);
    });
  } catch (e) {
    console.log('Discord RPC initialization skipped:', e.message);
  }
}

function updateDiscordActivity(data) {
  if (!discordClient || !discordClient.user) return;
  try {
    if (!data || !data.title) {
      Promise.resolve(discordClient.clearActivity()).catch(() => {});
      return;
    }

    const activity = {
      details: `${data.title}`,
      state: `by ${data.artist || 'Unknown Artist'}`,
      largeImageKey: data.coverUrl || 'spotify_logo',
      largeImageText: data.album || 'Muse',
      smallImageKey: data.isPlaying ? 'play_icon' : 'pause_icon',
      smallImageText: data.isPlaying ? 'Çalıyor' : 'Duraklatıldı',
      instance: false,
    };

    if (data.isPlaying && data.duration && data.position !== undefined) {
      const now = Math.floor(Date.now() / 1000);
      const remaining = Math.max(0, data.duration - data.position);
      activity.startTimestamp = now - Math.floor(data.position);
      activity.endTimestamp = now + Math.floor(remaining);
    }

    discordClient.setActivity(activity).catch(() => {});
  } catch (err) {
    console.error('Error updating Discord activity:', err);
  }
}

function getOfflineDir() {
  const offlineDir = path.join(app.getPath('userData'), 'offline_music');
  if (!fs.existsSync(offlineDir)) {
    fs.mkdirSync(offlineDir, { recursive: true });
  }
  return offlineDir;
}

function getOfflineMetadataPath() {
  return path.join(getOfflineDir(), 'metadata.json');
}

function readOfflineMetadata() {
  const metaPath = getOfflineMetadataPath();
  if (fs.existsSync(metaPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (e) {
      return {};
    }
  }
  return {};
}

function saveOfflineMetadata(meta) {
  fs.writeFileSync(getOfflineMetadataPath(), JSON.stringify(meta, null, 2), 'utf8');
}

function isLegacyTrackId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9-_]{4,64}$/.test(id);
}

function isValidTrackId(id) {
  if (typeof id !== 'string' || !id) return false;
  if (isLegacyTrackId(id)) return true;
  // Online sources (v1.7): "archive:<identifier>:<file...>" or "audius:<id>".
  // File names may contain '/', '?', '..', etc.; ids are never used as paths
  // (offline files use a sanitized name + hash), only as map keys.
  if (id.length > 500) return false;
  if (!/^(archive|audius):.+$/.test(id)) return false;
  if (/[\x00-\x1f\x7f]/.test(id)) return false;
  return true;
}

function sanitizeFileName(name) {
  let out = String(name || '')
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, '');
  if (out.length > 120) out = out.slice(0, 120).replace(/[.\s]+$/g, '');
  if (out && WINDOWS_RESERVED_NAMES.test(out)) out = `${out}_`;
  return out;
}

function onlineIdHash(trackId) {
  return crypto.createHash('sha1').update(String(trackId)).digest('hex').slice(0, 10);
}

// File-name base for an offline track. Legacy Jellyfin ids keep using the id itself;
// online ids (containing ':' or spaces) get a readable sanitized name + short hash.
function offlineFileBase(trackId, track) {
  const raw = String(trackId);
  if (isLegacyTrackId(raw)) return raw;
  const hash = onlineIdHash(raw);
  let nice = '';
  if (track && (track.artist || track.title)) {
    nice = sanitizeFileName(`${track.artist || ''} - ${track.title || ''}`.replace(/^[\s-]+/, ''));
  }
  return `${nice || 'track'}_${hash}`;
}

function isLoopbackHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '');
  return host === 'localhost' || host.endsWith('.localhost') || host === '127.0.0.1' || host === '::1' || host === '0.0.0.0' || /^127\./.test(host);
}

function isInsideDir(filePath, dir) {
  const rel = path.relative(path.resolve(dir), path.resolve(filePath));
  return !!rel && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function getIconPath() {
  // In packaged app, icon is in extraResources -> process.resourcesPath
  if (app.isPackaged) {
    const resPath = path.join(process.resourcesPath, 'icon_v2.ico');
    if (fs.existsSync(resPath)) return resPath;
    const asarPath = path.join(process.resourcesPath, 'app.asar', 'icon_v2.ico');
    if (fs.existsSync(asarPath)) return asarPath;
  }
  const candidates = [
    path.join(__dirname, '../icon_v2.ico'),
    path.join(__dirname, '../build/icon.ico'),
    path.join(__dirname, '../assets/icon.ico'),
    path.join(process.cwd(), 'icon_v2.ico'),
  ];
  for (const p of candidates) if (fs.existsSync(p)) return p;
  return null;
}

/* ==========================================================================
   Window state persistence
   ========================================================================== */

function getWindowStatePath() {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function loadWindowState() {
  const defaults = { width: 1280, height: 820, isMaximized: false };
  try {
    const p = getWindowStatePath();
    if (!fs.existsSync(p)) return defaults;
    const saved = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (!saved || typeof saved !== 'object') return defaults;
    const state = {
      width: Math.max(900, Number(saved.width) || defaults.width),
      height: Math.max(600, Number(saved.height) || defaults.height),
      isMaximized: !!saved.isMaximized,
    };
    if (Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      // Ensure the window is visible on at least one display
      const displays = screen.getAllDisplays();
      const visible = displays.some(d => {
        const b = d.workArea;
        return saved.x < b.x + b.width - 80 && saved.x + state.width > b.x + 80 &&
          saved.y < b.y + b.height - 60 && saved.y + state.height > b.y + 40;
      });
      if (visible) {
        state.x = Math.round(saved.x);
        state.y = Math.round(saved.y);
      }
    }
    return state;
  } catch {
    return defaults;
  }
}

let saveWindowStateTimer = null;
function saveWindowState() {
  if (!mainWindow || mainWindow.isDestroyed() || isMiniPlayer) return;
  try {
    const bounds = mainWindow.getNormalBounds();
    const data = {
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      isMaximized: mainWindow.isMaximized(),
    };
    fs.writeFileSync(getWindowStatePath(), JSON.stringify(data, null, 2), 'utf8');
  } catch {}
}

function scheduleWindowStateSave() {
  if (saveWindowStateTimer) clearTimeout(saveWindowStateTimer);
  saveWindowStateTimer = setTimeout(saveWindowState, 400);
}

/* ==========================================================================
   Tray / Mini player / Thumbnail toolbar
   ========================================================================== */

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Muse - Göster', click: () => { showMainWindow(); } },
    { type: 'separator' },
    { label: 'Oynat/Duraklat', click: () => mainWindow?.webContents.send('media-key-pressed', 'play-pause') },
    { label: 'Sonraki', click: () => mainWindow?.webContents.send('media-key-pressed', 'next') },
    { label: 'Önceki', click: () => mainWindow?.webContents.send('media-key-pressed', 'prev') },
    { type: 'separator' },
    { label: 'Mini Player', type: 'checkbox', checked: isMiniPlayer, click: (item) => toggleMiniPlayer(item.checked) },
    { type: 'separator' },
    { label: 'Çıkış', click: () => { isQuitting = true; app.quit(); } },
  ]);
}

function refreshTrayMenu() {
  if (tray) {
    try { tray.setContextMenu(buildTrayMenu()); } catch {}
  }
}

function createTray() {
  if (tray) return;
  try {
    const iconPath = getIconPath();
    const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setToolTip('Muse - Müzik Player');
    refreshTrayMenu();
    tray.on('double-click', () => { showMainWindow(); });
    tray.on('click', () => { if (mainWindow?.isVisible()) mainWindow?.hide(); else showMainWindow(); });
  } catch (e) {
    console.log('Tray creation failed:', e.message);
  }
}

function showMainWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateThumbarButtons(playing) {
  if (!mainWindow || mainWindow.isDestroyed() || process.platform !== 'win32') return;
  thumbarPlaying = !!playing;
  try {
    const iconPath = getIconPath();
    let icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    if (!icon.isEmpty()) icon = icon.resize({ width: 16, height: 16 });
    const sendKey = (key) => () => mainWindow?.webContents.send('media-key-pressed', key);
    const buttons = [
      { tooltip: 'Önceki', icon, click: sendKey('prev') },
      { tooltip: thumbarPlaying ? 'Duraklat' : 'Çal', icon, click: sendKey('play-pause') },
      { tooltip: 'Sonraki', icon, click: sendKey('next') },
    ];
    mainWindow.setThumbarButtons(buttons);
  } catch (e) {
    // Ignore - not all Windows versions support thumbnail toolbars
  }
}

function toggleMiniPlayer(enable) {
  if (!mainWindow) return;
  const next = typeof enable === 'boolean' ? enable : !isMiniPlayer;
  if (next === isMiniPlayer) {
    refreshTrayMenu();
    mainWindow.webContents.send('mini-player-toggled', isMiniPlayer);
    return;
  }
  isMiniPlayer = next;
  if (isMiniPlayer) {
    saveWindowState();
    prevBounds = mainWindow.getBounds();
    mainWindow.unmaximize();
    mainWindow.setMinimumSize(360, 180);
    mainWindow.setSize(380, 200, true);
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setVisibleOnAllWorkspaces(false);
    mainWindow.setMinimumSize(900, 600);
    if (prevBounds) mainWindow.setBounds(prevBounds, true);
    else mainWindow.setSize(1280, 820, true);
    mainWindow.show();
    mainWindow.focus();
  }
  refreshTrayMenu();
  mainWindow.webContents.send('mini-player-toggled', isMiniPlayer);
}

function registerGlobalShortcuts() {
  try {
    globalShortcut.register('MediaPlayPause', () => {
      mainWindow?.webContents.send('media-key-pressed', 'play-pause');
    });
    globalShortcut.register('MediaNextTrack', () => {
      mainWindow?.webContents.send('media-key-pressed', 'next');
    });
    globalShortcut.register('MediaPreviousTrack', () => {
      mainWindow?.webContents.send('media-key-pressed', 'prev');
    });
    globalShortcut.register('MediaStop', () => {
      mainWindow?.webContents.send('media-key-pressed', 'stop');
    });
  } catch (err) {
    console.log('Global shortcut info:', err.message);
  }
}

function extractFileArgs(argv) {
  const out = [];
  for (const arg of argv || []) {
    if (!arg || arg.startsWith('-')) continue;
    if (arg === '.' || arg === process.execPath) continue;
    try {
      if (!fs.existsSync(arg)) continue;
      const stat = fs.statSync(arg);
      if (stat.isFile() && ALL_LOCAL_EXTS.has(path.extname(arg).toLowerCase())) out.push(path.resolve(arg));
    } catch {}
  }
  return out;
}

/* ==========================================================================
   Main window
   ========================================================================== */

function createWindow() {
  const iconPath = getIconPath();
  const ws = loadWindowState();
  mainWindow = new BrowserWindow({
    width: ws.width,
    height: ws.height,
    x: ws.x,
    y: ws.y,
    minWidth: isMiniPlayer ? 360 : 900,
    minHeight: isMiniPlayer ? 180 : 600,
    frame: false,
    backgroundColor: '#121212',
    alwaysOnTop: isMiniPlayer,
    icon: iconPath || undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      // webSecurity disabled to allow local Jellyfin IPs (http://192.168.x.x:8096) without CORS.
      webSecurity: false,
    },
    title: 'Muse',
  });

  if (ws.isMaximized) {
    try { mainWindow.maximize(); } catch {}
  }

  const isDev = process.env.NODE_ENV !== 'production' && !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try {
      mainWindow.webContents.send('update-status', { ...updateState, currentVersion: app.getVersion() });
      if (pendingOpenFiles.length > 0) {
        const files = pendingOpenFiles.splice(0);
        mainWindow.webContents.send('open-files', files);
      }
    } catch {}
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window-maximize-changed', true);
    scheduleWindowStateSave();
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window-maximize-changed', false);
    scheduleWindowStateSave();
  });
  mainWindow.on('resize', scheduleWindowStateSave);
  mainWindow.on('move', scheduleWindowStateSave);
  mainWindow.on('close', (e) => {
    if (isQuitting) {
      saveWindowState();
      return;
    }
    e.preventDefault();
    saveWindowState();
    if (isMiniPlayer) toggleMiniPlayer(false);
    mainWindow.hide();
    return false;
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.once('ready-to-show', () => {
    updateThumbarButtons(thumbarPlaying);
  });
}

function broadcastUpdateState(patch) {
  updateState = { ...updateState, ...patch };
  if (mainWindow && !mainWindow.isDestroyed()) {
    try { mainWindow.webContents.send('update-status', { ...updateState, currentVersion: app.getVersion() }); } catch {}
  }
}

function setupAutoUpdater() {
  if (!app.isPackaged) {
    updateState = { status: 'dev-mode', version: null, progress: 0, error: null };
    return;
  }
  try {
    const updater = require('electron-updater');
    autoUpdater = updater.autoUpdater;
    const log = require('electron-log');
    autoUpdater.logger = log;
    autoUpdater.logger.transports.file.level = 'info';
    autoUpdater.autoDownload = true;
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.allowPrerelease = false;
    autoUpdater.disableWebInstaller = true;

    // app-update.yml is generated by electron-builder for NSIS builds.
    const updateConfigPath = path.join(process.resourcesPath, 'app-update.yml');
    if (!fs.existsSync(updateConfigPath)) {
      console.log('AutoUpdater: app-update.yml not found (unpacked build) - auto-update disabled');
      autoUpdater = null;
      updateState = { status: 'unavailable', version: null, progress: 0, error: null };
      return;
    }
  } catch (e) {
    console.log('autoUpdater not available:', e.message);
    autoUpdater = null;
    updateState = { status: 'unavailable', version: null, progress: 0, error: null };
    return;
  }

  autoUpdater.on('checking-for-update', () => {
    broadcastUpdateState({ status: 'checking', error: null });
  });
  autoUpdater.on('update-available', (info) => {
    console.log('Update available:', info?.version);
    broadcastUpdateState({ status: 'available', version: info?.version || null, progress: 0, error: null });
  });
  autoUpdater.on('update-not-available', (info) => {
    if (updateState.status === 'downloaded' || updateState.status === 'downloading') return;
    broadcastUpdateState({ status: 'not-available', version: info?.version || app.getVersion(), progress: 0, error: null });
  });
  autoUpdater.on('download-progress', (p) => {
    broadcastUpdateState({ status: 'downloading', progress: Math.round(p?.percent || 0), error: null });
  });
  autoUpdater.on('update-downloaded', (info) => {
    console.log('Update downloaded:', info?.version);
    broadcastUpdateState({ status: 'downloaded', version: info?.version || null, progress: 100, error: null });
  });
  autoUpdater.on('error', (err) => {
    console.log('AutoUpdater error:', err?.message || err);
    broadcastUpdateState({ status: 'error', error: String(err?.message || err) });
  });

  const check = () => {
    if (!autoUpdater) return;
    if (updateState.status === 'downloading' || updateState.status === 'downloaded' || updateState.status === 'checking') return;
    autoUpdater.checkForUpdates().catch((err) => {
      broadcastUpdateState({ status: 'error', error: String(err?.message || err) });
    });
  };

  // Check 4s after launch, then every 30 minutes
  setTimeout(check, 4000);
  setInterval(check, 30 * 60 * 1000);
}

/* ==========================================================================
   Audio / cover custom protocol handlers
   ========================================================================== */

function getMimeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.opus': 'audio/opus', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac',
    '.wma': 'audio/x-ms-wma', '.webm': 'audio/webm', '.audio': 'audio/mpeg',
    '.aiff': 'audio/aiff', '.aif': 'audio/aiff', '.wv': 'audio/wavpack', '.mka': 'audio/x-matroska',
  };
  return map[ext] || 'audio/mpeg';
}

function serveAudioFile(filePath, request) {
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  if (!stat.isFile()) return new Response('Not found', { status: 404 });

  const mime = getMimeForFile(filePath);
  const total = stat.size;
  const baseHeaders = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  };
  const rangeHeader = request.headers?.get?.('range');
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match && (match[1] || match[2])) {
      let start = match[1] ? parseInt(match[1], 10) : NaN;
      let end = match[2] ? parseInt(match[2], 10) : NaN;
      if (Number.isNaN(start)) {
        const suffix = end;
        start = Math.max(0, total - suffix);
        end = total - 1;
      } else if (Number.isNaN(end) || end >= total) {
        end = total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
      }
      try {
        const nodeStream = fs.createReadStream(filePath, { start, end });
        return new Response(Readable.toWeb(nodeStream), {
          status: 206,
          headers: {
            ...baseHeaders,
            'Content-Length': String(end - start + 1),
            'Content-Range': `bytes ${start}-${end}/${total}`,
          },
        });
      } catch {
        return new Response('Read error', { status: 500 });
      }
    }
  }
  try {
    const nodeStream = fs.createReadStream(filePath);
    return new Response(Readable.toWeb(nodeStream), {
      status: 200,
      headers: { ...baseHeaders, 'Content-Length': String(total) },
    });
  } catch {
    return new Response('Read error', { status: 500 });
  }
}

function getCoversDir() {
  const dir = path.join(app.getPath('userData'), 'local_covers');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getImageMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  if (ext === '.bmp') return 'image/bmp';
  return 'image/jpeg';
}

function serveImageFile(filePath) {
  try {
    if (!filePath || !fs.existsSync(filePath)) return new Response('Not found', { status: 404 });
    const data = fs.readFileSync(filePath);
    return new Response(data, {
      status: 200,
      headers: {
        'Content-Type': getImageMime(filePath),
        'Cache-Control': 'public, max-age=86400',
        'Content-Length': String(data.length),
        'Access-Control-Allow-Origin': '*',
      },
    });
  } catch {
    return new Response('Read error', { status: 500 });
  }
}

function findOfflineFile(trackId) {
  const dir = getOfflineDir();
  const meta = readOfflineMetadata();
  const lowerId = String(trackId).toLowerCase();
  const entry = meta[trackId] || Object.values(meta).find(m => String(m?.id || '').toLowerCase() === lowerId);
  if (entry?.localPath && fs.existsSync(entry.localPath) && isInsideDir(entry.localPath, dir)) {
    return entry.localPath;
  }
  try {
    const files = fs.readdirSync(dir);
    if (isLegacyTrackId(trackId)) {
      const lower = String(trackId).toLowerCase();
      const match = files.find(f => f.toLowerCase().startsWith(lower + '.'));
      if (match) return path.join(dir, match);
    } else {
      const suffix = `_${onlineIdHash(trackId)}.`;
      const match = files.find(f => f.toLowerCase().includes(suffix));
      if (match) return path.join(dir, match);
    }
  } catch {}
  if (isLegacyTrackId(trackId)) {
    const legacy = path.join(dir, `${trackId}.audio`);
    if (fs.existsSync(legacy)) return legacy;
  }
  return null;
}

function extFromContentType(contentType) {
  const clean = (contentType || '').split(';')[0].trim().toLowerCase();
  if (!clean) return null;
  if (['application/octet-stream', 'binary/octet-stream', 'application/force-download', 'application/download', 'application/x-download'].includes(clean)) {
    return null;
  }
  const extMap = {
    'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/flac': '.flac', 'audio/x-flac': '.flac',
    'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/wave': '.wav', 'audio/vnd.wave': '.wav',
    'audio/ogg': '.ogg', 'audio/opus': '.opus', 'audio/aac': '.aac', 'audio/mp4': '.m4a',
    'audio/x-m4a': '.m4a', 'audio/m4a': '.m4a', 'audio/x-ms-wma': '.wma', 'audio/webm': '.webm',
  };
  for (const [mime, ext] of Object.entries(extMap)) {
    if (clean === mime || clean.includes(mime)) return ext;
  }
  return null;
}

function sniffAudioExt(buffer) {
  if (!buffer || buffer.length < 12) return null;
  const ascii = (start, end) => buffer.slice(start, end).toString('latin1');
  if (ascii(0, 4) === 'fLaC') return '.flac';
  if (ascii(0, 3) === 'ID3') return '.mp3';
  if (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0) {
    if ((buffer[1] & 0xf6) === 0xf0) return '.aac';
    return '.mp3';
  }
  if (ascii(0, 4) === 'OggS') {
    const head = buffer.slice(0, 64).toString('latin1');
    return head.includes('OpusHead') ? '.opus' : '.ogg';
  }
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WAVE') return '.wav';
  if (ascii(4, 8) === 'ftyp') return '.m4a';
  if (buffer[0] === 0x30 && buffer[1] === 0x26 && buffer[2] === 0xb2 && buffer[3] === 0x75) return '.wma';
  if (ascii(0, 4) === '\x1a\x45\xdf\xa3') return '.webm';
  return null;
}

function extFromContainer(container) {
  if (!container) return null;
  const first = String(container).split(',')[0].trim().toLowerCase();
  const map = {
    mp3: '.mp3', mpeg: '.mp3', flac: '.flac', wav: '.wav', wave: '.wav', ogg: '.ogg', oga: '.ogg',
    opus: '.opus', m4a: '.m4a', mp4: '.m4a', aac: '.aac', wma: '.wma', webm: '.webm',
  };
  return map[first] || null;
}

/* ==========================================================================
   Local folder support: cache, metadata, covers, CUE, incremental scan, watch
   ========================================================================== */

let localFolderPath; // undefined = not loaded from disk yet
let localWatcher = null;
let localWatchTimer = null;
let localWatchSender = null;
let folderCoverCache = new Map();
let mmPromise = null;

function getMusicMetadata() {
  if (!mmPromise) mmPromise = import('music-metadata');
  return mmPromise;
}

function getLocalFolderConfigPath() {
  return path.join(app.getPath('userData'), 'local-folder.json');
}

function getLocalLibraryCachePath() {
  return path.join(app.getPath('userData'), 'local-library.json');
}

function loadLocalFolderPath() {
  if (localFolderPath !== undefined) {
    return localFolderPath && fs.existsSync(localFolderPath) ? localFolderPath : null;
  }
  localFolderPath = null;
  try {
    const cfgPath = getLocalFolderConfigPath();
    if (fs.existsSync(cfgPath)) {
      const data = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
      if (data?.folderPath && fs.existsSync(data.folderPath)) {
        localFolderPath = data.folderPath;
      }
    }
  } catch {}
  return localFolderPath;
}

function saveLocalFolderPath(folderPath) {
  localFolderPath = folderPath;
  try {
    fs.writeFileSync(getLocalFolderConfigPath(), JSON.stringify({ folderPath }, null, 2), 'utf8');
  } catch {}
  if (folderPath) watchLocalFolder(folderPath);
  else stopLocalWatcher();
}

function stopLocalWatcher() {
  if (localWatcher) {
    try { localWatcher.close(); } catch {}
    localWatcher = null;
  }
  if (localWatchTimer) {
    clearTimeout(localWatchTimer);
    localWatchTimer = null;
  }
}

function watchLocalFolder(folderPath) {
  stopLocalWatcher();
  if (!folderPath || !fs.existsSync(folderPath)) return;
  try {
    const watcher = fs.watch(folderPath, { recursive: true }, (_eventType, filename) => {
      const name = String(filename || '').toLowerCase();
      // Ignore temporary / hidden files and cover cache noise
      if (name && (/\.tmp$/.test(name) || /(^|[\\/])\._/.test(name))) return;
      if (localWatchTimer) clearTimeout(localWatchTimer);
      localWatchTimer = setTimeout(() => {
        localWatchTimer = null;
        if (localWatchSender && !localWatchSender.isDestroyed()) {
          try { localWatchSender.send('local-library-changed', { folder: folderPath }); } catch {}
        }
      }, 1500);
    });
    watcher.on('error', () => {});
    localWatcher = watcher;
  } catch (e) {
    console.log('Local folder watch unavailable:', e.message);
  }
}

function readLocalLibraryCache() {
  try {
    const p = getLocalLibraryCachePath();
    if (!fs.existsSync(p)) return null;
    const data = JSON.parse(fs.readFileSync(p, 'utf8'));
    if (data && typeof data === 'object' && data.entries) return data;
  } catch {}
  return null;
}

function writeLocalLibraryCache(cache) {
  try {
    const p = getLocalLibraryCachePath();
    const tmp = `${p}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(cache), 'utf8');
    fs.renameSync(tmp, p);
  } catch (e) {
    console.log('Local cache write failed:', e.message);
  }
}

function getCachedLocalTracks() {
  const cache = readLocalLibraryCache();
  if (!cache) return [];
  const tracks = [];
  for (const entry of Object.values(cache.entries || {})) {
    for (const t of entry.tracks || []) {
      if (t && t.isLocal && t.localPath && fs.existsSync(t.localPath)) tracks.push(t);
    }
  }
  return sortLocalTracks(tracks);
}

function sortLocalTracks(tracks) {
  const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
  return [...tracks].sort((a, b) => {
    const albumA = a.albumArtist || a.artist || '';
    const albumB = b.albumArtist || b.artist || '';
    return (
      collator.compare(albumA, albumB) ||
      collator.compare(a.album || '', b.album || '') ||
      (a.discNumber || 1) - (b.discNumber || 1) ||
      (a.trackNumber || 1) - (b.trackNumber || 1) ||
      collator.compare(a.title || '', b.title || '')
    );
  });
}

function getFolderCover(dir) {
  if (folderCoverCache.has(dir)) return folderCoverCache.get(dir);
  let found = null;
  try {
    const entries = fs.readdirSync(dir);
    const lowerMap = new Map(entries.map(e => [e.toLowerCase(), e]));
    for (const candidate of COVER_FILE_NAMES) {
      const actual = lowerMap.get(candidate);
      if (actual) {
        const full = path.join(dir, actual);
        try {
          if (fs.statSync(full).isFile()) { found = full; break; }
        } catch {}
      }
    }
  } catch {}
  folderCoverCache.set(dir, found);
  return found;
}

function saveEmbeddedCover(picture) {
  try {
    if (!picture?.data) return null;
    const data = Buffer.isBuffer(picture.data) ? picture.data : Buffer.from(picture.data);
    if (data.length < 32 || data.length > 25 * 1024 * 1024) return null;
    let ext = '.jpg';
    const fmt = String(picture.format || '').toLowerCase();
    if (fmt.includes('png')) ext = '.png';
    else if (fmt.includes('webp')) ext = '.webp';
    else if (fmt.includes('gif')) ext = '.gif';
    else if (data[0] === 0x89 && data[1] === 0x50) ext = '.png';
    else if (data.slice(8, 12).toString('latin1') === 'WEBP') ext = '.webp';
    const hash = crypto.createHash('sha1').update(data).digest('hex').slice(0, 32);
    const fileName = `${hash}${ext}`;
    const full = path.join(getCoversDir(), fileName);
    if (!fs.existsSync(full)) fs.writeFileSync(full, data);
    return `local-cover://cover/${fileName}`;
  } catch {
    return null;
  }
}

function makeLocalCoverUrl(filePath) {
  if (!filePath) return null;
  return `local-cover://file/${Buffer.from(filePath, 'utf8').toString('base64url')}`;
}

function stripExtName(name) {
  const ext = path.extname(name);
  let base = ext ? name.slice(0, -ext.length) : name;
  base = base.replace(/^\d{1,3}[\s._-]+/, '').trim() || base;
  return base;
}

function guessFromFilename(filePath) {
  const dir = path.dirname(filePath);
  const base = stripExtName(path.basename(filePath));
  let artist = 'Bilinmeyen Sanatçı';
  let title = base;
  if (base.includes(' - ')) {
    const parts = base.split(' - ');
    artist = parts[0].trim() || artist;
    title = parts.slice(1).join(' - ').trim() || title;
  }
  return { artist, title, album: path.basename(dir) || 'Yerel Albüm' };
}

function extractLyricsText(common, filePath) {
  const dir = path.dirname(filePath);
  const base = path.basename(filePath, path.extname(filePath));
  const lrcPath = path.join(dir, `${base}.lrc`);
  try {
    if (fs.existsSync(lrcPath)) {
      const st = fs.statSync(lrcPath);
      if (st.size > 0 && st.size < 512 * 1024) return fs.readFileSync(lrcPath, 'utf8');
    }
  } catch {}
  const entries = Array.isArray(common?.lyrics) ? common.lyrics : [];
  for (const entry of entries) {
    if (!entry) continue;
    if (typeof entry === 'string') return entry;
    if (entry.syncText && entry.syncText.length > 0) {
      const fmtTime = (ts) => {
        const sec = Math.max(0, Number(ts) || 0) / 1000;
        const m = Math.floor(sec / 60);
        const s = Math.floor(sec % 60);
        const cs = Math.floor((sec - Math.floor(sec)) * 100);
        return `[${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}]`;
      };
      return entry.syncText.map(l => `${fmtTime(l.timestamp)}${l.text || ''}`).join('\n');
    }
    if (entry.text) return entry.text;
  }
  return null;
}

function extFromPicture(picture) {
  const fmt = String(picture?.format || '').toLowerCase();
  if (fmt.includes('png')) return '.png';
  if (fmt.includes('webp')) return '.webp';
  return '.jpg';
}

async function parseLocalTrack(filePath, options = {}) {
  const ext = path.extname(filePath).toLowerCase();
  const supported = AUDIO_EXTS.has(ext);
  const guessed = guessFromFilename(filePath);
  let common = {};
  let format = {};
  let stat;
  try { stat = fs.statSync(filePath); } catch { return null; }

  try {
    const mm = await getMusicMetadata();
    const meta = await mm.parseFile(filePath, { duration: true });
    common = meta.common || {};
    format = meta.format || {};
  } catch (e) {
    // Unsupported/corrupt tags - still expose the file using filename fallback
  }

  const title = (common.title || '').trim() || guessed.title;
  const artist = (common.artist || '').trim() || guessed.artist;
  const albumArtist = (common.albumArtist || '').trim() || artist;
  const album = (common.album || '').trim() || guessed.album;
  let imageUrl = null;
  const pictures = Array.isArray(common.picture) ? common.picture : [];
  if (pictures.length > 0) {
    // Prefer front cover picture type "Cover (front)" if present
    const front = pictures.find(p => /front/i.test(String(p?.type || ''))) || pictures[0];
    imageUrl = saveEmbeddedCover(front);
  }
  if (!imageUrl) {
    const folderCover = getFolderCover(path.dirname(filePath));
    if (folderCover) imageUrl = makeLocalCoverUrl(folderCover);
  }

  const genres = Array.isArray(common.genres) && common.genres.length > 0
    ? common.genres
    : (Array.isArray(common.genre) && common.genre.length > 0
      ? common.genre
      : (typeof common.genre === 'string' && common.genre ? [common.genre] : []));

  const year = Number(common.year) || Number(String(common.date || '').slice(0, 4)) || 0;
  const hash = crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 24);
  const streamUrl = `local-audio://track/${Buffer.from(filePath, 'utf8').toString('base64url')}`;
  const duration = Number(format.duration) || 0;

  // ReplayGain metadata
  const rgTrack = common.replayGainTrackGain?.dB ?? null;
  const rgTrackPeak = common.replayGainTrackPeak?.ratio ?? null;
  const rgAlbum = common.replayGainAlbumGain?.dB ?? null;

  return {
    id: `local-${hash}`,
    title,
    artist,
    artistId: '',
    albumArtist,
    album,
    albumId: '',
    duration: Math.round(duration),
    durationExact: duration,
    genres,
    genre: genres[0] || '',
    year,
    trackNumber: common.trackNumber || Number(common.track?.no) || 1,
    discNumber: common.discNumber || Number(common.disk?.no) || 1,
    composer: (common.composer || []).join?.(', ') || common.composer || '',
    comment: Array.isArray(common.comment) ? common.comment[0]?.text || '' : '',
    bpm: Number(common.bpm) || 0,
    bitrate: Number(format.bitrate) || 0,
    sampleRate: Number(format.sampleRate) || 0,
    codec: format.codec || format.container || ext.replace('.', '').toUpperCase(),
    container: format.container || ext.replace('.', ''),
    replayGainTrackGain: rgTrack,
    replayGainTrackPeak: rgTrackPeak,
    replayGainAlbumGain: rgAlbum,
    lyrics: extractLyricsText(common, filePath),
    streamUrl,
    fallbackUrl: streamUrl,
    imageUrl,
    isLocal: true,
    localPath: filePath,
    relativePath: options.rootDir ? path.relative(options.rootDir, filePath) : path.basename(filePath),
    fileSize: stat.size,
    mtimeMs: stat.mtimeMs,
    addedAt: stat.birthtimeMs || stat.mtimeMs || Date.now(),
    supported,
    unsupported: !supported,
    imageVersion: 1,
  };
}

/* -------------------------------- CUE sheets ------------------------------ */

function parseCueTime(str) {
  const m = /^(\d+):(\d{2}):(\d{2})/.exec(String(str || '').trim());
  if (!m) return null;
  return parseInt(m[1], 10) * 60 + parseInt(m[2], 10) + parseInt(m[3], 10) / 75;
}

function parseCueSheet(text) {
  const lines = String(text || '').split(/\r?\n/);
  let sheetTitle = '';
  let sheetPerformer = '';
  let currentFile = null;
  let currentTrack = null;
  const tracks = [];
  const pushTrack = () => {
    if (currentTrack) tracks.push(currentTrack);
    currentTrack = null;
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('REM ')) continue;
    const fileMatch = /^FILE\s+"?([^"]+)"?\s+\S+/i.exec(line);
    if (fileMatch) {
      pushTrack();
      currentFile = fileMatch[1].trim();
      continue;
    }
    const trackMatch = /^TRACK\s+(\d+)\s+AUDIO/i.exec(line);
    if (trackMatch) {
      pushTrack();
      currentTrack = {
        file: currentFile,
        no: parseInt(trackMatch[1], 10),
        title: '',
        performer: '',
        start: null,
      };
      continue;
    }
    const titleMatch = /^TITLE\s+"?([^"]*)"?/i.exec(line);
    if (titleMatch) {
      if (currentTrack) currentTrack.title = titleMatch[1].trim();
      else sheetTitle = titleMatch[1].trim();
      continue;
    }
    const performerMatch = /^PERFORMER\s+"?([^"]*)"?/i.exec(line);
    if (performerMatch) {
      if (currentTrack) currentTrack.performer = performerMatch[1].trim();
      else sheetPerformer = performerMatch[1].trim();
      continue;
    }
    const indexMatch = /^INDEX\s+(\d+)\s+(\d+:\d{2}:\d{2})/i.exec(line);
    if (indexMatch && currentTrack && parseInt(indexMatch[1], 10) === 1) {
      currentTrack.start = parseCueTime(indexMatch[2]);
    }
  }
  pushTrack();
  return { title: sheetTitle, performer: sheetPerformer, tracks: tracks.filter(t => t.file && t.start !== null), files: [...new Set(tracks.map(t => t.file).filter(Boolean))] };
}

async function buildCueTracks(filePath, cueInfo, baseTrack) {
  const dir = path.dirname(filePath);
  let baseDuration = baseTrack?.durationExact || baseTrack?.duration || 0;
  if (!baseDuration) {
    try {
      const mm = await getMusicMetadata();
      const meta = await mm.parseFile(filePath, { duration: true });
      baseDuration = Number(meta.format?.duration) || 0;
    } catch {}
  }
  const entries = cueInfo.tracks;
  const result = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const start = entry.start;
    const nextStart = i + 1 < entries.length ? entries[i + 1].start : null;
    const end = nextStart !== null && nextStart > start ? nextStart : (baseDuration > start ? baseDuration : start + 180);
    const hash = crypto.createHash('sha1').update(`${filePath}#cue-${entry.no}`).digest('hex').slice(0, 24);
    const base = baseTrack || {};
    result.push({
      ...base,
      id: `local-${hash}`,
      title: entry.title || `Parça ${entry.no}`,
      artist: entry.performer || cueInfo.performer || base.artist || 'Bilinmeyen Sanatçı',
      albumArtist: cueInfo.performer || base.albumArtist || entry.performer || base.artist || 'Bilinmeyen Sanatçı',
      album: cueInfo.title || base.album || path.basename(dir),
      trackNumber: entry.no,
      discNumber: base.discNumber || 1,
      duration: Math.max(1, Math.round(end - start)),
      durationExact: Math.max(0, end - start),
      cueStart: start,
      cueEnd: end,
      hasCue: true,
      relativePath: `${base.relativePath || path.basename(filePath)}#${String(entry.no).padStart(2, '0')}`,
    });
  }
  return result;
}

function walkFolderForAudio(target, maxFiles = 20000) {
  const audioFiles = [];
  const cueFiles = [];
  function walk(dir, depth) {
    if (audioFiles.length >= maxFiles || depth > 24) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const ent of entries) {
      if (audioFiles.length >= maxFiles) break;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (ent.name.startsWith('.') || ent.name === 'node_modules' || ent.name === '$RECYCLE.BIN' || ent.name === 'System Volume Information') continue;
        walk(full, depth + 1);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (ALL_LOCAL_EXTS.has(ext)) audioFiles.push(full);
        else if (ext === '.cue') cueFiles.push(full);
      }
    }
  }
  walk(target, 0);
  return { audioFiles, cueFiles };
}

let scanInFlight = null;

async function scanLocalFolderInternal(target, options = {}) {
  const force = !!options.force;
  const sender = options.sender || null;
  const sendProgress = (processed, total) => {
    if (sender && !sender.isDestroyed()) {
      try { sender.send('local-scan-progress', { processed, total, folder: target }); } catch {}
    }
  };

  if (!target || !fs.existsSync(target)) return [];
  try { if (!fs.statSync(target).isDirectory()) return []; } catch { return []; }

  folderCoverCache = new Map();
  const previousCache = readLocalLibraryCache();
  const sameFolder = previousCache && previousCache.folder === target;
  const oldEntries = sameFolder && !force ? (previousCache.entries || {}) : {};

  const { audioFiles, cueFiles } = walkFolderForAudio(target);

  // Parse all CUE sheets and index them by the audio file they reference
  const cueByAudio = new Map();
  for (const cuePath of cueFiles) {
    try {
      const cueMtime = fs.statSync(cuePath).mtimeMs;
      const text = fs.readFileSync(cuePath, 'utf8');
      const sheet = parseCueSheet(text);
      for (const fileRef of sheet.files) {
        const resolved = path.resolve(path.dirname(cuePath), fileRef);
        let actual = resolved;
        if (!fs.existsSync(actual)) {
          // Case-insensitive / basename fallback
          const dir = path.dirname(cuePath);
          try {
            const entries = fs.readdirSync(dir);
            const base = path.basename(fileRef).toLowerCase();
            const found = entries.find(e => e.toLowerCase() === base);
            if (found) actual = path.join(dir, found);
          } catch {}
        }
        if (!fs.existsSync(actual)) continue;
        const tracks = sheet.tracks.filter(t => t.file === fileRef);
        if (tracks.length > 0) {
          cueByAudio.set(path.resolve(actual).toLowerCase(), {
            cuePath,
            cueMtime,
            title: sheet.title,
            performer: sheet.performer,
            tracks,
          });
        }
      }
    } catch {}
  }

  // Files referenced by CUE sheets should only appear as CUE tracks, not as raw files
  const audioFilesEffective = audioFiles.filter(f => {
    const ext = path.extname(f).toLowerCase();
    // Keep cue-referenced files in list, they will generate cue tracks instead of a normal track
    return true;
  });

  const entries = {};
  const parsedEntries = new Map();
  const queue = [...audioFilesEffective];
  const total = queue.length;
  let processed = 0;
  let lastProgress = 0;

  const worker = async () => {
    while (queue.length > 0) {
      const filePath = queue.shift();
      try {
        const st = fs.statSync(filePath);
        const cueInfo = cueByAudio.get(path.resolve(filePath).toLowerCase());
        const sig = `${Math.round(st.mtimeMs)}|${st.size}` + (cueInfo ? `|cue:${cueInfo.cuePath}:${Math.round(cueInfo.cueMtime)}:${cueInfo.tracks.length}` : '');
        const cached = oldEntries[filePath];
        if (cached && cached.sig === sig && Array.isArray(cached.tracks) && cached.tracks.length > 0 &&
            cached.tracks.every(t => fs.existsSync(t.localPath || filePath))) {
          entries[filePath] = cached;
          parsedEntries.set(filePath, cached.tracks);
        } else {
          // If a CUE references this file, its own metadata tags are unreliable; we still parse for cover/duration
          const baseTrack = await parseLocalTrack(filePath, { rootDir: target });
          if (!baseTrack) continue;
          let tracks;
          if (cueInfo) {
            tracks = await buildCueTracks(filePath, cueInfo, baseTrack);
            // Ensure id uses cue path base and metadata for cover persists
          } else {
            tracks = [baseTrack];
          }
          entries[filePath] = { sig, tracks };
          parsedEntries.set(filePath, tracks);
        }
      } catch (e) {
        console.log('Local scan file error:', filePath, e.message);
      } finally {
        processed++;
        if (processed - lastProgress >= 10 || processed === total) {
          lastProgress = processed;
          sendProgress(processed, total);
        }
      }
    }
  };

  const workers = [];
  for (let i = 0; i < Math.min(6, Math.max(1, total)); i++) workers.push(worker());
  await Promise.all(workers);

  const allTracks = [];
  for (const tracks of parsedEntries.values()) allTracks.push(...tracks);

  // Remove entries for deleted files (keep only files discovered)
  const cacheObj = {
    version: 2,
    folder: target,
    scannedAt: Date.now(),
    entries,
  };
  writeLocalLibraryCache(cacheObj);
  writeJsonSafe(path.join(app.getPath('userData'), 'local-folder.json'), { folderPath: target });

  // Cache cover references only exist while folder exists; fine.
  return sortLocalTracks(allTracks);
}

function writeJsonSafe(filePath, data) {
  try {
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, filePath);
  } catch {}
}

/* ------------------------------ Tag editing ------------------------------- */

async function updateLocalTags(localPath, patch) {
  if (!localPath || !fs.existsSync(localPath)) throw new Error('Dosya bulunamadı');
  const ext = path.extname(localPath).toLowerCase();
  if (!AUDIO_EXTS.has(ext)) throw new Error('Bu dosya biçimi için etiket yazma desteklenmiyor');
  const mm = await getMusicMetadata();
  const tagPatch = {};
  if (patch.title !== undefined) tagPatch.title = String(patch.title).trim() || null;
  if (patch.artist !== undefined) tagPatch.artist = String(patch.artist).trim() || null;
  if (patch.album !== undefined) tagPatch.album = String(patch.album).trim() || null;
  if (patch.albumArtist !== undefined) tagPatch.albumArtist = String(patch.albumArtist).trim() || null;
  if (patch.genres !== undefined) {
    const arr = Array.isArray(patch.genres)
      ? patch.genres
      : String(patch.genres).split(',').map(s => s.trim()).filter(Boolean);
    tagPatch.genres = arr.length > 0 ? arr : null;
  }
  if (patch.year !== undefined) {
    const y = parseInt(String(patch.year).trim(), 10);
    if (Number.isFinite(y) && y > 0 && y < 3000) tagPatch.date = String(y);
  }
  if (patch.trackNumber !== undefined) {
    const no = parseInt(String(patch.trackNumber).trim(), 10);
    if (Number.isFinite(no) && no > 0) tagPatch.track = { no };
  }
  if (patch.discNumber !== undefined) {
    const no = parseInt(String(patch.discNumber).trim(), 10);
    if (Number.isFinite(no) && no > 0) tagPatch.disk = { no };
  }
  if (patch.lyrics !== undefined) {
    tagPatch.lyrics = String(patch.lyrics || '').trim() || null;
  }
  if (patch.comment !== undefined) {
    tagPatch.comments = String(patch.comment || '').trim() || null;
  }
  await mm.updateFile(localPath, tagPatch);
  const updated = await parseLocalTrack(localPath, { rootDir: path.dirname(localPath) });
  return updated;
}

function sanitizeFilename(name) {
  return String(name || '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 180) || 'track';
}

function applyPattern(pattern, item) {
  const num = (v, pad = 2) => String(Math.max(0, parseInt(v, 10) || 0)).padStart(pad, '0');
  return String(pattern || '{artist} - {title}')
    .replace(/\{title\}/gi, item.title || 'Bilinmeyen')
    .replace(/\{artist\}/gi, item.artist || 'Bilinmeyen Sanatçı')
    .replace(/\{album\}/gi, item.album || 'Albüm')
    .replace(/\{albumartist\}/gi, item.albumArtist || item.artist || '')
    .replace(/\{track\}/gi, num(item.trackNumber, 2))
    .replace(/\{disc\}/gi, num(item.discNumber, 1))
    .replace(/\{year\}/gi, item.year ? String(item.year) : '');
}

function renameLocalFiles(items, pattern) {
  const results = [];
  const reserved = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    try {
      if (!item?.localPath || !fs.existsSync(item.localPath)) {
        results.push({ success: false, error: 'Dosya bulunamadı', oldPath: item?.localPath });
        continue;
      }
      const dir = path.dirname(item.localPath);
      const ext = path.extname(item.localPath);
      let base = sanitizeFilename(applyPattern(pattern, item));
      // Avoid double extension if pattern included one
      if (base.toLowerCase().endsWith(ext.toLowerCase())) base = base.slice(0, -ext.length);
      let target = path.join(dir, base + ext);
      let counter = 2;
      while ((reserved.has(target.toLowerCase()) || (target.toLowerCase() !== item.localPath.toLowerCase() && fs.existsSync(target)))) {
        target = path.join(dir, `${base} (${counter})${ext}`);
        counter++;
      }
      if (target.toLowerCase() === item.localPath.toLowerCase()) {
        results.push({ success: true, unchanged: true, oldPath: item.localPath, newPath: item.localPath });
        reserved.add(target.toLowerCase());
        continue;
      }
      fs.renameSync(item.localPath, target);
      reserved.add(target.toLowerCase());
      // Rename matching sidecar .lrc file if it exists
      try {
        const oldLrc = path.join(dir, path.basename(item.localPath, ext) + '.lrc');
        if (fs.existsSync(oldLrc)) {
          const newLrc = path.join(dir, base + '.lrc');
          if (newLrc.toLowerCase() !== oldLrc.toLowerCase() && !fs.existsSync(newLrc)) fs.renameSync(oldLrc, newLrc);
        }
      } catch {}
      results.push({ success: true, oldPath: item.localPath, newPath: target, newId: null });
    } catch (e) {
      results.push({ success: false, error: e.message, oldPath: item?.localPath });
    }
  }
  return results;
}

/* ---------------------------- FFmpeg conversion --------------------------- */

let ffmpegPathCache;
function findFfmpeg() {
  if (ffmpegPathCache !== undefined) return ffmpegPathCache;
  const candidates = [];
  if (process.env.FFMPEG_PATH) candidates.push(process.env.FFMPEG_PATH);
  // Bundled ffmpeg-static (explicitly unpacked from asar in electron-builder config)
  try {
    let bundled = require('ffmpeg-static');
    if (bundled) {
      if (app.isPackaged) bundled = bundled.replace('app.asar', 'app.asar.unpacked');
      if (fs.existsSync(bundled)) candidates.push(bundled);
    }
  } catch {}
  candidates.push('ffmpeg');
  if (process.platform === 'win32') candidates.push('ffmpeg.exe');
  for (const candidate of candidates) {
    try {
      const res = spawnSync(candidate, ['-version'], { windowsHide: true, timeout: 5000 });
      if (res.status === 0 && !res.error) {
        ffmpegPathCache = candidate;
        return candidate;
      }
    } catch {}
  }
  ffmpegPathCache = null;
  return null;
}

const FFMPEG_ENCODERS = {
  mp3: ['-c:a', 'libmp3lame', '-q:a', '2', '-id3v2_version', '3'],
  flac: ['-c:a', 'flac'],
  m4a: ['-c:a', 'aac', '-b:a', '256k'],
  ogg: ['-c:a', 'libvorbis', '-q:a', '6'],
  opus: ['-c:a', 'libopus', '-b:a', '192k'],
  wav: ['-c:a', 'pcm_s16le'],
  aac: ['-c:a', 'aac', '-b:a', '256k'],
};

function convertAudioFile(inputPath, outputPath, targetFormat) {
  return new Promise((resolve, reject) => {
    const ffmpeg = findFfmpeg();
    if (!ffmpeg) return reject(new Error('FFmpeg bulunamadı. Bilgisayarınıza FFmpeg kurun veya FFMPEG_PATH ortam değişkenini ayarlayın.'));
    const encoder = FFMPEG_ENCODERS[targetFormat] || FFMPEG_ENCODERS.mp3;
    const args = ['-y', '-hide_banner', '-loglevel', 'error', '-i', inputPath, '-vn', '-map_metadata', '0', ...encoder, outputPath];
    let stderr = '';
    const child = spawn(ffmpeg, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try { child.kill(); } catch {}
      reject(new Error('Dönüştürme zaman aşımına uğradı'));
    }, 10 * 60 * 1000);
    child.stderr.on('data', d => { stderr += d.toString(); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    child.on('error', err => { clearTimeout(timer); reject(err); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ success: true, outputPath });
      else reject(new Error(stderr.trim() || `FFmpeg hata kodu: ${code}`));
    });
  });
}

/* ------------------------------ Last.fm API ------------------------------- */

function getLastFmConfigPath() {
  return path.join(app.getPath('userData'), 'lastfm.json');
}

function readLastFmConfig() {
  try {
    const p = getLastFmConfigPath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8')) || {};
  } catch {}
  return {};
}

function saveLastFmConfig(cfg) {
  writeJsonSafe(getLastFmConfigPath(), cfg);
}

function lastFmSignature(params, secret) {
  const keys = Object.keys(params).filter(k => k !== 'format' && k !== 'callback' && params[k] !== undefined && params[k] !== null).sort();
  let str = '';
  for (const k of keys) str += `${k}${params[k]}`;
  str += secret;
  return crypto.createHash('md5').update(str, 'utf8').digest('hex');
}

async function lastFmRequest(method, params, secret, sessionKey) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') body.set(k, String(v));
  }
  if (sessionKey) body.set('sk', sessionKey);
  body.set('method', method);
  body.set('api_sig', lastFmSignature({ ...params, ...(sessionKey ? { sk: sessionKey } : {}), method, api_key: params.api_key }, secret));
  body.set('format', 'json');
  const res = await fetch('https://ws.audioscrobbler.com/2.0/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const text = await res.text();
  let data = null;
  try { data = JSON.parse(text); } catch {}
  if (!res.ok || data?.error) {
    throw new Error(data?.message || `Last.fm HTTP ${res.status}`);
  }
  return data;
}

async function lastFmConnect({ apiKey, apiSecret, username, password }) {
  if (!apiKey || !apiSecret || !username || !password) throw new Error('Tüm Last.fm alanlarını doldurun');
  const data = await lastFmRequest('auth.getMobileSession', {
    api_key: apiKey,
    username,
    password,
  }, apiSecret, null);
  const sessionKey = data?.session?.key;
  const sessionName = data?.session?.name || username;
  if (!sessionKey) throw new Error('Last.fm oturumu açılamadı');
  const cfg = { apiKey, apiSecret, sessionKey, username: sessionName, connectedAt: Date.now() };
  saveLastFmConfig(cfg);
  return { connected: true, username: sessionName };
}

async function lastFmSend(method, payload) {
  const cfg = readLastFmConfig();
  if (!cfg.sessionKey || !cfg.apiKey || !cfg.apiSecret) return { success: false, error: 'Last.fm bağlı değil' };
  try {
    const data = await lastFmRequest(method, {
      api_key: cfg.apiKey,
      artist: payload.artist,
      track: payload.title,
      album: payload.album || undefined,
      duration: payload.duration ? Math.round(payload.duration) : undefined,
      timestamp: payload.timestamp || undefined,
    }, cfg.apiSecret, cfg.sessionKey);
    return { success: true, data };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/* ==========================================================================
   App lifecycle / protocol handlers
   ========================================================================== */

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;

  localWatchSender = null;

  protocol.handle('offline-audio', (request) => {
    try {
      let raw = request.url.slice('offline-audio://'.length).split('?')[0].replace(/\/+$/, '');
      if (raw.startsWith('track/')) raw = raw.slice(6);
      let trackId;
      try { trackId = decodeURIComponent(raw); } catch { return new Response('Invalid track id', { status: 400 }); }
      if (!isValidTrackId(trackId)) return new Response('Invalid track id', { status: 400 });
      const filePath = findOfflineFile(trackId);
      if (!filePath) return new Response('Not found', { status: 404 });
      if (!isInsideDir(filePath, getOfflineDir())) return new Response('Forbidden', { status: 403 });
      if (!OFFLINE_AUDIO_EXTS.has(path.extname(filePath).toLowerCase())) return new Response('Forbidden', { status: 403 });
      return serveAudioFile(filePath, request);
    } catch {
      return new Response('Read error', { status: 500 });
    }
  });

  protocol.handle('local-audio', (request) => {
    try {
      let raw = request.url.slice('local-audio://'.length).split('?')[0].replace(/\/+$/, '');
      if (raw.startsWith('track/')) raw = raw.slice(6);
      else if (raw.startsWith('file/')) raw = raw.slice(5);
      let filePath = '';
      if (/^[A-Za-z0-9_-]+$/.test(raw)) {
        try { filePath = Buffer.from(raw, 'base64url').toString('utf8'); } catch {}
      }
      if (!filePath || !path.isAbsolute(filePath)) {
        try { filePath = decodeURIComponent(raw); } catch { filePath = ''; }
      }
      if (/^\/[A-Za-z]:/.test(filePath)) filePath = filePath.slice(1);
      if (!filePath) return new Response('Invalid path', { status: 400 });
      if (!AUDIO_EXTS.has(path.extname(filePath).toLowerCase())) return new Response('Unsupported file type', { status: 403 });
      if (!fs.existsSync(filePath)) return new Response('Not found', { status: 404 });
      return serveAudioFile(filePath, request);
    } catch {
      return new Response('Read error', { status: 500 });
    }
  });

  protocol.handle('local-cover', (request) => {
    try {
      let raw = request.url.slice('local-cover://'.length).split('?')[0].replace(/\/+$/, '');
      if (raw.startsWith('cover/')) {
        const name = path.basename(decodeURIComponent(raw.slice(6)));
        if (!IMAGE_EXTS.has(path.extname(name).toLowerCase())) return new Response('Forbidden', { status: 403 });
        const full = path.join(getCoversDir(), name);
        if (!isInsideDir(full, getCoversDir())) return new Response('Forbidden', { status: 403 });
        return serveImageFile(full);
      }
      if (raw.startsWith('file/')) {
        const b64 = raw.slice(5);
        let filePath = '';
        try { filePath = Buffer.from(b64, 'base64url').toString('utf8'); } catch {}
        if (!filePath || !IMAGE_EXTS.has(path.extname(filePath).toLowerCase())) return new Response('Forbidden', { status: 403 });
        return serveImageFile(filePath);
      }
      return new Response('Invalid cover URL', { status: 400 });
    } catch {
      return new Response('Read error', { status: 500 });
    }
  });

  createWindow();
  localWatchSender = mainWindow.webContents;
  createTray();
  setupDiscordRPC();
  setupAutoUpdater();
  registerGlobalShortcuts();
  if (app.isPackaged) registerFileAssociations(false);
  ensureDesktopShortcutOnFirstRun();

  // Start watching the previously selected local folder
  const savedFolder = loadLocalFolderPath();
  if (savedFolder) watchLocalFolder(savedFolder);

  // Files passed via "Open with Muse" on launch
  const launchFiles = extractFileArgs(process.argv.slice(1));
  if (launchFiles.length > 0) {
    pendingOpenFiles = launchFiles;
    if (mainWindow) {
      if (mainWindow.webContents.isLoading()) {
        // delivered on did-finish-load
      } else {
        const files = pendingOpenFiles.splice(0);
        mainWindow.webContents.send('open-files', files);
      }
    }
    showMainWindow();
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else showMainWindow();
  });
});

app.on('second-instance', (_event, argv) => {
  const files = extractFileArgs(argv.slice(1));
  if (!mainWindow) return;
  showMainWindow();
  if (files.length > 0) {
    if (mainWindow.webContents.isLoading()) pendingOpenFiles.push(...files);
    else mainWindow.webContents.send('open-files', files);
  }
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (filePath && fs.existsSync(filePath)) {
    if (mainWindow && !mainWindow.webContents.isLoading()) mainWindow.webContents.send('open-files', [filePath]);
    else pendingOpenFiles.push(filePath);
  }
});

app.on('before-quit', () => {
  isQuitting = true;
  saveWindowState();
  stopLocalWatcher();
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (tray) try { tray.destroy(); } catch {}
  if (discordClient) {
    try { discordClient.destroy(); } catch {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});

/* ==========================================================================
   IPC Handlers
   ========================================================================== */

ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (mainWindow?.isMaximized()) mainWindow.unmaximize();
  else mainWindow?.maximize();
});
ipcMain.on('window-close', () => {
  if (isMiniPlayer) toggleMiniPlayer(false);
  mainWindow?.hide();
});
ipcMain.on('window-quit', () => { isQuitting = true; app.quit(); });
ipcMain.handle('window-is-maximized', () => mainWindow?.isMaximized() || false);
ipcMain.handle('mini-player-toggle', (_e, enable) => {
  const next = typeof enable === 'boolean' ? enable : !isMiniPlayer;
  toggleMiniPlayer(next);
  return next;
});
ipcMain.handle('mini-player-is', () => isMiniPlayer);
ipcMain.handle('tray-show', () => { showMainWindow(); });
ipcMain.handle('app-get-version', () => app.getVersion());

ipcMain.on('player-state', (_e, state) => {
  const playing = !!state?.isPlaying;
  if (playing !== thumbarPlaying) updateThumbarButtons(playing);
  try {
    const title = state?.title ? `${state.title}${state.artist ? ' — ' + state.artist : ''}` : 'Muse';
    if (tray) tray.setToolTip(state?.title ? `${state.title} — ${state.artist || 'Muse'}` : 'Muse - Müzik Player');
    mainWindow?.setTitle(title);
  } catch {}
});

ipcMain.on('discord-rpc-set', (_event, activity) => updateDiscordActivity(activity));
ipcMain.on('discord-rpc-clear', () => {
  if (discordClient && discordClient.user) {
    try { Promise.resolve(discordClient.clearActivity()).catch(() => {}); } catch {}
  }
});

/* -------------------------------- Downloads ------------------------------- */

ipcMain.handle('track-download', async (_event, track) => {
  let tmpPath = null;
  try {
    if (!track?.id || !track?.streamUrl) throw new Error('Invalid track data');
    if (!isValidTrackId(track.id)) throw new Error('Invalid track ID format');
    let parsedUrl;
    try { parsedUrl = new URL(track.streamUrl); } catch { throw new Error('Geçersiz akış adresi'); }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Geçersiz akış adresi');
    // SSRF hygiene: online-source downloads must not target loopback hosts.
    // User-configured Jellyfin servers (LAN) keep working, including localhost setups.
    const source = track.source || 'jellyfin';
    if (source !== 'jellyfin' && source !== 'local' && isLoopbackHost(parsedUrl.hostname)) {
      throw new Error('Geçersiz akış adresi');
    }

    const offlineDir = getOfflineDir();
    const base = offlineFileBase(track.id, track);
    const response = await fetch(track.streamUrl, { headers: { 'Accept-Encoding': 'identity' } });
    // Re-check the final URL after redirects against loopback hosts (SSRF hygiene)
    if (source !== 'jellyfin' && source !== 'local') {
      try {
        const finalUrl = new URL(response.url || track.streamUrl);
        if (isLoopbackHost(finalUrl.hostname)) {
          try { await response.body?.cancel?.(); } catch {}
          throw new Error('Geçersiz akış adresi');
        }
      } catch (err) {
        if (err?.message === 'Geçersiz akış adresi') throw err;
      }
    }
    if (!response.ok) throw new Error(`Download failed with HTTP ${response.status}: ${response.statusText}`);
    const contentLength = Number(response.headers.get('content-length') || 0);
    if (contentLength && contentLength > MAX_DOWNLOAD_BYTES) throw new Error('Dosya çok büyük (en fazla 300 MB)');

    const reader = response.body?.getReader();
    if (!reader) throw new Error('Download failed: empty response');
    const tmpExt = '.part';
    tmpPath = path.join(offlineDir, `${base}.${Date.now()}-${process.pid}${tmpExt}`);
    if (!isInsideDir(tmpPath, offlineDir)) throw new Error('Invalid file path');
    const fd = fs.openSync(tmpPath, 'w');
    let total = 0;
    let head = Buffer.alloc(0);
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = Buffer.from(value);
        total += chunk.length;
        if (total > MAX_DOWNLOAD_BYTES) {
          try { await reader.cancel(); } catch {}
          throw new Error('Dosya çok büyük (en fazla 300 MB)');
        }
        if (head.length < 64) head = Buffer.concat([head, chunk.subarray(0, 64 - head.length)]);
        fs.writeSync(fd, chunk);
      }
    } finally {
      try { fs.closeSync(fd); } catch {}
    }
    if (total < 1024) throw new Error('Downloaded file is too small, likely an error response');

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const ext = sniffAudioExt(head) || extFromContentType(contentType) || extFromContainer(track.container) || '.mp3';
    const filePath = path.join(offlineDir, `${base}${ext}`);
    if (!isInsideDir(filePath, offlineDir)) throw new Error('Invalid file path');

    fs.renameSync(tmpPath, filePath);
    tmpPath = null;

    try {
      fs.readdirSync(offlineDir)
        .filter(f => f.startsWith(`${base}.`) && f !== path.basename(filePath))
        .forEach(f => { try { fs.unlinkSync(path.join(offlineDir, f)); } catch {} });
    } catch {}

    const meta = readOfflineMetadata();
    meta[track.id] = {
      id: track.id,
      title: track.title,
      artist: track.artist,
      artistId: track.artistId || '',
      album: track.album,
      albumId: track.albumId || '',
      duration: track.duration,
      trackNumber: track.trackNumber || 1,
      discNumber: track.discNumber || 1,
      genres: track.genres || [],
      year: track.year || 0,
      imageUrl: track.imageUrl || '',
      streamUrl: track.streamUrl,
      container: track.container || '',
      source: track.source || '',
      licenseUrl: track.licenseUrl || '',
      downloadedAt: Date.now(),
      localPath: filePath,
      fileSize: total,
    };
    saveOfflineMetadata(meta);
    return { success: true, track: meta[track.id] };
  } catch (err) {
    console.error('Download failed:', err);
    if (tmpPath) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    }
    return { success: false, error: err.message };
  }
});

ipcMain.handle('track-get-offline', () => {
  const meta = readOfflineMetadata();
  let changed = false;
  Object.values(meta).forEach(m => {
    if (!m || !m.id) return;
    if (!m.localPath || !fs.existsSync(m.localPath)) {
      const found = findOfflineFile(m.id);
      if (found) { m.localPath = found; changed = true; }
    }
  });
  if (changed) {
    try { saveOfflineMetadata(meta); } catch {}
  }
  return Object.values(meta).filter(m => m && m.id && m.localPath && fs.existsSync(m.localPath));
});

ipcMain.handle('track-delete-offline', (_event, trackId) => {
  try {
    if (!isValidTrackId(trackId)) return { success: false, error: 'Invalid track ID' };
    const offlineDir = getOfflineDir();
    const meta = readOfflineMetadata();
    const legacy = isLegacyTrackId(trackId);
    const hashSuffix = legacy ? null : `_${onlineIdHash(trackId)}.`;
    const filePath = findOfflineFile(trackId) || (legacy ? path.join(offlineDir, `${trackId}.audio`) : null);
    if (filePath && !isInsideDir(filePath, offlineDir)) return { success: false, error: 'Forbidden' };
    if (filePath && fs.existsSync(filePath)) fs.unlinkSync(filePath);
    try {
      fs.readdirSync(offlineDir).filter(f => legacy ? f.startsWith(trackId + '.') : f.toLowerCase().includes(hashSuffix)).forEach(f => {
        const p = path.join(offlineDir, f);
        if (fs.existsSync(p) && p !== filePath) try { fs.unlinkSync(p); } catch {}
      });
    } catch {}
    delete meta[trackId];
    saveOfflineMetadata(meta);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('track-get-offline-url', (_event, trackId) => {
  if (!isValidTrackId(trackId)) return null;
  const meta = readOfflineMetadata();
  const hasEntry = meta[trackId] || Object.values(meta).some(m => String(m?.id || '').toLowerCase() === String(trackId).toLowerCase());
  if (!hasEntry) return null;
  if (!findOfflineFile(trackId)) return null;
  return `offline-audio://track/${encodeURIComponent(trackId)}`;
});

/* ------------------------------- Auto-updater ------------------------------ */

ipcMain.handle('update-get-state', () => ({
  ...updateState,
  currentVersion: app.getVersion(),
  updaterAvailable: !!autoUpdater,
}));

ipcMain.handle('update-check', async () => {
  const currentVersion = app.getVersion();
  if (!autoUpdater) {
    const reason = updateState.status === 'dev-mode' ? 'dev-mode' : (updateState.status === 'unavailable' ? 'unavailable' : 'not-packaged');
    return { available: false, reason, currentVersion, state: { ...updateState, currentVersion } };
  }
  if (updateState.status === 'downloaded' || updateState.status === 'downloading') {
    return { available: true, version: updateState.version, currentVersion, state: { ...updateState, currentVersion } };
  }
  broadcastUpdateState({ status: 'checking', error: null });
  try {
    const res = await autoUpdater.checkForUpdates();
    const version = res?.updateInfo?.version || null;
    const available = !!version && version !== currentVersion;
    return { available, version, currentVersion, state: { ...updateState, currentVersion } };
  } catch (e) {
    broadcastUpdateState({ status: 'error', error: e.message });
    return { available: false, error: e.message, currentVersion, state: { ...updateState, currentVersion } };
  }
});

let updateInstallRequested = false;

ipcMain.on('update-install', () => {
  if (!autoUpdater) return;
  if (updateState.status !== 'downloaded') return;
  if (updateInstallRequested) return;
  updateInstallRequested = true;
  isQuitting = true;
  try {
    // Silent install is required for the assisted NSIS installer:
    // non-silent update runs the setup wizard instead of relaunching the app.
    autoUpdater.quitAndInstall(true, true);
  } catch (e) {
    updateInstallRequested = false;
    isQuitting = false;
    console.log('quitAndInstall failed:', e.message);
  }
});

/* ----------------------------- Local folder IPC ---------------------------- */

ipcMain.handle('local-select-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Müzik Klasörünü Seç',
  });
  if (res.canceled || !res.filePaths[0]) return null;
  saveLocalFolderPath(res.filePaths[0]);
  return res.filePaths[0];
});

ipcMain.handle('local-set-folder', (_e, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) {
    try {
      if (!fs.statSync(folderPath).isDirectory()) return false;
    } catch { return false; }
    saveLocalFolderPath(folderPath);
    return true;
  }
  return false;
});

ipcMain.handle('local-get-folder', () => loadLocalFolderPath());

ipcMain.handle('local-get-cached', () => {
  const folder = loadLocalFolderPath();
  const cache = readLocalLibraryCache();
  if (!folder || !cache || cache.folder !== folder) return [];
  return getCachedLocalTracks();
});

ipcMain.handle('local-scan', async (event, folderPath, opts) => {
  const target = folderPath || loadLocalFolderPath();
  if (!target) return [];
  // Serialize concurrent scans
  if (scanInFlight) {
    try { await scanInFlight; } catch {}
  }
  const run = scanLocalFolderInternal(target, { force: !!(opts && opts.force), sender: event.sender });
  scanInFlight = run;
  try {
    const tracks = await run;
    return tracks;
  } finally {
    scanInFlight = null;
  }
});

ipcMain.handle('local-get-cache-info', () => {
  const cache = readLocalLibraryCache();
  if (!cache) return null;
  return { folder: cache.folder, scannedAt: cache.scannedAt, count: Object.values(cache.entries || {}).reduce((n, e) => n + (e.tracks?.length || 0), 0) };
});

ipcMain.handle('local-resolve-paths', async (_e, paths) => {
  const folders = [];
  const files = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    try {
      if (!p || !fs.existsSync(p)) continue;
      const st = fs.statSync(p);
      if (st.isDirectory()) folders.push(path.resolve(p));
      else if (st.isFile()) {
        const ext = path.extname(p).toLowerCase();
        if (ALL_LOCAL_EXTS.has(ext)) files.push(path.resolve(p));
        else if (ext === '.cue') {
          // Resolve CUE file into its referenced tracks
          try {
            const sheet = parseCueSheet(fs.readFileSync(p, 'utf8'));
            for (const f of sheet.files) {
              const fp = path.resolve(path.dirname(p), f);
              if (fs.existsSync(fp)) {
                const base = await parseLocalTrack(fp, { rootDir: path.dirname(p) });
                const cueInfo = { cuePath: p, cueMtime: fs.statSync(p).mtimeMs, title: sheet.title, performer: sheet.performer, tracks: sheet.tracks.filter(t => t.file === f) };
                const cueTracks = await buildCueTracks(fp, cueInfo, base);
                files.push(...cueTracks);
              }
            }
          } catch {}
        }
      }
    } catch {}
  }
  const tracks = [];
  for (const filePath of files) {
    if (typeof filePath !== 'string') { tracks.push(filePath); continue; }
    const t = await parseLocalTrack(filePath, { rootDir: path.dirname(filePath) });
    if (t) tracks.push(t);
  }
  return { folders, tracks };
});

ipcMain.handle('local-pick-files', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    title: 'Müzik Dosyaları Seç',
    filters: [{ name: 'Ses Dosyaları', extensions: ['mp3', 'flac', 'wav', 'ogg', 'opus', 'm4a', 'aac', 'wma', 'ape', 'aiff', 'wv', 'cue'] }],
  });
  if (res.canceled) return [];
  return res.filePaths;
});

ipcMain.handle('local-update-tags', async (_e, payload) => {
  try {
    const track = await updateLocalTags(payload?.localPath, payload?.patch || {});
    return { success: true, track };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('local-rename-files', (_e, payload) => {
  try {
    return { success: true, results: renameLocalFiles(payload?.items, payload?.pattern) };
  } catch (e) {
    return { success: false, error: e.message, results: [] };
  }
});

ipcMain.handle('local-show-in-folder', (_e, localPath) => {
  try {
    if (localPath && fs.existsSync(localPath)) {
      shell.showItemInFolder(localPath);
      return true;
    }
  } catch {}
  return false;
});

ipcMain.handle('local-get-lyrics', async (_e, localPath) => {
  try {
    if (!localPath || !fs.existsSync(localPath)) return null;
    const dir = path.dirname(localPath);
    const base = path.basename(localPath, path.extname(localPath));
    const lrcPath = path.join(dir, `${base}.lrc`);
    if (fs.existsSync(lrcPath)) {
      const st = fs.statSync(lrcPath);
      if (st.size > 0 && st.size < 512 * 1024) return fs.readFileSync(lrcPath, 'utf8');
    }
    const mm = await getMusicMetadata();
    const meta = await mm.parseFile(localPath, { skipCovers: true });
    return extractLyricsText(meta.common || {}, localPath);
  } catch {
    return null;
  }
});

ipcMain.handle('local-ffmpeg-status', () => {
  const ffmpeg = findFfmpeg();
  return { available: !!ffmpeg, path: ffmpeg || null };
});

ipcMain.handle('local-convert-file', async (_e, payload) => {
  try {
    const inputPath = payload?.localPath;
    const format = String(payload?.format || 'mp3').toLowerCase();
    if (!inputPath || !fs.existsSync(inputPath)) throw new Error('Kaynak dosya bulunamadı');
    if (!FFMPEG_ENCODERS[format]) throw new Error('Desteklenmeyen hedef biçim');
    const base = path.basename(inputPath, path.extname(inputPath));
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Farklı Biçime Dönüştür',
      defaultPath: path.join(path.dirname(inputPath), `${base}.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }],
    });
    if (res.canceled || !res.filePath) return { success: false, canceled: true };
    await convertAudioFile(inputPath, res.filePath, format);
    return { success: true, outputPath: res.filePath };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('local-get-info', (_e, localPath) => {
  try {
    if (!localPath || !fs.existsSync(localPath)) return null;
    const st = fs.statSync(localPath);
    return { size: st.size, mtimeMs: st.mtimeMs };
  } catch { return null; }
});

/* ----------------------- App settings / backup / misc ---------------------- */

ipcMain.handle('app-get-settings', () => {
  let openAtLogin = false;
  try { openAtLogin = !!app.getLoginItemSettings().openAtLogin; } catch {}
  return {
    version: app.getVersion(),
    platform: process.platform,
    openAtLogin,
    ffmpegAvailable: !!findFfmpeg(),
    lastFm: (() => {
      const c = readLastFmConfig();
      return c.sessionKey ? { connected: true, username: c.username } : { connected: false };
    })(),
  };
});

ipcMain.handle('app-set-startup', (_e, enabled) => {
  try {
    if (process.platform === 'win32') {
      const args = app.isPackaged ? [] : [app.getAppPath()];
      app.setLoginItemSettings({ openAtLogin: !!enabled, path: process.execPath, args });
    } else {
      app.setLoginItemSettings({ openAtLogin: !!enabled });
    }
    return { success: true, openAtLogin: !!app.getLoginItemSettings().openAtLogin };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

/* ---------------------------- Desktop shortcut ----------------------------- */

function getDesktopShortcutPath() {
  return path.join(app.getPath('desktop'), 'Muse.lnk');
}

function ensureDesktopShortcut(force = false) {
  if (process.platform !== 'win32') return { success: false, error: 'Sadece Windows destekleniyor' };
  try {
    const linkPath = getDesktopShortcutPath();
    if (!force && fs.existsSync(linkPath)) return { success: true, path: linkPath, existed: true };
    const iconFile = app.isPackaged ? process.execPath : (getIconPath() || process.execPath);
    const options = {
      target: process.execPath,
      args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
      cwd: path.dirname(process.execPath),
      description: 'Muse - Müzik Çalar',
      icon: iconFile,
      iconIndex: 0,
      appUserModelId: 'com.muse.app',
    };
    const ok = shell.writeShortcutLink(linkPath, force && fs.existsSync(linkPath) ? 'replace' : 'create', options);
    if (!ok) return { success: false, error: 'Kısayol oluşturulamadı' };
    return { success: true, path: linkPath };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

// Self-heal missing desktop shortcut once per installation (e.g. upgraded from builds without it).
function ensureDesktopShortcutOnFirstRun() {
  if (!app.isPackaged || process.platform !== 'win32') return;
  try {
    const markerPath = path.join(app.getPath('userData'), 'desktop-shortcut.json');
    if (fs.existsSync(markerPath)) return;
    ensureDesktopShortcut(false);
    fs.writeFileSync(markerPath, JSON.stringify({ at: Date.now() }), 'utf8');
  } catch {}
}

ipcMain.handle('app-ensure-desktop-shortcut', () => ensureDesktopShortcut(true));

/* ------------------------- File associations (per-user) -------------------- */

const ASSOCIATED_EXTS = ['mp3', 'flac', 'wav', 'm4a', 'aac', 'ogg', 'opus', 'wma', 'aiff', 'aif', 'wv', 'ape', 'cue', 'm3u', 'm3u8'];

function regAdd(key, valueName, data) {
  const args = ['add', key];
  if (valueName === null) args.push('/ve');
  else args.push('/v', valueName);
  args.push('/t', data === null ? 'REG_NONE' : 'REG_SZ', '/d', data === null ? '' : String(data), '/f');
  try {
    const res = spawnSync('reg', args, { windowsHide: true, timeout: 5000 });
    return res.status === 0;
  } catch {
    return false;
  }
}

function registerFileAssociations(force = false) {
  if (process.platform !== 'win32') return { success: false, error: 'Sadece Windows destekleniyor' };
  try {
    const exePath = process.execPath;
    const appPath = app.getAppPath();
    const command = app.isPackaged ? `"${exePath}" "%1"` : `"${exePath}" "${appPath}" "%1"`;
    const markerPath = path.join(app.getPath('userData'), 'file-associations.json');
    try {
      if (!force && fs.existsSync(markerPath)) {
        const prev = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
        if (prev.command === command) return { success: true, alreadyRegistered: true };
      }
    } catch {}

    const progId = 'Muse.AudioFile';
    regAdd(`HKCU\\Software\\Classes\\${progId}`, null, 'Muse Ses Dosyası');
    regAdd(`HKCU\\Software\\Classes\\${progId}`, 'FriendlyTypeName', 'Muse Ses Dosyası');
    regAdd(`HKCU\\Software\\Classes\\${progId}\\DefaultIcon`, null, `"${exePath}",0`);
    regAdd(`HKCU\\Software\\Classes\\${progId}\\shell\\open\\command`, null, command);

    const appKey = `HKCU\\Software\\Classes\\Applications\\${path.basename(exePath)}`;
    regAdd(appKey, 'FriendlyAppName', 'Muse');
    regAdd(`${appKey}\\DefaultIcon`, null, `"${exePath}",0`);
    regAdd(`${appKey}\\shell\\open\\command`, null, command);
    for (const ext of ASSOCIATED_EXTS) {
      // Add to "Open with" candidates without hijacking the user's current default
      regAdd(`${appKey}\\SupportedTypes`, `.${ext}`, '');
      regAdd(`HKCU\\Software\\Classes\\.${ext}\\OpenWithProgids`, progId, '');
    }

    // Windows "Default apps" capability entry
    const capKey = 'HKCU\\Software\\Muse\\Capabilities';
    regAdd(capKey, 'ApplicationName', 'Muse');
    regAdd(capKey, 'ApplicationDescription', 'Muse Müzik Çalar');
    regAdd(`${capKey}\\FileAssociations`, '.mp3', progId);
    for (const ext of ASSOCIATED_EXTS) regAdd(`${capKey}\\FileAssociations`, `.${ext}`, progId);
    regAdd('HKCU\\Software\\RegisteredApplications', 'Muse', 'Software\\Muse\\Capabilities');

    try { fs.writeFileSync(markerPath, JSON.stringify({ command, at: Date.now() }, null, 2), 'utf8'); } catch {}
    return { success: true, exts: ASSOCIATED_EXTS };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

ipcMain.handle('backup-export', async (_e, data) => {
  try {
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Muse Yedeğini Dışa Aktar',
      defaultPath: path.join(app.getPath('documents'), `muse-backup-${stamp}.json`),
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePath) return { success: false, canceled: true };
    fs.writeFileSync(res.filePath, JSON.stringify(data, null, 2), 'utf8');
    return { success: true, path: res.filePath };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('backup-import', async () => {
  try {
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Muse Yedeğini İçe Aktar',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }],
    });
    if (res.canceled || !res.filePaths[0]) return { success: false, canceled: true };
    const raw = fs.readFileSync(res.filePaths[0], 'utf8');
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object') throw new Error('Geçersiz yedek dosyası');
    return { success: true, data, path: res.filePaths[0] };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('lastfm-connect', async (_e, payload) => {
  try {
    const res = await lastFmConnect(payload || {});
    return { success: true, ...res };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('lastfm-disconnect', () => {
  try { saveLastFmConfig({}); } catch {}
  return { success: true };
});

ipcMain.handle('lastfm-now-playing', async (_e, track) => {
  if (!track?.title || !track?.artist) return { success: false };
  return lastFmSend('track.updateNowPlaying', { title: track.title, artist: track.artist, album: track.album, duration: track.duration });
});

ipcMain.handle('lastfm-scrobble', async (_e, track) => {
  if (!track?.title || !track?.artist) return { success: false };
  return lastFmSend('track.scrobble', {
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    timestamp: Math.floor(Date.now() / 1000),
  });
});

ipcMain.handle('app-get-pending-files', () => {
  const files = pendingOpenFiles.splice(0);
  return files;
});

try {
  ipcMain.removeHandler('app-register-file-associations');
} catch {}
ipcMain.handle('app-register-file-associations', () => registerFileAssociations(true));

/* --------------------------- Generic text file IO -------------------------- */

function normalizeDialogFilters(filters) {
  if (!Array.isArray(filters) || filters.length === 0) return undefined;
  return filters
    .filter(f => f && Array.isArray(f.extensions) && f.extensions.length > 0)
    .map(f => ({ name: String(f.name || 'Dosyalar'), extensions: f.extensions.map(e => String(e).replace(/^\./, '')) }));
}

ipcMain.handle('file-save-text', async (_e, payload) => {
  try {
    const suggestedName = String(payload?.suggestedName || 'muse.txt').replace(/[<>:"/\\|?*]/g, '_');
    const content = String(payload?.content ?? '');
    const filters = normalizeDialogFilters(payload?.filters) || [{ name: 'Metin', extensions: ['txt', 'm3u', 'm3u8'] }];
    const res = await dialog.showSaveDialog(mainWindow, {
      title: 'Kaydet',
      defaultPath: path.join(app.getPath('documents'), suggestedName),
      filters,
    });
    if (res.canceled || !res.filePath) return { success: false, canceled: true };
    fs.writeFileSync(res.filePath, content, 'utf8');
    return { success: true, path: res.filePath };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('file-open-text', async (_e, filters) => {
  try {
    const dialogFilters = normalizeDialogFilters(filters) || [{ name: 'Çalma Listesi', extensions: ['m3u', 'm3u8'] }];
    const res = await dialog.showOpenDialog(mainWindow, {
      title: 'Dosya Aç',
      properties: ['openFile'],
      filters: dialogFilters,
    });
    if (res.canceled || !res.filePaths[0]) return { success: false, canceled: true };
    const filePath = res.filePaths[0];
    const content = fs.readFileSync(filePath, 'utf8');
    return { success: true, path: filePath, name: path.basename(filePath), content };
  } catch (e) {
    return { success: false, error: e.message };
  }
});

ipcMain.handle('file-read-text', (_e, filePath) => {
  try {
    if (!filePath || !fs.existsSync(filePath)) return { success: false, error: 'Dosya bulunamadı' };
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > 10 * 1024 * 1024) return { success: false, error: 'Dosya okunamadı' };
    return { success: true, path: filePath, name: path.basename(filePath), content: fs.readFileSync(filePath, 'utf8') };
  } catch (e) {
    return { success: false, error: e.message };
  }
});
