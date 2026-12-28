import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Upload, Loader2 } from 'lucide-react';
import TitleBar from './components/TitleBar';
import Sidebar from './components/Sidebar';
import TopBar from './components/TopBar';
import PlayerBar from './components/PlayerBar';
import LyricsPanel from './components/LyricsPanel';
import QueuePanel from './components/QueuePanel';
import LoginModal from './components/LoginModal';
import { UpdateBanner } from './components/UpdateStatus';
import Visualizer from './components/Visualizer';
import TagEditorModal from './components/TagEditorModal';
import ConvertModal from './components/ConvertModal';
import PlaylistPickerModal from './components/PlaylistPickerModal';
import RenameModal from './components/RenameModal';
import AudioPanelModal from './components/AudioPanelModal';

import HomeView from './views/HomeView';
import SearchView from './views/SearchView';
import LibraryView from './views/LibraryView';
import AlbumView from './views/AlbumView';
import ArtistView from './views/ArtistView';
import PlaylistView from './views/PlaylistView';
import FavoritesView from './views/FavoritesView';
import OfflineView from './views/OfflineView';
import PlaylistsView from './views/PlaylistsView';
import LocalPlaylistView from './views/LocalPlaylistView';
import SmartListView from './views/SmartListView';
import StatsView from './views/StatsView';
import SettingsView from './views/SettingsView';
import RadioView from './views/RadioView';
import DiscoverView from './views/DiscoverView';

import { useAuth } from './context/AuthContext';
import { usePlayer } from './context/PlayerContext';
import { useSettings } from './context/SettingsContext';
import { useToast } from './context/ToastContext';
import { usePlaylists } from './context/PlaylistContext';
import { getArtists, getAlbums, getTracks, getPlaylists } from './services/jellyfin';
import { APP_EVENTS } from './services/events';
import {
  deriveLocalAlbums,
  deriveLocalArtists,
  mergeAlbums,
  mergeArtists,
} from './services/trackUtils';
import { normalizeText } from './services/search';

const EMPTY_LIBRARY = { artists: [], albums: [], tracks: [], playlists: [] };

export default function App() {
  const { isConnected, serverUrl, token, userId } = useAuth();
  const {
    offlineTracks,
    mergeFavorites,
    playTrack,
    registerPlaybackPool,
    refreshTrack,
    removeTracksFromQueueByPath,
  } = usePlayer();
  const { t } = useSettings();
  const { showToast } = useToast();
  const { importM3UContent } = usePlaylists();

  // Latest-value refs for stable event listeners
  const tRef = useRef(t);
  tRef.current = t;
  const showToastRef = useRef(showToast);
  showToastRef.current = showToast;

  /* ------------------------------ Mini player ----------------------------- */

  const [isMiniPlayer, setIsMiniPlayer] = useState(false);
  useEffect(() => {
    if (window.electronAPI?.onMiniPlayerToggled) {
      return window.electronAPI.onMiniPlayerToggled(val => setIsMiniPlayer(val));
    }
  }, []);
  useEffect(() => {
    if (window.electronAPI?.isMiniPlayer) {
      window.electronAPI.isMiniPlayer().then(v => setIsMiniPlayer(v)).catch(() => {});
    }
  }, []);

  /* ------------------------------ Navigation ------------------------------ */

  const [currentView, setCurrentView] = useState('home');
  const [selectedItem, setSelectedItem] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [history, setHistory] = useState([{ view: 'home', item: null }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const historyRef = useRef(history);
  const historyIndexRef = useRef(0);

  const navigateTo = useCallback((view, item = null) => {
    const base = historyRef.current.slice(0, historyIndexRef.current + 1);
    const next = [...base, { view, item }];
    historyRef.current = next;
    historyIndexRef.current = next.length - 1;
    setHistory(next);
    setHistoryIndex(historyIndexRef.current);
    setCurrentView(view);
    setSelectedItem(item);
  }, []);

  const handleGoBack = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const prev = historyRef.current[historyIndexRef.current];
    setHistoryIndex(historyIndexRef.current);
    setCurrentView(prev.view);
    setSelectedItem(prev.item);
  }, []);

  const handleGoForward = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const next = historyRef.current[historyIndexRef.current];
    setHistoryIndex(historyIndexRef.current);
    setCurrentView(next.view);
    setSelectedItem(next.item);
  }, []);

  /* ----------------------------- Jellyfin library ------------------------- */

  const [libraryData, setLibraryData] = useState(EMPTY_LIBRARY);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [libraryError, setLibraryError] = useState(null);

  const loadLibrary = useCallback(async () => {
    if (!isConnected || !serverUrl || !token || !userId) {
      setLibraryData(EMPTY_LIBRARY);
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
        throw new Error(failed[0]?.reason?.message || tRef.current('library.loadFailedAll'));
      }
      if (failed.length > 0) {
        console.warn('Partial library load failures:', failed.map(f => f.reason?.message));
      }
      setLibraryData({ artists, albums, tracks, playlists });
      const serverFavIds = tracks.filter(tr => tr.isFavorite).map(tr => tr.id);
      if (serverFavIds.length > 0) mergeFavorites(serverFavIds);
    } catch (err) {
      console.error('Failed to load Jellyfin music data:', err);
      setLibraryError(err.message);
    } finally {
      setIsLoadingLibrary(false);
    }
  }, [isConnected, serverUrl, token, userId, mergeFavorites]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  /* ------------------------------ Local library --------------------------- */

  const [localFolder, setLocalFolder] = useState('');
  const [localTracks, setLocalTracks] = useState([]);
  const [isScanningLocal, setIsScanningLocal] = useState(false);
  const [scanProgress, setScanProgress] = useState(null);

  const scanLocalFolder = useCallback(async (folder, opts = {}) => {
    if (!folder || !window.electronAPI?.scanLocalFolder) {
      setLocalTracks([]);
      return [];
    }
    setIsScanningLocal(true);
    setScanProgress(null);
    try {
      const res = await window.electronAPI.scanLocalFolder(folder, opts);
      const list = Array.isArray(res) ? res : [];
      setLocalTracks(list);
      return list;
    } catch (e) {
      console.warn('Local scan failed:', e?.message || e);
      return [];
    } finally {
      setIsScanningLocal(false);
      setScanProgress(null);
    }
  }, []);

  // Startup: hydrate cached tracks instantly, then update in background
  useEffect(() => {
    if (!window.electronAPI?.getLocalFolder) return undefined;
    let alive = true;
    (async () => {
      let folder = '';
      try { folder = await window.electronAPI.getLocalFolder(); } catch {}
      if (!alive || !folder) return;
      setLocalFolder(folder);
      let cached = [];
      try { cached = await window.electronAPI.getCachedLocalTracks(); } catch {}
      if (!alive) return;
      if (Array.isArray(cached) && cached.length > 0) {
        setLocalTracks(cached);
      }
      const list = await scanLocalFolder(folder);
      if (alive && Array.isArray(cached) && cached.length > 0 && list.length === cached.length) {
        // cache was accurate; no toast needed
      }
    })();
    return () => { alive = false; };
  }, [scanLocalFolder]);

  // Scan progress events
  useEffect(() => {
    if (!window.electronAPI?.onLocalScanProgress) return undefined;
    return window.electronAPI.onLocalScanProgress(info => {
      if (!info || typeof info !== 'object') return;
      setScanProgress({
        processed: Number(info.processed) || 0,
        total: Number(info.total) || 0,
        folder: info.folder || '',
      });
    });
  }, []);

  // Folder watcher changes
  useEffect(() => {
    if (!window.electronAPI?.onLocalLibraryChanged) return undefined;
    let timer = null;
    const off = window.electronAPI.onLocalLibraryChanged(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        try {
          const folder = await window.electronAPI.getLocalFolder();
          if (!folder) return;
          setLocalFolder(folder);
          await scanLocalFolder(folder);
          showToastRef.current(tRef.current('local.changedDetected'), 'info');
        } catch {}
      }, 1500);
    });
    return () => {
      if (typeof off === 'function') off();
      if (timer) clearTimeout(timer);
    };
  }, [scanLocalFolder]);

  const handleSelectLocalFolder = useCallback(async () => {
    if (!window.electronAPI?.selectLocalFolder) return;
    try {
      const folder = await window.electronAPI.selectLocalFolder();
      if (!folder) return;
      setLocalFolder(folder);
      await scanLocalFolder(folder);
    } catch (e) {
      showToastRef.current(`${tRef.current('local.folder')}: ${e.message}`, 'error');
    }
  }, [scanLocalFolder]);

  const handleRescanLocal = useCallback(async (force = false) => {
    let folder = localFolder;
    if (!folder && window.electronAPI?.getLocalFolder) {
      try { folder = await window.electronAPI.getLocalFolder(); } catch {}
    }
    if (!folder) {
      showToastRef.current(tRef.current('local.choose'), 'info');
      return;
    }
    setLocalFolder(folder);
    showToastRef.current(tRef.current('settings.rescanStarted'), 'info');
    const list = await scanLocalFolder(folder, force ? { force: true } : {});
    showToastRef.current(tRef.current('library.scanComplete', { count: list.length }), 'success');
  }, [localFolder, scanLocalFolder]);

  /* ------------------------ Merged library + playback pool ---------------- */

  const localAlbums = useMemo(() => deriveLocalAlbums(localTracks), [localTracks]);
  const localArtists = useMemo(() => deriveLocalArtists(localTracks), [localTracks]);

  const mergedLibraryData = useMemo(() => ({
    ...libraryData,
    albums: mergeAlbums(libraryData.albums, localAlbums),
    artists: mergeArtists(libraryData.artists, localArtists),
    localAlbums,
    localArtists,
  }), [libraryData, localAlbums, localArtists]);

  const allLiveTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...(libraryData.tracks || []), ...localTracks, ...offlineTracks]) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [libraryData.tracks, localTracks, offlineTracks]);

  const allLiveTracksRef = useRef(allLiveTracks);
  allLiveTracksRef.current = allLiveTracks;

  useEffect(() => {
    registerPlaybackPool(allLiveTracks);
  }, [allLiveTracks, registerPlaybackPool]);

  /* --------------------------- Modals + app events ------------------------ */

  const [tagModal, setTagModal] = useState(null);
  const [convertModal, setConvertModal] = useState(null);
  const [playlistPicker, setPlaylistPicker] = useState(null);
  const [renameModal, setRenameModal] = useState(null);
  const [audioPanelOpen, setAudioPanelOpen] = useState(false);

  useEffect(() => {
    const onEditTags = (e) => setTagModal(Array.isArray(e.detail?.tracks) ? e.detail.tracks : []);
    const onConvert = (e) => setConvertModal(Array.isArray(e.detail?.tracks) ? e.detail.tracks : []);
    const onAddToPlaylist = (e) => setPlaylistPicker(Array.isArray(e.detail?.tracks) ? e.detail.tracks : []);
    const onRename = (e) => setRenameModal(Array.isArray(e.detail?.tracks) ? e.detail.tracks : []);
    const onAudioPanel = () => setAudioPanelOpen(true);
    window.addEventListener(APP_EVENTS.EDIT_TAGS, onEditTags);
    window.addEventListener(APP_EVENTS.CONVERT_TRACK, onConvert);
    window.addEventListener(APP_EVENTS.ADD_TO_PLAYLIST, onAddToPlaylist);
    window.addEventListener(APP_EVENTS.RENAME_FILES, onRename);
    window.addEventListener(APP_EVENTS.OPEN_AUDIO_PANEL, onAudioPanel);
    return () => {
      window.removeEventListener(APP_EVENTS.EDIT_TAGS, onEditTags);
      window.removeEventListener(APP_EVENTS.CONVERT_TRACK, onConvert);
      window.removeEventListener(APP_EVENTS.ADD_TO_PLAYLIST, onAddToPlaylist);
      window.removeEventListener(APP_EVENTS.RENAME_FILES, onRename);
      window.removeEventListener(APP_EVENTS.OPEN_AUDIO_PANEL, onAudioPanel);
    };
  }, []);

  const handleTagsSaved = useCallback((updatedTracks) => {
    if (!Array.isArray(updatedTracks) || updatedTracks.length === 0) return;
    const byPath = new Map();
    for (const upd of updatedTracks) {
      if (upd?.localPath) byPath.set(String(upd.localPath).toLowerCase(), upd);
    }
    if (byPath.size > 0) {
      setLocalTracks(prev => prev.map(tr => {
        const upd = byPath.get(String(tr.localPath || '').toLowerCase());
        if (!upd) return tr;
        return { ...tr, ...upd, addedAt: tr.addedAt || upd.addedAt || Date.now() };
      }));
    }
    for (const upd of updatedTracks) {
      if (upd?.id) refreshTrack(upd);
    }
  }, [refreshTrack]);

  const handleConverted = useCallback(async () => {
    let folder = localFolder;
    if (!folder && window.electronAPI?.getLocalFolder) {
      try { folder = await window.electronAPI.getLocalFolder(); } catch {}
    }
    if (folder) await scanLocalFolder(folder);
  }, [localFolder, scanLocalFolder]);

  const handleRenamed = useCallback(async (results) => {
    const list = Array.isArray(results) ? results : [];
    const oldPaths = new Set(
      list
        .filter(r => r && r.success && r.oldPath && r.newPath && String(r.oldPath).toLowerCase() !== String(r.newPath).toLowerCase())
        .map(r => String(r.oldPath).toLowerCase())
    );
    if (oldPaths.size > 0) {
      removeTracksFromQueueByPath(tr => tr?.localPath && oldPaths.has(String(tr.localPath).toLowerCase()));
    }
    let folder = localFolder;
    if (!folder && window.electronAPI?.getLocalFolder) {
      try { folder = await window.electronAPI.getLocalFolder(); } catch {}
    }
    if (folder) await scanLocalFolder(folder);
  }, [localFolder, scanLocalFolder, removeTracksFromQueueByPath]);

  /* ---------------------- Drop / open-with file handling ------------------ */

  const handlePaths = useCallback(async (paths) => {
    const clean = (Array.isArray(paths) ? paths : [])
      .map(p => String(p || '').trim())
      .filter(Boolean);
    if (clean.length === 0) return;

    const m3uPaths = clean.filter(p => /\.m3u8?$/i.test(p));
    const rest = clean.filter(p => !/\.m3u8?$/i.test(p));

    for (const m3u of m3uPaths) {
      try {
        const res = await window.electronAPI?.readTextFile?.(m3u);
        if (res?.success) {
          const name = res.name || m3u.split(/[\\/]/).pop();
          const imported = await importM3UContent(res.content, name, allLiveTracksRef.current);
          if (imported?.playlist) {
            navigateTo('localPlaylist', { type: 'localPlaylist', data: imported.playlist });
          }
        }
      } catch (e) {
        showToastRef.current(`${tRef.current('playlists.importError')}: ${e.message}`, 'error');
      }
    }

    if (rest.length === 0) return;

    let resolved = { folders: [], tracks: [] };
    try {
      if (window.electronAPI?.resolveLocalPaths) {
        resolved = (await window.electronAPI.resolveLocalPaths(rest)) || resolved;
      }
    } catch (e) {
      console.warn('resolveLocalPaths failed:', e?.message || e);
    }
    const folders = Array.isArray(resolved.folders) ? resolved.folders : [];
    const tracks = Array.isArray(resolved.tracks) ? resolved.tracks : [];

    if (folders.length > 0) {
      const folder = folders[0];
      try { await window.electronAPI?.setLocalFolder?.(folder); } catch {}
      setLocalFolder(folder);
      await scanLocalFolder(folder);
      showToastRef.current(tRef.current('local.droppedFolderSet'), 'success');
      return;
    }

    if (tracks.length > 0) {
      playTrack(tracks[0], tracks, 0);
      showToastRef.current(tRef.current('local.openWithAdded'), 'success');
    }
  }, [importM3UContent, navigateTo, playTrack, scanLocalFolder]);

  const handlePathsRef = useRef(handlePaths);
  handlePathsRef.current = handlePaths;

  // Native open-with / second-instance files
  useEffect(() => {
    if (!window.electronAPI?.onOpenFiles && !window.electronAPI?.getPendingFiles) return undefined;
    const off = window.electronAPI.onOpenFiles?.(files => {
      if (Array.isArray(files) && files.length > 0) handlePathsRef.current?.(files);
    });
    window.electronAPI.getPendingFiles?.()
      .then(files => {
        if (Array.isArray(files) && files.length > 0) handlePathsRef.current?.(files);
      })
      .catch(() => {});
    return () => { if (typeof off === 'function') off(); };
  }, []);

  // Drag & drop overlay
  const [dragActive, setDragActive] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e) => {
      try {
        const types = e.dataTransfer?.types;
        if (!types) return false;
        for (let i = 0; i < types.length; i++) if (types[i] === 'Files') return true;
        return false;
      } catch { return false; }
    };
    const onDragEnter = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      if (depth === 1) setDragActive(true);
    };
    const onDragOver = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      try { e.dataTransfer.dropEffect = 'copy'; } catch {}
    };
    const onDragLeave = (e) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragActive(false);
    };
    const onDrop = (e) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragActive(false);
      const files = Array.from(e.dataTransfer.files || []);
      const paths = files
        .map(f => {
          try { return window.electronAPI?.getPathForFile?.(f) || ''; } catch { return ''; }
        })
        .filter(Boolean);
      if (paths.length > 0) handlePathsRef.current?.(paths);
    };
    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  /* -------------------------- Selection navigators ------------------------ */

  const handleSelectAlbum = useCallback((albumInput) => {
    if (!albumInput) return;
    let album = albumInput;
    if (typeof albumInput !== 'object') {
      const needle = String(albumInput);
      const needleNorm = normalizeText(needle);
      const found = mergedLibraryData.albums.find(
        a => a.id === needle || normalizeText(a.name) === needleNorm
      );
      if (found) {
        album = found;
      } else {
        const extraTrack = allLiveTracksRef.current.find(
          tr => tr.albumId === needle || normalizeText(tr.album) === needleNorm
        );
        if (!extraTrack) return;
        album = {
          id: extraTrack.albumId || null,
          name: extraTrack.album || needle,
          artist: extraTrack.albumArtist || extraTrack.artist || '',
          year: extraTrack.year ? String(extraTrack.year) : '',
          imageUrl: extraTrack.imageUrl || null,
          isLocal: !!extraTrack.isLocal,
        };
      }
    } else if (!album.id) {
      const key = `${normalizeText(album.name)}|${normalizeText(album.artist || '')}`;
      const found = mergedLibraryData.albums.find(
        a => `${normalizeText(a.name)}|${normalizeText(a.artist || '')}` === key
      );
      if (found) album = found;
    }
    navigateTo('album', { type: 'album', data: album });
  }, [mergedLibraryData.albums, navigateTo]);

  const handleSelectArtist = useCallback((artistInput) => {
    if (!artistInput) return;
    let artist = artistInput;
    if (typeof artistInput !== 'object') {
      const needle = String(artistInput).trim();
      const needleNorm = normalizeText(needle);
      const nameParts = needle.split(',').map(p => normalizeText(p)).filter(Boolean);
      const found = mergedLibraryData.artists.find(
        a => a.id === needle || normalizeText(a.name) === needleNorm
      ) || mergedLibraryData.artists.find(
        a => nameParts.includes(normalizeText(a.name))
      );
      if (found) {
        artist = found;
      } else {
        const extraTrack = allLiveTracksRef.current.find(
          tr => tr.artistId === needle
            || normalizeText(tr.artist) === needleNorm
            || String(tr.artist || '').split(',').map(p => normalizeText(p)).includes(needleNorm)
        );
        if (!extraTrack) return;
        const extraName = String(needle).split(',')[0].trim() || needle;
        artist = {
          id: extraTrack.artistId || null,
          name: needle.includes(',') ? extraName : (normalizeText(extraTrack.artist) === needleNorm ? extraTrack.artist : (extraName || extraTrack.artist)),
          overview: '',
          imageUrl: null,
        };
      }
    } else if (!mergedLibraryData.artists.some(a => a.id === artist.id || (a.name && artist.name && normalizeText(a.name) === normalizeText(artist.name)))) {
      // local pseudo artist object
      const found = mergedLibraryData.artists.find(a => a.name && artist.name && normalizeText(a.name) === normalizeText(artist.name));
      if (found) artist = found;
    }
    navigateTo('artist', { type: 'artist', data: artist });
  }, [mergedLibraryData.artists, navigateTo]);

  const handleSelectPlaylist = useCallback((playlistInput) => {
    if (!playlistInput) return;
    let playlist = playlistInput;
    if (typeof playlistInput !== 'object') {
      const needle = String(playlistInput);
      const found = (libraryData.playlists || []).find(p => p.id === needle || p.name === needle);
      if (!found) return;
      playlist = found;
    }
    navigateTo('playlist', { type: 'playlist', data: playlist });
  }, [libraryData.playlists, navigateTo]);

  const handleSelectLocalPlaylist = useCallback((pl) => {
    if (!pl) return;
    navigateTo('localPlaylist', { type: 'localPlaylist', data: pl });
  }, [navigateTo]);

  const handleSelectSmart = useCallback((type = null) => {
    navigateTo('smart', { type: 'smart', data: type ? { type } : null });
  }, [navigateTo]);

  /* -------------------------------- Render -------------------------------- */

  if (isMiniPlayer) {
    return (
      <div className="app-container mini-mode">
        <TitleBar />
        <div className="mini-player-body">
          <PlayerBar isMini={true} onExpand={() => window.electronAPI?.toggleMiniPlayer(false)} />
          <div className="mini-player-actions">
            <button className="tag-btn" onClick={() => window.electronAPI?.toggleMiniPlayer(false)}>{t('player.expand')}</button>
            <button className="tag-btn" onClick={() => window.electronAPI?.quitApp()}>{t('player.quit')}</button>
          </div>
        </div>
      </div>
    );
  }

  const smartType = selectedItem?.type === 'smart' ? selectedItem?.data?.type || null : null;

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
          onSelectLocalPlaylist={handleSelectLocalPlaylist}
          onSelectSmart={handleSelectSmart}
          selectedItem={selectedItem}
          libraryData={mergedLibraryData}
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
            onOpenSettings={() => navigateTo('settings', null)}
          />

          {currentView === 'home' && (
            <HomeView
              libraryData={mergedLibraryData}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
              onSelectPlaylist={handleSelectPlaylist}
              onSelectLocalPlaylist={handleSelectLocalPlaylist}
              onSelectSmart={handleSelectSmart}
              isLoading={isLoadingLibrary}
              localTracks={localTracks}
              localFolder={localFolder}
              isScanningLocal={isScanningLocal}
              onSelectLocalFolder={handleSelectLocalFolder}
              onRescanLocal={handleRescanLocal}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'search' && (
            <SearchView
              searchQuery={searchQuery}
              setSearchQuery={setSearchQuery}
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
            />
          )}

          {currentView === 'radio' && <RadioView />}

          {currentView === 'discover' && <DiscoverView />}

          {currentView === 'library' && (
            <LibraryView
              libraryData={mergedLibraryData}
              onSelectAlbum={handleSelectAlbum}
              onSelectArtist={handleSelectArtist}
              onSelectPlaylist={handleSelectPlaylist}
              onSelectLocalPlaylist={handleSelectLocalPlaylist}
              onSelectSmart={handleSelectSmart}
              localTracks={localTracks}
              localFolder={localFolder}
              isScanningLocal={isScanningLocal}
              scanProgress={scanProgress}
              onSelectLocalFolder={handleSelectLocalFolder}
              onRescanLocal={handleRescanLocal}
            />
          )}

          {currentView === 'album' && (
            <AlbumView
              album={selectedItem?.data}
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectArtist={handleSelectArtist}
            />
          )}

          {currentView === 'artist' && (
            <ArtistView
              artist={selectedItem?.data}
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'playlist' && (
            <PlaylistView
              playlist={selectedItem?.data}
              libraryData={mergedLibraryData}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'playlists' && (
            <PlaylistsView
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectLocalPlaylist={handleSelectLocalPlaylist}
              onSelectSmart={handleSelectSmart}
              onSelectPlaylist={handleSelectPlaylist}
            />
          )}

          {currentView === 'localPlaylist' && (
            <LocalPlaylistView
              playlistId={selectedItem?.data?.id}
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
              onNavigate={navigateTo}
            />
          )}

          {currentView === 'smart' && (
            <SmartListView
              smartType={smartType}
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectSmart={handleSelectSmart}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'stats' && (
            <StatsView
              libraryData={mergedLibraryData}
              localTracks={localTracks}
              onSelectArtist={handleSelectArtist}
              onSelectAlbum={handleSelectAlbum}
            />
          )}

          {currentView === 'settings' && (
            <SettingsView
              localFolder={localFolder}
              localTracks={localTracks}
              isScanningLocal={isScanningLocal}
              scanProgress={scanProgress}
              onSelectLocalFolder={handleSelectLocalFolder}
              onRescanLocal={handleRescanLocal}
            />
          )}

          {currentView === 'favorites' && (
            <FavoritesView
              libraryData={mergedLibraryData}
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
            <div className="library-error-banner">
              <span>{t('library.loadError', { error: libraryError })}</span>
              <button onClick={loadLibrary}>{t('common.retry')}</button>
            </div>
          )}

          {isScanningLocal && currentView === 'library' && (
            <div className="scan-indicator" aria-hidden="true">
              <Loader2 size={13} className="spin" />
              {scanProgress?.total
                ? t('local.scanProgress', { done: scanProgress.processed, total: scanProgress.total })
                : t('local.scanning')}
            </div>
          )}

          <LyricsPanel />
          <QueuePanel />
        </main>
      </div>

      <Visualizer />
      <PlayerBar />

      {dragActive && (
        <div className="dragdrop-overlay">
          <div className="dragdrop-box">
            <Upload size={42} />
            <div className="dragdrop-title">{t('local.dropTitle')}</div>
            <div className="dragdrop-hint">{t('local.dropHint')}</div>
          </div>
        </div>
      )}

      {tagModal && (
        <TagEditorModal
          tracks={tagModal}
          onClose={() => setTagModal(null)}
          onSaved={handleTagsSaved}
        />
      )}
      {convertModal && (
        <ConvertModal
          tracks={convertModal}
          onClose={() => setConvertModal(null)}
          onConverted={handleConverted}
        />
      )}
      {playlistPicker && (
        <PlaylistPickerModal
          tracks={playlistPicker}
          onClose={() => setPlaylistPicker(null)}
        />
      )}
      {renameModal && (
        <RenameModal
          tracks={renameModal}
          onClose={() => setRenameModal(null)}
          onRenamed={handleRenamed}
        />
      )}
      {audioPanelOpen && <AudioPanelModal onClose={() => setAudioPanelOpen(false)} />}

      <LoginModal />
      <UpdateBanner />
    </div>
  );
}
