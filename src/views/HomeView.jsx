import React, { useMemo } from 'react';
import {
  Play, Server, RefreshCw, FolderOpen, HardDrive, Sparkles, Heart, History, BarChart3,
  ListMusic, Disc3
} from 'lucide-react';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { usePlaylists } from '../context/PlaylistContext';
import { getRecommendations } from '../services/recommendation';
import { getPlaylistItems } from '../services/jellyfin';
import { Storage } from '../services/storage';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=150';

const SMART_QUICK = [
  { type: 'liked', icon: Heart },
  { type: 'recent', icon: History },
  { type: 'mostPlayed', icon: BarChart3 },
];

export default function HomeView({
  libraryData,
  onSelectAlbum,
  onSelectArtist,
  onSelectPlaylist,
  onSelectLocalPlaylist,
  onSelectSmart,
  isLoading,
  localTracks = [],
  localFolder = '',
  isScanningLocal = false,
  onSelectLocalFolder,
  onRescanLocal,
  onNavigate,
}) {
  const { playTrack, currentTrack, favorites } = usePlayer();
  const { isConnected, serverUrl, token, userId, setIsLoginModalOpen } = useAuth();
  const { t, lang } = useSettings();
  const { playlists: localPlaylists, getPlaylistTracks } = usePlaylists();

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour >= 5 && hour < 12) return t('home.greetingMorning');
    if (hour >= 12 && hour < 18) return t('home.greetingDay');
    if (hour >= 18 && hour < 22) return t('home.greetingEvening');
    return t('home.greetingNight');
  })();

  const albums = libraryData.albums || [];
  const artists = libraryData.artists || [];
  const serverTracks = libraryData.tracks || [];
  const playlists = libraryData.playlists || [];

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

  const recommendations = useMemo(() => {
    const srcTracks = allTracks;
    if (srcTracks.length <= 5) return [];
    const srcData = { ...libraryData, tracks: srcTracks };
    return getRecommendations(srcData, favorites, Storage.getPlayHistory(), currentTrack, 6);
  }, [allTracks, libraryData, favorites, currentTrack?.id]);

  const quickPicks = useMemo(() => {
    const items = [];
    localPlaylists.slice(0, 2).forEach(pl => items.push({
      ...pl,
      name: pl.name,
      type: 'localPlaylist',
      imageUrl: null,
    }));
    playlists.slice(0, 3).forEach(p => items.push({ ...p, type: 'playlist' }));
    albums.slice(0, 3).forEach(a => items.push({ ...a, type: 'album' }));
    return items.slice(0, 6);
  }, [localPlaylists, playlists, albums]);

  const handleQuickPickPlay = async (e, item) => {
    e.stopPropagation();
    if (item.type === 'localPlaylist') {
      const pTracks = getPlaylistTracks(item, allTracks).filter(tr => tr && !tr.unsupported);
      if (pTracks.length > 0) playTrack(pTracks[0], pTracks, 0);
      return;
    }
    if (item.type === 'playlist') {
      let pTracks = [];
      if (isConnected && serverUrl && token && userId) {
        try {
          pTracks = await getPlaylistItems(serverUrl, token, userId, item.id);
        } catch {}
      }
      if (pTracks.length === 0) pTracks = serverTracks.filter(t => t.playlistId === item.id);
      if (pTracks.length > 0) playTrack(pTracks[0], pTracks, 0);
      else if (allTracks.length > 0) playTrack(allTracks[0], allTracks, 0);
    } else {
      const aTracks = allTracks.filter(t =>
        (item.id && t.albumId === item.id)
        || ((t.album || '').trim().toLocaleLowerCase('tr-TR') === String(item.name || '').trim().toLocaleLowerCase('tr-TR'))
      );
      if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
      else if (allTracks.length > 0) playTrack(allTracks[0], allTracks, 0);
    }
  };

  const handleQuickPickClick = (item) => {
    if (item.type === 'localPlaylist') onSelectLocalPlaylist?.(item);
    else if (item.type === 'playlist') onSelectPlaylist?.(item);
    else onSelectAlbum?.(item);
  };

  const renderPublicFolderCard = () => (
    <div className={`local-folder-banner ${localTracks.length > 0 ? 'active' : ''}`}>
      <div className="local-folder-info">
        {isScanningLocal
          ? <RefreshCw size={18} color="var(--color-primary)" className="spin" />
          : <HardDrive size={18} color={localTracks.length > 0 ? 'var(--color-primary)' : 'var(--color-text-subdued)'} />}
        <div style={{ minWidth: 0 }}>
          <div className="local-folder-title">
            {localFolder
              ? `${t('home.localSection')}: ${localFolder.split(/[/\\]/).filter(Boolean).pop() || localFolder}`
              : t('home.localFolderTitle')}
          </div>
          <div className="local-folder-sub">
            {localFolder
              ? (isScanningLocal
                ? t('local.scanning')
                : t('home.localWithJellyfin', { count: localTracks.length }))
              : t('home.localDesc')}
          </div>
        </div>
      </div>
      <div className="local-folder-actions">
        {localFolder && onRescanLocal && (
          <button
            className="tag-btn"
            onClick={() => onRescanLocal(false)}
            disabled={isScanningLocal}
            title={t('local.rescan')}
          >
            <RefreshCw size={13} className={isScanningLocal ? 'spin' : ''} />
          </button>
        )}
        <button
          className={`tag-btn ${localFolder ? '' : 'active'} local-folder-btn`}
          onClick={onSelectLocalFolder}
        >
          <FolderOpen size={14} /> {localFolder ? t('home.changeFolder') : t('home.addLocal')}
        </button>
      </div>
    </div>
  );

  /* ------------------------------ Not connected ---------------------------- */

  if (!isConnected) {
    if (localTracks.length > 0 || localFolder || isScanningLocal) {
      return (
        <div className="view-content">
          <div className={`local-folder-banner ${localTracks.length > 0 ? 'active' : ''}`}>
            <div className="local-folder-info">
              {isScanningLocal
                ? <RefreshCw size={20} color="var(--color-primary)" className="spin" />
                : <HardDrive size={20} color="var(--color-primary)" />}
              <div style={{ minWidth: 0 }}>
                <div className="local-folder-title">
                  {t('home.localFolderLabel', { folder: localFolder || t('home.noFolderSelected') })}
                </div>
                <div className="local-folder-sub">
                  {isScanningLocal
                    ? t('local.scanning')
                    : t('home.foundTracks', { count: localTracks.length })}
                </div>
              </div>
            </div>
            <div className="local-folder-actions">
              {localFolder && onRescanLocal && (
                <button className="tag-btn" onClick={() => onRescanLocal(false)} disabled={isScanningLocal}>
                  <RefreshCw size={13} className={isScanningLocal ? 'spin' : ''} /> {t('local.rescan')}
                </button>
              )}
              <button className="tag-btn active local-folder-btn" onClick={onSelectLocalFolder}>
                <FolderOpen size={14} /> {t('home.changeFolder')}
              </button>
            </div>
          </div>

          <h1 className="hero-greeting">{t('home.localTitle')}</h1>

          {isScanningLocal && localTracks.length === 0 ? (
            <div className="home-scanning">
              <RefreshCw size={16} className="spin" /> {t('local.scanning')}
            </div>
          ) : localTracks.length > 0 ? (
            <>
              <div className="home-play-row">
                <button
                  className="btn-primary btn-inline"
                  onClick={() => {
                    const playable = localTracks.filter(tr => tr && !tr.unsupported);
                    if (playable.length > 0) playTrack(playable[0], playable, 0);
                  }}
                >
                  <Play size={16} fill="#000" /> {t('home.playAll')}
                </button>
                <span className="home-play-meta">{t('local.tracksFound', { count: localTracks.length })}</span>
              </div>

              <div className="home-smart-row">
                {SMART_QUICK.map(({ type, icon: Icon }) => (
                  <button key={type} className="home-smart-chip" onClick={() => onSelectSmart?.(type)}>
                    <span className={`home-smart-icon ${type}`}><Icon size={16} /></span>
                    <span>{t(`home.smart${type.charAt(0).toUpperCase()}${type.slice(1)}`)}</span>
                  </button>
                ))}
                <button className="home-smart-chip" onClick={() => onNavigate?.('playlists', null)}>
                  <span className="home-smart-icon playlists"><ListMusic size={16} /></span>
                  <span>{t('nav.playlists')}</span>
                </button>
                <button className="home-smart-chip" onClick={() => onNavigate?.('library', null)}>
                  <span className="home-smart-icon local"><Disc3 size={16} /></span>
                  <span>{t('local.allTracks')}</span>
                </button>
              </div>

              <TrackTable
                tracks={localTracks}
                showCover={true}
                onSelectArtist={onSelectArtist}
                onSelectAlbum={onSelectAlbum}
              />

              {recommendations.length > 0 && (
                <div style={{ marginTop: '24px' }}>
                  <div className="section-header">
                    <h2 className="section-title"><Sparkles size={17} /> {t('home.recommendedTitle')}</h2>
                    <button
                      className="tag-btn"
                      onClick={() => {
                        if (recommendations.length > 0) playTrack(recommendations[0], recommendations, 0);
                      }}
                    >
                      <Play size={13} /> {t('common.playAll')}
                    </button>
                  </div>
                  <div className="cards-grid">
                    {recommendations.map((rec, idx) => (
                      <div
                        key={`rec-${rec.id}`}
                        className="media-card"
                        onClick={() => playTrack(rec, recommendations, idx)}
                      >
                        <div className="card-img-wrapper">
                          <img src={rec.imageUrl || DEFAULT_COVER} alt={rec.title} className="card-img" />
                          <button
                            className="card-play-btn"
                            onClick={(e) => { e.stopPropagation(); playTrack(rec, recommendations, idx); }}
                          >
                            <Play size={18} fill="#000" />
                          </button>
                        </div>
                        <div className="card-title">{rec.title}</div>
                        <div className="card-subtitle">
                          {rec.artist} • <span style={{ color: 'var(--color-primary)' }}>
                            {lang === 'tr' ? rec.reason : t('home.smartRecommended')}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="empty-panel">
              <FolderOpen size={38} style={{ opacity: 0.35 }} />
              <div className="empty-panel-title">{t('home.noMusic')}</div>
            </div>
          )}

          <div className="home-connect-foot">
            <button className="btn-secondary btn-inline" onClick={() => setIsLoginModalOpen(true)}>
              <Server size={15} /> {t('home.continueJellyfin')}
            </button>
          </div>
        </div>
      );
    }

    return (
      <div className="view-content home-connect">
        <div className="home-connect-icon"><Server size={40} /></div>
        <h1 className="home-connect-title">{t('home.connectTitle')}</h1>
        <p className="home-connect-desc">{t('home.connectDesc')}</p>
        <p className="home-connect-or">{t('home.orLocal')}</p>
        <div className="home-connect-actions">
          <button className="btn-primary btn-inline" onClick={() => setIsLoginModalOpen(true)}>
            {t('home.connectBtn')}
          </button>
          <button className="btn-secondary btn-inline" onClick={onSelectLocalFolder}>
            <FolderOpen size={18} /> {t('home.selectFolderBtn')}
          </button>
        </div>
        {isScanningLocal && (
          <div className="home-scanning">
            <RefreshCw size={14} className="spin" /> {t('local.scanning')}
          </div>
        )}
      </div>
    );
  }

  /* -------------------------------- Connected ------------------------------ */

  if (isLoading) {
    return (
      <div className="view-content view-loading">
        <RefreshCw size={32} className="spin" />
        <div>{t('home.jellyfinLoading')}</div>
      </div>
    );
  }

  return (
    <div className="view-content">
      <div>
        <h1 className="hero-greeting">{greeting}</h1>
        {quickPicks.length > 0 ? (
          <div className="quick-picks-grid">
            {quickPicks.map((item) => (
              <div
                key={`${item.type}-${item.id}`}
                className="quick-pick-card"
                onClick={() => handleQuickPickClick(item)}
              >
                {item.imageUrl ? (
                  <img src={item.imageUrl} alt={item.name} className="quick-pick-img" />
                ) : (
                  <div className="quick-pick-img quick-pick-cover"><ListMusic size={22} /></div>
                )}
                <span className="quick-pick-title">{item.name}</span>
                <button
                  className="quick-pick-play"
                  onClick={(e) => handleQuickPickPlay(e, item)}
                  title={`${t('common.play')}: ${item.name}`}
                >
                  <Play size={20} fill="#000" style={{ marginLeft: '2px' }} />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="home-empty-text">{t('home.emptyLibrary')}</div>
        )}
      </div>

      {window.electronAPI?.selectLocalFolder && renderPublicFolderCard()}

      {localTracks.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title"><HardDrive size={17} /> {t('home.localSection')}</h2>
            <span className="section-header-sub" title={localFolder}>{localFolder}</span>
          </div>
          <TrackTable
            tracks={localTracks.slice(0, 8)}
            showCover={true}
            onSelectArtist={onSelectArtist}
            onSelectAlbum={onSelectAlbum}
          />
          {localTracks.length > 8 && (
            <div style={{ fontSize: '12px', color: 'var(--color-text-subdued)', marginTop: '8px' }}>
              {t('home.moreTracks', { count: localTracks.length - 8 })}
            </div>
          )}
        </div>
      )}

      {albums.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">{t('home.featuredAlbums')}</h2>
          </div>
          <div className="cards-grid">
            {albums.slice(0, 6).map((album) => (
              <AlbumCard
                key={album.id}
                album={album}
                onClick={() => onSelectAlbum(album)}
                onPlay={() => {
                  const aTracks = allTracks.filter(t =>
                    (album.id && t.albumId === album.id)
                    || (t.album && album.name && t.album.trim().toLocaleLowerCase('tr-TR') === album.name.trim().toLocaleLowerCase('tr-TR'))
                  );
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                  else if (allTracks.length > 0) playTrack(allTracks[0], allTracks, 0);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {artists.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">{t('home.popularArtists')}</h2>
          </div>
          <div className="cards-grid">
            {artists.slice(0, 6).map((artist) => (
              <ArtistCard
                key={artist.id}
                artist={artist}
                onClick={() => onSelectArtist(artist)}
                onPlay={() => {
                  const aTracks = allTracks.filter(t =>
                    (artist.id && t.artistId === artist.id)
                    || (t.artist && artist.name && t.artist.trim().toLocaleLowerCase('tr-TR') === artist.name.trim().toLocaleLowerCase('tr-TR'))
                  );
                  if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                  else if (allTracks.length > 0) playTrack(allTracks[0], allTracks, 0);
                }}
              />
            ))}
          </div>
        </div>
      )}

      {recommendations.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title"><Sparkles size={17} /> {t('home.recommended')}</h2>
            <button
              className="tag-btn"
              onClick={() => {
                if (recommendations.length > 0) playTrack(recommendations[0], recommendations, 0);
              }}
            >
              <Play size={13} /> {t('common.playAll')}
            </button>
          </div>
          <div className="cards-grid">
            {recommendations.map((rec, idx) => (
              <div
                key={`rec-${rec.id}`}
                className="media-card"
                onClick={() => playTrack(rec, recommendations, idx)}
              >
                <div className="card-img-wrapper">
                  <img src={rec.imageUrl || DEFAULT_COVER} alt={rec.title} className="card-img" />
                  <button
                    className="card-play-btn"
                    onClick={(e) => { e.stopPropagation(); playTrack(rec, recommendations, idx); }}
                  >
                    <Play size={18} fill="#000" />
                  </button>
                </div>
                <div className="card-title">{rec.title}</div>
                <div className="card-subtitle">
                  {rec.artist} • <span style={{ color: 'var(--color-primary)' }}>
                    {lang === 'tr' ? rec.reason : t('home.smartRecommended')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {serverTracks.length > 0 && (
        <div>
          <div className="section-header">
            <h2 className="section-title">{t('home.recentlyAdded')}</h2>
          </div>
          <TrackTable
            tracks={serverTracks.slice(0, 10)}
            showCover={true}
            onSelectArtist={onSelectArtist}
            onSelectAlbum={onSelectAlbum}
          />
        </div>
      )}
    </div>
  );
}
