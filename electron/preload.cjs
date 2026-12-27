const { contextBridge, ipcRenderer, webUtils } = require('electron');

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

  // Window/taskbar playback state
  setPlayerState: (state) => ipcRenderer.send('player-state', state),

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

  // Local folder / library (no Jellyfin required)
  selectLocalFolder: () => ipcRenderer.invoke('local-select-folder'),
  setLocalFolder: (p) => ipcRenderer.invoke('local-set-folder', p),
  getLocalFolder: () => ipcRenderer.invoke('local-get-folder'),
  scanLocalFolder: (p, opts) => ipcRenderer.invoke('local-scan', p, opts),
  getCachedLocalTracks: () => ipcRenderer.invoke('local-get-cached'),
  getLocalCacheInfo: () => ipcRenderer.invoke('local-get-cache-info'),
  onLocalScanProgress: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('local-scan-progress', handler);
    return () => ipcRenderer.removeListener('local-scan-progress', handler);
  },
  onLocalLibraryChanged: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('local-library-changed', handler);
    return () => ipcRenderer.removeListener('local-library-changed', handler);
  },
  resolveLocalPaths: (paths) => ipcRenderer.invoke('local-resolve-paths', paths),
  pickLocalFiles: () => ipcRenderer.invoke('local-pick-files'),
  updateLocalTags: (payload) => ipcRenderer.invoke('local-update-tags', payload),
  renameLocalFiles: (payload) => ipcRenderer.invoke('local-rename-files', payload),
  showInFolder: (localPath) => ipcRenderer.invoke('local-show-in-folder', localPath),
  getLocalLyrics: (localPath) => ipcRenderer.invoke('local-get-lyrics', localPath),
  getLocalFileInfo: (localPath) => ipcRenderer.invoke('local-get-info', localPath),
  getFfmpegStatus: () => ipcRenderer.invoke('local-ffmpeg-status'),
  convertFile: (payload) => ipcRenderer.invoke('local-convert-file', payload),

  // Desktop integration / files
  getPathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return file?.path || '';
    }
  },
  getPendingFiles: () => ipcRenderer.invoke('app-get-pending-files'),
  onOpenFiles: (callback) => {
    const handler = (_event, files) => callback(files);
    ipcRenderer.on('open-files', handler);
    return () => ipcRenderer.removeListener('open-files', handler);
  },
  saveTextFile: (suggestedName, content, filters) => ipcRenderer.invoke('file-save-text', { suggestedName, content, filters }),
  openTextFile: (filters) => ipcRenderer.invoke('file-open-text', filters),
  readTextFile: (filePath) => ipcRenderer.invoke('file-read-text', filePath),

  // App settings / backup / Last.fm
  getAppSettings: () => ipcRenderer.invoke('app-get-settings'),
  setStartup: (enabled) => ipcRenderer.invoke('app-set-startup', enabled),
  ensureDesktopShortcut: () => ipcRenderer.invoke('app-ensure-desktop-shortcut'),
  registerFileAssociations: () => ipcRenderer.invoke('app-register-file-associations'),
  exportBackup: (data) => ipcRenderer.invoke('backup-export', data),
  importBackup: () => ipcRenderer.invoke('backup-import'),
  lastFmConnect: (payload) => ipcRenderer.invoke('lastfm-connect', payload),
  lastFmDisconnect: () => ipcRenderer.invoke('lastfm-disconnect'),
  lastFmNowPlaying: (track) => ipcRenderer.invoke('lastfm-now-playing', track),
  lastFmScrobble: (track) => ipcRenderer.invoke('lastfm-scrobble', track),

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
