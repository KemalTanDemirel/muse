import React, { useState, useEffect, useRef } from 'react';
import { Search as SearchIcon, Loader2 } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import { usePlayer } from '../context/PlayerContext';
import { useAuth } from '../context/AuthContext';
import { getArtists, getAlbums, getTracks } from '../services/jellyfin';

export default function SearchView({ searchQuery, libraryData, onSelectAlbum, onSelectArtist }) {
  const [filterType, setFilterType] = useState('all');
  const { playTrack } = usePlayer();
  const { isConnected, serverUrl, token, userId } = useAuth();

  const [serverResults, setServerResults] = useState(null);
  const [isSearching, setIsSearching] = useState(false);
  const debounceRef = useRef(null);

  const query = (searchQuery || '').trim();
  const queryLower = query.toLocaleLowerCase('tr-TR');

  // Server-side search when connected, fallback to client filter otherwise
  useEffect(() => {
    if (!query || !isConnected || !serverUrl || !token || !userId) {
      setServerResults(null);
      setIsSearching(false);
      return;
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const [tracks, albums, artists] = await Promise.all([
          getTracks(serverUrl, token, userId, '', '', '', query, 50).catch(() => []),
          getAlbums(serverUrl, token, userId, '', '', query, 50).catch(() => []),
          getArtists(serverUrl, token, userId, '', query, 50).catch(() => []),
        ]);
        setServerResults({ tracks, albums, artists });
      } catch {
        setServerResults(null);
      } finally {
        setIsSearching(false);
      }
    }, 350);
    return () => clearTimeout(debounceRef.current);
  }, [query, isConnected, serverUrl, token, userId]);

  // Use server results if available, otherwise client-side filter (offline / no query)
  const sourceTracks = serverResults ? serverResults.tracks : (libraryData.tracks || []).filter(t =>
    !queryLower || t.title?.toLocaleLowerCase('tr-TR').includes(queryLower) || t.artist?.toLocaleLowerCase('tr-TR').includes(queryLower) || t.album?.toLocaleLowerCase('tr-TR').includes(queryLower)
  );
  const sourceAlbums = serverResults ? serverResults.albums : (libraryData.albums || []).filter(a =>
    !queryLower || a.name?.toLocaleLowerCase('tr-TR').includes(queryLower) || a.artist?.toLocaleLowerCase('tr-TR').includes(queryLower)
  );
  const sourceArtists = serverResults ? serverResults.artists : (libraryData.artists || []).filter(a =>
    !queryLower || a.name?.toLocaleLowerCase('tr-TR').includes(queryLower)
  );

  const tracks = sourceTracks;
  const albums = sourceAlbums;
  const artists = sourceArtists;
  const topResult = tracks[0] || albums[0] || artists[0];

  return (
    <div className="view-content">
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <button className={`tag-btn ${filterType === 'all' ? 'active' : ''}`} onClick={() => setFilterType('all')}>Tümü</button>
        <button className={`tag-btn ${filterType === 'tracks' ? 'active' : ''}`} onClick={() => setFilterType('tracks')}>Şarkılar ({tracks.length})</button>
        <button className={`tag-btn ${filterType === 'albums' ? 'active' : ''}`} onClick={() => setFilterType('albums')}>Albümler ({albums.length})</button>
        <button className={`tag-btn ${filterType === 'artists' ? 'active' : ''}`} onClick={() => setFilterType('artists')}>Sanatçılar ({artists.length})</button>
        {isSearching && <span style={{ display:'inline-flex', alignItems:'center', gap:'6px', color:'#1ed760', fontSize:'12px', marginLeft:'8px' }}><Loader2 size={14} className="spin" /> Sunucuda aranıyor...</span>}
        {serverResults && query && !isSearching && <span style={{ color:'#a7a7a7', fontSize:'11px', marginLeft:'8px' }}>Sunucu sonuçları</span>}
      </div>

      {query ? (
        <>
          {tracks.length === 0 && albums.length === 0 && artists.length === 0 && !isSearching ? (
            <div style={{ textAlign:'center', padding:'40px 0', color:'#888' }}>
              <SearchIcon size={32} style={{ opacity:0.3, marginBottom:'12px' }} />
              <div>“{query}” için sonuç bulunamadı.</div>
              {!isConnected && <div style={{ fontSize:'12px', marginTop:'6px' }}>Çevrimdışı - sadece yerel kütüphane arandı.</div>}
            </div>
          ) : (
            <>
              {filterType === 'all' && topResult && (
                <div style={{ display: 'grid', gridTemplateColumns: '40% 1fr', gap: '24px' }}>
                  <div>
                    <h2 className="section-title" style={{ marginBottom: '16px' }}>En İyi Sonuç</h2>
                    <div className="media-card" style={{ height: 'calc(100% - 44px)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }} onClick={() => {
                      if (topResult.title) playTrack(topResult, tracks, 0);
                      else if (topResult.year) onSelectAlbum(topResult);
                      else onSelectArtist(topResult);
                    }}>
                      <img src={topResult.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'} alt={topResult.title || topResult.name} style={{ width: '92px', height: '92px', borderRadius: topResult.title || topResult.year ? '8px' : '50%', objectFit: 'cover', marginBottom: '16px', boxShadow: '0 8px 16px rgba(0,0,0,0.5)' }} />
                      <div style={{ fontSize: '28px', fontWeight: 800, marginBottom: '6px' }}>{topResult.title || topResult.name}</div>
                      <div style={{ color: '#a7a7a7', fontSize: '14px' }}>{topResult.title ? `Şarkı • ${topResult.artist}` : topResult.year ? `Albüm • ${topResult.artist}` : 'Sanatçı'}</div>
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
                        const aTracks = tracks.filter(t => t.albumId === album.id || t.album === album.name);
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
                      <ArtistCard key={artist.id} artist={artist} onClick={() => onSelectArtist(artist)} />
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
          <p style={{ fontSize:'12px', marginTop:'8px', color:'#666' }}>{isConnected ? 'Jellyfin sunucunda canlı arama yapılır.' : 'Çevrimdışı: yerel kütüphane aranır.'}</p>
        </div>
      )}
    </div>
  );
}
