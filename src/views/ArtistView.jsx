import React from 'react';
import { Play, Pause, CheckCircle2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import { usePlayer } from '../context/PlayerContext';

export default function ArtistView({ artist, libraryData, onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();

  if (!artist) return null;

  const artistTracks = (libraryData.tracks || []).filter(
    t => t.artistId === artist.id || t.artist?.toLocaleLowerCase('tr-TR').includes(artist.name?.toLocaleLowerCase('tr-TR'))
  );

  const artistAlbums = (libraryData.albums || []).filter(
    a => a.artistId === artist.id || a.artist?.toLocaleLowerCase('tr-TR').includes(artist.name?.toLocaleLowerCase('tr-TR'))
  );

  const isArtistPlaying = isPlaying && artistTracks.some(t => t.id === currentTrack?.id);

  const handlePlayArtist = () => {
    if (artistTracks.length === 0) return;
    if (isArtistPlaying) {
      togglePlay();
    } else {
      playTrack(artistTracks[0], artistTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <img
          src={artist.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500'}
          alt={artist.name}
          className="detail-cover artist"
        />
        <div className="detail-info">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#1ed760', fontSize: '13px', fontWeight: 600 }}>
            <CheckCircle2 size={16} fill="#1ed760" color="#000" />
            <span>Sanatçı</span>
          </div>
          <h1 className="detail-title">{artist.name}</h1>
          <div className="detail-meta">
            <span>{artistTracks.length} şarkı</span>
            <span className="dot">•</span>
            <span>{artistAlbums.length} albüm</span>
          </div>
          {artist.overview && (
            <p style={{ fontSize: '13px', color: '#a7a7a7', maxWidth: '600px', marginTop: '4px', lineHeight: '1.4' }}>
              {artist.overview}
            </p>
          )}
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayArtist}
          title={isArtistPlaying ? "Duraklat" : "Sanatçıyı Çal"}
        >
          {isArtistPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      <div>
        <h2 className="section-title" style={{ marginBottom: '16px' }}>Şarkılar</h2>
        <TrackTable
          tracks={artistTracks.slice(0, 10)}
          showCover={true}
          showAlbum={true}
          onSelectAlbum={onSelectAlbum}
        />
      </div>

      {artistAlbums.length > 0 && (
        <div style={{ marginTop: '24px' }}>
          <h2 className="section-title" style={{ marginBottom: '16px' }}>Diskografi</h2>
          <div className="cards-grid">
            {artistAlbums.map(album => (
              <AlbumCard
                key={album.id}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = artistTracks.filter(t => t.albumId === album.id || t.album === album.name);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
