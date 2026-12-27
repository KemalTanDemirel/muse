import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search as SearchIcon, Loader2, Clock, Play } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { getArtists, getAlbums, getTracks } from '../services/jellyfin';
import { Storage } from '../services/storage';
import {
  searchTracks, albumSearchScore, artistSearchScore, normalizeText
} from '../services/search';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200';

function dedupeBy(list, keyFn) {
  const seen = new Set();
  const out = [];
  for (const item of list || []) {
    if (!item) continue;
    const key = keyFn(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export default function SearchView({ searchQuery, setSearchQuery, libraryData, localTracks = [], onSelectAlbum, onSelectArtist }) {
  const [filterType, setFilterType] = useState('all');
  const [history, setHistory] = useState(() => Storage.getSearchHistory());
  const { playTrack } = usePlayer();
  const { isConnected, serverUrl, token, userId } = useAuth();
  const { t } = useSettings();

  const [serverResults, setServerResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [serverFailed, setServerFailed] = useState(false);
  const debounceRef = useRef(null);
  const historyTimerRef = useRef(null);
  const searchIdRef = useRef(0);

  const query = (searchQuery || '').trim();

  // Reset filter tab when the query changes drastically
  useEffect(() => {
    setHistory(Storage.getSearchHistory());
  }, [query]);

  // Server-side search when connected, merged with local fuzzy results
  useEffect(() => {
    const searchId = ++searchIdRef.current;
    if (!query || !isConnected || !serverUrl || !token || !userId) {
      setServerResults(null);
      setServerFailed(false);
      setIsSearching(false);
      return undefined;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsSearching(true);
    setServerFailed(false);
    debounceRef.current = setTimeout(async () => {
      try {
        const [tracks, albums, artists] = await Promise.all([
          getTracks(serverUrl, token, userId, '', '', '', query, 50),
          getAlbums(serverUrl, token, userId, '', '', query, 50),
          getArtists(serverUrl, token, userId, '', query, 50),
        ]);
        if (searchId !== searchIdRef.current) return;
        setServerResults({ tracks, albums, artists });
        setServerFailed(false);
      } catch {
        if (searchId !== searchIdRef.current) return;
        setServerResults(null);
        setServerFailed(true);
      } finally {
        if (searchId === searchIdRef.current) setIsSearching(false);
      }
    }, 320);
    return () => clearTimeout(debounceRef.current);
  }, [query, isConnected, serverUrl, token, userId]);

  // Save search history after the user stops typing
  useEffect(() => {
    if (historyTimerRef.current) clearTimeout(historyTimerRef.current);
    if (query.length < 2) return undefined;
    historyTimerRef.current = setTimeout(() => {
      Storage.pushSearchHistory(query);
      setHistory(Storage.getSearchHistory());
    }, 900);
    return () => clearTimeout(historyTimerRef.current);
  }, [query]);

  const serverTracks = libraryData.tracks || [];
  const allTracks = useMemo(() => dedupeBy([...serverTracks, ...localTracks], tr => tr.id), [serverTracks, localTracks]);

  const localTrackMatches = useMemo(
    () => (query ? searchTracks(allTracks, query) : []),
    [allTracks, query]
  );

  const localAlbumMatches = useMemo(() => {
    if (!query) return [];
    const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
    return (libraryData.albums || [])
      .map(a => ({ a, score: albumSearchScore(a, query) }))
      .filter(x => x.score > 0)
      .sort((x, y) => y.score - x.score || collator.compare(x.a.name || '', y.a.name || ''))
      .map(x => x.a);
  }, [libraryData.albums, query]);

  const localArtistMatches = useMemo(() => {
    if (!query) return [];
    const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
    return (libraryData.artists || [])
      .map(a => ({ a, score: artistSearchScore(a, query) }))
      .filter(x => x.score > 0)
      .sort((x, y) => y.score - x.score || collator.compare(x.a.name || '', y.a.name || ''))
      .map(x => x.a);
  }, [libraryData.artists, query]);

  let tracks;
  let albums;
  let artists;
  if (serverResults) {
    tracks = dedupeBy([...localTrackMatches, ...serverResults.tracks], tr => tr.id);
    albums = dedupeBy(
      [...localAlbumMatches, ...serverResults.albums],
      a => a.id || `${normalizeText(a.name)}|${normalizeText(a.artist || '')}`
    );
    artists = dedupeBy(
      [...localArtistMatches, ...serverResults.artists],
      a => a.id || normalizeText(a.name)
    );
  } else {
    tracks = localTrackMatches;
    albums = localAlbumMatches;
    artists = localArtistMatches;
  }

  const topResult = tracks[0]
    ? { type: 'track', item: tracks[0] }
    : albums[0]
      ? { type: 'album', item: albums[0] }
      : artists[0]
        ? { type: 'artist', item: artists[0] }
        : null;

  const handlePickHistory = (item) => {
    setSearchQuery(item);
  };

  const handleClearHistory = () => {
    Storage.clearSearchHistory();
    setHistory([]);
  };

  return (
    <div className="view-content">
      {query && (
        <div className="search-filter-row">
          <button className={`tag-btn ${filterType === 'all' ? 'active' : ''}`} onClick={() => setFilterType('all')}>{t('search.all')}</button>
          <button className={`tag-btn ${filterType === 'tracks' ? 'active' : ''}`} onClick={() => setFilterType('tracks')}>{t('search.tracks')} ({tracks.length})</button>
          <button className={`tag-btn ${filterType === 'albums' ? 'active' : ''}`} onClick={() => setFilterType('albums')}>{t('search.albums')} ({albums.length})</button>
          <button className={`tag-btn ${filterType === 'artists' ? 'active' : ''}`} onClick={() => setFilterType('artists')}>{t('search.artists')} ({artists.length})</button>
          {isSearching && (
            <span className="search-status searching">
              <Loader2 size={14} className="spin" /> {t('search.searchingServer')}
            </span>
          )}
          {serverResults && query && !isSearching && (
            <span className="search-status">{t('search.serverResults')}</span>
          )}
          {serverFailed && query && !isSearching && (
            <span className="search-status warn">{t('search.serverFailed')}</span>
          )}
        </div>
      )}

      {query ? (
        <>
          {tracks.length === 0 && albums.length === 0 && artists.length === 0 && !isSearching ? (
            <div className="empty-panel">
              <SearchIcon size={38} style={{ opacity: 0.3 }} />
              <div className="empty-panel-title">{t('search.noResults', { query })}</div>
              {!isConnected && <div className="empty-panel-sub">{t('search.offlineHint')}</div>}
            </div>
          ) : (
            <>
              {filterType === 'all' && topResult && (
                <div className="search-top-grid">
                  <div>
                    <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('search.topResult')}</h2>
                    <div
                      className="media-card search-top-card"
                      onClick={() => {
                        const { type, item } = topResult;
                        if (type === 'track') playTrack(item, tracks, 0);
                        else if (type === 'album') onSelectAlbum(item);
                        else onSelectArtist(item);
                      }}
                    >
                      <img
                        src={topResult.item.imageUrl || DEFAULT_COVER}
                        alt={topResult.item.title || topResult.item.name}
                        className={`search-top-img ${topResult.type === 'artist' ? 'artist' : ''}`}
                      />
                      <div className="search-top-name">{topResult.item.title || topResult.item.name}</div>
                      <div className="search-top-type">
                        {topResult.type === 'track'
                          ? `${t('stats.track')} • ${topResult.item.artist || t('common.unknownArtist')}`
                          : topResult.type === 'album'
                            ? `${t('stats.album')} • ${topResult.item.artist || ''}`
                            : t('stats.artist')}
                      </div>
                      {topResult.type === 'track' && !topResult.item.unsupported && (
                        <button
                          className="search-top-play"
                          onClick={(e) => { e.stopPropagation(); playTrack(topResult.item, tracks, 0); }}
                          title={t('common.play')}
                        >
                          <Play size={20} fill="#000" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('search.tracks')}</h2>
                    <TrackTable
                      tracks={tracks.slice(0, 4)}
                      showCover={true}
                      onSelectArtist={onSelectArtist}
                      onSelectAlbum={onSelectAlbum}
                    />
                  </div>
                </div>
              )}

              {(filterType === 'tracks' || (filterType === 'all' && tracks.length > 4)) && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>
                    {filterType === 'tracks' ? t('search.allTracks') : t('search.otherTracks')}
                  </h2>
                  <TrackTable
                    tracks={filterType === 'tracks' ? tracks : tracks.slice(4)}
                    showCover={true}
                    onSelectArtist={onSelectArtist}
                    onSelectAlbum={onSelectAlbum}
                  />
                </div>
              )}

              {(filterType === 'all' || filterType === 'albums') && albums.length > 0 && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('search.albums')}</h2>
                  <div className="cards-grid">
                    {albums.map(album => (
                      <AlbumCard
                        key={album.id || `${album.name}-${album.artist}`}
                        album={album}
                        onClick={() => onSelectAlbum(album)}
                        onPlay={() => {
                          const aTracks = allTracks.filter(tr =>
                            (album.id && tr.albumId === album.id)
                            || (normalizeText(tr.album) === normalizeText(album.name)
                              && (!album.artist || normalizeText(tr.albumArtist || tr.artist) === normalizeText(album.artist)))
                          );
                          if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {(filterType === 'all' || filterType === 'artists') && artists.length > 0 && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('search.artists')}</h2>
                  <div className="cards-grid">
                    {artists.map(artist => (
                      <ArtistCard
                        key={artist.id || artist.name}
                        artist={artist}
                        onClick={() => onSelectArtist(artist)}
                        onPlay={() => {
                          const aTracks = allTracks.filter(tr =>
                            (artist.id && tr.artistId === artist.id)
                            || String(tr.artist || '').split(',').map(s => normalizeText(s)).includes(normalizeText(artist.name))
                          );
                          if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="search-empty">
          <SearchIcon size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <h3>{t('search.emptyTitle')}</h3>
          <p>{isConnected ? t('search.emptyHint') : t('search.emptyHintOffline')}</p>

          {history.length > 0 && (
            <div className="search-empty-history">
              <div className="search-empty-history-head">
                <span><Clock size={13} /> {t('search.historyTitle')}</span>
                <button onClick={handleClearHistory}>{t('topbar.clearHistory')}</button>
              </div>
              <div className="search-history-chips">
                {history.map((item, i) => (
                  <button key={`${item}-${i}`} className="search-history-chip" onClick={() => handlePickHistory(item)}>
                    <Clock size={12} /> {item}
                  </button>
                ))}
              </div>
              <div className="search-empty-history-hint">{t('search.historyHint')}</div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
