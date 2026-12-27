"""Private, single-video import for recordings the user has rights to download."""
import asyncio
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
from threading import BoundedSemaphore, Event
import time
from urllib.parse import quote

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, StreamingResponse
from starlette.background import BackgroundTask
import requests

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
slots = BoundedSemaphore(2)
source_limit = 100 * 1024 * 1024
audio_limit = 50 * 1024 * 1024


class ImportFailure(Exception):
    def __init__(self, message, status=422):
        super().__init__(message)
        self.status = status


def fail(message, status):
    return JSONResponse({"error": message}, status, headers={"Cache-Control": "no-store"})


def authorize(auth):
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "").strip()
    if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", url) or not key.startswith("sb_publishable_"):
        raise ImportFailure("云端账号服务未配置。", 503)
    if not re.fullmatch(r"Bearer [\w.-]+", auth):
        raise ImportFailure("请重新登录。", 401)
    try:
        result = requests.post(url + "/rest/v1/rpc/lyricflow_allowed", json={}, timeout=10,
                               headers={"apikey": key, "Authorization": auth}, allow_redirects=False)
        if result.status_code == 401:
            raise ImportFailure("请重新登录。", 401)
        if result.status_code == 403 or (result.status_code == 200 and result.json() is not True):
            raise ImportFailure("当前账号未开通学习权限。", 403)
        if result.status_code != 200:
            raise ImportFailure("暂时无法验证账号。", 503)
    except (requests.RequestException, ValueError):
        raise ImportFailure("暂时无法验证账号。", 503) from None


def video_url(value):
    if not isinstance(value, str) or not re.fullmatch(r"https://www\.youtube\.com/watch\?v=[A-Za-z0-9_-]{11}", value):
        raise ImportFailure("请使用单个 YouTube 视频链接。", 400)
    return value


def check_track(info):
    if info.get("is_live") or info.get("live_status") in ("is_live", "is_upcoming"):
        raise ImportFailure("暂不支持直播或预告。")
    if info.get("has_drm") or info.get("availability") in ("private", "premium_only", "subscriber_only", "needs_auth"):
        raise ImportFailure("视频受限，请使用有权使用的本地音频。")
    if not 0 < (info.get("duration") or 0) <= 3600:
        raise ImportFailure("请选择时长明确且不超过 60 分钟的视频。")
    if (info.get("filesize") or 0) > source_limit:
        raise ImportFailure("源音轨超过 100 MB。", 413)


def fetch_source(url, folder, stopped):
    from yt_dlp import YoutubeDL
    from yt_dlp.utils import DownloadError
    from deno import find_deno_bin

    deadline = time.monotonic() + 155

    def progress(evt):
        if stopped.is_set() or time.monotonic() > deadline:
            raise ImportFailure("下载已停止或超时，请重试。", 504)
        if max(evt.get("downloaded_bytes") or 0, evt.get("total_bytes") or 0) > source_limit:
            raise ImportFailure("源音轨超过 100 MB。", 413)

    def select(info, *, incomplete=False):
        progress({})
        if not incomplete:
            check_track(info)
        return None

    opts = {
        "noplaylist": True, "quiet": True, "noprogress": True, "no_warnings": True, "cachedir": False,
        "format": "bestaudio[acodec!=none]/best[acodec!=none]",
        "outtmpl": str(folder / "input.%(ext)s"), "max_filesize": source_limit,
        "match_filter": select, "progress_hooks": [progress], "fixup": "never",
        "retries": 1, "fragment_retries": 1, "extractor_retries": 1, "socket_timeout": 15,
        "allowed_extractors": ["youtube"], "js_runtimes": {"deno": {"path": str(find_deno_bin())}},
    }
    try:
        with YoutubeDL(opts) as dl:
            info = dl.extract_info(video_url(url), download=True)
            check_track(info)
            path = Path(dl.prepare_filename(info))
    except DownloadError as exc:
        message = str(exc).lower()
        if "sign in" in message or "not a bot" in message or "429" in message:
            raise ImportFailure("YouTube 要求验证，云端暂时无法读取这条音轨。", 502) from None
        if "unavailable" in message or "private" in message:
            raise ImportFailure("视频不可用或不公开，请检查链接。") from None
        raise ImportFailure("YouTube 未返回可用音轨，请重试或选择已授权的音频。", 502) from None
    progress({})
    if path.parent != folder or not path.is_file() or not 0 < path.stat().st_size <= source_limit:
        raise ImportFailure("未取得完整音轨，源音轨上限 100 MB。")
    return path, info


def transcode(source, output, info):
    import imageio_ffmpeg
    check_track(info)
    args = [imageio_ffmpeg.get_ffmpeg_exe(), "-nostdin", "-loglevel", "error",
            "-protocol_whitelist", "file,pipe", "-i", str(source), "-map", "0:a:0",
            "-map_metadata", "-1", "-vn", "-codec:a", "libmp3lame", "-threads", "1",
            "-b:a", "128k" if info["duration"] < 3200 else "96k", "-t", "3600", str(output)]
    try:
        subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                       stderr=subprocess.DEVNULL, check=True, timeout=55)
    except subprocess.TimeoutExpired:
        raise ImportFailure("MP3 编码超时，请选择较短的视频。", 504) from None
    except (OSError, subprocess.CalledProcessError):
        raise ImportFailure("无法将这条音轨编码为 MP3。", 502) from None
    size = output.stat().st_size
    if size < 500 or size > audio_limit:
        raise ImportFailure("无效的 MP3 或超过云端 50 MB 上限。", 413)
    return size


def convert(url, folder, stopped):
    source, info = fetch_source(url, folder, stopped)
    if stopped.is_set():
        raise ImportFailure("已取消转换。")
    size = transcode(source, folder / "result.mp3", info)
    track = {
        "title": (info.get("track") or info.get("title") or "")[:250],
        "artist": (info.get("artist") or info.get("uploader") or info.get("channel") or "")[:120],
        "language": (info.get("language") or "")[:20],
    }
    return size, quote(json.dumps(track, ensure_ascii=False, separators=(",", ":")), safe="")


def chunks(path):
    with path.open("rb") as stream:
        while data := stream.read(128 * 1024):
            yield data


@app.post("/api/youtube")
async def youtube(request: Request):
    headers = request.headers
    if headers.get("x-lyricflow") != "1" or headers.get("content-type", "").split(";")[0] != "application/json":
        return fail("无效的导入请求。", 400)
    if headers.get("origin") and headers["origin"] != "https://" + headers.get("host", ""):
        return fail("来源无效。", 403)
    if len(await request.body()) > 1024:
        return fail("请求内容过长。", 413)
    try:
        body = await request.json()
        url = video_url(body.get("url") if isinstance(body, dict) else None)
        await asyncio.to_thread(authorize, headers.get("authorization", ""))
    except ValueError:
        return fail("无效的导入请求。", 400)
    except ImportFailure as exc:
        return fail(str(exc), exc.status)
    if not slots.acquire(blocking=False):
        return fail("转换服务繁忙，请稍后重试。", 429)
    temp = None
    stopped = Event()
    try:
        temp = tempfile.TemporaryDirectory(prefix="lyricflow-")
        folder = Path(temp.name)
        job = asyncio.create_task(asyncio.to_thread(convert, url, folder, stopped))
        while not job.done():
            await asyncio.wait([job], timeout=0.5)
            if await request.is_disconnected():
                stopped.set()
        size, track = await job
        # Stream without a Content-Length. The client verifies the byte count separately.
        response = StreamingResponse(chunks(folder / "result.mp3"), media_type="audio/mpeg",
            headers={"Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
                     "X-LyricFlow-Bytes": str(size), "X-LyricFlow-Track": track},
            background=BackgroundTask(temp.cleanup))
        temp = None
        return response
    except ImportFailure as exc:
        return fail(str(exc), exc.status)
    except Exception as exc:
        print("Converter error:", type(exc).__name__)
        return fail("转换服务暂时不可用，请稍后重试。", 502)
    finally:
        stopped.set()
        if temp:
            temp.cleanup()
        slots.release()
