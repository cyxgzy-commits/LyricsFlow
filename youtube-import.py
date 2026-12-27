"""One-shot adapter for the optional Windows bundle. No server or pip install."""
import json
from pathlib import Path
import sys

work = Path.cwd()
sys.path.insert(0, str(work / "YouTube-MP3-Portable" / "app"))
import convert

# Use the host Node runtime, so the second copy in the archive isn't needed.
convert.NODE = Path(sys.argv[1])
limit = 100 * 1024 * 1024


def check_size(**_):
    if any(p.stat().st_size > limit for p in work.glob("source.*") if p.is_file()):
        raise convert.UserError("音轨超过 100 MB，请选择较短的视频。")


def main():
    url = convert.video_url("https://www.youtube.com/watch?v=" + sys.argv[2])
    source, info = convert.fetch_audio(url, work, check_size)
    check_size()
    if not 0 < (info.get("duration") or 0) <= 3600:
        raise convert.UserError("请选择时长明确且不超过 60 分钟的单个视频。")
    convert.encode(source, work / "result.mp3", info)
    return {
        "title": info.get("track") or info.get("title") or "",
        "artist": info.get("artist") or info.get("uploader") or info.get("channel") or "",
        "language": info.get("language") or "",
    }


if __name__ == "__main__":
    try:
        result = main()
    except convert.UserError as error:
        result = {"error": str(error)}
    print(json.dumps(result))
