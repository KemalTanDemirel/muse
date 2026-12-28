import React, { useState, useEffect, useRef, useCallback } from 'react';
import { ArrowLeft, Disc3, Play, RefreshCw } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { trendingTracks, searchTracks } from '../services/audius';
import { searchAudio, getItemTracks } from '../services/archive';

const LIMIT = 30;
const ARCHIVE_ROWS = 24;
const DEBOUNCE_MS = 400;

const GENRES = [
  'Electronic',
  'Hip-Hop/Rap',
  'House',
  'Techno',
  'Lo-Fi',
  'Ambient',
  'Rock',
  'Pop',
  'Jazz',
  'Classical',
];

const ARCHIVE_SORTS = [
  { value: 'downloads desc', label: 'discover.sortDownloads' },
  { value: 'date desc', label: 'discover.sortNewest' },
];

const CC_BADGE_STYLE = {
  marginLeft: '6px',
  padding: '1px 6px',
  borderRadius: 'var(--radius-full)',
  border: '1px solid var(--color-border)',
  color: 'var(--color-text-subdued)',
  fontSize: '10px',
  fontWeight: 700,
  lineHeight: '14px',
  whiteSpace: 'nowrap',
};

export default function DiscoverView() {
  const { playTrack } = usePlayer();
  const { t } = useSettings();

  const [tab, setTab] = useState('audius');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [genre, setGenre] = useState('');
  const [sort, setSort] = useState('downloads desc');
  const [nonce, setNonce] = useState(0);

  const [audiusTracks, setAudiusTracks] = useState([]);
  const [audiusLoading, setAudiusLoading] = useState(true);
  const [audiusError, setAudiusError] = useState(false);

  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [archiveLoading, setArchiveLoading] = useState(true);
  const [archiveError, setArchiveError] = useState(false);

  const [selectedItem, setSelectedItem] = useState(null);
  const [itemTracks, setItemTracks] = useState([]);
  const [itemLoading, setItemLoading] = useState(false);
  const [itemError, setItemError] = useState(false);
  const [itemNonce, setItemNonce] = useState(0);

  const [imgErrors, setImgErrors] = useState(() => new Set());
  const debounceRef = useRef(null);

  // Debounce the shared search input (400ms)
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedQuery(query.trim()), DEBOUNCE_MS);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  const handleTab = useCallback((next) => {
    setTab(next);
    setQuery('');
    setDebouncedQuery('');
    setSelectedItem(null);
  }, []);

  const handleImgError = useCallback((id) => {
    setImgErrors(prev => {
      const next = new Set(prev);
      next.add(id);
      return next;
    });
  }, []);

  // Audius: trending on mount / genre change, search when a query is set
  useEffect(() => {
    if (tab !== 'audius') return undefined;
    let cancelled = false;
    setAudiusError(false);
    setAudiusLoading(true);
    const run = async () => {
      try {
        const q = debouncedQuery;
        const list = q
          ? await searchTracks(q, { limit: LIMIT })
          : await trendingTracks({ limit: LIMIT, genre });
        if (cancelled) return;
        setAudiusTracks(list || []);
        setAudiusLoading(false);
      } catch {
        if (cancelled) return;
        setAudiusTracks([]);
        setAudiusError(true);
        setAudiusLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [tab, debouncedQuery, genre, nonce]);

  // Internet Archive: item list (list mode only, skipped while an item is open)
  useEffect(() => {
    if (tab !== 'archive' || selectedItem) return undefined;
    let cancelled = false;
    setArchiveError(false);
    setArchiveLoading(true);
    const run = async () => {
      try {
        const res = await searchAudio({
          query: debouncedQuery,
          rows: ARCHIVE_ROWS,
          sort,
        });
        if (cancelled) return;
        setItems(res?.items || []);
        setTotal(res?.total || 0);
        setArchiveLoading(false);
      } catch {
        if (cancelled) return;
        setItems([]);
        setTotal(0);
        setArchiveError(true);
        setArchiveLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [tab, selectedItem, debouncedQuery, sort, nonce]);

  // Internet Archive: tracks of the opened item
  useEffect(() => {
    if (!selectedItem) return undefined;
    let cancelled = false;
    setItemError(false);
    setItemLoading(true);
    setItemTracks([]);
    const run = async () => {
      try {
        const list = await getItemTracks(selectedItem.id);
        if (cancelled) return;
        setItemTracks(list || []);
        setItemLoading(false);
      } catch {
        if (cancelled) return;
        setItemTracks([]);
        setItemError(true);
        setItemLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [selectedItem, itemNonce]);

  const handlePlayAll = useCallback(() => {
    if (itemTracks.length > 0) playTrack(itemTracks[0], itemTracks, 0);
  }, [itemTracks, playTrack]);

  const handleRetry = useCallback(() => {
    setNonce(n => n + 1);
  }, []);

  const renderItemCard = (item) => {
    const hasImg = item.imageUrl && !imgErrors.has(item.id);
    const yearText = item.year ? ` • ${item.year}` : '';
    return (
      <div key={item.id} className="media-card" onClick={() => setSelectedItem(item)}>
        <div className="card-img-wrapper">
          {hasImg ? (
            <img
              src={item.imageUrl}
              alt={item.title || ''}
              className="card-img"
              loading="lazy"
              onError={() => handleImgError(item.id)}
            />
          ) : (
            <Disc3 size={36} style={{ opacity: 0.5 }} />
          )}
        </div>
        <div className="card-title" title={item.title || ''}>{item.title}</div>
        <div className="card-subtitle" title={item.creator || ''}>
          {item.creator}{yearText}
          {item.licenseUrl && <span style={CC_BADGE_STYLE} title={item.licenseUrl}>CC</span>}
        </div>
      </div>
    );
  };

  const renderState = (loading, error, emptyText, onRetry) => {
    if (loading) {
      return (
        <div className="empty-panel">
          <RefreshCw size={32} className="spin" />
        </div>
      );
    }
    if (error) {
      return (
        <div className="empty-panel">
          <div>{t('discover.error')}</div>
          <button className="tag-btn" onClick={onRetry}>{t('common.retry')}</button>
        </div>
      );
    }
    return (
      <div className="empty-panel">
        <Disc3 size={38} style={{ opacity: 0.35 }} />
        <div className="empty-panel-title">{emptyText}</div>
      </div>
    );
  };

  const renderAudius = () => {
    const emptyText = debouncedQuery ? t('discover.emptySearch') : t('discover.empty');
    return (
      <>
        <div className="radio-toolbar">
          <input
            className="radio-search"
            type="text"
            value={query}
            placeholder={t('discover.searchAudius')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          />
        </div>
        <div className="radio-chips">
          <button
            className={`radio-chip ${genre === '' ? 'active' : ''}`}
            onClick={() => setGenre('')}
          >
            {t('discover.genres')}
          </button>
          {GENRES.map(g => (
            <button
              key={g}
              className={`radio-chip ${genre === g ? 'active' : ''}`}
              onClick={() => setGenre(g)}
            >
              {g}
            </button>
          ))}
        </div>
        <div className="section-header">
          <h2 className="section-title">
            {debouncedQuery ? t('discover.results') : t('discover.trending')}
          </h2>
        </div>
        {audiusLoading || audiusError || audiusTracks.length === 0 ? (
          renderState(audiusLoading, audiusError, emptyText, handleRetry)
        ) : (
          <TrackTable tracks={audiusTracks} showCover={true} showAlbum={false} />
        )}
      </>
    );
  };

  const renderArchiveList = () => {
    const emptyText = debouncedQuery ? t('discover.emptySearch') : t('discover.empty');
    return (
      <>
        <div className="radio-toolbar">
          <input
            className="radio-search"
            type="text"
            value={query}
            placeholder={t('discover.searchArchive')}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Escape') setQuery(''); }}
          />
          <select
            className="radio-sort"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            {ARCHIVE_SORTS.map(option => (
              <option key={option.value} value={option.value}>{t(option.label)}</option>
            ))}
          </select>
        </div>
        <div className="section-header">
          <h2 className="section-title">{t('discover.results')} ({total})</h2>
        </div>
        {archiveLoading || archiveError || items.length === 0 ? (
          renderState(archiveLoading, archiveError, emptyText, handleRetry)
        ) : (
          <div className="cards-grid">
            {items.map(renderItemCard)}
          </div>
        )}
      </>
    );
  };

  const renderArchiveDetail = () => {
    const item = selectedItem;
    const yearText = item?.year ? ` • ${item.year}` : '';
    return (
      <>
        <div>
          <button className="tag-btn" onClick={() => setSelectedItem(null)}>
            <ArrowLeft size={13} /> {t('discover.back')}
          </button>
        </div>
        <div className="section-header">
          <div>
            <h2 className="section-title" title={item?.title || ''}>{item?.title}</h2>
            <p className="card-subtitle">
              {item?.creator}{yearText}
              {item?.licenseUrl && <span style={CC_BADGE_STYLE} title={item.licenseUrl}>CC</span>}
              {` • ${t('detail.tracksCount', { count: itemTracks.length })}`}
            </p>
          </div>
          <button
            className="btn-primary btn-inline"
            onClick={handlePlayAll}
            disabled={itemLoading || itemError || itemTracks.length === 0}
          >
            <Play size={15} fill="#000" /> {t('common.playAll')}
          </button>
        </div>
        {itemLoading || itemError ? (
          renderState(itemLoading, itemError, '', () => setItemNonce(n => n + 1))
        ) : itemTracks.length === 0 ? (
          <div className="empty-panel">
            <Disc3 size={38} style={{ opacity: 0.35 }} />
            <div className="empty-panel-title">{t('track.noTracks')}</div>
          </div>
        ) : (
          <TrackTable tracks={itemTracks} showCover={true} showAlbum={true} />
        )}
      </>
    );
  };

  return (
    <div className="view-content discover-view">
      <div className="radio-header">
        <div>
          <h1 className="radio-title">{t('discover.title')}</h1>
          <p className="radio-subtitle">{t('discover.subtitle')}</p>
        </div>
        <div className="radio-tabs">
          <button
            className={`radio-tab ${tab === 'audius' ? 'active' : ''}`}
            onClick={() => handleTab('audius')}
          >
            {t('discover.tabAudius')}
          </button>
          <button
            className={`radio-tab ${tab === 'archive' ? 'active' : ''}`}
            onClick={() => handleTab('archive')}
          >
            {t('discover.tabArchive')}
          </button>
        </div>
      </div>
      {tab === 'audius' ? renderAudius() : (selectedItem ? renderArchiveDetail() : renderArchiveList())}
    </div>
  );
}
