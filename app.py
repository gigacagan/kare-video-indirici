import asyncio
import json
import os
import re
import shutil
import threading
import time
import unicodedata
import uuid
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Literal
from urllib.parse import quote, urlparse

import httpx
import yt_dlp
from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DOWNLOADS_DIR = BASE_DIR / "downloads"
DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)

MAX_JOB_AGE_SECONDS = 15 * 60
MAX_THUMBNAIL_BYTES = 5 * 1024 * 1024

ALLOWED_PLATFORM_DOMAINS: dict[str, tuple[str, ...]] = {
    "youtube": ("youtube.com", "youtu.be", "youtube-nocookie.com"),
    "instagram": ("instagram.com",),
    "tiktok": ("tiktok.com",),
}

ALLOWED_THUMBNAIL_DOMAINS: tuple[str, ...] = (
    "ytimg.com",
    "ggpht.com",
    "youtube.com",
    "cdninstagram.com",
    "fbcdn.net",
    "tiktokcdn.com",
    "tiktokcdn-us.com",
    "tiktokcdn-eu.com",
    "ibyteimg.com",
    "byteimg.com",
    "muscdn.com",
    "tiktokv.com",
)

jobs_lock = threading.Lock()
jobs: dict[str, dict[str, Any]] = {}


def _hostname_matches(hostname: str, allowed_domains: tuple[str, ...]) -> bool:
    host = hostname.lower().rstrip(".")
    return any(host == d or host.endswith("." + d) for d in allowed_domains)


def validate_and_detect_platform(raw_url: str) -> tuple[str, str]:
    url = raw_url.strip()
    if not url:
        raise HTTPException(status_code=400, detail="Lütfen bir video bağlantısı girin.")
    if len(url) > 2048:
        raise HTTPException(status_code=400, detail="Bağlantı çok uzun.")

    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https"):
        raise HTTPException(
            status_code=400,
            detail="Yalnızca http veya https bağlantıları desteklenir.",
        )
    hostname = parsed.hostname or ""
    if not hostname:
        raise HTTPException(status_code=400, detail="Geçerli bir bağlantı girin.")

    for platform, domains in ALLOWED_PLATFORM_DOMAINS.items():
        if _hostname_matches(hostname, domains):
            return url, platform

    raise HTTPException(
        status_code=400,
        detail="Yalnızca YouTube, Instagram ve TikTok bağlantıları desteklenir.",
    )


def translate_ytdlp_error(exc: Exception) -> str:
    msg = str(exc).lower()
    if any(k in msg for k in ("drm", "widevine", "encrypted")):
        return "Bu içerik DRM koruması nedeniyle indirilemiyor."
    if any(
        k in msg
        for k in (
            "private",
            "login required",
            "sign in to confirm your age",
            "log in",
            "members-only",
            "authentication",
            "cookies",
        )
    ):
        return (
            "Bu içerik gizli, yaş kısıtlamalı veya giriş gerektiriyor. "
            "Yalnızca herkese açık içerikler desteklenir."
        )
    if any(
        k in msg
        for k in (
            "sign in to confirm you're not a bot",
            "too many requests",
            "429",
            "rate limit",
            "captcha",
        )
    ):
        return (
            "Platform geçici olarak isteği sınırladı veya doğrulama istedi. "
            "Lütfen birkaç dakika sonra tekrar deneyin."
        )
    if any(
        k in msg
        for k in (
            "video unavailable",
            "not found",
            "404",
            "has been removed",
            "deleted",
            "does not exist",
        )
    ):
        return "Video bulunamadı veya silinmiş olabilir. Bağlantıyı kontrol edin."
    if any(k in msg for k in ("geo", "country", "region", "not available in your")):
        return "Bu içerik bulunduğunuz bölgede kullanılamıyor."
    if any(k in msg for k in ("403", "forbidden")):
        return (
            "Video sunucusu erişimi reddetti (HTTP 403). Platform bu ağı geçici olarak "
            "sınırlamış olabilir; lütfen birkaç dakika sonra veya kendi bağlantınızdan tekrar deneyin."
        )
    if "unsupported url" in msg:
        return "Bu bağlantı türü henüz desteklenmiyor. Lütfen doğrudan video bağlantısını yapıştırın."
    if "no video formats" in msg or "empty media" in msg:
        return "Bu gönderide indirilebilir bir video akışı bulunamadı."
    return "Video işlenirken bir hata oluştu. Lütfen bağlantının herkese açık olduğundan emin olun ve tekrar deneyin."


def sanitize_filename(name: str, fallback: str = "video") -> str:
    cleaned = unicodedata.normalize("NFC", name or "").strip()
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" .")
    if len(cleaned) > 120:
        cleaned = cleaned[:120].rstrip(" .")
    return cleaned or fallback


def format_resolution_label(height: int | None) -> str:
    if not height:
        return "En Yüksek"
    if height >= 4320:
        return f"{height}p • 8K"
    if height >= 2160:
        return f"{height}p • 4K"
    if height >= 1440:
        return f"{height}p • 2K"
    if height >= 1080:
        return f"{height}p • Full HD"
    if height >= 720:
        return f"{height}p • HD"
    return f"{height}p"


def estimate_bytes(fmt: dict[str, Any], duration: float | None) -> int | None:
    size = fmt.get("filesize") or fmt.get("filesize_approx")
    if isinstance(size, (int, float)) and size > 0:
        return int(size)
    tbr = fmt.get("tbr")
    if isinstance(tbr, (int, float)) and tbr > 0 and duration and duration > 0:
        return int((tbr * 1000 / 8) * duration)
    return None


def is_hdr_format(fmt: dict[str, Any]) -> bool:
    dyn = str(fmt.get("dynamic_range") or "").upper()
    return bool(dyn and dyn != "SDR")


def extract_media_info(url: str, platform: str) -> dict[str, Any]:
    ydl_opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "skip_download": True,
        "socket_timeout": 20,
        "extract_flat": False,
        "ignoreerrors": False,
    }
    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        raise HTTPException(status_code=422, detail=translate_ytdlp_error(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=500, detail=translate_ytdlp_error(exc)) from exc

    if not info:
        raise HTTPException(status_code=404, detail="Video bilgisi alınamadı.")

    # If a carousel/playlist slipped through, inspect the first video entry.
    if info.get("_type") == "playlist" and info.get("entries"):
        entries = [e for e in info["entries"] if e]
        if not entries:
            raise HTTPException(status_code=404, detail="Bu bağlantıda video bulunamadı.")
        info = entries[0]

    formats = [
        f
        for f in (info.get("formats") or [])
        if not f.get("has_drm") and f.get("protocol") not in ("m3u8_native_drm",)
    ]

    duration = info.get("duration")

    audio_streams = [
        f
        for f in formats
        if f.get("acodec") not in (None, "none")
        and f.get("vcodec") in (None, "none")
    ]
    best_audio = max(
        audio_streams,
        key=lambda f: (f.get("abr") or f.get("tbr") or 0, f.get("ext") == "m4a"),
        default=None,
    )
    best_audio_bytes = estimate_bytes(best_audio, duration) if best_audio else 0

    video_streams = [
        f
        for f in formats
        if f.get("vcodec") not in (None, "none")
        and (f.get("height") or f.get("width"))
    ]

    by_height: dict[int, dict[str, Any]] = {}
    for f in video_streams:
        height = f.get("height")
        if not isinstance(height, int) or height <= 0:
            continue
        has_audio = f.get("acodec") not in (None, "none")
        is_mp4 = f.get("ext") == "mp4"
        fps = f.get("fps") or 0
        hdr = is_hdr_format(f)
        tbr = f.get("tbr") or f.get("vbr") or 0
        raw_size = estimate_bytes(f, duration)
        total_size = None
        if raw_size:
            total_size = raw_size if has_audio else raw_size + (best_audio_bytes or 0)

        score = (
            1 if hdr else 0,
            round(fps, 0),
            tbr,
            1 if is_mp4 else 0,
            1 if has_audio else 0,
        )
        prev = by_height.get(height)
        if not prev or score > prev["_score"]:
            vcodec = str(f.get("vcodec") or "").split(".")[0].upper()
            if vcodec.startswith("AVC1"):
                vcodec = "H.264"
            elif vcodec.startswith("VP09") or vcodec == "VP9":
                vcodec = "VP9"
            elif vcodec.startswith("AV01"):
                vcodec = "AV1"
            elif vcodec.startswith("HEV") or vcodec.startswith("HVC"):
                vcodec = "HEVC"

            by_height[height] = {
                "height": height,
                "label": format_resolution_label(height),
                "fps": int(round(fps)) if fps else None,
                "hdr": hdr,
                "codec": vcodec if vcodec and vcodec != "NONE" else None,
                "filesize": total_size,
                "has_separate_audio": not has_audio,
                "_score": score,
            }

    video_options: list[dict[str, Any]] = []
    sorted_heights = sorted(by_height.keys(), reverse=True)
    for h in sorted_heights:
        item = dict(by_height[h])
        item.pop("_score", None)
        item["id"] = f"h-{h}"
        video_options.append(item)

    has_ffmpeg = shutil.which("ffmpeg") is not None

    audio_options = [
        {
            "id": "mp3-320",
            "label": "MP3 • 320 kbps",
            "description": "En yüksek MP3 ses kalitesi",
            "ext": "mp3",
            "available": has_ffmpeg,
        },
        {
            "id": "mp3-192",
            "label": "MP3 • 192 kbps",
            "description": "Dengeli kalite ve dosya boyutu",
            "ext": "mp3",
            "available": has_ffmpeg,
        },
        {
            "id": "m4a-best",
            "label": "M4A • Orijinal Akış",
            "description": "AAC uyumlu, hızlı indirme",
            "ext": "m4a",
            "available": True,
        },
        {
            "id": "flac-best",
            "label": "FLAC • Kayıpsız",
            "description": "Arşiv kalitesinde ses",
            "ext": "flac",
            "available": has_ffmpeg,
        },
    ]

    thumbnail = info.get("thumbnail")
    if not thumbnail and info.get("thumbnails"):
        thumbs = [t for t in info["thumbnails"] if t.get("url")]
        if thumbs:
            thumbnail = thumbs[-1]["url"]

    thumbnail_proxy_url = None
    if thumbnail:
        parsed_thumb = urlparse(thumbnail)
        if parsed_thumb.scheme in ("http", "https") and parsed_thumb.hostname:
            if _hostname_matches(parsed_thumb.hostname, ALLOWED_THUMBNAIL_DOMAINS):
                thumbnail_proxy_url = f"/api/thumbnail?url={quote(thumbnail, safe='')}"

    max_height = sorted_heights[0] if sorted_heights else None
    max_entry = by_height.get(max_height) if max_height else None

    return {
        "url": url,
        "platform": platform,
        "id": str(info.get("id") or ""),
        "title": info.get("title") or info.get("description", "")[:80] or "Başlıksız Video",
        "uploader": info.get("uploader") or info.get("channel") or info.get("creator") or "",
        "duration": int(duration) if isinstance(duration, (int, float)) else None,
        "view_count": info.get("view_count"),
        "thumbnail": thumbnail_proxy_url,
        "max_height": max_height,
        "max_label": format_resolution_label(max_height),
        "max_filesize": max_entry["filesize"] if max_entry else None,
        "max_fps": max_entry["fps"] if max_entry else None,
        "max_hdr": max_entry["hdr"] if max_entry else False,
        "ffmpeg_available": has_ffmpeg,
        "video_options": video_options,
        "audio_options": [a for a in audio_options if a["available"]],
    }


def _update_job(job_id: str, **updates: Any) -> None:
    with jobs_lock:
        if job_id in jobs:
            jobs[job_id].update(updates)
            jobs[job_id]["updated_at"] = time.time()


def _cleanup_job_dir(job_id: str) -> None:
    job_dir = DOWNLOADS_DIR / job_id
    if job_dir.exists() and job_dir.parent == DOWNLOADS_DIR:
        shutil.rmtree(job_dir, ignore_errors=True)
    with jobs_lock:
        jobs.pop(job_id, None)


def _janitor_loop() -> None:
    while True:
        time.sleep(60)
        now = time.time()
        expired: list[str] = []
        with jobs_lock:
            for jid, data in jobs.items():
                if now - data.get("updated_at", now) > MAX_JOB_AGE_SECONDS:
                    expired.append(jid)
        for jid in expired:
            _cleanup_job_dir(jid)
        # Remove orphaned directories left behind across restarts.
        try:
            for child in DOWNLOADS_DIR.iterdir():
                if child.is_dir():
                    age = now - child.stat().st_mtime
                    if age > MAX_JOB_AGE_SECONDS and child.name not in jobs:
                        shutil.rmtree(child, ignore_errors=True)
        except OSError:
            pass


def build_ydl_download_opts(
    job_id: str,
    job_dir: Path,
    mode: str,
    quality: str,
    container: str,
    compat_h264: bool,
) -> dict[str, Any]:
    has_ffmpeg = shutil.which("ffmpeg") is not None

    def progress_hook(d: dict[str, Any]) -> None:
        status = d.get("status")
        if status == "downloading":
            total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            downloaded = d.get("downloaded_bytes") or 0
            pct = (downloaded / total * 100.0) if total > 0 else 0.0
            speed = d.get("speed")
            eta = d.get("eta")
            _update_job(
                job_id,
                status="downloading",
                stage="İndiriliyor",
                percent=round(min(pct, 99.5), 1),
                speed=float(speed) if isinstance(speed, (int, float)) else None,
                eta=int(eta) if isinstance(eta, (int, float)) else None,
                downloaded_bytes=int(downloaded),
                total_bytes=int(total) if total else None,
            )
        elif status == "finished":
            _update_job(
                job_id,
                status="processing",
                stage="Dosya hazırlanıyor"
                if mode == "video"
                else "Ses dönüştürülüyor",
                percent=99.0,
                speed=None,
                eta=None,
            )

    def postprocessor_hook(d: dict[str, Any]) -> None:
        pp_status = d.get("status")
        pp_name = str(d.get("postprocessor") or "").lower()
        if pp_status in ("started", "processing"):
            if "merger" in pp_name:
                stage = "Ses ve görüntü birleştiriliyor"
            elif "extractaudio" in pp_name:
                stage = "Ses formatına dönüştürülüyor"
            else:
                stage = "Son düzenlemeler yapılıyor"
            _update_job(job_id, status="processing", stage=stage, percent=99.5)

    opts: dict[str, Any] = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "socket_timeout": 30,
        "retries": 3,
        "fragment_retries": 3,
        "outtmpl": str(job_dir / "%(title).120s.%(ext)s"),
        "progress_hooks": [progress_hook],
        "postprocessor_hooks": [postprocessor_hook],
    }

    if mode == "audio":
        if quality == "mp3-320" and has_ffmpeg:
            opts["format"] = "bestaudio/best"
            opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "320",
                }
            ]
        elif quality == "mp3-192" and has_ffmpeg:
            opts["format"] = "bestaudio/best"
            opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "mp3",
                    "preferredquality": "192",
                }
            ]
        elif quality == "flac-best" and has_ffmpeg:
            opts["format"] = "bestaudio/best"
            opts["postprocessors"] = [
                {
                    "key": "FFmpegExtractAudio",
                    "preferredcodec": "flac",
                }
            ]
        else:
            opts["format"] = "bestaudio[ext=m4a]/bestaudio/best"
            if has_ffmpeg:
                opts["postprocessors"] = [
                    {
                        "key": "FFmpegExtractAudio",
                        "preferredcodec": "m4a",
                        "preferredquality": "0",
                    }
                ]
        return opts

    # Video mode
    target_height: int | None = None
    if quality.startswith("h-"):
        try:
            parsed_h = int(quality[2:])
            if 100 <= parsed_h <= 8640:
                target_height = parsed_h
        except ValueError:
            target_height = None

    if has_ffmpeg:
        if target_height:
            if compat_h264:
                opts["format"] = (
                    f"bestvideo[height={target_height}][vcodec^=avc1]+bestaudio[ext=m4a]/"
                    f"bestvideo[height<={target_height}][vcodec^=avc1]+bestaudio[ext=m4a]/"
                    f"bestvideo[height={target_height}]+bestaudio/"
                    f"bestvideo[height<={target_height}]+bestaudio/"
                    f"best[height<={target_height}]/best"
                )
            else:
                opts["format"] = (
                    f"bestvideo[height={target_height}]+bestaudio/"
                    f"bestvideo[height<={target_height}]+bestaudio/"
                    f"best[height<={target_height}]/best"
                )
        else:
            if compat_h264:
                opts["format"] = (
                    "bestvideo[vcodec^=avc1]+bestaudio[ext=m4a]/"
                    "bestvideo[ext=mp4]+bestaudio[ext=m4a]/"
                    "bestvideo+bestaudio/best"
                )
            else:
                opts["format"] = "bestvideo+bestaudio/best"

        if container in ("mp4", "mkv", "webm"):
            opts["merge_output_format"] = container
    else:
        if target_height:
            opts["format"] = f"best[height<={target_height}]/best"
        else:
            opts["format"] = "best"

    return opts


def run_download_job(
    job_id: str,
    url: str,
    mode: str,
    quality: str,
    container: str,
    compat_h264: bool,
) -> None:
    job_dir = DOWNLOADS_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    _update_job(job_id, status="downloading", stage="Bağlantı kuruluyor", percent=0.0)

    opts = build_ydl_download_opts(job_id, job_dir, mode, quality, container, compat_h264)
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            title = (info or {}).get("title") or "video"

        # Locate the final output file in the isolated job directory.
        files = [
            p
            for p in job_dir.iterdir()
            if p.is_file() and not p.name.endswith((".part", ".ytdl", ".temp"))
        ]
        if not files:
            raise RuntimeError("No output file produced")

        final_file = max(files, key=lambda p: p.stat().st_size)
        ext = final_file.suffix.lstrip(".") or ("mp3" if mode == "audio" else "mp4")
        download_name = f"{sanitize_filename(title)}.{ext}"

        _update_job(
            job_id,
            status="ready",
            stage="İndirmeye hazır",
            percent=100.0,
            speed=None,
            eta=None,
            file_path=str(final_file),
            filename=download_name,
            filesize=final_file.stat().st_size,
        )
    except yt_dlp.utils.DownloadError as exc:
        _update_job(job_id, status="error", stage="Hata", error=translate_ytdlp_error(exc))
    except Exception as exc:
        _update_job(job_id, status="error", stage="Hata", error=translate_ytdlp_error(exc))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    janitor = threading.Thread(target=_janitor_loop, daemon=True)
    janitor.start()
    yield


app = FastAPI(title="Kare Video İndirici", version="1.0.0", lifespan=lifespan)


class InfoRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)


class DownloadRequest(BaseModel):
    url: str = Field(..., min_length=1, max_length=2048)
    mode: Literal["video", "audio"] = "video"
    quality: str = Field(default="best", max_length=32)
    container: Literal["mp4", "mkv", "webm"] = "mp4"
    compat_h264: bool = False


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "ffmpeg": shutil.which("ffmpeg") is not None,
        "yt_dlp_version": yt_dlp.version.__version__,
    }


@app.post("/api/info")
async def get_info(payload: InfoRequest) -> dict[str, Any]:
    url, platform = validate_and_detect_platform(payload.url)
    return await asyncio.to_thread(extract_media_info, url, platform)


@app.post("/api/download")
async def start_download(payload: DownloadRequest) -> dict[str, str]:
    url, platform = validate_and_detect_platform(payload.url)
    job_id = uuid.uuid4().hex
    now = time.time()
    with jobs_lock:
        jobs[job_id] = {
            "id": job_id,
            "platform": platform,
            "status": "queued",
            "stage": "Sıraya alındı",
            "percent": 0.0,
            "speed": None,
            "eta": None,
            "downloaded_bytes": 0,
            "total_bytes": None,
            "filename": None,
            "filesize": None,
            "file_path": None,
            "error": None,
            "created_at": now,
            "updated_at": now,
        }

    worker = threading.Thread(
        target=run_download_job,
        args=(
            job_id,
            url,
            payload.mode,
            payload.quality,
            payload.container,
            payload.compat_h264,
        ),
        daemon=True,
    )
    worker.start()
    return {"job_id": job_id}


@app.get("/api/progress/{job_id}")
async def stream_progress(job_id: str) -> StreamingResponse:
    if not re.fullmatch(r"[a-f0-9]{32}", job_id):
        raise HTTPException(status_code=400, detail="Geçersiz iş kimliği.")

    async def event_generator():
        last_payload = ""
        while True:
            with jobs_lock:
                job = jobs.get(job_id)
                if not job:
                    payload = json.dumps(
                        {"status": "error", "error": "İndirme oturumu bulunamadı."},
                        ensure_ascii=False,
                    )
                    yield f"data: {payload}\n\n"
                    return
                snapshot = {
                    k: v
                    for k, v in job.items()
                    if k not in ("file_path",)
                }

            encoded = json.dumps(snapshot, ensure_ascii=False)
            if encoded != last_payload:
                yield f"data: {encoded}\n\n"
                last_payload = encoded

            if snapshot["status"] in ("ready", "error"):
                return
            await asyncio.sleep(0.3)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/file/{job_id}")
async def download_file(job_id: str) -> FileResponse:
    if not re.fullmatch(r"[a-f0-9]{32}", job_id):
        raise HTTPException(status_code=400, detail="Geçersiz iş kimliği.")

    with jobs_lock:
        job = jobs.get(job_id)
        if not job or job.get("status") != "ready":
            raise HTTPException(status_code=404, detail="Dosya hazır değil veya süresi dolmuş.")
        file_path = Path(job["file_path"])
        filename = job.get("filename") or file_path.name

    if not file_path.exists() or file_path.parent.parent != DOWNLOADS_DIR:
        raise HTTPException(status_code=404, detail="Dosya sunucuda bulunamadı.")

    ascii_fallback = re.sub(r"[^\x20-\x7e]", "_", filename).replace('"', "'")
    encoded_name = quote(filename, safe="")

    return FileResponse(
        path=str(file_path),
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": (
                f"attachment; filename=\"{ascii_fallback}\"; "
                f"filename*=UTF-8''{encoded_name}"
            )
        },
    )


@app.get("/api/thumbnail")
async def proxy_thumbnail(url: str = Query(..., max_length=2048)) -> Response:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        raise HTTPException(status_code=400, detail="Geçersiz görsel bağlantısı.")
    if not _hostname_matches(parsed.hostname, ALLOWED_THUMBNAIL_DOMAINS):
        raise HTTPException(status_code=403, detail="İzin verilmeyen görsel kaynağı.")

    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
            resp = await client.get(
                url,
                headers={"User-Agent": "Mozilla/5.0"},
            )
        if resp.status_code != 200:
            raise HTTPException(status_code=404, detail="Önizleme yüklenemedi.")
        content_type = resp.headers.get("content-type", "image/jpeg").split(";")[0]
        if not content_type.startswith("image/"):
            raise HTTPException(status_code=400, detail="Geçersiz görsel içeriği.")
        if len(resp.content) > MAX_THUMBNAIL_BYTES:
            raise HTTPException(status_code=413, detail="Önizleme görseli çok büyük.")
        return Response(
            content=resp.content,
            media_type=content_type,
            headers={"Cache-Control": "public, max-age=3600"},
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail="Önizleme alınamadı.") from exc


app.mount("/", StaticFiles(directory=str(STATIC_DIR), html=True), name="static")
