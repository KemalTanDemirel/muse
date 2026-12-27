import React, { useState, useEffect, useMemo } from 'react';
import {
  FolderOpen, RefreshCw, HardDrive, ListMusic, Play, Search, X, Filter, Disc3
} from 'lucide-react';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { usePlaylists } from '../context/PlaylistContext';
import { filterTracks, getFilterOptions, normalizeText } from '../services/search';
import { hashString } from '../services/trackUtils';

const DEFAULT_PLAYLIST_COVER = 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=400';

export default function LibraryView({
  libraryData,
  onSelectAlbum,
  onSelectArtist,
  onSelectPlaylist,
  onSelectLocalPlaylist,
  localTracks = [],
  localFolder = '',
  isScanningLocal = false,
  scanProgress = null,
  onSelectLocalFolder,
  onRescanLocal,
}) {
  const { t } = useSettings();
  const { playTrack } = usePlayer();
  const { playlists: localPlaylists } = usePlaylists();
  const [activeTab, setActiveTab] = useState('albums');

  const [query, setQuery] = useState('');
  const [artistFilter, setArtistFilter] = useState('');
  const [albumFilter, setAlbumFilter] = useState('');
  const [genreFilter, setGenreFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [sort, setSort] = useState('default');

  const albums = libraryData.albums || [];
  const artists = libraryData.artists || [];
  const playlists = libraryData.playlists || [];
  const serverTracks = libraryData.tracks || [];

  const allTracks = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const tr of [...serverTracks, ...localTracks]) {
      if (!tr?.id || seen.has(tr.id)) continue;
      seen.add(tr.id);
      out.push(tr);
    }
    return out;
  }, [serverTracks, localTracks]);

  // If there is no Jellyfin library but local tracks exist, show the local tab automatically
  useEffect(() => {
    if (localTracks.length > 0 && albums.length === 0 && artists.length === 0 && playlists.length === 0) {
      setActiveTab('local');
    }
  }, [localTracks.length, albums.length, artists.length, playlists.length]);

  const filterOptions = useMemo(() => getFilterOptions(localTracks), [localTracks]);

  const hasFilters = !!(query.trim() || artistFilter || albumFilter || genreFilter || yearFilter || sort !== 'default');

  const filteredTracks = useMemo(() => filterTracks(localTracks, {
    query,
    artist: artistFilter,
    album: albumFilter,
    genre: genreFilter,
    year: yearFilter,
    sort,
  }), [localTracks, query, artistFilter, albumFilter, genreFilter, yearFilter, sort]);

  const clearFilters = () => {
    setQuery('');
    setArtistFilter('');
    setAlbumFilter('');
    setGenreFilter('');
    setYearFilter('');
    setSort('default');
  };

  const handlePlayLocal = () => {
    const playable = filteredTracks.filter(tr => tr && !tr.unsupported);
    if (playable.length > 0) playTrack(playable[0], playable, 0);
  };

  const getAlbumTracks = (album) => allTracks.filter(tr => {
    if (album.id && tr.albumId === album.id) return true;
    if (!album.name || !tr.album) return false;
    if (normalizeText(tr.album) !== normalizeText(album.name)) return false;
    if (album.artist && tr.artist) {
      return normalizeText(tr.albumArtist || tr.artist) === normalizeText(album.artist)
        || normalizeText(tr.artist) === normalizeText(album.artist);
    }
    return true;
  });

  const getArtistTracks = (artist) => allTracks.filter(tr => {
    if (artist.id && tr.artistId === artist.id) return true;
    const names = String(tr.artist || '').split(',').map(s => normalizeText(s));
    return names.includes(normalizeText(artist.name));
  });

  return (
    <div className="view-content">
      <div>
        <h1 className="hero-greeting" style={{ marginBottom: '20px' }}>{t('library.title')}</h1>
        <div className="library-tabs">
          <button
            className={`tag-btn ${activeTab === 'albums' ? 'active' : ''}`}
            onClick={() => setActiveTab('albums')}
          >
            {t('local.albums')} ({albums.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'artists' ? 'active' : ''}`}
            onClick={() => setActiveTab('artists')}
          >
            {t('local.artists')} ({artists.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'playlists' ? 'active' : ''}`}
            onClick={() => setActiveTab('playlists')}
          >
            {t('local.playlists')} ({playlists.length + localPlaylists.length})
          </button>
          <button
            className={`tag-btn ${activeTab === 'local' ? 'active' : ''}`}
            onClick={() => setActiveTab('local')}
          >
            {t('local.local')} ({localTracks.length})
          </button>
        </div>
      </div>

      {activeTab === 'albums' && (
        albums.length > 0 ? (
          <div className="cards-grid">
            {albums.map(album => (
              <AlbumCard
                key={album.id}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = getAlbumTracks(album);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <Disc3 size={36} style={{ opacity: 0.35 }} />
            <div className="empty-panel-title">{t('local.emptyAlbums')}</div>
          </div>
        )
      )}

      {activeTab === 'artists' && (
        artists.length > 0 ? (
          <div className="cards-grid">
            {artists.map(artist => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                onClick={() => onSelectArtist(artist)}
                onPlay={() => {
                  const aTracks = getArtistTracks(artist);
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                }}
              />
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <Disc3 size={36} style={{ opacity: 0.35 }} />
            <div className="empty-panel-title">{t('local.emptyArtists')}</div>
          </div>
        )
      )}

      {activeTab === 'playlists' && (
        (playlists.length > 0 || localPlaylists.length > 0) ? (
          <div className="cards-grid">
            {localPlaylists.map(pl => {
              const hue = parseInt(hashString(pl.id).slice(-4), 36) % 360;
              return (
                <div
                  key={`local-${pl.id}`}
                  className="media-card playlist-card"
                  onClick={() => onSelectLocalPlaylist?.(pl)}
                >
                  <div
                    className="card-img-wrapper playlist-cover"
                    style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 30%), hsl(${(hue + 70) % 360} 50% 14%))` }}
                  >
                    <ListMusic size={42} style={{ color: 'rgba(255,255,255,0.85)' }} />
                  </div>
                  <div className="card-title">{pl.name}</div>
                  <div className="card-subtitle">
                    {pl.items?.length || 0} {t('playlists.tracksCount')}
                  </div>
                </div>
              );
            })}
            {playlists.map(pl => (
              <div
                key={pl.id}
                className="media-card"
                onClick={() => onSelectPlaylist(pl)}
              >
                <div className="card-img-wrapper">
                  <img
                    src={pl.imageUrl || DEFAULT_PLAYLIST_COVER}
                    alt={pl.name}
                    className="card-img"
                  />
                </div>
                <div className="card-title">{pl.name}</div>
                <div className="card-subtitle">
                  {pl.description || `${pl.trackCount || 0} ${t('playlists.tracksCount')}`}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-panel">
            <ListMusic size={36} style={{ opacity: 0.35 }} />
            <div className="empty-panel-title">{t('local.emptyPlaylists')}</div>
          </div>
        )
      )}

      {activeTab === 'local' && (
        <div className="library-local">
          <div className={`local-folder-banner ${localTracks.length > 0 ? 'active' : ''}`}>
            <div className="local-folder-info">
              {isScanningLocal
                ? <RefreshCw size={20} color="var(--color-primary)" className="spin" />
                : <HardDrive size={20} color={localTracks.length > 0 ? 'var(--color-primary)' : 'var(--color-text-subdued)'} />}
              <div style={{ minWidth: 0 }}>
                <div className="local-folder-title">{t('local.folder')}</div>
                <div className="local-folder-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {localFolder || t('local.notScanned')}
                  {localFolder && (
                    <>
                      {' • '}
                      {isScanningLocal
                        ? (scanProgress?.total
                          ? t('local.scanProgress', { done: scanProgress.processed, total: scanProgress.total })
                          : t('local.scanning'))
                        : t('local.tracksFound', { count: localTracks.length })}
                    </>
                  )}
                </div>
                {localFolder && !isScanningLocal && (
                  <div className="local-watch-hint">{t('local.watchActive')}</div>
                )}
              </div>
            </div>
            {window.electronAPI?.selectLocalFolder && (
              <div className="local-folder-actions">
                {localFolder && onRescanLocal && (
                  <>
                    <button
                      className="tag-btn"
                      onClick={() => onRescanLocal(false)}
                      disabled={isScanningLocal}
                      title={t('local.rescan')}
                    >
                      <RefreshCw size={13} className={isScanningLocal ? 'spin' : ''} /> {t('local.rescan')}
                    </button>
                    <button
                      className="tag-btn"
                      onClick={() => onRescanLocal(true)}
                      disabled={isScanningLocal}
                      title={t('library.fullScanHint')}
                    >
                      {t('local.rescanForce')}
                    </button>
                  </>
                )}
                <button
                  className="tag-btn active local-folder-btn"
                  onClick={onSelectLocalFolder}
                  disabled={isScanningLocal}
                >
                  <FolderOpen size={14} /> {localFolder ? t('local.changeFolder') : t('local.selectFolder')}
                </button>
              </div>
            )}
          </div>

          {isScanningLocal && (
            <div className="scan-progress-row">
              <RefreshCw size={15} className="spin" />
              <span>
                {scanProgress?.total
                  ? t('local.scanProgress', { done: scanProgress.processed, total: scanProgress.total })
                  : t('local.scanning')}
              </span>
              <div className="progress-bar-track">
                <div
                  className="progress-bar-fill"
                  style={{ width: `${scanProgress?.total ? Math.min(100, (scanProgress.processed / scanProgress.total) * 100) : 15}%` }}
                />
              </div>
            </div>
          )}

          {!isScanningLocal && localTracks.length === 0 ? (
            <div className="empty-panel">
              <FolderOpen size={36} style={{ opacity: 0.35 }} />
              <div className="empty-panel-title">{localFolder ? t('home.noMusic') : t('local.notScanned')}</div>
              <div className="empty-panel-sub">
                {localFolder ? t('home.browseLocal') : t('local.choose')}
              </div>
              {window.electronAPI?.selectLocalFolder && (
                <button className="btn-primary btn-inline" onClick={onSelectLocalFolder}>
                  <FolderOpen size={15} /> {t('local.selectFolder')}
                </button>
              )}
            </div>
          ) : localTracks.length > 0 ? (
            <>
              <div className="library-filter-bar">
                <div className="library-filter-search">
                  <Search size={15} />
                  <input
                    type="text"
                    className="form-input"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('library.searchPlaceholder')}
                  />
                  {query && (
                    <button className="filter-clear-inline" onClick={() => setQuery('')} title={t('common.close')}>
                      <X size={13} />
                    </button>
                  )}
                </div>
                <div className="library-filter-selects">
                  <select className="form-input settings-select" value={artistFilter} onChange={(e) => setArtistFilter(e.target.value)} title={t('library.filterArtist')}>
                    <option value="">{t('library.filterArtist')}: {t('library.all')}</option>
                    {filterOptions.artists.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <select className="form-input settings-select" value={albumFilter} onChange={(e) => setAlbumFilter(e.target.value)} title={t('library.filterAlbum')}>
                    <option value="">{t('library.filterAlbum')}: {t('library.all')}</option>
                    {filterOptions.albums.map(a => <option key={a} value={a}>{a}</option>)}
                  </select>
                  <select className="form-input settings-select" value={genreFilter} onChange={(e) => setGenreFilter(e.target.value)} title={t('library.filterGenre')}>
                    <option value="">{t('library.filterGenre')}: {t('library.all')}</option>
                    {filterOptions.genres.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                  <select className="form-input settings-select" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} title={t('library.filterYear')}>
                    <option value="">{t('library.filterYear')}: {t('library.all')}</option>
                    {filterOptions.years.map(y => <option key={y} value={y}>{y}</option>)}
                  </select>
                  <select className="form-input settings-select" value={sort} onChange={(e) => setSort(e.target.value)} title={t('library.sortBy')}>
                    <option value="default">{t('library.sortBy')}: {t('library.sort.default')}</option>
                    <option value="title">{t('library.sort.title')}</option>
                    <option value="artist">{t('library.sort.artist')}</option>
                    <option value="album">{t('library.sort.album')}</option>
                    <option value="year">{t('library.sort.year')}</option>
                    <option value="duration">{t('library.sort.duration')}</option>
                    <option value="added">{t('library.sort.added')}</option>
                  </select>
                  {hasFilters && (
                    <button className="tag-btn" onClick={clearFilters}>
                      <Filter size={13} /> {t('library.clearFilters')}
                    </button>
                  )}
                </div>
              </div>

              <div className="library-play-row">
                <button
                  className="btn-primary btn-inline"
                  onClick={handlePlayLocal}
                  disabled={filteredTracks.length === 0}
                >
                  <Play size={15} fill="#000" /> {t('common.playAll')}
                </button>
                <span className="library-count">
                  {t('library.showing', { shown: filteredTracks.length, total: localTracks.length })}
                </span>
              </div>

              {filteredTracks.length > 0 ? (
                <TrackTable
                  tracks={filteredTracks}
                  showCover={true}
                  onSelectArtist={onSelectArtist}
                  onSelectAlbum={onSelectAlbum}
                />
              ) : (
                <div className="empty-panel">
                  <Search size={34} style={{ opacity: 0.35 }} />
                  <div className="empty-panel-title">{t('library.noMatches')}</div>
                  {hasFilters && (
                    <button className="tag-btn" onClick={clearFilters}>{t('library.clearFilters')}</button>
                  )}
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
