import React, { useMemo, useState } from 'react';
import {
  Play, Pause, ListMusic, Download, Trash2, Pencil, Check, X, GripVertical,
  Clock, AlertCircle, Loader2, Music2
} from 'lucide-react';
import { usePlaylists } from '../context/PlaylistContext';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { formatTime, hashString, isLocalTrack } from '../services/trackUtils';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100';

export default function LocalPlaylistView({
  playlistId,
  libraryData,
  localTracks = [],
  onSelectArtist,
  onSelectAlbum,
  onNavigate,
}) {
  const {
    playlists,
    updatePlaylist,
    deletePlaylist,
    removeTrackFromPlaylistAt,
    reorderPlaylistTracks,
    exportM3U,
  } = usePlaylists();
  const { offlineTracks, playTrack, currentTrack, isPlaying, togglePlay } = usePlayer();
  const { t } = useSettings();
  const { showToast } = useToast();

  const playlist = playlists.find(p => p.id === playlistId) || null;
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [dragIndex, setDragIndex] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [exporting, setExporting] = useState(false);

  const liveTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...(libraryData.tracks || []), ...localTracks, ...offlineTracks]) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [libraryData.tracks, localTracks, offlineTracks]);

  const liveMap = useMemo(() => {
    const m = new Map();
    for (const tr of liveTracks) if (!m.has(tr.id)) m.set(tr.id, tr);
    return m;
  }, [liveTracks]);

  const rows = useMemo(() => {
    return (playlist?.items || []).map((item, index) => {
      const live = liveMap.get(item.trackId);
      const track = live || item.snapshot || null;
      return { item, index, track, missing: !live };
    });
  }, [playlist, liveMap]);

  if (!playlist) {
    return (
      <div className="view-content">
        <div className="empty-panel">
          <AlertCircle size={34} style={{ opacity: 0.4 }} />
          <div className="empty-panel-title">{t('playlists.notFound')}</div>
          <button className="btn-primary btn-inline" onClick={() => onNavigate?.('playlists')}>
            {t('playlists.title')}
          </button>
        </div>
      </div>
    );
  }

  const hue = parseInt(hashString(playlist.id).slice(-4), 36) % 360;
  const playableTracks = rows.filter(r => r.track && !r.track.unsupported).map(r => r.track);
  const missingCount = rows.filter(r => r.missing).length;
  const totalDuration = playableTracks.reduce((sum, tr) => sum + (Number(tr.duration) || 0), 0);
  const isThisPlaying = isPlaying && currentTrack && playableTracks.some(tr => tr.id === currentTrack.id);

  const handlePlayAll = () => {
    if (playableTracks.length === 0) {
      showToast(t('playlists.noTracks'), 'info');
      return;
    }
    if (isThisPlaying) togglePlay();
    else playTrack(playableTracks[0], playableTracks, 0);
  };

  const handlePlayRow = (row, playIdx) => {
    const tr = row.track;
    if (!tr) return;
    if (tr.unsupported) return;
    if (currentTrack?.id === tr.id) {
      togglePlay();
      return;
    }
    playTrack(tr, playableTracks, Math.max(0, playIdx));
  };

  const startEdit = () => {
    setEditName(playlist.name || '');
    setEditDesc(playlist.description || '');
    setEditing(true);
  };

  const saveEdit = () => {
    updatePlaylist(playlist.id, { name: editName, description: editDesc });
    setEditing(false);
  };

  const handleDelete = () => {
    if (!window.confirm(`${t('playlists.deleteConfirm')}\n\n${playlist.name}`)) return;
    deletePlaylist(playlist.id);
    onNavigate?.('playlists');
  };

  const handleExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportM3U(playlist, liveTracks);
    } finally {
      setExporting(false);
    }
  };

  const handleDrop = (targetIndex) => {
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOver(null);
      return;
    }
    reorderPlaylistTracks(playlist.id, dragIndex, targetIndex);
    setDragIndex(null);
    setDragOver(null);
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <div
          className="detail-cover playlist-cover"
          style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 30%), hsl(${(hue + 70) % 360} 50% 14%))` }}
        >
          <ListMusic size={78} style={{ color: 'rgba(255,255,255,0.86)' }} />
        </div>
        <div className="detail-info" style={{ flex: 1 }}>
          <span className="detail-type">{t('playlists.local')}</span>
          {editing ? (
            <div className="pl-edit-form">
              <input
                className="form-input"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                placeholder={t('playlists.namePlaceholder')}
                autoFocus
              />
              <input
                className="form-input"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                placeholder={t('playlists.descriptionPlaceholder')}
              />
              <div className="pl-edit-actions">
                <button className="btn-primary btn-inline" onClick={saveEdit} disabled={!editName.trim()}>
                  <Check size={15} /> {t('common.save')}
                </button>
                <button className="btn-secondary btn-inline" onClick={() => setEditing(false)}>
                  <X size={15} /> {t('common.cancel')}
                </button>
              </div>
            </div>
          ) : (
            <>
              <h1 className="detail-title">{playlist.name}</h1>
              {playlist.description && (
                <p className="pl-desc">{playlist.description}</p>
              )}
              <div className="detail-meta">
                <span>Muse</span>
                <span className="dot">•</span>
                <span>{rows.length} {t('playlists.tracksCount')}</span>
                {totalDuration > 0 && (
                  <>
                    <span className="dot">•</span>
                    <span>{formatTime(totalDuration)}</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <div className="action-bar">
        <div className="action-bar-left">
          <button
            className="action-play-btn"
            onClick={handlePlayAll}
            title={isThisPlaying ? t('common.pause') : t('common.play')}
          >
            {isThisPlaying ? (
              <Pause size={26} fill="#000" />
            ) : (
              <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
            )}
          </button>
          {!editing && (
            <>
              <button className="tag-btn" onClick={startEdit}>
                <Pencil size={13} /> {t('common.edit')}
              </button>
              <button className="tag-btn" onClick={handleExport} disabled={exporting}>
                {exporting ? <Loader2 size={13} className="spin" /> : <Download size={13} />} {t('playlists.exportM3U')}
              </button>
              <button className="tag-btn danger" onClick={handleDelete}>
                <Trash2 size={13} /> {t('common.delete')}
              </button>
            </>
          )}
        </div>
        {rows.length > 1 && !editing && (
          <span className="sort-hint"><GripVertical size={13} /> {t('playlists.reorderHint')}</span>
        )}
      </div>

      {missingCount > 0 && (
        <div className="info-note warn">
          <AlertCircle size={14} />
          <span>{t('playlists.missingTracks')} ({missingCount})</span>
        </div>
      )}

      {rows.length === 0 ? (
        <div className="empty-panel">
          <Music2 size={36} style={{ opacity: 0.35 }} />
          <div className="empty-panel-title">{t('playlists.noTracks')}</div>
          <div className="empty-panel-sub">{t('playlists.emptyHint')}</div>
        </div>
      ) : (
        <div className="pl-list">
          <div className="pl-row pl-head">
            <span />
            <span>#</span>
            <span>{t('track.title')}</span>
            <span className="pl-col-album">{t('track.album')}</span>
            <span className="pl-col-dur"><Clock size={13} /></span>
            <span />
          </div>
          {rows.map((row, i) => {
            const tr = row.track;
            const isCurrent = tr && currentTrack?.id === tr.id;
            const playIdx = tr ? playableTracks.findIndex(x => x.id === tr.id) : -1;
            return (
              <div
                key={`${row.item.trackId}-${row.index}`}
                className={`pl-row ${isCurrent ? 'active' : ''} ${dragOver === row.index ? 'drag-over' : ''} ${dragIndex === row.index ? 'dragging' : ''} ${row.missing ? 'missing' : ''}`}
                draggable={!editing}
                onDragStart={(e) => {
                  setDragIndex(row.index);
                  e.dataTransfer.effectAllowed = 'move';
                  try { e.dataTransfer.setData('text/plain', String(row.index)); } catch {}
                }}
                onDragOver={(e) => {
                  if (dragIndex === null) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOver !== row.index) setDragOver(row.index);
                }}
                onDragLeave={() => { if (dragOver === row.index) setDragOver(null); }}
                onDrop={(e) => { e.preventDefault(); handleDrop(row.index); }}
                onDragEnd={() => { setDragIndex(null); setDragOver(null); }}
              >
                <span className="pl-drag" title={t('queue.dropHint')}><GripVertical size={15} /></span>
                <span
                  className="pl-index"
                  onClick={() => playIdx >= 0 && handlePlayRow(row, playIdx)}
                >
                  <span className="pl-num">{i + 1}</span>
                  {playIdx >= 0 && (
                    <span className="pl-play">
                      {isCurrent && isPlaying
                        ? <Pause size={14} fill="currentColor" />
                        : <Play size={14} fill="currentColor" />}
                    </span>
                  )}
                </span>
                <div className="pl-title-cell" onClick={() => playIdx >= 0 && handlePlayRow(row, playIdx)}>
                  <img src={tr?.imageUrl || DEFAULT_COVER} alt="" className="track-thumb" />
                  <div className="track-meta">
                    <span className="track-title" title={tr?.title || row.item.trackId}>
                      {tr?.title || row.item.trackId || '—'}
                      {row.missing && <span className="mini-badge warn">{t('playlists.missing')}</span>}
                      {tr?.unsupported && <span className="mini-badge warn">{t('local.unsupported')}</span>}
                      {tr?.hasCue && <span className="mini-badge">CUE</span>}
                    </span>
                    <span
                      className="track-artist"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!tr?.artist) return;
                        if (onSelectArtist) onSelectArtist(tr.artistId || tr.artist);
                      }}
                    >
                      {tr?.artist || t('common.unknownArtist')}
                      {tr?.year ? ` • ${tr.year}` : ''}
                    </span>
                  </div>
                </div>
                <span
                  className="pl-col-album track-album"
                  title={tr?.album || ''}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!tr?.album || !onSelectAlbum) return;
                    if (isLocalTrack(tr)) {
                      onSelectAlbum({
                        id: tr.albumId || null,
                        name: tr.album,
                        artist: tr.albumArtist || tr.artist || '',
                        year: tr.year || '',
                        imageUrl: tr.imageUrl || null,
                        isLocal: true,
                      });
                    } else {
                      onSelectAlbum(tr.albumId || tr.album);
                    }
                  }}
                >
                  {tr?.album || '—'}
                </span>
                <span className="pl-col-dur">{tr ? formatTime(tr.duration) : '—'}</span>
                <button
                  className="action-icon-btn pl-remove"
                  title={t('playlists.removeTrack')}
                  onClick={(e) => { e.stopPropagation(); removeTrackFromPlaylistAt(playlist.id, row.index); }}
                >
                  <X size={16} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
