import React, { useState } from 'react';
import {
  Home, Search, Library, Heart, Download, ListMusic, BarChart3, Settings,
  Clock, Sparkles, Disc3, Calendar, History, Radio, Compass
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { usePlaylists } from '../context/PlaylistContext';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100';
const SMART_ICONS = {
  liked: Heart,
  recent: History,
  mostPlayed: BarChart3,
  recentlyAdded: Sparkles,
  byGenre: Disc3,
  byYear: Calendar,
};

export default function Sidebar({
  currentView,
  onNavigate,
  onSelectAlbum,
  onSelectArtist,
  onSelectPlaylist,
  onSelectLocalPlaylist,
  onSelectSmart,
  selectedItem,
  libraryData,
}) {
  const [filterTag, setFilterTag] = useState('all');
  const { offlineTracks } = usePlayer();
  const { t } = useSettings();
  const { playlists: localPlaylists } = usePlaylists();

  const handleNav = (view) => onNavigate(view);

  const handleItemClick = (type, item) => {
    if (type === 'album') onSelectAlbum(item);
    else if (type === 'artist') onSelectArtist(item);
    else if (type === 'playlist') onSelectPlaylist(item);
    else if (type === 'localPlaylist') onSelectLocalPlaylist?.(item);
  };

  const serverPlaylists = libraryData?.playlists || [];

  const filteredItems = () => {
    const items = [];
    if (filterTag === 'all' || filterTag === 'localPlaylists') {
      localPlaylists.forEach(p => items.push({ ...p, itemType: 'localPlaylist' }));
    }
    if (filterTag === 'all' || filterTag === 'playlists') {
      serverPlaylists.forEach(p => items.push({ ...p, itemType: 'playlist' }));
    }
    if (filterTag === 'all' || filterTag === 'artists') {
      (libraryData?.artists || []).forEach(a => items.push({ ...a, itemType: 'artist' }));
    }
    if (filterTag === 'all' || filterTag === 'albums') {
      (libraryData?.albums || []).forEach(a => items.push({ ...a, itemType: 'album' }));
    }
    return items;
  };

  const isSmartActive = (type) => currentView === 'smart' && selectedItem?.data?.type === type;

  const smartTypes = ['liked', 'recent', 'mostPlayed', 'recentlyAdded', 'byGenre', 'byYear'];

  return (
    <aside className="sidebar">
      <div className="sidebar-panel sidebar-nav">
        <button
          className={`nav-item ${currentView === 'home' ? 'active' : ''}`}
          onClick={() => handleNav('home')}
        >
          <Home size={20} />
          <span>{t('nav.home')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'search' ? 'active' : ''}`}
          onClick={() => handleNav('search')}
        >
          <Search size={20} />
          <span>{t('nav.search')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'radio' ? 'active' : ''}`}
          onClick={() => handleNav('radio')}
        >
          <Radio size={20} />
          <span>{t('nav.radio')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'discover' ? 'active' : ''}`}
          onClick={() => handleNav('discover')}
        >
          <Compass size={20} />
          <span>{t('nav.discover')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'library' ? 'active' : ''}`}
          onClick={() => handleNav('library')}
        >
          <Library size={20} />
          <span>{t('nav.library')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'favorites' ? 'active' : ''}`}
          onClick={() => handleNav('favorites')}
        >
          <Heart size={20} />
          <span>{t('nav.favorites')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'playlists' || currentView === 'localPlaylist' ? 'active' : ''}`}
          onClick={() => handleNav('playlists')}
        >
          <ListMusic size={20} />
          <span>{t('nav.playlists')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'stats' ? 'active' : ''}`}
          onClick={() => handleNav('stats')}
        >
          <BarChart3 size={20} />
          <span>{t('nav.stats')}</span>
        </button>

        <button
          className={`nav-item ${currentView === 'offline' ? 'active' : ''}`}
          onClick={() => handleNav('offline')}
        >
          <Download size={20} />
          <span>{t('nav.offline')} ({offlineTracks.length})</span>
        </button>

        <button
          className={`nav-item ${currentView === 'settings' ? 'active' : ''}`}
          onClick={() => handleNav('settings')}
        >
          <Settings size={20} />
          <span>{t('nav.settings')}</span>
        </button>
      </div>

      <div className="sidebar-panel sidebar-library">
        <div className="library-header">
          <button className="library-header-btn" onClick={() => handleNav('library')}>
            <Library size={22} />
            <span>{t('nav.library')}</span>
          </button>
        </div>

        <div className="sidebar-smart-row">
          {smartTypes.map(type => {
            const Icon = SMART_ICONS[type];
            return (
              <button
                key={type}
                className={`sidebar-smart-btn ${isSmartActive(type) ? 'active' : ''}`}
                title={t(`smart.${type}`)}
                onClick={() => onSelectSmart?.(type)}
              >
                <Icon size={15} />
              </button>
            );
          })}
        </div>

        <div className="library-tags">
          <button
            className={`tag-btn ${filterTag === 'all' ? 'active' : ''}`}
            onClick={() => setFilterTag('all')}
          >
            {t('library.all')}
          </button>
          <button
            className={`tag-btn ${filterTag === 'localPlaylists' ? 'active' : ''}`}
            onClick={() => setFilterTag('localPlaylists')}
          >
            {t('nav.localPlaylists')}
          </button>
          {serverPlaylists.length > 0 && (
            <button
              className={`tag-btn ${filterTag === 'playlists' ? 'active' : ''}`}
              onClick={() => setFilterTag('playlists')}
            >
              {t('nav.playlists')}
            </button>
          )}
          <button
            className={`tag-btn ${filterTag === 'artists' ? 'active' : ''}`}
            onClick={() => setFilterTag('artists')}
          >
            {t('local.artists')}
          </button>
          <button
            className={`tag-btn ${filterTag === 'albums' ? 'active' : ''}`}
            onClick={() => setFilterTag('albums')}
          >
            {t('local.albums')}
          </button>
        </div>

        <div className="library-list">
          <div
            className={`library-item ${currentView === 'favorites' ? 'active' : ''}`}
            onClick={() => handleNav('favorites')}
          >
            <div className="library-item-fav-cover">
              <Heart size={20} fill="#fff" color="#fff" />
            </div>
            <div className="library-item-info">
              <div className="library-item-title">{t('smart.liked')}</div>
              <div className="library-item-subtitle">{t('smart.subtitle')}</div>
            </div>
          </div>

          {filteredItems().map(item => {
            const isActive = (item.itemType === 'localPlaylist' || item.itemType === 'playlist')
              ? selectedItem?.data?.id === item.id
              : selectedItem?.data?.id === item.id && selectedItem?.data?.name === item.name;
            const subtitle = item.itemType === 'artist'
              ? t('stats.artist')
              : item.itemType === 'album'
                ? `${t('stats.album')} • ${item.artist || ''}`
                : item.itemType === 'localPlaylist'
                  ? `${t('playlists.local')} • ${item.items?.length || 0}`
                  : t('playlists.title');
            const cover = item.imageUrl || (item.itemType === 'localPlaylist' ? null : DEFAULT_COVER);
            return (
              <div
                key={`${item.itemType}-${item.id}`}
                className={`library-item ${isActive ? 'active' : ''}`}
                onClick={() => handleItemClick(item.itemType, item)}
              >
                {item.itemType === 'localPlaylist' ? (
                  <div className="library-item-playlist-cover"><ListMusic size={18} /></div>
                ) : (
                  <img
                    src={cover}
                    alt={item.name}
                    className={`library-item-img ${item.itemType === 'artist' ? 'artist' : ''}`}
                  />
                )}
                <div className="library-item-info">
                  <div className="library-item-title">{item.name || item.title}</div>
                  <div className="library-item-subtitle">{subtitle}</div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
