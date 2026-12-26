const { app, BrowserWindow, ipcMain, globalShortcut, protocol, net, dialog, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Readable } = require('stream');

// Register custom audio schemes before app ready.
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
]);

// Auto-updater - only available in packaged build with app-update.yml
let autoUpdater = null;
let updateState = { status: 'idle', version: null, progress: 0, error: null };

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
// Use env var if provided, otherwise placeholder (RPC will be skipped gracefully)
const DISCORD_CLIENT_ID = process.env.DISCORD_CLIENT_ID || '1215438888888888888';
const isPlaceholderDiscordId = DISCORD_CLIENT_ID === '1215438888888888888';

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

function isValidTrackId(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9-_]{4,64}$/.test(id);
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

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    { label: 'Muse - Göster', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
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
    tray.setToolTip('Muse - Jellyfin Player');
    refreshTrayMenu();
    tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
    tray.on('click', () => { if (mainWindow?.isVisible()) mainWindow?.hide(); else { mainWindow?.show(); mainWindow?.focus(); } });
  } catch (e) {
    console.log('Tray creation failed:', e.message);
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

function createWindow() {
  const iconPath = getIconPath();
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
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
      // Alternative: enable and inject CORS headers via session.webRequest - kept false for simplicity.
      webSecurity: false,
    },
    title: 'Muse',
  });

  const isDev = process.env.NODE_ENV !== 'production' && !app.isPackaged;

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.webContents.on('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      try {
        mainWindow.webContents.send('update-status', { ...updateState, currentVersion: app.getVersion() });
      } catch {}
    }
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window-maximize-changed', true);
  });
  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window-maximize-changed', false);
  });
  mainWindow.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      mainWindow.hide();
      return false;
    }
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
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

    // app-update.yml is generated by electron-builder for NSIS builds.
    // Unpacked/portable ("--dir") builds don't have it, so auto-update cannot work there.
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
    // Don't overwrite a downloaded update that is waiting for restart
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

function getMimeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.opus': 'audio/opus', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac',
    '.wma': 'audio/x-ms-wma', '.webm': 'audio/webm', '.audio': 'audio/mpeg'
  };
  return map[ext] || 'audio/mpeg';
}

const AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.wma', '.mp4', '.webm']);
const OFFLINE_AUDIO_EXTS = new Set(['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.wma', '.mp4', '.webm', '.audio']);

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
  };
  const rangeHeader = request.headers?.get?.('range');
  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (match && (match[1] || match[2])) {
      let start = match[1] ? parseInt(match[1], 10) : NaN;
      let end = match[2] ? parseInt(match[2], 10) : NaN;
      if (Number.isNaN(start)) {
        // Suffix range: last N bytes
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

function findOfflineFile(trackId) {
  const dir = getOfflineDir();
  // Check stored metadata first for exact path
  const meta = readOfflineMetadata();
  const lowerId = String(trackId).toLowerCase();
  const entry = meta[trackId] || Object.values(meta).find(m => String(m?.id || '').toLowerCase() === lowerId);
  if (entry?.localPath && fs.existsSync(entry.localPath) && isInsideDir(entry.localPath, dir)) {
    return entry.localPath;
  }
  // Fallback: look for any file starting with trackId
  try {
    const files = fs.readdirSync(dir);
    const lower = String(trackId).toLowerCase();
    const match = files.find(f => f.toLowerCase().startsWith(lower + '.'));
    if (match) return path.join(dir, match);
  } catch {}
  const legacy = path.join(dir, `${trackId}.audio`);
  if (fs.existsSync(legacy)) return legacy;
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
    // ADTS AAC sync vs MP3 frame sync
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

// Local folder support (Jellyfin olmadan veya Jellyfin ile birlikte çalma)
let localFolderPath; // undefined = not loaded from disk yet

function getLocalFolderConfigPath() {
  return path.join(app.getPath('userData'), 'local-folder.json');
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
}

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return;

  protocol.handle('offline-audio', (request) => {
    try {
      let raw = request.url.slice('offline-audio://'.length).split('?')[0].replace(/\/+$/, '');
      if (raw.startsWith('track/')) raw = raw.slice(6);
      let trackId;
      try { trackId = decodeURIComponent(raw); } catch { return new Response('Invalid track id', { status: 400 }); }
      if (!isValidTrackId(trackId)) {
        return new Response('Invalid track id', { status: 400 });
      }
      const filePath = findOfflineFile(trackId);
      if (!filePath) {
        return new Response('Not found', { status: 404 });
      }
      // Prevent path traversal
      if (!isInsideDir(filePath, getOfflineDir())) {
        return new Response('Forbidden', { status: 403 });
      }
      if (!OFFLINE_AUDIO_EXTS.has(path.extname(filePath).toLowerCase())) {
        return new Response('Forbidden', { status: 403 });
      }
      return serveAudioFile(filePath, request);
    } catch (e) {
      return new Response('Read error', { status: 500 });
    }
  });

  protocol.handle('local-audio', (request) => {
    try {
      let raw = request.url.slice('local-audio://'.length).split('?')[0].replace(/\/+$/, '');
      if (raw.startsWith('track/')) raw = raw.slice(6);
      else if (raw.startsWith('file/')) raw = raw.slice(5);
      let filePath = '';
      // New format: base64url encoded absolute path in path segment
      if (/^[A-Za-z0-9_-]+$/.test(raw)) {
        try {
          filePath = Buffer.from(raw, 'base64url').toString('utf8');
        } catch {}
      }
      // Legacy format: encodeURIComponent(path)
      if (!filePath || !path.isAbsolute(filePath)) {
        try { filePath = decodeURIComponent(raw); } catch { filePath = ''; }
      }
      if (/^\/[A-Za-z]:/.test(filePath)) filePath = filePath.slice(1);
      if (!filePath) return new Response('Invalid path', { status: 400 });
      if (!AUDIO_EXTS.has(path.extname(filePath).toLowerCase())) {
        return new Response('Unsupported file type', { status: 403 });
      }
      if (!fs.existsSync(filePath)) {
        return new Response('Not found', { status: 404 });
      }
      return serveAudioFile(filePath, request);
    } catch (e) {
      return new Response('Read error', { status: 500 });
    }
  });

  createWindow();
  createTray();
  setupDiscordRPC();
  setupAutoUpdater();
  registerGlobalShortcuts();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
});

app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});

app.on('before-quit', () => { isQuitting = true; });

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (tray) try { tray.destroy(); } catch {}
  if (discordClient) {
    try { discordClient.destroy(); } catch (e) {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && isQuitting) app.quit();
});

// IPC Handlers
ipcMain.on('window-minimize', () => mainWindow?.minimize());
ipcMain.on('window-maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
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
ipcMain.handle('tray-show', () => { mainWindow?.show(); mainWindow?.focus(); });
ipcMain.handle('app-get-version', () => app.getVersion());

ipcMain.on('discord-rpc-set', (_event, activity) => updateDiscordActivity(activity));
ipcMain.on('discord-rpc-clear', () => {
  if (discordClient && discordClient.user) {
    try { Promise.resolve(discordClient.clearActivity()).catch(() => {}); } catch {}
  }
});

ipcMain.handle('track-download', async (_event, track) => {
  let tmpPath = null;
  try {
    if (!track?.id || !track?.streamUrl) throw new Error('Invalid track data');
    if (!isValidTrackId(track.id)) throw new Error('Invalid track ID format');
    // Basic URL validation
    let parsedUrl;
    try { parsedUrl = new URL(track.streamUrl); } catch { throw new Error('Invalid stream URL'); }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Unsupported protocol');

    const offlineDir = getOfflineDir();

    // Use Electron's net module for proper auth, redirect, and CORS handling
    const response = await net.fetch(track.streamUrl, { headers: { 'Accept-Encoding': 'identity' } });

    if (!response.ok) {
      throw new Error(`Download failed with HTTP ${response.status}: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length < 1024) {
      throw new Error('Downloaded file is too small, likely an error response');
    }

    // Prefer magic-byte sniffing (actual audio format), then content-type, then container hint
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const ext = sniffAudioExt(buffer) || extFromContentType(contentType) || extFromContainer(track.container) || '.mp3';
    const filePath = path.join(offlineDir, `${track.id}${ext}`);

    // Atomic write: write to temp then rename
    tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, filePath);
    tmpPath = null;

    // Clean up legacy/old extension files for this track id
    try {
      fs.readdirSync(offlineDir)
        .filter(f => f.startsWith(`${track.id}.`) && f !== path.basename(filePath))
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
      imageUrl: track.imageUrl || '',
      streamUrl: track.streamUrl,
      container: track.container || '',
      downloadedAt: Date.now(),
      localPath: filePath,
      fileSize: buffer.length,
    };
    saveOfflineMetadata(meta);

    return { success: true, track: meta[track.id] };
  } catch (err) {
    console.error('Download failed:', err);
    // Only clean up the partial temp file - never delete a previously downloaded good file
    if (tmpPath) {
      try { if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath); } catch {}
    }
    return { success: false, error: err.message };
  }
});

ipcMain.handle('track-get-offline', () => {
  const meta = readOfflineMetadata();
  let changed = false;
  // Migrate legacy entries that still point to missing/old paths
  Object.values(meta).forEach(m => {
    if (!m || !m.id) return;
    if (!m.localPath || !fs.existsSync(m.localPath)) {
      const found = findOfflineFile(m.id);
      if (found) {
        m.localPath = found;
        changed = true;
      }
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
    const filePath = findOfflineFile(trackId) || path.join(offlineDir, `${trackId}.audio`);
    if (filePath && !isInsideDir(filePath, offlineDir)) return { success: false, error: 'Forbidden' };
    if (filePath && fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    // Also clean any other variants
    try {
      fs.readdirSync(offlineDir).filter(f => f.startsWith(trackId + '.')).forEach(f => {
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

// Auto-updater IPC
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

ipcMain.on('update-install', () => {
  if (!autoUpdater) return;
  if (updateState.status !== 'downloaded') return;
  isQuitting = true;
  try {
    autoUpdater.quitAndInstall(false, true);
  } catch (e) {
    isQuitting = false;
    console.log('quitAndInstall failed:', e.message);
  }
});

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

ipcMain.handle('local-scan', async (_e, folderPath) => {
  const target = folderPath || loadLocalFolderPath();
  if (!target || !fs.existsSync(target)) return [];
  try {
    if (!fs.statSync(target).isDirectory()) return [];
  } catch { return []; }
  const results = [];
  const MAX_RESULTS = 500;
  function walk(dir) {
    if (results.length >= MAX_RESULTS) return;
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of entries) {
        if (results.length >= MAX_RESULTS) break;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          if (ent.name.startsWith('.')) continue;
          walk(full);
        } else if (ent.isFile()) {
          const ext = path.extname(ent.name).toLowerCase();
          if (AUDIO_EXTS.has(ext)) {
            let base = path.basename(ent.name, ext);
            // Strip leading track numbers like "01 - ", "01. ", "01_"
            base = base.replace(/^\d{1,3}[\s._-]+/, '').trim() || base;
            // Try "Artist - Title" parsing
            let artist = 'Bilinmeyen Sanatçı';
            let title = base;
            if (base.includes(' - ')) {
              const parts = base.split(' - ');
              artist = parts[0].trim() || artist;
              title = parts.slice(1).join(' - ').trim() || title;
            }
            let stat;
            try { stat = fs.statSync(full); } catch { continue; }
            const hash = crypto.createHash('sha1').update(full).digest('hex').slice(0, 24);
            const streamUrl = `local-audio://track/${Buffer.from(full, 'utf8').toString('base64url')}`;
            results.push({
              id: `local-${hash}`,
              title,
              artist,
              artistId: '',
              album: path.basename(path.dirname(full)) || 'Yerel Albüm',
              albumId: '',
              duration: 0,
              genres: [],
              streamUrl,
              fallbackUrl: streamUrl,
              imageUrl: null,
              isLocal: true,
              localPath: full,
              fileSize: stat.size,
            });
          }
        }
      }
    } catch {}
  }
  walk(target);
  results.sort((a, b) => a.artist.localeCompare(b.artist, 'tr-TR') || a.title.localeCompare(b.title, 'tr-TR'));
  return results.slice(0, MAX_RESULTS);
});
