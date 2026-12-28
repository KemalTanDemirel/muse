/**
 * Radio Browser API client for Muse.
 * Keyless public API with mirror fallback; returns Muse track objects.
 */

export const RADIO_MIRRORS = [
  'https://all.api.radio-browser.info',
  'https://de1.api.radio-browser.info',
  'https://de2.api.radio-browser.info',
  'https://at1.api.radio-browser.info',
  'https://fi1.api.radio-browser.info',
];

const REQUEST_TIMEOUT_MS = 10000;
const DEFAULT_HEADERS = {
  'User-Agent': 'Muse/1.7 (Electron music player)',
};

let mirrorIndex = 0;

function orderedMirrors() {
  const start = mirrorIndex % RADIO_MIRRORS.length;
  const list = [];
  for (let i = 0; i < RADIO_MIRRORS.length; i += 1) {
    list.push(RADIO_MIRRORS[(start + i) % RADIO_MIRRORS.length]);
  }
  return list;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

async function fetchJson(path, { timeoutMs } = {}) {
  let lastStatus = 0;
  let lastError = null;
  const mirrors = orderedMirrors();

  for (let i = 0; i < mirrors.length; i += 1) {
    const mirror = mirrors[i];
    try {
      const res = await fetchWithTimeout(
        `${mirror}${path}`,
        { method: 'GET', headers: DEFAULT_HEADERS },
        timeoutMs || REQUEST_TIMEOUT_MS,
      );
      if (!res.ok) {
        lastStatus = res.status;
        lastError = new Error(`HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      mirrorIndex = (mirrorIndex + i) % RADIO_MIRRORS.length;
      return data;
    } catch (err) {
      lastError = err;
    }
  }

  if (lastStatus) {
    throw new Error(`Radio Browser isteği başarısız (HTTP ${lastStatus})`);
  }
  throw new Error(`Radio Browser isteği başarısız (${lastError?.message || 'ağ hatası'})`);
}

function str(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function toNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function isHlsStation(station) {
  const hls = station?.hls;
  return hls === 1 || String(hls) === '1' || hls === true || String(hls).toLowerCase() === 'true';
}

function isBroken(station) {
  const ok = station?.lastcheckok;
  return ok === 0 || String(ok) === '0';
}

/**
 * Convert a Radio Browser station object into a Muse track.
 * Returns null for unusable stations (HLS, broken, missing stream).
 */
function mapStation(station) {
  if (!station || isHlsStation(station) || isBroken(station)) return null;

  const stationuuid = str(station.stationuuid);
  const streamUrl = str(station.url_resolved) || str(station.url);
  if (!stationuuid || !streamUrl) return null;

  const rawTags = str(station.tags);
  const tags = rawTags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  const resolvedUrl = str(station.url_resolved);
  const rawUrl = str(station.url);
  const fallbackUrl = rawUrl && rawUrl !== resolvedUrl && !/\.m3u8?(\?|$)/i.test(rawUrl)
    ? rawUrl
    : '';

  const country = str(station.country);
  const name = str(station.name);
  const codec = str(station.codec).toUpperCase();

  return {
    id: `radio:${stationuuid}`,
    title: name || stationuuid.slice(0, 8),
    artist: country || tags[0] || 'Radio',
    album: '',
    duration: 0,
    genres: tags,
    imageUrl: str(station.favicon),
    streamUrl,
    fallbackUrl,
    source: 'radio',
    isLive: true,
    isLocal: false,
    codec,
    bitrate: toNumber(station.bitrate),
    votes: toNumber(station.votes),
    stationUuid: stationuuid,
    country,
    countryCode: str(station.countrycode),
    language: str(station.language),
    homepage: str(station.homepage),
  };
}

/** Map stations to unique tracks, preserving order and skipping invalid ones. */
function mapStations(stations) {
  if (!Array.isArray(stations)) return [];
  const seen = new Set();
  const tracks = [];
  for (const station of stations) {
    const track = mapStation(station);
    if (!track || seen.has(track.stationUuid)) continue;
    seen.add(track.stationUuid);
    tracks.push(track);
  }
  return tracks;
}

function buildQuery(params) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  return search.toString();
}

/**
 * Search Radio Browser stations.
 * @param {{ query?: string, tag?: string, country?: string, language?: string, order?: string, limit?: number, offset?: number }} [opts]
 * @returns {Promise<Array<object>>}
 */
export async function searchStationsPage({
  query = '',
  tag = '',
  country = '',
  language = '',
  order = 'votes',
  limit = 60,
  offset = 0,
} = {}) {
  const qs = buildQuery({
    name: str(query),
    tag: str(tag),
    countrycode: str(country).toUpperCase(),
    language: str(language),
    order: str(order) || 'votes',
    reverse: 'true',
    hidebroken: 'true',
    limit,
    offset,
  });
  const data = await fetchJson(`/json/stations/search?${qs}`);
  const rawCount = Array.isArray(data) ? data.length : 0;
  return { tracks: mapStations(data), rawCount };
}

export async function searchStations(opts = {}) {
  const { tracks } = await searchStationsPage(opts);
  return tracks;
}

/**
 * Fetch top-voted stations, falling back to a votes-ordered search.
 * @param {number} [limit]
 * @returns {Promise<Array<object>>}
 */
export async function getTopStations(limit = 60) {
  let data = null;
  try {
    const qs = buildQuery({ limit, hidebroken: 'true' });
    data = await fetchJson(`/json/stations/topvote?${qs}`);
  } catch {
    data = null;
  }
  let tracks = mapStations(data);
  if (tracks.length > 0) return tracks;

  try {
    tracks = await searchStations({ order: 'votes', limit, offset: 0 });
  } catch {
    tracks = [];
  }
  return tracks;
}

/**
 * Get top tags by station count.
 * @param {number} [limit]
 * @returns {Promise<Array<{ name: string, count: number }>>}
 */
export async function getTags(limit = 30) {
  const qs = buildQuery({ limit, order: 'stationcount', reverse: 'true' });
  const data = await fetchJson(`/json/tags?${qs}`);
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => ({
      name: str(item?.name),
      count: toNumber(item?.stationcount),
    }))
    .filter((item) => item.name);
}

/**
 * Get top countries by station count.
 * @param {number} [limit]
 * @returns {Promise<Array<{ name: string, code: string, count: number }>>}
 */
export async function getCountries(limit = 40) {
  const qs = buildQuery({ limit, order: 'stationcount', reverse: 'true' });
  const data = await fetchJson(`/json/countries?${qs}`);
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => ({
      name: str(item?.name),
      code: str(item?.iso_3166_1),
      count: toNumber(item?.stationcount),
    }))
    .filter((item) => item.name);
}

/**
 * Get top languages by station count.
 * @param {number} [limit]
 * @returns {Promise<Array<{ name: string, code: string, count: number }>>}
 */
export async function getLanguages(limit = 30) {
  const qs = buildQuery({ limit, order: 'stationcount', reverse: 'true' });
  const data = await fetchJson(`/json/languages?${qs}`);
  if (!Array.isArray(data)) return [];
  return data
    .map((item) => ({
      name: str(item?.name),
      code: str(item?.iso_639),
      count: toNumber(item?.stationcount),
    }))
    .filter((item) => item.name);
}

/**
 * Register a station click. Fire-and-forget: never throws.
 * @param {string} stationUuid
 * @returns {Promise<void>}
 */
export async function registerClick(stationUuid) {
  const uuid = str(stationUuid);
  if (!uuid) return;
  try {
    await fetchJson(`/json/url/${encodeURIComponent(uuid)}`, { timeoutMs: 5000 });
  } catch {
    // Intentionally ignored; click tracking is best-effort.
  }
}
