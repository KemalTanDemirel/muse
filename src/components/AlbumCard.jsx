import React from 'react';
import { Play } from 'lucide-react';

export default function AlbumCard({ album, onClick, onPlay }) {
  const handlePlayClick = (e) => {
    e.stopPropagation();
    if (onPlay) onPlay(album);
  };

  return (
    <div className="media-card" onClick={onClick}>
      <div className="card-img-wrapper">
        <img
          src={album.imageUrl || 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=400'}
          alt={album.name}
          className="card-img"
        />
        <button
          className="card-play-btn"
          onClick={handlePlayClick}
          title={`Çal: ${album.name}`}
        >
          <Play size={22} fill="#000" style={{ marginLeft: '3px' }} />
        </button>
      </div>

      <div className="card-title" title={album.name}>{album.name}</div>
      <div className="card-subtitle">
        {album.artist} {album.year ? `• ${album.year}` : ''}
      </div>
    </div>
  );
}
