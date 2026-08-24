import React from 'react';
import { Play, Pause } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';

export default function AlbumView({ album, libraryData, onSelectArtist }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();

  if (!album) return null;

  const albumTracks = (libraryData.tracks || []).filter(
    t => t.albumId === album.id || t.album?.toLocaleLowerCase('tr-TR') === album.name?.toLocaleLowerCase('tr-TR')
  );

  const totalDurationSec = albumTracks.reduce((acc, t) => acc + (t.duration || 0), 0);
  const totalMins = Math.floor(totalDurationSec / 60);

  const isAlbumPlaying = isPlaying && albumTracks.some(t => t.id === currentTrack?.id);

  const handlePlayAlbum = () => {
    if (albumTracks.length === 0) return;
    if (isAlbumPlaying) {
      togglePlay();
    } else {
      playTrack(albumTracks[0], albumTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <img
          src={album.imageUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500'}
          alt={album.name}
          className="detail-cover"
        />
        <div className="detail-info">
          <span className="detail-type">Albüm</span>
          <h1 className="detail-title">{album.name}</h1>
          <div className="detail-meta">
            <span
              style={{ fontWeight: 700, cursor: 'pointer' }}
              onClick={() => onSelectArtist(album.artistId || album.artist)}
            >
              {album.artist}
            </span>
            {album.year && (
              <>
                <span className="dot">•</span>
                <span>{album.year}</span>
              </>
            )}
            <span className="dot">•</span>
            <span>{albumTracks.length} şarkı, yaklaşık {totalMins} dk</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayAlbum}
          title={isAlbumPlaying ? "Duraklat" : "Albümü Çal"}
        >
          {isAlbumPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      <TrackTable
        tracks={albumTracks}
        showCover={false}
        showAlbum={false}
        onSelectArtist={onSelectArtist}
      />
    </div>
  );
}
