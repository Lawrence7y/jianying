import subprocess
import json
import os
from typing import Optional


class MediaInfo:
    def __init__(self, data: dict):
        self.duration: Optional[float] = data.get("duration")
        self.width: Optional[int] = data.get("width")
        self.height: Optional[int] = data.get("height")
        self.fps: Optional[float] = data.get("fps")
        self.sample_rate: Optional[int] = data.get("sampleRate")
        self.channels: Optional[int] = data.get("channels")
        self.format: Optional[str] = data.get("format")
        self.codec: Optional[str] = data.get("codec")
        self.size_bytes: int = data.get("sizeBytes", 0)


def get_media_info(file_path: str) -> dict:
    """Read media metadata using ffprobe."""
    if not os.path.exists(file_path):
        return _fallback_info(file_path)
    try:
        cmd = [
            "ffprobe", "-v", "quiet", "-print_format", "json",
            "-show_format", "-show_streams", file_path
        ]
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            return _fallback_info(file_path)

        data = json.loads(result.stdout)
        fmt = data.get("format", {})
        streams = data.get("streams", [])

        video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
        audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

        fps = None
        if video_stream:
            fps_str = video_stream.get("r_frame_rate", "")
            if "/" in fps_str:
                num, den = fps_str.split("/")
                if float(den) > 0:
                    fps = round(float(num) / float(den), 2)

        return {
            "duration": float(fmt.get("duration", 0)),
            "width": video_stream.get("width") if video_stream else None,
            "height": video_stream.get("height") if video_stream else None,
            "fps": fps,
            "sampleRate": audio_stream.get("sample_rate") if audio_stream else None,
            "channels": audio_stream.get("channels") if audio_stream else None,
            "format": os.path.splitext(file_path)[1].lstrip("."),
            "codec": video_stream.get("codec_name") if video_stream else None,
            "sizeBytes": os.path.getsize(file_path),
        }
    except (subprocess.TimeoutExpired, json.JSONDecodeError, FileNotFoundError):
        return _fallback_info(file_path)


def _fallback_info(file_path: str) -> dict:
    return {
        "duration": None,
        "width": None,
        "height": None,
        "fps": None,
        "sampleRate": None,
        "channels": None,
        "format": os.path.splitext(file_path)[1].lstrip("."),
        "codec": None,
        "sizeBytes": os.path.getsize(file_path) if os.path.exists(file_path) else 0,
    }


def extract_thumbnail(file_path: str, time_sec: float = 0, width: int = 160, height: int = 90) -> Optional[bytes]:
    """Extract a single frame thumbnail from video using FFmpeg."""
    if not os.path.exists(file_path):
        return None
    try:
        cmd = [
            "ffmpeg", "-y", "-ss", str(time_sec), "-i", file_path,
            "-vframes", "1", "-q:v", "2",
            "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
            "-f", "image2", "-"
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=30)
        if result.returncode == 0 and len(result.stdout) > 0:
            return result.stdout
        return None
    except Exception:
        return None
