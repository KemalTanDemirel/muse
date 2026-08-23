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

  useEffect(() => {
    async function loadData() {
      if (isConnected && serverUrl && token && userId) {
        setIsLoadingLibrary(true);
        try {
          const [artists, albums, tracks, playlists] = await Promise.all([
            getArtists(serverUrl, token, userId).catch(() => []),
            getAlbums(serverUrl, token, userId).catch(() => []),
            getTracks(serverUrl, token, userId).catch(() => []),
            getPlaylists(serverUrl, token, userId).catch(() => []),
          ]);
          setLibraryData({ artists, albums, tracks, playlists });
        } catch (err) {
          console.error('Failed to load Jellyfin music data:', err);
        } finally {
          setIsLoadingLibrary(false);
        }
      } else {
        setLibraryData({ artists: [], albums: [], tracks: [], playlists: [] });
      }
    }
    loadData();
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

          <LyricsPanel />
          <QueuePanel />
        </main>
      </div>

      <PlayerBar />

      <LoginModal />
    </div>
  );
}
