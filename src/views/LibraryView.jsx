import React, { useState, useEffect } from 'react';
import { FolderOpen, RefreshCw, HardDrive } from 'lucide-react';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';

export default function LibraryView({
  libraryData,
  onSelectAlbum,
  onSelectArtist,
  onSelectPlaylist,
  localTracks = [],
  localFolder = '',
  isScanningLocal = false,
  onSelectLocalFolder,
}) {
  const [activeTab, setActiveTab] = useState('albums');
  const { playTrack } = usePlayer();

  const albums = libraryData.albums || [];
  const artists = libraryData.artists || [];
  const playlists = libraryData.playlists || [];
  const tracks = libraryData.tracks || [];

  // If there is no Jellyfin library but local tracks exist, show the local tab automatically
  useEffect(() => {
    if (localTracks.length > 0 && albums.length === 0 && artists.length === 0 && playlists.length === 0) {
      setActiveTab('local');
    }
  }, [localTracks.length, albums.length, artists.length, playlists.length]);

  return (
    <div className="view-content">
      <div>
        <h1 className="hero-greeting" style={{ marginBottom: '20px' }}>Kitaplığın</h1>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            className={`tag-btn ${activeTab === 'albums' ? 'active' : ''}`}
            onClick={() => setActiveTab('albums')}
          >
            Albümler ({albums.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'artists' ? 'active' : ''}`}
            onClick={() => setActiveTab('artists')}
          >
            Sanatçılar ({artists.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'playlists' ? 'active' : ''}`}
            onClick={() => setActiveTab('playlists')}
          >
            Çalma Listeleri ({playlists.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'local' ? 'active' : ''}`}
            onClick={() => setActiveTab('local')}
          >
            Yerel ({localTracks.length})
          </button>
        </div>
      </div>

      {activeTab === 'albums' && (
        albums.length > 0 ? (
          <div className="cards-grid">
            {albums.map(album => (
              <AlbumCard
                key={album.id}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = tracks.filter(t => t.albumId === album.id || t.album === album.name);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                }}
              />
            ))}
          </div>
        ) : (
          <div style={{ color: '#888', fontSize: '13px', padding: '20px 0' }}>
            Albüm bulunamadı. Jellyfin sunucunuza bağlanın veya Yerel sekmesinden klasör ekleyin.
          </div>
        )
      )}

      {activeTab === 'artists' && (
        artists.length > 0 ? (
          <div className="cards-grid">
            {artists.map(artist => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                onClick={() => onSelectArtist(artist)}
                onPlay={() => {
                  const aTracks = tracks.filter(t => t.artistId === artist.id || t.artist === artist.name);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                }}
              />
            ))}
          </div>
        ) : (
          <div style={{ color: '#888', fontSize: '13px', padding: '20px 0' }}>
            Sanatçı bulunamadı.
          </div>
        )
      )}

      {activeTab === 'playlists' && (
        playlists.length > 0 ? (
          <div className="cards-grid">
            {playlists.map(pl => (
              <div
                key={pl.id}
                className="media-card"
                onClick={() => onSelectPlaylist(pl)}
              >
                <div className="card-img-wrapper">
                  <img
                    src={pl.imageUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400'}
                    alt={pl.name}
                    className="card-img"
                  />
                </div>
                <div className="card-title">{pl.name}</div>
                <div className="card-subtitle">{pl.description || `${pl.trackCount || 0} şarkı`}</div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ color: '#888', fontSize: '13px', padding: '20px 0' }}>
            Çalma listesi bulunamadı.
          </div>
        )
      )}

      {activeTab === 'local' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{
            background: localTracks.length > 0 ? 'rgba(30,215,96,0.08)' : 'rgba(255,255,255,0.04)',
            border: `1px solid ${localTracks.length > 0 ? 'rgba(30,215,96,0.2)' : 'rgba(255,255,255,0.08)'}`,
            borderRadius: '12px',
            padding: '14px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
              {isScanningLocal ? <RefreshCw size={20} color="#1ed760" className="spin" /> : <HardDrive size={20} color={localTracks.length > 0 ? '#1ed760' : '#a7a7a7'} />}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '13px' }}>Yerel Klasör</div>
                <div style={{ fontSize: '11px', color: '#a7a7a7', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {localFolder || 'Henüz klasör seçilmedi'}
                  {localFolder ? ` • ${isScanningLocal ? 'Taranıyor...' : `${localTracks.length} parça`}` : ''}
                </div>
              </div>
            </div>
            {window.electronAPI?.selectLocalFolder && (
              <button
                className="tag-btn active"
                onClick={onSelectLocalFolder}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}
              >
                <FolderOpen size={14} /> {localFolder ? 'Klasör Değiştir' : 'Klasör Seç'}
              </button>
            )}
          </div>

          {isScanningLocal ? (
            <div style={{ color: '#a7a7a7', display: 'flex', alignItems: 'center', gap: '8px', padding: '20px 0', fontSize: '13px' }}>
              <RefreshCw size={16} className="spin" /> Klasör taranıyor...
            </div>
          ) : localTracks.length > 0 ? (
            <>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <button
                  className="btn-primary"
                  style={{ width: 'auto', padding: '10px 20px', marginTop: 0, display: 'flex', alignItems: 'center', gap: '6px' }}
                  onClick={() => playTrack(localTracks[0], localTracks, 0)}
                >
                  Tümünü Çal
                </button>
                <span style={{ fontSize: '12px', color: '#888' }}>{localTracks.length} parça</span>
              </div>
              <TrackTable
                tracks={localTracks}
                showCover={false}
                onSelectArtist={onSelectArtist}
                onSelectAlbum={onSelectAlbum}
              />
            </>
          ) : (
            <div style={{ color: '#888', fontSize: '13px', padding: '20px 0' }}>
              Henüz yerel klasör seçilmedi. {window.electronAPI?.selectLocalFolder ? '“Klasör Seç” ile bilgisayarındaki müzik klasörünü ekleyebilirsin.' : ''}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
