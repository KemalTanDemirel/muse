import React from 'react';
import { Download, Play, Pause, CheckCircle2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';

export default function OfflineView({ onSelectArtist, onSelectAlbum }) {
  const { offlineTracks, currentTrack, isPlaying, playTrack, togglePlay, deleteOffline } = usePlayer();

  const isOfflinePlaying = isPlaying && offlineTracks.some(t => t.id === currentTrack?.id);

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
        <div
          style={{
            width: '220px',
            height: '220px',
            borderRadius: '4px',
            background: 'linear-gradient(135deg, #0575e6 0%, #00f260 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 16px 36px rgba(0, 0, 0, 0.7)',
            flexShrink: 0,
          }}
        >
          <Download size={80} color="#fff" />
        </div>
        <div className="detail-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1ed760', fontSize: '13px', fontWeight: 600 }}>
            <CheckCircle2 size={16} fill="#1ed760" color="#000" />
            <span>Çevrimdışı Kullanılabilir</span>
          </div>
          <h1 className="detail-title">İndirilen Şarkılar</h1>
          <p style={{ color: '#a7a7a7', fontSize: '14px', margin: '4px 0' }}>
            Bilgisayarınızın yerel diskine kaydedilmiş parçalar. İnternet veya Jellyfin sunucunuz olmasa bile dinleyebilirsiniz.
          </p>
          <div className="detail-meta">
            <span>{offlineTracks.length} indirilen şarkı</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayAll}
          title={isOfflinePlaying ? "Duraklat" : "İndirilenleri Çal"}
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
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#888' }}>
          <Download size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <h3>Henüz indirilmiş bir şarkı yok.</h3>
          <p style={{ fontSize: '13px', marginTop: '8px' }}>
            Herhangi bir şarkının yanındaki indirme ikonuna tıklayarak çevrimdışı dinlemek üzere diskinize kaydedebilirsiniz.
          </p>
        </div>
      )}
    </div>
  );
}
