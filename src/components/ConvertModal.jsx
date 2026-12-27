import React, { useState, useEffect, useMemo } from 'react';
import { X, FileAudio, Loader2, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { isLocalTrack } from '../services/trackUtils';

const FORMATS = [
  { id: 'mp3', label: 'MP3' },
  { id: 'flac', label: 'FLAC' },
  { id: 'm4a', label: 'M4A (AAC)' },
  { id: 'ogg', label: 'OGG (Vorbis)' },
  { id: 'opus', label: 'Opus' },
  { id: 'wav', label: 'WAV' },
  { id: 'aac', label: 'AAC' },
];

export default function ConvertModal({ tracks = [], onClose, onConverted }) {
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

  const [format, setFormat] = useState('mp3');
  const [ffmpeg, setFfmpeg] = useState(null); // null checking | { available, path }
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0, current: '' });
  const [results, setResults] = useState(null); // { ok, canceled, errors }

  useEffect(() => {
    let cancelled = false;
    window.electronAPI?.getFfmpegStatus?.().then(res => {
      if (!cancelled) setFfmpeg(res || { available: false });
    }).catch(() => { if (!cancelled) setFfmpeg({ available: false }); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !busy) onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const handleStart = async () => {
    if (busy || items.length === 0) return;
    if (ffmpeg && ffmpeg.available === false) {
      showToast(t('convert.ffmpegMissing'), 'error');
      return;
    }
    setBusy(true);
    setResults(null);
    const errors = [];
    let ok = 0;
    let canceled = false;
    for (let i = 0; i < items.length; i++) {
      const tr = items[i];
      setProgress({ done: i, total: items.length, current: tr.title || tr.localPath });
      try {
        const res = await window.electronAPI.convertFile({ localPath: tr.localPath, format });
        if (res?.canceled) { canceled = true; break; }
        if (res?.success) ok++;
        else errors.push(`${tr.title}: ${res?.error || 'error'}`);
      } catch (e) {
        errors.push(`${tr.title}: ${e.message}`);
      }
      setProgress({ done: i + 1, total: items.length, current: tr.title || tr.localPath });
    }
    setBusy(false);
    setResults({ ok, canceled, errors });
    if (ok > 0) {
      showToast(`${t('convert.done')} (${ok})`, 'success');
      onConverted?.();
    } else if (!canceled) {
      showToast(t('convert.error'), 'error');
    }
  };

  const ffmpegMissing = ffmpeg && ffmpeg.available === false;

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose?.(); }}>
      <div className="modal-content modal-medium" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-head-title">
            <span className="modal-head-icon"><FileAudio size={18} /></span>
            <div>
              <div className="modal-head-main">{t('convert.title')}</div>
              <div className="modal-head-sub">{t('convert.desc')}</div>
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
              <span>{t('local.unsupported')}</span>
            </div>
          ) : (
            <>
              <div className="convert-track-list">
                {items.slice(0, 6).map((tr, i) => (
                  <div key={`${tr.id}-${i}`} className="convert-track-row">
                    <FileAudio size={15} />
                    <div className="convert-track-meta">
                      <span className="convert-track-title">{tr.title}</span>
                      <span className="convert-track-sub">{tr.artist}{tr.container ? ` • .${tr.container}` : ''}</span>
                    </div>
                    {tr.unsupported && <span className="mini-badge warn">{t('local.unsupported')}</span>}
                  </div>
                ))}
                {items.length > 6 && (
                  <div className="convert-track-more">+ {items.length - 6} {t('common.tracks')}</div>
                )}
              </div>

              <div className="form-group" style={{ marginTop: 16 }}>
                <label className="form-label">{t('convert.format')}</label>
                <div className="format-grid">
                  {FORMATS.map(f => (
                    <button
                      key={f.id}
                      type="button"
                      className={`tag-btn ${format === f.id ? 'active' : ''}`}
                      disabled={busy}
                      onClick={() => setFormat(f.id)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {ffmpegMissing && (
                <div className="error-note"><AlertCircle size={14} /><span>{t('convert.ffmpegMissing')}</span></div>
              )}

              {busy && (
                <div className="convert-progress">
                  <Loader2 size={16} className="spin" />
                  <div className="convert-progress-info">
                    <span>{progress.current}</span>
                    <span className="convert-progress-count">{progress.done}/{progress.total}</span>
                  </div>
                  <div className="convert-progress-track">
                    <div
                      className="convert-progress-fill"
                      style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              )}

              {results && (
                <div className={`convert-result ${results.ok > 0 ? 'ok' : 'fail'}`}>
                  {results.ok > 0 ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  <div>
                    <div>{results.ok > 0 ? `${t('convert.done')}: ${results.ok}` : t('convert.error')}{results.canceled ? ` • ${t('common.cancel')}` : ''}</div>
                    {results.errors.length > 0 && (
                      <div className="convert-result-errors">{results.errors.slice(0, 4).join('\n')}</div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-foot">
          <button className="btn-secondary btn-inline" onClick={onClose} disabled={busy}>
            {results || items.length === 0 ? t('common.close') : t('common.cancel')}
          </button>
          {items.length > 0 && (
            <button
              className="btn-primary btn-inline"
              onClick={handleStart}
              disabled={busy || ffmpegMissing || ffmpeg === null}
            >
              {busy ? <Loader2 size={15} className="spin" /> : (ffmpeg === null ? <RefreshCw size={15} className="spin" /> : <FileAudio size={15} />)}
              {busy ? t('convert.starting') : t('convert.start')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
