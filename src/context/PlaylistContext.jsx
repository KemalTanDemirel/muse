import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Storage } from '../services/storage';
import { useToast } from './ToastContext';
import { useSettings } from './SettingsContext';
import { compactTrack, hashString } from '../services/trackUtils';
import { parseM3U, matchM3UEntries, generateM3U } from '../services/m3u';
import { normalizeText } from '../services/search';

const PlaylistContext = createContext(null);

function makePlaylistId() {
  return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function sanitizeFilename(name) {
  return String(name || 'playlist').replace(/[<>:"/\\|?*]/g, '_').trim() || 'playlist';
}

export function PlaylistProvider({ children }) {
  const [playlists, setPlaylists] = useState(() => Storage.getLocalPlaylists());
  const { showToast } = useToast();
  const { t } = useSettings();

  useEffect(() => {
    Storage.saveLocalPlaylists(playlists);
  }, [playlists]);

  const refreshPlaylists = useCallback(() => {
    setPlaylists(Storage.getLocalPlaylists());
  }, []);

  const createPlaylist = useCallback((name, description = '', initialTracks = null) => {
    const cleanName = String(name || '').trim() || t('playlists.new');
    const items = Array.isArray(initialTracks)
      ? initialTracks.map(track => ({ trackId: track.id, addedAt: Date.now(), snapshot: compactTrack(track) })).filter(i => i.trackId)
      : [];
    const playlist = {
      id: makePlaylistId(),
      name: cleanName,
      description: String(description || '').trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      items,
    };
    setPlaylists(prev => [playlist, ...prev]);
    showToast(t('playlists.created'), 'success');
    return playlist;
  }, [showToast, t]);

  const updatePlaylist = useCallback((id, patch) => {
    let changed = false;
    setPlaylists(prev => prev.map(pl => {
      if (pl.id !== id) return pl;
      changed = true;
      return {
        ...pl,
        ...(patch.name !== undefined ? { name: String(patch.name).trim() || pl.name } : {}),
        ...(patch.description !== undefined ? { description: String(patch.description).trim() } : {}),
        updatedAt: Date.now(),
      };
    }));
    if (changed) showToast(t('playlists.renamed'), 'success');
    return changed;
  }, [showToast, t]);

  const deletePlaylist = useCallback((id) => {
    setPlaylists(prev => prev.filter(pl => pl.id !== id));
    showToast(t('playlists.deleted'), 'info');
  }, [showToast, t]);

  const addTracksToPlaylist = useCallback((id, tracks) => {
    const list = (Array.isArray(tracks) ? tracks : [tracks]).filter(Boolean);
    if (list.length === 0) return { added: 0, skipped: 0 };
    let added = 0;
    let skipped = 0;
    setPlaylists(prev => prev.map(pl => {
      if (pl.id !== id) return pl;
      const existingIds = new Set((pl.items || []).map(item => item.trackId));
      const newItems = [];
      for (const track of list) {
        if (!track?.id || existingIds.has(track.id)) { skipped++; continue; }
        existingIds.add(track.id);
        newItems.push({ trackId: track.id, addedAt: Date.now(), snapshot: compactTrack(track) });
        added++;
      }
      if (newItems.length === 0) return pl;
      return { ...pl, items: [...(pl.items || []), ...newItems], updatedAt: Date.now() };
    }));
    if (added > 0) showToast(`${t('picker.added')} (${added})`, 'success');
    else if (skipped > 0) showToast(t('picker.duplicate'), 'info');
    return { added, skipped };
  }, [showToast, t]);

  const removeTrackFromPlaylist = useCallback((id, trackId) => {
    setPlaylists(prev => prev.map(pl => {
      if (pl.id !== id) return pl;
      return { ...pl, items: (pl.items || []).filter(item => item.trackId !== trackId), updatedAt: Date.now() };
    }));
  }, []);

  const removeTrackFromPlaylistAt = useCallback((id, index) => {
    setPlaylists(prev => prev.map(pl => {
      if (pl.id !== id) return pl;
      const items = [...(pl.items || [])];
      if (index < 0 || index >= items.length) return pl;
      items.splice(index, 1);
      return { ...pl, items, updatedAt: Date.now() };
    }));
  }, []);

  const reorderPlaylistTracks = useCallback((id, fromIndex, toIndex) => {
    if (fromIndex === toIndex) return;
    setPlaylists(prev => prev.map(pl => {
      if (pl.id !== id) return pl;
      const items = [...(pl.items || [])];
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) return pl;
      const [moved] = items.splice(fromIndex, 1);
      items.splice(toIndex, 0, moved);
      return { ...pl, items, updatedAt: Date.now() };
    }));
  }, []);

  const getPlaylistTracks = useCallback((playlist, liveTracks = []) => {
    if (!playlist) return [];
    const liveMap = new Map();
    for (const t of liveTracks || []) {
      if (t?.id && !liveMap.has(t.id)) liveMap.set(t.id, t);
    }
    const result = [];
    for (const item of playlist.items || []) {
      const live = liveMap.get(item.trackId);
      if (live) {
        result.push(live);
      } else if (item.snapshot) {
        result.push(item.snapshot);
      }
    }
    return result;
  }, []);

  const importM3UContent = useCallback(async (content, fileName, liveTracks = []) => {
    const entries = parseM3U(content);
    if (entries.length === 0) {
      showToast(t('playlists.importError'), 'error');
      return null;
    }
    let workingTracks = [...(liveTracks || [])];
    let { matched, unmatched } = matchM3UEntries(entries, workingTracks);

    // Try resolving unmatched local paths directly via Electron
    if (unmatched.length > 0 && window.electronAPI?.resolveLocalPaths) {
      const candidatePaths = [];
      for (const entry of unmatched) {
        if (/^https?:\/\//i.test(entry.path)) continue;
        candidatePaths.push(entry.path);
      }
      if (candidatePaths.length > 0) {
        try {
          const res = await window.electronAPI.resolveLocalPaths(candidatePaths.slice(0, 500));
          const resolved = Array.isArray(res?.tracks) ? res.tracks : [];
          if (resolved.length > 0) {
            const existingIds = new Set(workingTracks.map(t => t.id));
            const fresh = resolved.filter(t => t && t.id && !existingIds.has(t.id));
            workingTracks = [...workingTracks, ...fresh];
            const retry = matchM3UEntries(unmatched, workingTracks);
            matched = [...matched, ...retry.matched];
            unmatched = retry.unmatched;
          }
        } catch {}
      }
    }

    // Preserve M3U order
    const ordered = [];
    const seen = new Set();
    for (const m of matched) {
      if (!m.track?.id || seen.has(m.track.id)) continue;
      seen.add(m.track.id);
      ordered.push(m.track);
    }
    const baseName = String(fileName || 'M3U').replace(/\.(m3u8?|M3U8?)$/i, '').trim() || 'M3U';
    const playlist = createPlaylist(baseName, '', ordered);
    if (unmatched.length > 0) {
      showToast(`${t('playlists.imported')}: ${ordered.length} • ${unmatched.length} ${t('playlists.importedUnmatched')}`, ordered.length > 0 ? 'info' : 'error');
    } else {
      showToast(`${t('playlists.imported')} (${ordered.length})`, 'success');
    }
    return { playlist, matchedCount: ordered.length, unmatchedCount: unmatched.length };
  }, [createPlaylist, showToast, t]);

  const importM3UFromDialog = useCallback(async (liveTracks = []) => {
    try {
      if (window.electronAPI?.openTextFile) {
        const res = await window.electronAPI.openTextFile([{ name: 'Çalma Listesi', extensions: ['m3u', 'm3u8'] }]);
        if (!res?.success) return null;
        return await importM3UContent(res.content, res.name, liveTracks);
      }
      // Browser fallback
      const content = await new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.m3u,.m3u8,audio/x-mpegurl';
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file) return resolve(null);
          const reader = new FileReader();
          reader.onload = () => resolve({ content: String(reader.result || ''), name: file.name });
          reader.onerror = () => reject(new Error('Dosya okunamadı'));
          reader.readAsText(file);
        };
        input.click();
      });
      if (!content) return null;
      return await importM3UContent(content.content, content.name, liveTracks);
    } catch (e) {
      showToast(`${t('playlists.importError')}: ${e.message}`, 'error');
      return null;
    }
  }, [importM3UContent, showToast, t]);

  const exportM3U = useCallback(async (playlist, liveTracks = []) => {
    if (!playlist) return null;
    try {
      const tracks = getPlaylistTracks(playlist, liveTracks);
      if (tracks.length === 0) {
        showToast(t('playlists.exportError'), 'error');
        return null;
      }
      const items = tracks.map(track => ({
        track,
        location: track.localPath || track.streamUrl || '',
      }));
      const content = generateM3U(playlist.name, items);
      const suggestedName = `${sanitizeFilename(playlist.name)}.m3u8`;
      if (window.electronAPI?.saveTextFile) {
        const res = await window.electronAPI.saveTextFile(suggestedName, content, [
          { name: 'M3U8 Çalma Listesi', extensions: ['m3u8'] },
          { name: 'M3U Çalma Listesi', extensions: ['m3u'] },
        ]);
        if (!res?.success) {
          if (!res?.canceled) showToast(`${t('playlists.exportError')}${res?.error ? `: ${res.error}` : ''}`, 'error');
          return res;
        }
        showToast(t('playlists.exported'), 'success');
        return res;
      }
      const blob = new Blob([content], { type: 'audio/x-mpegurl;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = suggestedName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      showToast(t('playlists.exported'), 'success');
      return { success: true };
    } catch (e) {
      showToast(`${t('playlists.exportError')}: ${e.message}`, 'error');
      return null;
    }
  }, [getPlaylistTracks, showToast, t]);

  const uniqueTrackHash = useMemo(() => hashString, []);

  const value = useMemo(() => ({
    playlists,
    refreshPlaylists,
    createPlaylist,
    updatePlaylist,
    deletePlaylist,
    addTracksToPlaylist,
    removeTrackFromPlaylist,
    removeTrackFromPlaylistAt,
    reorderPlaylistTracks,
    getPlaylistTracks,
    importM3UContent,
    importM3UFromDialog,
    exportM3U,
  }), [
    playlists, refreshPlaylists, createPlaylist, updatePlaylist, deletePlaylist,
    addTracksToPlaylist, removeTrackFromPlaylist, removeTrackFromPlaylistAt, reorderPlaylistTracks,
    getPlaylistTracks, importM3UContent, importM3UFromDialog, exportM3U,
  ]);

  return <PlaylistContext.Provider value={value}>{children}</PlaylistContext.Provider>;
}

export function usePlaylists() {
  const ctx = useContext(PlaylistContext);
  if (!ctx) throw new Error('usePlaylists must be used within PlaylistProvider');
  return ctx;
}

export { normalizeText };
