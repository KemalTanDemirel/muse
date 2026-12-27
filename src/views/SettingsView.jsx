import React, { useEffect, useState, useCallback } from 'react';
import {
  Palette, Languages, SlidersHorizontal, Radio, MonitorSpeaker, FolderOpen, RefreshCw,
  FileAudio, Keyboard, Database, Download, Upload, Info, HardDrive, Check, Loader2,
  AlertCircle, Trash2, Link2, Unlink, Power, Disc3, Monitor
} from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { Storage } from '../services/storage';
import { emitAppEvent, APP_EVENTS } from '../services/events';
import { UpdateCheckRow } from '../components/UpdateStatus';

const THEME_OPTIONS = [
  { id: 'dark', labelKey: 'settings.themeDark', swatch: ['#121212', '#181818', '#1ed760'] },
  { id: 'midnight', labelKey: 'settings.themeMidnight', swatch: ['#0b1220', '#131c2e', '#3b82f6'] },
  { id: 'amoled', labelKey: 'settings.themeAmoled', swatch: ['#000000', '#0a0a0a', '#1ed760'] },
  { id: 'light', labelKey: 'settings.themeLight', swatch: ['#f4f4f6', '#ffffff', '#15803d'] },
];

const LANGUAGE_OPTIONS = [
  { id: 'tr', label: 'Türkçe' },
  { id: 'en', label: 'English' },
];

export default function SettingsView({
  localFolder = '',
  localTracks = [],
  isScanningLocal = false,
  scanProgress = null,
  onSelectLocalFolder,
  onRescanLocal,
}) {
  const { settings, updateSettings, t, lang } = useSettings();
  const { showToast } = useToast();

  const hasElectron = !!window.electronAPI?.isElectron;
  const [appInfo, setAppInfo] = useState(null);
  const [startupBusy, setStartupBusy] = useState(false);
  const [shortcutBusy, setShortcutBusy] = useState(false);
  const [assocBusy, setAssocBusy] = useState(false);
  const [backupBusy, setBackupBusy] = useState(false);
  const [lastFmBusy, setLastFmBusy] = useState(false);
  const [lastFmError, setLastFmError] = useState('');
  const [lastFmForm, setLastFmForm] = useState({
    apiKey: '',
    apiSecret: '',
    username: '',
    password: '',
  });

  const refreshAppInfo = useCallback(async () => {
    try {
      if (window.electronAPI?.getAppSettings) {
        const res = await window.electronAPI.getAppSettings();
        if (res) {
          setAppInfo(res);
          return;
        }
      }
    } catch {}
    try {
      const v = await window.electronAPI?.getAppVersion?.();
      setAppInfo(prev => ({ ...(prev || {}), version: v || prev?.version || '' }));
    } catch {}
  }, []);

  useEffect(() => {
    refreshAppInfo();
  }, [refreshAppInfo]);

  const lastFm = appInfo?.lastFm || { connected: false };

  const handleStartup = async (enabled) => {
    if (!window.electronAPI?.setStartup || startupBusy) return;
    setStartupBusy(true);
    try {
      const res = await window.electronAPI.setStartup(enabled);
      if (res?.success) {
        setAppInfo(prev => ({ ...(prev || {}), openAtLogin: !!res.openAtLogin }));
      } else {
        showToast(res?.error || t('settings.startupError'), 'error');
      }
    } catch (e) {
      showToast(e.message || t('settings.startupError'), 'error');
    } finally {
      setStartupBusy(false);
    }
  };

  const handleCreateShortcut = async () => {
    if (!window.electronAPI?.ensureDesktopShortcut || shortcutBusy) return;
    setShortcutBusy(true);
    try {
      const res = await window.electronAPI.ensureDesktopShortcut();
      if (res?.success) showToast(t('settings.desktopShortcutDone'), 'success');
      else showToast(res?.error || t('settings.desktopShortcutError'), 'error');
    } catch (e) {
      showToast(e.message || t('settings.desktopShortcutError'), 'error');
    } finally {
      setShortcutBusy(false);
    }
  };

  const handleRegisterAssoc = async () => {
    if (!window.electronAPI?.registerFileAssociations || assocBusy) return;
    setAssocBusy(true);
    try {
      const res = await window.electronAPI.registerFileAssociations();
      if (res?.success) showToast(t('settings.fileAssocDone'), 'success');
      else showToast(res?.error || t('settings.fileAssocDone'), 'error');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setAssocBusy(false);
    }
  };

  const handleExportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const data = Storage.exportData();
      if (window.electronAPI?.exportBackup) {
        const res = await window.electronAPI.exportBackup(data);
        if (res?.success) showToast(t('settings.exported'), 'success');
        else if (!res?.canceled) showToast(`${t('settings.exportError')}${res?.error ? `: ${res.error}` : ''}`, 'error');
      } else {
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        const now = new Date();
        a.href = url;
        a.download = `muse-backup-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        showToast(t('settings.exported'), 'success');
      }
    } catch (e) {
      showToast(`${t('settings.exportError')}: ${e.message}`, 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const applyImportedData = (data) => {
    Storage.importData(data);
    showToast(t('settings.imported'), 'success');
    setTimeout(() => {
      try { window.location.reload(); } catch {}
    }, 900);
  };

  const handleImportBackup = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      if (window.electronAPI?.importBackup) {
        const res = await window.electronAPI.importBackup();
        if (res?.canceled) return;
        if (!res?.success) {
          showToast(`${t('settings.importError')}${res?.error ? `: ${res.error}` : ''}`, 'error');
          return;
        }
        applyImportedData(res.data);
      } else {
        const file = await new Promise((resolve) => {
          const input = document.createElement('input');
          input.type = 'file';
          input.accept = '.json,application/json';
          input.onchange = () => resolve(input.files?.[0] || null);
          input.click();
        });
        if (!file) return;
        const text = await file.text();
        applyImportedData(JSON.parse(text));
      }
    } catch (e) {
      showToast(`${t('settings.importError')}: ${e.message}`, 'error');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleLastFmConnect = async (e) => {
    e?.preventDefault?.();
    if (lastFmBusy) return;
    const { apiKey, apiSecret, username, password } = lastFmForm;
    if (!apiKey.trim() || !apiSecret.trim() || !username.trim() || !password) {
      setLastFmError(t('settings.lastfmError'));
      return;
    }
    setLastFmBusy(true);
    setLastFmError('');
    try {
      const res = await window.electronAPI.lastFmConnect({
        apiKey: apiKey.trim(),
        apiSecret: apiSecret.trim(),
        username: username.trim(),
        password,
      });
      if (res?.success) {
        showToast(t('settings.lastfmConnectedToast'), 'success');
        setAppInfo(prev => ({
          ...(prev || {}),
          lastFm: { connected: true, username: res.username || username.trim() },
        }));
        setLastFmForm({ apiKey: '', apiSecret: '', username: '', password: '' });
      } else {
        setLastFmError(res?.error || t('settings.lastfmError'));
      }
    } catch (err) {
      setLastFmError(err.message || t('settings.lastfmError'));
    } finally {
      setLastFmBusy(false);
    }
  };

  const handleLastFmDisconnect = async () => {
    if (lastFmBusy) return;
    setLastFmBusy(true);
    try {
      await window.electronAPI?.lastFmDisconnect?.();
      setAppInfo(prev => ({ ...(prev || {}), lastFm: { connected: false } }));
      showToast(t('settings.lastfmDisconnected'), 'info');
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      setLastFmBusy(false);
    }
  };

  const handleClearSearchHistory = () => {
    Storage.clearSearchHistory();
    showToast(t('settings.searchHistoryCleared'), 'info');
  };

  const version = appInfo?.version || '';
  const ffmpegAvailable = appInfo ? !!appInfo.ffmpegAvailable : null;

  return (
    <div className="view-content settings-view">
      <div className="page-head">
        <div>
          <h1 className="hero-greeting" style={{ marginBottom: 4 }}>{t('settings.title')}</h1>
        </div>
      </div>

      {/* Appearance */}
      <section className="settings-section">
        <div className="settings-section-head">
          <Palette size={18} />
          <h2>{t('settings.appearance')}</h2>
        </div>
        <div className="settings-card">
          <div className="settings-block">
            <div className="settings-block-title">{t('settings.theme')}</div>
            <div className="settings-block-desc">{t('settings.themeDesc')}</div>
            <div className="theme-grid">
              {THEME_OPTIONS.map(theme => (
                <button
                  key={theme.id}
                  type="button"
                  className={`theme-card ${settings.theme === theme.id ? 'active' : ''}`}
                  onClick={() => updateSettings({ theme: theme.id })}
                  title={t(theme.labelKey)}
                >
                  <span className="theme-swatch" style={{ background: theme.swatch[0] }}>
                    <span className="theme-swatch-side" style={{ background: theme.swatch[1] }} />
                    <span className="theme-swatch-dot" style={{ background: theme.swatch[2] }} />
                    <span className="theme-swatch-line" style={{ background: theme.swatch[1], borderColor: theme.swatch[2] }} />
                  </span>
                  <span className="theme-name">{t(theme.labelKey)}</span>
                  {settings.theme === theme.id && <span className="theme-check"><Check size={13} /></span>}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><Languages size={15} /> {t('settings.language')}</div>
              <div className="settings-row-desc">{t('settings.languageDesc')}</div>
            </div>
            <div className="settings-pills">
              {LANGUAGE_OPTIONS.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  className={`tag-btn ${lang === opt.id ? 'active' : ''}`}
                  onClick={() => updateSettings({ language: opt.id })}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Playback */}
      <section className="settings-section">
        <div className="settings-section-head">
          <SlidersHorizontal size={18} />
          <h2>{t('settings.playback')}</h2>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.replayGain')}</div>
            </div>
            <select
              className="form-input settings-select"
              value={settings.replayGainMode}
              onChange={(e) => updateSettings({ replayGainMode: e.target.value })}
            >
              <option value="off">{t('audioPanel.replayGainOff')}</option>
              <option value="track">{t('audioPanel.replayGainTrack')}</option>
              <option value="album">{t('audioPanel.replayGainAlbum')}</option>
            </select>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.crossfade')}</div>
              <div className="settings-row-desc">
                {settings.crossfadeSeconds > 0
                  ? `${settings.crossfadeSeconds} ${t('common.seconds')}`
                  : t('settings.crossfadeOff')}
              </div>
            </div>
            <input
              type="range"
              min="0"
              max="12"
              step="0.5"
              value={settings.crossfadeSeconds}
              onChange={(e) => updateSettings({ crossfadeSeconds: parseFloat(e.target.value) || 0 })}
              className="range-input settings-range"
            />
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.gapless')}</div>
              <div className="settings-row-desc">{t('settings.gaplessDesc')}</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={!!settings.gapless}
                onChange={(e) => updateSettings({ gapless: e.target.checked })}
              />
              <span className="switch-track" />
            </label>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.autoContinue')}</div>
              <div className="settings-row-desc">{t('settings.autoContinueDesc')}</div>
            </div>
            <label className="switch">
              <input
                type="checkbox"
                checked={!!settings.autoContinueSimilar}
                onChange={(e) => updateSettings({ autoContinueSimilar: e.target.checked })}
              />
              <span className="switch-track" />
            </label>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.eq')}</div>
              <div className="settings-row-desc">
                {settings.eqEnabled ? t('audioPanel.eqEnable') : t('audioPanel.eqHint')}
              </div>
            </div>
            <button
              type="button"
              className="btn-secondary btn-inline"
              onClick={() => emitAppEvent(APP_EVENTS.OPEN_AUDIO_PANEL)}
            >
              <SlidersHorizontal size={14} /> {t('settings.eqOpen')}
            </button>
          </div>
        </div>
      </section>

      {/* Last.fm */}
      <section className="settings-section">
        <div className="settings-section-head">
          <Radio size={18} />
          <h2>{t('settings.lastfm')}</h2>
        </div>
        <div className="settings-card">
          <div className="settings-block">
            <div className="settings-block-desc">{t('settings.lastfmDesc')}</div>
          </div>

          {lastFm.connected ? (
            <>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-label">
                    <span className="status-dot" style={{ marginRight: 6 }} />
                    {t('settings.lastfmConnected')}: <strong>{lastFm.username || '—'}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="tag-btn danger"
                  onClick={handleLastFmDisconnect}
                  disabled={lastFmBusy}
                >
                  {lastFmBusy ? <Loader2 size={13} className="spin" /> : <Unlink size={13} />} {t('settings.lastfmDisconnect')}
                </button>
              </div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-label">{t('settings.lastfmScrobble')}</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={!!settings.lastFmScrobble}
                    onChange={(e) => updateSettings({ lastFmScrobble: e.target.checked })}
                  />
                  <span className="switch-track" />
                </label>
              </div>
              <div className="settings-row">
                <div className="settings-row-text">
                  <div className="settings-row-label">{t('settings.lastfmNowPlaying')}</div>
                </div>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={!!settings.lastFmNowPlaying}
                    onChange={(e) => updateSettings({ lastFmNowPlaying: e.target.checked })}
                  />
                  <span className="switch-track" />
                </label>
              </div>
            </>
          ) : (
            <form className="lastfm-form" onSubmit={handleLastFmConnect}>
              <div className="settings-block-title" style={{ marginBottom: 4 }}>
                <Link2 size={14} /> {t('settings.lastfmConnectTitle')}
              </div>
              <div className="settings-block-desc">{t('settings.lastfmFieldsHint')}</div>
              <div className="form-grid-2" style={{ marginTop: 12 }}>
                <div className="form-group">
                  <label className="form-label">{t('settings.lastfmApiKey')}</label>
                  <input
                    className="form-input"
                    value={lastFmForm.apiKey}
                    onChange={(e) => setLastFmForm(prev => ({ ...prev, apiKey: e.target.value }))}
                    disabled={lastFmBusy}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('settings.lastfmApiSecret')}</label>
                  <input
                    className="form-input"
                    type="password"
                    value={lastFmForm.apiSecret}
                    onChange={(e) => setLastFmForm(prev => ({ ...prev, apiSecret: e.target.value }))}
                    disabled={lastFmBusy}
                    autoComplete="off"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('settings.lastfmUsername')}</label>
                  <input
                    className="form-input"
                    value={lastFmForm.username}
                    onChange={(e) => setLastFmForm(prev => ({ ...prev, username: e.target.value }))}
                    disabled={lastFmBusy}
                    autoComplete="off"
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">{t('settings.lastfmPassword')}</label>
                  <input
                    className="form-input"
                    type="password"
                    value={lastFmForm.password}
                    onChange={(e) => setLastFmForm(prev => ({ ...prev, password: e.target.value }))}
                    disabled={lastFmBusy}
                    autoComplete="off"
                  />
                </div>
              </div>
              {lastFmError && (
                <div className="error-note"><AlertCircle size={14} /><span>{lastFmError}</span></div>
              )}
              <div className="settings-form-actions">
                <button type="submit" className="btn-primary btn-inline" disabled={lastFmBusy}>
                  {lastFmBusy ? <Loader2 size={14} className="spin" /> : <Radio size={14} />}
                  {lastFmBusy ? t('settings.lastfmConnecting') : t('settings.lastfmConnect')}
                </button>
              </div>
            </form>
          )}
        </div>
      </section>

      {/* Desktop & files */}
      <section className="settings-section">
        <div className="settings-section-head">
          <MonitorSpeaker size={18} />
          <h2>{t('settings.desktop')}</h2>
        </div>
        <div className="settings-card">
          {!hasElectron && (
            <div className="info-note"><AlertCircle size={14} /><span>{t('settings.desktopOnly')}</span></div>
          )}

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><Power size={15} /> {t('settings.startup')}</div>
              <div className="settings-row-desc">{t('settings.startupDesc')}</div>
            </div>
            <label className={`switch ${!hasElectron || startupBusy ? 'disabled' : ''}`}>
              <input
                type="checkbox"
                checked={!!appInfo?.openAtLogin}
                disabled={!hasElectron || startupBusy || !appInfo}
                onChange={(e) => handleStartup(e.target.checked)}
              />
              <span className="switch-track" />
            </label>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><Monitor size={15} /> {t('settings.desktopShortcut')}</div>
              <div className="settings-row-desc">{t('settings.desktopShortcutDesc')}</div>
            </div>
            <button
              type="button"
              className="btn-secondary btn-inline"
              onClick={handleCreateShortcut}
              disabled={!hasElectron || shortcutBusy}
            >
              {shortcutBusy ? <Loader2 size={14} className="spin" /> : <Monitor size={14} />} {t('settings.desktopShortcutBtn')}
            </button>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><FileAudio size={15} /> {t('settings.fileAssoc')}</div>
              <div className="settings-row-desc">{t('settings.fileAssocDesc')}</div>
            </div>
            <button
              type="button"
              className="btn-secondary btn-inline"
              onClick={handleRegisterAssoc}
              disabled={!hasElectron || assocBusy}
            >
              {assocBusy ? <Loader2 size={14} className="spin" /> : <Link2 size={14} />} {t('settings.fileAssocBtn')}
            </button>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><HardDrive size={15} /> {t('settings.localFolder')}</div>
              <div className="settings-row-desc" title={localFolder || ''}>
                {localFolder
                  ? `${localFolder} • ${t('local.tracksFound', { count: localTracks.length })}`
                  : t('settings.noFolder')}
              </div>
              {isScanningLocal && (
                <div className="settings-scan-progress">
                  <div className="progress-bar-track">
                    <div
                      className="progress-bar-fill"
                      style={{ width: `${scanProgress?.total ? Math.min(100, (scanProgress.processed / scanProgress.total) * 100) : 15}%` }}
                    />
                  </div>
                  <span>
                    {scanProgress?.total
                      ? t('local.scanProgress', { done: scanProgress.processed, total: scanProgress.total })
                      : t('local.scanning')}
                  </span>
                </div>
              )}
            </div>
            <div className="settings-row-actions">
              <button type="button" className="btn-secondary btn-inline" onClick={onSelectLocalFolder} disabled={isScanningLocal}>
                <FolderOpen size={14} /> {localFolder ? t('settings.changeFolder') : t('local.selectFolder')}
              </button>
              {localFolder && (
                <>
                  <button
                    type="button"
                    className="tag-btn"
                    onClick={() => onRescanLocal?.(false)}
                    disabled={isScanningLocal}
                  >
                    <RefreshCw size={13} className={isScanningLocal ? 'spin' : ''} /> {t('settings.rescan')}
                  </button>
                  <button
                    type="button"
                    className="tag-btn"
                    onClick={() => onRescanLocal?.(true)}
                    disabled={isScanningLocal}
                    title={t('library.fullScanHint')}
                  >
                    <Disc3 size={13} /> {t('settings.rescanFull')}
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><FileAudio size={15} /> {t('settings.ffmpeg')}</div>
              <div className={"settings-row-desc " + (ffmpegAvailable ? 'text-ok' : ffmpegAvailable === false ? 'text-warn' : '')}>
                {ffmpegAvailable === null
                  ? t('common.loading')
                  : ffmpegAvailable
                    ? t('settings.ffmpegOk')
                    : t('settings.ffmpegMissing')}
              </div>
            </div>
            <span className={`status-pill ${ffmpegAvailable ? 'ok' : 'warn'}`}>
              {ffmpegAvailable ? <Check size={13} /> : <AlertCircle size={13} />}
              {ffmpegAvailable ? 'FFmpeg' : '—'}
            </span>
          </div>
        </div>
      </section>

      {/* Data & backup */}
      <section className="settings-section">
        <div className="settings-section-head">
          <Database size={18} />
          <h2>{t('settings.data')}</h2>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">{t('settings.exportBackup')} / {t('settings.importBackup')}</div>
              <div className="settings-row-desc">
                {t('settings.data')}: {t('nav.favorites')}, {t('playlists.local')}, {t('nav.stats')}, {t('nav.settings')}
              </div>
            </div>
            <div className="settings-row-actions">
              <button type="button" className="btn-secondary btn-inline" onClick={handleExportBackup} disabled={backupBusy}>
                {backupBusy ? <Loader2 size={14} className="spin" /> : <Download size={14} />} {t('settings.exportBackup')}
              </button>
              <button type="button" className="btn-secondary btn-inline" onClick={handleImportBackup} disabled={backupBusy}>
                <Upload size={14} /> {t('settings.importBackup')}
              </button>
            </div>
          </div>
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label"><Trash2 size={15} /> {t('settings.clearSearchHistory')}</div>
            </div>
            <button type="button" className="tag-btn" onClick={handleClearSearchHistory}>
              {t('topbar.clearHistory')}
            </button>
          </div>
        </div>
      </section>

      {/* Shortcuts */}
      <section className="settings-section">
        <div className="settings-section-head">
          <Keyboard size={18} />
          <h2>{t('settings.shortcuts')}</h2>
        </div>
        <div className="settings-card">
          <div className="shortcuts-grid">
            {[
              ['Space', 'shortcuts.playPause'],
              ['← / →', 'shortcuts.seek'],
              ['Ctrl + ← / →', 'shortcuts.nextPrev'],
              ['M', 'shortcuts.mute'],
              ['F', 'shortcuts.favorite'],
              ['L', 'shortcuts.lyrics'],
              ['Q', 'shortcuts.queue'],
              ['Ctrl + K', 'shortcuts.search'],
              ['Esc', 'shortcuts.close'],
            ].map(([keys, labelKey]) => (
              <div key={labelKey} className="shortcut-row">
                <kbd className="shortcut-keys">{keys}</kbd>
                <span>{t(labelKey)}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* About */}
      <section className="settings-section">
        <div className="settings-section-head">
          <Info size={18} />
          <h2>{t('settings.about')}</h2>
        </div>
        <div className="settings-card">
          <div className="settings-row">
            <div className="settings-row-text">
              <div className="settings-row-label">Muse</div>
              <div className="settings-row-desc">
                {t('settings.version')}: {version ? `v${version}` : '—'}
                {appInfo?.platform ? ` • ${appInfo.platform}` : ''}
              </div>
            </div>
          </div>
          <UpdateCheckRow />
        </div>
      </section>
    </div>
  );
}
