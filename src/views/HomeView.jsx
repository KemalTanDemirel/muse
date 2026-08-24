import React from 'react';
import { Play, Server, Music, RefreshCw } from 'lucide-react';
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
  const recommendations = isConnected && tracks.length > 5 ? getRecommendations(libraryData, favorites, Storage.getPlayHistory(), currentTrack, 6) : [];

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
    return (
      <div className="view-content" style={{ alignItems: 'center', justifyContent: 'center', minHeight: '60vh', textAlign: 'center' }}>
        <div
          style={{
            width: '80px',
            height: '80px',
            borderRadius: '50%',
            background: 'rgba(30, 215, 96, 0.12)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#1ed760',
            marginBottom: '20px',
          }}
        >
          <Server size={40} />
        </div>
        <h1 style={{ fontSize: '32px', fontWeight: 800, marginBottom: '12px' }}>Jellyfin Sunucunuza Bağlanın</h1>
        <p style={{ color: '#a7a7a7', fontSize: '15px', maxWidth: '480px', lineHeight: '1.5', marginBottom: '24px' }}>
          Evinizdeki Jellyfin sunucusunda bulunan müzik kütüphanenizi Spotify arayüzüyle dinlemek için sunucu bilgilerinizi girin.
        </p>
        <button
          className="btn-primary"
          style={{ width: 'auto', padding: '14px 32px', fontSize: '15px' }}
          onClick={() => setIsLoginModalOpen(true)}
        >
          Sunucuya Bağlan
        </button>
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
