#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-8000}"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Hata: python3 bulunamadı. Lütfen Python 3.10+ yükleyin."
  exit 1
fi

if ! command -v ffmpeg >/dev/null 2>&1; then
  echo "Uyarı: ffmpeg bulunamadı. 1080p/4K video+ses birleştirme ve MP3 dönüşümü için ffmpeg önerilir."
  echo "  macOS:  brew install ffmpeg"
  echo "  Ubuntu: sudo apt install ffmpeg"
fi

if [ ! -d ".venv" ]; then
  echo "Sanal ortam oluşturuluyor..."
  python3 -m venv .venv
fi

source .venv/bin/activate
echo "Bağımlılıklar kontrol ediliyor..."
pip install -q --upgrade pip
pip install -q -r requirements.txt

LAN_IP="$(python3 -c "import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('8.8.8.8', 80)); print(s.getsockname()[0]); s.close()" 2>/dev/null || echo "")"

echo ""
echo "Kare Video İndirici çalışıyor:"
echo "  Bilgisayar:        http://127.0.0.1:${PORT}"
if [ -n "$LAN_IP" ]; then
  echo "  Telefon (Wi-Fi):   http://${LAN_IP}:${PORT}"
fi
echo ""
echo "Not: Telefon ve bilgisayar aynı Wi-Fi ağında olmalıdır."
echo "Durdurmak için Ctrl+C tuşlarına basın."
echo ""
exec uvicorn app:app --host 0.0.0.0 --port "$PORT"
