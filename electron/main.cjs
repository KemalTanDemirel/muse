const { app, BrowserWindow, ipcMain, globalShortcut, protocol, net, dialog } = require('electron');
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

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    backgroundColor: '#121212',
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

app.whenReady().then(() => {
  protocol.handle('offline-audio', (request) => {
    const rawId = request.url.replace('offline-audio://', '').split('?')[0];
    if (!isValidTrackId(rawId)) {
      return new Response('Invalid track id', { status: 400 });
    }
    const filePath = path.join(getOfflineDir(), `${rawId}.audio`);
    // Prevent path traversal
    if (!filePath.startsWith(getOfflineDir())) {
      return new Response('Forbidden', { status: 403 });
    }
    if (!fs.existsSync(filePath)) {
      return new Response('Not found', { status: 404 });
    }
    return net.fetch(`file://${filePath}`);
  });

  createWindow();
  setupDiscordRPC();
  setupAutoUpdater();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (discordClient) {
    try { discordClient.destroy(); } catch (e) {}
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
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
ipcMain.on('window-close', () => mainWindow?.close());
ipcMain.handle('window-is-maximized', () => mainWindow?.isMaximized() || false);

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
    const filePath = path.join(offlineDir, `${track.id}.audio`);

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
    const filePath = path.join(getOfflineDir(), `${track.id}.audio`);
    if (fs.existsSync(filePath)) {
      try { fs.unlinkSync(filePath); } catch (e) {}
    }
    return { success: false, error: err.message };
  }
});

ipcMain.handle('track-get-offline', () => {
  const meta = readOfflineMetadata();
  return Object.values(meta);
});

ipcMain.handle('track-delete-offline', (_event, trackId) => {
  try {
    if (!isValidTrackId(trackId)) return { success: false, error: 'Invalid track ID' };
    const meta = readOfflineMetadata();
    const filePath = path.join(getOfflineDir(), `${trackId}.audio`);
    if (!filePath.startsWith(getOfflineDir())) return { success: false, error: 'Forbidden' };
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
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
