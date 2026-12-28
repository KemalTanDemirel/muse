/**
 * Internet Archive audio service for Muse (no API key required).
 * Uses the public advancedsearch + metadata endpoints and direct download URLs.
 */

const ARCHIVE_BASE = 'https://archive.org';
const REQUEST_TIMEOUT_MS = 15000;
const MAX_TRACKS = 200;

// Audio formats exposed by the metadata endpoint, e.g. "VBR MP3", "24bit Flac", "Ogg Vorbis".
const AUDIO_FORMAT_RE = /MP3|Flac|Ogg Vorbis|WAVE|AAC/i;
const AUDIO_EXT_RE = /\.(mp3|flac|ogg|oga|wav|m4a|aac)$/i;

function toText(value) {
  if (value === null || value === undefined) return '';
  if (Array.isArray(value)) {
    return value.map(item => toText(item)).filter(Boolean).join(', ');
  }
  return String(value).trim();
}

function normalizeSubjects(value) {
  if (Array.isArray(value)) {
    return value.map(item => toText(item)).filter(Boolean);
  }
  const text = toText(value);
  if (!text) return [];
  return text.split(/[,;]/).map(part => part.trim()).filter(Boolean);
}

function getImageUrl(identifier) {
  return `${ARCHIVE_BASE}/services/img/${encodeURIComponent(identifier)}`;
}

/**
 * Build a direct download URL for a file inside an Internet Archive item.
 * Each path segment is encoded individually so nested folders keep their slashes.
 */
export function getDownloadUrl(identifier, fileName) {
  const id = encodeURIComponent(String(identifier || '').trim());
  const encodedPath = String(fileName || '')
    .split('/')
    .filter(segment => segment.length > 0)
    .map(segment => encodeURIComponent(segment))
    .join('/');
  return `${ARCHIVE_BASE}/download/${id}/${encodedPath}`;
}

function codecFromFormat(format, fileName) {
  const name = String(fileName || '').toLowerCase();
  const extMatch = name.match(/\.(mp3|flac|ogg|oga|wav|m4a|aac)$/);
  if (extMatch) {
    const ext = extMatch[1];
    if (ext === 'oga') return 'OGG';
    if (ext === 'm4a') return 'AAC';
    return ext.toUpperCase();
  }
  const formatText = String(format || '');
  if (/flac/i.test(formatText)) return 'FLAC';
  if (/ogg/i.test(formatText)) return 'OGG';
  if (/wave|wav/i.test(formatText)) return 'WAV';
  if (/aac/i.test(formatText)) return 'AAC';
  if (/mp3/i.test(formatText)) return 'MP3';
  return '';
}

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
 * Fetch JSON from an Internet Archive endpoint.
 * The API occasionally returns an HTML error page instead of JSON for hard
 * queries, so a JSON parse failure is retried once before giving up.
 */
async function fetchArchiveJson(url, timeoutMs = REQUEST_TIMEOUT_MS) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    let res;
    try {
      res = await fetchWithTimeout(url, {}, timeoutMs);
    } catch (err) {
      if (err.name === 'AbortError') {
        throw new Error('Internet Archive request timed out.');
      }
      throw new Error(`Internet Archive request failed: ${err.message}`);
    }
    if (!res.ok) {
      throw new Error(`Internet Archive request failed: HTTP ${res.status}`);
    }
    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      lastError = new Error('Internet Archive returned an invalid response.');
    }
  }
  throw lastError || new Error('Internet Archive returned an invalid response.');
}

function escapeLucene(text) {
  return String(text).replace(/([+\-&|!(){}[\]^"~*?:\\/])/g, '\\$1');
}

function buildSearchQuery(query) {
  const clean = String(query ?? '').trim();
  if (!clean) return 'mediatype:audio';
  return `mediatype:audio AND (${escapeLucene(clean)})`;
}

/**
 * Search Internet Archive audio items.
 * Returns { items, total, page } where each item is a lightweight search hit.
 */
export async function searchAudio({ query = '', page = 1, rows = 24, sort = 'downloads desc' } = {}) {
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const rowsNum = Math.min(100, Math.max(1, parseInt(rows, 10) || 24));
  const sortText = toText(sort) || 'downloads desc';

  const params = new URLSearchParams();
  params.append('q', buildSearchQuery(query));
  params.append('fl[]', 'identifier');
  params.append('fl[]', 'title');
  params.append('fl[]', 'creator');
  params.append('fl[]', 'licenseurl');
  params.append('fl[]', 'downloads');
  params.append('fl[]', 'year');
  params.append('sort[]', sortText);
  params.append('rows', String(rowsNum));
  params.append('page', String(pageNum));
  params.append('output', 'json');

  const url = `${ARCHIVE_BASE}/advancedsearch.php?${params.toString()}`;
  const data = await fetchArchiveJson(url);
  const response = data?.response || {};
  const docs = Array.isArray(response.docs) ? response.docs : [];

  const items = docs
    .map(doc => {
      const id = toText(doc?.identifier);
      return {
        id,
        title: toText(doc?.title) || id,
        creator: toText(doc?.creator) || 'Internet Archive',
        licenseUrl: toText(doc?.licenseurl),
        downloads: Number(doc?.downloads) || 0,
        imageUrl: id ? getImageUrl(id) : '',
        year: toText(doc?.year),
      };
    })
    .filter(item => item.id);

  return {
    items,
    total: Number(response.numFound) || 0,
    page: pageNum,
  };
}

function isPlayableAudioFile(file) {
  if (!file || typeof file !== 'object') return false;
  const name = toText(file.name);
  if (!name) return false;
  if (!AUDIO_EXT_RE.test(name)) return false;
  const format = toText(file.format);
  if (format && !AUDIO_FORMAT_RE.test(format)) return false;
  return true;
}

function fileSortRank(file) {
  const isOriginal = toText(file.source).toLowerCase() === 'original' ? 0 : 1;
  const isMp3 = /mp3/i.test(toText(file.format)) ? 0 : 1;
  return isOriginal * 10 + isMp3;
}

/**
 * Fetch an Internet Archive item's playable audio files as Muse tracks.
 * Originals are listed before derivatives; MP3s first within each group.
 * Returns [] when the item has no audio files; throws on HTTP failure.
 */
export async function getItemTracks(identifier) {
  const id = toText(identifier);
  if (!id) return [];

  const url = `${ARCHIVE_BASE}/metadata/${encodeURIComponent(id)}`;
  const data = await fetchArchiveJson(url);
  const meta = data?.metadata || {};
  const files = Array.isArray(data?.files) ? data.files : [];

  const metaTitle = toText(meta.title);
  const creatorString = toText(meta.creator);
  const licenseUrl = toText(meta.licenseurl);
  const subjects = normalizeSubjects(meta.subject);
  const imageUrl = getImageUrl(id);

  const ordered = files
    .map((file, index) => ({ file, index }))
    .filter(entry => isPlayableAudioFile(entry.file))
    .sort((a, b) => fileSortRank(a.file) - fileSortRank(b.file) || a.index - b.index)
    .slice(0, MAX_TRACKS);

  return ordered.map(({ file }) => {
    const fileName = toText(file.name);
    const format = toText(file.format);
    return {
      id: `archive:${id}:${fileName}`,
      title: toText(file.title) || metaTitle || fileName,
      artist: toText(file.artist) || toText(file.creator) || creatorString || 'Internet Archive',
      album: toText(file.album) || metaTitle || '',
      duration: parseFloat(file.length) || 0,
      genres: [...subjects],
      imageUrl,
      streamUrl: getDownloadUrl(id, fileName),
      fallbackUrl: '',
      source: 'archive',
      isLive: false,
      isLocal: false,
      codec: codecFromFormat(format, fileName),
      bitrate: 0,
      trackNumber: parseInt(file.track, 10) || 0,
      licenseUrl,
      archiveId: id,
      fileName,
    };
  });
}
