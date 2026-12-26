import React from 'react';
import { Play, Pause, CheckCircle2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import { usePlayer } from '../context/PlayerContext';

const norm = (v) => String(v ?? '').trim().toLocaleLowerCase('tr-TR');
const splitNames = (value) => String(value ?? '').split(',').map(norm).filter(Boolean);

export default function ArtistView({ artist, libraryData, localTracks = [], onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();

  if (!artist) return null;

  const artistName = norm(artist.name);

  const matchesArtist = (nameValue) => splitNames(nameValue).includes(artistName);

  const combinedTracks = [...(libraryData.tracks || []), ...localTracks];

  const artistTracks = combinedTracks.filter(
    t => (artist.id && t.artistId === artist.id) || matchesArtist(t.artist)
  );

  const libraryAlbums = (libraryData.albums || []).filter(
    a => (artist.id && a.artistId === artist.id) || matchesArtist(a.artist)
  );

  // Derive pseudo-albums from local tracks when the artist has no Jellyfin albums
  const seenAlbums = new Set(libraryAlbums.map(a => norm(a.name)));
  const localAlbums = [];
  for (const t of localTracks) {
    if (!matchesArtist(t.artist)) continue;
    const albumName = t.album || 'Yerel Albüm';
    const key = norm(albumName);
    if (seenAlbums.has(key)) continue;
    seenAlbums.add(key);
    localAlbums.push({
      id: null,
      name: albumName,
      artist: artist.name,
      year: '',
      imageUrl: t.imageUrl || null,
    });
  }
  const artistAlbums = [...libraryAlbums, ...localAlbums];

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
          tracks={artistTracks}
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
                key={album.id || `local-${album.name}`}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = artistTracks.filter(t => (album.id && t.albumId === album.id) || norm(t.album) === norm(album.name));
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
