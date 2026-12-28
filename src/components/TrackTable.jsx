import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  Play, Pause, Heart, Clock, Download, Check, Loader2, MoreHorizontal, ListPlus, ListEnd,
  FolderOpen, Tags, FileAudio, Trash2, CheckSquare, Square, ListX, Pencil, Disc3
} from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { formatTime, isLocalTrack as checkLocalTrack, isLiveTrack, isOnlineTrack } from '../services/trackUtils';
import { emitAppEvent, APP_EVENTS } from '../services/events';

const ROW_HEIGHT = 56;
const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100';

export default function TrackTable({
  tracks = [],
  showCover = true,
  showAlbum = true,
  onSelectArtist,
  onSelectAlbum,
  onRemoveFromPlaylist,
  removeLabel,
}) {
  const {
    currentTrack,
    isPlaying,
    playTrack,
    togglePlay,
    favorites,
    toggleFavorite,
    offlineTracks,
    downloadingIds,
    downloadTrack,
    deleteOffline,
    addToQueue,
    playNext,
  } = usePlayer();
  const { t } = useSettings();

  const [selected, setSelected] = useState(() => new Set());
  const [menu, setMenu] = useState(null); // { x, y, track }
  const [scrollTop, setScrollTop] = useState(0);
  const viewportRef = useRef(null);

  const safeTracks = Array.isArray(tracks) ? tracks : [];

  // Prune stale selections when list changes
  const trackIdsKey = useMemo(() => safeTracks.map(x => x?.id).join('|'), [safeTracks]);
  useEffect(() => {
    setSelected(prev => {
      if (prev.size === 0) return prev;
      const ids = new Set(safeTracks.map(x => x?.id));
      let changed = false;
      const next = new Set();
      for (const id of prev) {
        if (ids.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : prev;
    });
    setScrollTop(0);
    if (viewportRef.current) viewportRef.current.scrollTop = 0;
  }, [trackIdsKey]);

  // Close context menu on outside click / escape
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e) => { if (e.key === 'Escape') setMenu(null); };
    const id = setTimeout(() => {
      window.addEventListener('mousedown', close);
      window.addEventListener('scroll', close, true);
      window.addEventListener('keydown', onKey);
    }, 0);
    return () => {
      clearTimeout(id);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const viewportHeight = useMemo(() => {
    const rows = Math.max(1, Math.min(safeTracks.length, 8));
    return Math.min(560, Math.max(ROW_HEIGHT * rows + 6, 120));
  }, [safeTracks.length]);

  const totalHeight = safeTracks.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 5);
  const endIndex = Math.min(safeTracks.length, Math.ceil((scrollTop + viewportHeight) / ROW_HEIGHT) + 5);
  const visibleRows = [];
  for (let i = startIndex; i < endIndex; i++) {
    visibleRows.push({ track: safeTracks[i], idx: i });
  }

  const selectedTracks = useMemo(
    () => safeTracks.filter(tr => tr?.id && selected.has(tr.id)),
    [safeTracks, selected]
  );

  const allSelected = safeTracks.length > 0 && selected.size === safeTracks.length;

  const toggleSelect = useCallback((id) => {
    if (!id) return;
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleSelectAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(safeTracks.map(tr => tr?.id).filter(Boolean)));
  };

  const openMenu = (e, track) => {
    e.preventDefault();
    e.stopPropagation();
    const x = Math.max(8, Math.min(e.clientX, window.innerWidth - 244));
    const y = Math.max(8, Math.min(e.clientY, window.innerHeight - 420));
    setMenu({ x, y, track });
  };

  const getTargets = (track) => {
    if (selectedTracks.length > 0 && selected.has(track.id)) return selectedTracks;
    return [track];
  };

  const handlePlayRow = (track, idx) => {
    if (!track) return;
    if (track.unsupported) {
      emitAppEvent(APP_EVENTS.CONVERT_TRACK, { tracks: [track] });
      return;
    }
    if (currentTrack?.id === track.id) {
      togglePlay();
    } else {
      playTrack(track, safeTracks, idx);
    }
  };

  const handleAddToPlaylist = (targets) => {
    emitAppEvent(APP_EVENTS.ADD_TO_PLAYLIST, { tracks: targets });
  };

  const handleEditTags = (targets) => {
    emitAppEvent(APP_EVENTS.EDIT_TAGS, { tracks: targets });
  };

  const handleConvert = (targets) => {
    emitAppEvent(APP_EVENTS.CONVERT_TRACK, { tracks: targets });
  };

  const handleRename = (targets) => {
    const localTargets = targets.filter(checkLocalTrack);
    if (localTargets.length > 0) emitAppEvent(APP_EVENTS.RENAME_FILES, { tracks: localTargets });
  };

  const handleBulkPlay = () => {
    if (selectedTracks.length === 0) return;
    if (selectedTracks[0].unsupported) {
      handleConvert(selectedTracks);
      return;
    }
    playTrack(selectedTracks[0], selectedTracks, 0);
  };

  if (safeTracks.length === 0) {
    return (
      <div className="track-empty">
        <Disc3 size={34} style={{ opacity: 0.3, marginBottom: 10 }} />
        <div>{t('track.noTracks')}</div>
      </div>
    );
  }

  const columnClass = showAlbum ? 'cols-album' : 'cols-noalbum';
  const menuTrack = menu?.track;
  const menuTargets = menuTrack ? getTargets(menuTrack) : [];
  const menuTrackLocal = menuTrack ? checkLocalTrack(menuTrack) : false;
  const menuLocalTargets = menuTargets.filter(checkLocalTrack);
  const menuTrackLive = menuTrack ? isLiveTrack(menuTrack) : false;
  const menuTrackOnline = menuTrack ? isOnlineTrack(menuTrack) : false;
  const menuHasLive = menuTargets.some(isLiveTrack);

  const selectionHasLive = selectedTracks.some(isLiveTrack);

  return (
    <div className="vt-wrap">
      {selected.size > 0 && (
        <div className="bulk-bar">
          <span className="bulk-count"><CheckSquare size={15} /> {selected.size} {t('track.selected')}</span>
          <div className="bulk-actions">
            <button className="bulk-btn" onClick={handleBulkPlay}><Play size={13} /> {t('track.playSelected')}</button>
            {!selectionHasLive && (
              <>
                <button className="bulk-btn" onClick={() => { addToQueue(selectedTracks); setSelected(new Set()); }}><ListPlus size={13} /> {t('track.addSelectedToQueue')}</button>
                <button className="bulk-btn" onClick={() => handleAddToPlaylist(selectedTracks)}><ListMusicIcon /> {t('track.addSelectedToPlaylist')}</button>
                <button className="bulk-btn" onClick={() => handleEditTags(selectedTracks)}><Tags size={13} /> {t('track.editSelectedTags')}</button>
                {selectedTracks.some(checkLocalTrack) && (
                  <button className="bulk-btn" onClick={() => handleRename(selectedTracks)}><Pencil size={13} /> {t('track.renameFiles')}</button>
                )}
                {selectedTracks.some(tr => tr.unsupported) && (
                  <button className="bulk-btn" onClick={() => handleConvert(selectedTracks)}><FileAudio size={13} /> {t('track.convert')}</button>
                )}
              </>
            )}
            <button className="bulk-btn ghost" onClick={() => setSelected(new Set())}><ListX size={13} /> {t('track.clearSelection')}</button>
          </div>
        </div>
      )}

      <div className={`vt-header ${columnClass}`}>
        <div className="vt-cell center">
          <button className="select-check" onClick={toggleSelectAll} title={allSelected ? t('track.deselectAll') : t('track.selectAll')}>
            {allSelected ? <CheckSquare size={15} /> : <Square size={15} />}
          </button>
        </div>
        <div className="vt-cell center">#</div>
        <div className="vt-cell">{t('track.title')}</div>
        {showAlbum && <div className="vt-cell">{t('track.album')}</div>}
        <div className="vt-cell right">{t('track.actions')}</div>
        <div className="vt-cell right"><Clock size={14} style={{ verticalAlign: 'middle' }} /></div>
      </div>

      <div
        className="vt-viewport"
        ref={viewportRef}
        style={{ height: `${viewportHeight}px` }}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
      >
        <div className="vt-spacer" style={{ height: `${totalHeight}px` }}>
          {visibleRows.map(({ track, idx }) => {
            if (!track) return null;
            const isCurrent = currentTrack?.id === track.id;
            const isFav = favorites.includes(track.id);
            const isDownloaded = offlineTracks.some(x => x.id === track.id);
            const isDownloading = downloadingIds.has(track.id);
            const isLocalTrack = checkLocalTrack(track);
            const isLive = isLiveTrack(track);
            const isOnline = isOnlineTrack(track);
            const isSelected = selected.has(track.id);

            return (
              <div
                key={`${track.id}-${idx}`}
                className={`vt-row ${columnClass} ${isCurrent ? 'active' : ''} ${isSelected ? 'selected' : ''} ${track.unsupported ? 'unsupported' : ''}`}
                style={{ top: `${idx * ROW_HEIGHT}px`, height: `${ROW_HEIGHT}px` }}
                onDoubleClick={() => handlePlayRow(track, idx)}
                onContextMenu={(e) => openMenu(e, track)}
                onClick={(e) => {
                  if (e.ctrlKey || e.metaKey) toggleSelect(track.id);
                }}
              >
                <div className="vt-cell center" onClick={(e) => e.stopPropagation()}>
                  <button className="select-check" onClick={() => toggleSelect(track.id)} title={isSelected ? t('track.deselectAll') : t('track.selectAll')}>
                    {isSelected ? <CheckSquare size={15} color="var(--color-primary)" /> : <Square size={15} />}
                  </button>
                </div>

                <div className="vt-cell center vt-index-cell" onClick={() => handlePlayRow(track, idx)}>
                  <span className="track-num">{idx + 1}</span>
                  <span className={`track-play-icon ${isCurrent ? 'visible' : ''}`}>
                    {track.unsupported
                      ? <FileAudio size={14} />
                      : isCurrent && isPlaying
                        ? <Pause size={14} fill="currentColor" />
                        : <Play size={14} fill="currentColor" />}
                  </span>
                </div>

                <div className="vt-cell vt-title-cell">
                  {showCover && (
                    <img src={track.imageUrl || DEFAULT_COVER} alt="" className="track-thumb" loading="lazy" />
                  )}
                  <div className="track-meta">
                    <span
                      className="track-title"
                      title={track.title}
                      onClick={() => handlePlayRow(track, idx)}
                    >
                      {track.title}
                      {track.hasCue && <span className="mini-badge">CUE</span>}
                      {track.unsupported && <span className="mini-badge warn">{t('local.unsupported')}</span>}
                    </span>
                    <span
                      className="track-artist"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onSelectArtist) onSelectArtist(track.artistId || track.artist);
                      }}
                    >
                      {track.artist}
                      {track.year ? ` • ${track.year}` : ''}
                    </span>
                  </div>
                </div>

                {showAlbum && (
                  <div
                    className="vt-cell track-album"
                    title={track.album}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!onSelectAlbum || !track.album) return;
                      if (track.isLocal) {
                        onSelectAlbum({
                          id: track.albumId || null,
                          name: track.album,
                          artist: track.albumArtist || track.artist || '',
                          year: track.year || '',
                          imageUrl: track.imageUrl || null,
                          isLocal: true,
                        });
                      } else {
                        onSelectAlbum(track.albumId || track.album);
                      }
                    }}
                  >
                    {track.album}
                    {track.discNumber > 1 ? ` • D${track.discNumber}` : ''}
                  </div>
                )}

                <div className="vt-cell right">
                  <div className="vt-actions">
                    {!isLocalTrack && !isLive && (
                      <button
                        className="action-icon-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isDownloaded) deleteOffline(track.id);
                          else downloadTrack(track);
                        }}
                        title={isDownloaded ? t('player.downloaded') : t('player.download')}
                      >
                        {isDownloading
                          ? <Loader2 size={15} className="spin" />
                          : isDownloaded
                            ? <Check size={15} color="var(--color-primary)" />
                            : <Download size={15} />}
                      </button>
                    )}
                    {!isOnline && (
                      <button
                        className={`action-icon-btn ${isFav ? 'active' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleFavorite(track);
                        }}
                        title={isFav ? t('player.favoriteRemove') : t('player.favoriteAdd')}
                      >
                        <Heart size={15} fill={isFav ? 'var(--color-primary)' : 'none'} />
                      </button>
                    )}
                    <button
                      className="action-icon-btn"
                      onClick={(e) => openMenu(e, track)}
                      title={t('track.actions')}
                    >
                      <MoreHorizontal size={17} />
                    </button>
                  </div>
                </div>

                <div className="vt-cell right track-duration">
                  {isLive ? <span className="live-badge">{t('radio.live')}</span> : formatTime(track.duration)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {menu && menuTrack && (
        <div
          className="context-menu"
          style={{ left: menu.x, top: menu.y }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          {menuTargets.length <= 1 && (
            <button className="context-item" onClick={() => { setMenu(null); handlePlayRow(menuTrack, safeTracks.findIndex(x => x.id === menuTrack.id)); }}>
              <Play size={15} /> {currentTrack?.id === menuTrack.id && isPlaying ? t('common.pause') : t('common.play')}
            </button>
          )}
          {!menuHasLive && (
            <button className="context-item" onClick={() => { setMenu(null); addToQueue(menuTargets); }}>
              <ListPlus size={15} /> {t('track.addToQueue')}{menuTargets.length > 1 ? ` (${menuTargets.length})` : ''}
            </button>
          )}
          {!menuHasLive && (
            <button className="context-item" onClick={() => { setMenu(null); playNext(menuTargets); }}>
              <ListEnd size={15} /> {t('track.playNext')}
            </button>
          )}
          {!menuHasLive && (
            <button className="context-item" onClick={() => { setMenu(null); handleAddToPlaylist(menuTargets); }}>
              <ListMusicIcon /> {t('track.addToPlaylist')}
            </button>
          )}
          {!menuTrackLive && !menuTrackOnline && menuTargets.length <= 1 && (
            <button className="context-item" onClick={() => { setMenu(null); toggleFavorite(menuTrack); }}>
              <Heart size={15} /> {favorites.includes(menuTrack.id) ? t('track.unfavorite') : t('track.favorite')}
            </button>
          )}
          {(menuLocalTargets.length > 0 || menuTrackLocal) && <div className="context-sep" />}
          {menuTrackLocal && menuTargets.length <= 1 && window.electronAPI?.showInFolder && (
            <button className="context-item" onClick={() => { setMenu(null); window.electronAPI.showInFolder(menuTrack.localPath); }}>
              <FolderOpen size={15} /> {t('track.showInFolder')}
            </button>
          )}
          {menuLocalTargets.length > 0 && (
            <button className="context-item" onClick={() => { setMenu(null); handleEditTags(menuTargets); }}>
              <Tags size={15} /> {t('track.editTags')}
            </button>
          )}
          {menuLocalTargets.length > 0 && (
            <button className="context-item" onClick={() => { setMenu(null); handleConvert(menuLocalTargets); }}>
              <FileAudio size={15} /> {t('track.convert')}
            </button>
          )}
          {menuLocalTargets.length > 0 && (
            <button className="context-item" onClick={() => { setMenu(null); handleRename(menuLocalTargets); }}>
              <Pencil size={15} /> {t('track.renameFiles')}
            </button>
          )}
          {onRemoveFromPlaylist && (
            <>
              <div className="context-sep" />
              <button className="context-item danger" onClick={() => {
                setMenu(null);
                const track = menuTrack;
                const queueTargets = menuTargets.length > 1 ? menuTargets : [track];
                for (const target of queueTargets) onRemoveFromPlaylist(target);
              }}>
                <Trash2 size={15} /> {removeLabel || t('track.removeFromPlaylist')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function ListMusicIcon() {
  return <ListPlus size={15} style={{ transform: 'rotate(180deg)' }} />;
}
