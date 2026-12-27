import React, { useMemo, useState } from 'react';
import {
  Heart, History, BarChart3, Sparkles, Disc3, Calendar, Play, Pause, Music2
} from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { Storage } from '../services/storage';
import { getFilterOptions, getTrackGenres, normalizeText } from '../services/search';

const SMART_TYPES = [
  { type: 'liked', icon: Heart, gradient: 'linear-gradient(135deg, #450af5, #8e8ee5 55%, #c4efd9)' },
  { type: 'recent', icon: History, gradient: 'linear-gradient(135deg, #0f766e, #14b8a6 60%, #99f6e4)' },
  { type: 'mostPlayed', icon: BarChart3, gradient: 'linear-gradient(135deg, #b45309, #f59e0b 60%, #fde68a)' },
  { type: 'recentlyAdded', icon: Sparkles, gradient: 'linear-gradient(135deg, #6d28d9, #a855f7 60%, #e9d5ff)' },
  { type: 'byGenre', icon: Disc3, gradient: 'linear-gradient(135deg, #be123c, #f43f5e 60%, #fecdd3)' },
  { type: 'byYear', icon: Calendar, gradient: 'linear-gradient(135deg, #1d4ed8, #3b82f6 60%, #bfdbfe)' },
];

const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });

export default function SmartListView({
  smartType = null,
  libraryData,
  localTracks = [],
  onSelectSmart,
  onSelectArtist,
  onSelectAlbum,
}) {
  const { favorites, offlineTracks, currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { t, lang } = useSettings();
  const [genre, setGenre] = useState('');
  const [year, setYear] = useState('');

  const allTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...(libraryData.tracks || []), ...localTracks, ...offlineTracks]) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [libraryData.tracks, localTracks, offlineTracks]);

  const liveMap = useMemo(() => {
    const m = new Map();
    for (const tr of allTracks) if (!m.has(tr.id)) m.set(tr.id, tr);
    return m;
  }, [allTracks]);

  const stats = useMemo(() => Storage.getStats(), []);
  const playHistory = useMemo(() => Storage.getPlayHistory(), []);

  const options = useMemo(() => getFilterOptions(allTracks), [allTracks]);

  const resolvedTracks = useMemo(() => {
    if (!smartType) return [];
    const resolveStat = (id) => {
      const live = liveMap.get(id);
      if (live) return live;
      const st = stats.tracks[id];
      if (!st) return null;
      if (!st.streamUrl) return null;
      return { ...st, hasCue: false };
    };

    if (smartType === 'liked') {
      return (favorites || []).map(id => liveMap.get(id)).filter(Boolean);
    }
    if (smartType === 'recent') {
      const out = [];
      const seen = new Set();
      for (const entry of playHistory) {
        const id = entry?.id;
        if (!id || seen.has(id)) continue;
        const tr = resolveStat(id);
        if (!tr) continue;
        seen.add(id);
        out.push(tr);
      }
      if (out.length === 0) {
        return Object.values(stats.tracks)
          .filter(st => st.lastPlayed)
          .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0))
          .map(st => resolveStat(st.id))
          .filter(Boolean)
          .slice(0, 50);
      }
      return out;
    }
    if (smartType === 'mostPlayed') {
      return Object.values(stats.tracks)
        .filter(st => (st.playCount || 0) > 0)
        .sort((a, b) => (b.playCount || 0) - (a.playCount || 0) || (b.lastPlayed || 0) - (a.lastPlayed || 0))
        .map(st => resolveStat(st.id))
        .filter(Boolean);
    }
    if (smartType === 'recentlyAdded') {
      return [...allTracks].sort((a, b) => {
        const ta = Number(a.addedAt) || Date.parse(a.dateCreated || '') || 0;
        const tb = Number(b.addedAt) || Date.parse(b.dateCreated || '') || 0;
        return tb - ta || collator.compare(a.title || '', b.title || '');
      });
    }
    if (smartType === 'byGenre') {
      if (!genre) {
        return [...allTracks].sort((a, b) => {
          const ga = getTrackGenres(a)[0] || '';
          const gb = getTrackGenres(b)[0] || '';
          return collator.compare(ga, gb) || collator.compare(a.artist || '', b.artist || '') || collator.compare(a.title || '', b.title || '');
        });
      }
      const target = normalizeText(genre);
      return allTracks.filter(tr => getTrackGenres(tr).some(g => normalizeText(g) === target));
    }
    if (smartType === 'byYear') {
      if (!year) {
        return [...allTracks]
          .filter(tr => tr.year)
          .sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0) || collator.compare(a.title || '', b.title || ''));
      }
      return allTracks.filter(tr => String(tr.year || '') === String(year));
    }
    return [];
  }, [smartType, favorites, playHistory, stats, liveMap, allTracks, genre, year]);

  /* ------------------------------ Overview ------------------------------- */

  if (!smartType) {
    return (
      <div className="view-content">
        <div className="page-head">
          <div>
            <h1 className="hero-greeting" style={{ marginBottom: 4 }}>{t('playlists.smart')}</h1>
            <div className="page-sub">{t('smart.subtitle')}</div>
          </div>
        </div>
        <div className="cards-grid">
          {SMART_TYPES.map(card => {
            const Icon = card.icon;
            return (
              <div key={card.type} className="media-card smart-card" onClick={() => onSelectSmart?.(card.type)}>
                <div className="card-img-wrapper smart-cover" style={{ background: card.gradient }}>
                  <Icon size={44} style={{ color: 'rgba(255,255,255,0.92)' }} />
                  <button
                    className="card-play-btn"
                    onClick={(e) => { e.stopPropagation(); onSelectSmart?.(card.type); }}
                    title={t(`smart.${card.type}`)}
                  >
                    <Play size={20} fill="#000" style={{ marginLeft: '2px' }} />
                  </button>
                </div>
                <div className="card-title">{t(`smart.${card.type}`)}</div>
                <div className="card-subtitle">
                  {card.type === 'byGenre'
                    ? t('smart.pickGenre')
                    : card.type === 'byYear'
                      ? t('smart.pickYear')
                      : t(`smart.${card.type}Desc`)}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const config = SMART_TYPES.find(c => c.type === smartType) || SMART_TYPES[0];
  const Icon = config.icon;
  const isThisPlaying = isPlaying && currentTrack && resolvedTracks.some(tr => tr.id === currentTrack.id);
  const description = smartType === 'byGenre'
    ? t('smart.byGenre')
    : smartType === 'byYear'
      ? t('smart.byYear')
      : t(`smart.${smartType}Desc`);

  const handlePlayAll = () => {
    const playable = resolvedTracks.filter(tr => tr && !tr.unsupported);
    if (playable.length === 0) return;
    if (isThisPlaying) togglePlay();
    else playTrack(playable[0], playable, 0);
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <div className="detail-cover smart-cover" style={{ background: config.gradient }}>
          <Icon size={84} style={{ color: 'rgba(255,255,255,0.92)' }} />
        </div>
        <div className="detail-info">
          <span className="detail-type">{t('smart.subtitle')}</span>
          <h1 className="detail-title">{t(`smart.${smartType}`)}</h1>
          <p className="smart-desc">{description}</p>
          <div className="detail-meta">
            <span>Muse</span>
            <span className="dot">•</span>
            <span>{t('smart.count', { count: resolvedTracks.length })}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayAll}
          disabled={resolvedTracks.length === 0}
          title={isThisPlaying ? t('common.pause') : t('common.play')}
        >
          {isThisPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>

        {smartType === 'byGenre' && (
          <div className="smart-filter">
            <label className="smart-filter-label">{t('smart.genre')}</label>
            <select
              className="form-input settings-select"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
            >
              <option value="">{t('smart.allGenres')}</option>
              {options.genres.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
        )}

        {smartType === 'byYear' && (
          <div className="smart-filter">
            <label className="smart-filter-label">{t('smart.year')}</label>
            <select
              className="form-input settings-select"
              value={year}
              onChange={(e) => setYear(e.target.value)}
            >
              <option value="">{t('smart.allYears')}</option>
              {options.years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        )}
      </div>

      {resolvedTracks.length > 0 ? (
        <TrackTable
          tracks={resolvedTracks}
          showCover={true}
          showAlbum={true}
          onSelectArtist={onSelectArtist}
          onSelectAlbum={onSelectAlbum}
        />
      ) : (
        <div className="empty-panel">
          <Music2 size={36} style={{ opacity: 0.35 }} />
          <div className="empty-panel-title">{t('smart.empty')}</div>
        </div>
      )}
    </div>
  );
}
