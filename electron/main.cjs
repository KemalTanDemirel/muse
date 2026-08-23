const { app, BrowserWindow, ipcMain, globalShortcut, protocol, net } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');

let mainWindow = null;
let discordClient = null;
const DISCORD_CLIENT_ID = '1215438888888888888';

function setupDiscordRPC() {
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
      webSecurity: false, // Disables CORS restrictions for local home server IPs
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

app.whenReady().then(() => {
  protocol.handle('offline-audio', (request) => {
    const trackId = request.url.replace('offline-audio://', '').split('?')[0];
    const filePath = path.join(getOfflineDir(), `${trackId}.audio`);
    return net.fetch(`file://${filePath}`);
  });

  createWindow();
  setupDiscordRPC();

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
    const offlineDir = getOfflineDir();
    const filePath = path.join(offlineDir, `${track.id}.audio`);

    await new Promise((resolve, reject) => {
      const fileStream = fs.createWriteStream(filePath);
      const client = track.streamUrl.startsWith('https') ? https : http;
      
      const req = client.get(track.streamUrl, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          client.get(res.headers.location, (redRes) => {
            redRes.pipe(fileStream);
            fileStream.on('finish', () => fileStream.close(resolve));
          }).on('error', reject);
          return;
        }
        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close(resolve);
        });
      });

      req.on('error', (err) => {
        fs.unlink(filePath, () => {});
        reject(err);
      });
    });

    const meta = readOfflineMetadata();
    meta[track.id] = {
      ...track,
      downloadedAt: Date.now(),
      localPath: filePath,
    };
    saveOfflineMetadata(meta);

    return { success: true, track: meta[track.id] };
  } catch (err) {
    console.error('Download failed:', err);
    return { success: false, error: err.message };
  }
});

ipcMain.handle('track-get-offline', () => {
  const meta = readOfflineMetadata();
  return Object.values(meta);
});

ipcMain.handle('track-delete-offline', (_event, trackId) => {
  try {
    const meta = readOfflineMetadata();
    const filePath = path.join(getOfflineDir(), `${trackId}.audio`);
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
  const meta = readOfflineMetadata();
  if (meta[trackId]) {
    return `offline-audio://${trackId}`;
  }
  return null;
});
