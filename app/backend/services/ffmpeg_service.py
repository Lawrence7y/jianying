import re
import subprocess
import os
import tempfile
import uuid
import json
from typing import Optional, List, Dict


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


def _generate_srt(subtitle_segments: list, srt_path: str):
    """Generate SRT file from subtitle segments."""
    with open(srt_path, 'w', encoding='utf-8') as f:
        for i, seg in enumerate(subtitle_segments, 1):
            start = _seconds_to_srt_time(seg['startTime'])
            end = _seconds_to_srt_time(seg['endTime'])
            text = seg.get('text', '').replace('\n', '\\N')
            f.write(f"{i}\n{start} --> {end}\n{text}\n\n")


def _seconds_to_srt_time(seconds: float) -> str:
    """Convert seconds to SRT time format HH:MM:SS,mmm."""
    hours = int(seconds // 3600)
    minutes = int((seconds % 3600) // 60)
    secs = int(seconds % 60)
    millis = int((seconds - int(seconds)) * 1000)
    return f"{hours:02d}:{minutes:02d}:{secs:02d},{millis:03d}"


def _escape_srt_path(path: str) -> str:
    """Escape SRT path for FFmpeg subtitles filter on Windows."""
    return path.replace('\\', '/').replace(':', '\\:')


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
        audio_segments = plan.get("audioSegments", [])
        is_multi = plan.get("multiMedia", False)

        if not segments:
            job.status = "failed"
            job.error = "没有可导出的片段"
            return

        os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

        codec_map = {"h264": "libx264", "h265": "libx265"}

        with tempfile.TemporaryDirectory() as tmpdir:
            # Trim each segment into .ts for reliable concat
            clip_paths = []
            for i, seg in enumerate(segments):
                job.progress = 10 + int(70 * (i + 1) / len(segments))
                duration = seg["sourceOut"] - seg["sourceIn"]
                if duration <= 0:
                    continue
                volume = float(seg.get("volume", 1.0))
                volume = max(0.0, min(2.0, volume))

                is_audio_only = output_format in ("mp3", "wav")
                # Use .ts as intermediate format for reliable concat (especially multi-material)
                clip_path = os.path.join(tmpdir, f"clip_{i:04d}.ts")

                if is_audio_only:
                    has_audio = seg.get("hasAudio", True)
                    if has_audio and _has_audio_stream(seg["mediaPath"]):
                        cmd = [
                            "ffmpeg", "-y",
                            "-ss", str(seg["sourceIn"]),
                            "-i", seg["mediaPath"],
                            "-t", str(duration),
                            "-af", f"volume={volume}",
                            "-vn", "-acodec", "aac", "-b:a", "192k",
                            "-f", "mpegts",
                            clip_path,
                        ]
                    else:
                        cmd = [
                            "ffmpeg", "-y",
                            "-f", "lavfi",
                            "-i", f"anullsrc=r=48000:cl=stereo:d={duration}",
                            "-acodec", "aac", "-b:a", "192k",
                            "-t", str(duration),
                            "-f", "mpegts",
                            clip_path,
                        ]
                elif is_multi:
                    # Multi-material: normalize to same resolution then encode to ts
                    width = plan.get("width", 1920)
                    height = plan.get("height", 1080)
                    fps = plan.get("fps", 30)
                    codec = codec_map.get(plan.get("codec"), "libx264")
                    cmd = [
                        "ffmpeg", "-y",
                        "-ss", str(seg["sourceIn"]),
                        "-i", seg["mediaPath"],
                        "-t", str(duration),
                        "-vf", f"fps={fps},scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p",
                        "-c:v", codec,
                        "-c:a", "aac", "-b:a", "192k",
                        "-preset", "fast",
                        "-f", "mpegts",
                        clip_path,
                    ]
                else:
                    # Single material: just copy to ts for concat
                    cmd = [
                        "ffmpeg", "-y",
                        "-ss", str(seg["sourceIn"]),
                        "-i", seg["mediaPath"],
                        "-t", str(duration),
                        "-c", "copy",
                        "-f", "mpegts",
                        clip_path,
                    ]
                subprocess.run(cmd, capture_output=True, text=True, timeout=120)
                clip_paths.append(clip_path)

            if not clip_paths:
                job.status = "failed"
                job.error = "没有成功生成中间片段"
                return

            # Create concat file
            concat_path = os.path.join(tmpdir, "concat.txt")
            with open(concat_path, "w") as f:
                for cp in clip_paths:
                    f.write(f"file '{cp}'\n")

            # Concat all clips
            job.progress = 85
            if output_format in ("mp3", "wav"):
                concat_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_path,
                    "-vn",
                    "-acodec", "libmp3lame" if output_format == "mp3" else "pcm_s16le",
                    output_path,
                ]
            else:
                # For video, re-encode after concat to ensure valid output container
                codec = codec_map.get(plan.get("codec"), "libx264")
                bitrate = plan.get("bitrate")
                has_subs = bool(plan.get("subtitleSegments"))
                video_output_path = os.path.join(tmpdir, f"video_concat.{output_format}") if (audio_segments or has_subs) else output_path
                concat_cmd = [
                    "ffmpeg", "-y",
                    "-f", "concat", "-safe", "0", "-i", concat_path,
                    "-c:v", codec,
                    "-preset", "fast",
                    "-c:a", "aac", "-b:a", "192k",
                    "-r", str(plan.get("fps", 30)),
                ]
                if bitrate:
                    concat_cmd.extend(["-b:v", bitrate])
                concat_cmd.append(video_output_path)
            job.command = " ".join(concat_cmd)
            result = subprocess.run(concat_cmd, capture_output=True, text=True, timeout=600)

            if result.returncode != 0:
                job.status = "failed"
                job.error = result.stderr[-800:]
                return

            # Subtitle burn-in step
            subtitle_segments = plan.get("subtitleSegments")
            if subtitle_segments and output_format not in ("mp3", "wav"):
                srt_path = os.path.join(tmpdir, "subtitles.srt")
                _generate_srt(subtitle_segments, srt_path)
                srt_escaped = _escape_srt_path(srt_path)
                sub_output = os.path.join(tmpdir, f"video_subbed.{output_format}")
                sub_cmd = [
                    "ffmpeg", "-y",
                    "-i", video_output_path,
                    "-vf", f"subtitles='{srt_escaped}':force_style='FontSize=24,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2'",
                    "-c:v", codec_map.get(plan.get("codec"), "libx264"),
                    "-preset", "fast",
                    "-c:a", "copy",
                    sub_output,
                ]
                job.command = (job.command or "") + " && " + " ".join(sub_cmd)
                sub_result = subprocess.run(sub_cmd, capture_output=True, text=True, timeout=600)
                if sub_result.returncode != 0:
                    job.status = "failed"
                    job.error = sub_result.stderr[-800:]
                    return
                video_output_path = sub_output

            if output_format not in ("mp3", "wav") and audio_segments:
                filter_parts = []
                mix_inputs = []
                input_args = []

                if _has_audio_stream(video_output_path):
                    filter_parts.append("[0:a]aresample=48000[basea]")
                    mix_inputs.append("[basea]")

                for seg in audio_segments:
                    media_path = seg.get("mediaPath")
                    duration = float(seg.get("sourceOut", 0)) - float(seg.get("sourceIn", 0))
                    if not media_path or duration <= 0:
                        continue

                    input_index = len(input_args) // 2 + 1
                    input_args.extend(["-i", media_path])
                    volume = max(0.0, min(2.0, float(seg.get("volume", 1.0))))
                    delay_ms = max(0, int(round(float(seg.get("timelineIn", 0)) * 1000)))
                    label = f"a{input_index}"
                    filter_parts.append(
                        f"[{input_index}:a]atrim=start={seg.get('sourceIn', 0)}:end={seg.get('sourceOut', 0)},"
                        f"asetpts=PTS-STARTPTS,volume={volume},adelay={delay_ms}|{delay_ms}[{label}]"
                    )
                    mix_inputs.append(f"[{label}]")

                if mix_inputs:
                    filter_parts.append(
                        f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=longest:dropout_transition=0[mixa]"
                    )
                    mix_cmd = [
                        "ffmpeg", "-y",
                        "-i", video_output_path,
                        *input_args,
                        "-filter_complex", ";".join(filter_parts),
                        "-map", "0:v:0",
                        "-map", "[mixa]",
                        "-c:v", "copy",
                        "-c:a", "aac", "-b:a", "192k",
                        "-shortest",
                        output_path,
                    ]
                    job.command = job.command + " && " + " ".join(mix_cmd)
                    mix_result = subprocess.run(mix_cmd, capture_output=True, text=True, timeout=600)
                    if mix_result.returncode != 0:
                        job.status = "failed"
                        job.error = mix_result.stderr[-800:]
                        return
                else:
                    os.replace(video_output_path, output_path)

        job.progress = 100
        job.status = "success"
        job.output_path = output_path

    except subprocess.TimeoutExpired:
        job.status = "failed"
        job.error = "导出超时"
    except Exception as e:
        job.status = "failed"
        job.error = str(e)


def detect_silence(file_path: str, threshold_db: float = -30, min_duration: float = 0.5) -> List[Dict[str, float]]:
    """使用FFmpeg silencedetect检测音频中的静音段。

    Returns:
        静音段列表 [{start: float, end: float}, ...]
    """
    cmd = [
        'ffmpeg', '-i', file_path,
        '-af', f'silencedetect=noise={threshold_db}dB:d={min_duration}',
        '-f', 'null', '-'
    ]

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)

    silences = []
    current_start = None

    for line in result.stderr.split('\n'):
        start_match = re.search(r'silence_start:\s*([\d.]+)', line)
        if start_match:
            current_start = float(start_match.group(1))

        end_match = re.search(r'silence_end:\s*([\d.]+)', line)
        if end_match and current_start is not None:
            end = float(end_match.group(1))
            silences.append({'start': current_start, 'end': end})
            current_start = None

    return silences


def detect_scenes(
    file_path: str,
    threshold: float = 0.3,
    min_duration: float = 0.5
) -> list[dict]:
    """使用FFmpeg scene filter检测分镜点

    Args:
        file_path: 视频文件路径
        threshold: scene检测阈值（0-1，越小越敏感）
        min_duration: 最小分镜时长（秒）

    Returns:
        分镜点列表，每个包含time和confidence
    """
    cmd = [
        'ffmpeg',
        '-i', file_path,
        '-filter:v', f"select='gt(scene,{threshold})',showinfo",
        '-f', 'null',
        '-'
    ]

    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=300
        )

        scenes = []
        for line in result.stderr.split('\n'):
            match = re.search(r'pts_time:(\d+\.?\d*)', line)
            if match:
                time = float(match.group(1))

                if scenes and (time - scenes[-1]['time']) < min_duration:
                    continue

                scenes.append({
                    'time': time,
                    'confidence': 0.9,
                    'type': 'cut'
                })

        return scenes

    except subprocess.TimeoutExpired:
        raise Exception('分镜检测超时，请尝试降低灵敏度')
    except Exception as e:
        raise Exception(f'分镜检测失败: {str(e)}')


def analyze_video_style(file_path: str) -> dict:
    """
    分析视频的剪辑风格

    Args:
        file_path: 视频文件路径

    Returns:
        风格参数字典
    """
    try:
        # 分析节奏（使用scene detection获取片段时长）
        scenes = detect_scenes(file_path, threshold=0.3, min_duration=0.5)

        # 计算节奏参数
        if len(scenes) > 1:
            clip_durations = []
            for i in range(len(scenes) - 1):
                clip_durations.append(scenes[i+1]['time'] - scenes[i]['time'])

            avg_duration = sum(clip_durations) / len(clip_durations)
            variance = sum((d - avg_duration) ** 2 for d in clip_durations) / len(clip_durations)
            cut_frequency = len(scenes) / (scenes[-1]['time'] / 60) if scenes[-1]['time'] > 0 else 0
        else:
            avg_duration = 0
            variance = 0
            cut_frequency = 0

        # 分析颜色（使用FFmpeg提取颜色信息）
        cmd = [
            'ffmpeg',
            '-i', file_path,
            '-vf', 'select=eq(n\\,0),signalstats',
            '-vframes', '1',
            '-f', 'null',
            '-'
        ]

        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)

        # 解析颜色参数（简化版本）
        brightness = 0.0
        contrast = 1.0
        saturation = 1.0
        hue = 0

        # 从输出中提取颜色信息
        for line in result.stderr.split('\n'):
            if 'YAVG' in line:
                match = re.search(r'YAVG:(\d+\.?\d*)', line)
                if match:
                    brightness = (float(match.group(1)) - 128) / 128
            if 'YMIN' in line and 'YMAX' in line:
                ymin_match = re.search(r'YMIN:(\d+)', line)
                ymax_match = re.search(r'YMAX:(\d+)', line)
                if ymin_match and ymax_match:
                    ymin = int(ymin_match.group(1))
                    ymax = int(ymax_match.group(1))
                    contrast = (ymax - ymin) / 255

        return {
            'rhythm': {
                'averageClipDuration': avg_duration,
                'clipDurationVariance': variance,
                'cutFrequency': cut_frequency,
            },
            'transitions': [
                {'type': 'cut', 'duration': 0}
            ],
            'color': {
                'brightness': brightness,
                'contrast': contrast,
                'saturation': saturation,
                'hue': hue,
            }
        }

    except Exception as e:
        raise Exception(f'视频分析失败: {str(e)}')
