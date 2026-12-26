import React, { useEffect, useState, useCallback } from 'react';
import { Download, RefreshCw, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';

function useUpdateStatus() {
  const hasApi = typeof window !== 'undefined' && !!window.electronAPI?.getUpdateState;
  const [state, setState] = useState({
    status: hasApi ? 'idle' : 'web',
    version: null,
    progress: 0,
    error: null,
    currentVersion: '',
  });
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    if (!hasApi) return;
    let active = true;
    window.electronAPI.getUpdateState()
      .then(s => { if (active && s) setState(prev => ({ ...prev, ...s })); })
      .catch(() => {});
    const unsub = window.electronAPI.onUpdateStatus?.(status => {
      if (active) setState(prev => ({ ...prev, ...status }));
    });
    return () => {
      active = false;
      if (typeof unsub === 'function') unsub();
    };
  }, [hasApi]);

  const checkForUpdates = useCallback(async () => {
    if (!window.electronAPI?.checkForUpdate) return;
    setIsChecking(true);
    try {
      const res = await window.electronAPI.checkForUpdate();
      if (res?.state) setState(prev => ({ ...prev, ...res.state }));
    } catch (e) {
      setState(prev => ({ ...prev, status: 'error', error: e?.message || String(e) }));
    } finally {
      setIsChecking(false);
    }
  }, []);

  const installUpdate = useCallback(() => {
    window.electronAPI?.installUpdate?.();
  }, []);

  return { state, isChecking, checkForUpdates, installUpdate };
}

export function UpdateBanner() {
  const { state, installUpdate } = useUpdateStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Show again whenever a new version finishes downloading
    if (state.status === 'downloaded') setDismissed(false);
  }, [state.status, state.version]);

  const visibleStatuses = ['downloaded', 'downloading', 'available'];
  if (!visibleStatuses.includes(state.status) || dismissed) return null;

  const isReady = state.status === 'downloaded';
  return (
    <div className="update-banner">
      <div className="update-banner-icon">
        {isReady ? <CheckCircle2 size={22} color="#1ed760" /> : <Download size={20} color="#1ed760" />}
      </div>
      <div className="update-banner-text">
        <div className="update-banner-title">
          {isReady
            ? `Yeni sürüm hazır${state.version ? `: v${state.version}` : ''}`
            : `Güncelleme indiriliyor${state.version ? ` (v${state.version})` : ''}...`}
        </div>
        <div className="update-banner-sub">
          {isReady
            ? 'Yeniden başlatınca otomatik kurulacak. Uygulamayı kapatınca da güncellenir.'
            : `%${state.progress || 0} tamamlandı`}
        </div>
      </div>
      {isReady ? (
        <>
          <button className="update-banner-btn primary" onClick={installUpdate}>Yeniden Başlat</button>
          <button className="update-banner-btn" onClick={() => setDismissed(true)}>Sonra</button>
        </>
      ) : (
        <Loader2 size={18} className="spin" color="#1ed760" />
      )}
    </div>
  );
}

export function UpdateCheckRow() {
  const { state, isChecking, checkForUpdates, installUpdate } = useUpdateStatus();
  const busy = isChecking || state.status === 'checking';
  const disableCheck = busy || state.status === 'downloading' || state.status === 'available';
  const unavailable = ['dev-mode', 'unavailable', 'web'].includes(state.status);

  let statusText = '';
  let statusColor = '#a7a7a7';
  if (busy) {
    statusText = 'Güncellemeler kontrol ediliyor...';
    statusColor = '#a7a7a7';
  } else if (state.status === 'available') {
    statusText = `Yeni sürüm bulundu${state.version ? `: v${state.version}` : ''} - indiriliyor...`;
    statusColor = '#1ed760';
  } else if (state.status === 'downloading') {
    statusText = `Güncelleme indiriliyor: %${state.progress || 0}`;
    statusColor = '#1ed760';
  } else if (state.status === 'downloaded') {
    statusText = `Güncelleme hazır${state.version ? `: v${state.version}` : ''} - yeniden başlatınca kurulur`;
    statusColor = '#1ed760';
  } else if (state.status === 'not-available') {
    statusText = 'Uygulama güncel.';
    statusColor = '#1ed760';
  } else if (state.status === 'error') {
    statusText = `Kontrol edilemedi${state.error ? `: ${state.error}` : ''}`;
    statusColor = '#ff6b6b';
  } else if (state.status === 'dev-mode') {
    statusText = 'Geliştirme modunda otomatik güncelleme devre dışı.';
  } else if (state.status === 'unavailable') {
    statusText = 'Bu kopyada otomatik güncelleme kullanılamıyor (kurulum paketi gerekli).';
  } else if (state.status === 'idle') {
    statusText = 'Güncellemeleri kontrol etmek için butona bas.';
  }

  return (
    <div className="update-check-row">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
        <div style={{ fontSize: '12px', color: '#a7a7a7' }}>
          Muse {state.currentVersion ? `v${state.currentVersion}` : ''}
        </div>
        {state.status === 'downloaded' ? (
          <button type="button" className="tag-btn active" onClick={installUpdate} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle2 size={14} /> Yeniden Başlat
          </button>
        ) : (
          <button
            type="button"
            className="tag-btn"
            onClick={checkForUpdates}
            disabled={disableCheck || unavailable}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', opacity: disableCheck || unavailable ? 0.55 : 1, cursor: disableCheck || unavailable ? 'not-allowed' : 'pointer' }}
          >
            <RefreshCw size={13} className={busy ? 'spin' : ''} /> Güncellemeleri Kontrol Et
          </button>
        )}
      </div>
      {statusText && (
        <div style={{ fontSize: '11px', color: statusColor, marginTop: '6px', display: 'flex', alignItems: 'center', gap: '5px' }}>
          {state.status === 'error' && <AlertCircle size={12} />}
          <span>{statusText}</span>
        </div>
      )}
    </div>
  );
}
