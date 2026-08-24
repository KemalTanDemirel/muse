import React, { useState, useEffect } from 'react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import PlayerBar from './components/PlayerBar';
import LyricsPanel from './components/LyricsPanel';
import QueuePanel from './components/QueuePanel';
import LoginModal from './components/LoginModal';

import HomeView from './views/HomeView';
import SearchView from './views/SearchView';
import LibraryView from './views/LibraryView';
import AlbumView from './views/AlbumView';
import ArtistView from './views/ArtistView';
import PlaylistView from './views/PlaylistView';
import FavoritesView from './views/FavoritesView';
import OfflineView from './views/OfflineView';

import { useAuth } from './context/AuthContext';
import { usePlayer } from './context/PlayerContext';
import { getArtists, getAlbums, getTracks, getPlaylists } from './services/jellyfin';

export default function App() {
  const { isConnected, serverUrl, token, userId } = useAuth();
  const { ambientColor } = usePlayer();

  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  useEffect(() => {
    if (window.electronAPI?.onMiniPlayerToggled) {
      return window.electronAPI.onMiniPlayerToggled(val => setIsMiniPlayer(val));
    }
  }, []);
  useEffect(() => {
    if (window.electronAPI?.isMiniPlayer) {
      window.electronAPI.isMiniPlayer().then(v => setIsMiniPlayer(v));
    }
  }, []);

  const [currentView, setCurrentView] = useState('home');
  const [selectedItem, setSelectedItem] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [history, setHistory] = useState([{ view: 'home', item: null }]);
  const [historyIndex, setHistoryIndex] = useState(0);

  const [libraryData, setLibraryData] = useState({
    artists: [],
    albums: [],
    tracks: [],
    playlists: []
  });
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [libraryError, setLibraryError] = useState(null);

  const loadLibrary = async () => {
    if (!isConnected || !serverUrl || !token || !userId) {
      setLibraryData({ artists: [], albums: [], tracks: [], playlists: [] });
      setLibraryError(null);
      return;
    }
    setIsLoadingLibrary(true);
    setLibraryError(null);
    try {
      const results = await Promise.allSettled([
        getArtists(serverUrl, token, userId),
        getAlbums(serverUrl, token, userId),
        getTracks(serverUrl, token, userId),
        getPlaylists(serverUrl, token, userId),
      ]);
      const [artistsR, albumsR, tracksR, playlistsR] = results;
      const artists = artistsR.status === 'fulfilled' ? artistsR.value : [];
      const albums = albumsR.status === 'fulfilled' ? albumsR.value : [];
      const tracks = tracksR.status === 'fulfilled' ? tracksR.value : [];
      const playlists = playlistsR.status === 'fulfilled' ? playlistsR.value : [];
      const failed = results.filter(r => r.status === 'rejected');
      if (failed.length === results.length) {
        throw new Error('Tüm kütüphane istekleri başarısız - sunucu veya ağ hatası');
      }
      if (failed.length > 0) {
        console.warn('Partial library load failures:', failed.map(f => f.reason?.message));
      }
      setLibraryData({ artists, albums, tracks, playlists });
    } catch (err) {
      console.error('Failed to load Jellyfin music data:', err);
      setLibraryError(err.message);
    } finally {
      setIsLoadingLibrary(false);
    }
  };

  useEffect(() => {
    loadLibrary();
  }, [isConnected, serverUrl, token, userId]);

  const navigateTo = (view, item = null) => {
    setCurrentView(view);
    setSelectedItem(item);
    const newHistory = history.slice(0, historyIndex + 1);
    newHistory.push({ view, item });
    setHistory(newHistory);
    setHistoryIndex(newHistory.length - 1);
  };

  const handleGoBack = () => {
    if (historyIndex > 0) {
      const prev = history[historyIndex - 1];
      setHistoryIndex(historyIndex - 1);
      setCurrentView(prev.view);
      setSelectedItem(prev.item);
    }
  };

  const handleGoForward = () => {
    if (historyIndex < history.length - 1) {
      const next = history[historyIndex + 1];
      setHistoryIndex(historyIndex + 1);
      setCurrentView(next.view);
      setSelectedItem(next.item);
    }
  };

  const handleSelectAlbum = (album) => navigateTo('album', { type: 'album', data: album });
  const handleSelectArtist = (artist) => navigateTo('artist', { type: 'artist', data: artist });
  const handleSelectPlaylist = (playlist) => navigateTo('playlist', { type: 'playlist', data: playlist });

  if (isMiniPlayer) {
    return (
      <div className="app-container mini-mode">
        <TitleBar />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '12px', gap: '12px', background: '#121212' }}>
          <PlayerBar isMini={true} onExpand={() => window.electronAPI?.toggleMiniPlayer(false)} />
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'center' }}>
            <button className="tag-btn" onClick={() => window.electronAPI?.toggleMiniPlayer(false)}>Genişlet</button>
            <button className="tag-btn" onClick={() => window.electronAPI?.quitApp()}>Çıkış</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <TitleBar />

      <div className="app-workspace">
        <Sidebar
          currentView={currentView}
          setCurrentView={(v) => navigateTo(v, null)}
          selectedItem={selectedItem}
          setSelectedItem={setSelectedItem}
          libraryData={libraryData}
        />

        <main className="main-view-container">
          <div className="ambient-glow-background" />

          <TopBar
            currentView={currentView}
            setCurrentView={(v) => navigateTo(v, null)}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            canGoBack={historyIndex > 0}
            canGoForward={historyIndex < history.length - 1}
            onGoBack={handleGoBack}
            onGoForward={handleGoForward}
          />

          {currentView === 'home' && (
            <HomeView
              libraryData={libraryData}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
              onSelectPlaylist={handleSelectPlaylist}
              isLoading={isLoadingLibrary}
            />
          )}

          {currentView === 'search' && (
            <SearchView
              searchQuery={searchQuery}
              libraryData={libraryData}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
            />
          )}

          {currentView === 'library' && (
            <LibraryView
              libraryData={libraryData}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
              onSelectPlaylist={handleSelectPlaylist}
            />
          )}

          {currentView === 'album' && (
            <AlbumView
              album={selectedItem?.data}
              libraryData={libraryData}
              onSelectArtist={handleSelectArtist}
            />
          )}

          {currentView === 'artist' && (
            <ArtistView
              artist={selectedItem?.data}
              libraryData={libraryData}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'playlist' && (
            <PlaylistView
              playlist={selectedItem?.data}
              libraryData={libraryData}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'favorites' && (
            <FavoritesView
              libraryData={libraryData}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'offline' && (
            <OfflineView
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {libraryError && (
            <div style={{ position:'absolute', top:64, left:0, right:0, zIndex:90, background:'rgba(232,17,35,0.95)', color:'#fff', padding:'10px 20px', display:'flex', alignItems:'center', justifyContent:'space-between', fontSize:'13px' }}>
              <span>Kütüphane yüklenemedi: {libraryError}</span>
              <button onClick={loadLibrary} style={{ background:'#fff', color:'#e81123', border:'none', borderRadius:'16px', padding:'6px 14px', fontWeight:700, cursor:'pointer' }}>Yeniden Dene</button>
            </div>
          )}
          <LyricsPanel />
          <QueuePanel />
        </main>
      </div>

      <PlayerBar />

      <LoginModal />
    </div>
  );
}
