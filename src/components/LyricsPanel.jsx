import React, { useEffect, useRef } from 'react';
import { X, Mic2 } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { getActiveLyricIndex } from '../services/lyrics';

export default function LyricsPanel() {
  const { currentTrack, currentTime, lyrics, showLyrics, setShowLyrics, seek } = usePlayer();
  const activeLineRef = useRef(null);

  const activeIndex = getActiveLyricIndex(lyrics, currentTime);

  useEffect(() => {
    if (activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }
  }, [activeIndex]);

  if (!showLyrics) return null;

  return (
    <div className="lyrics-overlay">
      <div className="lyrics-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Mic2 size={24} color="#1ed760" />
          <h2 className="lyrics-title">
            Şarkı Sözleri: <span style={{ color: '#fff' }}>{currentTrack?.title}</span>
          </h2>
        </div>
        <button
          className="nav-history-btn"
          onClick={() => setShowLyrics(false)}
          title="Kapat"
        >
          <X size={20} />
        </button>
      </div>

      <div className="lyrics-lines">
        {lyrics && lyrics.length > 0 ? (
          lyrics.map((line, idx) => {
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
          <div style={{ color: '#888', fontSize: '20px', marginTop: '40px' }}>
            Bu parça için Jellyfin üzerinde şarkı sözü (LRC) bulunamadı.
          </div>
        )}
      </div>
    </div>
  );
}
