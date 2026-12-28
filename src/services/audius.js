/**
 * Audius API Client for Muse
 * No-key, public streaming service.
 */

const APP_NAME = 'Muse';
const DISCOVERY_URL = 'https://api.audius.co';
const FALLBACK_HOST = 'https://discoveryprovider.audius.co';
const HOST_TTL_MS = 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 12000;

let cachedHost = '';
let cachedHostAt = 0;
let hostPromise = null;

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

/**
 * Resolve and cache the current Audius discovery host (~1h TTL).
 * Falls back to a known discovery provider if discovery fails.
 */
export async function resolveHost() {
  const now = Date.now();
  if (cachedHost && now - cachedHostAt < HOST_TTL_MS) {
    return cachedHost;
  }
  if (hostPromise) return hostPromise;

  hostPromise = (async () => {
    try {
      const res = await fetchWithTimeout(DISCOVERY_URL, {}, 8000);
      if (res.ok) {
        const data = await res.json().catch(() => null);
        const host = Array.isArray(data?.data) ? data.data.find(h => typeof h === 'string' && /^https?:\/\//i.test(h)) : '';
        if (host) {
          cachedHost = host.replace(/\/+$/, '');
          cachedHostAt = Date.now();
          return cachedHost;
        }
      }
    } catch {
      // fall through to fallback
    }
    cachedHost = FALLBACK_HOST;
    cachedHostAt = Date.now();
    return cachedHost;
  })();

  try {
    return await hostPromise;
  } finally {
    hostPromise = null;
  }
}

function mapTrack(track, host) {
  if (!track) return null;
  const id = typeof track.id === 'string' ? track.id.trim() : (track.id != null ? String(track.id).trim() : '');
  if (!id) return null;
  if (track.is_streamable === false) return null;
  if (track.is_stream_gated === true) return null;

  const genre = typeof track.genre === 'string' ? track.genre.trim() : '';
  const permalink = typeof track.permalink === 'string' ? track.permalink.trim() : '';
  const artwork = track.artwork && typeof track.artwork === 'object' ? track.artwork : null;
  const imageUrl =
    (typeof artwork?.['480x480'] === 'string' && artwork['480x480'].trim()) ||
    (typeof artwork?.['150x150'] === 'string' && artwork['150x150'].trim()) ||
    (typeof artwork?.['1000x1000'] === 'string' && artwork['1000x1000'].trim()) ||
    '';
  // stream.mirrors entries are bare creator-node hosts that do not serve a
  // playable stream directly, so there is no reliable fallback URL; the
  // discovery host /stream endpoint 302s to a rotating CDN on every play.
  const fallbackUrl = '';
  const title = typeof track.title === 'string' ? track.title.trim() : '';
  const artistName =
    (typeof track.user?.name === 'string' && track.user.name.trim()) ||
    (typeof track.user?.handle === 'string' && track.user.handle.trim()) ||
    'Audius';

  return {
    id: 'audius:' + id,
    title: title || 'Untitled',
    artist: artistName,
    album: '',
    duration: Math.max(0, Math.round(Number(track.duration) || 0)),
    genres: genre ? [genre] : [],
    imageUrl,
    streamUrl: `${host}/v1/tracks/${encodeURIComponent(id)}/stream?app_name=${APP_NAME}`,
    fallbackUrl,
    source: 'audius',
    isLive: false,
    isLocal: false,
    codec: 'MP3',
    bitrate: 0,
    permalink: permalink ? 'https://audius.co' + (permalink.startsWith('/') ? permalink : '/' + permalink) : '',
    playCount: Number(track.play_count) || 0,
    releaseDate: typeof track.release_date === 'string' ? track.release_date.trim() : '',
    genre,
  };
}

export async function trendingTracks({ limit = 25, time = 'week', genre = '' } = {}) {
  const host = await resolveHost();
  const genreParam = typeof genre === 'string' ? genre.trim() : '';
  const params = new URLSearchParams({
    app_name: APP_NAME,
    limit: String(genreParam ? Math.min(100, Math.max(limit, 50)) : limit),
    time: String(time || 'week'),
  });
  if (genreParam) params.set('genre', genreParam);
  const res = await fetchWithTimeout(`${host}/v1/tracks/trending?${params.toString()}`);
  if (!res.ok) throw new Error(`Audius trending failed: HTTP ${res.status}`);
  const data = await res.json();
  const items = Array.isArray(data?.data) ? data.data : [];
  const genreFilter = genreParam.toLowerCase();
  const tracks = items
    .map(item => mapTrack(item, host))
    .filter(Boolean)
    .filter(track => !genreFilter || track.genre.toLowerCase() === genreFilter);
  return genreParam ? tracks.slice(0, limit) : tracks;
}

export async function searchTracks(query, { limit = 25 } = {}) {
  const q = typeof query === 'string' ? query.trim() : '';
  if (!q) return [];
  const host = await resolveHost();
  const params = new URLSearchParams({
    query: q,
    app_name: APP_NAME,
    limit: String(limit),
  });
  const res = await fetchWithTimeout(`${host}/v1/tracks/search?${params.toString()}`);
  if (!res.ok) throw new Error(`Audius search failed: HTTP ${res.status}`);
  const data = await res.json();
  const items = Array.isArray(data?.data) ? data.data : [];
  return items.map(item => mapTrack(item, host)).filter(Boolean);
}
