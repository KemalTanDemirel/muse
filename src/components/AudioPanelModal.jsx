import React, { useState, useEffect, useRef } from 'react';
import { X, SlidersHorizontal, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { useSettings } from '../context/SettingsContext';
import { usePlayer } from '../context/PlayerContext';
import { useToast } from '../context/ToastContext';

const EQ_LABELS = [
  ['audioPanel.band60', '60'],
  ['audioPanel.band170', '170'],
  ['audioPanel.band350', '350'],
  ['audioPanel.band1000', '1k'],
  ['audioPanel.band3500', '3.5k'],
  ['audioPanel.band10000', '10k'],
];

const PRESETS = {
  flat: [0, 0, 0, 0, 0, 0],
  bass: [6, 4, 2, 0, 0, 0],
  rock: [3, 2, -1, -1, 2, 3],
  pop: [-1, 1, 3, 3, 1, -1],
  vocal: [-2, -1, 0, 3, 4, 2],
  electronic: [4, 3, 0, -1, 2, 4],
};

export default function AudioPanelModal({ onClose }) {
  const { settings, updateSettings, t } = useSettings();
  const { volume, isMuted, changeVolume, toggleMute } = usePlayer();
  const { showToast } = useToast();
  const [devices, setDevices] = useState([]);
  const [devicesLoaded, setDevicesLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        if (!navigator.mediaDevices?.enumerateDevices) { if (!cancelled) setDevicesLoaded(true); return; }
        const list = await navigator.mediaDevices.enumerateDevices();
        if (cancelled) return;
        const outputs = list.filter(d => d.kind === 'audiooutput');
        setDevices(outputs);
        setDevicesLoaded(true);
      } catch {
        if (!cancelled) setDevicesLoaded(true);
      }
    };
    load();
    navigator.mediaDevices?.addEventListener?.('devicechange', load);
    return () => {
      cancelled = true;
      navigator.mediaDevices?.removeEventListener?.('devicechange', load);
    };
  }, []);

  const handleOutputChange = async (e) => {
    const id = e.target.value;
    updateSettings({ outputDeviceId: id });
    try {
      const audioEl = document.querySelector('audio');
      if (audioEl && typeof audioEl.setSinkId === 'function') {
        await audioEl.setSinkId(id || '');
      }
    } catch {
      showToast(t('audioPanel.deviceError'), 'error');
    }
  };

  const setEqBand = (index, value) => {
    const next = [...(settings.eqGains || [0, 0, 0, 0, 0, 0])];
    next[index] = Number(value) || 0;
    updateSettings({ eqGains: next });
  };

  const applyPreset = (name) => {
    updateSettings({ eqGains: [...PRESETS[name]], eqEnabled: true });
  };

  const presetActive = (name) => {
    const g = settings.eqGains || [];
    return PRESETS[name].every((v, i) => Number(g[i] || 0) === v);
  };

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="modal-content modal-wide" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div className="modal-head-title">
            <span className="modal-head-icon"><SlidersHorizontal size={18} /></span>
            <div>
              <div className="modal-head-main">{t('audioPanel.title')}</div>
              <div className="modal-head-sub">{t('audioPanel.eqHint')}</div>
            </div>
          </div>
          <button className="nav-history-btn" onClick={onClose} title={t('common.close')}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body audio-panel">
          {/* Master volume */}
          <section className="audio-section">
            <div className="audio-section-head">
              <h3>{t('audioPanel.masterVolume')}</h3>
              <button className="ctrl-btn" onClick={toggleMute} title={t('player.mute')}>
                {isMuted || volume === 0 ? <VolumeX size={17} /> : <Volume2 size={17} />}
              </button>
            </div>
            <div className="audio-slider-row">
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={isMuted ? 0 : volume}
                onChange={(e) => changeVolume(parseFloat(e.target.value))}
                className="range-input"
              />
              <span className="range-value">{Math.round((isMuted ? 0 : volume) * 100)}%</span>
            </div>
          </section>

          {/* Equalizer */}
          <section className="audio-section">
            <div className="audio-section-head">
              <h3>{t('audioPanel.equalizer')}</h3>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.eqEnabled}
                  onChange={(e) => updateSettings({ eqEnabled: e.target.checked })}
                />
                <span className="switch-track" />
                <span className="switch-label">{t('audioPanel.eqEnable')}</span>
              </label>
            </div>
            <div className={`eq-presets ${settings.eqEnabled ? '' : 'dimmed'}`}>
              {Object.keys(PRESETS).map(name => (
                <button
                  key={name}
                  className={`tag-btn ${presetActive(name) && settings.eqEnabled ? 'active' : ''}`}
                  onClick={() => applyPreset(name)}
                >
                  {t(`audioPanel.preset.${name}`)}
                </button>
              ))}
              <button
                className="tag-btn eq-reset"
                onClick={() => updateSettings({ eqGains: [0, 0, 0, 0, 0, 0] })}
                title={t('audioPanel.reset')}
              >
                <RotateCcw size={12} /> {t('audioPanel.reset')}
              </button>
            </div>
            <div className={`eq-bands ${settings.eqEnabled ? '' : 'dimmed'}`}>
              {EQ_LABELS.map(([labelKey, freq], i) => {
                const val = Number((settings.eqGains || [])[i]) || 0;
                return (
                  <div key={freq} className="eq-band">
                    <span className="eq-value">{val > 0 ? `+${val}` : val} dB</span>
                    <input
                      type="range"
                      min="-12"
                      max="12"
                      step="1"
                      value={settings.eqEnabled ? val : 0}
                      disabled={!settings.eqEnabled}
                      onChange={(e) => setEqBand(i, e.target.value)}
                      className="range-input range-vertical"
                      orient="vertical"
                    />
                    <span className="eq-freq">{t(labelKey)}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ReplayGain + Crossfade + Gapless */}
          <section className="audio-section">
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-label">{t('audioPanel.replayGain')}</div>
                <div className="settings-row-desc">{t('audioPanel.replayGainAlbum')} / {t('audioPanel.replayGainTrack')}</div>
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
                <div className="settings-row-label">{t('audioPanel.crossfade')}</div>
                <div className="settings-row-desc">
                  {settings.crossfadeSeconds > 0
                    ? `${settings.crossfadeSeconds} ${t('common.seconds')}`
                    : t('audioPanel.crossfadeOff')}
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
                <div className="settings-row-label">{t('audioPanel.gapless')}</div>
                <div className="settings-row-desc">{t('settings.gaplessDesc')}</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.gapless}
                  onChange={(e) => updateSettings({ gapless: e.target.checked })}
                />
                <span className="switch-track" />
              </label>
            </div>
          </section>

          {/* Visualizer */}
          <section className="audio-section">
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-label">{t('audioPanel.visualizer')}</div>
                <div className="settings-row-desc">{t('audioPanel.visualizerHint')}</div>
              </div>
              <label className="switch">
                <input
                  type="checkbox"
                  checked={settings.visualizerEnabled}
                  onChange={(e) => updateSettings({ visualizerEnabled: e.target.checked })}
                />
                <span className="switch-track" />
              </label>
            </div>
            {settings.visualizerEnabled && (
              <div className="audio-style-row">
                <button
                  className={`tag-btn ${settings.visualizerStyle === 'bars' ? 'active' : ''}`}
                  onClick={() => updateSettings({ visualizerStyle: 'bars' })}
                >
                  {t('audioPanel.visualizerStyleBars')}
                </button>
                <button
                  className={`tag-btn ${settings.visualizerStyle === 'wave' ? 'active' : ''}`}
                  onClick={() => updateSettings({ visualizerStyle: 'wave' })}
                >
                  {t('audioPanel.visualizerStyleWave')}
                </button>
              </div>
            )}
          </section>

          {/* Output device */}
          <section className="audio-section">
            <div className="settings-row">
              <div className="settings-row-text">
                <div className="settings-row-label">{t('audioPanel.outputDevice')}</div>
                <div className="settings-row-desc">
                  {devicesLoaded && devices.length === 0 ? t('audioPanel.noDevices') : t('audioPanel.outputDeviceHint')}
                </div>
              </div>
              <select
                className="form-input settings-select"
                value={settings.outputDeviceId || ''}
                onChange={handleOutputChange}
              >
                <option value="">{t('audioPanel.defaultDevice')}</option>
                {devices.map((d, i) => (
                  <option key={d.deviceId || i} value={d.deviceId}>
                    {d.label || `Speaker ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>
          </section>
        </div>

        <div className="modal-foot">
          <button className="btn-primary btn-inline" onClick={onClose}>{t('common.close')}</button>
        </div>
      </div>
    </div>
  );
}
