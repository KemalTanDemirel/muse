import React, { useMemo } from 'react';
import { Play, Pause, Heart } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';

export default function FavoritesView({ libraryData, localTracks = [], onSelectArtist, onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay, favorites, offlineTracks } = usePlayer();

  const favoriteTracks = useMemo(() => {
    const seen = new Set();
    const result = [];
    for (const t of [...(libraryData.tracks || []), ...offlineTracks, ...localTracks]) {
      if (!t?.id || seen.has(t.id) || !favorites.includes(t.id)) continue;
      seen.add(t.id);
      result.push(t);
    }
    return result;
  }, [libraryData.tracks, offlineTracks, localTracks, favorites]);

  const isFavoritesPlaying = isPlaying && favoriteTracks.some(t => t.id === currentTrack?.id);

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
        <div
          style={{
            width: '220px',
            height: '220px',
            borderRadius: '4px',
            background: 'linear-gradient(135deg, #450af5 0%, #8e8ee5 50%, #c4efd9 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.7)',
            flexShrink: 0,
          }}
        >
          <Heart size={80} fill="#fff" color="#fff" />
        </div>
        <div className="detail-info">
          <span className="detail-type">Çalma Listesi</span>
          <h1 className="detail-title">Beğenilen Şarkılar</h1>
          <div className="detail-meta">
            <span>Muse</span>
            <span className="dot">•</span>
            <span>{favoriteTracks.length} şarkı</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayFavorites}
          title={isFavoritesPlaying ? "Duraklat" : "Beğenilenleri Çal"}
        >
          {isFavoritesPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      <TrackTable
        tracks={favoriteTracks}
        showCover={true}
        showAlbum={true}
        onSelectArtist={onSelectArtist}
        onSelectAlbum={onSelectAlbum}
      />
    </div>
  );
}
