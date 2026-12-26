import React, { useState, useEffect } from 'react';
import { Play, Pause, Loader2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { getPlaylistItems } from '../services/jellyfin';

export default function PlaylistView({ playlist, libraryData, onSelectArtist, onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { isConnected, serverUrl, token, userId } = useAuth();
  const [playlistTracks, setPlaylistTracks] = useState([]);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);

  const playlistId = playlist?.id || '';

  useEffect(() => {
    if (!playlist) {
      setPlaylistTracks([]);
      return;
    }
    // Fallback: tracks may already carry playlistId (e.g. cached/legacy data)
    const fallback = (libraryData.tracks || []).filter(t => t.playlistId === playlistId);
    if (!isConnected || !playlistId || !serverUrl || !token || !userId) {
      setPlaylistTracks(fallback);
      return;
    }
    let cancelled = false;
    setIsLoadingTracks(true);
    getPlaylistItems(serverUrl, token, userId, playlistId, 500)
      .then(tracks => {
        if (cancelled) return;
        setPlaylistTracks(Array.isArray(tracks) ? tracks : []);
      })
      .catch(err => {
        if (cancelled) return;
        console.warn('Failed to load playlist items:', err?.message);
        setPlaylistTracks(fallback);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingTracks(false);
      });
    return () => { cancelled = true; };
  }, [playlist, playlistId, isConnected, serverUrl, token, userId, libraryData.tracks]);

  if (!playlist) return null;

  const isPlaylistPlaying = isPlaying && playlistTracks.some(t => t.id === currentTrack?.id);

  const handlePlayPlaylist = () => {
    if (playlistTracks.length === 0) return;
    if (isPlaylistPlaying) {
      togglePlay();
    } else {
      playTrack(playlistTracks[0], playlistTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <img
          src={playlist.imageUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500'}
          alt={playlist.name}
          className="detail-cover"
        />
        <div className="detail-info">
          <span className="detail-type">Çalma Listesi</span>
          <h1 className="detail-title">{playlist.name}</h1>
          {playlist.description && (
            <p style={{ color: '#a7a7a7', fontSize: '14px', margin: '4px 0' }}>
              {playlist.description}
            </p>
          )}
          <div className="detail-meta">
            <span>Muse</span>
            <span className="dot">•</span>
            <span>{isLoadingTracks ? 'yükleniyor...' : `${playlistTracks.length} şarkı`}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayPlaylist}
          title={isPlaylistPlaying ? "Duraklat" : "Çalma Listesini Çal"}
        >
          {isPlaylistPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      {isLoadingTracks ? (
        <div style={{ color: '#a7a7a7', padding: '24px 0', display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px' }}>
          <Loader2 size={18} className="spin" color="#1ed760" />
          Çalma listesi şarkıları yükleniyor...
        </div>
      ) : (
        <TrackTable
          tracks={playlistTracks}
          showCover={true}
          showAlbum={true}
          onSelectArtist={onSelectArtist}
          onSelectAlbum={onSelectAlbum}
        />
      )}
    </div>
  );
}
