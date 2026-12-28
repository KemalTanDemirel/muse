import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, Heart, X, RefreshCw, Radio as RadioIcon } from 'lucide-react';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { searchStationsPage, getTopStations, getTags, registerClick } from '../services/radio';
import { Storage } from '../services/storage';

const PAGE_SIZE = 60;
const TOP_COUNT = 40;
const TAG_LIMIT = 20;

const SORTS = [
  { value: 'votes', label: 'radio.sortVotes' },
  { value: 'clickcount', label: 'radio.sortClicks' },
  { value: 'bitrate', label: 'radio.sortBitrate' },
  { value: 'name', label: 'radio.sortName' },
];

export default function RadioView() {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { t } = useSettings();

  const [mode, setMode] = useState('all');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeTag, setActiveTag] = useState('');
  const [sort, setSort] = useState('votes');
  const [stations, setStations] = useState([]);
  const [tags, setTags] = useState([]);
  const [favorites, setFavorites] = useState(() => Storage.getRadioFavorites());
  const [recent, setRecent] = useState(() => Storage.getRadioRecent());
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [imgErrors, setImgErrors] = useState(() => new Set());
  const [reloadNonce, setReloadNonce] = useState(0);
  const offsetRef = useRef(0);
  const debounceRef = useRef(null);

  // Debounce the search input (400ms)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(query.trim()), 400);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  // Radio Browser tags, loaded once
  useEffect(() => {
    let cancelled = false;
    getTags(24)
      .then(list => { if (!cancelled) setTags((list || []).slice(0, TAG_LIMIT)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  // Main station load: initial top stations, fresh load on filter change
  useEffect(() => {
    if (mode !== 'all') return undefined;
    let cancelled = false;
    setError(false);
    setLoading(true);
    const run = async () => {
      try {
        const isDefault = !debouncedQuery && !activeTag && sort === 'votes';
        let list = [];
        let rawCount = 0;
        if (isDefault) {
          list = await getTopStations(TOP_COUNT);
        } else {
          const page = await searchStationsPage({ query: debouncedQuery, tag: activeTag, order: sort, limit: PAGE_SIZE, offset: 0 });
          list = page.tracks || [];
          rawCount = page.rawCount || 0;
        }
        if (cancelled) return;
        // Server offset counts raw stations (before client-side HLS/broken filtering).
        offsetRef.current = PAGE_SIZE;
        setStations(list || []);
        setHasMore(!isDefault && rawCount >= PAGE_SIZE);
        setLoading(false);
      } catch {
        if (cancelled) return;
        offsetRef.current = 0;
        setStations([]);
        setHasMore(false);
        setError(true);
        setLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [mode, debouncedQuery, activeTag, sort, reloadNonce]);

  // Refresh persisted lists when switching tabs
  useEffect(() => {
    if (mode === 'favorites') setFavorites(Storage.getRadioFavorites());
    if (mode === 'recent') setRecent(Storage.getRadioRecent());
  }, [mode]);

  const handleLoadMore = useCallback(async () => {
    if (loading || loadingMore || mode !== 'all') return;
    setLoadingMore(true);
    try {
      const page = await searchStationsPage({ query: debouncedQuery, tag: activeTag, order: sort, limit: PAGE_SIZE, offset: offsetRef.current });
      offsetRef.current += PAGE_SIZE;
      const incoming = page.tracks || [];
      setStations(prev => {
        const seen = new Set(prev.map(item => item.id));
        const merged = [...prev];
        for (const track of incoming) {
          if (!seen.has(track.id)) {
            seen.add(track.id);
            merged.push(track);
          }
        }
        return merged;
      });
      setHasMore((page.rawCount || 0) >= PAGE_SIZE);
    } catch {
      // Keep the loaded stations; just stop the spinner
      setHasMore(false);
    } finally {
      setLoadingMore(false);
    }
  }, [loading, loadingMore, mode, debouncedQuery, activeTag, sort]);

  const handlePlay = useCallback((track) => {
    playTrack(track, [track], 0);
    if (track?.stationUuid) registerClick(track.stationUuid).catch(() => {});
    Storage.pushRadioRecent(track);
    setRecent(Storage.getRadioRecent());
  }, [playTrack]);

  const handlePlayClick = useCallback((track) => {
    if (currentTrack?.id === track.id && isPlaying) togglePlay();
    else handlePlay(track);
  }, [currentTrack, isPlaying, togglePlay, handlePlay]);

  const handleToggleFavorite = useCallback((track) => {
    const next = Storage.toggleRadioFavorite(track);
    setFavorites(next);
  }, []);

  const handleRemoveRecent = useCallback((track) => {
    const next = recent.filter(item => item.id !== track.id);
    setRecent(next);
    Storage.saveRadioRecent(next);
  }, [recent]);

  const handleImgError = useCallback((id) => {
    setImgErrors(prev => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  const isFav = useCallback((track) => favorites.some(item => item.id === track.id), [favorites]);

  const renderGrid = (list, { showFav, showRemove }) => (
    <div className="radio-grid">
      {list.map(track => {
        const isCurrent = currentTrack?.id === track.id;
        const fav = isFav(track);
        const hasImg = track.imageUrl && !imgErrors.has(track.id);
        const subParts = [track.country, track.bitrate ? `${track.bitrate} kbps` : ''].filter(Boolean);
        const genreText = (track.genres || []).slice(0, 2).join(', ');
        return (
          <div key={track.id} className={`radio-card ${isCurrent ? 'active' : ''}`}>
            <div className="radio-card-img" onClick={() => handlePlay(track)}>
              {hasImg ? (
                <img
                  src={track.imageUrl}
                  alt={track.title || ''}
                  loading="lazy"
                  onError={() => handleImgError(track.id)}
                />
              ) : (
                <RadioIcon size={36} style={{ opacity: 0.5 }} />
              )}
              <button
                className="radio-card-play"
                onClick={(e) => { e.stopPropagation(); handlePlayClick(track); }}
                title={isCurrent && isPlaying ? t('common.pause') : t('common.play')}
              >
                {isCurrent && isPlaying
                  ? <Pause size={20} fill="#000" />
                  : <Play size={20} fill="#000" style={{ marginLeft: '3px' }} />}
              </button>
              {showFav && (
                <button
                  className={`radio-card-fav ${fav ? 'active' : ''}`}
                  onClick={(e) => { e.stopPropagation(); handleToggleFavorite(track); }}
                  title={t('radio.favorites')}
                >
                  <Heart size={15} fill={fav ? 'currentColor' : 'none'} />
                </button>
              )}
              {showRemove && (
                <button
                  className="radio-card-fav"
                  onClick={(e) => { e.stopPropagation(); handleRemoveRecent(track); }}
                  title={t('common.remove')}
                >
                  <X size={15} />
                </button>
              )}
              <span className="live-badge">{t('radio.live')}</span>
            </div>
            <div className="radio-card-name" title={track.title || ''}>{track.title}</div>
            <div className="radio-card-sub">{subParts.join(' • ')}</div>
            {genreText && <div className="radio-card-sub">{genreText}</div>}
          </div>
        );
      })}
    </div>
  );

  const list = mode === 'favorites' ? favorites : mode === 'recent' ? recent : stations;
  const emptyText = mode === 'favorites'
    ? t('radio.emptyFav')
    : mode === 'recent'
      ? t('radio.emptyRecent')
      : t('radio.emptySearch');

  return (
    <div className="view-content radio-view">
      <div className="radio-header">
        <div>
          <h1 className="radio-title">{t('radio.title')}</h1>
          <p className="radio-subtitle">{t('radio.subtitle')}</p>
        </div>
        <div className="radio-tabs">
          <button className={`radio-tab ${mode === 'all' ? 'active' : ''}`} onClick={() => setMode('all')}>{t('radio.all')}</button>
          <button className={`radio-tab ${mode === 'favorites' ? 'active' : ''}`} onClick={() => setMode('favorites')}>{t('radio.favorites')}</button>
          <button className={`radio-tab ${mode === 'recent' ? 'active' : ''}`} onClick={() => setMode('recent')}>{t('radio.recent')}</button>
        </div>
      </div>

      {mode === 'all' && (
        <div className="radio-toolbar">
          <input
            className="radio-search"
            type="text"
            value={query}
            placeholder={t('radio.searchPlaceholder')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          />
          <select
            className="radio-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {SORTS.map(option => (
              <option key={option.value} value={option.value}>{t(option.label)}</option>
            ))}
          </select>
        </div>
      )}

      {mode === 'all' && (
        <div className="radio-chips">
          <button
            className={`radio-chip ${activeTag === '' ? 'active' : ''}`}
            onClick={() => setActiveTag('')}
          >
            {t('radio.tags')}
          </button>
          {tags.map(tag => (
            <button
              key={tag.name}
              className={`radio-chip ${activeTag === tag.name ? 'active' : ''}`}
              onClick={() => setActiveTag(activeTag === tag.name ? '' : tag.name)}
              title={`${tag.name} (${tag.count})`}
            >
              {tag.name}
            </button>
          ))}
        </div>
      )}

      {loading && mode === 'all' ? (
        <div className="radio-empty">
          <RefreshCw size={32} className="spin" />
        </div>
      ) : error && mode === 'all' && list.length === 0 ? (
        <div className="radio-error">
          <div>{t('radio.error')}</div>
          <button onClick={() => {
            setError(false);
            setLoading(true);
            setStations([]);
            offsetRef.current = 0;
            setReloadNonce(n => n + 1);
          }}>
            {t('common.retry')}
          </button>
        </div>
      ) : list.length === 0 ? (
        <div className="radio-empty">
          <RadioIcon size={38} style={{ opacity: 0.35 }} />
          <div className="radio-empty-text">{emptyText}</div>
        </div>
      ) : (
        <>
          {renderGrid(list, {
            showFav: mode === 'all' || mode === 'favorites',
            showRemove: mode === 'recent',
          })}
          {mode === 'all' && hasMore && (
            <button className="radio-loadmore" onClick={handleLoadMore} disabled={loadingMore}>
              {loadingMore ? <RefreshCw size={14} className="spin" /> : t('radio.loadMore')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
