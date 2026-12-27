/**
 * Fuzzy search & filter utilities with Turkish-aware normalization
 */

export function normalizeText(value) {
  return String(value ?? '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function subsequenceScore(q, t) {
  if (!q || !t || q.length > t.length) return 0;
  let qi = 0;
  let firstMatch = -1;
  let lastMatch = -1;
  let matches = 0;
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) {
      if (firstMatch === -1) firstMatch = ti;
      lastMatch = ti;
      matches++;
      qi++;
    }
  }
  if (qi < q.length) return 0;
  const span = lastMatch - firstMatch + 1;
  const density = matches / span;
  const earlyBonus = firstMatch === 0 ? 6 : Math.max(0, 4 - firstMatch * 0.2);
  return 8 + density * 8 + earlyBonus;
}

/**
 * Returns 0 when not matching; higher is better (~10..100)
 */
export function fuzzyScore(query, text) {
  const q = normalizeText(query);
  if (!q) return 1;
  const t = normalizeText(text);
  if (!t) return 0;

  if (t === q) return 100;
  if (t.startsWith(q)) return 85;
  const idx = t.indexOf(q);
  if (idx >= 0) return Math.max(55, 75 - idx * 1.5);

  // All whitespace tokens must be found (order independent)
  const tokens = q.split(' ').filter(Boolean);
  if (tokens.length > 1) {
    let total = 0;
    let all = true;
    for (const token of tokens) {
      const tokenScore = fuzzyScore(token, t);
      if (tokenScore <= 0) { all = false; break; }
      total += tokenScore;
    }
    if (all) return Math.min(80, (total / tokens.length) * 0.95);
  }

  const sub = subsequenceScore(q, t);
  if (sub > 0) return sub;
  return 0;
}

export function trackSearchScore(track, query) {
  if (!track) return 0;
  const q = String(query || '').trim();
  if (!q) return 1;

  const fields = [
    [track.title, 1.15],
    [track.artist, 0.8],
    [track.album, 0.62],
    [track.albumArtist, 0.55],
    [Array.isArray(track.genres) ? track.genres.join(' ') : track.genre, 0.5],
    [track.year ? String(track.year) : '', 0.4],
    [track.composer || '', 0.35],
    [track.fileName || track.relativePath || '', 0.3],
  ];

  let best = 0;
  for (const [value, weight] of fields) {
    if (!value) continue;
    const score = fuzzyScore(q, value) * weight;
    if (score > best) best = score;
  }
  // Combined title + artist + album matching (e.g. "artist title")
  if (q.includes(' ')) {
    const combined = `${track.title || ''} ${track.artist || ''} ${track.album || ''}`;
    const combinedScore = fuzzyScore(q, combined) * 0.9;
    if (combinedScore > best) best = combinedScore;
  }
  return best;
}

export function searchTracks(tracks, query) {
  const list = Array.isArray(tracks) ? tracks : [];
  const q = String(query || '').trim();
  if (!q) return list;
  const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
  return list
    .map(t => ({ t, score: trackSearchScore(t, q) }))
    .filter(item => item.score > 0)
    .sort((a, b) => b.score - a.score || collator.compare(a.t?.title || '', b.t?.title || ''))
    .map(item => item.t);
}

export function albumSearchScore(album, query) {
  if (!album) return 0;
  const q = String(query || '').trim();
  if (!q) return 1;
  return Math.max(
    fuzzyScore(q, album.name || '') * 1.1,
    fuzzyScore(q, album.artist || '') * 0.7,
    fuzzyScore(q, album.year ? String(album.year) : '') * 0.4
  );
}

export function artistSearchScore(artist, query) {
  if (!artist) return 0;
  const q = String(query || '').trim();
  if (!q) return 1;
  return fuzzyScore(q, artist.name || '');
}

export function matchesTrackFuzzy(track, query) {
  return trackSearchScore(track, query) > 0;
}

/* --------------------------------- Filters -------------------------------- */

export function getFilterOptions(tracks) {
  const artists = new Set();
  const albums = new Set();
  const genres = new Set();
  const years = new Set();
  const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
  for (const t of tracks || []) {
    if (t.artist) artists.add(t.artist);
    if (t.album) albums.add(t.album);
    if (t.year) years.add(String(t.year));
    const gList = Array.isArray(t.genres) && t.genres.length > 0 ? t.genres : (t.genre ? [t.genre] : []);
    for (const g of gList) if (g) genres.add(g);
  }
  return {
    artists: [...artists].sort(collator.compare),
    albums: [...albums].sort(collator.compare),
    genres: [...genres].sort(collator.compare),
    years: [...years].sort((a, b) => Number(b) - Number(a)),
  };
}

export function getTrackGenres(track) {
  if (!track) return [];
  if (Array.isArray(track.genres) && track.genres.length > 0) return track.genres.filter(Boolean);
  if (track.genre) return [track.genre];
  return [];
}

export function filterTracks(tracks, filters = {}) {
  const { query = '', artist = '', album = '', genre = '', year = '', sort = 'default' } = filters;
  const artistNorm = normalizeText(artist);
  const albumNorm = normalizeText(album);
  const genreNorm = normalizeText(genre);
  const yearStr = String(year || '');
  const hasQuery = !!String(query || '').trim();

  let result = (tracks || []).filter(t => {
    if (!t) return false;
    if (artistNorm && normalizeText(t.artist) !== artistNorm && normalizeText(t.albumArtist) !== artistNorm) return false;
    if (albumNorm && normalizeText(t.album) !== albumNorm) return false;
    if (genreNorm) {
      const gs = getTrackGenres(t).map(normalizeText);
      if (!gs.includes(genreNorm)) return false;
    }
    if (yearStr && String(t.year || '') !== yearStr) return false;
    if (hasQuery && !matchesTrackFuzzy(t, query)) return false;
    return true;
  });

  if (hasQuery) {
    result = result
      .map(t => ({ t, score: trackSearchScore(t, query) }))
      .sort((a, b) => b.score - a.score)
      .map(item => item.t);
  }

  if (sort && sort !== 'default') {
    const collator = new Intl.Collator('tr-TR', { numeric: true, sensitivity: 'base' });
    result = [...result].sort((a, b) => {
      switch (sort) {
        case 'title': return collator.compare(a.title || '', b.title || '');
        case 'artist': return collator.compare(a.artist || '', b.artist || '') || collator.compare(a.album || '', b.album || '') || (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0);
        case 'album': return collator.compare(a.album || '', b.album || '') || (a.discNumber || 1) - (b.discNumber || 1) || (a.trackNumber || 0) - (b.trackNumber || 0);
        case 'duration': return (a.duration || 0) - (b.duration || 0);
        case 'added': return (b.addedAt || 0) - (a.addedAt || 0);
        case 'year': return (b.year || 0) - (a.year || 0) || collator.compare(a.title || '', b.title || '');
        default: return 0;
      }
    });
  }
  return result;
}
