const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Window controls
  minimize: () => ipcRenderer.send('window-minimize'),
  maximize: () => ipcRenderer.send('window-maximize'),
  close: () => ipcRenderer.send('window-close'),
  isMaximized: () => ipcRenderer.invoke('window-is-maximized'),
  onMaximizeChange: (callback) => {
    const handler = (_event, isMax) => callback(isMax);
    ipcRenderer.on('window-maximize-changed', handler);
    return () => ipcRenderer.removeListener('window-maximize-changed', handler);
  },

  // Discord Rich Presence
  setDiscordRPC: (activity) => ipcRenderer.send('discord-rpc-set', activity),
  clearDiscordRPC: () => ipcRenderer.send('discord-rpc-clear'),

  // Media Keys
  onMediaKey: (callback) => {
    const handler = (_event, key) => callback(key);
    ipcRenderer.on('media-key-pressed', handler);
    return () => ipcRenderer.removeListener('media-key-pressed', handler);
  },

  // Offline Caching / Downloads
  downloadTrack: (trackData) => ipcRenderer.invoke('track-download', trackData),
  getOfflineTracks: () => ipcRenderer.invoke('track-get-offline'),
  deleteOfflineTrack: (trackId) => ipcRenderer.invoke('track-delete-offline', trackId),
  getOfflineAudioUrl: (trackId) => ipcRenderer.invoke('track-get-offline-url', trackId),

  // Mini player & Tray
  toggleMiniPlayer: (enable) => ipcRenderer.invoke('mini-player-toggle', enable),
  isMiniPlayer: () => ipcRenderer.invoke('mini-player-is'),
  showWindow: () => ipcRenderer.invoke('tray-show'),
  quitApp: () => ipcRenderer.send('window-quit'),
  onMiniPlayerToggled: (callback) => {
    const handler = (_event, val) => callback(val);
    ipcRenderer.on('mini-player-toggled', handler);
    return () => ipcRenderer.removeListener('mini-player-toggled', handler);
  },

  // Local folder (no Jellyfin)
  selectLocalFolder: () => ipcRenderer.invoke('local-select-folder'),
  setLocalFolder: (p) => ipcRenderer.invoke('local-set-folder', p),
  getLocalFolder: () => ipcRenderer.invoke('local-get-folder'),
  scanLocalFolder: (p) => ipcRenderer.invoke('local-scan', p),

  // Auto-updater
  getAppVersion: () => ipcRenderer.invoke('app-get-version'),
  getUpdateState: () => ipcRenderer.invoke('update-get-state'),
  checkForUpdate: () => ipcRenderer.invoke('update-check'),
  installUpdate: () => ipcRenderer.send('update-install'),
  onUpdateStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },

  // Platform info
  isElectron: true,
  platform: process.platform,
});
