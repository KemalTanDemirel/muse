import React, { useEffect, useRef, useState } from 'react';
import { X, Mic2, Music2 } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { getActiveLyricIndex, parseLrc } from '../services/lyrics';
import { isLocalTrack } from '../services/trackUtils';

export default function LyricsPanel() {
  const { currentTrack, currentTime, lyrics, showLyrics, setShowLyrics, seek } = usePlayer();
  const { t } = useSettings();
  const activeLineRef = useRef(null);
  const [localLyrics, setLocalLyrics] = useState(null);

  const trackId = currentTrack?.id || null;
  const localPath = isLocalTrack(currentTrack) ? currentTrack?.localPath : null;

  useEffect(() => {
    setLocalLyrics(null);
    if (!localPath || !showLyrics) return undefined;
    if (Array.isArray(lyrics) && lyrics.length > 0) return undefined;
    let active = true;
    const api = window.electronAPI;
    if (!api?.getLocalLyrics) return undefined;
    api.getLocalLyrics(localPath)
      .then(raw => {
        if (!active || !raw) return;
        try {
          const parsed = parseLrc(raw);
          if (Array.isArray(parsed) && parsed.length > 0) setLocalLyrics(parsed);
        } catch {}
      })
      .catch(() => {});
    return () => { active = false; };
  }, [localPath, trackId, showLyrics, lyrics]);

  const lines = (Array.isArray(lyrics) && lyrics.length > 0) ? lyrics : (localLyrics || []);
  const activeIndex = getActiveLyricIndex(lines, currentTime);

  useEffect(() => {
    if (activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  if (!showLyrics) return null;

  const isLocal = isLocalTrack(currentTrack);

  return (
    <div className="lyrics-overlay">
      <div className="lyrics-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          <Mic2 size={24} color="var(--color-primary)" style={{ flexShrink: 0 }} />
          <h2 className="lyrics-title" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {t('lyrics.title')}: <span style={{ color: 'var(--color-text-base)' }}>{currentTrack?.title || t('player.selectTrack')}</span>
          </h2>
        </div>
        <button
          className="nav-history-btn"
          onClick={() => setShowLyrics(false)}
          title={t('common.close')}
        >
          <X size={20} />
        </button>
      </div>

      <div className="lyrics-lines">
        {lines.length > 0 ? (
          lines.map((line, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div
                key={idx}
                ref={isActive ? activeLineRef : null}
                className={`lyrics-line ${isActive ? 'active' : ''}`}
                onClick={() => seek(line.time)}
              >
                {line.text}
              </div>
            );
          })
        ) : (
          <div className="lyrics-empty">
            <Music2 size={34} style={{ opacity: 0.35 }} />
            <div>{isLocal ? t('lyrics.localHint') : t('lyrics.notFound')}</div>
          </div>
        )}
      </div>
    </div>
  );
}
