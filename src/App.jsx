import React, { useState, useEffect, useCallback } from 'react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import PlayerBar from './components/PlayerBar';
import LyricsPanel from './components/LyricsPanel';
import QueuePanel from './components/QueuePanel';
import LoginModal from './components/LoginModal';
import { UpdateBanner } from './components/UpdateStatus';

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
  const { ambientColor, offlineTracks, mergeFavorites } = usePlayer();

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

  // Local folder state (works with or without Jellyfin)
  const [localFolder, setLocalFolder] = useState('');
  const [localTracks, setLocalTracks] = useState([]);
  const [isScanningLocal, setIsScanningLocal] = useState(false);

  const scanLocalFolder = useCallback(async (folder) => {
    if (!folder || !window.electronAPI?.scanLocalFolder) {
      setLocalTracks([]);
      return;
    }
    setIsScanningLocal(true);
    try {
      const res = await window.electronAPI.scanLocalFolder(folder);
      setLocalTracks(Array.isArray(res) ? res : []);
    } catch {
      setLocalTracks([]);
    } finally {
      setIsScanningLocal(false);
    }
  }, []);

  useEffect(() => {
    if (!window.electronAPI?.getLocalFolder) return;
    window.electronAPI.getLocalFolder().then(folder => {
      if (folder) {
        setLocalFolder(folder);
        scanLocalFolder(folder);
      }
    }).catch(() => {});
  }, [scanLocalFolder]);

  const handleSelectLocalFolder = useCallback(async () => {
    if (!window.electronAPI?.selectLocalFolder) return;
    const folder = await window.electronAPI.selectLocalFolder();
    if (folder) {
      setLocalFolder(folder);
      await scanLocalFolder(folder);
    }
  }, [scanLocalFolder]);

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
        throw new Error(failed[0]?.reason?.message || 'Tüm kütüphane istekleri başarısız - sunucu veya ağ hatası');
      }
      if (failed.length > 0) {
        console.warn('Partial library load failures:', failed.map(f => f.reason?.message));
      }
      setLibraryData({ artists, albums, tracks, playlists });
      // Merge server-side favorites so heart icons reflect Jellyfin state
      const serverFavIds = tracks.filter(t => t.isFavorite).map(t => t.id);
      if (serverFavIds.length > 0) mergeFavorites(serverFavIds);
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

  // Accept either an object or an id/name string (track tables pass string ids/names)
  const handleSelectAlbum = (albumInput) => {
    if (!albumInput) return;
    let album = albumInput;
    if (typeof albumInput !== 'object') {
      const needle = String(albumInput);
      const needleLower = needle.toLocaleLowerCase('tr-TR');
      const found = (libraryData.albums || []).find(
        a => a.id === needle || a.name?.toLocaleLowerCase('tr-TR') === needleLower
      );
      if (found) {
        album = found;
      } else {
        const extraTrack = [...offlineTracks, ...localTracks].find(
          t => t.albumId === needle || t.album?.toLocaleLowerCase('tr-TR') === needleLower
        );
        if (!extraTrack) return;
        album = {
          id: extraTrack.albumId || null,
          name: extraTrack.album,
          artist: extraTrack.artist || '',
          year: '',
          imageUrl: extraTrack.imageUrl || null,
        };
      }
    }
    navigateTo('album', { type: 'album', data: album });
  };

  const handleSelectArtist = (artistInput) => {
    if (!artistInput) return;
    let artist = artistInput;
    if (typeof artistInput !== 'object') {
      const needle = String(artistInput).trim();
      const needleLower = needle.toLocaleLowerCase('tr-TR');
      const nameParts = needle.split(',').map(p => p.trim().toLocaleLowerCase('tr-TR')).filter(Boolean);
      const found = (libraryData.artists || []).find(
        a => a.id === needle || a.name?.toLocaleLowerCase('tr-TR') === needleLower
      ) || (libraryData.artists || []).find(
        a => nameParts.includes(a.name?.toLocaleLowerCase('tr-TR'))
      );
      if (found) {
        artist = found;
      } else {
        const extraTrack = [...offlineTracks, ...localTracks].find(
          t => t.artistId === needle || t.artist?.toLocaleLowerCase('tr-TR') === needleLower
        );
        if (!extraTrack) return;
        const extraName = String(extraTrack.artist || '').split(',')[0].trim() || extraTrack.artist;
        artist = { id: extraTrack.artistId || null, name: extraName, overview: '', imageUrl: null };
      }
    }
    navigateTo('artist', { type: 'artist', data: artist });
  };

  const handleSelectPlaylist = (playlistInput) => {
    if (!playlistInput) return;
    let playlist = playlistInput;
    if (typeof playlistInput !== 'object') {
      const needle = String(playlistInput);
      const found = (libraryData.playlists || []).find(p => p.id === needle || p.name === needle);
      if (!found) return;
      playlist = found;
    }
    navigateTo('playlist', { type: 'playlist', data: playlist });
  };

  if (isMiniPlayer) {
    return (
      <div className="app-container mini-mode">
        <TitleBar />
        <div className="mini-player-body">
          <PlayerBar isMini={true} onExpand={() => window.electronAPI?.toggleMiniPlayer(false)} />
          <div className="mini-player-actions">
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
          onNavigate={(v) => navigateTo(v, null)}
          onSelectAlbum={handleSelectAlbum}
          onSelectArtist={handleSelectArtist}
          onSelectPlaylist={handleSelectPlaylist}
          selectedItem={selectedItem}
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
              localTracks={localTracks}
              localFolder={localFolder}
              isScanningLocal={isScanningLocal}
              onSelectLocalFolder={handleSelectLocalFolder}
            />
          )}

          {currentView === 'search' && (
            <SearchView
              searchQuery={searchQuery}
              libraryData={libraryData}
              localTracks={localTracks}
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
              localTracks={localTracks}
              localFolder={localFolder}
              isScanningLocal={isScanningLocal}
              onSelectLocalFolder={handleSelectLocalFolder}
            />
          )}

          {currentView === 'album' && (
            <AlbumView
              album={selectedItem?.data}
              libraryData={libraryData}
              localTracks={localTracks}
              onSelectArtist={handleSelectArtist}
            />
          )}

          {currentView === 'artist' && (
            <ArtistView
              artist={selectedItem?.data}
              libraryData={libraryData}
              localTracks={localTracks}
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
              localTracks={localTracks}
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
      <UpdateBanner />
    </div>
  );
}
