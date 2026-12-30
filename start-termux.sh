#!/data/data/com.termux/files/usr/bin/bash
set -euo pipefail

cd "$(dirname "$0")"

PORT="${PORT:-8000}"

echo "Termux paketleri kontrol ediliyor..."
pkg update -y
pkg install -y python ffmpeg

echo "Python paketleri kuruluyor/güncelleniyor..."
python -m pip install --upgrade pip
python -m pip install --upgrade fastapi uvicorn yt-dlp httpx

# Android tarayıcısından açmayı kolaylaştır (termux-open-url mevcutsa)
if command -v termux-open-url >/dev/null 2>&1; then
  (sleep 2 && termux-open-url "http://127.0.0.1:${PORT}") &
fi

echo ""
echo "Kare Video İndirici telefonda çalışıyor -> http://127.0.0.1:${PORT}"
echo "Durdurmak için Ctrl+C tuşlarına basın."
echo ""
exec uvicorn app:app --host 127.0.0.1 --port "$PORT"
