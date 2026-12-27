import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Clock, Play, Pause, RotateCcw, Disc3, Music2, CalendarClock, Trash2
} from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { useToast } from '../context/ToastContext';
import { Storage } from '../services/storage';
import { formatLongDuration, formatTime } from '../services/trackUtils';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=100';

export default function StatsView({ libraryData, localTracks = [], onSelectArtist, onSelectAlbum }) {
  const { t, lang } = useSettings();
  const { showToast } = useToast();
  const { currentTrack, isPlaying, playTrack, togglePlay, offlineTracks } = usePlayer();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const onChange = () => setVersion(v => v + 1);
    window.addEventListener('muse:stats-changed', onChange);
    return () => window.removeEventListener('muse:stats-changed', onChange);
  }, []);

  const stats = useMemo(() => Storage.getStats(), [version]);
  const playHistory = useMemo(() => Storage.getPlayHistory(), [version]);

  const allTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...(libraryData?.tracks || []), ...localTracks, ...offlineTracks]) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [libraryData?.tracks, localTracks, offlineTracks]);

  const liveMap = useMemo(() => {
    const m = new Map();
    for (const tr of allTracks) if (!m.has(tr.id)) m.set(tr.id, tr);
    return m;
  }, [allTracks]);

  const resolveStatTrack = (id) => {
    const live = liveMap.get(id);
    if (live) return live;
    const st = stats.tracks[id];
    if (!st || !st.streamUrl) return null;
    return { ...st, hasCue: false };
  };

  const statTracks = useMemo(() => Object.values(stats.tracks || {}), [stats]);

  const topTracks = useMemo(() => (
    [...statTracks]
      .filter(st => (st.playCount || 0) > 0)
      .sort((a, b) => (b.playCount || 0) - (a.playCount || 0) || (b.totalTime || 0) - (a.totalTime || 0))
      .slice(0, 10)
      .map(st => ({ stat: st, track: resolveStatTrack(st.id), playCount: st.playCount || 0 }))
  ), [statTracks, liveMap, stats]);

  const topArtists = useMemo(() => {
    const map = new Map();
    for (const st of statTracks) {
      const name = (st.artist || '').trim() || t('common.unknownArtist');
      const key = name.toLocaleLowerCase('tr-TR');
      const e = map.get(key) || { name, playCount: 0, totalTime: 0, imageUrl: st.imageUrl || null };
      e.playCount += st.playCount || 0;
      e.totalTime += st.totalTime || 0;
      if (!e.imageUrl && st.imageUrl) e.imageUrl = st.imageUrl;
      map.set(key, e);
    }
    return [...map.values()]
      .filter(a => a.playCount > 0)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 8);
  }, [statTracks, t]);

  const topAlbums = useMemo(() => {
    const map = new Map();
    for (const st of statTracks) {
      const name = (st.album || '').trim();
      if (!name) continue;
      const artist = (st.albumArtist || st.artist || '').trim();
      const key = `${name.toLocaleLowerCase('tr-TR')}|${artist.toLocaleLowerCase('tr-TR')}`;
      const e = map.get(key) || { name, artist, playCount: 0, totalTime: 0, imageUrl: st.imageUrl || null };
      e.playCount += st.playCount || 0;
      e.totalTime += st.totalTime || 0;
      if (!e.imageUrl && st.imageUrl) e.imageUrl = st.imageUrl;
      map.set(key, e);
    }
    return [...map.values()]
      .filter(a => a.playCount > 0)
      .sort((a, b) => b.playCount - a.playCount)
      .slice(0, 8);
  }, [statTracks]);

  const last7Days = useMemo(() => {
    const locale = lang === 'en' ? 'en-US' : 'tr-TR';
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'short' });
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      const key = Storage.todayKey(d);
      days.push({
        key,
        label: fmt.format(d),
        dayNum: d.getDate(),
        seconds: Number(stats.daily?.[key]) || 0,
      });
    }
    return days;
  }, [stats, lang]);

  const maxDaySeconds = Math.max(60, ...last7Days.map(d => d.seconds));

  const recentHistory = useMemo(() => {
    const locale = lang === 'en' ? 'en-US' : 'tr-TR';
    const seen = new Set();
    const out = [];
    for (const entry of playHistory) {
      if (!entry?.id) continue;
      const stat = stats.tracks[entry.id];
      const track = resolveStatTrack(entry.id);
      const title = track?.title || stat?.title || '';
      if (!title) continue;
      const key = `${entry.id}-${entry.at}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const date = entry.at ? new Date(entry.at) : null;
      const when = date && !Number.isNaN(date.getTime())
        ? date.toLocaleString(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '';
      out.push({ entry, track: track || { ...(stat || {}), id: entry.id, title }, when });
      if (out.length >= 20) break;
    }
    return out;
  }, [playHistory, stats, liveMap, lang]);

  const uniqueArtists = topArtistsCount(statTracks);
  const uniqueTracks = Object.keys(stats.tracks || {}).length;
  const hasData = (stats.totalPlays || 0) > 0 || (stats.totalSeconds || 0) > 0 || statTracks.length > 0;

  const topTrackObjects = topTracks.map(x => x.track).filter(Boolean);
  const isTopPlaying = isPlaying && currentTrack && topTrackObjects.some(tr => tr.id === currentTrack.id);

  const handlePlayTop = () => {
    if (topTrackObjects.length === 0) return;
    if (isTopPlaying) togglePlay();
    else playTrack(topTrackObjects[0], topTrackObjects, 0);
  };

  const handleReset = () => {
    if (!window.confirm(t('stats.resetConfirm'))) return;
    Storage.resetStats();
    Storage.clearPlayHistory();
    setVersion(v => v + 1);
    showToast(t('stats.reset'), 'info');
    try { window.dispatchEvent(new CustomEvent('muse:stats-changed')); } catch {}
  };

  const handlePlayArtistTracks = (artistName) => {
    const tracks = allTracks.filter(tr => (tr.artist || '').toLocaleLowerCase('tr-TR').split(',').map(s => s.trim()).includes(artistName.toLocaleLowerCase('tr-TR')));
    if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
  };

  const handlePlayAlbumTracks = (album) => {
    const tracks = allTracks.filter(tr => (tr.album || '').toLocaleLowerCase('tr-TR') === album.name.toLocaleLowerCase('tr-TR'));
    if (tracks.length > 0) playTrack(tracks[0], tracks, 0);
  };

  return (
    <div className="view-content">
      <div className="page-head">
        <div>
          <h1 className="hero-greeting" style={{ marginBottom: 4 }}>{t('stats.title')}</h1>
          <div className="page-sub">{t('stats.subtitle')}</div>
        </div>
        {hasData && (
          <div className="page-head-actions">
            <button className="tag-btn danger" onClick={handleReset}>
              <Trash2 size={13} /> {t('stats.reset')}
            </button>
          </div>
        )}
      </div>

      {!hasData ? (
        <div className="empty-panel">
          <BarChart3 size={40} style={{ opacity: 0.35 }} />
          <div className="empty-panel-title">{t('stats.empty')}</div>
        </div>
      ) : (
        <>
          <div className="stat-cards">
            <div className="stat-card">
              <div className="stat-card-icon"><Clock size={18} /></div>
              <div className="stat-card-value">{formatLongDuration(stats.totalSeconds, t, lang)}</div>
              <div className="stat-card-label">{t('stats.totalTime')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon"><BarChart3 size={18} /></div>
              <div className="stat-card-value">{stats.totalPlays || 0}</div>
              <div className="stat-card-label">{t('stats.totalPlays')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon"><Music2 size={18} /></div>
              <div className="stat-card-value">{uniqueTracks}</div>
              <div className="stat-card-label">{t('stats.uniqueTracks')}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-icon"><Disc3 size={18} /></div>
              <div className="stat-card-value">{uniqueArtists}</div>
              <div className="stat-card-label">{t('stats.uniqueArtists')}</div>
            </div>
          </div>

          <div className="stats-grid">
            <section className="stat-panel">
              <div className="stat-panel-head">
                <h2 className="section-title">{t('stats.last7Days')}</h2>
                <span className="stat-panel-sub">
                  {formatLongDuration(last7Days.reduce((s, d) => s + d.seconds, 0), t, lang)}
                </span>
              </div>
              <div className="stat-bars">
                {last7Days.map(day => {
                  const pct = Math.max(2, Math.round((day.seconds / maxDaySeconds) * 100));
                  return (
                    <div
                      key={day.key}
                      className="stat-bar-col"
                      title={`${day.label} ${day.dayNum}: ${formatLongDuration(day.seconds, t, lang)}`}
                    >
                      <div className="stat-bar-track">
                        <div
                          className={`stat-bar-fill ${day.seconds === 0 ? 'empty' : ''}`}
                          style={{ height: `${day.seconds === 0 ? 2 : pct}%` }}
                        />
                      </div>
                      <span className="stat-bar-label">{day.label}</span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="stat-panel">
              <div className="stat-panel-head">
                <h2 className="section-title">{t('stats.recentHistory')}</h2>
                <CalendarClock size={16} style={{ opacity: 0.5 }} />
              </div>
              {recentHistory.length === 0 ? (
                <div className="stat-empty-mini">{t('stats.empty')}</div>
              ) : (
                <div className="stat-history">
                  {recentHistory.slice(0, 12).map(({ entry, track, when }, i) => (
                    <div
                      key={`${entry.id}-${entry.at}-${i}`}
                      className="stat-history-row"
                      onClick={() => {
                        if (!track?.unsupported && track?.streamUrl) playTrack(track, recentHistory.map(x => x.track), i);
                      }}
                    >
                      <img src={track.imageUrl || DEFAULT_COVER} alt="" className="stat-history-img" />
                      <div className="stat-history-info">
                        <div className="stat-history-title">{track.title}</div>
                        <div className="stat-history-sub">{track.artist}</div>
                      </div>
                      <span className="stat-history-when">{when}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <section>
            <div className="section-header">
              <h2 className="section-title">{t('stats.topTracks')}</h2>
              {topTrackObjects.length > 0 && (
                <button
                  className="tag-btn"
                  onClick={handlePlayTop}
                  title={isTopPlaying ? t('common.pause') : t('common.play')}
                >
                  {isTopPlaying ? <Pause size={13} /> : <Play size={13} />} {t('common.playAll')}
                </button>
              )}
            </div>
            {topTrackObjects.length > 0 ? (
              <TrackTable
                tracks={topTrackObjects}
                showCover={true}
                showAlbum={true}
                onSelectArtist={onSelectArtist}
                onSelectAlbum={onSelectAlbum}
              />
            ) : (
              <div className="stat-empty-mini">{t('stats.empty')}</div>
            )}
          </section>

          <div className="stats-grid">
            <section className="stat-panel">
              <div className="stat-panel-head">
                <h2 className="section-title">{t('stats.topArtists')}</h2>
              </div>
              {topArtists.length === 0 ? (
                <div className="stat-empty-mini">{t('stats.empty')}</div>
              ) : (
                <div className="stat-list">
                  {topArtists.map((artist, i) => (
                    <div key={artist.name} className="stat-row">
                      <span className="stat-rank">{i + 1}</span>
                      <img src={artist.imageUrl || DEFAULT_COVER} alt="" className={`stat-row-img ${'artist'}`} />
                      <div
                        className="stat-row-info clickable"
                        onClick={() => onSelectArtist?.(artist.name)}
                      >
                        <div className="stat-row-title">{artist.name}</div>
                        <div className="stat-row-sub">
                          {artist.playCount} {t('stats.plays')} • {formatLongDuration(artist.totalTime, t, lang)}
                        </div>
                      </div>
                      <button
                        className="action-icon-btn"
                        title={t('common.play')}
                        onClick={() => handlePlayArtistTracks(artist.name)}
                      >
                        <Play size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="stat-panel">
              <div className="stat-panel-head">
                <h2 className="section-title">{t('stats.topAlbums')}</h2>
              </div>
              {topAlbums.length === 0 ? (
                <div className="stat-empty-mini">{t('stats.empty')}</div>
              ) : (
                <div className="stat-list">
                  {topAlbums.map((album, i) => (
                    <div key={`${album.name}-${album.artist}`} className="stat-row">
                      <span className="stat-rank">{i + 1}</span>
                      <img src={album.imageUrl || DEFAULT_COVER} alt="" className="stat-row-img" />
                      <div
                        className="stat-row-info clickable"
                        onClick={() => onSelectAlbum?.({ id: null, name: album.name, artist: album.artist, imageUrl: album.imageUrl })}
                      >
                        <div className="stat-row-title">{album.name}</div>
                        <div className="stat-row-sub">
                          {album.artist} • {album.playCount} {t('stats.plays')}
                        </div>
                      </div>
                      <button
                        className="action-icon-btn"
                        title={t('common.play')}
                        onClick={() => handlePlayAlbumTracks(album)}
                      >
                        <Play size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}

function topArtistsCount(statTracks) {
  const set = new Set();
  for (const st of statTracks || []) {
    const name = (st.artist || '').trim();
    if (!name) continue;
    for (const part of name.split(',')) {
      const p = part.trim().toLocaleLowerCase('tr-TR');
      if (p) set.add(p);
    }
  }
  return set.size;
}
