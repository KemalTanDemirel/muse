import React from 'react';
import { Download, Play, Pause, CheckCircle2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';

export default function OfflineView({ onSelectArtist, onSelectAlbum }) {
  const { offlineTracks, currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { t } = useSettings();

  const isOfflinePlaying = isPlaying && offlineTracks.some(tr => tr.id === currentTrack?.id);

  const handlePlayAll = () => {
    if (offlineTracks.length === 0) return;
    if (isOfflinePlaying) {
      togglePlay();
    } else {
      playTrack(offlineTracks[0], offlineTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <div className="detail-cover offline-cover">
          <Download size={80} color="#fff" />
        </div>
        <div className="detail-info">
          <div className="detail-artist-badge">
            <CheckCircle2 size={16} fill="currentColor" color="#000" />
            <span>{t('detail.offline')}</span>
          </div>
          <h1 className="detail-title">{t('nav.offline')}</h1>
          <p className="detail-overview">{t('detail.offlineDesc')}</p>
          <div className="detail-meta">
            <span>{t('detail.downloadsCount', { count: offlineTracks.length })}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayAll}
          disabled={offlineTracks.length === 0}
          title={isOfflinePlaying ? t('common.pause') : t('detail.playOffline')}
        >
          {isOfflinePlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      {offlineTracks.length > 0 ? (
        <TrackTable
          tracks={offlineTracks}
          showCover={true}
          showAlbum={true}
          onSelectArtist={onSelectArtist}
          onSelectAlbum={onSelectAlbum}
        />
      ) : (
        <div className="empty-panel">
          <Download size={42} style={{ opacity: 0.3 }} />
          <div className="empty-panel-title">{t('detail.offlineEmptyTitle')}</div>
          <div className="empty-panel-sub">{t('detail.offlineEmptyDesc')}</div>
        </div>
      )}
    </div>
  );
}
