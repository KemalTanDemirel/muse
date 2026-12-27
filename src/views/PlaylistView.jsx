import React, { useState, useEffect } from 'react';
import { Play, Pause, Loader2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { getPlaylistItems } from '../services/jellyfin';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=500';

export default function PlaylistView({ playlist, libraryData, onSelectArtist, onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { isConnected, serverUrl, token, userId } = useAuth();
  const { t } = useSettings();
  const [playlistTracks, setPlaylistTracks] = useState([]);
  const [isLoadingTracks, setIsLoadingTracks] = useState(false);

  const playlistId = playlist?.id || '';

  useEffect(() => {
    if (!playlist) {
      setPlaylistTracks([]);
      return undefined;
    }
    const fallback = (libraryData.tracks || []).filter(tr => tr.playlistId === playlistId);
    if (!isConnected || !playlistId || !serverUrl || !token || !userId) {
      setPlaylistTracks(fallback);
      return undefined;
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

  const isPlaylistPlaying = isPlaying && playlistTracks.some(tr => tr.id === currentTrack?.id);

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
          src={playlist.imageUrl || DEFAULT_COVER}
          alt={playlist.name}
          className="detail-cover"
        />
        <div className="detail-info">
          <span className="detail-type">{t('detail.playlist')} • Jellyfin</span>
          <h1 className="detail-title">{playlist.name}</h1>
          {playlist.description && (
            <p className="detail-overview">{playlist.description}</p>
          )}
          <div className="detail-meta">
            <span>Jellyfin</span>
            <span className="dot">•</span>
            <span>{isLoadingTracks ? t('common.loading') : t('detail.tracksCount', { count: playlistTracks.length })}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayPlaylist}
          disabled={playlistTracks.length === 0}
          title={isPlaylistPlaying ? t('common.pause') : t('detail.playPlaylist')}
        >
          {isPlaylistPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      {isLoadingTracks ? (
        <div className="view-loading-inline">
          <Loader2 size={18} className="spin" color="var(--color-primary)" />
          {t('common.loading')}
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
