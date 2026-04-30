import subprocess
import json
import base64
import tempfile
import os


def extract_keyframes(video_path: str, max_frames: int = 8) -> dict:
    """Extract evenly-spaced keyframes from video, return as base64 thumbnails."""
    if not os.path.exists(video_path):
        raise FileNotFoundError(f"Video file not found: {video_path}")

    probe_cmd = [
        "ffprobe", "-v", "quiet", "-print_format", "json",
        "-show_format", video_path
    ]
    probe_result = subprocess.run(probe_cmd, capture_output=True, text=True, timeout=30)
    if probe_result.returncode != 0:
        raise ValueError(f"Failed to probe video: {probe_result.stderr}")

    duration = float(json.loads(probe_result.stdout)["format"]["duration"])
    interval = duration / (max_frames + 1)
    frames = []

    for i in range(max_frames):
        timestamp = interval * (i + 1)
        tmp_path = tempfile.mktemp(suffix=".jpg")
        try:
            cmd = [
                "ffmpeg", "-ss", str(timestamp), "-i", video_path,
                "-vframes", "1", "-q:v", "2", "-y", tmp_path
            ]
            subprocess.run(cmd, capture_output=True, check=True, timeout=30)
            if os.path.exists(tmp_path):
                with open(tmp_path, "rb") as f:
                    frames.append({
                        "timestamp": round(timestamp, 3),
                        "index": i,
                        "data": base64.b64encode(f.read()).decode("utf-8"),
                    })
        finally:
            if os.path.exists(tmp_path):
                os.unlink(tmp_path)

    return {"duration": round(duration, 3), "frameCount": len(frames), "frames": frames}
