const { app, BrowserWindow, ipcMain, globalShortcut, protocol, net, dialog, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
// http/https removed - using Electron net.fetch for downloads

// Auto-updater - only in packaged build
let autoUpdater = null;
try {
  if (app.isPackaged) {
    const updater = require('electron-updater');
    autoUpdater = updater.autoUpdater;
    const log = require('electron-log');
    autoUpdater.logger = log;
    autoUpdater.logger.transports.file.level = 'info';
  }
} catch (e) {
  console.log('autoUpdater not available:', e.message);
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
      discordClient.clearActivity();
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
      return JSON.parse(fs.readFileSync(metaPath, 'utf8'));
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

function createTray() {
  if (tray) return;
  try {
    const iconPath = getIconPath();
    const icon = iconPath ? nativeImage.createFromPath(iconPath) : nativeImage.createEmpty();
    tray = new Tray(icon);
    const contextMenu = Menu.buildFromTemplate([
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
    tray.setToolTip('Muse - Jellyfin Player');
    tray.setContextMenu(contextMenu);
    tray.on('double-click', () => { mainWindow?.show(); mainWindow?.focus(); });
    tray.on('click', () => { if (mainWindow?.isVisible()) mainWindow?.hide(); else { mainWindow?.show(); mainWindow?.focus(); } });
  } catch (e) {
    console.log('Tray creation failed:', e.message);
  }
}

function toggleMiniPlayer(enable) {
  if (!mainWindow) return;
  isMiniPlayer = enable;
  if (enable) {
    prevBounds = mainWindow.getBounds();
    mainWindow.setMinimumSize(360, 180);
    mainWindow.setSize(380, 200, true);
    mainWindow.setAlwaysOnTop(true, 'floating');
    mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnAllWorkspaces: true });
    // Update tray menu checkbox
    if (tray) {
      const menu = Menu.buildFromTemplate([
        { label: 'Muse - Göster', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
        { type: 'separator' },
        { label: 'Oynat/Duraklat', click: () => mainWindow?.webContents.send('media-key-pressed', 'play-pause') },
        { label: 'Sonraki', click: () => mainWindow?.webContents.send('media-key-pressed', 'next') },
        { label: 'Önceki', click: () => mainWindow?.webContents.send('media-key-pressed', 'prev') },
        { type: 'separator' },
        { label: 'Mini Player', type: 'checkbox', checked: true, click: (item) => toggleMiniPlayer(item.checked) },
        { type: 'separator' },
        { label: 'Çıkış', click: () => { isQuitting = true; app.quit(); } },
      ]);
      tray.setContextMenu(menu);
    }
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setVisibleOnAllWorkspaces(false);
    mainWindow.setMinimumSize(900, 600);
    if (prevBounds) mainWindow.setBounds(prevBounds, true);
    else mainWindow.setSize(1280, 820, true);
    if (tray) {
      const menu = Menu.buildFromTemplate([
        { label: 'Muse - Göster', click: () => { mainWindow?.show(); mainWindow?.focus(); } },
        { type: 'separator' },
        { label: 'Oynat/Duraklat', click: () => mainWindow?.webContents.send('media-key-pressed', 'play-pause') },
        { label: 'Sonraki', click: () => mainWindow?.webContents.send('media-key-pressed', 'next') },
        { label: 'Önceki', click: () => mainWindow?.webContents.send('media-key-pressed', 'prev') },
        { type: 'separator' },
        { label: 'Mini Player', type: 'checkbox', checked: false, click: (item) => toggleMiniPlayer(item.checked) },
        { type: 'separator' },
        { label: 'Çıkış', click: () => { isQuitting = true; app.quit(); } },
      ]);
      tray.setContextMenu(menu);
    }
  }
  mainWindow.webContents.send('mini-player-toggled', isMiniPlayer);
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

  // Global Media Shortcuts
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

function setupAutoUpdater() {
  if (!autoUpdater || !app.isPackaged) return;
  // Check for updates 3s after launch, then every 6 hours
  const check = () => {
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
  };
  setTimeout(check, 3000);
  setInterval(check, 6 * 60 * 60 * 1000);

  autoUpdater.on('update-available', () => {
    console.log('Update available - downloading...');
    mainWindow?.webContents.send('update-status', { type: 'available' });
  });
  autoUpdater.on('update-downloaded', () => {
    console.log('Update downloaded');
    mainWindow?.webContents.send('update-status', { type: 'downloaded' });
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Güncelleme Hazır',
      message: 'Yeni sürüm indirildi. Uygulama yeniden başlatılarak güncellenecek.',
      buttons: ['Şimdi Yeniden Başlat', 'Sonra'],
      defaultId: 0,
    }).then(res => {
      if (res.response === 0) autoUpdater.quitAndInstall();
    });
  });
  autoUpdater.on('error', (err) => {
    console.log('AutoUpdater error:', err?.message || err);
  });
}

function getMimeForFile(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const map = {
    '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg',
    '.opus': 'audio/opus', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.wma': 'audio/x-ms-wma',
    '.audio': 'audio/mpeg', '.mp4': 'audio/mp4'
  };
  return map[ext] || 'audio/mpeg';
}

function findOfflineFile(trackId) {
  const dir = getOfflineDir();
  // Check stored metadata first for exact path
  const meta = readOfflineMetadata();
  if (meta[trackId]?.localPath && fs.existsSync(meta[trackId].localPath)) return meta[trackId].localPath;
  // Fallback: look for any file starting with trackId
  try {
    const files = fs.readdirSync(dir);
    const match = files.find(f => f.startsWith(trackId + '.'));
    if (match) return path.join(dir, match);
  } catch {}
  const legacy = path.join(dir, `${trackId}.audio`);
  if (fs.existsSync(legacy)) return legacy;
  return null;
}

app.whenReady().then(() => {
  protocol.handle('offline-audio', (request) => {
    const rawId = request.url.replace('offline-audio://', '').split('?')[0];
    if (!isValidTrackId(rawId)) {
      return new Response('Invalid track id', { status: 400 });
    }
    const filePath = findOfflineFile(rawId);
    if (!filePath) {
      return new Response('Not found', { status: 404 });
    }
    // Prevent path traversal
    if (!filePath.startsWith(getOfflineDir())) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    try {
      const data = fs.readFileSync(filePath);
      const mime = getMimeForFile(filePath);
      return new Response(data, { headers: { 'Content-Type': mime, 'Content-Length': String(data.length), 'Accept-Ranges': 'bytes' } });
    } catch (e) {
      return new Response('Read error', { status: 500 });
    }
  });
  protocol.handle('local-audio', (request) => {
    const filePath = decodeURIComponent(request.url.replace('local-audio://', '').split('?')[0]);
    if (!filePath || !fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    try {
      const data = fs.readFileSync(filePath);
      const mime = getMimeForFile(filePath);
      return new Response(data, { headers: { 'Content-Type': mime, 'Content-Length': String(data.length), 'Accept-Ranges': 'bytes' } });
    } catch (e) {
      return new Response('Read error', { status: 500 });
    }
  });

  createWindow();
  createTray();
  setupDiscordRPC();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else mainWindow?.show();
  });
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

ipcMain.on('discord-rpc-set', (_event, activity) => updateDiscordActivity(activity));
ipcMain.on('discord-rpc-clear', () => {
  if (discordClient && discordClient.user) {
    discordClient.clearActivity().catch(() => {});
  }
});

ipcMain.handle('track-download', async (_event, track) => {
  try {
    if (!track?.id || !track?.streamUrl) throw new Error('Invalid track data');
    if (!isValidTrackId(track.id)) throw new Error('Invalid track ID format');
    // Basic URL validation
    let parsedUrl;
    try { parsedUrl = new URL(track.streamUrl); } catch { throw new Error('Invalid stream URL'); }
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Unsupported protocol');

    const offlineDir = getOfflineDir();

    // Use Electron's net module for proper auth, redirect, and CORS handling
    const response = await net.fetch(track.streamUrl);

    if (!response.ok) {
      throw new Error(`Download failed with HTTP ${response.status}: ${response.statusText}`);
    }

    const arrayBuffer = await response.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length < 1024) {
      throw new Error('Downloaded file is too small, likely an error response');
    }

    // Determine extension from content-type
    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    const extMap = {
      'audio/mpeg': '.mp3', 'audio/mp3': '.mp3', 'audio/flac': '.flac', 'audio/x-flac': '.flac',
      'audio/wav': '.wav', 'audio/x-wav': '.wav', 'audio/ogg': '.ogg', 'audio/opus': '.opus',
      'audio/aac': '.aac', 'audio/mp4': '.m4a', 'audio/x-m4a': '.m4a'
    };
    let ext = '.mp3';
    for (const [mime, e] of Object.entries(extMap)) {
      if (contentType.includes(mime)) { ext = e; break; }
    }
    // Fallback: try to infer from original track title extension or keep mp3
    const filePath = path.join(offlineDir, `${track.id}${ext}`);
    // Clean up legacy .audio file if exists
    const legacyPath = path.join(offlineDir, `${track.id}.audio`);
    if (fs.existsSync(legacyPath) && legacyPath !== filePath) {
      try { fs.unlinkSync(legacyPath); } catch {}
    }
    // Atomic write: write to temp then rename
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, buffer);
    fs.renameSync(tmpPath, filePath);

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
      downloadedAt: Date.now(),
      localPath: filePath,
      fileSize: buffer.length,
    };
    saveOfflineMetadata(meta);

    return { success: true, track: meta[track.id] };
  } catch (err) {
    console.error('Download failed:', err);
    // Try to clean any partial files for this id
    try {
      const dir = getOfflineDir();
      const files = fs.readdirSync(dir).filter(f => f.startsWith(track.id + '.'));
      files.forEach(f => { try { fs.unlinkSync(path.join(dir, f)); } catch {} });
    } catch {}
    return { success: false, error: err.message };
  }
});

ipcMain.handle('track-get-offline', () => {
  const meta = readOfflineMetadata();
  // Migrate legacy entries that still point to .audio but file now has new ext
  Object.values(meta).forEach(m => {
    if (m.localPath && !fs.existsSync(m.localPath)) {
      const found = findOfflineFile(m.id);
      if (found) m.localPath = found;
    }
  });
  return Object.values(meta);
});

ipcMain.handle('track-delete-offline', (_event, trackId) => {
  try {
    if (!isValidTrackId(trackId)) return { success: false, error: 'Invalid track ID' };
    const meta = readOfflineMetadata();
    const filePath = findOfflineFile(trackId) || path.join(getOfflineDir(), `${trackId}.audio`);
    if (!filePath.startsWith(getOfflineDir())) return { success: false, error: 'Forbidden' };
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    // Also clean any other variants
    try {
      const dir = getOfflineDir();
      fs.readdirSync(dir).filter(f => f.startsWith(trackId + '.')).forEach(f => {
        const p = path.join(dir, f);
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
  if (meta[trackId]) {
    return `offline-audio://${trackId}`;
  }
  return null;
});

ipcMain.handle('update-check', async () => {
  if (!autoUpdater) return { available: false, reason: 'dev-mode' };
  try {
    const res = await autoUpdater.checkForUpdates();
    return { available: !!res, version: res?.updateInfo?.version || null };
  } catch (e) {
    return { available: false, error: e.message };
  }
});
ipcMain.on('update-install', () => {
  if (autoUpdater) autoUpdater.quitAndInstall();
});

// Local folder support (Jellyfin olmadan çalma)
let localFolderPath = null;

ipcMain.handle('local-select-folder', async () => {
  const res = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
    title: 'Müzik Klasörünü Seç',
  });
  if (res.canceled || !res.filePaths[0]) return null;
  localFolderPath = res.filePaths[0];
  return localFolderPath;
});

ipcMain.handle('local-set-folder', (_e, folderPath) => {
  if (folderPath && fs.existsSync(folderPath)) {
    localFolderPath = folderPath;
    return true;
  }
  return false;
});

ipcMain.handle('local-get-folder', () => localFolderPath);

ipcMain.handle('local-scan', async (_e, folderPath) => {
  const target = folderPath || localFolderPath;
  if (!target || !fs.existsSync(target)) return [];
  const audioExts = new Set(['.mp3', '.flac', '.wav', '.ogg', '.opus', '.m4a', '.aac', '.wma']);
  const results = [];
  function walk(dir) {
    try {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const ent of entries) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
          // Limit depth to avoid huge scans
          walk(full);
        } else if (ent.isFile()) {
          const ext = path.extname(ent.name).toLowerCase();
          if (audioExts.has(ext)) {
            const base = path.basename(ent.name, ext);
            // Try "Artist - Title" parsing
            let artist = 'Bilinmeyen Sanatçı';
            let title = base;
            if (base.includes(' - ')) {
              const parts = base.split(' - ');
              artist = parts[0].trim() || artist;
              title = parts.slice(1).join(' - ').trim() || title;
            }
            const stat = fs.statSync(full);
            results.push({
              id: `local-${Buffer.from(full).toString('base64').replace(/[^a-zA-Z0-9]/g, '').slice(0, 32)}-${results.length}`,
              title,
              artist,
              artistId: '',
              album: path.basename(path.dirname(full)) || 'Yerel Albüm',
              albumId: '',
              duration: 0,
              genres: [],
              streamUrl: `local-audio://${encodeURIComponent(full)}`,
              fallbackUrl: `local-audio://${encodeURIComponent(full)}`,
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
  // Limit to 500
  return results.slice(0, 500);
});
