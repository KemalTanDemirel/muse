/**
 * Local Storage and Cache Manager
 */

const STORAGE_KEYS = {
  SERVER_CONFIG: 'muse_server_config',
  VOLUME: 'muse_volume',
  MUTED: 'muse_muted',
  SHUFFLE: 'muse_shuffle',
  REPEAT: 'muse_repeat',
  FAVORITES: 'muse_favorites',
};

export const Storage = {
  getServerConfig() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SERVER_CONFIG);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  },

  saveServerConfig(config) {
    localStorage.setItem(STORAGE_KEYS.SERVER_CONFIG, JSON.stringify(config));
  },

  clearServerConfig() {
    localStorage.removeItem(STORAGE_KEYS.SERVER_CONFIG);
  },

  getVolume() {
    const val = localStorage.getItem(STORAGE_KEYS.VOLUME);
    return val !== null ? parseFloat(val) : 0.8;
  },

  setVolume(vol) {
    localStorage.setItem(STORAGE_KEYS.VOLUME, vol.toString());
  },

  getMuted() {
    return localStorage.getItem(STORAGE_KEYS.MUTED) === 'true';
  },

  setMuted(muted) {
    localStorage.setItem(STORAGE_KEYS.MUTED, muted.toString());
  },

  getShuffle() {
    return localStorage.getItem(STORAGE_KEYS.SHUFFLE) === 'true';
  },

  setShuffle(shuffle) {
    localStorage.setItem(STORAGE_KEYS.SHUFFLE, shuffle.toString());
  },

  getRepeat() {
    return localStorage.getItem(STORAGE_KEYS.REPEAT) || 'off'; // 'off' | 'all' | 'one'
  },

  setRepeat(repeat) {
    localStorage.setItem(STORAGE_KEYS.REPEAT, repeat);
  },

  getFavorites() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FAVORITES);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  saveFavorites(favs) {
    localStorage.setItem(STORAGE_KEYS.FAVORITES, JSON.stringify(favs));
  },
};
