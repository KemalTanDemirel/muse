import { normalizeText } from './search';

export function hashString(str) {
  let h = 5381;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

const TRACK_SOURCES = ['jellyfin', 'local', 'radio', 'archive', 'audius'];

/**
 * Concrete source of a track. Legacy tracks have no `source` field:
 * local files are detected via isLocal / local-audio:// streamUrl, everything
 * else is treated as Jellyfin. New sources (radio/archive/audius) set `source` explicitly.
 */
export function getTrackSource(track) {
  if (TRACK_SOURCES.includes(track?.source)) return track.source;
  if (track && (track.isLocal || String(track.streamUrl || '').startsWith('local-audio://'))) return 'local';
  return 'jellyfin';
}

/** Jellyfin server tracks (the default legacy source). */
export function isJellyfinTrack(track) {
  return getTrackSource(track) === 'jellyfin';
}

/** Local files: legacy isLocal tracks and anything played from local-audio://. */
export function isLocalTrack(track) {
  return getTrackSource(track) === 'local';
}

/** Live radio stream (source 'radio') or any track explicitly marked isLive. */
export function isLiveTrack(track) {
  return !!track && (track.isLive === true || getTrackSource(track) === 'radio');
}

/** Online-only streaming sources (not Jellyfin, not local files). */
export function isOnlineTrack(track) {
  const source = getTrackSource(track);
  return source === 'radio' || source === 'archive' || source === 'audius';
}

/**
 * Compact track snapshot for localStorage (session, playlists, stats)
 * Strips large/heavy fields such as lyrics, ambient colors and search scores.
 */
export function compactTrack(track) {
  if (!track || typeof track !== 'object') return null;
  return {
    id: track.id,
    title: track.title || '',
    artist: track.artist || '',
    artistId: track.artistId || '',
    albumArtist: track.albumArtist || track.artist || '',
    album: track.album || '',
    albumId: track.albumId || '',
    duration: track.duration || 0,
    durationExact: track.durationExact || 0,
    genres: Array.isArray(track.genres) ? track.genres : (track.genre ? [track.genre] : []),
    year: track.year || 0,
    trackNumber: track.trackNumber || 1,
    discNumber: track.discNumber || 1,
    imageUrl: track.imageUrl || '',
    streamUrl: track.streamUrl || '',
    fallbackUrl: track.fallbackUrl || '',
    container: track.container || '',
    codec: track.codec || '',
    bitrate: track.bitrate || 0,
    sampleRate: track.sampleRate || 0,
    replayGainTrackGain: track.replayGainTrackGain ?? null,
    replayGainTrackPeak: track.replayGainTrackPeak ?? null,
    replayGainAlbumGain: track.replayGainAlbumGain ?? null,
    isLocal: !!track.isLocal,
    source: getTrackSource(track),
    isLive: !!track.isLive,
    localPath: track.localPath || '',
    relativePath: track.relativePath || '',
    unsupported: !!track.unsupported,
    cueStart: track.cueStart ?? null,
    cueEnd: track.cueEnd ?? null,
    hasCue: !!track.hasCue,
    addedAt: track.addedAt || 0,
    // Radio / online metadata needed by favorites and recent lists
    stationUuid: track.stationUuid || '',
    country: track.country || '',
    countryCode: track.countryCode || '',
    language: track.language || '',
    homepage: track.homepage || '',
    permalink: track.permalink || '',
    licenseUrl: track.licenseUrl || '',
  };
}

export function compactTracks(tracks) {
  return (Array.isArray(tracks) ? tracks : []).map(compactTrack).filter(Boolean);
}

export function trackDisplayName(track) {
  if (!track) return '';
  return `${track.title || 'Bilinmeyen'} — ${track.artist || 'Bilinmeyen Sanatçı'}`;
}

export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  if (mins >= 60) {
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return `${hours}:${String(rem).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatLongDuration(seconds, t, lang) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (lang === 'en') {
    if (hours > 0) return `${hours}h ${minutes}m`;
    if (minutes > 0) return `${minutes}m`;
    return `${total % 60}s`;
  }
  if (hours > 0) return `${hours} sa ${minutes} dk`;
  if (minutes > 0) return `${minutes} dk`;
  return `${total} sn`;
}

/* ------------------------ Derived local collections ----------------------- */

const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });

export function deriveLocalAlbums(localTracks) {
  const map = new Map();
  for (const track of localTracks || []) {
    if (!track) continue;
    const albumName = (track.album || '').trim() || 'Bilinmeyen Albüm';
    const artistName = (track.albumArtist || track.artist || '').trim() || 'Bilinmeyen Sanatçı';
    const key = `${normalizeText(albumName)}|${normalizeText(artistName)}`;
    let entry = map.get(key);
    if (!entry) {
      entry = {
        id: `local-album-${hashString(key)}`,
        name: albumName,
        artist: artistName,
        artistId: '',
        year: '',
        imageUrl: null,
        trackCount: 0,
        isLocal: true,
        _years: new Set(),
      };
      map.set(key, entry);
    }
    entry.trackCount += 1;
    if (!entry.imageUrl && track.imageUrl) entry.imageUrl = track.imageUrl;
    if (track.year) entry._years.add(track.year);
  }
  const albums = [...map.values()].map(entry => {
    const years = [...entry._years].filter(Boolean).sort((a, b) => b - a);
    const { _years, ...rest } = entry;
    return { ...rest, year: years[0] || '' };
  });
  albums.sort((a, b) => collator.compare(a.artist, b.artist) || collator.compare(a.name, b.name));
  return albums;
}

export function deriveLocalArtists(localTracks) {
  const map = new Map();
  for (const track of localTracks || []) {
    if (!track) continue;
    const rawArtist = (track.albumArtist || track.artist || '').trim();
    const names = String(track.artist || rawArtist || 'Bilinmeyen Sanatçı')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    if (names.length === 0) names.push('Bilinmeyen Sanatçı');
    for (const name of names) {
      const key = normalizeText(name);
      let entry = map.get(key);
      if (!entry) {
        entry = {
          id: `local-artist-${hashString(key)}`,
          name,
          overview: '',
          imageUrl: null,
          trackCount: 0,
          albumSet: new Set(),
          isLocal: true,
        };
        map.set(key, entry);
      }
      entry.trackCount += 1;
      if (!entry.imageUrl && track.imageUrl) entry.imageUrl = track.imageUrl;
      if (track.album) entry.albumSet.add(track.album);
    }
  }
  const artists = [...map.values()].map(entry => {
    const { albumSet, ...rest } = entry;
    return { ...rest, albumCount: albumSet.size };
  });
  artists.sort((a, b) => collator.compare(a.name, b.name));
  return artists;
}

export function mergeAlbums(serverAlbums, localAlbums) {
  const result = Array.isArray(serverAlbums) ? [...serverAlbums] : [];
  const seen = new Set(result.map(a => `${normalizeText(a.name)}|${normalizeText(a.artist || '')}`));
  const seenNames = new Map();
  for (const a of result) {
    const n = normalizeText(a.name);
    if (n && !seenNames.has(n)) seenNames.set(n, normalizeText(a.artist || ''));
  }
  for (const local of localAlbums || []) {
    const key = `${normalizeText(local.name)}|${normalizeText(local.artist || '')}`;
    if (seen.has(key)) continue;
    const serverArtist = seenNames.get(normalizeText(local.name));
    if (serverArtist !== undefined && (!serverArtist || !local.artist || serverArtist === normalizeText(local.artist))) continue;
    seen.add(key);
    result.push(local);
  }
  return result;
}

export function mergeArtists(serverArtists, localArtists) {
  const result = Array.isArray(serverArtists) ? [...serverArtists] : [];
  const seen = new Set(result.map(a => normalizeText(a.name)));
  for (const local of localArtists || []) {
    const key = normalizeText(local.name);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(local);
  }
  return result;
}

export function getTrackKey(track) {
  return track?.id || `${track?.localPath || track?.streamUrl || ''}`;
}
