import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Search as SearchIcon, Loader2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { getArtists, getAlbums, getTracks } from '../services/jellyfin';

const norm = (v) => String(v ?? '').toLocaleLowerCase('tr-TR');

function matchesTrack(t, q) {
  if (!q) return true;
  return norm(t.title).includes(q) || norm(t.artist).includes(q) || norm(t.album).includes(q);
}

function matchesAlbum(a, q) {
  if (!q) return true;
  return norm(a.name).includes(q) || norm(a.artist).includes(q);
}

function matchesArtist(a, q) {
  if (!q) return true;
  return norm(a.name).includes(q);
}

export default function SearchView({ searchQuery, libraryData, localTracks = [], onSelectAlbum, onSelectArtist }) {
  const [filterType, setFilterType] = useState('all');
  const { playTrack } = usePlayer();
  const { isConnected, serverUrl, token, userId } = useAuth();

  const [serverResults, setServerResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const [serverFailed, setServerFailed] = useState(false);
  const debounceRef = useRef(null);
  const searchIdRef = useRef(0);

  const query = (searchQuery || '').trim();
  const queryLower = norm(query);

  // Server-side search when connected, fallback to client filter otherwise
  useEffect(() => {
    const searchId = ++searchIdRef.current;
    if (!query || !isConnected || !serverUrl || !token || !userId) {
      setServerResults(null);
      setServerFailed(false);
      setIsSearching(false);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsSearching(true);
    setServerFailed(false);
    debounceRef.current = setTimeout(async () => {
      try {
        const [tracks, albums, artists] = await Promise.all([
          getTracks(serverUrl, token, userId, '', '', '', query, 50),
          getAlbums(serverUrl, token, userId, '', '', query, 50),
          getArtists(serverUrl, token, userId, '', query, 50),
        ]);
        // Ignore stale/out-of-order responses
        if (searchId !== searchIdRef.current) return;
        setServerResults({ tracks, albums, artists });
        setServerFailed(false);
      } catch {
        if (searchId !== searchIdRef.current) return;
        // All server requests failed - fall back to client-side filtering
        setServerResults(null);
        setServerFailed(true);
      } finally {
        if (searchId === searchIdRef.current) setIsSearching(false);
      }
    }, 350);
    return () => clearTimeout(debounceRef.current);
  }, [query, isConnected, serverUrl, token, userId]);

  const libraryTracks = libraryData.tracks || [];
  const localMatches = useMemo(
    () => localTracks.filter(t => matchesTrack(t, queryLower)),
    [localTracks, queryLower]
  );

  // Use server results if available, otherwise client-side filter (offline / no query / server failure)
  let tracks;
  let albums;
  let artists;
  if (serverResults) {
    // Merge matching local tracks into server results (dedupe by id)
    const seen = new Set(serverResults.tracks.map(t => t.id));
    tracks = [...serverResults.tracks, ...localMatches.filter(t => !seen.has(t.id))];
    albums = serverResults.albums;
    artists = serverResults.artists;
  } else {
    const seen = new Set();
    tracks = [];
    for (const t of [...localMatches, ...libraryTracks.filter(t => matchesTrack(t, queryLower))]) {
      if (!t?.id || seen.has(t.id)) continue;
      seen.add(t.id);
      tracks.push(t);
    }
    albums = (libraryData.albums || []).filter(a => matchesAlbum(a, queryLower));
    artists = (libraryData.artists || []).filter(a => matchesArtist(a, queryLower));
  }

  const topResult = tracks[0]
    ? { type: 'track', item: tracks[0] }
    : albums[0]
      ? { type: 'album', item: albums[0] }
      : artists[0]
        ? { type: 'artist', item: artists[0] }
        : null;

  const allTracksForAlbum = [...libraryTracks, ...localTracks];

  return (
    <div className="view-content">
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
        <button className={`tag-btn ${filterType === 'all' ? 'active' : ''}`} onClick={() => setFilterType('all')}>Tümü</button>
        <button className={`tag-btn ${filterType === 'tracks' ? 'active' : ''}`} onClick={() => setFilterType('tracks')}>Şarkılar ({tracks.length})</button>
        <button className={`tag-btn ${filterType === 'albums' ? 'active' : ''}`} onClick={() => setFilterType('albums')}>Albümler ({albums.length})</button>
        <button className={`tag-btn ${filterType === 'artists' ? 'active' : ''}`} onClick={() => setFilterType('artists')}>Sanatçılar ({artists.length})</button>
        {isSearching && <span style={{ display:'inline-flex', alignItems:'center', gap:'6px', color:'#1ed760', fontSize:'12px', marginLeft:'8px' }}><Loader2 size={14} className="spin" /> Sunucuda aranıyor...</span>}
        {serverResults && query && !isSearching && <span style={{ color:'#a7a7a7', fontSize:'11px', marginLeft:'8px' }}>Sunucu sonuçları</span>}
        {serverFailed && query && !isSearching && <span style={{ color:'#ffb74d', fontSize:'11px', marginLeft:'8px' }}>Sunucuya ulaşılamadı - yerel sonuçlar gösteriliyor</span>}
      </div>

      {query ? (
        <>
          {tracks.length === 0 && albums.length === 0 && artists.length === 0 && !isSearching ? (
            <div style={{ textAlign:'center', padding:'40px 0', color:'#888' }}>
              <SearchIcon size={32} style={{ opacity:0.3, marginBottom:'12px' }} />
              <div>“{query}” için sonuç bulunamadı.</div>
              {!isConnected && <div style={{ fontSize:'12px', marginTop:'6px' }}>Çevrimdışı - yerel kütüphane ve yerel klasör arandı.</div>}
            </div>
          ) : (
            <>
              {filterType === 'all' && topResult && (
                <div style={{ display: 'grid', gridTemplateColumns: '40% 1fr', gap: '24px' }}>
                  <div>
                    <h2 className="section-title" style={{ marginBottom: '16px' }}>En İyi Sonuç</h2>
                    <div className="media-card" style={{ height: 'calc(100% - 44px)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }} onClick={() => {
                      const { type, item } = topResult;
                      if (type === 'track') playTrack(item, tracks, 0);
                      else if (type === 'album') onSelectAlbum(item);
                      else onSelectArtist(item);
                    }}>
                      <img
                        src={topResult.item.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
                        alt={topResult.item.title || topResult.item.name}
                        style={{ width: '92px', height: '92px', borderRadius: topResult.type === 'artist' ? '50%' : '8px', objectFit: 'cover', marginBottom: '16px', boxShadow: '0 8px 16px rgba(0,0,0,0.5)' }}
                      />
                      <div style={{ fontSize: '28px', fontWeight: 800, marginBottom: '6px' }}>{topResult.item.title || topResult.item.name}</div>
                      <div style={{ color: '#a7a7a7', fontSize: '14px' }}>
                        {topResult.type === 'track' ? `Şarkı • ${topResult.item.artist}` : topResult.type === 'album' ? `Albüm • ${topResult.item.artist || ''}` : 'Sanatçı'}
                      </div>
                    </div>
                  </div>
                  <div>
                    <h2 className="section-title" style={{ marginBottom: '16px' }}>Şarkılar</h2>
                    <TrackTable tracks={tracks.slice(0, 4)} showCover={true} onSelectArtist={onSelectArtist} onSelectAlbum={onSelectAlbum} />
                  </div>
                </div>
              )}
              {(filterType === 'tracks' || (filterType === 'all' && tracks.length > 4)) && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>{filterType === 'tracks' ? 'Tüm Eşleşen Şarkılar' : 'Diğer Şarkılar'}</h2>
                  <TrackTable tracks={filterType === 'tracks' ? tracks : tracks.slice(4)} showCover={true} onSelectArtist={onSelectArtist} onSelectAlbum={onSelectAlbum} />
                </div>
              )}
              {(filterType === 'all' || filterType === 'albums') && albums.length > 0 && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>Albümler</h2>
                  <div className="cards-grid">
                    {albums.map(album => (
                      <AlbumCard key={album.id} album={album} onClick={() => onSelectAlbum(album)} onPlay={() => {
                        const aTracks = allTracksForAlbum.filter(t => t.albumId === album.id || norm(t.album) === norm(album.name));
                        if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                      }} />
                    ))}
                  </div>
                </div>
              )}
              {(filterType === 'all' || filterType === 'artists') && artists.length > 0 && (
                <div>
                  <h2 className="section-title" style={{ marginBottom: '16px' }}>Sanatçılar</h2>
                  <div className="cards-grid">
                    {artists.map(artist => (
                      <ArtistCard
                        key={artist.id}
                        artist={artist}
                        onClick={() => onSelectArtist(artist)}
                        onPlay={() => {
                          const aTracks = allTracksForAlbum.filter(t => (artist.id && t.artistId === artist.id) || norm(t.artist) === norm(artist.name));
                          if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#888' }}>
          <SearchIcon size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <h3>Aramak için bir şarkı, sanatçı veya albüm adı yazın.</h3>
          <p style={{ fontSize:'12px', marginTop:'8px', color:'#666' }}>{isConnected ? 'Jellyfin sunucunda canlı arama yapılır; yerel klasördeki parçalar da listelenir.' : 'Çevrimdışı: yerel kütüphane ve yerel klasör aranır.'}</p>
        </div>
      )}
    </div>
  );
}
