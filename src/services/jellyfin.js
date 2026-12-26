/**
 * Jellyfin REST API Client for Muse
 */

const CLIENT_NAME = 'Muse';
const DEVICE_NAME = 'Windows Desktop';
const DEVICE_ID = 'muse-windows-desktop-01';
const VERSION = '1.5.0';

function getAuthHeader(token = '') {
  const base = `MediaBrowser Client="${CLIENT_NAME}", Device="${DEVICE_NAME}", DeviceId="${DEVICE_ID}", Version="${VERSION}"`;
  if (token) {
    return `${base}, Token="${token}"`;
  }
  return base;
}

export function normalizeServerUrl(url) {
  if (!url) return '';
  let clean = url.trim();
  // Auto-prepend http if missing, strip trailing slashes
  if (!/^https?:\/\//i.test(clean)) {
    clean = 'http://' + clean;
  }
  return clean.replace(/\/+$/, '');
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
}

function authHeaders(token, extra = {}) {
  return {
    'X-Emby-Authorization': getAuthHeader(token),
    ...extra,
  };
}

// Jellyfin image endpoints require authentication; <img> tags can't send custom headers,
// so the API key must be passed as a query parameter.
function imageUrl(cleanUrl, itemId, token, width = 400) {
  if (!itemId) return null;
  return `${cleanUrl}/Items/${encodeURIComponent(itemId)}/Images/Primary?fillWidth=${width}&quality=90&api_key=${encodeURIComponent(token)}`;
}

function mapTrack(item, cleanUrl, token) {
  const durationSec = item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10000000) : 0;
  const albumImage = item.AlbumId ? imageUrl(cleanUrl, item.AlbumId, token) : null;
  const primaryImage = item.ImageTags?.Primary ? imageUrl(cleanUrl, item.Id, token) : null;
  const streamUrl = `${cleanUrl}/Audio/${encodeURIComponent(item.Id)}/stream?static=true&api_key=${encodeURIComponent(token)}`;
  const fallbackUrl = `${cleanUrl}/Items/${encodeURIComponent(item.Id)}/Download?api_key=${encodeURIComponent(token)}`;
  const container = item.Container || item.MediaSources?.[0]?.Container || '';
  return {
    id: item.Id,
    title: item.Name || 'Bilinmeyen Parça',
    artist: item.Artists?.join(', ') || item.AlbumArtist || 'Bilinmeyen Sanatçı',
    artistId: item.ArtistItems?.[0]?.Id || '',
    album: item.Album || 'Bilinmeyen Albüm',
    albumId: item.AlbumId || '',
    duration: durationSec,
    genres: item.Genres || [],
    trackNumber: item.IndexNumber || 1,
    discNumber: item.ParentIndexNumber || 1,
    container,
    streamUrl,
    fallbackUrl,
    imageUrl: primaryImage || albumImage,
    isFavorite: item.UserData?.IsFavorite || false,
  };
}

export async function pingServer(serverUrl) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    const res = await fetchWithTimeout(`${cleanUrl}/System/Info/Public`, {
      headers: {
        'X-Emby-Authorization': getAuthHeader(),
      },
    }, 8000);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return await res.json();
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Jellyfin sunucusuna bağlanılamadı: zaman aşımı');
    throw new Error(`Jellyfin sunucusuna bağlanılamadı: ${err.message}`);
  }
}

export async function authenticateUser(serverUrl, username, password) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  if (!cleanUrl) throw new Error('Sunucu adresi gerekli.');
  if (!username?.trim()) throw new Error('Kullanıcı adı gerekli.');
  try {
    const res = await fetchWithTimeout(`${cleanUrl}/Users/AuthenticateByName`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emby-Authorization': getAuthHeader(),
      },
      body: JSON.stringify({
        Username: username.trim(),
        Pw: password || '',
      }),
    }, 10000);

    if (!res.ok) {
      if (res.status === 401 || res.status === 400) {
        throw new Error('Kullanıcı adı veya şifre hatalı.');
      }
      throw new Error(`Giriş başarısız: HTTP ${res.status}`);
    }

    const data = await res.json();
    if (!data.AccessToken || !data.User?.Id) throw new Error('Sunucudan geçersiz yanıt alındı.');
    return {
      serverUrl: cleanUrl,
      token: data.AccessToken,
      userId: data.User.Id,
      username: data.User.Name,
      serverId: data.ServerId,
    };
  } catch (err) {
    if (err.name === 'AbortError') throw new Error('Giriş zaman aşımına uğradı.');
    throw new Error(err.message || 'Giriş yapılamadı.');
  }
}

export async function getMusicLibraries(serverUrl, token, userId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const res = await fetchWithTimeout(`${cleanUrl}/Users/${encodeURIComponent(userId)}/Views`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Kütüphaneler alınamadı.');
  const data = await res.json();
  return (data.Items || []).filter(item => item.CollectionType === 'music');
}

export async function getArtists(serverUrl, token, userId, parentId = '', search = '', limit = 100) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'MusicArtist',
    Recursive: 'true',
    SortBy: 'SortName',
    SortOrder: 'Ascending',
    Limit: limit.toString(),
    EnableImages: 'true',
  });
  if (parentId) params.append('ParentId', parentId);
  if (search) params.append('SearchTerm', search);

  const res = await fetchWithTimeout(`${cleanUrl}/Artists?${params.toString()}`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Sanatçılar alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name || 'Bilinmeyen Sanatçı',
    overview: item.Overview || '',
    trackCount: item.SongCount || 0,
    imageUrl: item.ImageTags?.Primary ? imageUrl(cleanUrl, item.Id, token, 400) : null,
    backdropUrl: item.BackdropImageTags?.[0] ? `${cleanUrl}/Items/${encodeURIComponent(item.Id)}/Images/Backdrop/0?fillWidth=1200&quality=90&api_key=${encodeURIComponent(token)}` : null,
  }));
}

export async function getAlbums(serverUrl, token, userId, artistId = '', parentId = '', search = '', limit = 100) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'MusicAlbum',
    Recursive: 'true',
    SortBy: 'SortName',
    SortOrder: 'Ascending',
    Limit: limit.toString(),
    EnableImages: 'true',
    Fields: 'ItemCounts,PrimaryImageAspectRatio,Genres,ProductionYear',
  });
  if (artistId) params.append('ArtistIds', artistId);
  if (parentId) params.append('ParentId', parentId);
  if (search) params.append('SearchTerm', search);

  const res = await fetchWithTimeout(`${cleanUrl}/Users/${encodeURIComponent(userId)}/Items?${params.toString()}`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Albümler alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name || 'Bilinmeyen Albüm',
    artist: item.AlbumArtist || item.Artists?.[0] || 'Çeşitli Sanatçılar',
    artistId: item.ArtistItems?.[0]?.Id || '',
    year: item.ProductionYear || '',
    songCount: item.ChildCount || 0,
    imageUrl: item.ImageTags?.Primary ? imageUrl(cleanUrl, item.Id, token, 400) : null,
    ambientColor: 'rgba(29, 185, 84, 0.25)',
  }));
}

const TRACK_FIELDS = 'MediaSources,ItemCounts,Genres,AlbumArtist,Artists,ProductionYear,IndexNumber,ParentIndexNumber,Container';

export async function getTracks(serverUrl, token, userId, albumId = '', artistId = '', parentId = '', search = '', limit = 500) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'Audio',
    Recursive: 'true',
    SortBy: albumId ? 'ParentIndexNumber,IndexNumber,SortName' : 'SortName',
    SortOrder: 'Ascending',
    Limit: limit.toString(),
    Fields: TRACK_FIELDS,
    EnableImages: 'true',
  });
  if (albumId) params.append('ParentId', albumId);
  if (artistId) params.append('ArtistIds', artistId);
  if (parentId && !albumId) params.append('ParentId', parentId);
  if (search) params.append('SearchTerm', search);

  const res = await fetchWithTimeout(`${cleanUrl}/Users/${encodeURIComponent(userId)}/Items?${params.toString()}`, {
    headers: authHeaders(token),
  }, 15000);
  if (!res.ok) throw new Error('Şarkılar alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => mapTrack(item, cleanUrl, token));
}

export async function getPlaylistItems(serverUrl, token, userId, playlistId, limit = 500) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    userId,
    Limit: limit.toString(),
    Fields: TRACK_FIELDS,
    EnableImages: 'true',
  });
  const res = await fetchWithTimeout(`${cleanUrl}/Playlists/${encodeURIComponent(playlistId)}/Items?${params.toString()}`, {
    headers: authHeaders(token),
  }, 15000);
  if (!res.ok) throw new Error('Çalma listesi şarkıları alınamadı.');
  const data = await res.json();
  return (data.Items || [])
    .filter(item => !item.Type || item.Type === 'Audio')
    .map(item => mapTrack(item, cleanUrl, token));
}

export async function getPlaylists(serverUrl, token, userId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'Playlist',
    Recursive: 'true',
    SortBy: 'SortName',
    EnableImages: 'true',
  });
  const res = await fetchWithTimeout(`${cleanUrl}/Users/${encodeURIComponent(userId)}/Items?${params.toString()}`, {
    headers: authHeaders(token),
  });
  if (!res.ok) throw new Error('Çalma listeleri alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name || 'Çalma Listesi',
    description: item.Overview || '',
    trackCount: item.ChildCount || 0,
    imageUrl: item.ImageTags?.Primary ? imageUrl(cleanUrl, item.Id, token, 400) : null,
    ambientColor: 'rgba(29, 185, 84, 0.25)',
  }));
}

export async function toggleFavorite(serverUrl, token, userId, itemId, isFavorite) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const method = isFavorite ? 'POST' : 'DELETE';
  try {
    const res = await fetchWithTimeout(`${cleanUrl}/Users/${encodeURIComponent(userId)}/FavoriteItems/${encodeURIComponent(itemId)}`, {
      method,
      headers: authHeaders(token),
    }, 8000);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Normalize Jellyfin lyrics response to a sorted [{ time, text }] array,
 * or return an LRC string for the parser.
 * Jellyfin 10.9+ returns { Lyrics: [{ Start (ticks), Text }] }.
 */
function normalizeLyricsPayload(data) {
  if (!data) return null;
  const raw = data.Lyrics !== undefined ? data.Lyrics : data;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? trimmed : null;
  }
  if (!Array.isArray(raw)) return null;
  const mapped = raw.map(line => {
    if (!line) return null;
    if (typeof line === 'string') {
      const t = line.trim();
      return t ? { time: 0, text: t } : null;
    }
    const text = String(line.Text ?? line.text ?? '').trim();
    if (!text) return null;
    let time = 0;
    if (typeof line.time === 'number') {
      time = line.time;
    } else if (typeof line.Time === 'number') {
      time = line.Time;
    } else if (line.Start !== undefined && line.Start !== null) {
      const startVal = Number(line.Start);
      if (Number.isFinite(startVal)) {
        // Jellyfin Start is usually in ticks (100ns); small values are already seconds
        time = Math.abs(startVal) > 100000 ? startVal / 10000000 : startVal;
      }
    }
    if (!Number.isFinite(time) || time < 0) time = 0;
    return { time, text };
  }).filter(Boolean);
  if (mapped.length === 0) return null;
  mapped.sort((a, b) => a.time - b.time);
  return mapped;
}

export async function getTrackLyrics(serverUrl, token, itemId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    const res = await fetchWithTimeout(`${cleanUrl}/Audio/${encodeURIComponent(itemId)}/Lyrics`, {
      headers: authHeaders(token),
    }, 6000);
    if (!res.ok) {
      // 404 = no lyrics, not an error - suppress console noise
      return null;
    }
    const data = await res.json().catch(() => null);
    return normalizeLyricsPayload(data);
  } catch {
    return null;
  }
}

export async function reportPlaybackStart(serverUrl, token, itemId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetchWithTimeout(`${cleanUrl}/Sessions/Playing`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ItemId: itemId,
        PlayMethod: 'DirectStream',
        CanSeek: true,
        PositionTicks: 0,
      }),
    }, 8000);
  } catch {}
}

export async function reportPlaybackProgress(serverUrl, token, itemId, positionSec, isPaused = false) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetchWithTimeout(`${cleanUrl}/Sessions/Playing/Progress`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ItemId: itemId,
        PositionTicks: Math.max(0, Math.round(positionSec * 10000000)),
        IsPaused: isPaused,
        PlayMethod: 'DirectStream',
      }),
    }, 8000);
  } catch {}
}

export async function reportPlaybackStopped(serverUrl, token, itemId, positionSec) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetchWithTimeout(`${cleanUrl}/Sessions/Playing/Stopped`, {
      method: 'POST',
      headers: authHeaders(token, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ItemId: itemId,
        PositionTicks: Math.max(0, Math.round(positionSec * 10000000)),
      }),
    }, 8000);
  } catch {}
}
