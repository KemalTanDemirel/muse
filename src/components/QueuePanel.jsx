import React from 'react';
import { X, Play, Music } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

export default function QueuePanel() {
  const { currentTrack, queue, queueIndex, showQueue, setShowQueue, playTrack } = usePlayer();

  if (!showQueue) return null;

  const nextTracks = queue.slice(queueIndex + 1);

  return (
    <div className="queue-panel">
      <div className="queue-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Music size={20} color="#1ed760" />
          <h3 className="queue-title">Çalma Sırası</h3>
        </div>
        <button
          className="nav-history-btn"
          onClick={() => setShowQueue(false)}
          title="Kapat"
        >
          <X size={18} />
        </button>
      </div>

      <div className="queue-list">
        <div style={{ fontSize: '12px', fontWeight: 700, color: '#a7a7a7', textTransform: 'uppercase', marginBottom: '4px' }}>
          Şu Anda Çalıyor
        </div>
        {currentTrack && (
          <div
            className="library-item active"
            style={{ marginBottom: '16px' }}
          >
            <img
              src={currentTrack.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'}
              alt={currentTrack.title}
              className="library-item-img"
            />
            <div className="library-item-info">
              <div className="library-item-title" style={{ color: '#1ed760' }}>
                {currentTrack.title}
              </div>
              <div className="library-item-subtitle">{currentTrack.artist}</div>
            </div>
          </div>
        )}

        <div style={{ fontSize: '12px', fontWeight: 700, color: '#a7a7a7', textTransform: 'uppercase', marginBottom: '8px' }}>
          Sıradaki Parçalar ({nextTracks.length})
        </div>
        {nextTracks.length > 0 ? (
          nextTracks.map((track, i) => {
            const actualIndex = queueIndex + 1 + i;
            return (
              <div
                key={`${track.id}-${i}`}
                className="library-item"
                onClick={() => playTrack(track, queue, actualIndex)}
              >
                <img
                  src={track.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'}
                  alt={track.title}
                  className="library-item-img"
                />
                <div className="library-item-info">
                  <div className="library-item-title">{track.title}</div>
                  <div className="library-item-subtitle">{track.artist}</div>
                </div>
              </div>
            );
          })
        ) : (
          <div style={{ color: '#666', fontSize: '13px', padding: '12px 0' }}>
            Sırada başka şarkı yok.
          </div>
        )}
      </div>
    </div>
  );
}
