/**
 * Lyrics parser & synchronizer - improved handling for 2/3 digit ms
 */

export function parseLrc(lrcText) {
  if (!lrcText) return [];
  if (Array.isArray(lrcText)) return lrcText.filter(i => i && typeof i.time === 'number');

  const lines = lrcText.split('\n');
  const result = [];
  // Supports [mm:ss.xx] , [mm:ss.xxx] , [mm:ss] and multiple tags per line
  const timeRegex = /\[(\d{1,3}):(\d{2})(?:\.(\d{2,3}))?\]/g;

  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    const matches = [...rawLine.matchAll(timeRegex)];
    const text = rawLine.replace(timeRegex, '').trim();
    if (matches.length === 0 || !text) continue;

    for (const match of matches) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      let frac = 0;
      if (match[3]) {
        if (match[3].length === 2) frac = parseInt(match[3], 10) / 100;
        else if (match[3].length === 3) frac = parseInt(match[3], 10) / 1000;
        else frac = parseFloat(`0.${match[3]}`);
      }
      // Validate time ranges
      if (Number.isNaN(min) || Number.isNaN(sec) || sec >= 60) continue;
      const timeInSeconds = min * 60 + sec + frac;
      result.push({ time: timeInSeconds, text });
    }
  }

  if (result.length === 0) {
    // Plain (non-timestamped) lyrics: show every line, unsynchronized
    const plain = lrcText.split('\n').map(l => l.trim()).filter(Boolean);
    return plain.map(text => ({ time: 0, text }));
  }

  return result.sort((a, b) => a.time - b.time);
}

export function getActiveLyricIndex(lyrics, currentTime) {
  if (!lyrics || lyrics.length === 0) return -1;
  // Binary search for better performance on long lyrics
  let low = 0;
  let high = lyrics.length - 1;
  let activeIndex = -1;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    if (currentTime >= lyrics[mid].time) {
      activeIndex = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return activeIndex;
}
