/**
 * Jellyfin REST API Client for Muse
 */

const CLIENT_NAME = 'Muse';
const DEVICE_NAME = 'Windows Desktop';
const DEVICE_ID = 'muse-windows-desktop-01';
const VERSION = '1.0.0';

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

async function fetchWithTimeout(url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(id);
  }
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
  const res = await fetch(`${cleanUrl}/Users/${userId}/Views`, {
    headers: {
      'X-Emby-Authorization': getAuthHeader(token),
    },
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

  const res = await fetch(`${cleanUrl}/Artists?${params.toString()}`, {
    headers: { 'X-Emby-Authorization': getAuthHeader(token) },
  });
  if (!res.ok) throw new Error('Sanatçılar alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name,
    overview: item.Overview || '',
    trackCount: item.SongCount || 0,
    imageUrl: item.ImageTags?.Primary ? `${cleanUrl}/Items/${item.Id}/Images/Primary?fillWidth=400&quality=90` : null,
    backdropUrl: item.BackdropImageTags?.[0] ? `${cleanUrl}/Items/${item.Id}/Images/Backdrop/0?fillWidth=1200&quality=90` : null,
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

  const res = await fetch(`${cleanUrl}/Users/${userId}/Items?${params.toString()}`, {
    headers: { 'X-Emby-Authorization': getAuthHeader(token) },
  });
  if (!res.ok) throw new Error('Albümler alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name,
    artist: item.AlbumArtist || item.Artists?.[0] || 'Çeşitli Sanatçılar',
    artistId: item.ArtistItems?.[0]?.Id || '',
    year: item.ProductionYear || '',
    songCount: item.ChildCount || 0,
    imageUrl: item.ImageTags?.Primary ? `${cleanUrl}/Items/${item.Id}/Images/Primary?fillWidth=400&quality=90` : null,
    ambientColor: 'rgba(29, 185, 84, 0.25)',
  }));
}

export async function getTracks(serverUrl, token, userId, albumId = '', artistId = '', parentId = '', search = '', limit = 500) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'Audio',
    Recursive: 'true',
    SortBy: albumId ? 'ParentIndexNumber,IndexNumber,SortName' : 'SortName',
    SortOrder: 'Ascending',
    Limit: limit.toString(),
    Fields: 'MediaSources,ItemCounts,Genres,AlbumArtist,Artists,ProductionYear,IndexNumber,ParentIndexNumber',
    EnableImages: 'true',
  });
  if (albumId) params.append('ParentId', albumId);
  if (artistId) params.append('ArtistIds', artistId);
  if (parentId && !albumId) params.append('ParentId', parentId);
  if (search) params.append('SearchTerm', search);

  const res = await fetchWithTimeout(`${cleanUrl}/Users/${userId}/Items?${params.toString()}`, {
    headers: { 'X-Emby-Authorization': getAuthHeader(token) },
  }, 15000);
  if (!res.ok) throw new Error('Şarkılar alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => {
    const durationSec = item.RunTimeTicks ? Math.round(item.RunTimeTicks / 10000000) : 0;
    const albumImage = item.AlbumId ? `${cleanUrl}/Items/${item.AlbumId}/Images/Primary?fillWidth=400&quality=90` : null;
    const primaryImage = item.ImageTags?.Primary ? `${cleanUrl}/Items/${item.Id}/Images/Primary?fillWidth=400&quality=90` : null;
    // Provide both stream and fallback download URL - Player will try fallback if stream fails
    const streamUrl = `${cleanUrl}/Audio/${item.Id}/stream?static=true&api_key=${token}`;
    const fallbackUrl = `${cleanUrl}/Items/${item.Id}/Download?api_key=${token}`;
    return {
      id: item.Id,
      title: item.Name,
      artist: item.Artists?.join(', ') || item.AlbumArtist || 'Bilinmeyen Sanatçı',
      artistId: item.ArtistItems?.[0]?.Id || '',
      album: item.Album || 'Bilinmeyen Albüm',
      albumId: item.AlbumId || '',
      duration: durationSec,
      genres: item.Genres || [],
      trackNumber: item.IndexNumber || 1,
      discNumber: item.ParentIndexNumber || 1,
      streamUrl,
      fallbackUrl,
      imageUrl: primaryImage || albumImage,
      isFavorite: item.UserData?.IsFavorite || false,
    };
  });
}

export async function getPlaylists(serverUrl, token, userId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const params = new URLSearchParams({
    IncludeItemTypes: 'Playlist',
    Recursive: 'true',
    SortBy: 'SortName',
    EnableImages: 'true',
  });
  const res = await fetch(`${cleanUrl}/Users/${userId}/Items?${params.toString()}`, {
    headers: { 'X-Emby-Authorization': getAuthHeader(token) },
  });
  if (!res.ok) throw new Error('Çalma listeleri alınamadı.');
  const data = await res.json();
  return (data.Items || []).map(item => ({
    id: item.Id,
    name: item.Name,
    description: item.Overview || '',
    trackCount: item.ChildCount || 0,
    imageUrl: item.ImageTags?.Primary ? `${cleanUrl}/Items/${item.Id}/Images/Primary?fillWidth=400&quality=90` : null,
    ambientColor: 'rgba(29, 185, 84, 0.25)',
  }));
}

export async function toggleFavorite(serverUrl, token, userId, itemId, isFavorite) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  const method = isFavorite ? 'POST' : 'DELETE';
  const res = await fetch(`${cleanUrl}/Users/${userId}/FavoriteItems/${itemId}`, {
    method,
    headers: { 'X-Emby-Authorization': getAuthHeader(token) },
  });
  return res.ok;
}

export async function getTrackLyrics(serverUrl, token, itemId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    const res = await fetchWithTimeout(`${cleanUrl}/Audio/${itemId}/Lyrics`, {
      headers: { 'X-Emby-Authorization': getAuthHeader(token) },
    }, 6000);
    if (!res.ok) {
      // 404 = no lyrics, not an error - suppress console noise
      if (res.status === 404) return null;
      return null;
    }
    const data = await res.json().catch(() => null);
    if (!data) return null;
    // Jellyfin returns { Lyrics: [{Start, Text}] } or plain LRC string
    if (Array.isArray(data?.Lyrics)) return data.Lyrics;
    if (typeof data?.Lyrics === 'string') return data.Lyrics;
    if (Array.isArray(data)) return data;
    return null;
  } catch {
    return null;
  }
}

export async function reportPlaybackStart(serverUrl, token, itemId) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetch(`${cleanUrl}/Sessions/Playing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emby-Authorization': getAuthHeader(token),
      },
      body: JSON.stringify({
        ItemId: itemId,
        PlayMethod: 'DirectStream',
        CanSeek: true,
      }),
    });
  } catch {}
}

export async function reportPlaybackProgress(serverUrl, token, itemId, positionSec, isPaused = false) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetch(`${cleanUrl}/Sessions/Playing/Progress`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emby-Authorization': getAuthHeader(token),
      },
      body: JSON.stringify({
        ItemId: itemId,
        PositionTicks: Math.round(positionSec * 10000000),
        IsPaused: isPaused,
        PlayMethod: 'DirectStream',
      }),
    });
  } catch {}
}

export async function reportPlaybackStopped(serverUrl, token, itemId, positionSec) {
  const cleanUrl = normalizeServerUrl(serverUrl);
  try {
    await fetch(`${cleanUrl}/Sessions/Playing/Stopped`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Emby-Authorization': getAuthHeader(token),
      },
      body: JSON.stringify({
        ItemId: itemId,
        PositionTicks: Math.round(positionSec * 10000000),
      }),
    });
  } catch {}
}
