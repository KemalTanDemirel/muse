import React, { createContext, useContext, useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Storage } from '../services/storage';
import {
  reportPlaybackStart,
  reportPlaybackProgress,
  reportPlaybackStopped,
  toggleFavorite as apiToggleFavorite,
  getTrackLyrics,
} from '../services/jellyfin';
import { useAuth } from './AuthContext';
import { parseLrc } from '../services/lyrics';
import { useToast } from './ToastContext';
import { useSettings } from './SettingsContext';
import { getRecommendations } from '../services/recommendation';
import { compactTrack, compactTracks, isLocalTrack, isJellyfinTrack, isLiveTrack, isOnlineTrack } from '../services/trackUtils';
import { emitAppEvent, APP_EVENTS } from '../services/events';

const PlayerContext = createContext(null);

const EQ_FREQS = [60, 170, 350, 1000, 3500, 10000];
const EQ_TYPES = ['lowshelf', 'peaking', 'peaking', 'peaking', 'peaking', 'highshelf'];
const MAX_SESSION_QUEUE = 1500;

function getCueStart(track) {
  return Math.max(0, Number(track?.cueStart) || 0);
}

function getCueEnd(track) {
  return Math.max(0, Number(track?.cueEnd) || 0);
}

function getTrackDuration(track) {
  if (!track) return 0;
  if (track.hasCue && getCueEnd(track) > getCueStart(track)) {
    return Math.max(0, getCueEnd(track) - getCueStart(track));
  }
  return Math.max(0, Number(track.duration) || 0);
}

function computeReplayGain(track, mode) {
  if (!track || !mode || mode === 'off') return 1;
  let dB = null;
  let peak = null;
  if (mode === 'album') {
    dB = track.replayGainAlbumGain ?? track.replayGainTrackGain;
    peak = track.replayGainTrackPeak;
  } else {
    dB = track.replayGainTrackGain ?? track.replayGainAlbumGain;
    peak = track.replayGainTrackPeak;
  }
  if (!Number.isFinite(Number(dB)) || dB === null) return 1;
  const clampedDb = Math.max(-24, Math.min(24, Number(dB)));
  let linear = Math.pow(10, clampedDb / 20);
  if (Number.isFinite(Number(peak)) && Number(peak) > 0) {
    linear = Math.min(linear, 0.985 / Number(peak));
  }
  return Math.max(0.05, Math.min(4, linear));
}

export function PlayerProvider({ children }) {
  const { isConnected, serverUrl, token, userId } = useAuth();
  let showToast = () => {};
  try { showToast = useToast().showToast; } catch {}
  const { settings, t } = useSettings();

  const [currentTrack, setCurrentTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(Storage.getVolume());
  const [isMuted, setIsMuted] = useState(Storage.getMuted());
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [isShuffle, setIsShuffle] = useState(Storage.getShuffle());
  const [repeatMode, setRepeatMode] = useState(Storage.getRepeat());
  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [lyrics, setLyrics] = useState([]);
  const [ambientColor, setAmbientColor] = useState('rgba(30, 215, 96, 0.18)');
  const [favorites, setFavorites] = useState(Storage.getFavorites());
  const [offlineTracks, setOfflineTracks] = useState([]);
  const [downloadingIds, setDownloadingIds] = useState(new Set());
  const [sleepTimer, setSleepTimerState] = useState({ mode: 'off', endsAt: null, minutes: 0 });
  const [sleepRemaining, setSleepRemaining] = useState(0);

  // Two audio elements: `direct` bypasses Web Audio (live/online streams and
  // EQ-off playback), `graph` is the only element ever connected to
  // createMediaElementSource (permanent routing, requires CORS-safe sources).
  const directAudioRef = useRef(null);
  const graphAudioRef = useRef(null);
  if (!directAudioRef.current) {
    const a = new Audio();
    a.preload = 'auto';
    directAudioRef.current = a;
    const g = new Audio();
    g.preload = 'auto';
    graphAudioRef.current = g;
  }
  const audioRef = useRef(null);
  if (!audioRef.current) audioRef.current = directAudioRef.current;

  // Live refs (avoid stale closures in global audio/keyboard handlers)
  const currentTrackRef = useRef(currentTrack);
  const isPlayingRef = useRef(isPlaying);
  const queueRef = useRef(queue);
  const queueIndexRef = useRef(queueIndex);
  const repeatModeRef = useRef(repeatMode);
  const shuffleRef = useRef(isShuffle);
  const favoritesRef = useRef(favorites);
  const settingsRef = useRef(settings);
  const volumeRef = useRef(volume);
  const mutedRef = useRef(isMuted);
  const currentTimeRef = useRef(0);
  const poolRef = useRef([]);
  const sleepTimerRef = useRef(sleepTimer);
  const showLyricsRef = useRef(showLyrics);
  const showQueueRef = useRef(showQueue);
  const hydratedRef = useRef(false);
  const actionsRef = useRef({});

  useEffect(() => { currentTrackRef.current = currentTrack; }, [currentTrack]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { queueIndexRef.current = queueIndex; }, [queueIndex]);
  useEffect(() => { repeatModeRef.current = repeatMode; }, [repeatMode]);
  useEffect(() => { shuffleRef.current = isShuffle; }, [isShuffle]);
  useEffect(() => { favoritesRef.current = favorites; }, [favorites]);
  settingsRef.current = settings;
  volumeRef.current = volume;
  mutedRef.current = isMuted;
  sleepTimerRef.current = sleepTimer;
  showLyricsRef.current = showLyrics;
  showQueueRef.current = showQueue;

  // Playback session bookkeeping
  const cueStartRef = useRef(0);
  const cueEndRef = useRef(0);
  const cueEndedGateRef = useRef(false);
  const endingRef = useRef(false);
  const pendingCueSeekRef = useRef(null);
  const pendingRestoreRef = useRef(null);
  const rgGainRef = useRef(1);
  const fadeMultiplierRef = useRef(1);
  const fadeTimerRef = useRef(null);
  const playRequestRef = useRef(0);
  const hasStartedRef = useRef(false);
  const playCountedRef = useRef(false);
  const scrobbleTimerRef = useRef(null);
  const lastListeningTickRef = useRef(Date.now());
  const shufflePlayedRef = useRef(new Set());
  const shuffleHistoryRef = useRef([]);
  const graphRef = useRef(null);
  const tapRef = useRef(null);

  /* ------------------------------ Audio graph ----------------------------- */

  const applyGains = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const base = mutedRef.current ? 0 : volumeRef.current;
    const mult = rgGainRef.current * fadeMultiplierRef.current;
    const graph = graphRef.current;
    const graphActive = !!(graph?.connected && audio === graphAudioRef.current);
    if (graphActive) {
      audio.volume = base;
      try { graph.preamp.gain.value = mult; } catch {}
    } else {
      audio.volume = Math.max(0, Math.min(1, base * mult));
    }
  }, []);

  // Switch the active audio element. The non-selected element is paused and
  // cleared so two streams can never play at once.
  const selectAudioElement = useCallback((useGraph) => {
    const next = useGraph ? graphAudioRef.current : directAudioRef.current;
    const prev = audioRef.current;
    audioRef.current = next;
    if (prev && prev !== next) {
      try { prev.pause(); } catch {}
      try { prev.removeAttribute('src'); prev.load(); } catch {}
    }
    return next;
  }, []);

  const ensureAudioGraph = useCallback(() => {
    if (graphRef.current?.connected) return graphRef.current;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      // Only ever bind the graph to its dedicated element; direct playback stays untouched.
      const graphAudio = graphAudioRef.current;
      if (!graphAudio) return null;
      const ctx = new Ctx();
      const source = ctx.createMediaElementSource(graphAudio);
      const preamp = ctx.createGain();
      preamp.gain.value = 1;
      const filters = EQ_FREQS.map((freq, i) => {
        const f = ctx.createBiquadFilter();
        f.type = EQ_TYPES[i];
        f.frequency.value = freq;
        f.Q.value = 0.9;
        f.gain.value = 0;
        return f;
      });
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      source.connect(preamp);
      let node = preamp;
      for (const f of filters) {
        node.connect(f);
        node = f;
      }
      node.connect(analyser);
      analyser.connect(ctx.destination);
      graphRef.current = { ctx, source, preamp, filters, analyser, connected: true };
      return graphRef.current;
    } catch (e) {
      console.warn('Web Audio graph could not be created:', e?.message);
      return null;
    }
  }, []);

  const getAnalyser = useCallback(() => {
    const audio = audioRef.current;
    if (graphRef.current?.analyser && audio === graphAudioRef.current) return graphRef.current.analyser;
    try {
      if (typeof audio.captureStream !== 'function') return null;
      if (!tapRef.current || tapRef.current.audio !== audio) {
        if (tapRef.current?.ctx) {
          try { tapRef.current.ctx.close().catch(() => {}); } catch {}
        }
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return null;
        const stream = audio.captureStream();
        const ctx = new Ctx();
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.82;
        source.connect(analyser);
        tapRef.current = { ctx, source, analyser, stream, audio };
      }
      if (tapRef.current.ctx.state === 'suspended') tapRef.current.ctx.resume().catch(() => {});
      return tapRef.current.analyser;
    } catch {
      return null;
    }
  }, []);

  const getAudioContext = useCallback(() => {
    if (graphRef.current?.ctx) return graphRef.current.ctx;
    if (tapRef.current?.ctx) return tapRef.current.ctx;
    return ensureAudioGraph()?.ctx || null;
  }, [ensureAudioGraph]);

  const startFadeIn = useCallback(() => {
    if (fadeTimerRef.current) clearInterval(fadeTimerRef.current);
    fadeMultiplierRef.current = 0;
    applyGains();
    const startedAt = Date.now();
    const dur = 900;
    fadeTimerRef.current = setInterval(() => {
      const p = Math.min(1, (Date.now() - startedAt) / dur);
      fadeMultiplierRef.current = p;
      applyGains();
      if (p >= 1) {
        clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
      }
    }, 40);
  }, [applyGains]);

  /* --------------------------- Refs for operations ------------------------- */

  const getDisplayedDuration = useCallback(() => {
    const track = currentTrackRef.current;
    if (!track) return 0;
    if (cueEndRef.current > cueStartRef.current) return cueEndRef.current - cueStartRef.current;
    const audio = audioRef.current;
    if (Number.isFinite(audio.duration) && audio.duration > 0) return Math.max(0, audio.duration - cueStartRef.current);
    return Math.max(0, Number(track.duration) || 0);
  }, []);

  const flushListeningTime = useCallback(() => {
    const now = Date.now();
    if (isPlayingRef.current && currentTrackRef.current) {
      const delta = Math.min(30, Math.max(0, (now - lastListeningTickRef.current) / 1000));
      if (delta > 0.5 && !isOnlineTrack(currentTrackRef.current)) {
        Storage.addListeningTime(currentTrackRef.current, Math.round(delta));
        try { window.dispatchEvent(new CustomEvent('muse:stats-changed')); } catch {}
      }
    }
    lastListeningTickRef.current = now;
  }, []);

  const persistSession = useCallback(() => {
    if (!hydratedRef.current) return;
    const track = currentTrackRef.current;
    if (!track?.id) {
      Storage.clearSession();
      return;
    }
    // Live radio sessions are never persisted (a restored stream would be dead).
    if (isLiveTrack(track)) return;
    const q = queueRef.current;
    const compactQueue = compactTracks(q.slice(0, MAX_SESSION_QUEUE));
    Storage.saveSession({
      track: compactTrack(track),
      queue: compactQueue,
      queueIndex: Math.min(queueIndexRef.current, Math.max(0, compactQueue.length - 1)),
      currentTime: Math.round((currentTimeRef.current || 0) * 10) / 10,
      isShuffle: shuffleRef.current,
      repeatMode: repeatModeRef.current,
      savedAt: Date.now(),
    });
  }, []);

  const maybeScrobble = useCallback((relTime, totalDur) => {
    const track = currentTrackRef.current;
    if (!track || isOnlineTrack(track) || playCountedRef.current) return;
    const dur = totalDur > 0 ? totalDur : getTrackDuration(track);
    const threshold = dur > 0 ? Math.min(240, Math.max(10, dur * 0.5)) : 30;
    if (relTime < threshold) return;
    playCountedRef.current = true;
    Storage.pushPlayHistory(track.id);
    Storage.recordPlay(track);
    try { window.dispatchEvent(new CustomEvent('muse:stats-changed')); } catch {}
    if (settingsRef.current.lastFmScrobble && window.electronAPI?.lastFmScrobble) {
      window.electronAPI.lastFmScrobble({
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: Math.round(dur || track.duration || 0),
      }).catch(() => {});
    }
  }, []);

  const stopPlaybackAtEnd = useCallback(() => {
    const audio = audioRef.current;
    try { audio.pause(); } catch {}
    setIsPlaying(false);
    isPlayingRef.current = false;
    updateDiscord(false);
    clearDiscord();
    hasStartedRef.current = false;
    playCountedRef.current = false;
    flushListeningTime();
    const track = currentTrackRef.current;
    if (isConnected && track && isJellyfinTrack(track)) {
      reportPlaybackStopped(serverUrl, token, track.id, getTrackDuration(track));
    }
  }, [flushListeningTime, isConnected, serverUrl, token]);

  /* -------------------------------- Discord ------------------------------- */

  const updateDiscord = useCallback((playingState) => {
    const track = currentTrackRef.current;
    if (window.electronAPI?.setDiscordRPC && track) {
      window.electronAPI.setDiscordRPC({
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: getDisplayedDuration() || track.duration || 0,
        position: currentTimeRef.current || 0,
        isPlaying: playingState,
        coverUrl: track.imageUrl || '',
      });
    }
  }, [getDisplayedDuration]);

  const clearDiscord = useCallback(() => {
    if (window.electronAPI?.clearDiscordRPC) {
      try { window.electronAPI.clearDiscordRPC(); } catch {}
    }
  }, []);

  /* ------------------------------- Play track ------------------------------ */

  const playTrack = useCallback(async (track, newQueue = null, index = 0) => {
    if (!track) return;
    if (track.unsupported) {
      showToast(t('track.unsupportedHint'), 'info');
      emitAppEvent(APP_EVENTS.CONVERT_TRACK, { tracks: [track] });
      return;
    }
    const prevAudio = audioRef.current;
    const requestId = ++playRequestRef.current;
    const prevTrack = currentTrackRef.current;
    const live = isLiveTrack(track);

    flushListeningTime();
    hasStartedRef.current = false;
    playCountedRef.current = false;
    cueEndedGateRef.current = false;
    endingRef.current = false;
    if (fadeTimerRef.current) { clearInterval(fadeTimerRef.current); fadeTimerRef.current = null; }
    fadeMultiplierRef.current = 1;

    if (prevTrack && prevTrack.id !== track.id) {
      try { prevAudio.pause(); } catch {}
      if (isConnected && isJellyfinTrack(prevTrack)) {
        reportPlaybackStopped(serverUrl, token, prevTrack.id, currentTimeRef.current || 0);
        reportPlaybackProgress(serverUrl, token, prevTrack.id, currentTimeRef.current || 0, true);
      }
    }

    const isNewQueue = !!newQueue;
    if (live) {
      // Live radio is always a single-track queue
      const singleQueue = [track];
      setQueue(singleQueue);
      queueRef.current = singleQueue;
      setQueueIndex(0);
      queueIndexRef.current = 0;
      shufflePlayedRef.current = new Set([0]);
      shuffleHistoryRef.current = [];
    } else if (isNewQueue) {
      setQueue(newQueue);
      queueRef.current = newQueue;
      setQueueIndex(index);
      queueIndexRef.current = index;
      shufflePlayedRef.current = new Set([index]);
      shuffleHistoryRef.current = [];
    }

    setCurrentTrack(track);
    currentTrackRef.current = track;
    setCurrentTime(0);
    currentTimeRef.current = 0;
    const trackDur = getTrackDuration(track);
    setDuration(trackDur);

    if (track.ambientColor) {
      setAmbientColor(track.ambientColor);
      document.documentElement.style.setProperty('--ambient-color', track.ambientColor);
    } else {
      const defaultGlow = 'rgba(30, 215, 96, 0.2)';
      setAmbientColor(defaultGlow);
      document.documentElement.style.setProperty('--ambient-color', defaultGlow);
    }

    // Lyrics: embedded/LRC string on local tracks, otherwise Jellyfin remote lyrics
    setLyrics([]);
    if (Array.isArray(track.lyrics) && track.lyrics.length > 0) {
      setLyrics(parseLrc(track.lyrics));
    } else if (typeof track.lyrics === 'string' && track.lyrics.trim()) {
      setLyrics(parseLrc(track.lyrics));
    } else if (isLocalTrack(track) && track.localPath && window.electronAPI?.getLocalLyrics) {
      window.electronAPI.getLocalLyrics(track.localPath).then(lrc => {
        if (currentTrackRef.current?.id !== track.id || !lrc) return;
        setLyrics(parseLrc(lrc));
      }).catch(() => {});
    } else if (isConnected && isJellyfinTrack(track)) {
      getTrackLyrics(serverUrl, token, track.id).then(lrc => {
        if (currentTrackRef.current?.id !== track.id) return;
        if (!lrc) setLyrics([]);
        else if (Array.isArray(lrc) || typeof lrc === 'string') setLyrics(parseLrc(lrc));
        else setLyrics([]);
      }).catch(() => {
        if (currentTrackRef.current?.id === track.id) setLyrics([]);
      });
    }

    let streamSource = track.streamUrl;
    if (window.electronAPI?.getOfflineAudioUrl && !isLocalTrack(track) && !live) {
      try {
        const offlineUrl = await window.electronAPI.getOfflineAudioUrl(track.id);
        if (offlineUrl) streamSource = offlineUrl;
      } catch {}
    }
    if (requestId !== playRequestRef.current) return;
    if (!streamSource) {
      showToast('Parça için akış adresi bulunamadı', 'error');
      return;
    }

    const cs = live ? 0 : getCueStart(track);
    const ce = live ? 0 : getCueEnd(track);
    cueStartRef.current = cs;
    cueEndRef.current = live ? 0 : (ce > cs ? ce : (track.hasCue ? cs + trackDur : 0));
    cueEndedGateRef.current = false;
    rgGainRef.current = computeReplayGain(track, settingsRef.current.replayGainMode);

    // Online sources (radio/archive/audius) always play on the direct element,
    // which is never connected to the Web Audio graph. Only Jellyfin/local
    // tracks use the graph element (with CORS) when EQ is enabled.
    const online = isOnlineTrack(track);
    let useGraphAudio = false;
    if (!online && settingsRef.current.eqEnabled) {
      const g = graphRef.current?.connected ? graphRef.current : ensureAudioGraph();
      useGraphAudio = !!g;
    }
    const audio = selectAudioElement(useGraphAudio);
    if (useGraphAudio) audio.crossOrigin = 'anonymous';
    else audio.removeAttribute('crossorigin');
    applyGains();

    audio.dataset.fallbackUrl = track.fallbackUrl || '';
    audio.dataset.streamUrl = track.streamUrl || '';
    audio.dataset.currentStream = streamSource;
    audio.dataset.triedFallback = '0';
    pendingCueSeekRef.current = live ? null : { id: track.id, start: cs };
    pendingRestoreRef.current = null;
    audio.src = streamSource;
    audio.load();

    const attemptPlay = (src) => {
      audio.play().then(() => {
        if (graphRef.current?.ctx?.state === 'suspended') graphRef.current.ctx.resume().catch(() => {});
        if (tapRef.current?.ctx?.state === 'suspended') tapRef.current.ctx.resume().catch(() => {});
      }).catch(e => {
        if (requestId !== playRequestRef.current) return;
        console.log('Playback start failed:', e.message);
        if (track.fallbackUrl && src !== track.fallbackUrl && audio.dataset.triedFallback === '0') {
          audio.dataset.triedFallback = '1';
          audio.dataset.currentStream = track.fallbackUrl;
          audio.src = track.fallbackUrl;
          audio.load();
          audio.play().catch(err2 => console.log('Fallback playback failed:', err2.message));
        }
      });
    };
    attemptPlay(streamSource);

    if (!live && settingsRef.current.crossfadeSeconds > 0 && prevTrack && prevTrack.id !== track.id) {
      startFadeIn();
    }

    if (!online && settingsRef.current.lastFmNowPlaying && window.electronAPI?.lastFmNowPlaying) {
      window.electronAPI.lastFmNowPlaying({
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: Math.round(trackDur || track.duration || 0),
      }).catch(() => {});
    }
  }, [isConnected, serverUrl, token, t, showToast, applyGains, flushListeningTime, startFadeIn, ensureAudioGraph, selectAudioElement]);

  /* ------------------------------ Queue actions ---------------------------- */

  const addToQueue = useCallback((tracks) => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean);
    if (list.length === 0) return;
    let nextQueue = queueRef.current;
    if (nextQueue.length === 0 && currentTrackRef.current) {
      nextQueue = [currentTrackRef.current, ...list];
      queueIndexRef.current = 0;
      setQueueIndex(0);
    } else {
      nextQueue = [...nextQueue, ...list];
    }
    queueRef.current = nextQueue;
    setQueue(nextQueue);
    showToast(`${list.length} ${t('common.tracks')} • ${t('track.addToQueue')}`, 'success');
  }, [showToast, t]);

  const playNext = useCallback((tracks) => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean);
    if (list.length === 0) return;
    let q = [...queueRef.current];
    let idx = queueIndexRef.current;
    if (q.length === 0 && currentTrackRef.current) {
      q = [currentTrackRef.current];
      idx = 0;
    }
    const insertAt = Math.min(q.length, Math.max(0, idx + 1));
    q.splice(insertAt, 0, ...list);
    queueRef.current = q;
    queueIndexRef.current = idx;
    setQueue(q);
    setQueueIndex(idx);
    showToast(`${list.length} ${t('common.tracks')} • ${t('track.playNext')}`, 'success');
  }, [showToast, t]);

  const removeFromQueue = useCallback((index) => {
    const q = [...queueRef.current];
    if (index < 0 || index >= q.length) return;
    const curIdx = queueIndexRef.current;
    if (index === curIdx) {
      // Removing current track: advance to whatever follows (or stop)
      const nextQ = q.filter((_, i) => i !== index);
      queueRef.current = nextQ;
      if (nextQ.length === 0) {
        setQueue([]);
        stopPlaybackAtEnd();
        setCurrentTrack(null);
        currentTrackRef.current = null;
        return;
      }
      const nextIdx = Math.min(index, nextQ.length - 1);
      setQueue(nextQ);
      queueIndexRef.current = nextIdx;
      setQueueIndex(nextIdx);
      playTrack(nextQ[nextIdx], nextQ, nextIdx);
      return;
    }
    q.splice(index, 1);
    const newCur = index < curIdx ? curIdx - 1 : curIdx;
    queueRef.current = q;
    queueIndexRef.current = newCur;
    setQueue(q);
    setQueueIndex(newCur);
    if (shufflePlayedRef.current.size > 0) {
      const adjusted = new Set();
      for (const p of shufflePlayedRef.current) {
        if (p === index) continue;
        adjusted.add(p > index ? p - 1 : p);
      }
      shufflePlayedRef.current = adjusted;
    }
  }, [playTrack, stopPlaybackAtEnd]);

  const reorderQueue = useCallback((fromIndex, toIndex) => {
    const q = [...queueRef.current];
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0 || fromIndex >= q.length || toIndex >= q.length) return;
    const curIdx = queueIndexRef.current;
    const [moved] = q.splice(fromIndex, 1);
    q.splice(toIndex, 0, moved);
    let newCur = curIdx;
    if (fromIndex === curIdx) newCur = toIndex;
    else if (fromIndex < curIdx && toIndex >= curIdx) newCur = curIdx - 1;
    else if (fromIndex > curIdx && toIndex <= curIdx) newCur = curIdx + 1;
    queueRef.current = q;
    queueIndexRef.current = newCur;
    shufflePlayedRef.current = new Set();
    shuffleHistoryRef.current = [];
    setQueue(q);
    setQueueIndex(newCur);
  }, []);

  const clearQueue = useCallback(() => {
    const current = currentTrackRef.current;
    const nextQ = current ? [current] : [];
    queueRef.current = nextQ;
    queueIndexRef.current = 0;
    setQueue(nextQ);
    setQueueIndex(0);
  }, []);

  /* --------------------------- Next / previous logic ---------------------- */

  const pickNextIndex = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return -1;
    if (shuffleRef.current) {
      if (q.length === 1) return 0;
      const played = shufflePlayedRef.current;
      const candidates = [];
      for (let i = 0; i < q.length; i++) if (!played.has(i)) candidates.push(i);
      if (candidates.length === 0) {
        if (repeatModeRef.current !== 'all') return -1;
        shufflePlayedRef.current = new Set();
        shuffleHistoryRef.current = [];
        for (let i = 0; i < q.length; i++) if (i !== idx) candidates.push(i);
        if (candidates.length === 0) return idx;
      }
      return candidates[Math.floor(Math.random() * candidates.length)];
    }
    let nextIdx = idx + 1;
    if (nextIdx >= q.length) {
      if (repeatModeRef.current === 'all') return 0;
      return -1;
    }
    return nextIdx;
  }, []);

  const nextTrack = useCallback(() => {
    if (isLiveTrack(currentTrackRef.current)) return false;
    const q = queueRef.current;
    if (q.length === 0) return false;
    const curIdx = queueIndexRef.current;
    const nextIdx = pickNextIndex();
    if (nextIdx === -1) return false;
    if (shuffleRef.current) {
      shuffleHistoryRef.current.push(curIdx);
      shufflePlayedRef.current.add(nextIdx);
    }
    queueIndexRef.current = nextIdx;
    setQueueIndex(nextIdx);
    playTrack(q[nextIdx], null, nextIdx);
    return true;
  }, [pickNextIndex, playTrack]);

  const tryAutoContinue = useCallback(() => {
    if (!settingsRef.current.autoContinueSimilar) return false;
    const pool = poolRef.current;
    if (!Array.isArray(pool) || pool.length === 0) return false;
    const q = queueRef.current;
    const current = currentTrackRef.current;
    const existingIds = new Set(q.map(x => x?.id).filter(Boolean));
    const recs = getRecommendations(
      { tracks: pool },
      favoritesRef.current,
      Storage.getPlayHistory(),
      current,
      16
    ).filter(rec => rec && !existingIds.has(rec.id) && !rec.unsupported).slice(0, 6);
    if (recs.length === 0) return false;
    const nextQ = [...q, ...recs];
    const nextIdx = q.length;
    queueRef.current = nextQ;
    queueIndexRef.current = nextIdx;
    setQueue(nextQ);
    setQueueIndex(nextIdx);
    shufflePlayedRef.current = new Set([nextIdx]);
    shuffleHistoryRef.current = [];
    playTrack(recs[0], nextQ, nextIdx);
    return true;
  }, [playTrack]);

  const nextTrackRef = useRef(null);
  nextTrackRef.current = nextTrack;
  const tryAutoContinueRef = useRef(null);
  tryAutoContinueRef.current = tryAutoContinue;

  const handleTrackEnded = useCallback(() => {
    if (endingRef.current) return;
    endingRef.current = true;
    setTimeout(() => { endingRef.current = false; }, 250);

    const audio = audioRef.current;
    const track = currentTrackRef.current;
    flushListeningTime();

    if (isLiveTrack(track)) {
      setIsPlaying(false);
      isPlayingRef.current = false;
      updateDiscord(false);
      clearDiscord();
      hasStartedRef.current = false;
      playCountedRef.current = false;
      return;
    }

    // Sleep timer "at end of track"
    if (sleepTimerRef.current.mode === 'end') {
      setSleepTimerState({ mode: 'off', endsAt: null, minutes: 0 });
      try { audio.pause(); audio.currentTime = cueStartRef.current; } catch {}
      setIsPlaying(false);
      isPlayingRef.current = false;
      hasStartedRef.current = false;
      showToast(t('sleep.stopped'), 'info');
      clearDiscord();
      updateDiscord(false);
      return;
    }

    if (repeatModeRef.current === 'one' && track) {
      playCountedRef.current = false;
      cueEndedGateRef.current = false;
      cueStartRef.current = getCueStart(track);
      const ce = getCueEnd(track);
      cueEndRef.current = ce > cueStartRef.current ? ce : 0;
      try { audio.currentTime = cueStartRef.current; } catch {}
      audio.play().catch(() => {});
      return;
    }

    const advanced = nextTrackRef.current?.();
    if (!advanced) {
      if (tryAutoContinueRef.current?.()) return;
      // Queue finished
      const finished = currentTrackRef.current;
      if (isConnected && finished && isJellyfinTrack(finished)) {
        reportPlaybackStopped(serverUrl, token, finished.id, getTrackDuration(finished));
      }
      setIsPlaying(false);
      isPlayingRef.current = false;
      updateDiscord(false);
      clearDiscord();
      hasStartedRef.current = false;
      playCountedRef.current = false;
    }
  }, [flushListeningTime, t, showToast, isConnected, serverUrl, token, clearDiscord, updateDiscord]);
  const handleTrackEndedRef = useRef(null);
  handleTrackEndedRef.current = handleTrackEnded;

  const prevTrack = useCallback(() => {
    if (isLiveTrack(currentTrackRef.current)) return;
    const audio = audioRef.current;
    if (currentTimeRef.current > 3) {
      try { audio.currentTime = cueStartRef.current; } catch {}
      setCurrentTime(0);
      currentTimeRef.current = 0;
      return;
    }
    const q = queueRef.current;
    if (q.length === 0) return;
    let prevIdx;
    if (shuffleRef.current && shuffleHistoryRef.current.length > 0) {
      prevIdx = shuffleHistoryRef.current.pop();
    } else {
      prevIdx = queueIndexRef.current - 1;
      if (prevIdx < 0) {
        if (repeatModeRef.current === 'all') prevIdx = q.length - 1;
        else {
          try { audio.currentTime = cueStartRef.current; } catch {}
          setCurrentTime(0);
          return;
        }
      }
    }
    shufflePlayedRef.current.add(prevIdx);
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);
    playTrack(q[prevIdx], null, prevIdx);
  }, [playTrack]);

  const seek = useCallback((timeInSeconds) => {
    if (isLiveTrack(currentTrackRef.current)) return;
    const audio = audioRef.current;
    const total = getDisplayedDuration();
    const clamped = Math.max(0, Math.min(Number(timeInSeconds) || 0, total || Number(timeInSeconds) || 0));
    if (!Number.isFinite(clamped)) return;
    try { audio.currentTime = cueStartRef.current + clamped; } catch {}
    setCurrentTime(clamped);
    currentTimeRef.current = clamped;
    updateDiscord(isPlayingRef.current);
  }, [getDisplayedDuration, updateDiscord]);

  const seekRelative = useCallback((delta) => {
    if (isLiveTrack(currentTrackRef.current)) return;
    seek((currentTimeRef.current || 0) + delta);
  }, [seek]);

  const togglePlay = useCallback(() => {
    const q = queueRef.current;
    const track = currentTrackRef.current;
    const audio = audioRef.current;
    if (!track && q.length > 0) {
      playTrack(q[0], q, 0);
      return;
    }
    if (!track) return;
    if (isPlayingRef.current) {
      audio.pause();
    } else {
      if (!audio.src && track.streamUrl) {
        playTrack(track, q.length > 0 ? q : null, queueIndexRef.current);
        return;
      }
      audio.play().then(() => {
        if (graphRef.current?.ctx?.state === 'suspended') graphRef.current.ctx.resume().catch(() => {});
        if (tapRef.current?.ctx?.state === 'suspended') tapRef.current.ctx.resume().catch(() => {});
      }).catch(() => {});
    }
  }, [playTrack]);

  /* -------------------------------- Settings ------------------------------- */

  const changeVolume = useCallback((vol) => {
    const clamped = Math.min(1, Math.max(0, Number(vol) || 0));
    setVolume(clamped);
    Storage.setVolume(clamped);
    if (mutedRef.current && clamped > 0) {
      setIsMuted(false);
      Storage.setMuted(false);
      mutedRef.current = false;
    }
    volumeRef.current = clamped;
    applyGains();
  }, [applyGains]);

  const toggleMute = useCallback(() => {
    const nextMute = !mutedRef.current;
    setIsMuted(nextMute);
    Storage.setMuted(nextMute);
    mutedRef.current = nextMute;
    applyGains();
  }, [applyGains]);

  const toggleShuffle = useCallback(() => {
    setIsShuffle(prev => {
      const next = !prev;
      Storage.setShuffle(next);
      shuffleRef.current = next;
      if (next) {
        shufflePlayedRef.current = new Set([queueIndexRef.current]);
        shuffleHistoryRef.current = [];
      } else {
        shufflePlayedRef.current = new Set();
        shuffleHistoryRef.current = [];
      }
      return next;
    });
  }, []);

  const toggleRepeat = useCallback(() => {
    setRepeatMode(prev => {
      const modes = ['off', 'all', 'one'];
      const next = modes[(modes.indexOf(prev) + 1) % modes.length];
      Storage.setRepeat(next);
      repeatModeRef.current = next;
      return next;
    });
  }, []);

  /* ------------------------------- Favorites ------------------------------- */

  const mergeFavorites = useCallback((ids) => {
    if (!Array.isArray(ids) || ids.length === 0) return;
    setFavorites(prev => {
      const merged = Array.from(new Set([...prev, ...ids.filter(Boolean)]));
      return merged.length === prev.length ? prev : merged;
    });
  }, []);

  const toggleFavorite = useCallback(async (track) => {
    if (!track?.id) return;
    // Online sources (radio/archive/audius) are not part of Jellyfin/local favorites.
    if (isOnlineTrack(track)) return;
    const isFav = favoritesRef.current.includes(track.id);
    const newFavs = isFav
      ? favoritesRef.current.filter(id => id !== track.id)
      : [...favoritesRef.current, track.id];
    favoritesRef.current = newFavs;
    setFavorites(newFavs);
    Storage.saveFavorites(newFavs);
    showToast(isFav ? 'Beğenilenlerden çıkarıldı' : '♥ Beğenilenlere eklendi', isFav ? 'info' : 'success');
    if (isConnected && isJellyfinTrack(track)) {
      apiToggleFavorite(serverUrl, token, userId, track.id, !isFav).catch(() => {});
    }
  }, [isConnected, serverUrl, token, userId, showToast]);

  /* ------------------------- Downloads / offline mode ---------------------- */

  const downloadTrack = useCallback(async (track) => {
    if (!track?.id || !track?.streamUrl) {
      showToast('İndirilecek parça bilgisi eksik.', 'error');
      return;
    }
    if (isLocalTrack(track)) {
      showToast('Yerel klasördeki parçalar zaten bilgisayarında.', 'info');
      return;
    }
    if (!window.electronAPI?.downloadTrack) {
      try {
        const a = document.createElement('a');
        a.href = track.streamUrl;
        const safeName = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, '_');
        a.download = `${safeName}.mp3`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (err) { console.error('Browser download failed:', err); }
      return;
    }
    if (offlineTracks.some(t => t.id === track.id)) return;
    setDownloadingIds(prev => new Set(prev).add(track.id));
    try {
      const res = await window.electronAPI.downloadTrack(track);
      if (res.success) {
        setOfflineTracks(prev => [...prev.filter(t => t.id !== track.id), res.track]);
        showToast('♥ Çevrimdışı indirildi', 'success');
      } else {
        showToast(`İndirme başarısız: ${res.error}`, 'error');
      }
    } catch (err) {
      showToast(`İndirme hatası: ${err.message}`, 'error');
    } finally {
      setDownloadingIds(prev => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }
  }, [offlineTracks, showToast]);

  const deleteOffline = useCallback(async (trackId) => {
    if (!window.electronAPI?.deleteOfflineTrack) return;
    const res = await window.electronAPI.deleteOfflineTrack(trackId);
    if (res.success) {
      setOfflineTracks(prev => prev.filter(t => t.id !== trackId));
      showToast('İndirilen parça silindi', 'info');
    } else {
      showToast(`Silme başarısız: ${res.error}`, 'error');
    }
  }, [showToast]);

  /* ------------------------------ Sleep timer ------------------------------ */

  const setSleepTimer = useCallback((minutes) => {
    if (minutes === 'end' || minutes === 'endOfTrack') {
      setSleepTimerState({ mode: 'end', endsAt: null, minutes: 0 });
      showToast(t('sleep.endOfTrackActive'), 'info');
      return;
    }
    const m = Number(minutes);
    if (!m || m <= 0) {
      setSleepTimerState({ mode: 'off', endsAt: null, minutes: 0 });
      setSleepRemaining(0);
      showToast('Uyku zamanlayıcısı iptal edildi', 'info');
      return;
    }
    setSleepTimerState({ mode: 'time', endsAt: Date.now() + m * 60000, minutes: m });
  }, [showToast, t]);

  /* ------------------------- Library pool / refresh ------------------------ */

  const registerPlaybackPool = useCallback((tracks) => {
    poolRef.current = Array.isArray(tracks) ? tracks : [];
  }, []);

  const refreshTrack = useCallback((updated) => {
    if (!updated?.id) return;
    let queueChanged = false;
    const newQueue = queueRef.current.map(t => {
      if (t?.id === updated.id) { queueChanged = true; return { ...t, ...updated }; }
      return t;
    });
    if (queueChanged) {
      queueRef.current = newQueue;
      setQueue(newQueue);
    }
    if (currentTrackRef.current?.id === updated.id) {
      const merged = { ...currentTrackRef.current, ...updated };
      currentTrackRef.current = merged;
      setCurrentTrack(merged);
      if (typeof updated.lyrics === 'string') setLyrics(parseLrc(updated.lyrics));
    }
  }, []);

  const removeTracksFromQueueByPath = useCallback((predicate) => {
    const q = queueRef.current;
    const cur = currentTrackRef.current;
    const nextQ = q.filter(t => !predicate(t));
    if (nextQ.length !== q.length) {
      let newCur = cur ? nextQ.findIndex(t => t.id === cur.id) : -1;
      if (newCur < 0) newCur = 0;
      queueRef.current = nextQ;
      queueIndexRef.current = newCur;
      setQueue(nextQ);
      setQueueIndex(newCur);
    }
  }, []);

  /* ---------------------- Audio element event listeners -------------------- */

  useEffect(() => {
    // Listen on both elements (direct + Web Audio graph); events from the
    // inactive element are ignored via the active-element check.
    const elements = [directAudioRef.current, graphAudioRef.current];

    const onPlay = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      setIsPlaying(true);
      isPlayingRef.current = true;
      lastListeningTickRef.current = Date.now();
      updateDiscord(true);
      if (audio === graphAudioRef.current && graphRef.current?.ctx?.state === 'suspended') {
        graphRef.current.ctx.resume().catch(() => {});
      }
      const track = currentTrackRef.current;
      if (isConnected && track && isJellyfinTrack(track)) {
        if (!hasStartedRef.current) {
          hasStartedRef.current = true;
          reportPlaybackStart(serverUrl, token, track.id);
        } else {
          reportPlaybackProgress(serverUrl, token, track.id, currentTimeRef.current, false);
        }
      }
    };

    const onPause = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      setIsPlaying(false);
      isPlayingRef.current = false;
      updateDiscord(false);
      flushListeningTime();
      const track = currentTrackRef.current;
      if (hasStartedRef.current && isConnected && track && isJellyfinTrack(track)) {
        reportPlaybackProgress(serverUrl, token, track.id, currentTimeRef.current, true);
      }
    };

    const onLoadedMetadata = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      const track = currentTrackRef.current;
      if (!track) return;
      if (isLiveTrack(track)) {
        setDuration(0);
        return;
      }
      // CUE: jump to track start once the container metadata is ready
      const cuePending = pendingCueSeekRef.current;
      if (cuePending && cuePending.id === track.id) {
        pendingCueSeekRef.current = null;
        if (cuePending.start > 0) {
          try { audio.currentTime = cuePending.start; } catch {}
        }
      }
      // Session restore seek
      const restore = pendingRestoreRef.current;
      if (restore && restore.id === track.id) {
        pendingRestoreRef.current = null;
        const total = getDisplayedDuration();
        const clamped = total > 0 ? Math.min(total - 0.5, Math.max(0, Number(restore.time) || 0)) : Math.max(0, Number(restore.time) || 0);
        try { audio.currentTime = cueStartRef.current + Math.max(0, clamped); } catch {}
        currentTimeRef.current = Math.max(0, clamped);
        setCurrentTime(Math.max(0, clamped));
      }
      const totalDur = getDisplayedDuration();
      if (totalDur > 0) setDuration(totalDur);
      else if (Number.isFinite(audio.duration) && audio.duration > 0) setDuration(audio.duration);
      else setDuration(track.duration || 0);
    };

    const onDurationChange = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      const track = currentTrackRef.current;
      if (!track) return;
      if (isLiveTrack(track)) {
        setDuration(0);
        return;
      }
      if (cueEndRef.current > cueStartRef.current) {
        setDuration(cueEndRef.current - cueStartRef.current);
      } else if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      } else {
        setDuration(track.duration || 0);
      }
    };

    const onTimeUpdate = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      const abs = audio.currentTime || 0;
      const track = currentTrackRef.current;
      if (isLiveTrack(track)) {
        const liveTime = Math.max(0, audio.currentTime || 0);
        currentTimeRef.current = liveTime;
        setCurrentTime(liveTime);
        return;
      }
      const cs = cueStartRef.current;
      const ce = cueEndRef.current;
      const rel = Math.max(0, abs - cs);
      const total = ce > cs ? ce - cs : (Number.isFinite(audio.duration) && audio.duration > 0 ? Math.max(0, audio.duration - cs) : (track?.duration || 0));

      if (ce > cs && abs >= ce - 0.06) {
        if (!cueEndedGateRef.current) {
          cueEndedGateRef.current = true;
          currentTimeRef.current = total;
          setCurrentTime(total);
          handleTrackEndedRef.current?.();
        }
        return;
      }

      const shown = Math.min(rel, total > 0 ? total : rel);
      currentTimeRef.current = shown;
      setCurrentTime(shown);

      // Crossfade fade-out over the final N seconds
      const cf = settingsRef.current.crossfadeSeconds;
      if (cf > 0 && total > 0 && repeatModeRef.current !== 'one') {
        const remaining = total - shown;
        if (remaining <= cf && remaining >= 0) {
          const mult = Math.max(0, Math.min(1, remaining / cf));
          if (Math.abs(mult - fadeMultiplierRef.current) > 0.004) {
            fadeMultiplierRef.current = mult;
            applyGains();
          }
        }
      }

      maybeScrobble(shown, total);
    };

    const onEnded = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      if (cueEndRef.current > cueStartRef.current) {
        // CUE tracks are stopped manually at cueEnd by onTimeUpdate
        return;
      }
      handleTrackEndedRef.current?.();
    };

    const onError = (e) => {
      const audio = e.currentTarget;
      if (audio !== audioRef.current) return;
      const err = audio.error;
      const track = currentTrackRef.current;
      setIsPlaying(false);
      isPlayingRef.current = false;
      if (err?.code === 4) {
        console.warn(`MEDIA_ERR_SRC_NOT_SUPPORTED: ${track?.title} (${track?.id})`);
      }
      const fallback = audio.dataset.fallbackUrl;
      const tried = audio.dataset.triedFallback === '1';
      if (fallback && !tried && audio.currentSrc !== fallback) {
        audio.dataset.triedFallback = '1';
        audio.dataset.currentStream = fallback;
        audio.src = fallback;
        audio.load();
        audio.play().catch(err2 => console.log('Fallback retry failed:', err2.message));
        return;
      }
      if (track?.isLocal) {
        showToast(`Oynatılamadı: ${track.title}`, 'error');
      }
    };

    for (const el of elements) {
      if (!el) continue;
      el.addEventListener('play', onPlay);
      el.addEventListener('pause', onPause);
      el.addEventListener('timeupdate', onTimeUpdate);
      el.addEventListener('durationchange', onDurationChange);
      el.addEventListener('loadedmetadata', onLoadedMetadata);
      el.addEventListener('ended', onEnded);
      el.addEventListener('error', onError);
    }

    return () => {
      for (const el of elements) {
        if (!el) continue;
        el.removeEventListener('play', onPlay);
        el.removeEventListener('pause', onPause);
        el.removeEventListener('timeupdate', onTimeUpdate);
        el.removeEventListener('durationchange', onDurationChange);
        el.removeEventListener('loadedmetadata', onLoadedMetadata);
        el.removeEventListener('ended', onEnded);
        el.removeEventListener('error', onError);
      }
    };
  }, [isConnected, serverUrl, token, updateDiscord, flushListeningTime, getDisplayedDuration, applyGains, maybeScrobble, showToast]);

  /* ----------------------------- Session restore --------------------------- */

  useEffect(() => {
    let cancelled = false;
    let toastTimer = null;
    if (window.electronAPI?.getOfflineTracks) {
      window.electronAPI.getOfflineTracks().then(tracks => {
        if (!cancelled && Array.isArray(tracks)) setOfflineTracks(tracks);
      }).catch(() => {});
    }

    const session = Storage.getSession();
    if (session?.track) {
      try {
        const track = session.track;
        const q = Array.isArray(session.queue) && session.queue.length > 0 ? session.queue : [track];
        let idx = Number.isInteger(session.queueIndex) ? session.queueIndex : 0;
        if (idx < 0 || idx >= q.length) idx = 0;
        setQueue(q);
        queueRef.current = q;
        setQueueIndex(idx);
        queueIndexRef.current = idx;
        const merged = q[idx]?.id === track.id ? { ...track, ...q[idx], lyrics: track.lyrics } : track;
        setCurrentTrack(merged);
        currentTrackRef.current = merged;
        const savedTime = Math.max(0, Number(session.currentTime) || 0);
        currentTimeRef.current = savedTime;
        setCurrentTime(savedTime);
        const totalDur = getTrackDuration(merged);
        setDuration(totalDur);
        if (session.isShuffle) Storage.setShuffle(session.isShuffle);
        cueStartRef.current = getCueStart(merged);
        const ce = getCueEnd(merged);
        cueEndRef.current = ce > cueStartRef.current ? ce : 0;
        rgGainRef.current = computeReplayGain(merged, settingsRef.current.replayGainMode);
        applyGains();

        const restoreOnline = isOnlineTrack(merged);
        let restoreUseGraph = false;
        if (!restoreOnline && settingsRef.current.eqEnabled) {
          restoreUseGraph = !!ensureAudioGraph();
        }
        const audio = selectAudioElement(restoreUseGraph);
        if (merged.streamUrl && !merged.unsupported && !isLiveTrack(merged)) {
          if (restoreUseGraph) audio.crossOrigin = 'anonymous';
          else audio.removeAttribute('crossorigin');
          pendingRestoreRef.current = { id: merged.id, time: savedTime };
          audio.dataset.currentStream = merged.streamUrl;
          audio.dataset.fallbackUrl = merged.fallbackUrl || '';
          audio.dataset.streamUrl = merged.streamUrl;
          audio.dataset.triedFallback = '0';
          audio.src = merged.streamUrl;
          audio.load();
        }
        applyGains();
        if (merged.isLocal && merged.localPath && window.electronAPI?.getLocalLyrics) {
          window.electronAPI.getLocalLyrics(merged.localPath).then(lrc => {
            if (!cancelled && lrc && currentTrackRef.current?.id === merged.id) setLyrics(parseLrc(lrc));
          }).catch(() => {});
        }
        toastTimer = setTimeout(() => {
          if (!cancelled) showToast(t('player.restored'), 'info');
        }, 700);
      } catch (e) {
        console.warn('Session restore failed:', e);
      }
    }
    hydratedRef.current = true;
    return () => {
      cancelled = true;
      if (toastTimer) clearTimeout(toastTimer);
    };
  }, []);

  // Persist favorites + session
  useEffect(() => { Storage.saveFavorites(favorites); }, [favorites]);

  useEffect(() => {
    if (!hydratedRef.current) return;
    const id = setTimeout(persistSession, 500);
    return () => clearTimeout(id);
  }, [currentTrack, queue, queueIndex, isShuffle, repeatMode, persistSession]);

  useEffect(() => {
    const id = setInterval(persistSession, 10000);
    const onUnload = () => { flushListeningTime(); persistSession(); };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      clearInterval(id);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [persistSession, flushListeningTime]);

  // Listening time ticker (updates total listening time every 10 seconds)
  useEffect(() => {
    const id = setInterval(() => {
      if (isPlayingRef.current) flushListeningTime();
      else lastListeningTickRef.current = Date.now();
    }, 10000);
    return () => clearInterval(id);
  }, [flushListeningTime]);

  // Jellyfin progress report
  useEffect(() => {
    if (scrobbleTimerRef.current) clearInterval(scrobbleTimerRef.current);
    if (isPlaying && isConnected && currentTrack && isJellyfinTrack(currentTrack)) {
      scrobbleTimerRef.current = setInterval(() => {
        reportPlaybackProgress(serverUrl, token, currentTrack.id, currentTimeRef.current, false);
      }, 10000);
    }
    return () => {
      if (scrobbleTimerRef.current) clearInterval(scrobbleTimerRef.current);
    };
  }, [isPlaying, currentTrack, isConnected, serverUrl, token]);

  // Audio settings: ReplayGain
  useEffect(() => {
    rgGainRef.current = computeReplayGain(currentTrackRef.current, settings.replayGainMode);
    applyGains();
  }, [currentTrack?.id, settings.replayGainMode, applyGains]);

  // Audio settings: EQ
  useEffect(() => {
    const track = currentTrackRef.current;
    // Online/live streams bypass the Web Audio graph entirely (no CORS requirement).
    if (!track || isOnlineTrack(track)) {
      applyGains();
      return;
    }
    const graph = graphRef.current;
    if (settings.eqEnabled) {
      const g = graph?.connected ? graph : ensureAudioGraph();
      if (g && audioRef.current !== graphAudioRef.current) {
        // Move EQ-capable playback onto the graph element, reloading the source
        // with CORS so Web Audio can process it.
        const prevAudio = audioRef.current;
        const wasPlaying = isPlayingRef.current;
        const rel = Math.max(0, (currentTimeRef.current || 0));
        const nextAudio = selectAudioElement(true);
        nextAudio.crossOrigin = 'anonymous';
        nextAudio.dataset.fallbackUrl = track.fallbackUrl || prevAudio?.dataset?.fallbackUrl || '';
        nextAudio.dataset.streamUrl = track.streamUrl || '';
        nextAudio.dataset.triedFallback = '0';
        const src = prevAudio?.dataset?.currentStream || track.streamUrl;
        if (src && !track.unsupported) {
          nextAudio.dataset.currentStream = src;
          nextAudio.src = src;
          nextAudio.load();
          pendingRestoreRef.current = { id: track.id, time: rel };
          if (wasPlaying) nextAudio.play().catch(() => {});
        }
      }
      const gg = graphRef.current;
      if (gg) {
        if (gg.ctx.state === 'suspended') gg.ctx.resume().catch(() => {});
        const gains = settings.eqGains || [];
        gg.filters.forEach((f, i) => {
          const v = Number(gains[i]) || 0;
          f.gain.value = settings.eqEnabled ? Math.max(-12, Math.min(12, v)) : 0;
        });
      }
    } else if (graph) {
      graph.filters.forEach(f => { f.gain.value = 0; });
    }
    applyGains();
  }, [settings.eqEnabled, settings.eqGains, currentTrack?.id, ensureAudioGraph, applyGains, selectAudioElement]);

  // Audio settings: output device
  useEffect(() => {
    for (const audio of [directAudioRef.current, graphAudioRef.current]) {
      if (!audio || typeof audio.setSinkId !== 'function') continue;
      audio.setSinkId(settings.outputDeviceId || '').catch(err => {
        console.warn('Output device could not be set:', err?.message);
      });
    }
  }, [settings.outputDeviceId]);

  // Sleep timer countdown
  useEffect(() => {
    if (sleepTimer.mode !== 'time' || !sleepTimer.endsAt) {
      setSleepRemaining(0);
      return;
    }
    let stopped = false;
    const tick = () => {
      const rem = Math.max(0, Math.round((sleepTimer.endsAt - Date.now()) / 1000));
      setSleepRemaining(rem);
      if (rem <= 0 && !stopped) {
        stopped = true;
        try { audioRef.current.pause(); } catch {}
        setSleepTimerState({ mode: 'off', endsAt: null, minutes: 0 });
        showToast(t('sleep.stopped'), 'info');
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [sleepTimer.mode, sleepTimer.endsAt, showToast, t]);

  // Sync current track into local track updates when files change is handled by App via refreshTrack

  /* --------------------------- Media keys / state -------------------------- */

  useEffect(() => {
    if (!window.electronAPI?.onMediaKey) return;
    const unsubscribe = window.electronAPI.onMediaKey((key) => {
      if (key === 'play-pause') actionsRef.current.togglePlay?.();
      if (key === 'next') actionsRef.current.nextTrack?.();
      if (key === 'prev') actionsRef.current.prevTrack?.();
      if (key === 'stop') {
        const audio = audioRef.current;
        const track = currentTrackRef.current;
        audio.pause();
        try { audio.currentTime = cueStartRef.current; } catch {}
        hasStartedRef.current = false;
        currentTimeRef.current = 0;
        setCurrentTime(0);
        if (isConnected && track && isJellyfinTrack(track)) {
          reportPlaybackStopped(serverUrl, token, track.id, 0);
        }
      }
    });
    return unsubscribe;
  }, [isConnected, serverUrl, token]);

  useEffect(() => {
    window.electronAPI?.setPlayerState?.({
      title: currentTrack?.title || '',
      artist: currentTrack?.artist || '',
      isPlaying: !!isPlaying,
    });
    if ('mediaSession' in navigator) {
      try {
        if (currentTrack) {
          const artwork = [];
          if (currentTrack.imageUrl && /^https?:/i.test(currentTrack.imageUrl)) {
            artwork.push({ src: currentTrack.imageUrl, sizes: '512x512', type: 'image/jpeg' });
          }
          navigator.mediaSession.metadata = new window.MediaMetadata({
            title: currentTrack.title || 'Muse',
            artist: currentTrack.artist || '',
            album: currentTrack.album || '',
            artwork,
          });
        } else {
          navigator.mediaSession.metadata = null;
        }
        navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
      } catch {}
    }
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      const ms = navigator.mediaSession;
      const safeSet = (action, handler) => { try { ms.setActionHandler(action, handler); } catch {} };
      safeSet('play', () => { if (!isPlayingRef.current) actionsRef.current.togglePlay?.(); });
      safeSet('pause', () => { if (isPlayingRef.current) actionsRef.current.togglePlay?.(); });
      safeSet('nexttrack', () => actionsRef.current.nextTrack?.());
      safeSet('previoustrack', () => actionsRef.current.prevTrack?.());
      safeSet('seekto', (d) => { if (typeof d?.seekTime === 'number') actionsRef.current.seek?.(d.seekTime); });
    } catch {}
  }, []);

  /* ---------------------------- Keyboard shortcuts ------------------------- */

  useEffect(() => {
    const onKeyDown = (e) => {
      const target = e.target;
      const tag = String(target?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
      if (e.key === 'Escape') {
        window.dispatchEvent(new CustomEvent('muse:escape'));
        if (!typing) {
          if (showLyricsRef.current) setShowLyrics(false);
          if (showQueueRef.current) setShowQueue(false);
        }
        return;
      }
      if (typing || document.querySelector('.modal-backdrop')) return;
      const key = e.key;
      if (e.code === 'Space') {
        e.preventDefault();
        actionsRef.current.togglePlay?.();
      } else if ((e.ctrlKey || e.metaKey) && key === 'ArrowRight') {
        e.preventDefault();
        actionsRef.current.nextTrack?.();
      } else if ((e.ctrlKey || e.metaKey) && key === 'ArrowLeft') {
        e.preventDefault();
        actionsRef.current.prevTrack?.();
      } else if (key === 'ArrowRight') {
        e.preventDefault();
        actionsRef.current.seekRelative?.(5);
      } else if (key === 'ArrowLeft') {
        e.preventDefault();
        actionsRef.current.seekRelative?.(-5);
      } else if (key === 'm' || key === 'M') {
        actionsRef.current.toggleMute?.();
      } else if (key === 'f' || key === 'F') {
        actionsRef.current.toggleFavoriteCurrent?.();
      } else if (key === 'l' || key === 'L') {
        actionsRef.current.toggleLyrics?.();
      } else if (key === 'q' || key === 'Q') {
        actionsRef.current.toggleQueue?.();
      } else if ((e.ctrlKey || e.metaKey) && (key === 'k' || key === 'K')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('muse:focus-search'));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Keep actionsRef fresh for native handlers
  actionsRef.current = {
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    seekRelative,
    toggleMute,
    toggleFavoriteCurrent: () => { if (currentTrackRef.current) toggleFavorite(currentTrackRef.current); },
    toggleLyrics: () => setShowLyrics(v => !v),
    toggleQueue: () => setShowQueue(v => !v),
  };

  const value = useMemo(() => ({
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    queue,
    queueIndex,
    isShuffle,
    repeatMode,
    showLyrics,
    showQueue,
    lyrics,
    ambientColor,
    favorites,
    offlineTracks,
    downloadingIds,
    sleepTimer,
    sleepRemaining,
    playTrack,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    seekRelative,
    changeVolume,
    toggleMute,
    toggleShuffle,
    toggleRepeat,
    toggleFavorite,
    mergeFavorites,
    setShowLyrics,
    setShowQueue,
    downloadTrack,
    deleteOffline,
    addToQueue,
    playNext,
    removeFromQueue,
    reorderQueue,
    clearQueue,
    setSleepTimer,
    registerPlaybackPool,
    getAnalyser,
    getAudioContext,
    refreshTrack,
    removeTracksFromQueueByPath,
  }), [
    currentTrack, isPlaying, currentTime, duration, volume, isMuted, queue, queueIndex,
    isShuffle, repeatMode, showLyrics, showQueue, lyrics, ambientColor, favorites,
    offlineTracks, downloadingIds, sleepTimer, sleepRemaining, playTrack, togglePlay,
    nextTrack, prevTrack, seek, seekRelative, changeVolume, toggleMute, toggleShuffle,
    toggleRepeat, toggleFavorite, mergeFavorites, downloadTrack, deleteOffline,
    addToQueue, playNext, removeFromQueue, reorderQueue, clearQueue, setSleepTimer,
    registerPlaybackPool, getAnalyser, getAudioContext, refreshTrack, removeTracksFromQueueByPath,
  ]);

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('usePlayer must be used within PlayerProvider');
  return context;
}
