/**
 * Simple client-side recommendation engine
 * Scoring: artist/album overlap with favorites + current track + genre + play history
 */

export function getRecommendations(libraryData, favorites = [], playHistory = [], currentTrack = null, limit = 6) {
  const tracks = libraryData.tracks || [];
  if (tracks.length === 0) return [];

  // Build favorite artist/album sets
  const favArtistIds = new Set();
  const favAlbumIds = new Set();
  const favGenres = new Set();
  const favMap = new Map(tracks.filter(t => favorites.includes(t.id)).map(t => [t.id, t]));
  favMap.forEach(t => {
    if (t.artistId) favArtistIds.add(t.artistId);
    if (t.albumId) favAlbumIds.add(t.albumId);
    (t.genres || []).forEach(g => favGenres.add(g.toLocaleLowerCase('tr-TR')));
  });

  // Play count & recency
  const playCounts = {};
  const recentIds = new Set(playHistory.slice(0, 20).map(h => h.id));
  playHistory.forEach(h => { playCounts[h.id] = (playCounts[h.id] || 0) + 1; });

  const currentArtistId = currentTrack?.artistId || null;
  const currentAlbumId = currentTrack?.albumId || null;
  const currentGenres = new Set((currentTrack?.genres || []).map(g => g.toLocaleLowerCase('tr-TR')));

  // Deterministic jitter based on track id hash - stable across renders
  function hashJitter(id) {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
    return (h % 1000) / 1000 * 1.2; // 0-1.2
  }

  const scored = tracks
    .filter(t => t.id !== currentTrack?.id && t.duration > 30) // exclude currently playing and very short
    .map(t => {
      let score = hashJitter(t.id); // deterministic diversity jitter
      const tGenres = (t.genres || []).map(g => g.toLocaleLowerCase('tr-TR'));

      if (currentArtistId && t.artistId === currentArtistId) score += 5;
      if (currentAlbumId && t.albumId === currentAlbumId) score += 3.5;
      // Genre overlap with current track
      if (currentGenres.size > 0) {
        const overlap = tGenres.filter(g => currentGenres.has(g)).length;
        score += overlap * 2;
      }
      // Favorite artist/album boost
      if (t.artistId && favArtistIds.has(t.artistId)) score += 4;
      if (t.albumId && favAlbumIds.has(t.albumId)) score += 2.5;
      if (tGenres.some(g => favGenres.has(g))) score += 1.5;

      // Penalize heavily played / recently played (promote discovery)
      if (playCounts[t.id]) score -= Math.min(3, playCounts[t.id] * 0.6);
      if (recentIds.has(t.id)) score -= 1.2;
      // Slight boost for not favorited (discovery)
      if (!favorites.includes(t.id)) score += 0.7;
      // Penalize unknown artist placeholder
      if (t.artist === 'Bilinmeyen Sanatçı') score -= 2;

      return { track: t, score };
    });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(s => ({ ...s.track, _score: s.score, reason: getReason(s.track, currentTrack, favArtistIds, favAlbumIds) }));
}

function getReason(track, currentTrack, favArtistIds, favAlbumIds) {
  if (currentTrack && track.artistId === currentTrack.artistId) return `“${currentTrack.artist}” sevdiğin için`;
  if (favArtistIds.has(track.artistId)) return 'Favori sanatçından';
  if (favAlbumIds.has(track.albumId)) return 'Favori albümünden';
  if (currentTrack && track.albumId === currentTrack.albumId) return 'Aynı albümden';
  return 'Senin için seçildi';
}
