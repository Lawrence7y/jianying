import subprocess
import os
import tempfile
import json
import httpx
from typing import Optional


def extract_audio(video_path: str, output_dir: str) -> str:
    """Extract audio from video as 16kHz mono WAV for transcription."""
    audio_path = os.path.join(output_dir, "extracted_audio.wav")
    cmd = [
        "ffmpeg", "-y", "-i", video_path,
        "-vn", "-acodec", "pcm_s16le", "-ar", "16000", "-ac", "1",
        audio_path
    ]
    subprocess.run(cmd, capture_output=True, text=True, timeout=120)
    return audio_path


def transcribe_audio(
    audio_path: str,
    whisper_service_url: str = "http://127.0.0.1:8000",
    language: Optional[str] = None,
) -> dict:
    """
    Call Whisper HTTP service to transcribe audio.
    Returns list of segments with word-level timestamps.
    """
    with open(audio_path, "rb") as f:
        files = {"audio_file": f}
        params = {"response_format": "verbose_json"}
        if language:
            params["language"] = language
        try:
            response = httpx.post(
                f"{whisper_service_url}/v1/audio/transcriptions",
                files=files,
                data=params,
                timeout=300,
            )
            if response.status_code != 200:
                return _mock_transcript()
            data = response.json()
            return _parse_whisper_result(data)
        except (httpx.ConnectError, httpx.TimeoutException):
            return _mock_transcript()


def _parse_whisper_result(data: dict) -> dict:
    segments = data.get("segments", [])
    result_segments = []
    seg_counter = 0
    word_counter = 0

    for seg in segments:
        seg_counter += 1
        words = []
        for w in seg.get("words", []):
            word_counter += 1
            words.append({
                "id": f"w_{word_counter:04d}",
                "start": w.get("start", 0),
                "end": w.get("end", 0),
                "text": w.get("word", "").strip(),
                "confidence": w.get("probability", 0),
            })
        result_segments.append({
            "id": f"seg_{seg_counter:04d}",
            "start": seg.get("start", 0),
            "end": seg.get("end", 0),
            "text": seg.get("text", "").strip(),
            "words": words,
        })

    return {"segments": result_segments}


def _mock_transcript() -> dict:
    """Return mock transcript for demo when Whisper service is unavailable."""
    return {
        "segments": [
            {
                "id": "seg_0001",
                "start": 0.0,
                "end": 4.5,
                "text": "这是一个演示转写结果，实际使用时请配置Whisper服务地址。",
                "words": [
                    {"id": "w_0001", "start": 0.0, "end": 0.3, "text": "这是", "confidence": 0.9},
                    {"id": "w_0002", "start": 0.3, "end": 0.8, "text": "一个", "confidence": 0.95},
                    {"id": "w_0003", "start": 0.8, "end": 1.2, "text": "演示", "confidence": 0.93},
                ],
            }
        ]
    }


def transcribe_local(
    audio_path: str,
    python_path: str = "python",
    model_size: str = "base",
    language = None,
) -> dict:
    """
    Run faster-whisper locally using the specified Python interpreter.
    Writes a temporary script, executes it, parses the JSON output.
    """

    script = f'''
import sys, json
try:
    from faster_whisper import WhisperModel
    model = WhisperModel("{model_size}", device="cpu", compute_type="int8")
    segments, info = model.transcribe(r"{audio_path}", language={repr(language) if language else 'None'}, word_timestamps=True)
    result = []
    for i, seg in enumerate(segments):
        words = []
        if seg.words:
            for j, w in enumerate(seg.words):
                words.append({{
                    "id": f"w_{{i:04d}}_{{j:04d}}",
                    "start": round(w.start, 3),
                    "end": round(w.end, 3),
                    "text": w.word.strip(),
                    "confidence": round(w.probability, 3),
                }})
        result.append({{
            "id": f"seg_{{i:04d}}",
            "start": round(seg.start, 3),
            "end": round(seg.end, 3),
            "text": seg.text.strip(),
            "words": words,
        }})
    print(json.dumps({{"segments": result}}))
except Exception as e:
    print(json.dumps({{"error": str(e)}}))
    sys.exit(1)
'''

    with tempfile.NamedTemporaryFile(mode='w', suffix='.py', delete=False, encoding='utf-8') as f:
        f.write(script)
        tmp_path = f.name

    try:
        r = subprocess.run(
            [python_path, tmp_path],
            capture_output=True, text=True, timeout=300,
        )
        out = r.stdout.strip()
        if r.returncode != 0:
            try:
                err_data = json.loads(out)
                return {"error": err_data.get("error", (r.stderr or '')[:200])}
            except:
                return {"error": (r.stderr or '')[:200] or "faster-whisper 执行失败"}

        return json.loads(out)
    except subprocess.TimeoutExpired:
        return {"error": "faster-whisper 转写超时 (5min)"}
    except Exception as e:
        return {"error": str(e)}
    finally:
        try:
            os.unlink(tmp_path)
        except:
            pass
