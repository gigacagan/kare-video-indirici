# Kare — Video İndirici

YouTube, Instagram ve TikTok videolarını en yüksek kalitede (`4K`, `2K`, `1080p`, `HDR`) veya yüksek kaliteli ses (`MP3 320/192 kbps`, `M4A`, `FLAC`) olarak indirmenizi sağlayan mobil uyumlu web uygulaması (PWA).

[![Render'da Tek Tıkla Yayınla](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/gigacagan/kare-video-indirici)
[![Google Cloud Run'da Çalıştır](https://deploy.cloud.run/button.svg)](https://deploy.cloud.run/?git_repo=https://github.com/gigacagan/kare-video-indirici)

## Özellikler

- **Otomatik platform algılama:** YouTube, YouTube Shorts, Instagram Reels ve TikTok bağlantılarını tanır.
- **Gerçek en yüksek kalite:** `yt-dlp` + `FFmpeg` ile ayrı video ve ses akışlarını otomatik birleştirir.
- **Mobil & PWA desteği:** `manifest.json`, uygulama ikonları, iOS güvenli alan (`safe-area`) uyumu ve Android **Paylaş → Kare** (`share_target`) desteği.
- **Esnek format seçenekleri:** `MP4`, `MKV`, `WebM` ve isteğe bağlı **Uyumlu H.264** seçeneği.
- **Yalnızca ses modu:** `MP3 (320/192 kbps)`, `M4A` ve `FLAC`.
- **Canlı ilerleme takibi:** Server-Sent Events (SSE) ile anlık indirme yüzdesi, hız ve kalan süre.

## Mobilde Kullanım

### 1) Aynı Wi-Fi Üzerinden (Bilgisayar + Telefon — En Kolay)
1. Bilgisayarda `./start.sh` (macOS/Linux) veya `start.bat` (Windows) dosyasını çalıştırın.
2. Terminalde yazan **`Telefon (Wi-Fi): http://192.168.x.x:8000`** adresini telefonunuzun tarayıcısında (Safari / Chrome) açın.
3. İsterseniz **Ana Ekrana Ekle** diyerek uygulama gibi kullanın.

### 2) Android'de Doğrudan Telefonda (Bilgisayarsız — Termux)
1. [Termux](https://f-droid.org/packages/com.termux/) uygulamasını kurun.
2. Proje klasörünü telefonunuza kopyalayıp Termux içinde çalıştırın:
   ```bash
   chmod +x start-termux.sh
   ./start-termux.sh
   ```
3. Script `python`, `ffmpeg` ve gerekli paketleri otomatik kurup tarayıcınızda `http://127.0.0.1:8000` adresini açar.
4. Chrome'da `⋮` → **Ana ekrana ekle** derseniz YouTube/Instagram/TikTok uygulamasında **Paylaş → Kare** ile tek dokunuşla açabilirsiniz.

### 3) iPhone / iPad İpucu
- Safari'de açtıktan sonra **Paylaş → Ana Ekrana Ekle** ile uygulama ikonu ekleyebilirsiniz.
- Videoyu doğrudan **Fotoğraflar** uygulamasına sorunsuz kaydetmek için indirmeden önce **"Uyumlu H.264 tercih et"** kutucuğunu işaretleyin (4K/VP9/AV1 dosyaları `Dosyalar` uygulamasına iner).

### 4) Her Yerden Erişim (Bulut Dağıtımı — Docker)
Projede hazır `Dockerfile` bulunur. **Render**, **Railway** veya **Fly.io** gibi bir platforma yükleyip HTTPS üzerinden her yerden telefonla açabilirsiniz.
> Not: Bazı bulut sunucularının veri merkezi IP'leri YouTube tarafından geçici olarak `HTTP 403` ile sınırlandırılabilir; en sorunsuz indirme ev/mobil ağınızdan (Wi-Fi veya Termux) yapılır.

## Bilgisayarda Çalıştırma

### macOS / Linux
```bash
chmod +x start.sh
./start.sh
```

### Windows
`start.bat` dosyasına çift tıklayın.

## Gereksinimler
- Python 3.10+
- **FFmpeg** (1080p/4K video+ses birleştirme ve MP3/FLAC dönüşümü için önerilir):
  - **macOS:** `brew install ffmpeg`
  - **Ubuntu / Debian:** `sudo apt install ffmpeg`
  - **Windows:** `winget install Gyan.FFmpeg`
  - **Android (Termux):** `pkg install ffmpeg` (`start-termux.sh` otomatik kurar)

## Not
Yalnızca herkese açık ve indirme izniniz olan içerikler içindir. DRM korumalı, özel/gizli veya giriş gerektiren içerikler desteklenmez.
