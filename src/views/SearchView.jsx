import React, { useState } from 'react';
import { Search as SearchIcon } from 'lucide-react';
import TrackTable from '../components/TrackTable';
import AlbumCard from '../components/AlbumCard';
import ArtistCard from '../components/ArtistCard';
import { usePlayer } from '../context/PlayerContext';

export default function SearchView({ searchQuery, libraryData, onSelectAlbum, onSelectArtist }) {
  const [filterType, setFilterType] = useState('all');
  const { playTrack } = usePlayer();

  const query = (searchQuery || '').trim().toLocaleLowerCase('tr-TR');

  const tracks = (libraryData.tracks || []).filter(t =>
    !query ||
    t.title?.toLocaleLowerCase('tr-TR').includes(query) ||
    t.artist?.toLocaleLowerCase('tr-TR').includes(query) ||
    t.album?.toLocaleLowerCase('tr-TR').includes(query)
  );

  const albums = (libraryData.albums || []).filter(a =>
    !query ||
    a.name?.toLocaleLowerCase('tr-TR').includes(query) ||
    a.artist?.toLocaleLowerCase('tr-TR').includes(query)
  );

  const artists = (libraryData.artists || []).filter(a =>
    !query ||
    a.name?.toLocaleLowerCase('tr-TR').includes(query)
  );

  const topResult = tracks[0] || albums[0] || artists[0];

  return (
    <div className="view-content">
      <div style={{ display: 'flex', gap: '8px' }}>
        <button
          className={`tag-btn ${filterType === 'all' ? 'active' : ''}`}
          onClick={() => setFilterType('all')}
        >
          Tümü
        </button>
        <button
          className={`tag-btn ${filterType === 'tracks' ? 'active' : ''}`}
          onClick={() => setFilterType('tracks')}
        >
          Şarkılar ({tracks.length})
        </button>
        <button
          className={`tag-btn ${filterType === 'albums' ? 'active' : ''}`}
          onClick={() => setFilterType('albums')}
        >
          Albümler ({albums.length})
        </button>
        <button
          className={`tag-btn ${filterType === 'artists' ? 'active' : ''}`}
          onClick={() => setFilterType('artists')}
        >
          Sanatçılar ({artists.length})
        </button>
      </div>

      {query ? (
        <>
          {filterType === 'all' && topResult && (
            <div style={{ display: 'grid', gridTemplateColumns: '40% 1fr', gap: '24px' }}>
              <div>
                <h2 className="section-title" style={{ marginBottom: '16px' }}>En İyi Sonuç</h2>
                <div
                  className="media-card"
                  style={{ height: 'calc(100% - 44px)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}
                  onClick={() => {
                    if (topResult.title) playTrack(topResult, tracks, 0);
                    else if (topResult.year) onSelectAlbum(topResult);
                    else onSelectArtist(topResult);
                  }}
                >
                  <img
                    src={topResult.imageUrl || 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=200'}
                    alt={topResult.title || topResult.name}
                    style={{
                      width: '92px',
                      height: '92px',
                      borderRadius: topResult.title || topResult.year ? '8px' : '50%',
                      objectFit: 'cover',
                      marginBottom: '16px',
                      boxShadow: '0 8px 16px rgba(0,0,0,0.5)',
                    }}
                  />
                  <div style={{ fontSize: '28px', fontWeight: 800, marginBottom: '6px' }}>
                    {topResult.title || topResult.name}
                  </div>
                  <div style={{ color: '#a7a7a7', fontSize: '14px' }}>
                    {topResult.title ? `Şarkı • ${topResult.artist}` : topResult.year ? `Albüm • ${topResult.artist}` : 'Sanatçı'}
                  </div>
                </div>
              </div>

              <div>
                <h2 className="section-title" style={{ marginBottom: '16px' }}>Şarkılar</h2>
                <TrackTable
                  tracks={tracks.slice(0, 4)}
                  showCover={true}
                  onSelectArtist={onSelectArtist}
                  onSelectAlbum={onSelectAlbum}
                />
              </div>
            </div>
          )}

          {(filterType === 'tracks' || (filterType === 'all' && tracks.length > 4)) && (
            <div>
              <h2 className="section-title" style={{ marginBottom: '16px' }}>
                {filterType === 'tracks' ? 'Tüm Eşleşen Şarkılar' : 'Diğer Şarkılar'}
              </h2>
              <TrackTable
                tracks={filterType === 'tracks' ? tracks : tracks.slice(4)}
                showCover={true}
                onSelectArtist={onSelectArtist}
                onSelectAlbum={onSelectAlbum}
              />
            </div>
          )}

          {(filterType === 'all' || filterType === 'albums') && albums.length > 0 && (
            <div>
              <h2 className="section-title" style={{ marginBottom: '16px' }}>Albümler</h2>
              <div className="cards-grid">
                {albums.map(album => (
                  <AlbumCard
                    key={album.id}
                    album={album}
                    onClick={() => onSelectAlbum(album)}
                    onPlay={() => {
                      const aTracks = tracks.filter(t => t.albumId === album.id || t.album === album.name);
                      if (aTracks.length > 0) playTrack(aTracks[0], aTracks, 0);
                    }}
                  />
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
                  />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        <div style={{ textAlign: 'center', padding: '60px 0', color: '#888' }}>
          <SearchIcon size={48} style={{ opacity: 0.3, marginBottom: '16px' }} />
          <h3>Aramak için bir şarkı, sanatçı veya albüm adı yazın.</h3>
        </div>
      )}
    </div>
  );
}
