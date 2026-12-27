/**
 * Simple client-side recommendation engine
 * Scoring: artist/album overlap with favorites + current track + genre + play history
 * Works with both Jellyfin and local tracks (matches by IDs or names).
 */

import { normalizeText, getTrackGenres } from './search';

export function getRecommendations(libraryData, favorites = [], playHistory = [], currentTrack = null, limit = 6) {
  const tracks = libraryData?.tracks || [];
  if (tracks.length === 0) return [];

  const favoriteSet = new Set(favorites);
  const favTracks = tracks.filter(t => favoriteSet.has(t.id));

  const favArtistIds = new Set();
  const favArtistNames = new Set();
  const favAlbumIds = new Set();
  const favAlbumNames = new Set();
  const favGenres = new Set();
  for (const t of favTracks) {
    if (t.artistId) favArtistIds.add(t.artistId);
    if (t.albumId) favAlbumIds.add(t.albumId);
    const an = normalizeText(t.albumArtist || t.artist);
    if (an) favArtistNames.add(an);
    const al = normalizeText(t.album);
    if (al) favAlbumNames.add(al);
    getTrackGenres(t).forEach(g => favGenres.add(normalizeText(g)));
  }

  // Play count & recency
  const playCounts = {};
  const recentIds = new Set(playHistory.slice(0, 20).map(h => h.id));
  playHistory.forEach(h => { playCounts[h.id] = (playCounts[h.id] || 0) + 1; });

  const currentArtistId = currentTrack?.artistId || null;
  const currentAlbumId = currentTrack?.albumId || null;
  const currentArtistName = currentTrack ? normalizeText(currentTrack.albumArtist || currentTrack.artist) : '';
  const currentAlbumName = currentTrack ? normalizeText(currentTrack.album) : '';
  const currentGenres = new Set(getTrackGenres(currentTrack).map(normalizeText));

  // Deterministic jitter based on track id hash - stable across renders
  function hashJitter(id) {
    let h = 0;
    const s = String(id || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return (h % 1000) / 1000 * 1.2;
  }

  const scored = tracks
    .filter(t => t && t.id && t.id !== currentTrack?.id)
    .filter(t => !t.unsupported && (t.duration === 0 || t.duration > 30))
    .map(t => {
      let score = hashJitter(t.id);
      const tGenres = getTrackGenres(t).map(normalizeText);
      const tArtistName = normalizeText(t.albumArtist || t.artist);
      const tAlbumName = normalizeText(t.album);

      if (currentArtistId && t.artistId === currentArtistId) score += 5;
      else if (currentArtistName && tArtistName === currentArtistName) score += 4.6;
      if (currentAlbumId && t.albumId === currentAlbumId) score += 3.5;
      else if (currentAlbumName && tAlbumName === currentAlbumName) score += 3.2;

      if (currentGenres.size > 0 && tGenres.length > 0) {
        const overlap = tGenres.filter(g => currentGenres.has(g)).length;
        score += overlap * 2;
      }
      if (t.artistId && favArtistIds.has(t.artistId)) score += 4;
      else if (tArtistName && favArtistNames.has(tArtistName)) score += 3.6;
      if (t.albumId && favAlbumIds.has(t.albumId)) score += 2.5;
      else if (tAlbumName && favAlbumNames.has(tAlbumName)) score += 2.2;
      if (tGenres.some(g => favGenres.has(g))) score += 1.5;

      if (playCounts[t.id]) score -= Math.min(3, playCounts[t.id] * 0.6);
      if (recentIds.has(t.id)) score -= 1.2;
      if (!favoriteSet.has(t.id)) score += 0.7;
      if (t.artist === 'Bilinmeyen Sanatçı' || t.artist === 'Unknown Artist') score -= 2;

      // Small bonus for local tracks when current is local (keeps playback snappy & offline friendly)
      if (currentTrack?.isLocal && t.isLocal) score += 0.4;

      return { track: t, score };
    });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(s => ({
    ...s.track,
    _score: s.score,
    reason: getReason(s.track, currentTrack, favArtistIds, favArtistNames, favAlbumIds, favAlbumNames),
  }));
}

function getReason(track, currentTrack, favArtistIds, favArtistNames, favAlbumIds, favAlbumNames) {
  if (currentTrack) {
    if (currentTrack.artistId && track.artistId === currentTrack.artistId) return `“${currentTrack.artist}” sevdiğin için`;
    if (normalizeText(track.albumArtist || track.artist) === normalizeText(currentTrack.albumArtist || currentTrack.artist)) {
      return `“${currentTrack.artist}” sevdiğin için`;
    }
    if (currentTrack.albumId && track.albumId === currentTrack.albumId) return 'Aynı albümden';
    if (normalizeText(track.album) === normalizeText(currentTrack.album)) return 'Aynı albümden';
  }
  if ((track.artistId && favArtistIds.has(track.artistId)) || favArtistNames.has(normalizeText(track.albumArtist || track.artist))) return 'Favori sanatçından';
  if ((track.albumId && favAlbumIds.has(track.albumId)) || favAlbumNames.has(normalizeText(track.album))) return 'Favori albümünden';
  return 'Senin için seçildi';
}
