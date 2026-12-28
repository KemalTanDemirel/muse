import React, { useRef, useState, useEffect } from 'react';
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
  Maximize2,
  Timer,
  SlidersHorizontal,
  AudioLines,
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { formatTime, isLocalTrack, isLiveTrack, isOnlineTrack } from '../services/trackUtils';
import { emitAppEvent, APP_EVENTS } from '../services/events';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=120';
const SLEEP_OPTIONS = [15, 30, 45, 60];

function formatCountdown(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}:${sec < 10 ? '0' : ''}${sec}`;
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
    sleepTimer,
    sleepRemaining,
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
    setSleepTimer,
  } = usePlayer();
  const { settings, updateSettings, t } = useSettings();

  const [isSeeking, setIsSeeking] = useState(false);
  const [seekValue, setSeekValue] = useState(0);
  const [sleepMenuOpen, setSleepMenuOpen] = useState(false);
  const progressBarRef = useRef(null);
  const volumeBarRef = useRef(null);
  const sleepWrapRef = useRef(null);

  useEffect(() => {
    if (!sleepMenuOpen) return undefined;
    const onDown = (e) => {
      if (sleepWrapRef.current && !sleepWrapRef.current.contains(e.target)) setSleepMenuOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setSleepMenuOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [sleepMenuOpen]);

  const isFavorite = currentTrack && favorites.includes(currentTrack.id);
  const isDownloaded = currentTrack && offlineTracks.some(tr => tr.id === currentTrack.id);
  const isDownloading = currentTrack && downloadingIds.has(currentTrack.id);
  const isLocal = currentTrack && isLocalTrack(currentTrack);
  const isLive = currentTrack && isLiveTrack(currentTrack);
  const isOnline = currentTrack && isOnlineTrack(currentTrack);
  const sleepActive = sleepTimer?.mode && sleepTimer.mode !== 'off';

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
      seek(p * duration);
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
    const onMove = (ev) => {
      const p = getPercentFromEvent(ev, volumeBarRef);
      changeVolume(p);
    };
    const onUp = (ev) => {
      const p = getPercentFromEvent(ev, volumeBarRef);
      changeVolume(p);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    handleVolumeChange(e);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const progressPercent = duration ? Math.min(100, ((isSeeking ? seekValue : currentTime) / duration) * 100) : 0;
  const currentVol = isMuted ? 0 : volume;

  const sleepButtonTitle = sleepTimer?.mode === 'time'
    ? t('player.sleepActive', { time: formatCountdown(sleepRemaining) })
    : sleepTimer?.mode === 'end'
      ? t('player.sleepEnd')
      : t('player.sleepTimer');

  const visualizerOn = !!settings.visualizerEnabled;

  return (
    <footer className={`player-bar ${visualizerOn && !isMini ? 'with-visualizer' : ''}`}>
      <div className="player-left">
        {currentTrack ? (
          <>
            <img
              src={currentTrack.imageUrl || DEFAULT_COVER}
              alt={currentTrack.title}
              className="player-cover"
            />
            <div className="player-track-info">
              <span className="player-title" title={currentTrack.title}>
                {currentTrack.title}
                {currentTrack.hasCue && <span className="mini-badge" style={{ marginLeft: 6 }}>CUE</span>}
              </span>
              {isLive && <span className="live-badge" style={{ marginLeft: 6 }}>{t('radio.live')}</span>}
              <span className="player-artist" title={currentTrack.artist}>
                {currentTrack.artist}
                {currentTrack.album ? ` • ${currentTrack.album}` : ''}
              </span>
            </div>
            {!isOnline && (
              <button
                className={`player-fav-btn ${isFavorite ? 'active' : ''}`}
                onClick={() => toggleFavorite(currentTrack)}
                title={isFavorite ? t('player.favoriteRemove') : t('player.favoriteAdd')}
              >
                <Heart size={18} fill={isFavorite ? 'var(--color-primary)' : 'none'} />
              </button>
            )}
          </>
        ) : (
          <div style={{ color: 'var(--color-text-subdued)', fontSize: '13px' }}>{t('player.selectTrack')}</div>
        )}
      </div>

      <div className="player-center">
        <div className="player-controls">
          {!isLive && (
            <>
              <button
                className={`ctrl-btn ${isShuffle ? 'active' : ''}`}
                onClick={toggleShuffle}
                title={t('player.shuffle')}
              >
                <Shuffle size={16} />
              </button>

              <button className="ctrl-btn" onClick={prevTrack} title={t('player.prev')}>
                <SkipBack size={20} />
              </button>
            </>
          )}

          <button
            className="play-pause-main-btn"
            onClick={togglePlay}
            title={isPlaying ? t('player.pause') : t('player.play')}
          >
            {isPlaying ? <Pause size={18} fill="#000" /> : <Play size={18} fill="#000" style={{ marginLeft: '2px' }} />}
          </button>

          {!isLive && (
            <>
              <button className="ctrl-btn" onClick={nextTrack} title={t('player.next')}>
                <SkipForward size={20} />
              </button>

              <button
                className={`ctrl-btn ${repeatMode !== 'off' ? 'active' : ''}`}
                onClick={toggleRepeat}
                title={`${t('player.repeat')}: ${repeatMode}`}
              >
                {repeatMode === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
              </button>
            </>
          )}
        </div>

        {isLive ? (
          <div className="player-live-row">
            <span className="live-badge">{t('radio.live')}</span>
            <span className="playback-time">{formatTime(currentTime)}</span>
          </div>
        ) : (
          <div className="playback-bar">
          <span className="playback-time">
            {formatTime(isSeeking ? seekValue : currentTime)}
          </span>

          <div
            className="slider-container"
            ref={progressBarRef}
            onClick={handleScrub}
            onMouseDown={handleProgressMouseDown}
            title={t('common.seconds')}
          >
            <div className="slider-track">
              <div className="slider-progress" style={{ width: `${progressPercent}%` }} />
            </div>
            <div
              className="slider-thumb"
              style={{ left: `${progressPercent}%`, opacity: isSeeking ? 1 : undefined }}
            />
          </div>

          <span className="playback-time">{formatTime(duration)}</span>
          </div>
        )}
      </div>

      <div className="player-right">
        {!isMini && (
          <>
            <div className="player-popover-wrap" ref={sleepWrapRef}>
              <button
                className={`ctrl-btn ${sleepActive ? 'active' : ''}`}
                onClick={() => setSleepMenuOpen(v => !v)}
                title={sleepButtonTitle}
              >
                <Timer size={18} />
                {sleepTimer?.mode === 'time' && (
                  <span className="ctrl-badge">{formatCountdown(sleepRemaining)}</span>
                )}
              </button>
              {sleepMenuOpen && (
                <div className="player-popover sleep-popover">
                  <div className="popover-title">
                    <Timer size={14} /> {t('sleep.title')}
                  </div>
                  {SLEEP_OPTIONS.map(min => (
                    <button
                      key={min}
                      className={`context-item ${sleepTimer?.mode === 'time' && sleepTimer.minutes === min ? 'active' : ''}`}
                      onClick={() => { setSleepTimer(min); setSleepMenuOpen(false); }}
                    >
                      {t(`sleep.${min}`)}
                    </button>
                  ))}
                  <button
                    className={`context-item ${sleepTimer?.mode === 'end' ? 'active' : ''}`}
                    onClick={() => { setSleepTimer('end'); setSleepMenuOpen(false); }}
                  >
                    {t('sleep.endOfTrack')}
                  </button>
                  {sleepActive && (
                    <>
                      <div className="context-sep" />
                      <button
                        className="context-item danger"
                        onClick={() => { setSleepTimer(0); setSleepMenuOpen(false); }}
                      >
                        {t('sleep.cancel')}
                      </button>
                    </>
                  )}
                  {sleepTimer?.mode === 'time' && (
                    <div className="popover-foot">{t('sleep.remaining')}: {formatCountdown(sleepRemaining)}</div>
                  )}
                </div>
              )}
            </div>

            <button
              className="ctrl-btn"
              onClick={() => emitAppEvent(APP_EVENTS.OPEN_AUDIO_PANEL)}
              title={t('player.audioSettings')}
            >
              <SlidersHorizontal size={18} />
            </button>

            <button
              className={`ctrl-btn ${visualizerOn ? 'active' : ''}`}
              onClick={() => updateSettings({ visualizerEnabled: !visualizerOn })}
              title={t('audioPanel.visualizer')}
            >
              <AudioLines size={18} />
            </button>
          </>
        )}

        {currentTrack && !isLocal && !isLive && (
          <button
            className={`ctrl-btn ${isDownloaded ? 'active' : ''}`}
            onClick={() => {
              if (isDownloaded) deleteOffline(currentTrack.id);
              else downloadTrack(currentTrack);
            }}
            title={isDownloaded ? t('player.downloaded') : t('player.download')}
          >
            {isDownloading ? (
              <Loader2 size={18} className="spin" />
            ) : isDownloaded ? (
              <Check size={18} color="var(--color-primary)" />
            ) : (
              <Download size={18} />
            )}
          </button>
        )}

        {!isLive && (
          <button
            className={`ctrl-btn ${showLyrics ? 'active' : ''}`}
            onClick={() => setShowLyrics(!showLyrics)}
            title={t('player.lyrics')}
          >
            <Mic2 size={18} />
          </button>
        )}

        <button
          className={`ctrl-btn ${showQueue ? 'active' : ''}`}
          onClick={() => setShowQueue(!showQueue)}
          title={t('player.queue')}
        >
          <ListMusic size={18} />
        </button>

        <div className="volume-wrapper">
          <button className="ctrl-btn" onClick={toggleMute} title={t('player.mute')}>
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
            title={t('audioPanel.masterVolume')}
          >
            <div className="slider-track">
              <div className="slider-progress" style={{ width: `${currentVol * 100}%` }} />
            </div>
            <div className="slider-thumb" style={{ left: `${currentVol * 100}%` }} />
          </div>
        </div>

        {!isMini ? (
          <button className="ctrl-btn" onClick={() => window.electronAPI?.toggleMiniPlayer(true)} title={t('player.mini')}>
            <PictureInPicture2 size={18} />
          </button>
        ) : (
          <button className="ctrl-btn" onClick={onExpand} title={t('player.expand')}>
            <Maximize2 size={18} />
          </button>
        )}
      </div>
    </footer>
  );
}
