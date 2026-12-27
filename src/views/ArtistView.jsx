import React, { useMemo } from 'react';
import { Play, Pause, CheckCircle2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { hashString } from '../services/trackUtils';
import { normalizeText } from '../services/search';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=500';
const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });

const splitNames = (value) => String(value ?? '').split(',').map(s => normalizeText(s)).filter(Boolean);

export default function ArtistView({ artist, libraryData, localTracks = [], onSelectAlbum }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { t } = useSettings();

  const artistNameNorm = normalizeText(artist?.name || '');

  const artistTracks = useMemo(() => {
    if (!artist) return [];
    const combined = [...(libraryData?.tracks || []), ...localTracks];
    const seen = new Set();
    const matched = combined.filter(tr => {
      if (!tr || seen.has(tr.id)) return false;
      const ok = (artist.id && tr.artistId === artist.id) || splitNames(tr.artist).includes(artistNameNorm);
      if (ok) seen.add(tr.id);
      return ok;
    });
    return matched.sort((a, b) =>
      collator.compare(a.album || '', b.album || '')
      || (Number(a.discNumber) || 1) - (Number(b.discNumber) || 1)
      || (Number(a.trackNumber) || 0) - (Number(b.trackNumber) || 0)
      || collator.compare(a.title || '', b.title || '')
    );
  }, [artist, libraryData?.tracks, localTracks, artistNameNorm]);

  const artistAlbums = useMemo(() => {
    if (!artist) return [];
    const allAlbums = libraryData?.albums || [];
    const matched = allAlbums.filter(a => {
      if (!a) return false;
      if (artist.id && a.artistId && a.artistId === artist.id) return true;
      return splitNames(a.artist).includes(artistNameNorm);
    });
    const seen = new Set(matched.map(a => `${normalizeText(a.name)}|${normalizeText(a.artist || '')}`));
    // Fallback: derive albums from this artist's tracks if not already listed
    const extra = [];
    for (const tr of artistTracks) {
      const albumName = (tr.album || '').trim();
      if (!albumName) continue;
      const albumArtist = (tr.albumArtist || tr.artist || artist.name || '').trim();
      const key = `${normalizeText(albumName)}|${normalizeText(albumArtist)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      extra.push({
        id: tr.albumId || `local-album-${hashString(key)}`,
        name: albumName,
        artist: albumArtist || artist.name,
        artistId: tr.artistId || '',
        year: tr.year || '',
        imageUrl: tr.imageUrl || null,
        trackCount: 0,
        isLocal: !!tr.isLocal,
      });
    }
    return [...matched, ...extra].sort((a, b) =>
      (Number(b.year) || 0) - (Number(a.year) || 0) || collator.compare(a.name || '', b.name || '')
    );
  }, [artist, libraryData?.albums, artistTracks, artistNameNorm]);

  if (!artist) return null;

  const isArtistPlaying = isPlaying && artistTracks.some(tr => tr.id === currentTrack?.id);

  const handlePlayArtist = () => {
    if (artistTracks.length === 0) return;
    if (isArtistPlaying) {
      togglePlay();
    } else {
      playTrack(artistTracks[0], artistTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <img
          src={artist.imageUrl || DEFAULT_COVER}
          alt={artist.name}
          className="detail-cover artist"
        />
        <div className="detail-info">
          <div className="detail-artist-badge">
            <CheckCircle2 size={16} fill="currentColor" color="#000" />
            <span>{t('detail.artist')}</span>
          </div>
          <h1 className="detail-title">{artist.name}</h1>
          <div className="detail-meta">
            <span>{t('detail.tracksCount', { count: artistTracks.length })}</span>
            <span className="dot">•</span>
            <span>{artistAlbums.length} {t('stats.album')}</span>
          </div>
          {artist.overview && (
            <p className="detail-overview">{artist.overview}</p>
          )}
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayArtist}
          disabled={artistTracks.length === 0}
          title={isArtistPlaying ? t('common.pause') : t('detail.playArtist')}
        >
          {isArtistPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      <div>
        <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('search.tracks')}</h2>
        {artistTracks.length > 0 ? (
          <TrackTable
            tracks={artistTracks}
            showCover={true}
            showAlbum={true}
            onSelectAlbum={onSelectAlbum}
          />
        ) : (
          <div className="empty-panel">
            <div className="empty-panel-title">{t('track.noTracks')}</div>
          </div>
        )}
      </div>

      {artistAlbums.length > 0 && (
        <div style={{ marginTop: '24px' }}>
          <h2 className="section-title" style={{ marginBottom: '16px' }}>{t('detail.discography')}</h2>
          <div className="cards-grid">
            {artistAlbums.map(album => (
              <AlbumCard
                key={album.id || `${album.name}-${album.artist}`}
                album={album}
                onClick={() => onSelectAlbum?.(album)}
                onPlay={() => {
                  const aTracks = artistTracks.filter(tr =>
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
    </div>
  );
}
