import React, { useState, useRef, useEffect, useCallback } from 'react';
import { ChevronLeft, ChevronRight, Search, Settings, Server, User, Clock, X, Languages } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { Storage } from '../services/storage';

export default function TopBar({
  currentView,
  setCurrentView,
  searchQuery,
  setSearchQuery,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onOpenSettings,
}) {
  const { isConnected, username, serverUrl, setIsLoginModalOpen } = useAuth();
  const { t, lang, updateSettings } = useSettings();
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState(() => Storage.getSearchHistory());
  const wrapRef = useRef(null);
  const inputRef = useRef(null);

  const refreshHistory = useCallback(() => {
    setHistory(Storage.getSearchHistory());
  }, []);

  useEffect(() => {
    const onFocusSearch = () => {
      if (currentView !== 'search') setCurrentView('search');
      refreshHistory();
      setHistoryOpen(true);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      });
    };
    window.addEventListener('muse:focus-search', onFocusSearch);
    return () => window.removeEventListener('muse:focus-search', onFocusSearch);
  }, [currentView, setCurrentView, refreshHistory]);

  useEffect(() => {
    if (!historyOpen) return undefined;
    const onDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setHistoryOpen(false);
    };
    const onKey = (e) => { if (e.key === 'Escape') setHistoryOpen(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [historyOpen]);

  const commitSearch = (value) => {
    const q = String(value ?? '').trim();
    if (q.length >= 2) {
      Storage.pushSearchHistory(q);
      refreshHistory();
    }
  };

  const handlePickHistory = (item) => {
    setSearchQuery(item);
    if (currentView !== 'search') setCurrentView('search');
    Storage.pushSearchHistory(item);
    refreshHistory();
    setHistoryOpen(false);
    inputRef.current?.blur();
  };

  const handleClearHistory = () => {
    Storage.clearSearchHistory();
    setHistory([]);
  };

  const showHistory = historyOpen && history.length > 0 && !String(searchQuery || '').trim();

  return (
    <header className="top-nav">
      <div className="top-nav-left">
        <button
          className="nav-history-btn"
          onClick={onGoBack}
          disabled={!canGoBack}
          title={t('common.back')}
        >
          <ChevronLeft size={20} />
        </button>

        <button
          className="nav-history-btn"
          onClick={onGoForward}
          disabled={!canGoForward}
          title={t('common.forward')}
        >
          <ChevronRight size={20} />
        </button>

        <div className="search-input-wrapper" ref={wrapRef}>
          <Search />
          <input
            ref={inputRef}
            id="muse-search-input"
            type="text"
            className="search-input"
            placeholder={t('topbar.searchPlaceholder')}
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (currentView !== 'search') setCurrentView('search');
            }}
            onFocus={() => {
              refreshHistory();
              setHistoryOpen(true);
              if (currentView !== 'search') setCurrentView('search');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                commitSearch(searchQuery);
                setHistoryOpen(false);
              }
            }}
          />
          {String(searchQuery || '').trim().length > 0 && (
            <button
              className="search-clear-btn"
              onClick={() => { setSearchQuery(''); inputRef.current?.focus(); }}
              title={t('common.close')}
            >
              <X size={14} />
            </button>
          )}
          {showHistory && (
            <div className="search-history" onMouseDown={(e) => e.preventDefault()}>
              <div className="search-history-head">
                <span><Clock size={12} /> {t('topbar.recentSearches')}</span>
                <button onClick={handleClearHistory}>{t('topbar.clearHistory')}</button>
              </div>
              {history.map((item, i) => (
                <button key={`${item}-${i}`} className="search-history-item" onClick={() => handlePickHistory(item)}>
                  <Clock size={13} />
                  <span>{item}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="top-nav-right">
        <button
          className="lang-quick-btn"
          onClick={() => updateSettings({ language: lang === 'tr' ? 'en' : 'tr' })}
          title={t('settings.language')}
        >
          <Languages size={14} />
          <span>{lang === 'tr' ? 'TR' : 'EN'}</span>
        </button>

        <div
          className="server-status-pill"
          onClick={() => setIsLoginModalOpen(true)}
          title="Jellyfin"
        >
          <div className={`status-dot ${isConnected ? '' : 'disconnected'}`} />
          <Server size={14} />
          <span>
            {isConnected
              ? `${username} @ ${String(serverUrl || '').replace(/https?:\/\//, '')}`
              : t('topbar.serverConnect')}
          </span>
        </div>

        <button
          className="nav-history-btn"
          onClick={() => (onOpenSettings ? onOpenSettings() : setIsLoginModalOpen(true))}
          title={t('nav.settings')}
        >
          <Settings size={18} />
        </button>

        <div
          className="profile-btn"
          onClick={() => setIsLoginModalOpen(true)}
          title={username || t('topbar.serverConnect')}
        >
          {username ? username.charAt(0).toUpperCase() : <User size={16} />}
        </div>
      </div>
    </header>
  );
}
