import React from 'react';
import { ChevronLeft, ChevronRight, Search, Settings, Server, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function TopBar({
  currentView,
  setCurrentView,
  searchQuery,
  setSearchQuery,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward
}) {
  const { isConnected, username, serverUrl, setIsLoginModalOpen } = useAuth();

  return (
    <header className="top-nav">
      <div className="top-nav-left">
        <button
          className="nav-history-btn"
          onClick={onGoBack}
          disabled={!canGoBack}
          title="Geri"
        >
          <ChevronLeft size={20} />
        </button>

        <button
          className="nav-history-btn"
          onClick={onGoForward}
          disabled={!canGoForward}
          title="İleri"
        >
          <ChevronRight size={20} />
        </button>

        <div className="search-input-wrapper">
          <Search />
          <input
            type="text"
            className="search-input"
            placeholder="Ne dinlemek istiyorsun? (Şarkı, Sanatçı, Albüm)"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (currentView !== 'search') setCurrentView('search');
            }}
            onFocus={() => {
              if (currentView !== 'search') setCurrentView('search');
            }}
          />
        </div>
      </div>

      <div className="top-nav-right">
        <div
          className="server-status-pill"
          onClick={() => setIsLoginModalOpen(true)}
          title="Jellyfin Sunucu Ayarları"
        >
          <div className={`status-dot ${isConnected ? '' : 'disconnected'}`} />
          <Server size={14} />
          <span>
            {isConnected
              ? `${username} @ ${serverUrl.replace(/https?:\/\//, '')}`
              : 'Sunucuya Bağlan'}
          </span>
        </div>

        <button
          className="nav-history-btn"
          onClick={() => setIsLoginModalOpen(true)}
          title="Ayarlar & Jellyfin Girişi"
        >
          <Settings size={18} />
        </button>

        <div
          className="profile-btn"
          onClick={() => setIsLoginModalOpen(true)}
          title={username || 'Giriş Yap'}
        >
          {username ? username.charAt(0).toUpperCase() : <User size={16} />}
        </div>
      </div>
    </header>
  );
}
