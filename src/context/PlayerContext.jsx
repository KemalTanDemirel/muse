import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { Storage } from '../services/storage';
import { reportPlaybackStart, reportPlaybackProgress, toggleFavorite as apiToggleFavorite, getTrackLyrics } from '../services/jellyfin';
import { useAuth } from './AuthContext';
import { parseLrc } from '../services/lyrics';
import { useToast } from './ToastContext';

const PlayerContext = createContext(null);

export function PlayerProvider({ children }) {
  const { isConnected, serverUrl, token, userId } = useAuth();
  let showToast = () => {};
  try { showToast = useToast().showToast; } catch {}

  const [currentTrack, setCurrentTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(Storage.getVolume());
  const [isMuted, setIsMuted] = useState(Storage.getMuted());
  const [queue, setQueue] = useState([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [isShuffle, setIsShuffle] = useState(Storage.getShuffle());
  const [repeatMode, setRepeatMode] = useState(Storage.getRepeat()); // 'off' | 'all' | 'one'
  const [showLyrics, setShowLyrics] = useState(false);
  const [showQueue, setShowQueue] = useState(false);
  const [lyrics, setLyrics] = useState([]);
  const [ambientColor, setAmbientColor] = useState('rgba(30, 215, 96, 0.18)');
  const [favorites, setFavorites] = useState(Storage.getFavorites());
  const [offlineTracks, setOfflineTracks] = useState([]);
  const [downloadingIds, setDownloadingIds] = useState(new Set());

  const audioRef = useRef(new Audio());
  const scrobbleTimerRef = useRef(null);
  // Refs to avoid stale closures in media-key handler
  const queueRef = useRef(queue);
  const queueIndexRef = useRef(queueIndex);
  const isPlayingRef = useRef(isPlaying);
  const currentTrackRef = useRef(currentTrack);

  useEffect(() => { queueRef.current = queue; }, [queue]);
  useEffect(() => { queueIndexRef.current = queueIndex; }, [queueIndex]);
  useEffect(() => { isPlayingRef.current = isPlaying; }, [isPlaying]);
  useEffect(() => { currentTrackRef.current = currentTrack; }, [currentTrack]);

  // Load offline tracks
  useEffect(() => {
    if (window.electronAPI?.getOfflineTracks) {
      window.electronAPI.getOfflineTracks().then(tracks => {
        if (Array.isArray(tracks)) setOfflineTracks(tracks);
      }).catch(() => {});
    }
  }, []);

  // Audio volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  // Scrobble progress to Jellyfin
  useEffect(() => {
    if (scrobbleTimerRef.current) clearInterval(scrobbleTimerRef.current);
    if (isPlaying && isConnected && currentTrack) {
      scrobbleTimerRef.current = setInterval(() => {
        reportPlaybackProgress(serverUrl, token, currentTrack.id, audioRef.current.currentTime, false);
      }, 10000);
    }
    return () => {
      if (scrobbleTimerRef.current) clearInterval(scrobbleTimerRef.current);
    };
  }, [isPlaying, currentTrack, isConnected, serverUrl, token]);

  const updateDiscord = useCallback((playingState) => {
    const track = currentTrackRef.current;
    if (window.electronAPI?.setDiscordRPC && track) {
      window.electronAPI.setDiscordRPC({
        title: track.title,
        artist: track.artist,
        album: track.album,
        duration: audioRef.current.duration || track.duration || 0,
        position: audioRef.current.currentTime || 0,
        isPlaying: playingState,
        coverUrl: track.imageUrl || '',
      });
    }
  }, []);

  const playTrack = useCallback(async (track, newQueue = null, index = 0) => {
    if (!track) return;
    setCurrentTrack(track);
    currentTrackRef.current = track;

    if (newQueue) {
      setQueue(newQueue);
      queueRef.current = newQueue;
      setQueueIndex(index);
      queueIndexRef.current = index;
    }

    if (track.ambientColor) {
      setAmbientColor(track.ambientColor);
      document.documentElement.style.setProperty('--ambient-color', track.ambientColor);
    } else {
      const defaultGlow = 'rgba(30, 215, 96, 0.2)';
      setAmbientColor(defaultGlow);
      document.documentElement.style.setProperty('--ambient-color', defaultGlow);
    }

    let streamSource = track.streamUrl;
    if (window.electronAPI?.getOfflineAudioUrl) {
      try {
        const offlineUrl = await window.electronAPI.getOfflineAudioUrl(track.id);
        if (offlineUrl) streamSource = offlineUrl;
      } catch {}
    }

    const audio = audioRef.current;
    // Store current source for fallback handling on error
    audio.dataset.fallbackUrl = track.fallbackUrl || '';
    audio.dataset.streamUrl = track.streamUrl || '';
    audio.dataset.triedFallback = '0';
    audio.src = streamSource;
    audio.load();
    audio.play().catch(e => {
      console.log('Playback start failed:', e.message, 'src:', streamSource);
      // If initial play fails and we have fallback, try it
      if (track.fallbackUrl && streamSource !== track.fallbackUrl && audio.dataset.triedFallback === '0') {
        console.log('Retrying with fallback URL:', track.fallbackUrl);
        audio.dataset.triedFallback = '1';
        audio.src = track.fallbackUrl;
        audio.load();
        audio.play().catch(err2 => console.log('Fallback playback failed:', err2.message));
      }
    });
    // Record play history for recommendations
    Storage.pushPlayHistory(track.id);

    // Lyrics handling - support both string LRC and array
    if (Array.isArray(track.lyrics) && track.lyrics.length > 0) {
      setLyrics(track.lyrics);
    } else if (typeof track.lyrics === 'string') {
      setLyrics(parseLrc(track.lyrics));
    } else if (isConnected) {
      getTrackLyrics(serverUrl, token, track.id).then(lrc => {
        if (!lrc) setLyrics([]);
        else if (Array.isArray(lrc)) setLyrics(lrc);
        else if (typeof lrc === 'string') setLyrics(parseLrc(lrc));
        else setLyrics([]);
      }).catch(() => setLyrics([]));
    } else {
      setLyrics([]);
    }
  }, [isConnected, serverUrl, token]);

  const togglePlay = useCallback(() => {
    const q = queueRef.current;
    const track = currentTrackRef.current;
    if (!track && q.length > 0) {
      playTrack(q[0], q, 0);
      return;
    }
    if (isPlayingRef.current) {
      audioRef.current.pause();
    } else {
      audioRef.current.play().catch(() => {});
    }
  }, [playTrack]);

  const getNextIndex = useCallback(() => {
    const q = queueRef.current;
    const idx = queueIndexRef.current;
    if (q.length === 0) return -1;
    if (isShuffle) {
      if (q.length === 1) return 0;
      let next;
      // Avoid immediate repeat
      do {
        next = Math.floor(Math.random() * q.length);
      } while (next === idx);
      return next;
    }
    let nextIdx = idx + 1;
    if (nextIdx >= q.length) {
      if (repeatMode === 'all') return 0;
      return -1;
    }
    return nextIdx;
  }, [isShuffle, repeatMode]);

  const nextTrack = useCallback(() => {
    const nextIdx = getNextIndex();
    if (nextIdx === -1) return;
    const q = queueRef.current;
    queueIndexRef.current = nextIdx;
    setQueueIndex(nextIdx);
    playTrack(q[nextIdx], q, nextIdx);
  }, [getNextIndex, playTrack]);

  const prevTrack = useCallback(() => {
    const audio = audioRef.current;
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const q = queueRef.current;
    if (q.length === 0) return;
    let prevIdx = queueIndexRef.current - 1;
    if (prevIdx < 0) {
      if (repeatMode === 'all' || isShuffle) prevIdx = q.length - 1;
      else {
        audio.currentTime = 0;
        return;
      }
    }
    queueIndexRef.current = prevIdx;
    setQueueIndex(prevIdx);
    playTrack(q[prevIdx], q, prevIdx);
  }, [playTrack, repeatMode, isShuffle]);

  // Media keys - stable subscription with refs
  useEffect(() => {
    if (!window.electronAPI?.onMediaKey) return;
    const unsubscribe = window.electronAPI.onMediaKey((key) => {
      if (key === 'play-pause') togglePlay();
      if (key === 'next') nextTrack();
      if (key === 'prev') prevTrack();
      if (key === 'stop') audioRef.current.pause();
    });
    return unsubscribe;
  }, [togglePlay, nextTrack, prevTrack]);

  // Audio listeners
  useEffect(() => {
    const audio = audioRef.current;

    const onPlay = () => {
      setIsPlaying(true);
      isPlayingRef.current = true;
      updateDiscord(true);
      if (isConnected && currentTrackRef.current) {
        reportPlaybackStart(serverUrl, token, currentTrackRef.current.id);
      }
    };

    const onPause = () => {
      setIsPlaying(false);
      isPlayingRef.current = false;
      updateDiscord(false);
      if (isConnected && currentTrackRef.current) {
        reportPlaybackProgress(serverUrl, token, currentTrackRef.current.id, audio.currentTime, true);
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      setDuration(audio.duration || currentTrackRef.current?.duration || 0);
    };

    const onEnded = () => {
      if (repeatMode === 'one') {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else {
        nextTrack();
      }
    };

    const onError = () => {
      const err = audio.error;
      const track = currentTrackRef.current;
      console.error('Audio playback error:', err, 'track:', track, 'src:', audio.currentSrc || audio.src, 'code:', err?.code, 'msg:', err?.message);
      setIsPlaying(false);
      isPlayingRef.current = false;
      // Try fallback URL once before giving up (common when /Audio/stream fails but /Items/Download works)
      const fallback = audio.dataset.fallbackUrl;
      const tried = audio.dataset.triedFallback === '1';
      if (fallback && !tried && audio.currentSrc !== fallback) {
        console.log('Audio error - retrying with fallback:', fallback);
        audio.dataset.triedFallback = '1';
        audio.src = fallback;
        audio.load();
        audio.play().catch(e => console.log('Fallback retry failed:', e.message));
        return;
      }
      if (err?.code === 4) {
        console.warn(`MEDIA_ERR_SRC_NOT_SUPPORTED - Kaynak bulunamadı veya format desteklenmiyor: ${track?.title} (${track?.id}) - Jellyfin'de dosya yolu ve izinleri kontrol edin. Stream: ${track?.streamUrl}`);
      }
    };

    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTimeUpdate);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onError);

    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTimeUpdate);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onError);
    };
  }, [repeatMode, isConnected, serverUrl, token, updateDiscord, nextTrack]);

  const seek = (timeInSeconds) => {
    const clamped = Math.max(0, Math.min(timeInSeconds, audioRef.current.duration || timeInSeconds));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
    updateDiscord(isPlayingRef.current);
  };

  const changeVolume = (vol) => {
    const clamped = Math.min(1, Math.max(0, Number(vol) || 0));
    setVolume(clamped);
    Storage.setVolume(clamped);
    if (isMuted && clamped > 0) {
      setIsMuted(false);
      Storage.setMuted(false);
    }
  };

  const toggleMute = () => {
    const nextMute = !isMuted;
    setIsMuted(nextMute);
    Storage.setMuted(nextMute);
  };

  const toggleShuffle = () => {
    const nextShuffle = !isShuffle;
    setIsShuffle(nextShuffle);
    Storage.setShuffle(nextShuffle);
  };

  const toggleRepeat = () => {
    const modes = ['off', 'all', 'one'];
    const currentIdx = modes.indexOf(repeatMode);
    const nextMode = modes[(currentIdx + 1) % modes.length];
    setRepeatMode(nextMode);
    Storage.setRepeat(nextMode);
  };

  const toggleFavorite = async (track) => {
    if (!track?.id) return;
    const isFav = favorites.includes(track.id);
    const newFavs = isFav ? favorites.filter(id => id !== track.id) : [...favorites, track.id];
    setFavorites(newFavs);
    Storage.saveFavorites(newFavs);
    showToast(isFav ? 'Beğenilenlerden çıkarıldı' : '♥ Beğenilenlere eklendi', isFav ? 'info' : 'success');

    if (isConnected) {
      apiToggleFavorite(serverUrl, token, userId, track.id, !isFav).catch(() => {});
    }
  };

  const downloadTrack = async (track) => {
    if (!track?.id || !track?.streamUrl) {
      alert('İndirilecek parça bilgisi eksik.');
      return;
    }
    if (!window.electronAPI?.downloadTrack) {
      // Browser fallback: direct download via anchor tag
      try {
        const a = document.createElement('a');
        a.href = track.streamUrl;
        const safeName = `${track.artist} - ${track.title}`.replace(/[\\/:*?"<>|]/g, '_');
        a.download = `${safeName}.mp3`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } catch (err) {
        console.error('Browser download failed:', err);
      }
      return;
    }
    if (offlineTracks.some(t => t.id === track.id)) return;
    setDownloadingIds(prev => new Set(prev).add(track.id));
    try {
      const res = await window.electronAPI.downloadTrack(track);
      if (res.success) {
        setOfflineTracks(prev => [...prev.filter(t => t.id !== track.id), res.track]);
      } else {
        console.error('Download failed:', res.error);
        alert(`İndirme başarısız: ${res.error}`);
      }
    } catch (err) {
      console.error('Download error:', err);
      alert(`İndirme hatası: ${err.message}`);
    } finally {
      setDownloadingIds(prev => {
        const next = new Set(prev);
        next.delete(track.id);
        return next;
      });
    }
  };

  const deleteOffline = async (trackId) => {
    if (!window.electronAPI?.deleteOfflineTrack) return;
    const res = await window.electronAPI.deleteOfflineTrack(trackId);
    if (res.success) {
      setOfflineTracks(prev => prev.filter(t => t.id !== trackId));
    } else {
      alert(`Silme başarısız: ${res.error}`);
    }
  };

  return (
    <PlayerContext.Provider
      value={{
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
        playTrack,
        togglePlay,
        nextTrack,
        prevTrack,
        seek,
        changeVolume,
        toggleMute,
        toggleShuffle,
        toggleRepeat,
        toggleFavorite,
        setShowLyrics,
        setShowQueue,
        downloadTrack,
        deleteOffline,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('usePlayer must be used within PlayerProvider');
  return context;
}
