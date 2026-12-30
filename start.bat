@echo off
chcp 65001 >nul
cd /d "%~dp0"

if "%PORT%"=="" set PORT=8000

where python >nul 2>nul
if errorlevel 1 (
  echo Hata: Python bulunamadi. Lutfen Python 3.10+ yukleyin.
  pause
  exit /b 1
)

where ffmpeg >nul 2>nul
if errorlevel 1 (
  echo Uyari: ffmpeg bulunamadi. En yuksek kalitede video+ses birlestirme ve MP3 icin ffmpeg kurmaniz onerilir.
  echo   winget install Gyan.FFmpeg
  echo.
)

if not exist ".venv" (
  echo Sanal ortam olusturuluyor...
  python -m venv .venv
)

call .venv\Scripts\activate.bat
echo Bagimliliklar kontrol ediliyor...
pip install -q --upgrade pip
pip install -q -r requirements.txt

for /f "delims=" %%i in ('python -c "import socket; s=socket.socket(socket.AF_INET, socket.SOCK_DGRAM); s.connect(('8.8.8.8', 80)); print(s.getsockname()[0]); s.close()" 2^>nul') do set LAN_IP=%%i

echo.
echo Kare Video Indirici calisiyor:
echo   Bilgisayar:      http://127.0.0.1:%PORT%
if not "%LAN_IP%"=="" echo   Telefon (Wi-Fi): http://%LAN_IP%:%PORT%
echo.
echo Not: Telefon ve bilgisayar ayni Wi-Fi aginda olmalidir.
echo Durdurmak icin Ctrl+C tuslarina basin.
echo.
start "" http://127.0.0.1:%PORT%
uvicorn app:app --host 0.0.0.0 --port %PORT%
