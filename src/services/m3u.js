import { normalizeText } from './search';

/**
 * Parse an M3U / M3U8 playlist text into entries.
 */
export function parseM3U(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/);
  const entries = [];
  let pending = null;

  const flushPending = () => {
    if (pending) {
      entries.push(pending);
      pending = null;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith('#EXTM3U') || line.startsWith('#PLAYLIST:') || line.startsWith('#EXT-BY')) continue;

    if (line.startsWith('#EXTINF:')) {
      flushPending();
      const body = line.slice('#EXTINF:'.length);
      const commaIdx = body.indexOf(',');
      const durStr = (commaIdx >= 0 ? body.slice(0, commaIdx) : body).trim();
      const display = (commaIdx >= 0 ? body.slice(commaIdx + 1) : '').trim();
      let duration = parseInt(durStr, 10);
      if (!Number.isFinite(duration) || duration < 0) duration = 0;

      let artist = '';
      let title = display;
      // Support EXTINF attributes like tvg-name, artist="...", title="..."
      const attrArtist = /artist="([^"]*)"/i.exec(durStr);
      const attrTitle = /title="([^"]*)"/i.exec(durStr);
      if (attrArtist || attrTitle) {
        artist = attrArtist ? attrArtist[1].trim() : '';
        title = attrTitle ? attrTitle[1].trim() : title;
      }
      if (!artist && display.includes(' - ')) {
        const idx = display.indexOf(' - ');
        artist = display.slice(0, idx).trim();
        title = display.slice(idx + 3).trim();
      }
      pending = { duration, artist, title, path: '', rawExtinf: line };
      continue;
    }

    if (line.startsWith('#')) continue;

    let target = line;
    if (/^file:\/\//i.test(target)) {
      try {
        let decoded = decodeURIComponent(target.replace(/^file:\/\//i, ''));
        if (/^\/[A-Za-z]:/.test(decoded)) decoded = decoded.slice(1);
        target = decoded;
      } catch {}
    }

    if (pending) {
      pending.path = target;
      entries.push(pending);
      pending = null;
    } else {
      entries.push({ duration: 0, artist: '', title: '', path: target, rawExtinf: '' });
    }
  }
  flushPending();
  return entries.filter(e => e.path);
}

function baseNameNoExt(p) {
  const clean = String(p || '').replace(/[?#].*$/, '');
  const parts = clean.split(/[\\/]/);
  const base = parts[parts.length - 1] || '';
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(0, dot) : base;
}

function normalizePath(p) {
  return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '').toLocaleLowerCase('tr-TR');
}

/**
 * Match parsed M3U entries against a list of known tracks.
 */
export function matchM3UEntries(entries, tracks) {
  const live = Array.isArray(tracks) ? tracks.filter(Boolean) : [];
  const byPath = new Map();
  const byBase = new Map();
  const byUrl = new Map();
  const byTitleArtist = new Map();
  const byTitle = new Map();

  const addToMap = (map, key, track) => {
    if (!key) return;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(track);
  };

  for (const t of live) {
    if (t.localPath) {
      addToMap(byPath, normalizePath(t.localPath), t);
      const base = baseNameNoExt(t.localPath).toLocaleLowerCase('tr-TR');
      addToMap(byBase, base, t);
    }
    if (t.streamUrl) addToMap(byUrl, String(t.streamUrl), t);
    const ta = `${normalizeText(t.artist)}|${normalizeText(t.title)}`;
    addToMap(byTitleArtist, ta, t);
    addToMap(byTitle, normalizeText(t.title), t);
  }

  const matched = [];
  const unmatched = [];
  const usedIds = new Set();

  for (const entry of entries) {
    const entryPathNorm = normalizePath(entry.path);
    let candidates = byPath.get(entryPathNorm);
    if (!candidates && /^https?:\/\//i.test(entry.path)) candidates = byUrl.get(entry.path);

    if (!candidates) {
      const baseFromPath = baseNameNoExt(entry.path).toLocaleLowerCase('tr-TR');
      const baseFromTitle = normalizeText(entry.title);
      if (baseFromPath) candidates = byBase.get(baseFromPath);
      if (!candidates && entry.artist && entry.title) {
        candidates = byTitleArtist.get(`${normalizeText(entry.artist)}|${normalizeText(entry.title)}`);
      }
      if (!candidates && entry.title) {
        candidates = byTitle.get(normalizeText(entry.title));
      }
      if (!candidates && baseFromTitle) {
        candidates = byTitle.get(baseFromTitle);
      }
    }

    if (candidates && candidates.length > 0) {
      // Prefer first candidate not yet used in this import
      const pick = candidates.find(t => !usedIds.has(t.id)) || candidates[0];
      if (pick) {
        matched.push({ entry, track: pick });
        usedIds.add(pick.id);
        continue;
      }
    }
    unmatched.push(entry);
  }

  return { matched, unmatched };
}

export function generateM3U(name, items) {
  // items: [{ track, location }]
  const lines = ['#EXTM3U'];
  if (name) lines.push(`#PLAYLIST:${String(name).replace(/\r?\n/g, ' ')}`);
  for (const item of items || []) {
    const t = item?.track;
    if (!t) continue;
    const location = item.location || t.localPath || t.streamUrl || '';
    if (!location) continue;
    const dur = Math.round(Number(t.duration) || -1);
    const label = t.artist && t.title ? `${t.artist} - ${t.title}` : (t.title || t.artist || location);
    lines.push(`#EXTINF:${dur < 0 ? -1 : dur},${label}`);
    lines.push(location);
  }
  return lines.join('\n') + '\n';
}
