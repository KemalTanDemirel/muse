<div align="center">

# 🎵 Muse
### Spotify Tarzı Jellyfin Masaüstü Müzik Çalar

[![React](https://img.shields.io/badge/React-18.3.1-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vite](https://img.shields.io/badge/Vite-6.1.1-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)
[![Electron](https://img.shields.io/badge/Electron-34.2.0-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![Jellyfin](https://img.shields.io/badge/Jellyfin-API_v1-00A4DC?logo=jellyfin&logoColor=white)](https://jellyfin.org/)
[![Discord RPC](https://img.shields.io/badge/Discord-Rich_Presence-5865F2?logo=discord&logoColor=white)](https://discord.com/)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

*Evinizdeki veya uzak sunucunuzdaki **Jellyfin** müzik arşivinizi, **Spotify** arayüzü, akıcılığı ve modern deneyimi ile masaüstünüzden dinleyin.*

---

</div>

## 📌 Projenin Amacı ve Kullanım Senaryosu

**Muse**, ticari bir amaç gütmeyen, tamamen kişisel kullanım için geliştirilmiş bağımsız bir **Windows Masaüstü (.exe)** müzik oynatıcısıdır. 

Kendi ev sunucunuzda (NAS, Raspberry Pi, Home Server veya yerel PC) barındırdığınız **Jellyfin** medya sunucunuzdaki müzik arşivinizi (FLAC, MP3, AAC, Opus, vb.) Spotify'ın modern karanlık teması, animasyonları, dinamik ambient efektleri ve klavye kontrolleri ile buluşturur.

---

## ✨ Öne Çıkan Özellikler

- 🎨 **Spotify Deneyimi & Koyu Tasarım Sistemi:**
  - Orijinal Spotify renk paleti, koyu yüzeyler (`#121212`, `#181818`) ve Spotify yeşili (`#1ed760`).
  - **Dinamik Ambient Glow:** Çalan şarkının albüm kapağındaki renklere göre arayüzün üst kısmında hafif ve estetik bir aura ışığı yayar.
  - Akıcı hover animasyonları, modern tipografi (*Plus Jakarta Sans* & *Inter*) ve sürüklenebilir ses/zaman çubukları.

- 🏠 **Eksiksiz Jellyfin REST API Entegrasyonu:**
  - Güvenli token bazlı kimlik doğrulama (`X-Emby-Authorization`). Oturum bilgileri yerel olarak saklanır (base64 obfuscation), her açılışta otomatik bağlanır.
  - Sanatçılar, Albümler, Çalma Listeleri, Şarkılar ve Favoriler kütüphanesini anlık senkronize eder.
  - **Kayıpsız Direct Stream + Fallback:** `Audio/{id}/stream` başarısız olursa `Items/{id}/Download` denenir, orijinal kalitede (FLAC / MP3 / Opus) kayıpsız çalar.
  - **Jellyfin Scrobble & Playback Reporting:** Çalan şarkı, duraklatma ve süre ilerlemesi Jellyfin paneline "Şu Anda Çalıyor" olarak iletilir.

- 🔍 **Sunucu Tarafı Arama (v1.1):**
  - Arama artık istemci filtresi değil, Jellyfin `SearchTerm` API ile canlı sorgu (debounce 350ms, 50 limit, Türkçe `toLocaleLowerCase`).
  - Çevrimdışıyken otomatik yerel filtreye düşer.

- 🖼️ **Mini Player & Sistem Tepsisi (v1.1):**
  - `380x200` her zaman üstte mini pencere (`PictureInPicture` butonu), `Tray` → Göster, Oynat/Duraklat, Sonraki/Önceki, Mini toggle, Çıkış.
  - Kapat → tepsiye gizle, çift tık göster. `icon_v2.ico` ile görev çubuğu/tepsi logosu.

- 🔄 **Otomatik Güncelleme (v1.5.0):**
  - `master` dalına her push'ta GitHub Actions (`.github/workflows/release.yml`) Windows kurulum paketini (`Muse Setup <sürüm>.exe`), `.blockmap` ve `latest.yml` dosyalarını GitHub Releases'e otomatik yükler; sürüm etiketi zaten varsa patch sürümünü otomatik artırır.
  - Uygulama açılıştan ~4 sn sonra ve her 30 dakikada bir `electron-updater` ile güncellemeyi kontrol eder, arka planda indirir; indirme tamamlanınca ekranın altında **“Yeniden Başlat”** bildirimi çıkar. Ayarlar / Jellyfin penceresinden manuel kontrol de yapılabilir. Uygulamayı kapatmak da güncellemeyi kurar.

- 🎮 **Discord Rich Presence (RPC):**
  - Discord üzerinde ne dinlediğinizi gösterir: Şarkı adı, sanatçı, albüm adı, albüm görseli ve anlık süre sayacı (placeholder ID ise otomatik devre dışı).

- 💾 **Çevrimdışı İndirme & Yerel Klasör (v1.3/v1.4):**
  - Tek tıkla `userData/offline_music`’a indirme, doğru MIME (`audio/mpeg` vs) ile `offline-audio://` protokolünden çalma.
  - **Jellyfin bağlıyken de** `Ana Sayfa`’dan **Yerel Klasör Ekle** ile `local-audio://` protokolünden (`mp3/flac/wav/ogg/opus/m4a`) doğrudan çalma; artımlı tarama, klasör izleme, sanal kaydırmayla sınırsız parça ve Jellyfin’siz `Yerel Kütüphane` modu (v1.6 detayları aşağıda).

- 🎤 **Senkronize Akan Şarkı Sözleri (Lyrics):**
  - Jellyfin LRC otomatik, yoksa sessiz 404 (spam yok). Aktif satır parlar, tıklayıp seek yapılır. LRC parser 2/3 haneli ms ve binary search ile doğru senkron.

- ⌨️ **Klavye Medya Tuşları:**
  - `MediaPlayPause/Next/Prev/Stop` global, arka planda bile çalışır. Sürüklenebilir `PlayerBar` progress/volume (ince ayar).

- ✨ **Akıllı Öneriler (v1.2):**
  - `recommendation.js` → favori sanatçı/albüm/tür + şu an çalan + çalma geçmişi (200) skorlaması, `Ana Sayfa`’da `Sizin İçin Önerilenler` 6 kart.

- 💬 **Geri Bildirimler (v1.2):**
  - Favori ekle/çıkar toast, `Sunucuyu Test Et` (Jellyfin `System/Info/Public`), kuyrukta sıradaki 3 önizleme.

- 🗂️ **Yerel Müzik Kütüphanesi (v1.6):**
  - ID3 / FLAC / Vorbis etiketleri (`music-metadata`), gömülü kapak veya `cover.jpg` / `folder.jpg` albüm görselleri.
  - `userData/local-library.json` önbelleği ile hızlı açılış; artımlı tarama, klasör izleme (otomatik yenileme) ve tek tıkla tam tarama. 500 parça sınırı kaldırıldı (sanal kaydırma).
  - Yerel albüm, sanatçı, tür ve yıllar otomatik türetilir; CUE sheet (`.cue`) desteği tek dosyalık albümleri parçalara ayırır.

- 🎵 **Çalma Listeleri, Kuyruk ve Akıllı Listeler (v1.6):**
  - Yerel çalma listesi oluşturma / düzenleme / silme, M3U & M3U8 içe ve dışa aktarma.
  - Kuyrukta sürükle-bırak sıralama, kaldırma, "Sırada Çal" ile araya ekleme; çoklu seçim ve toplu işlemler (çalma listesine ekle, kuyruğa ekle, etiket düzenle, dönüştür, yeniden adlandır).
  - Akıllı listeler: Beğenilenler, Son Çalınanlar, En Çok Çalınanlar, Son Eklenenler, Tür ve Yıl bazlı listeler.

- 🎚️ **Gelişmiş Çalma Deneyimi (v1.6):**
  - Oturum geri yükleme (son şarkı, kuyruk, süre), klavye kısayolları, uyku zamanlayıcısı, gapless çalma ve çapraz geçiş (crossfade), ReplayGain.
  - 6 bantlı Web Audio ekolayzır + çıkış cihazı seçimi, ses spektrumu görselleştiricisi, Windows görev çubuğu oynatıcı düğmeleri.

- 📝 **Keşif ve Metaveri (v1.6):**
  - Yerel `.lrc` ve gömülü şarkı sözleri, isteğe bağlı Last.fm scrobble / "şu an çalıyor" desteği.
  - Çalma geçmişi ve istatistik ekranı (en çok dinlenenler, günlük dinleme süresi), benzer parçalarla otomatik devam, çok diskli albümler ve albüm sanatçısı desteği.

- 🖥️ **Masaüstü ve Dosya Entegrasyonu (v1.6):**
  - Sürükle-bırak ile dosya / klasör ekleme, "Birlikte aç" dosya ilişkilendirmesi, "Klasörde göster".
  - Tekli ve toplu etiket düzenleme, dosya adı şablonuyla toplu yeniden adlandırma.
  - Windows başlangıcında otomatik çalıştırma, pencere boyutu / konumunu hatırlama, ayarlar ve favoriler yedekleme (dışa / içe aktarma), desteklenmeyen biçimler için ffmpeg dönüştürme.

- 🎨 **Arayüz ve Performans (v1.6):**
  - Sanal kaydırmalı parça tablosu, anlık ve bulanık arama + arama geçmişi, sanatçı / albüm / tür / yıl filtreleri.
  - 4 tema (Koyu, Gece Yarısı, AMOLED, Açık) ve Türkçe / İngilizce dil değiştirme.

- 🌐 **Keşif Merkezi – Çevrimiçi Kaynaklar (v1.7):**
  - **Canlı Radyo (Radio Browser):** API anahtarı gerektirmeyen ücretsiz radyo dizini; ülke / tür / dil etiketleri, arama, sıralama, favori istasyonlar ve son dinlenenler. Canlı yayın modunda tekli kuyruk, sarma / ileri-geri / tekrar yok, `LIVE` rozeti; Jellyfin raporlama, Last.fm, istatistik ve EQ grafiği devre dışı.
  - **Audius:** API anahtarsız ücretsiz çevrimiçi müzik akışı; trend parçalar (tür filtresiyle) ve arama, doğrudan çalma, kuyruk ve çevrimdışı indirme.
  - **Internet Archive:** Kamu malı / Creative Commons ses arşivi; indirme sayısı veya tarihe göre sıralama, koleksiyon içi parça listesi, albümü topluca çalma ve çevrimdışı indirme.
  - Çevrimiçi parçalar (Arşiv / Audius) indirildiğinde güvenli dosya adı (sanitize + hash) ile `offline_music` klasöründe saklanır; internet olmadan da dinlenebilir. Jellyfin ve yerel kütüphane davranışı değişmez.

---

## 🛠️ Sistem Gereksinimleri

- **İşletim Sistemi:** Windows 10 / 11 (veya macOS / Linux)
- **Node.js:** v18 veya üzeri (v20+ önerilir)
- **Jellyfin Sunucusu:** Yerel ağınızda (örn. `http://192.168.1.100:8096`) veya uzakta (örn. `https://jellyfin.domain.com`) çalışan bir Jellyfin örneği.

---

## 🚀 Kurulum ve Çalıştırma

### 1. Projeyi Klonlayın veya İndirin
```bash
git clone https://github.com/KemalTanDemirel/muse.git
cd muse
```

### 2. Bağımlılıkları Yükleyin
```bash
npm install
```

### 3. Geliştirme Modunda Başlatın (Hot-Reload)
```bash
npm run dev
```
*Bu komut React/Vite dev sunucusunu ve bağımsız Electron masaüstü penceresini aynı anda açar.*

---

## 🔌 Jellyfin Sunucusuna Bağlanma

1. Uygulamayı ilk kez başlattığınızda otomatik olarak **Jellyfin Sunucu Bağlantısı** penceresi açılır.
2. Aşağıdaki bilgileri girin:
   - **Jellyfin Sunucu Adresi:** `http://192.168.1.xxx:8096` *(veya alan adınız)* → yanındaki **Test Et** ile `ServerName vVersion` anında doğrula
   - **Kullanıcı Adı:** Jellyfin kullanıcı adınız
   - **Şifre:** Jellyfin şifreniz
3. **"Jellyfin Sunucusuna Bağlan"** butonuna tıklayın.
4. Başarılı bağlantı sonrası kütüphaneniz otomatik olarak taranır ve ana sayfanızda albümleriniz, sanatçılarınız ve şarkılarınız listelenir.
5. **Jellyfin olmadan:** `Yerel Klasör Seç` ile bilgisayarındaki klasörü seç (Jellyfin bağlıyken de `Ana Sayfa` → `Yerel Klasör` banner’ından eklenebilir) → `mp3/flac/wav/ogg/opus/m4a` doğrudan `local-audio://` ile çalınır.

---

## 📦 Windows Kurulum Dosyası (.exe) Oluşturma

Uygulamayı bağımsız kurulabilir bir Windows programı haline getirmek için:

```bash
npm run build
# veya hızlı portable (tepsiye gerek yok)
npm run build:vite && npx electron-builder --win --dir
```

Derleme tamamlandığında `dist-electron/` içinde `Muse-Setup-<sürüm>.exe` (NSIS), `.exe.blockmap`, `latest.yml` ve `win-unpacked/Muse.exe` (portable, `icon_v2.ico` ile) hazır olur.

> **Otomatik yayın:** `master` dalına push yapıldığında GitHub Actions aynı paketi derleyip GitHub Releases'e yayınlar; kurulu uygulamalar bir sonraki kontrolünde güncellemeyi otomatik indirir. Yerel derleme için `npm run build` yeterlidir (yayınlamaz).
>
> **Not - Akıllı Uygulama Denetimi:** İmzasız exe SAC tarafından engellenebilir. `Ayarlar → Windows Güvenliği → Akıllı Uygulama Denetimi → Kapalı/Değerlendirme` veya `Özellikler → Engellemeyi kaldır` ile çalıştırın. Kalıcı dağıtım için `OV/EV` sertifika ile `CSC_LINK` ile imzalayın.

---

## 📁 Proje Dosya Yapısı

```
muse/
├── icon_v2.ico           # Uygulama & tray ikonu
├── electron/
│   ├── main.cjs            # Electron ana süreç, Discord RPC, offline/local protokoller, tray/mini, autoUpdater, medya tuşları
│   └── preload.cjs         # Güvenli contextBridge IPC köprüsü
├── src/
│   ├── components/         # TitleBar, Sidebar, TopBar, PlayerBar, TrackTable (sanal tablo + toplu işlem), LyricsPanel, QueuePanel, Visualizer, TagEditorModal, ConvertModal, PlaylistPickerModal, RenameModal, AudioPanelModal, LoginModal, UpdateStatus...
│   ├── context/
│   │   ├── AuthContext.jsx     # Jellyfin oturumu
│   │   ├── SettingsContext.jsx # Tema, dil, EQ, gapless/crossfade, ReplayGain, Last.fm
│   │   ├── PlaylistContext.jsx # Yerel çalma listeleri + M3U içe/dışa aktarma
│   │   ├── PlayerContext.jsx   # Çalma, kuyruk, oturum geri yükleme, uyku zamanlayıcısı, istatistik
│   │   └── ToastContext.jsx    # Global toast
│   ├── services/
│   │   ├── jellyfin.js       # Jellyfin REST + stream fallback + 15s timeout
│   │   ├── lyrics.js         # LRC parser (binary search)
│   │   ├── storage.js        # LocalStorage, ayarlar, geçmiş, istatistik
│   │   ├── recommendation.js # Skor tabanlı öneri motoru
│   │   ├── search.js         # Normalize + bulanık arama ve filtreler
│   │   ├── trackUtils.js     # Kaynak modeli (Jellyfin/yerel/radyo/arşiv/Audius), albüm/sanatçı türetme, yardımcılar
│   │   ├── radio.js          # Radio Browser API (canlı radyo, yansı yedekli)
│   │   ├── archive.js        # Internet Archive ses arama / parça listesi / akış adresi
│   │   ├── audius.js         # Audius trend / arama / akış host çözümleme
│   │   ├── m3u.js            # M3U/M3U8 parser & üretici
│   │   ├── i18n.js           # Türkçe / İngilizce sözlük
│   │   └── events.js         # APP_EVENTS olay adları
│   ├── views/              # Home, Search, Library, Album, Artist, Playlist, LocalPlaylist, Playlists, SmartList, Stats, Settings, Favorites, Offline, Radio, Discover
│   ├── index.css           # Tema değişkenleri (dark/midnight/amoled/light) + bileşen stilleri
│   ├── App.jsx             # Yönlendirici, tarama/izleme, sürükle-bırak, modallar
│   └── main.jsx            # Auth > Settings > Toast > Playlist > Player provider zinciri
├── .github/
│   └── workflows/
│       └── release.yml     # master push -> otomatik build + gh release ile GitHub Release (exe, blockmap, latest.yml)
├── package.json            # v1.7.0, electron-builder 26.18.0, publish github (releaseType: release), NSIS (createDesktopShortcut: always), asarUnpack (ffmpeg-static), fileAssociations
├── vite.config.js
└── README.md
```

---

## 🆕 Yenilikler

- **v1.7.0** - Keşif Merkezi: Radyo (Radio Browser), Internet Archive ve Audius entegrasyonu (API anahtarsız, ücretsiz); canlı radyo modu (tekli kuyruk, sarma/ileri-geri/tekrar yok, LIVE rozeti, Jellyfin raporlama/Last.fm/istatistik/EQ devre dışı), radyo favorileri ve son dinlenenler (yedeklemeye dahil), Audius trend/arama, Internet Archive arama/koleksiyon/albüm çalma, çevrimiçi parçalar için güvenli çevrimdışı indirme (dosya adı sanitizasyonu, 300 MB sınırı, loopback SSRF koruması), TR/EN yeni arayüz metinleri
- **v1.6.1** - Kurulum çökmesi düzeltildi (`electron-builder` 25.1.8 → 26.18.0; per-user NSIS `System.dll` 0xc0000005 hatası), CI yayını `gh release` ile (draft → publish, paralel publisher yarışı yok, `Muse-Setup-<sürüm>.exe`), otomatik güncelleme “Yeniden Başlat” sessiz kurulum + otomatik yeniden açılış (`quitAndInstall(true, true)`), masaüstü kısayolu garanti (`createDesktopShortcut: "always"`, kurulumda/ilk açılışta otomatik onarım ve Ayarlar > Masaüstü kısayolu butonu), kurulum/uninstall simgeleri
- **v1.6.0** - Kapsamlı yerel müzik kütüphanesi (etiketler, kapaklar, önbellek, izleme, CUE), çalma listeleri + M3U, akıllı listeler, kuyruk düzenleme, toplu işlemler, oturum geri yükleme, kısayollar, uyku zamanlayıcısı, gapless/crossfade, ReplayGain, Web Audio EQ + çıkış cihazı, görselleştirici, yerel/gömülü şarkı sözleri, Last.fm scrobble, istatistik ekranı, benzer parçalarla otomatik devam, sürükle-bırak, "birlikte aç", etiket düzenleme + toplu yeniden adlandırma, ffmpeg dönüştürme, yedekleme, 4 tema, TR/EN dil, sanal kaydırmalı tablo, gelişmiş arama ve filtreler
- **v1.5.0** - Otomatik GitHub Release CI (`release.yml` + `releaseType: release`), sağlam otomatik güncelleme bildirimi (“Yeniden Başlat”) ve manuel güncelleme kontrolü, albüm kapağı yetkilendirme düzeltmesi (`api_key`), çalma listesi şarkılarının yüklenmesi, sanatçı/albüm gezinme düzeltmeleri, Jellyfin lirik normalizasyonu, Range destekli yerel/çevrimdışı ses akışı, yerel kütüphane sekmesi + arama, mini player düzeni
- **v1.4.1** - Tray/Window `icon_v2.ico` fix (`extraResources`), `HomeView` yerel klasör Jellyfin ile birlikte görünür
- **v1.4.0** - `Tray` & `Mini Player (380x200 alwaysOnTop)`, `icon_v2.ico`, yerel + Jellyfin paralel
- **v1.3.0** - Öneriler deterministik + `useMemo`, offline MIME düzeltmesi, yerel klasör seçimi
- **v1.2.0** - Onboarding `Test Et`, kuyrukta sıradaki 3 önizleme, favori `toast`, `recommendation.js` + `Home` öneriler
- **v1.1.0** - Server-side arama, `Mini Player` temel, sürüklenebilir `PlayerBar`
- **v1.0.1** - `electron-updater` GitHub Releases otomatiği, `net.fetch` offline indirme, `storage` obfuscation

---

## 🔒 Gizlilik ve Güvenlik

- Tüm kimlik doğrulama anahtarları ve bağlantı bilgileri **yalnızca yerel bilgisayarınızda** (`localStorage` base64 obfuscation) tutulur.
- Hiçbir üçüncü taraf sunucuya veya analitik servisine veri gönderilmez (Discord RPC ve Last.fm scrobble isteğe bağlı, GitHub updater sadece release kontrolü). Keşif Merkezi özellikleri yalnızca siz kullandığınızda API anahtarı olmadan `radio-browser.info`, `archive.org` ve `audius.co` genel uç noktalarına sorgu gönderir; dinleme geçmişiniz bu servislere gönderilmez.
- İndirilen şarkılar `userData/offline_music` klasöründe doğru MIME ile saklanır. Çalma listeleri, istatistikler, ayarlar ve yerel kütüphane önbelleği yalnızca `userData` altında tutulur.

---

## 📄 Lisans

Bu proje [MIT](LICENSE) lisansı altında açık kaynak olarak sunulmuştur. Kişisel kullanım ve geliştirme için tamamen serbesttir.
