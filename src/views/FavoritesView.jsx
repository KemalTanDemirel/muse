import React, { useMemo } from 'react';
import { Play, Pause, Heart } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';

export default function FavoritesView({ libraryData, localTracks = [], onSelectArtist, onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay, favorites, offlineTracks } = usePlayer();
  const { t } = useSettings();

  const favoriteTracks = useMemo(() => {
    const seen = new Set();
    const result = [];
    for (const tr of [...(libraryData.tracks || []), ...offlineTracks, ...localTracks]) {
      if (!tr?.id || seen.has(tr.id) || !favorites.includes(tr.id)) continue;
      seen.add(tr.id);
      result.push(tr);
    }
    return result;
  }, [libraryData.tracks, offlineTracks, localTracks, favorites]);

  const isFavoritesPlaying = isPlaying && favoriteTracks.some(tr => tr.id === currentTrack?.id);

  const handlePlayFavorites = () => {
    if (favoriteTracks.length === 0) return;
    if (isFavoritesPlaying) {
      togglePlay();
    } else {
      playTrack(favoriteTracks[0], favoriteTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <div className="detail-cover favorites-cover">
          <Heart size={80} fill="#fff" color="#fff" />
        </div>
        <div className="detail-info">
          <span className="detail-type">{t('smart.subtitle')}</span>
          <h1 className="detail-title">{t('smart.liked')}</h1>
          <p className="detail-overview">{t('smart.likedDesc')}</p>
          <div className="detail-meta">
            <span>Muse</span>
            <span className="dot">•</span>
            <span>{t('detail.tracksCount', { count: favoriteTracks.length })}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayFavorites}
          disabled={favoriteTracks.length === 0}
          title={isFavoritesPlaying ? t('common.pause') : t('detail.playFavorites')}
        >
          {isFavoritesPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      {favoriteTracks.length > 0 ? (
        <TrackTable
          tracks={favoriteTracks}
          showCover={true}
          showAlbum={true}
          onSelectArtist={onSelectArtist}
          onSelectAlbum={onSelectAlbum}
        />
      ) : (
        <div className="empty-panel">
          <Heart size={38} style={{ opacity: 0.35 }} />
          <div className="empty-panel-title">{t('track.noTracks')}</div>
        </div>
      )}
    </div>
  );
}
