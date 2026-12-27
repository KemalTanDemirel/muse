import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { Storage } from '../services/storage';
import { translate } from '../services/i18n';

const SettingsContext = createContext(null);

export const DEFAULT_SETTINGS = {
  language: 'tr',
  theme: 'dark',
  crossfadeSeconds: 0,
  gapless: true,
  replayGainMode: 'off',
  eqEnabled: false,
  eqGains: [0, 0, 0, 0, 0, 0],
  visualizerEnabled: false,
  visualizerStyle: 'bars',
  autoContinueSimilar: true,
  lastFmScrobble: true,
  lastFmNowPlaying: true,
  outputDeviceId: '',
};

export const THEMES = ['dark', 'midnight', 'amoled', 'light'];

function sanitizeSettings(raw) {
  const s = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === 'object' ? raw : {}) };
  if (!['tr', 'en'].includes(s.language)) s.language = 'tr';
  if (!THEMES.includes(s.theme)) s.theme = 'dark';
  const cf = Number(s.crossfadeSeconds);
  s.crossfadeSeconds = Number.isFinite(cf) ? Math.min(12, Math.max(0, cf)) : 0;
  s.gapless = !!s.gapless;
  if (!['off', 'track', 'album'].includes(s.replayGainMode)) s.replayGainMode = 'off';
  s.eqEnabled = !!s.eqEnabled;
  const gains = Array.isArray(s.eqGains) ? s.eqGains : [];
  s.eqGains = Array.from({ length: 6 }, (_, i) => {
    const v = Number(gains[i]);
    return Number.isFinite(v) ? Math.min(12, Math.max(-12, v)) : 0;
  });
  s.visualizerEnabled = !!s.visualizerEnabled;
  if (!['bars', 'wave'].includes(s.visualizerStyle)) s.visualizerStyle = 'bars';
  s.autoContinueSimilar = s.autoContinueSimilar !== false;
  s.lastFmScrobble = s.lastFmScrobble !== false;
  s.lastFmNowPlaying = s.lastFmNowPlaying !== false;
  s.outputDeviceId = typeof s.outputDeviceId === 'string' ? s.outputDeviceId : '';
  return s;
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(() => sanitizeSettings(Storage.getSettings()));

  useEffect(() => {
    Storage.saveSettings(settings);
  }, [settings]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', settings.theme);
    root.setAttribute('lang', settings.language);
  }, [settings.theme, settings.language]);

  const updateSettings = useCallback((patch) => {
    setSettings(prev => {
      const nextPatch = typeof patch === 'function' ? patch(prev) : patch;
      return sanitizeSettings({ ...prev, ...(nextPatch || {}) });
    });
  }, []);

  const t = useCallback((key, vars) => translate(settings.language, key, vars), [settings.language]);

  const value = useMemo(() => ({
    settings,
    updateSettings,
    setLanguage: (language) => updateSettings({ language }),
    setTheme: (theme) => updateSettings({ theme }),
    t,
    lang: settings.language,
  }), [settings, updateSettings, t]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings() {
  const ctx = useContext(SettingsContext);
  if (!ctx) throw new Error('useSettings must be used within SettingsProvider');
  return ctx;
}
