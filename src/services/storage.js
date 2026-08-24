/**
 * Local Storage and Cache Manager - with safe handling and light obfuscation for server config
 */

const STORAGE_KEYS = {
  SERVER_CONFIG: 'muse_server_config',
  VOLUME: 'muse_volume',
  MUTED: 'muse_muted',
  SHUFFLE: 'muse_shuffle',
  REPEAT: 'muse_repeat',
  FAVORITES: 'muse_favorites',
  PLAY_HISTORY: 'muse_play_history',
};

// Simple base64 obfuscation to avoid plain-text token in devtools at a glance
function encodeConfig(obj) {
  try {
    return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
  } catch {
    return JSON.stringify(obj);
  }
}

function decodeConfig(str) {
  if (!str) return null;
  try {
    // Try base64 first
    const decoded = decodeURIComponent(escape(atob(str)));
    return JSON.parse(decoded);
  } catch {
    try {
      return JSON.parse(str);
    } catch {
      return null;
    }
  }
}

function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch (e) {
    console.warn(`Storage quota exceeded or unavailable for ${key}:`, e.message);
  }
}

export const Storage = {
  getServerConfig() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SERVER_CONFIG);
      return decodeConfig(data);
    } catch {
      return null;
    }
  },

  saveServerConfig(config) {
    safeSet(STORAGE_KEYS.SERVER_CONFIG, encodeConfig(config));
  },

  clearServerConfig() {
    try {
      localStorage.removeItem(STORAGE_KEYS.SERVER_CONFIG);
    } catch {}
  },

  getVolume() {
    const val = localStorage.getItem(STORAGE_KEYS.VOLUME);
    const n = val !== null ? parseFloat(val) : 0.8;
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0.8;
  },

  setVolume(vol) {
    const clamped = Math.min(1, Math.max(0, Number(vol) || 0));
    safeSet(STORAGE_KEYS.VOLUME, clamped.toString());
  },

  getMuted() {
    return localStorage.getItem(STORAGE_KEYS.MUTED) === 'true';
  },

  setMuted(muted) {
    safeSet(STORAGE_KEYS.MUTED, String(!!muted));
  },

  getShuffle() {
    return localStorage.getItem(STORAGE_KEYS.SHUFFLE) === 'true';
  },

  setShuffle(shuffle) {
    safeSet(STORAGE_KEYS.SHUFFLE, String(!!shuffle));
  },

  getRepeat() {
    const v = localStorage.getItem(STORAGE_KEYS.REPEAT);
    return ['off', 'all', 'one'].includes(v) ? v : 'off';
  },

  setRepeat(repeat) {
    if (!['off', 'all', 'one'].includes(repeat)) return;
    safeSet(STORAGE_KEYS.REPEAT, repeat);
  },

  getFavorites() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.FAVORITES);
      const parsed = data ? JSON.parse(data) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  },

  saveFavorites(favs) {
    if (!Array.isArray(favs)) return;
    safeSet(STORAGE_KEYS.FAVORITES, JSON.stringify(favs));
  },

  getPlayHistory() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.PLAY_HISTORY);
      const parsed = data ? JSON.parse(data) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  },

  pushPlayHistory(trackId) {
    try {
      const hist = this.getPlayHistory();
      hist.unshift({ id: trackId, at: Date.now() });
      // Keep last 200
      const trimmed = hist.slice(0, 200);
      safeSet(STORAGE_KEYS.PLAY_HISTORY, JSON.stringify(trimmed));
    } catch {}
  },

  clearPlayHistory() {
    try { localStorage.removeItem(STORAGE_KEYS.PLAY_HISTORY); } catch {}
  },
};
