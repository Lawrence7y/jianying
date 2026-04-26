import subprocess
import os
import tempfile
import uuid
import json
from typing import Optional


class ExportJob:
    def __init__(self, job_id: str, plan: dict):
        self.id = job_id
        self.status = "queued"
        self.progress = 0
        self.output_path: Optional[str] = None
        self.error: Optional[str] = None
        self.command: Optional[str] = None


_jobs: dict[str, ExportJob] = {}


def create_export_job(plan: dict) -> ExportJob:
    job_id = f"export_{uuid.uuid4().hex[:8]}"
    job = ExportJob(job_id, plan)
    _jobs[job_id] = job
    return job


def get_job_status(job_id: str) -> Optional[dict]:
    job = _jobs.get(job_id)
    if not job:
        return None
    return {
        "status": job.status,
        "progress": job.progress,
        "outputPath": job.output_path,
        "error": job.error,
        "command": job.command if hasattr(job, 'command') else None,
    }


def _has_audio_stream(file_path: str) -> bool:
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "error", "-select_streams", "a:0",
             "-show_entries", "stream=codec_type", "-of", "csv=p=0",
             file_path],
            capture_output=True, text=True, timeout=10
        )
        return result.returncode == 0 and "audio" in result.stdout
    except Exception:
        return False


def run_export(job_id: str, plan: dict):
    """Execute FFmpeg concat export from export plan."""
    job = _jobs.get(job_id)
    if not job:
        return

    try:
        job.status = "running"
        job.progress = 10

        segments = plan.get("segments", [])
        output_path = plan.get("outputPath", "")
        output_format = plan.get("outputFormat", "mp4")
        is_multi = plan.get("multiMedia", False)

        os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

        codec_map = {"h264": "libx264", "h265": "libx265"}

        with tempfile.TemporaryDirectory() as tmpdir:
            # Trim each segment
            clip_paths = []
            for i, seg in enumerate(segments):
                job.progress = 10 + int(70 * (i + 1) / len(segments))
                duration = seg["sourceOut"] - seg["sourceIn"]

                if is_multi:
                    is_audio_only = output_format in ("mp3", "wav")
                    if is_audio_only:
                        clip_path = os.path.join(tmpdir, f"clip_{i:04d}.wav")
                        has_audio = seg.get("hasAudio", True)
                        if has_audio and _has_audio_stream(seg["mediaPath"]):
                            cmd = [
                                "ffmpeg", "-y",
                                "-ss", str(seg["sourceIn"]),
                                "-i", seg["mediaPath"],
                                "-t", str(duration),
                                "-vn", "-acodec", "pcm_s16le",
                                clip_path,
                            ]
                        else:
                            cmd = [
                                "ffmpeg", "-y",
                                "-f", "lavfi",
                                "-i", f"anullsrc=r=48000:cl=stereo:d={duration}",
                                "-acodec", "pcm_s16le",
                                "-t", str(duration),
                                clip_path,
                            ]
                    else:
                        clip_path = os.path.join(tmpdir, f"clip_{i:04d}.mp4")
                        width = plan.get("width", 1920)
                        height = plan.get("height", 1080)
                        fps = plan.get("fps", 30)
                        codec = codec_map.get(plan.get("codec"), "libx264")
                        cmd = [
                            "ffmpeg", "-y",
                            "-ss", str(seg["sourceIn"]),
                            "-i", seg["mediaPath"],
                            "-t", str(duration),
                            "-vf", f"fps={fps},scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2",
                            "-c:v", codec,
                            "-c:a", "aac", "-b:a", "192k",
                            "-preset", "fast",
                            clip_path,
                        ]
                else:
                    clip_path = os.path.join(tmpdir, f"clip_{i:04d}.ts")
                    cmd = [
                        "ffmpeg", "-y",
                        "-ss", str(seg["sourceIn"]),
                        "-i", seg["mediaPath"],
                        "-to", str(seg["sourceOut"] - seg["sourceIn"]),
                        "-c", "copy", "-avoid_negative_ts", "make_zero",
                        clip_path,
                    ]
                subprocess.run(cmd, capture_output=True, text=True, timeout=60)
                clip_paths.append(clip_path)

            # Create concat file
            concat_path = os.path.join(tmpdir, "concat.txt")
            with open(concat_path, "w") as f:
                for cp in clip_paths:
                    f.write(f"file '{cp}'\n")

            # Concat all clips
            job.progress = 85
            if is_multi and output_format not in ("mp3", "wav"):
                concat_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_path,
                    "-c", "copy",
                    output_path,
                ]
            elif output_format in ("mp3", "wav"):
                concat_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_path,
                    "-vn",
                    "-acodec", "libmp3lame" if output_format == "mp3" else "pcm_s16le",
                    output_path,
                ]
            else:
                codec = codec_map.get(plan.get("codec"), "libx264")
                concat_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_path,
                    "-c:v", codec,
                    "-preset", "fast",
                    "-r", str(plan.get("fps", 30)),
                    output_path,
                ]
            job.command = " ".join(concat_cmd)
            result = subprocess.run(concat_cmd, capture_output=True, text=True, timeout=300)

            if result.returncode != 0:
                job.status = "failed"
                job.error = result.stderr[-500:]
                return

        job.progress = 100
        job.status = "success"
        job.output_path = output_path

    except subprocess.TimeoutExpired:
        job.status = "failed"
        job.error = "导出超时"
    except Exception as e:
        job.status = "failed"
        job.error = str(e)
