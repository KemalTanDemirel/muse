import React, { useRef, useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Heart,
  Volume2,
  Volume1,
  VolumeX,
  Mic2,
  ListMusic,
  Download,
  Check,
  Loader2,
  PictureInPicture2,
  Maximize2
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

function formatTime(seconds) {
  if (isNaN(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function PlayerBar({ isMini = false, onExpand }) {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    isMuted,
    isShuffle,
    repeatMode,
    showLyrics,
    showQueue,
    favorites,
    offlineTracks,
    downloadingIds,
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
  } = usePlayer();

  const [isSeeking, setIsSeeking] = useState(false);
  const [seekValue, setSeekValue] = useState(0);
  const progressBarRef = useRef(null);
  const volumeBarRef = useRef(null);
  const isDraggingVolume = useRef(false);

  const isFavorite = currentTrack && favorites.includes(currentTrack.id);
  const isDownloaded = currentTrack && offlineTracks.some(t => t.id === currentTrack.id);
  const isDownloading = currentTrack && downloadingIds.has(currentTrack.id);
  const isLocalTrack = currentTrack && (currentTrack.isLocal || String(currentTrack.streamUrl || '').startsWith('local-audio://'));

  const getPercentFromEvent = (e, ref) => {
    if (!ref.current) return 0;
    const rect = ref.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };

  const handleScrub = (e) => {
    if (!duration) return;
    const percent = getPercentFromEvent(e, progressBarRef);
    seek(percent * duration);
  };

  const handleProgressMouseDown = (e) => {
    if (!duration) return;
    e.preventDefault();
    const percent = getPercentFromEvent(e, progressBarRef);
    setIsSeeking(true);
    setSeekValue(percent * duration);
    const onMove = (ev) => {
      const p = getPercentFromEvent(ev, progressBarRef);
      setSeekValue(p * duration);
    };
    const onUp = (ev) => {
      const p = getPercentFromEvent(ev, progressBarRef);
      const t = p * duration;
      seek(t);
      setIsSeeking(false);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handleVolumeChange = (e) => {
    const percent = getPercentFromEvent(e, volumeBarRef);
    changeVolume(percent);
  };

  const handleVolumeMouseDown = (e) => {
    e.preventDefault();
    isDraggingVolume.current = true;
    const onMove = (ev) => {
      const p = getPercentFromEvent(ev, volumeBarRef);
      changeVolume(p);
    };
    const onUp = (ev) => {
      const p = getPercentFromEvent(ev, volumeBarRef);
      changeVolume(p);
      isDraggingVolume.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    // Immediate update on mousedown position
    handleVolumeChange(e);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const progressPercent = duration ? ((isSeeking ? seekValue : currentTime) / duration) * 100 : 0;
  const currentVol = isMuted ? 0 : volume;

  return (
    <footer className="player-bar">
      <div className="player-left">
        {currentTrack ? (
          <>
            <img
              src={currentTrack.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=120'}
              alt={currentTrack.title}
              className="player-cover"
            />
            <div className="player-track-info">
              <span className="player-title" title={currentTrack.title}>
                {currentTrack.title}
              </span>
              <span className="player-artist" title={currentTrack.artist}>
                {currentTrack.artist}
              </span>
            </div>
            <button
              className={`player-fav-btn ${isFavorite ? 'active' : ''}`}
              onClick={() => toggleFavorite(currentTrack)}
              title={isFavorite ? "Beğenilenlerden Kaldır" : "Beğenilenlere Ekle"}
            >
              <Heart size={18} fill={isFavorite ? '#1ed760' : 'none'} />
            </button>
          </>
        ) : (
          <div style={{ color: '#666', fontSize: '13px' }}>Bir şarkı seçin...</div>
        )}
      </div>

      <div className="player-center">
        <div className="player-controls">
          <button
            className={`ctrl-btn ${isShuffle ? 'active' : ''}`}
            onClick={toggleShuffle}
            title="Karıştır"
          >
            <Shuffle size={16} />
          </button>

          <button className="ctrl-btn" onClick={prevTrack} title="Önceki">
            <SkipBack size={20} />
          </button>

          <button
            className="play-pause-main-btn"
            onClick={togglePlay}
            title={isPlaying ? "Duraklat" : "Oynat"}
          >
            {isPlaying ? <Pause size={18} fill="#000" /> : <Play size={18} fill="#000" style={{ marginLeft: '2px' }} />}
          </button>

          <button className="ctrl-btn" onClick={nextTrack} title="Sonraki">
            <SkipForward size={20} />
          </button>

          <button
            className={`ctrl-btn ${repeatMode !== 'off' ? 'active' : ''}`}
            onClick={toggleRepeat}
            title={`Tekrarla: ${repeatMode}`}
          >
            {repeatMode === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
          </button>
        </div>

        <div className="playback-bar">
          <span className="playback-time">
            {formatTime(isSeeking ? seekValue : currentTime)}
          </span>

          <div
            className="slider-container"
            ref={progressBarRef}
            onClick={handleScrub}
            onMouseDown={handleProgressMouseDown}
            title="Sürükleyerek ayarla"
          >
            <div className="slider-track">
              <div
                className="slider-progress"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
            <div
              className="slider-thumb"
              style={{ left: `${progressPercent}%`, opacity: isSeeking ? 1 : undefined }}
            />
          </div>

          <span className="playback-time">
            {formatTime(duration)}
          </span>
        </div>
      </div>

      <div className="player-right">
        {currentTrack && !isLocalTrack && (
          <button
            className={`ctrl-btn ${isDownloaded ? 'active' : ''}`}
            onClick={() => {
              if (isDownloaded) deleteOffline(currentTrack.id);
              else downloadTrack(currentTrack);
            }}
            title={isDownloaded ? "İndirildi (Tıkla sil)" : "Çevrimdışı İndir"}
          >
            {isDownloading ? (
              <Loader2 size={18} className="spin" />
            ) : isDownloaded ? (
              <Check size={18} color="#1ed760" />
            ) : (
              <Download size={18} />
            )}
          </button>
        )}

        <button
          className={`ctrl-btn ${showLyrics ? 'active' : ''}`}
          onClick={() => setShowLyrics(!showLyrics)}
          title="Şarkı Sözleri"
        >
          <Mic2 size={18} />
        </button>

        <button
          className={`ctrl-btn ${showQueue ? 'active' : ''}`}
          onClick={() => setShowQueue(!showQueue)}
          title="Çalma Sırası"
        >
          <ListMusic size={18} />
        </button>

        <div className="volume-wrapper">
          <button className="ctrl-btn" onClick={toggleMute} title="Sesi Kapat/Aç">
            {currentVol === 0 ? (
              <VolumeX size={18} />
            ) : currentVol < 0.5 ? (
              <Volume1 size={18} />
            ) : (
              <Volume2 size={18} />
            )}
          </button>

          <div
            className="slider-container"
            ref={volumeBarRef}
            onClick={handleVolumeChange}
            onMouseDown={handleVolumeMouseDown}
            title="Sürükleyerek ses ayarla"
          >
            <div className="slider-track">
              <div
                className="slider-progress"
                style={{ width: `${currentVol * 100}%` }}
              />
            </div>
            <div
              className="slider-thumb"
              style={{ left: `${currentVol * 100}%` }}
            />
          </div>
        </div>

        {!isMini ? (
          <button className="ctrl-btn" onClick={() => window.electronAPI?.toggleMiniPlayer(true)} title="Mini Player">
            <PictureInPicture2 size={18} />
          </button>
        ) : (
          <button className="ctrl-btn" onClick={onExpand} title="Genişlet">
            <Maximize2 size={18} />
          </button>
        )}
      </div>
    </footer>
  );
}
