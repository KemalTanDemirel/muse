import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { Storage } from '../services/storage';
import { reportPlaybackStart, reportPlaybackProgress, reportPlaybackStopped, toggleFavorite as apiToggleFavorite, getTrackLyrics } from '../services/jellyfin';
import { useAuth } from './AuthContext';

const PlayerContext = createContext(null);

export function PlayerProvider({ children }) {
  const { isConnected, serverUrl, token, userId } = useAuth();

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

  // Load offline tracks
  useEffect(() => {
    if (window.electronAPI?.getOfflineTracks) {
      window.electronAPI.getOfflineTracks().then(tracks => {
        if (tracks) setOfflineTracks(tracks);
      });
    }
  }, []);

  // Media keys
  useEffect(() => {
    if (window.electronAPI?.onMediaKey) {
      const unsubscribe = window.electronAPI.onMediaKey((key) => {
        if (key === 'play-pause') togglePlay();
        if (key === 'next') nextTrack();
        if (key === 'prev') prevTrack();
      });
      return unsubscribe;
    }
  }, [currentTrack, isPlaying, queueIndex, queue]);

  // Audio volume
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = isMuted ? 0 : volume;
    }
  }, [volume, isMuted]);

  // Audio listeners
  useEffect(() => {
    const audio = audioRef.current;

    const onPlay = () => {
      setIsPlaying(true);
      updateDiscord(true);
      if (isConnected && currentTrack) {
        reportPlaybackStart(serverUrl, token, currentTrack.id);
      }
    };

    const onPause = () => {
      setIsPlaying(false);
      updateDiscord(false);
      if (isConnected && currentTrack) {
        reportPlaybackProgress(serverUrl, token, currentTrack.id, audio.currentTime, true);
      }
    };

    const onTimeUpdate = () => {
      setCurrentTime(audio.currentTime);
      setDuration(audio.duration || currentTrack?.duration || 0);
    };

    const onEnded = () => {
      if (repeatMode === 'one') {
        audio.currentTime = 0;
        audio.play();
      } else {
        nextTrack();
      }
    };

    const onError = (e) => {
      console.error('Audio playback error:', e);
      setIsPlaying(false);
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
  }, [currentTrack, repeatMode, isConnected, serverUrl, token]);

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

  const updateDiscord = (playingState) => {
    if (window.electronAPI?.setDiscordRPC && currentTrack) {
      window.electronAPI.setDiscordRPC({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album,
        duration: audioRef.current.duration || currentTrack.duration || 0,
        position: audioRef.current.currentTime || 0,
        isPlaying: playingState,
        coverUrl: currentTrack.imageUrl || '',
      });
    }
  };

  const playTrack = async (track, newQueue = null, index = 0) => {
    if (!track) return;
    setCurrentTrack(track);

    if (newQueue) {
      setQueue(newQueue);
      setQueueIndex(index);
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
      const offlineUrl = await window.electronAPI.getOfflineAudioUrl(track.id);
      if (offlineUrl) streamSource = offlineUrl;
    }

    audioRef.current.src = streamSource;
    audioRef.current.play().catch(e => console.log('Playback start:', e));

    if (track.lyrics) {
      setLyrics(track.lyrics);
    } else if (isConnected) {
      getTrackLyrics(serverUrl, token, track.id).then(lrc => {
        if (lrc) setLyrics(lrc);
        else setLyrics([]);
      });
    } else {
      setLyrics([]);
    }
  };

  const togglePlay = () => {
    if (!currentTrack && queue.length > 0) {
      playTrack(queue[0], queue, 0);
      return;
    }
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
  };

  const nextTrack = () => {
    if (queue.length === 0) return;
    let nextIdx = queueIndex + 1;
    if (isShuffle) {
      nextIdx = Math.floor(Math.random() * queue.length);
    } else if (nextIdx >= queue.length) {
      if (repeatMode === 'all') nextIdx = 0;
      else return;
    }
    setQueueIndex(nextIdx);
    playTrack(queue[nextIdx], queue, nextIdx);
  };

  const prevTrack = () => {
    if (audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      return;
    }
    if (queue.length === 0) return;
    let prevIdx = queueIndex - 1;
    if (prevIdx < 0) {
      prevIdx = queue.length - 1;
    }
    setQueueIndex(prevIdx);
    playTrack(queue[prevIdx], queue, prevIdx);
  };

  const seek = (timeInSeconds) => {
    audioRef.current.currentTime = timeInSeconds;
    setCurrentTime(timeInSeconds);
    updateDiscord(isPlaying);
  };

  const changeVolume = (vol) => {
    setVolume(vol);
    Storage.setVolume(vol);
    if (isMuted && vol > 0) {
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
    const isFav = favorites.includes(track.id);
    const newFavs = isFav ? favorites.filter(id => id !== track.id) : [...favorites, track.id];
    setFavorites(newFavs);
    Storage.saveFavorites(newFavs);

    if (isConnected) {
      apiToggleFavorite(serverUrl, token, userId, track.id, !isFav).catch(() => {});
    }
  };

  const downloadTrack = async (track) => {
    if (!window.electronAPI?.downloadTrack) return;
    setDownloadingIds(prev => new Set(prev).add(track.id));
    try {
      const res = await window.electronAPI.downloadTrack(track);
      if (res.success) {
        setOfflineTracks(prev => [...prev.filter(t => t.id !== track.id), res.track]);
      }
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
