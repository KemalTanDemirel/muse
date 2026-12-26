import React from 'react';
import { Play, Pause, Heart, Clock, Download, Check, Loader2 } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

function formatDuration(seconds) {
  if (!seconds) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export default function TrackTable({ tracks = [], showCover = true, showAlbum = true, onSelectArtist, onSelectAlbum }) {
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    favorites,
    toggleFavorite,
    offlineTracks,
    downloadingIds,
    downloadTrack,
    deleteOffline,
  } = usePlayer();

  if (!tracks || tracks.length === 0) {
    return (
      <div style={{ padding: '32px 0', color: '#888', textAlign: 'center' }}>
        Henüz parça bulunamadı.
      </div>
    );
  }

  const handleRowClick = (track, idx) => {
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      playTrack(track, tracks, idx);
    }
  };

  return (
    <table className="track-table">
      <thead>
        <tr>
          <th style={{ width: '40px' }} className="center">#</th>
          <th>Başlık</th>
          {showAlbum && <th>Albüm</th>}
          <th style={{ width: '50px' }} className="center">İndir</th>
          <th style={{ width: '80px' }} className="right">
            <Clock size={16} style={{ verticalAlign: 'middle' }} />
          </th>
        </tr>
      </thead>
      <tbody>
        {tracks.map((track, idx) => {
          const isCurrent = currentTrack?.id === track.id;
          const isFav = favorites.includes(track.id);
          const isDownloaded = offlineTracks.some(t => t.id === track.id);
          const isDownloading = downloadingIds.has(track.id);
          const isLocalTrack = track.isLocal || String(track.streamUrl || '').startsWith('local-audio://');

          return (
            <tr
              key={`${track.id}-${idx}`}
              className={`track-row ${isCurrent ? 'active' : ''}`}
              onDoubleClick={() => playTrack(track, tracks, idx)}
            >
              <td className="track-index center" onClick={() => handleRowClick(track, idx)}>
                <span className="track-num">{idx + 1}</span>
                <span className="track-play-icon">
                  {isCurrent && isPlaying ? <Pause size={14} fill="#fff" /> : <Play size={14} fill="#fff" />}
                </span>
              </td>

              <td>
                <div className="track-main-cell">
                  {showCover && (
                    <img
                      src={track.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'}
                      alt={track.title}
                      className="track-thumb"
                    />
                  )}
                  <div className="track-meta">
                    <span className="track-title" onClick={() => handleRowClick(track, idx)}>
                      {track.title}
                    </span>
                    <span
                      className="track-artist"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectArtist) onSelectArtist(track.artistId || track.artist);
                      }}
                    >
                      {track.artist}
                    </span>
                  </div>
                </div>
              </td>

              {showAlbum && (
                <td
                  className="track-album"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (onSelectAlbum) onSelectAlbum(track.albumId || track.album);
                  }}
                >
                  {track.album}
                </td>
              )}

              <td className="center" onClick={(e) => e.stopPropagation()}>
                {!isLocalTrack && (
                  <button
                    className="action-icon-btn"
                    onClick={() => {
                      if (isDownloaded) deleteOffline(track.id);
                      else downloadTrack(track);
                    }}
                    title={isDownloaded ? "İndirildi" : "Çevrimdışı İndir"}
                  >
                    {isDownloading ? (
                      <Loader2 size={16} className="spin" />
                    ) : isDownloaded ? (
                      <Check size={16} color="#1ed760" />
                    ) : (
                      <Download size={16} />
                    )}
                  </button>
                )}
              </td>

              <td className="right">
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: '12px' }}>
                  <button
                    className={`action-icon-btn ${isFav ? 'active' : ''}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFavorite(track);
                    }}
                    title={isFav ? "Beğenilenlerden Kaldır" : "Beğen"}
                  >
                    <Heart size={16} fill={isFav ? '#1ed760' : 'none'} />
                  </button>
                  <span className="track-duration">{formatDuration(track.duration)}</span>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
