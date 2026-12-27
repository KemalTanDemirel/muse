import React, { useMemo } from 'react';
import { Play, Pause } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import { usePlayer } from '../context/PlayerContext';
import { useSettings } from '../context/SettingsContext';
import { normalizeText } from '../services/search';

const DEFAULT_COVER = 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500';
const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });

export default function AlbumView({ album, libraryData, localTracks = [], onSelectArtist }) {
  const { currentTrack, isPlaying, playTrack, togglePlay } = usePlayer();
  const { t } = useSettings();

  const albumTracks = useMemo(() => {
    if (!album) return [];
    const albumName = normalizeText(album.name);
    const artistName = normalizeText(album.artist || '');
    const combined = [...(libraryData?.tracks || []), ...localTracks];
    const seen = new Set();
    const matched = combined.filter(tr => {
      if (!tr || seen.has(tr.id)) return false;
      let ok = false;
      if (album.id && tr.albumId === album.id) ok = true;
      else if (albumName && normalizeText(tr.album) === albumName) {
        if (!artistName) ok = true;
        else {
          const a1 = normalizeText(tr.albumArtist || tr.artist);
          const a2 = normalizeText(tr.artist);
          ok = a1 === artistName || a2 === artistName || a1 === '' || artistName === '';
        }
      }
      if (ok) seen.add(tr.id);
      return ok;
    });
    return matched.sort((a, b) =>
      (Number(a.discNumber) || 1) - (Number(b.discNumber) || 1)
      || (Number(a.trackNumber) || 0) - (Number(b.trackNumber) || 0)
      || collator.compare(a.title || '', b.title || '')
    );
  }, [album, libraryData?.tracks, localTracks]);

  if (!album) return null;

  const totalDurationSec = albumTracks.reduce((acc, tr) => acc + (Number(tr.duration) || 0), 0);
  const totalMins = Math.max(1, Math.round(totalDurationSec / 60));

  const isAlbumPlaying = isPlaying && albumTracks.some(tr => tr.id === currentTrack?.id);
  const discs = new Set(albumTracks.map(tr => Number(tr.discNumber) || 1));
  const isMultiDisc = discs.size > 1;

  const handlePlayAlbum = () => {
    if (albumTracks.length === 0) return;
    if (isAlbumPlaying) {
      togglePlay();
    } else {
      playTrack(albumTracks[0], albumTracks, 0);
    }
  };

  return (
    <div className="view-content">
      <div className="detail-header">
        <img
          src={album.imageUrl || DEFAULT_COVER}
          alt={album.name}
          className="detail-cover"
        />
        <div className="detail-info">
          <span className="detail-type">
            {t('detail.album')}{album.isLocal ? ` • ${t('local.local')}` : ''}
          </span>
          <h1 className="detail-title">{album.name}</h1>
          <div className="detail-meta">
            <span
              className={album.artistId || album.artist ? 'clickable-link' : ''}
              onClick={() => {
                if (album.artistId || album.artist) onSelectArtist?.(album.artistId || album.artist);
              }}
            >
              {album.artist || t('common.unknownArtist')}
            </span>
            {album.year && (
              <>
                <span className="dot">•</span>
                <span>{album.year}</span>
              </>
            )}
            {isMultiDisc && (
              <>
                <span className="dot">•</span>
                <span>{t('detail.disc', { n: discs.size })}</span>
              </>
            )}
            <span className="dot">•</span>
            <span>{t('detail.tracksApprox', { count: albumTracks.length, mins: totalMins })}</span>
          </div>
        </div>
      </div>

      <div className="action-bar">
        <button
          className="action-play-btn"
          onClick={handlePlayAlbum}
          disabled={albumTracks.length === 0}
          title={isAlbumPlaying ? t('common.pause') : t('detail.playAlbum')}
        >
          {isAlbumPlaying ? (
            <Pause size={26} fill="#000" />
          ) : (
            <Play size={26} fill="#000" style={{ marginLeft: '3px' }} />
          )}
        </button>
      </div>

      {albumTracks.length > 0 ? (
        <TrackTable
          tracks={albumTracks}
          showCover={false}
          showAlbum={false}
          onSelectArtist={onSelectArtist}
        />
      ) : (
        <div className="empty-panel">
          <div className="empty-panel-title">{t('track.noTracks')}</div>
        </div>
      )}
    </div>
  );
}
