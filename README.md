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
  - Akıcı hover animasyonları, modern tipografi (*Plus Jakarta Sans* & *Inter*) ve pürüzsüz ses/zaman çubukları.

- 🏠 **Eksiksiz Jellyfin REST API Entegrasyonu:**
  - Güvenli token bazlı kimlik doğrulama (`X-Emby-Authorization`). Oturum bilgileri yerel olarak saklanır, her açılışta otomatik bağlanır.
  - Sanatçılar, Albümler, Çalma Listeleri, Şarkılar ve Favoriler kütüphanesini anlık senkronize eder.
  - **Kayıpsız Direct Stream:** Şarkıları sunucudan orijinal kalitesinde (FLAC / MP3 / Opus) kayıpsız çalar.
  - **Jellyfin Scrobble & Playback Reporting:** Çalan şarkı, duraklatma ve süre ilerlemesi Jellyfin sunucunuzun paneline "Şu Anda Çalıyor" olarak anlık iletilir.

- 🎮 **Discord Rich Presence (RPC):**
  - Discord üzerinde ne dinlediğinizi gösterir: Şarkı adı, sanatçı, albüm adı, albüm görseli ve anlık süre sayacı.

- 💾 **Çevrimdışı İndirme (Offline Caching):**
  - İstediğiniz şarkıyı tek tıkla bilgisayarınızın yerel diskine (`offline_music/`) kaydeder.
  - Sunucunuz kapalıyken veya internet bağlantınız yokken **İndirilenler** sayfasından çevrimdışı müzik dinleyebilirsiniz.

- 🎤 **Senkronize Akan Şarkı Sözleri (Lyrics):**
  - Jellyfin üzerindeki LRC sözlerini otomatik çeker.
  - Müzikle senkronize olarak kayan, aktif satırı parlayan ve tıklanarak şarkıda o saniyeye atlanabilen şarkı sözü arayüzü.

- ⌨️ **Klavye Medya Tuşları & Bildirimler:**
  - Klavyenizdeki `Play/Pause`, `Sonraki Şarkı` ve `Önceki Şarkı` tuşları uygulama simge durumundayken veya arka plandayken bile çalışır.

---

## 🛠️ Sistem Gereksinimleri

- **İşletim Sistemi:** Windows 10 / 11 (veya macOS / Linux)
- **Node.js:** v18 veya üzeri (v20+ önerilir)
- **Jellyfin Sunucusu:** Yerel ağınızda (örn. `http://192.168.1.100:8096`) veya uzakta (örn. `https://jellyfin.domain.com`) çalışan bir Jellyfin örneği.

---

## 🚀 Kurulum ve Çalıştırma

### 1. Projeyi Klonlayın veya İndirin
```bash
git clone https://github.com/KULLANICI_ADINIZ/muse.git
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
   - **Jellyfin Sunucu Adresi:** `http://192.168.1.xxx:8096` *(veya alan adınız)*
   - **Kullanıcı Adı:** Jellyfin kullanıcı adınız
   - **Şifre:** Jellyfin şifreniz
3. **"Jellyfin Sunucusuna Bağlan"** butonuna tıklayın.
4. Başarılı bağlantı sonrası kütüphaneniz otomatik olarak taranır ve ana sayfanızda albümleriniz, sanatçılarınız ve şarkılarınız listelenir.

---

## 📦 Windows Kurulum Dosyası (.exe) Oluşturma

Uygulamayı bağımsız kurulabilir bir Windows programı haline getirmek için:

```bash
npm run build
```

Derleme tamamlandığında `dist-electron/` klasörü içerisinde `Muse Setup 1.0.0.exe` kurulum dosyası hazır olacaktır.

---

## 📁 Proje Dosya Yapısı

```
muse/
├── electron/
│   ├── main.cjs            # Electron ana süreç, Discord RPC, dosya indirme, medya tuşları
│   └── preload.cjs         # Güvenli contextBridge IPC köprüsü
├── src/
│   ├── components/         # TitleBar, Sidebar, PlayerBar, TrackTable, LyricsPanel, QueuePanel, LoginModal...
│   ├── context/
│   │   ├── AuthContext.jsx   # Jellyfin sunucu oturumu ve yetkilendirme durumu
│   │   └── PlayerContext.jsx # Çalma durumu, ses, sıra, favoriler ve discord senkronizasyonu
│   ├── services/
│   │   ├── jellyfin.js     # Jellyfin REST API istemcisi (Auth, Library, Stream, Scrobble)
│   │   ├── lyrics.js       # LRC söz ayrıştırıcı ve aktif satır tespiti
│   │   └── storage.js      # LocalStorage kalıcılık yönetimi
│   ├── views/              # Home, Search, Library, Album, Artist, Playlist, Favorites, Offline
│   ├── index.css           # Spotify Dark Design System & Ambient Glow
│   ├── App.jsx             # Ana arayüz ve sayfa yönlendiricisi
│   └── main.jsx            # React giriş noktası
├── package.json
├── vite.config.js
└── README.md
```

---

## 🔒 Gizlilik ve Güvenlik

- Tüm kimlik doğrulama anahtarları ve bağlantı bilgileri **yalnızca yerel bilgisayarınızda** (`localStorage`) şifreli/güvenli tutulur.
- Hiçbir üçüncü taraf sunucuya veya analitik servisine veri gönderilmez.
- İndirilen şarkılar bilgisayarınızın yerel `userData/offline_music` klasöründe saklanır.

---

## 📄 Lisans

Bu proje [MIT](LICENSE) lisansı altında açık kaynak olarak sunulmuştur. Kişisel kullanım ve geliştirme için tamamen serbesttir.
