import React, { useState, useMemo, useEffect } from 'react';
import { X, Pencil, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { isLocalTrack } from '../services/trackUtils';

const DEFAULT_PATTERN = '{artist} - {track} - {title}';

function applyPattern(pattern, item) {
  const num = (v, pad = 2) => String(Math.max(0, parseInt(v, 10) || 0)).padStart(pad, '0');
  const raw = String(pattern || DEFAULT_PATTERN)
    .replace(/\{title\}/gi, item.title || 'Bilinmeyen')
    .replace(/\{artist\}/gi, item.artist || 'Bilinmeyen Sanatçı')
    .replace(/\{album\}/gi, item.album || 'Albüm')
    .replace(/\{albumartist\}/gi, item.albumArtist || item.artist || '')
    .replace(/\{track\}/gi, num(item.trackNumber, 2))
    .replace(/\{disc\}/gi, num(item.discNumber, 1))
    .replace(/\{year\}/gi, item.year ? String(item.year) : '');
  return raw.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '').slice(0, 180) || 'track';
}

function getExt(p) {
  const m = /(\.[^./\\]+)$/.exec(String(p || ''));
  return m ? m[1] : '';
}

export default function RenameModal({ tracks = [], onClose, onRenamed }) {
  const { t } = useSettings();
  const { showToast } = useToast();

  const items = useMemo(() => {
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

  const [pattern, setPattern] = useState(DEFAULT_PATTERN);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const handleRename = async () => {
    if (busy) return;
    if (items.length === 0) {
      showToast(t('rename.none'), 'info');
      return;
    }
    if (!pattern.trim()) return;
    setBusy(true);
    setError('');
    setResults(null);
    try {
      const res = await window.electronAPI.renameLocalFiles({
        pattern: pattern.trim(),
        items: items.map(tr => ({
          localPath: tr.localPath,
          title: tr.title,
          artist: tr.artist,
          album: tr.album,
          albumArtist: tr.albumArtist || tr.artist || '',
          trackNumber: tr.trackNumber,
          discNumber: tr.discNumber,
          year: tr.year,
        })),
      });
      if (!res?.success) {
        setError(`${t('rename.error')}${res?.error ? `: ${res.error}` : ''}`);
        return;
      }
      const list = Array.isArray(res.results) ? res.results : [];
      const ok = list.filter(r => r.success).length;
      const failed = list.filter(r => !r.success);
      setResults({ ok, failed });
      if (ok > 0) {
        showToast(t('rename.done', { count: ok }), 'success');
        onRenamed?.(list);
        if (failed.length === 0) onClose?.();
      } else if (failed.length > 0) {
        setError(failed[0].error || t('rename.error'));
      }
    } catch (e) {
      setError(`${t('rename.error')}: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const previews = items.slice(0, 5).map(tr => {
    let base = applyPattern(pattern, tr);
    const ext = getExt(tr.localPath);
    if (ext && base.toLowerCase().endsWith(ext.toLowerCase())) base = base.slice(0, -ext.length);
    return `${base}${ext}`;
  });

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose?.(); }}>
      <div className="modal-content modal-medium" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-head-title">
            <span className="modal-head-icon"><Pencil size={18} /></span>
            <div>
              <div className="modal-head-main">{t('rename.title')}</div>
              <div className="modal-head-sub">{t('rename.desc')}</div>
            </div>
          </div>
          <button className="nav-history-btn" onClick={onClose} disabled={busy} title={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {items.length === 0 ? (
            <div className="modal-empty">
              <AlertCircle size={26} />
              <span>{t('rename.none')}</span>
            </div>
          ) : (
            <>
              <div className="form-group">
                <label className="form-label">{t('rename.pattern')}</label>
                <input
                  className="form-input"
                  value={pattern}
                  onChange={(e) => setPattern(e.target.value)}
                  disabled={busy}
                  spellCheck={false}
                />
                <div className="form-hint">{t('rename.hint')}</div>
              </div>

              <div className="rename-preview">
                <div className="rename-preview-title">{t('rename.preview')} ({items.length})</div>
                {previews.map((name, i) => (
                  <div key={i} className="rename-preview-row">
                    <span className="rename-preview-old">{String(items[i].localPath || '').split(/[\\/]/).pop()}</span>
                    <span className="rename-preview-arrow">→</span>
                    <span className="rename-preview-new">{name}</span>
                  </div>
                ))}
                {items.length > previews.length && (
                  <div className="rename-preview-row" style={{ opacity: 0.6 }}>+ {items.length - previews.length} ...</div>
                )}
                <div className="form-hint" style={{ marginTop: 8 }}>{t('rename.missingFields')}</div>
              </div>

              {error && <div className="error-note" style={{ whiteSpace: 'pre-line' }}><AlertCircle size={14} /><span>{error}</span></div>}
              {results && results.ok > 0 && (
                <div className="info-note">
                  <CheckCircle2 size={14} />
                  <span>{t('rename.done', { count: results.ok })}{results.failed.length > 0 ? ` • ${results.failed.length} ✗` : ''}</span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <button className="btn-secondary btn-inline" onClick={onClose} disabled={busy}>{t('common.cancel')}</button>
          <button className="btn-primary btn-inline" onClick={handleRename} disabled={busy || items.length === 0 || !pattern.trim()}>
            {busy ? <Loader2 size={15} className="spin" /> : <Pencil size={15} />}
            {busy ? t('rename.working') : t('rename.apply')}
          </button>
        </div>
      </div>
    </div>
  );
}
