import React, { useState, useEffect, useMemo } from 'react';
import { Play, Server, Music, RefreshCw, FolderOpen, HardDrive } from 'lucide-react';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { getRecommendations } from '../services/recommendation';
import { Storage } from '../services/storage';

function getGreeting() {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return 'Günaydın';
  if (hour >= 12 && hour < 18) return 'İyi günler';
  if (hour >= 18 && hour < 22) return 'İyi akşamlar';
  return 'İyi geceler';
}

export default function HomeView({ libraryData, onSelectAlbum, onSelectArtist, onSelectPlaylist, isLoading }) {
  const { playTrack, currentTrack, favorites } = usePlayer();
  const { isConnected, setIsLoginModalOpen } = useAuth();
  const greeting = getGreeting();

  const albums = libraryData.albums || [];
  const artists = libraryData.artists || [];
  const tracks = libraryData.tracks || [];
  const playlists = libraryData.playlists || [];

  // Local folder - always available, Jellyfin ile birlikte de kullanılabilir
  const [localTracks, setLocalTracks] = useState([]);
  const [localFolder, setLocalFolder] = useState('');
  const [isScanningLocal, setIsScanningLocal] = useState(false);
  useEffect(() => {
    if (window.electronAPI?.getLocalFolder) {
      window.electronAPI.getLocalFolder().then(f => { if (f) setLocalFolder(f); });
    }
  }, []);
  useEffect(() => {
    if (localFolder && window.electronAPI?.scanLocalFolder) {
      setIsScanningLocal(true);
      window.electronAPI.scanLocalFolder(localFolder).then(res => {
        if (Array.isArray(res)) setLocalTracks(res);
      }).finally(() => setIsScanningLocal(false));
    }
  }, [localFolder]);

  const handleSelectLocalFolder = async () => {
    if (!window.electronAPI?.selectLocalFolder) return;
    const folder = await window.electronAPI.selectLocalFolder();
    if (folder) {
      setLocalFolder(folder);
      setIsScanningLocal(true);
      const res = await window.electronAPI.scanLocalFolder(folder);
      setLocalTracks(Array.isArray(res) ? res : []);
      setIsScanningLocal(false);
    }
  };

  const displayTracks = isConnected ? tracks : localTracks;
  const displayAlbums = isConnected ? albums : [];
  const displayArtists = isConnected ? artists : [];

  const recommendations = useMemo(() => {
    const srcTracks = isConnected ? tracks : localTracks;
    const srcData = isConnected ? libraryData : { tracks: localTracks, albums: [], artists: [], playlists: [] };
    if (srcTracks.length <= 5) return [];
    return getRecommendations(srcData, favorites, Storage.getPlayHistory(), currentTrack, 6);
  }, [isConnected, tracks, localTracks, libraryData, favorites, currentTrack?.id]);

  const quickPicks = [
    ...(playlists.slice(0, 3).map(p => ({ ...p, type: 'playlist' }))),
    ...(albums.slice(0, 3).map(a => ({ ...a, type: 'album' }))),
  ].slice(0, 6);

  const handleQuickPickPlay = (e, item) => {
    e.stopPropagation();
    if (item.type === 'playlist') {
      const pTracks = tracks.filter(t => t.playlistId === item.id);
      if (pTracks.length > 0) playTrack(pTracks[0], pTracks, 0);
      else if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
    } else {
      const aTracks = tracks.filter(t => t.albumId === item.id || t.album === item.name);
      if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
      else if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
    }
  };

  const handleQuickPickClick = (item) => {
    if (item.type === 'playlist') onSelectPlaylist(item);
    else onSelectAlbum(item);
  };

  if (!isConnected) {
    // If local tracks available, show local library instead of only connect prompt
    if (localTracks.length > 0 || localFolder) {
      return (
        <div className="view-content">
          <div style={{ background:'rgba(30,215,96,0.08)', border:'1px solid rgba(30,215,96,0.2)', borderRadius:'12px', padding:'16px', display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:'16px' }}>
            <div style={{ display:'flex', alignItems:'center', gap:'12px' }}>
              <HardDrive size={20} color="#1ed760" />
              <div>
                <div style={{ fontWeight:700, fontSize:'13px' }}>Yerel Klasör: {localFolder || 'Seçilmedi'}</div>
                <div style={{ fontSize:'11px', color:'#a7a7a7' }}>{localTracks.length} parça bulundu • Jellyfin olmadan çalınabilir</div>
              </div>
            </div>
            <button className="tag-btn active" onClick={handleSelectLocalFolder} style={{ display:'flex', alignItems:'center', gap:'6px' }}><FolderOpen size={14} /> Klasör Değiştir</button>
          </div>
          <h1 className="hero-greeting">Yerel Kütüphane</h1>
          {isScanningLocal ? (
            <div style={{ color:'#888', padding:'20px', display:'flex', alignItems:'center', gap:'8px' }}><RefreshCw size={16} className="spin" /> Klasör taranıyor...</div>
          ) : localTracks.length > 0 ? (
            <>
              <div style={{ display:'flex', gap:'8px', marginBottom:'12px' }}>
                <button className="btn-primary" style={{ width:'auto', padding:'10px 20px' }} onClick={() => playTrack(localTracks[0], localTracks, 0)}><Play size={16} fill="#000" style={{ marginRight:'6px' }} /> Tümünü Çal</button>
              </div>
              <TrackTable tracks={localTracks.slice(0, 50)} showCover={false} onSelectArtist={() => {}} onSelectAlbum={() => {}} />
              {recommendations.length > 0 && (
                <div style={{ marginTop:'24px' }}>
                  <h2 className="section-title">✨ Önerilenler</h2>
                  <div className="cards-grid">
                    {recommendations.map(t => (
                      <div key={`rec-${t.id}`} className="media-card" onClick={() => playTrack(t, recommendations, recommendations.indexOf(t))}>
                        <div className="card-title">{t.title}</div>
                        <div className="card-subtitle">{t.artist} • {t.reason}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div style={{ color:'#888', padding:'20px' }}>Bu klasörde müzik bulunamadı (.mp3, .flac, .wav, .ogg, .m4a)</div>
          )}
          <div style={{ marginTop:'24px', textAlign:'center' }}>
            <button className="btn-secondary" style={{ width:'auto', padding:'10px 20px' }} onClick={() => setIsLoginModalOpen(true)}>Jellyfin’e Bağlan</button>
          </div>
        </div>
      );
    }
    return (
      <div className="view-content" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '60vh', textAlign: 'center' }}>
        <div style={{ width: '80px', height: '80px', borderRadius: '50%', background: 'rgba(30, 215, 96, 0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1ed760', marginBottom: '20px' }}>
          <Server size={40} />
        </div>
        <h1 style={{ fontSize: '32px', fontWeight: 800, marginBottom: '12px' }}>Jellyfin Sunucunuza Bağlanın</h1>
        <p style={{ color: '#a7a7a7', fontSize: '15px', maxWidth: '480px', lineHeight: '1.5', marginBottom: '12px' }}>
          Evinizdeki Jellyfin sunucusunda bulunan müzik kütüphanenizi Spotify arayüzüyle dinlemek için sunucu bilgilerinizi girin.
        </p>
        <p style={{ color: '#666', fontSize: '12px', marginBottom: '20px' }}>veya Jellyfin olmadan yerel klasörünüzden müzik dinleyin</p>
        <div style={{ display:'flex', gap:'12px', justifyContent:'center' }}>
          <button className="btn-primary" style={{ width: 'auto', padding: '14px 32px', fontSize: '15px' }} onClick={() => setIsLoginModalOpen(true)}>Sunucuya Bağlan</button>
          <button className="btn-secondary" style={{ width:'auto', padding:'14px 24px', fontSize:'14px', display:'flex', alignItems:'center', gap:'8px' }} onClick={handleSelectLocalFolder}><FolderOpen size={18} /> Yerel Klasör Seç</button>
        </div>
        {isScanningLocal && <div style={{ marginTop:'12px', color:'#1ed760', fontSize:'12px', display:'flex', alignItems:'center', justifyContent:'center', gap:'6px' }}><RefreshCw size={14} className="spin" /> Taranıyor...</div>}
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="view-content" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '50vh', color: '#888' }}>
        <RefreshCw size={32} className="spin" style={{ marginBottom: '16px', color: '#1ed760' }} />
        <div>Jellyfin müzik kütüphaneniz yükleniyor...</div>
      </div>
    );
  }

  return (
    <div className="view-content">
      <div>
        <h1 className="hero-greeting">{greeting}</h1>
        {quickPicks.length > 0 ? (
          <div className="quick-picks-grid">
            {quickPicks.map((item) => (
              <div
                key={`${item.type}-${item.id}`}
                className="quick-pick-card"
                onClick={() => handleQuickPickClick(item)}
              >
                <img
                  src={item.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=150'}
                  alt={item.name}
                  className="quick-pick-img"
                />
                <span className="quick-pick-title">{item.name}</span>
                <button
                  className="quick-pick-play"
                  onClick={(e) => handleQuickPickPlay(e, item)}
                  title={`Çal: ${item.name}`}
                >
                  <Play size={20} fill="#000" style={{ marginLeft: '2px' }} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ color: '#888', fontSize: '14px', padding: '12px 0' }}>
            Jellyfin müzik kütüphanenizde parça bulunamadı.
          </div>
        )}
      </div>

      {window.electronAPI?.selectLocalFolder && (
        <div style={{ background: localTracks.length > 0 ? 'rgba(30,215,96,0.08)' : 'rgba(255,255,255,0.04)', border: `1px solid ${localTracks.length > 0 ? 'rgba(30,215,96,0.2)' : 'rgba(255,255,255,0.08)'}`, borderRadius: '12px', padding: '14px 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display:'flex', alignItems:'center', gap:'10px' }}>
            <HardDrive size={18} color={localTracks.length > 0 ? '#1ed760' : '#a7a7a7'} />
            <div>
              <div style={{ fontWeight:700, fontSize:'13px' }}>{localFolder ? `Yerel: ${localFolder.split(/[/\\]/).pop()}` : 'Yerel Müzik Klasörü'}</div>
              <div style={{ fontSize:'11px', color:'#a7a7a7' }}>{localFolder ? `${localTracks.length} parça • Jellyfin ile birlikte çalınabilir` : 'Jellyfin yanında yerel klasör de ekleyebilirsin'}</div>
            </div>
          </div>
          <button className={`tag-btn ${localFolder ? '' : 'active'}`} onClick={handleSelectLocalFolder} style={{ display:'flex', alignItems:'center', gap:'6px' }}><FolderOpen size={14} /> {localFolder ? 'Değiştir' : 'Klasör Ekle'}</button>
        </div>
      )}
      {localTracks.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">📁 Yerel Klasör</h2>
            <span style={{ fontSize:'11px', color:'#a7a7a7' }}>{localFolder}</span>
          </div>
          <TrackTable tracks={localTracks.slice(0, 8)} showCover={false} onSelectArtist={() => {}} onSelectAlbum={() => {}} />
          {localTracks.length > 8 && <div style={{ fontSize:'11px', color:'#888', marginTop:'8px' }}>+ {localTracks.length - 8} parça daha - tümü için “Kütüphane” → yerel filtre</div>}
        </div>
      )}

      {albums.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">Öne Çıkan Albümler</h2>
          </div>
          <div className="cards-grid">
            {albums.slice(0, 6).map((album) => (
              <AlbumCard
                key={album.id}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = tracks.filter(t => t.albumId === album.id || t.album === album.name);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                  else if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {artists.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">Popüler Sanatçılar</h2>
          </div>
          <div className="cards-grid">
            {artists.slice(0, 6).map((artist) => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                onClick={() => onSelectArtist(artist)}
                onPlay={() => {
                  const aTracks = tracks.filter(t => t.artistId === artist.id || t.artist === artist.name);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                  else if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {recommendations.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">✨ Sizin İçin Önerilenler</h2>
            <button className="tag-btn" onClick={() => {
              if (recommendations.length > 0) playTrack(recommendations[0], recommendations, 0);
            }}>Tümünü Çal</button>
          </div>
          <div className="cards-grid">
            {recommendations.map(t => (
              <div key={`rec-${t.id}`} className="media-card" onClick={() => playTrack(t, recommendations, recommendations.indexOf(t))}>
                <div className="card-img-wrapper">
                  <img src={t.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400'} alt={t.title} className="card-img" />
                  <button className="card-play-btn" onClick={(e) => { e.stopPropagation(); playTrack(t, recommendations, recommendations.indexOf(t)); }}><Play size={18} fill="#000" /></button>
                </div>
                <div className="card-title">{t.title}</div>
                <div className="card-subtitle">{t.artist} • <span style={{ color:'#1ed760' }}>{t.reason}</span></div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tracks.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">Son Eklenen Parçalar</h2>
          </div>
          <TrackTable
            tracks={tracks.slice(0, 10)}
            showCover={true}
            onSelectArtist={(artistNameOrId) => {
              const art = artists.find(a => a.id === artistNameOrId || a.name === artistNameOrId);
              if (art) onSelectArtist(art);
            }}
            onSelectAlbum={(albumNameOrId) => {
              const alb = albums.find(a => a.id === albumNameOrId || a.name === albumNameOrId);
              if (alb) onSelectAlbum(alb);
            }}
          />
        </div>
      )}
    </div>
  );
}
