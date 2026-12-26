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
  - **Jellyfin bağlıyken de** `Ana Sayfa`’dan **Yerel Klasör Ekle** ile `local-audio://` protokolünden (`mp3/flac/wav/ogg/opus/m4a`) 500 parçaya kadar doğrudan çalma (Jellyfin’siz `Yerel Kütüphane` modu da var).

- 🎤 **Senkronize Akan Şarkı Sözleri (Lyrics):**
  - Jellyfin LRC otomatik, yoksa sessiz 404 (spam yok). Aktif satır parlar, tıklayıp seek yapılır. LRC parser 2/3 haneli ms ve binary search ile doğru senkron.

- ⌨️ **Klavye Medya Tuşları:**
  - `MediaPlayPause/Next/Prev/Stop` global, arka planda bile çalışır. Sürüklenebilir `PlayerBar` progress/volume (ince ayar).

- ✨ **Akıllı Öneriler (v1.2):**
  - `recommendation.js` → favori sanatçı/albüm/tür + şu an çalan + çalma geçmişi (200) skorlaması, `Ana Sayfa`’da `Sizin İçin Önerilenler` 6 kart.

- 💬 **Geri Bildirimler (v1.2):**
  - Favori ekle/çıkar toast, `Sunucuyu Test Et` (Jellyfin `System/Info/Public`), kuyrukta sıradaki 3 önizleme.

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

Derleme tamamlandığında `dist-electron/` içinde `Muse Setup 1.5.0.exe` (NSIS), `latest.yml` ve `win-unpacked/Muse.exe` (portable, `icon_v2.ico` ile) hazır olur.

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
│   ├── components/         # TitleBar, Sidebar, PlayerBar (sürüklenebilir), TrackTable, LyricsPanel, QueuePanel (önizleme), LoginModal (Test Et)...
│   ├── context/
│   │   ├── AuthContext.jsx   # Jellyfin oturumu
│   │   ├── PlayerContext.jsx # Çalma, kuyruk, favori toast, playHistory
│   │   └── ToastContext.jsx  # Global toast
│   ├── services/
│   │   ├── jellyfin.js       # Jellyfin REST + stream fallback + 15s timeout
│   │   ├── lyrics.js         # LRC parser (binary search)
│   │   ├── storage.js        # LocalStorage + playHistory (200)
│   │   ├── recommendation.js # Skor tabanlı öneri motoru
│   │   └── toast.js          # (ToastContext ile entegre)
│   ├── views/              # Home (öneriler + yerel), Search (server-side), Library, Album, Artist, Playlist, Favorites, Offline, Local
│   ├── index.css           # Spotify Dark System & Ambient Glow
│   ├── App.jsx             # Yönlendirici + mini-player layout + libraryError banner
│   └── main.jsx            # Auth > Toast > Player provider zinciri
├── .github/
│   └── workflows/
│       └── release.yml     # master push -> otomatik build + GitHub Release (latest.yml dahil)
├── package.json            # v1.5.0, publish github (releaseType: release), NSIS, extraResources
├── vite.config.js
└── README.md
```

---

## 🆕 Yenilikler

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
- Hiçbir üçüncü taraf sunucuya veya analitik servisine veri gönderilmez (Discord RPC isteğe bağlı, GitHub updater sadece release kontrolü).
- İndirilen şarkılar `userData/offline_music` klasöründe doğru MIME ile saklanır.

---

## 📄 Lisans

Bu proje [MIT](LICENSE) lisansı altında açık kaynak olarak sunulmuştur. Kişisel kullanım ve geliştirme için tamamen serbesttir.
