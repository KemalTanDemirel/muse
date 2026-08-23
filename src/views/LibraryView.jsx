import React, { useState } from 'react';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import { usePlayer } from '../context/PlayerContext';

export default function LibraryView({ libraryData, onSelectAlbum, onSelectArtist, onSelectPlaylist }) {
  const [activeTab, setActiveTab] = useState('albums');
  const { playTrack } = usePlayer();

  const albums = libraryData.albums || [];
  const artists = libraryData.artists || [];
  const playlists = libraryData.playlists || [];
  const tracks = libraryData.tracks || [];

  return (
    <div className="view-content">
      <div>
        <h1 className="hero-greeting" style={{ marginBottom: '20px' }}>Kitaplığın</h1>
        <div style={{ display: 'flex', gap: '8px' }}>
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
        </div>
      </div>

      {activeTab === 'albums' && (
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
      )}

      {activeTab === 'artists' && (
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
      )}

      {activeTab === 'playlists' && (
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
      )}
    </div>
  );
}
