import React, { useState, useMemo } from 'react';
import { X, ListMusic, Plus, Check, Disc3, Loader2 } from 'lucide-react';
import { usePlaylists } from '../context/PlaylistContext';
import { useSettings } from '../context/SettingsContext';

export default function PlaylistPickerModal({ tracks = [], onClose }) {
  const {
    playlists,
    createPlaylist,
    addTracksToPlaylist,
    getPlaylistTracks,
  } = usePlaylists();
  const { t } = useSettings();

  const validTracks = useMemo(() => (Array.isArray(tracks) ? tracks.filter(tr => tr && tr.id) : []), [tracks]);
  const [newName, setNewName] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [creating, setCreating] = useState(false);

  const handleAdd = (playlist) => {
    if (busyId) return;
    setBusyId(playlist.id);
    try {
      addTracksToPlaylist(playlist.id, validTracks);
      onClose?.();
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = () => {
    const name = newName.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      createPlaylist(name, '', validTracks);
      onClose?.();
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="modal-content modal-medium" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-head-title">
            <span className="modal-head-icon"><ListMusic size={18} /></span>
            <div>
              <div className="modal-head-main">{t('picker.title')}</div>
              <div className="modal-head-sub">{validTracks.length} {t('common.tracks')}</div>
            </div>
          </div>
          <button className="nav-history-btn" onClick={onClose} title={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="picker-new">
            <input
              className="form-input"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('playlists.namePlaceholder')}
              onKeyDown={(e) => { if (e.key === 'Enter') handleCreate(); }}
            />
            <button className="btn-primary btn-inline" onClick={handleCreate} disabled={!newName.trim() || creating}>
              {creating ? <Loader2 size={14} className="spin" /> : <Plus size={15} />}
              {t('picker.createAndAdd')}
            </button>
          </div>

          <div className="picker-list">
            {playlists.length === 0 ? (
              <div className="modal-empty" style={{ padding: '28px 0' }}>
                <Disc3 size={26} />
                <span>{t('picker.noPlaylists')}</span>
              </div>
            ) : (
              playlists.map(pl => {
                const count = pl.items?.length || 0;
                const preview = getPlaylistTracks(pl, []).slice(0, 3).map(x => x?.title).filter(Boolean).join(', ');
                return (
                  <button
                    key={pl.id}
                    className="picker-row"
                    onClick={() => handleAdd(pl)}
                    disabled={!!busyId}
                  >
                    <span className="picker-row-cover">
                      <ListMusic size={18} />
                    </span>
                    <span className="picker-row-info">
                      <span className="picker-row-title">{pl.name}</span>
                      <span className="picker-row-sub">
                        {count} {t('common.tracks')}{preview ? ` • ${preview}` : ''}
                      </span>
                    </span>
                    <span className="picker-row-add">
                      {busyId === pl.id ? <Loader2 size={16} className="spin" /> : <Plus size={16} />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="modal-foot">
          <button className="btn-secondary btn-inline" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}
