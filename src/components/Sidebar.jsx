import React, { useState } from 'react';
import { Home, Search, Library, Heart, Download } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';

export default function Sidebar({ currentView, onNavigate, onSelectAlbum, onSelectArtist, onSelectPlaylist, selectedItem, libraryData }) {
  const [filterTag, setFilterTag] = useState('all'); // 'all' | 'playlists' | 'artists' | 'albums'
  const { offlineTracks } = usePlayer();

  const handleNav = (view) => {
    onNavigate(view);
  };

  const handleItemClick = (type, item) => {
    if (type === 'album') onSelectAlbum(item);
    else if (type === 'artist') onSelectArtist(item);
    else if (type === 'playlist') onSelectPlaylist(item);
  };

  const filteredItems = () => {
    const items = [];
    if (filterTag === 'all' || filterTag === 'playlists') {
      (libraryData.playlists || []).forEach(p => items.push({ ...p, itemType: 'playlist' }));
    }
    if (filterTag === 'all' || filterTag === 'artists') {
      (libraryData.artists || []).forEach(a => items.push({ ...a, itemType: 'artist' }));
    }
    if (filterTag === 'all' || filterTag === 'albums') {
      (libraryData.albums || []).forEach(a => items.push({ ...a, itemType: 'album' }));
    }
    return items;
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-panel sidebar-nav">
        <button
          className={`nav-item ${currentView === 'home' ? 'active' : ''}`}
          onClick={() => handleNav('home')}
        >
          <Home />
          <span>Ana sayfa</span>
        </button>

        <button
          className={`nav-item ${currentView === 'search' ? 'active' : ''}`}
          onClick={() => handleNav('search')}
        >
          <Search />
          <span>Ara</span>
        </button>

        <button
          className={`nav-item ${currentView === 'offline' ? 'active' : ''}`}
          onClick={() => handleNav('offline')}
        >
          <Download />
          <span>İndirilenler ({offlineTracks.length})</span>
        </button>
      </div>

      <div className="sidebar-panel sidebar-library">
        <div className="library-header">
          <button className="library-header-btn" onClick={() => handleNav('library')}>
            <Library size={22} />
            <span>Kitaplığın</span>
          </button>
        </div>

        <div className="library-tags">
          <button
            className={`tag-btn ${filterTag === 'all' ? 'active' : ''}`}
            onClick={() => setFilterTag('all')}
          >
            Tümü
          </button>
          <button
            className={`tag-btn ${filterTag === 'playlists' ? 'active' : ''}`}
            onClick={() => setFilterTag('playlists')}
          >
            Çalma Listeleri
          </button>
          <button
            className={`tag-btn ${filterTag === 'artists' ? 'active' : ''}`}
            onClick={() => setFilterTag('artists')}
          >
            Sanatçılar
          </button>
          <button
            className={`tag-btn ${filterTag === 'albums' ? 'active' : ''}`}
            onClick={() => setFilterTag('albums')}
          >
            Albümler
          </button>
        </div>

        <div className="library-list">
          <div
            className={`library-item ${currentView === 'favorites' ? 'active' : ''}`}
            onClick={() => handleNav('favorites')}
          >
            <div
              style={{
                width: '48px',
                height: '48px',
                borderRadius: '4px',
                background: 'linear-gradient(135deg, #450af5, #c4efd9)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Heart size={20} fill="#fff" color="#fff" />
            </div>
            <div className="library-item-info">
              <div className="library-item-title">Beğenilen Şarkılar</div>
              <div className="library-item-subtitle">Çalma Listesi</div>
            </div>
          </div>

          {filteredItems().map(item => (
            <div
              key={`${item.itemType}-${item.id}`}
              className={`library-item ${selectedItem?.data?.id === item.id ? 'active' : ''}`}
              onClick={() => handleItemClick(item.itemType, item)}
            >
              <img
                src={item.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100'}
                alt={item.name}
                className={`library-item-img ${item.itemType === 'artist' ? 'artist' : ''}`}
              />
              <div className="library-item-info">
                <div className="library-item-title">{item.name}</div>
                <div className="library-item-subtitle">
                  {item.itemType === 'artist' ? 'Sanatçı' : item.itemType === 'album' ? `Albüm • ${item.artist}` : 'Çalma Listesi'}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
