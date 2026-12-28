/**
 * Local Storage and Cache Manager - with safe handling and light obfuscation for server config
 */

import { compactTrack } from './trackUtils';

const STORAGE_KEYS = {
  SERVER_CONFIG: 'muse_server_config',
  VOLUME: 'muse_volume',
  MUTED: 'muse_muted',
  SHUFFLE: 'muse_shuffle',
  REPEAT: 'muse_repeat',
  FAVORITES: 'muse_favorites',
  PLAY_HISTORY: 'muse_play_history',
  LOCAL_PLAYLISTS: 'muse_local_playlists',
  SESSION: 'muse_session',
  STATS: 'muse_listening_stats',
  SETTINGS: 'muse_settings',
  SEARCH_HISTORY: 'muse_search_history',
  RADIO_FAVORITES: 'muse_radio_favorites',
  RADIO_RECENT: 'muse_radio_recent',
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
    return true;
  } catch (e) {
    console.warn(`Storage quota exceeded or unavailable for ${key}:`, e.message);
    return false;
  }
}

function getJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function compactStatsTrack(track) {
  return {
    id: track.id,
    title: track.title || '',
    artist: track.artist || '',
    artistId: track.artistId || '',
    album: track.album || '',
    albumId: track.albumId || '',
    albumArtist: track.albumArtist || track.artist || '',
    duration: track.duration || 0,
    genres: track.genres || [],
    year: track.year || 0,
    trackNumber: track.trackNumber || 1,
    discNumber: track.discNumber || 1,
    imageUrl: track.imageUrl || '',
    streamUrl: track.streamUrl || '',
    fallbackUrl: track.fallbackUrl || '',
    container: track.container || '',
    isLocal: !!track.isLocal,
    source: track.source || '',
    isLive: !!track.isLive,
    localPath: track.localPath || '',
    unsupported: !!track.unsupported,
  };
}

export const Storage = {
  keys: STORAGE_KEYS,
  todayKey,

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

  /* ------------------------------ Settings ------------------------------- */

  getSettings() {
    const data = getJson(STORAGE_KEYS.SETTINGS, {});
    return data && typeof data === 'object' ? data : {};
  },

  saveSettings(settings) {
    safeSet(STORAGE_KEYS.SETTINGS, JSON.stringify(settings || {}));
  },

  /* --------------------------- Local playlists --------------------------- */

  getLocalPlaylists() {
    const data = getJson(STORAGE_KEYS.LOCAL_PLAYLISTS, []);
    return Array.isArray(data) ? data.filter(p => p && typeof p === 'object' && p.id) : [];
  },

  saveLocalPlaylists(playlists) {
    if (!Array.isArray(playlists)) return false;
    return safeSet(STORAGE_KEYS.LOCAL_PLAYLISTS, JSON.stringify(playlists));
  },

  /* ------------------------------ Session -------------------------------- */

  getSession() {
    const data = getJson(STORAGE_KEYS.SESSION, null);
    if (!data || typeof data !== 'object' || !data.track) return null;
    return data;
  },

  saveSession(session) {
    if (!session || !session.track) return;
    safeSet(STORAGE_KEYS.SESSION, JSON.stringify(session));
  },

  clearSession() {
    try { localStorage.removeItem(STORAGE_KEYS.SESSION); } catch {}
  },

  /* --------------------------- Listening stats --------------------------- */

  getStats() {
    const data = getJson(STORAGE_KEYS.STATS, null);
    if (!data || typeof data !== 'object') {
      return { tracks: {}, daily: {}, totalSeconds: 0, totalPlays: 0 };
    }
    return {
      tracks: data.tracks && typeof data.tracks === 'object' ? data.tracks : {},
      daily: data.daily && typeof data.daily === 'object' ? data.daily : {},
      totalSeconds: Number(data.totalSeconds) || 0,
      totalPlays: Number(data.totalPlays) || 0,
    };
  },

  saveStats(stats) {
    safeSet(STORAGE_KEYS.STATS, JSON.stringify(stats));
  },

  recordPlay(track) {
    if (!track?.id) return this.getStats();
    const stats = this.getStats();
    const id = track.id;
    const existing = stats.tracks[id] || {};
    const now = Date.now();
    stats.tracks[id] = {
      ...existing,
      ...compactStatsTrack(track),
      playCount: (existing.playCount || 0) + 1,
      totalTime: existing.totalTime || 0,
      firstPlayed: existing.firstPlayed || now,
      lastPlayed: now,
    };
    stats.totalPlays = (stats.totalPlays || 0) + 1;
    this.saveStats(stats);
    return stats;
  },

  addListeningTime(track, seconds) {
    const sec = Number(seconds);
    if (!track?.id || !Number.isFinite(sec) || sec <= 0) return this.getStats();
    const stats = this.getStats();
    const id = track.id;
    const existing = stats.tracks[id] || {
      ...compactStatsTrack(track),
      playCount: 0,
      totalTime: 0,
      firstPlayed: Date.now(),
      lastPlayed: Date.now(),
    };
    existing.totalTime = (existing.totalTime || 0) + sec;
    // Refresh lightweight metadata if it was missing
    if (!existing.title && track.title) {
      Object.assign(existing, compactStatsTrack(track), {
        playCount: existing.playCount || 0,
        totalTime: existing.totalTime,
        firstPlayed: existing.firstPlayed,
        lastPlayed: existing.lastPlayed,
      });
    }
    stats.tracks[id] = existing;
    stats.totalSeconds = (stats.totalSeconds || 0) + sec;
    const day = todayKey();
    stats.daily[day] = (stats.daily[day] || 0) + sec;
    this.saveStats(stats);
    return stats;
  },

  resetStats() {
    const empty = { tracks: {}, daily: {}, totalSeconds: 0, totalPlays: 0 };
    this.saveStats(empty);
    return empty;
  },

  /* --------------------------- Search history ---------------------------- */

  getSearchHistory() {
    const data = getJson(STORAGE_KEYS.SEARCH_HISTORY, []);
    return Array.isArray(data) ? data.filter(s => typeof s === 'string').slice(0, 12) : [];
  },

  pushSearchHistory(query) {
    const q = String(query || '').trim();
    if (q.length < 2) return;
    const hist = this.getSearchHistory().filter(item => item.toLocaleLowerCase('tr-TR') !== q.toLocaleLowerCase('tr-TR'));
    hist.unshift(q);
    safeSet(STORAGE_KEYS.SEARCH_HISTORY, JSON.stringify(hist.slice(0, 12)));
  },

  clearSearchHistory() {
    try { localStorage.removeItem(STORAGE_KEYS.SEARCH_HISTORY); } catch {}
  },

  /* ------------------------------- Radio ---------------------------------- */

  getRadioFavorites() {
    const data = getJson(STORAGE_KEYS.RADIO_FAVORITES, []);
    if (!Array.isArray(data)) return [];
    return data
      .filter(item => item && typeof item === 'object' && typeof item.id === 'string')
      .slice(0, 200);
  },

  saveRadioFavorites(list) {
    if (!Array.isArray(list)) return false;
    const deduped = [];
    const seen = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }
    return safeSet(STORAGE_KEYS.RADIO_FAVORITES, JSON.stringify(deduped.slice(0, 200)));
  },

  saveRadioRecent(list) {
    if (!Array.isArray(list)) return false;
    const deduped = [];
    const seen = new Set();
    for (const item of list) {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string' || seen.has(item.id)) continue;
      seen.add(item.id);
      deduped.push(item);
    }
    return safeSet(STORAGE_KEYS.RADIO_RECENT, JSON.stringify(deduped.slice(0, 50)));
  },

  toggleRadioFavorite(track) {
    const id = track?.id;
    if (typeof id !== 'string') return this.getRadioFavorites();
    const current = this.getRadioFavorites();
    const next = current.some(item => item.id === id)
      ? current.filter(item => item.id !== id)
      : [compactTrack(track), ...current].filter(Boolean).slice(0, 200);
    this.saveRadioFavorites(next);
    return next;
  },

  isRadioFavorite(id) {
    if (typeof id !== 'string') return false;
    return this.getRadioFavorites().some(item => item.id === id);
  },

  getRadioRecent() {
    const data = getJson(STORAGE_KEYS.RADIO_RECENT, []);
    if (!Array.isArray(data)) return [];
    return data
      .filter(item => item && typeof item === 'object' && typeof item.id === 'string')
      .slice(0, 50);
  },

  pushRadioRecent(track) {
    const compact = compactTrack(track);
    if (!compact || typeof compact.id !== 'string') return;
    const next = [compact, ...this.getRadioRecent().filter(item => item.id !== compact.id)].slice(0, 50);
    safeSet(STORAGE_KEYS.RADIO_RECENT, JSON.stringify(next));
  },

  clearRadioRecent() {
    try { localStorage.removeItem(STORAGE_KEYS.RADIO_RECENT); } catch {}
  },

  /* ------------------------------ Backup --------------------------------- */

  exportData() {
    return {
      app: 'Muse',
      schema: 1,
      exportedAt: new Date().toISOString(),
      favorites: this.getFavorites(),
      playlists: this.getLocalPlaylists(),
      stats: this.getStats(),
      settings: this.getSettings(),
      searchHistory: this.getSearchHistory(),
      playHistory: this.getPlayHistory(),
      radioFavorites: this.getRadioFavorites(),
      radioRecent: this.getRadioRecent(),
      volume: this.getVolume(),
      muted: this.getMuted(),
      shuffle: this.getShuffle(),
      repeat: this.getRepeat(),
      session: this.getSession(),
    };
  },

  importData(data) {
    if (!data || typeof data !== 'object') throw new Error('Geçersiz yedek verisi');
    let applied = 0;
    if (Array.isArray(data.favorites)) { this.saveFavorites(data.favorites); applied++; }
    if (Array.isArray(data.playlists)) { this.saveLocalPlaylists(data.playlists); applied++; }
    if (data.stats && typeof data.stats === 'object') { this.saveStats({
      tracks: data.stats.tracks || {},
      daily: data.stats.daily || {},
      totalSeconds: Number(data.stats.totalSeconds) || 0,
      totalPlays: Number(data.stats.totalPlays) || 0,
    }); applied++; }
    if (data.settings && typeof data.settings === 'object') { this.saveSettings(data.settings); applied++; }
    if (Array.isArray(data.searchHistory)) { safeSet(STORAGE_KEYS.SEARCH_HISTORY, JSON.stringify(data.searchHistory.slice(0, 12))); applied++; }
    if (Array.isArray(data.playHistory)) { safeSet(STORAGE_KEYS.PLAY_HISTORY, JSON.stringify(data.playHistory.slice(0, 200))); applied++; }
    if (Array.isArray(data.radioFavorites)) { this.saveRadioFavorites(data.radioFavorites); applied++; }
    if (Array.isArray(data.radioRecent)) { this.saveRadioRecent(data.radioRecent); applied++; }
    if (Number.isFinite(Number(data.volume))) this.setVolume(data.volume);
    if (typeof data.muted === 'boolean') this.setMuted(data.muted);
    if (typeof data.shuffle === 'boolean') this.setShuffle(data.shuffle);
    if (['off', 'all', 'one'].includes(data.repeat)) this.setRepeat(data.repeat);
    if (data.session && typeof data.session === 'object') this.saveSession(data.session);
    return { applied };
  },
};
