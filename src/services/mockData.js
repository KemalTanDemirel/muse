// Demo & Fallback Sample Music Data with high quality royalty-free audio streams and lyrics
export const MOCK_DATA = {
  artists: [
    {
      id: 'artist-1',
      name: 'Synthwave Dreams',
      overview: 'Electronic & Retrowave music producer crafting neon-drenched soundscapes.',
      imageUrl: 'https://images.unsplash.com/photo-1511671782779-c97d3d27a1d4?w=600&auto=format&fit=crop&q=80',
      trackCount: 5,
    },
    {
      id: 'artist-2',
      name: 'Midnight Chill',
      overview: 'Lo-fi beats, ambient piano and relaxing melodies for deep focus.',
      imageUrl: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=600&auto=format&fit=crop&q=80',
      trackCount: 4,
    },
    {
      id: 'artist-3',
      name: 'Acoustic Solitude',
      overview: 'Warm acoustic guitar and soothing indie vibes recorded in high fidelity.',
      imageUrl: 'https://images.unsplash.com/photo-1465847899084-d164df4dedc6?w=600&auto=format&fit=crop&q=80',
      trackCount: 3,
    },
    {
      id: 'artist-4',
      name: 'Cyberpunk Odyssey',
      overview: 'Dark electro, industrial beats and heavy bass synth soundtracks.',
      imageUrl: 'https://images.unsplash.com/photo-1508700115892-45ecd05ae2ad?w=600&auto=format&fit=crop&q=80',
      trackCount: 4,
    }
  ],
  albums: [
    {
      id: 'album-1',
      name: 'Neon Horizon',
      artist: 'Synthwave Dreams',
      artistId: 'artist-1',
      year: 2024,
      imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(236, 72, 153, 0.25)',
      songCount: 3,
      duration: '9:45'
    },
    {
      id: 'album-2',
      name: 'Midnight Study Sessions',
      artist: 'Midnight Chill',
      artistId: 'artist-2',
      year: 2024,
      imageUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(59, 130, 246, 0.25)',
      songCount: 3,
      duration: '8:20'
    },
    {
      id: 'album-3',
      name: 'Forest Whispers',
      artist: 'Acoustic Solitude',
      artistId: 'artist-3',
      year: 2023,
      imageUrl: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(34, 197, 94, 0.25)',
      songCount: 2,
      duration: '6:15'
    },
    {
      id: 'album-4',
      name: 'Cyber Matrix 2099',
      artist: 'Cyberpunk Odyssey',
      artistId: 'artist-4',
      year: 2024,
      imageUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(168, 85, 247, 0.25)',
      songCount: 3,
      duration: '10:05'
    }
  ],
  playlists: [
    {
      id: 'playlist-1',
      name: 'Günün Favorileri',
      description: 'Güne enerjik ve motive başlamak için seçilmiş en iyi parçalar.',
      imageUrl: 'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(29, 185, 84, 0.3)',
      trackCount: 4
    },
    {
      id: 'playlist-2',
      name: 'Derin Odaklanma & Kodlama',
      description: 'Yazılım geliştirirken ve çalışırken zihni açan kesintisiz ritimler.',
      imageUrl: 'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=600&auto=format&fit=crop&q=80',
      ambientColor: 'rgba(14, 165, 233, 0.3)',
      trackCount: 4
    }
  ],
  tracks: [
    {
      id: 'track-1',
      title: 'Neon Nights & City Lights',
      artist: 'Synthwave Dreams',
      artistId: 'artist-1',
      album: 'Neon Horizon',
      albumId: 'album-1',
      duration: 216,
      streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3',
      imageUrl: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=600&auto=format&fit=crop&q=80',
      isFavorite: true,
      lyrics: [
        { time: 0, text: "Gecenin karanlığında neon ışıklar yanıyor..." },
        { time: 12, text: "Şehrin ritmi kalbimizle aynı atıyor." },
        { time: 25, text: "Hızlanan sokaklar, parlayan caddeler..." },
        { time: 42, text: "Geleceğin sesleri şimdi burada yükseliyor." },
        { time: 60, text: "[Synth Solo & Bass Drop]" },
        { time: 85, text: "Hiç durmadan devam et, bu ritim bizim." },
        { time: 110, text: "Yıldızların altında özgürce kayboluyoruz." },
        { time: 145, text: "Neon rüyalar sonsuza dek sürecek..." },
        { time: 180, text: "[Outro - Chill Melody]" }
      ]
    },
    {
      id: 'track-2',
      title: 'Midnight Coffee Beats',
      artist: 'Midnight Chill',
      artistId: 'artist-2',
      album: 'Midnight Study Sessions',
      albumId: 'album-2',
      duration: 184,
      streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3',
      imageUrl: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=600&auto=format&fit=crop&q=80',
      isFavorite: false,
      lyrics: [
        { time: 0, text: "Sıcak bir kahve ve yağmurun sesi..." },
        { time: 18, text: "Düşünceler akıp gidiyor sessizce." },
        { time: 38, text: "Piyano tuşlarının arasında bir huzur." },
        { time: 65, text: "Her şey yavaşlıyor, sadece bu an var." },
        { time: 100, text: "Gözlerini kapat ve derin bir nefes al." },
        { time: 140, text: "Yarın yeni bir gün, bu anın tadını çıkar..." }
      ]
    },
    {
      id: 'track-3',
      title: 'Acoustic Sunset Echoes',
      artist: 'Acoustic Solitude',
      artistId: 'artist-3',
      album: 'Forest Whispers',
      albumId: 'album-3',
      duration: 195,
      streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-3.mp3',
      imageUrl: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=600&auto=format&fit=crop&q=80',
      isFavorite: true,
      lyrics: [
        { time: 0, text: "Güneş yavaşça batıyor ufuk çizgisinde." },
        { time: 20, text: "Rüzgarın getirdiği eski anılar..." },
        { time: 45, text: "Tellerden dökülen her nağme bir hikaye." },
        { time: 75, text: "Zaman dursa ve dünya dinlense biraz." },
        { time: 120, text: "Gökyüzü kızıla boyanırken huzur kaplıyor içimi." }
      ]
    },
    {
      id: 'track-4',
      title: 'Cyber Highway Overdrive',
      artist: 'Cyberpunk Odyssey',
      artistId: 'artist-4',
      album: 'Cyber Matrix 2099',
      albumId: 'album-4',
      duration: 240,
      streamUrl: 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-4.mp3',
      imageUrl: 'https://images.unsplash.com/photo-1509198397868-475647b2a1e5?w=600&auto=format&fit=crop&q=80',
      isFavorite: false,
      lyrics: [
        { time: 0, text: "Sistem başlatılıyor... Cyber Matrix v2.099" },
        { time: 15, text: "Veri akışı senkronize edildi." },
        { time: 35, text: "Hız sınırlarını aşan dijital otoyol." },
        { time: 60, text: "Hissedebiliyor musun? Bu geleceğin darbesi!" },
        { time: 95, text: "[Heavy Cyber Synth Drop]" },
        { time: 150, text: "Bağlantı kesilmedi, sinyal gücü %100." }
      ]
    }
  ]
};
