import React, { useMemo, useState } from 'react';
import {
  ListMusic, Plus, Upload, Play, Trash2, Download, Heart, History, BarChart3,
  Sparkles, Disc3, Calendar, X, Loader2, Music2
} from 'lucide-react';
import { usePlaylists } from '../context/PlaylistContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { usePlayer } from '../context/PlayerContext';
import { hashString } from '../services/trackUtils';

const SMART_CARDS = [
  { type: 'liked', icon: Heart, gradient: 'linear-gradient(135deg, #450af5, #8e8ee5 55%, #c4efd9)' },
  { type: 'recent', icon: History, gradient: 'linear-gradient(135deg, #0f766e, #14b8a6 60%, #99f6e4)' },
  { type: 'mostPlayed', icon: BarChart3, gradient: 'linear-gradient(135deg, #b45309, #f59e0b 60%, #fde68a)' },
  { type: 'recentlyAdded', icon: Sparkles, gradient: 'linear-gradient(135deg, #6d28d9, #a855f7 60%, #e9d5ff)' },
  { type: 'byGenre', icon: Disc3, gradient: 'linear-gradient(135deg, #be123c, #f43f5e 60%, #fecdd3)' },
  { type: 'byYear', icon: Calendar, gradient: 'linear-gradient(135deg, #1d4ed8, #3b82f6 60%, #bfdbfe)' },
];

function hueFor(id) {
  const h = parseInt(hashString(id).slice(-4), 36);
  return Number.isFinite(h) ? h % 360 : 140;
}

export default function PlaylistsView({
  libraryData,
  localTracks = [],
  onSelectLocalPlaylist,
  onSelectSmart,
  onSelectPlaylist,
}) {
  const {
    playlists,
    createPlaylist,
    deletePlaylist,
    importM3UFromDialog,
    exportM3U,
    getPlaylistTracks,
  } = usePlaylists();
  const { offlineTracks, playTrack } = usePlayer();
  const { t } = useSettings();
  const { showToast } = useToast();

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [importing, setImporting] = useState(false);
  const [busyExportId, setBusyExportId] = useState(null);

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

  const serverPlaylists = libraryData.playlists || [];

  const handleCreate = (e) => {
    e?.preventDefault?.();
    if (!newName.trim()) return;
    const created = createPlaylist(newName, newDesc, null);
    setNewName('');
    setNewDesc('');
    setCreating(false);
    if (created) onSelectLocalPlaylist?.(created);
  };

  const handleImport = async () => {
    if (importing) return;
    setImporting(true);
    try {
      await importM3UFromDialog(liveTracks);
    } finally {
      setImporting(false);
    }
  };

  const handlePlay = (e, pl) => {
    e.stopPropagation();
    const tracks = getPlaylistTracks(pl, liveTracks).filter(tr => tr && !tr.unsupported && (tr.streamUrl || tr.localPath));
    if (tracks.length === 0) {
      showToast(t('playlists.noTracks'), 'info');
      return;
    }
    playTrack(tracks[0], tracks, 0);
  };

  const handleExport = async (e, pl) => {
    e.stopPropagation();
    if (busyExportId) return;
    setBusyExportId(pl.id);
    try {
      await exportM3U(pl, liveTracks);
    } finally {
      setBusyExportId(null);
    }
  };

  const handleDelete = (e, pl) => {
    e.stopPropagation();
    if (window.confirm(`${t('playlists.deleteConfirm')}\n\n${pl.name}`)) deletePlaylist(pl.id);
  };

  return (
    <div className="view-content">
      <div className="page-head">
        <div>
          <h1 className="hero-greeting" style={{ marginBottom: 4 }}>{t('playlists.title')}</h1>
          <div className="page-sub">{t('playlists.emptyHint')}</div>
        </div>
        <div className="page-head-actions">
          <button className="tag-btn" onClick={handleImport} disabled={importing}>
            {importing ? <Loader2 size={14} className="spin" /> : <Upload size={14} />} {t('playlists.importM3U')}
          </button>
          <button className="btn-primary btn-inline" onClick={() => setCreating(v => !v)}>
            {creating ? <X size={15} /> : <Plus size={15} />} {creating ? t('common.cancel') : t('playlists.new')}
          </button>
        </div>
      </div>

      {creating && (
        <form className="create-playlist-form" onSubmit={handleCreate}>
          <input
            className="form-input"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t('playlists.namePlaceholder')}
            autoFocus
          />
          <input
            className="form-input"
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder={t('playlists.descriptionPlaceholder')}
          />
          <button className="btn-primary btn-inline" type="submit" disabled={!newName.trim()}>
            <Plus size={15} /> {t('playlists.create')}
          </button>
        </form>
      )}

      <section>
        <div className="section-header">
          <h2 className="section-title">{t('playlists.local')} ({playlists.length})</h2>
        </div>
        {playlists.length === 0 ? (
          <div className="empty-panel">
            <Music2 size={36} style={{ opacity: 0.35 }} />
            <div className="empty-panel-title">{t('playlists.empty')}</div>
            <div className="empty-panel-sub">{t('playlists.emptyHint')}</div>
          </div>
        ) : (
          <div className="cards-grid">
            {playlists.map(pl => {
              const hue = hueFor(pl.id);
              const count = pl.items?.length || 0;
              return (
                <div
                  key={pl.id}
                  className="media-card playlist-card"
                  onClick={() => onSelectLocalPlaylist?.(pl)}
                >
                  <div
                    className="card-img-wrapper playlist-cover"
                    style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 30%), hsl(${(hue + 70) % 360} 50% 14%))` }}
                  >
                    <ListMusic size={46} style={{ color: 'rgba(255,255,255,0.85)' }} />
                    <button className="card-play-btn" onClick={(e) => handlePlay(e, pl)} title={t('common.play')}>
                      <Play size={20} fill="#000" style={{ marginLeft: '2px' }} />
                    </button>
                  </div>
                  <div className="playlist-card-body">
                    <div className="card-title" title={pl.name}>{pl.name}</div>
                    <div className="card-subtitle">
                      {count} {t('playlists.tracksCount')}
                      {pl.description ? ` • ${pl.description}` : ''}
                    </div>
                  </div>
                  <div className="playlist-card-actions">
                    <button className="mini-action-btn" onClick={(e) => handlePlay(e, pl)} title={t('common.play')}>
                      <Play size={13} />
                    </button>
                    <button className="mini-action-btn" onClick={(e) => handleExport(e, pl)} title={t('playlists.exportM3U')} disabled={busyExportId === pl.id}>
                      {busyExportId === pl.id ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
                    </button>
                    <button className="mini-action-btn danger" onClick={(e) => handleDelete(e, pl)} title={t('common.delete')}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <div className="section-header">
          <h2 className="section-title">{t('playlists.smart')}</h2>
        </div>
        <div className="cards-grid">
          {SMART_CARDS.map(card => {
            const Icon = card.icon;
            return (
              <div
                key={card.type}
                className="media-card smart-card"
                onClick={() => onSelectSmart?.(card.type)}
              >
                <div className="card-img-wrapper smart-cover" style={{ background: card.gradient }}>
                  <Icon size={44} style={{ color: 'rgba(255,255,255,0.9)' }} />
                  <button
                    className="card-play-btn"
                    onClick={(e) => { e.stopPropagation(); onSelectSmart?.(card.type); }}
                    title={t(`smart.${card.type}`)}
                  >
                    <Play size={20} fill="#000" style={{ marginLeft: '2px' }} />
                  </button>
                </div>
                <div className="card-title">{t(`smart.${card.type}`)}</div>
                <div className="card-subtitle">
                  {card.type === 'byGenre'
                    ? t('smart.pickGenre')
                    : card.type === 'byYear'
                      ? t('smart.pickYear')
                      : t(`smart.${card.type}Desc`)}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {serverPlaylists.length > 0 && (
        <section>
          <div className="section-header">
            <h2 className="section-title">Jellyfin • {t('playlists.title')}</h2>
          </div>
          <div className="cards-grid">
            {serverPlaylists.map(pl => (
              <div key={pl.id} className="media-card" onClick={() => onSelectPlaylist?.(pl)}>
                <div className="card-img-wrapper">
                  <img
                    src={pl.imageUrl || 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400'}
                    alt={pl.name}
                    className="card-img"
                  />
                </div>
                <div className="card-title">{pl.name}</div>
                <div className="card-subtitle">{pl.trackCount ? `${pl.trackCount} ${t('playlists.tracksCount')}` : t('playlists.title')}</div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
