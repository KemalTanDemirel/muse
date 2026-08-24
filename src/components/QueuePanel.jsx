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
          <>
            <div style={{ fontSize:'11px', color:'#1ed760', marginBottom:'6px' }}>Sıradaki 3 parça önizleme - toplam {nextTracks.length}</div>
            {nextTracks.slice(0, 3).map((track, i) => {
              const actualIndex = queueIndex + 1 + i;
              return (
                <div key={`${track.id}-${i}`} className="library-item" onClick={() => playTrack(track, queue, actualIndex)} style={{ opacity: i===0 ? 1 : 0.85 - i*0.15 }}>
                  <img src={track.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'} alt={track.title} className="library-item-img" />
                  <div className="library-item-info">
                    <div className="library-item-title">{i===0 ? '▶ ' : ''}{track.title}</div>
                    <div className="library-item-subtitle">{track.artist} • {Math.floor((track.duration||0)/60)}:{String((track.duration||0)%60).padStart(2,'0')}</div>
                  </div>
                </div>
              );
            })}
            {nextTracks.length > 3 && (
              <div style={{ fontSize:'11px', color:'#888', marginTop:'8px', textAlign:'center' }}>+ {nextTracks.length - 3} parça daha - listeyi kaydırmak için aşağı kaydır</div>
            )}
            {nextTracks.slice(3).map((track, i) => {
              const actualIndex = queueIndex + 4 + i;
              return (
                <div key={`${track.id}-more-${i}`} className="library-item" onClick={() => playTrack(track, queue, actualIndex)}>
                  <img src={track.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'} alt={track.title} className="library-item-img" />
                  <div className="library-item-info">
                    <div className="library-item-title">{track.title}</div>
                    <div className="library-item-subtitle">{track.artist}</div>
                  </div>
                </div>
              );
            })}
          </>
        ) : (
          <div style={{ color: '#666', fontSize: '13px', padding: '12px 0', textAlign:'center' }}>
            <div style={{ fontSize:'32px', marginBottom:'8px' }}>🎵</div>
            Sırada başka şarkı yok.
            <div style={{ fontSize:'11px', marginTop:'6px', color:'#888' }}>Bir albüm veya sanatçıdan “Çal” ile kuyruk oluştur.</div>
          </div>
        )}
      </div>
    </div>
  );
}
