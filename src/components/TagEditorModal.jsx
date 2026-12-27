import React, { useState, useMemo, useEffect } from 'react';
import { X, Tags, Loader2, Save, AlertCircle } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { isLocalTrack } from '../services/trackUtils';

const EMPTY_FORM = {
  title: '',
  artist: '',
  album: '',
  albumArtist: '',
  genres: '',
  year: '',
  trackNumber: '',
  discNumber: '',
  lyrics: '',
  comment: '',
};

function trackToForm(track) {
  const genres = Array.isArray(track.genres) && track.genres.length > 0
    ? track.genres.join(', ')
    : (track.genre || '');
  return {
    title: track.title || '',
    artist: track.artist || '',
    album: track.album || '',
    albumArtist: track.albumArtist || '',
    genres,
    year: track.year ? String(track.year) : '',
    trackNumber: track.trackNumber ? String(track.trackNumber) : '',
    discNumber: track.discNumber ? String(track.discNumber) : '',
    lyrics: typeof track.lyrics === 'string' ? track.lyrics : '',
    comment: track.comment || '',
  };
}

export default function TagEditorModal({ tracks = [], onClose, onSaved }) {
  const { t } = useSettings();
  const { showToast } = useToast();

  const localTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of tracks || []) {
      if (!tr || !isLocalTrack(tr) || !tr.localPath) continue;
      const key = String(tr.localPath).toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tr);
    }
    return out;
  }, [tracks]);

  const isBulk = localTracks.length > 1;
  const [form, setForm] = useState(() => (localTracks.length === 1 ? trackToForm(localTracks[0]) : { ...EMPTY_FORM }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !saving) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, saving]);

  const setField = (field) => (e) => {
    const value = e.target.value;
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    if (saving) return;
    if (localTracks.length === 0) {
      setError(t('tagEditor.writeOnlyLocal'));
      return;
    }
    setError('');
    setSaving(true);
    const patch = {};
    if (!isBulk) {
      patch.title = form.title;
      patch.artist = form.artist;
      patch.album = form.album;
      patch.albumArtist = form.albumArtist;
      patch.genres = form.genres;
      patch.year = form.year;
      patch.trackNumber = form.trackNumber;
      patch.discNumber = form.discNumber;
      patch.lyrics = form.lyrics;
      patch.comment = form.comment;
    } else {
      // Bulk edit: only send fields that were explicitly filled in
      for (const key of Object.keys(EMPTY_FORM)) {
        const val = String(form[key] ?? '').trim();
        if (val !== '') patch[key] = form[key];
      }
      if (Object.keys(patch).length === 0) {
        setSaving(false);
        setError(t('tagEditor.bulkHint'));
        return;
      }
    }

    let ok = 0;
    const updated = [];
    const errors = [];
    try {
      for (let i = 0; i < localTracks.length; i++) {
        const tr = localTracks[i];
        setProgress(`${i + 1}/${localTracks.length}`);
        try {
          const res = await window.electronAPI.updateLocalTags({ localPath: tr.localPath, patch });
          if (res?.success) {
            ok++;
            if (res.track) updated.push(res.track);
          } else {
            errors.push(`${tr.title}: ${res?.error || 'error'}`);
          }
        } catch (e) {
          errors.push(`${tr.title}: ${e.message}`);
        }
      }
      if (ok > 0) {
        showToast(t('tagEditor.saved'), 'success');
        onSaved?.(updated);
        if (errors.length === 0) onClose?.();
      }
      if (errors.length > 0) {
        setError(errors.slice(0, 3).join('\n'));
        if (ok > 0) onSaved?.(updated);
      }
      if (ok === 0 && errors.length === 0) setError(t('tagEditor.error'));
    } catch (e) {
      setError(`${t('tagEditor.error')}: ${e.message}`);
    } finally {
      setSaving(false);
      setProgress('');
    }
  };

  const field = (labelKey, key, props = {}) => (
    <div className="form-group">
      <label className="form-label">{t(labelKey)}</label>
      <input
        className="form-input"
        value={form[key]}
        onChange={setField(key)}
        placeholder={isBulk ? t('tagEditor.bulkHint') : ''}
        disabled={saving}
        {...props}
      />
    </div>
  );

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !saving) onClose?.(); }}>
      <div className="modal-content modal-wide" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-head-title">
            <span className="modal-head-icon"><Tags size={18} /></span>
            <div>
              <div className="modal-head-main">
                {isBulk ? t('tagEditor.bulkTitle') : t('tagEditor.title')}
                {isBulk && <span className="mini-badge" style={{ marginLeft: 8 }}>{localTracks.length}</span>}
              </div>
              <div className="modal-head-sub">
                {isBulk
                  ? (localTracks[0]?.title ? `${localTracks[0].title} +${localTracks.length - 1}` : t('tagEditor.bulkHint'))
                  : (localTracks[0]?.title || localTracks[0]?.localPath || t('tagEditor.writeOnlyLocal'))}
              </div>
            </div>
          </div>
          <button className="nav-history-btn" onClick={onClose} disabled={saving} title={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        {localTracks.length === 0 ? (
          <div className="modal-empty">
            <AlertCircle size={26} />
            <span>{t('tagEditor.writeOnlyLocal')}</span>
          </div>
        ) : (
          <div className="modal-body">
            {isBulk && (
              <div className="info-note">
                <AlertCircle size={14} />
                <span>{t('tagEditor.bulkHint')} · {t('tagEditor.applyBulk')}</span>
              </div>
            )}
            <div className="form-grid-2">
              {field('tagEditor.titleField', 'title')}
              {field('tagEditor.artist', 'artist')}
              {field('tagEditor.album', 'album')}
              {field('tagEditor.albumArtist', 'albumArtist')}
              {field('tagEditor.genres', 'genres')}
              {field('tagEditor.year', 'year', { type: 'number', min: 0, max: 2999 })}
              {field('tagEditor.trackNo', 'trackNumber', { type: 'number', min: 1 })}
              {field('tagEditor.discNo', 'discNumber', { type: 'number', min: 1 })}
            </div>
            <div className="form-group">
              <label className="form-label">{t('tagEditor.comment')}</label>
              <input
                className="form-input"
                value={form.comment}
                onChange={setField('comment')}
                placeholder={isBulk ? t('tagEditor.bulkHint') : ''}
                disabled={saving}
              />
            </div>
            <div className="form-group">
              <label className="form-label">{t('tagEditor.lyrics')}</label>
              <textarea
                className="form-input form-textarea"
                rows={5}
                value={form.lyrics}
                onChange={setField('lyrics')}
                placeholder={isBulk ? t('tagEditor.bulkHint') : '[00:12.00] Şarkı sözü...'}
                disabled={saving}
              />
            </div>
            {error && (
              <div className="error-note" style={{ whiteSpace: 'pre-line' }}>
                <AlertCircle size={14} /> <span>{error}</span>
              </div>
            )}
          </div>
        )}

        <div className="modal-foot">
          <button className="btn-secondary btn-inline" onClick={onClose} disabled={saving}>{t('common.cancel')}</button>
          <button
            className="btn-primary btn-inline"
            onClick={handleSave}
            disabled={saving || localTracks.length === 0}
          >
            {saving ? <Loader2 size={15} className="spin" /> : <Save size={15} />}
            {saving ? `${t('tagEditor.saving')} ${progress}` : (isBulk ? t('tagEditor.applyBulk') : t('tagEditor.save'))}
          </button>
        </div>
      </div>
    </div>
  );
}
