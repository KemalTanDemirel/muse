import React from 'react';
import { Play } from 'lucide-react';

export default function ArtistCard({ artist, onClick, onPlay }) {
  const handlePlayClick = (e) => {
    e.stopPropagation();
    if (onPlay) onPlay(artist);
  };

  return (
    <div className="media-card" onClick={onClick}>
      <div className="card-img-wrapper" style={{ borderRadius: '50%' }}>
        <img
          src={artist.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=400'}
          alt={artist.name}
          className="card-img artist"
        />
        <button
          className="card-play-btn"
          onClick={handlePlayClick}
          title={`Sanatçıyı Çal: ${artist.name}`}
        >
          <Play size={22} fill="#000" style={{ marginLeft: '3px' }} />
        </button>
      </div>

      <div className="card-title" style={{ textAlign: 'center' }} title={artist.name}>
        {artist.name}
      </div>
      <div className="card-subtitle" style={{ textAlign: 'center' }}>
        Sanatçı {artist.trackCount ? `• ${artist.trackCount} Parça` : ''}
      </div>
    </div>
  );
}
