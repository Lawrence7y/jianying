"""
AI 剪辑工作台 — Python 后端服务
Phase V0.1: 媒体信息、转写、FFmpeg 导出
"""

import asyncio
import subprocess
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from typing import Optional
import uvicorn

from services.media_info_service import get_media_info, extract_thumbnail
from services.transcribe_service import extract_audio, transcribe_audio, transcribe_local
from services.ffmpeg_service import create_export_job, run_export, get_job_status, detect_silence, detect_scenes, analyze_video_style
from services.keyframe_service import extract_keyframes
from services.beat_service import detect_beats, adapt_bgm

app = FastAPI(title="AI Edit Backend", version="0.3.1")
executor = ThreadPoolExecutor(max_workers=2)


class HealthResponse(BaseModel):
    status: str
    version: str


class MediaInfoRequest(BaseModel):
    path: str


class TranscribeRequest(BaseModel):
    audioPath: str
    language: Optional[str] = None
    whisperServiceUrl: Optional[str] = "http://127.0.0.1:8000"


class TranscribeLocalRequest(BaseModel):
    audioPath: str
    language: Optional[str] = None
    modelSize: Optional[str] = "base"
    pythonPath: str = "python"


class ExportStartRequest(BaseModel):
    plan: dict


class SilenceDetectRequest(BaseModel):
    file_path: str
    threshold_db: float = -30
    min_duration: float = 0.5


class SceneDetectRequest(BaseModel):
    file_path: str
    threshold: float = 0.3
    min_duration: float = 0.5


class AnalyzeStyleRequest(BaseModel):
    file_path: str


class ThumbnailRequest(BaseModel):
    path: str
    time: Optional[float] = 0.0
    width: Optional[int] = 160
    height: Optional[int] = 90


class KeyframeRequest(BaseModel):
    path: str
    max_frames: int = 8


class BeatDetectRequest(BaseModel):
    audio_path: str
    sensitivity: float = 0.5


class BgmAdaptRequest(BaseModel):
    bgm_path: str
    target_duration: float


@app.get("/health", response_model=HealthResponse)
def health_check():
    return HealthResponse(status="ok", version="0.3.1")


@app.post("/api/media/info")
def media_info(req: MediaInfoRequest):
    return get_media_info(req.path)


@app.post("/api/transcribe")
def transcribe(req: TranscribeRequest):
    result = transcribe_audio(req.audioPath, req.whisperServiceUrl, req.language)
    return result


@app.post("/api/export/ffmpeg")
def start_export(req: ExportStartRequest):
    job = create_export_job(req.plan)
    executor.submit(run_export, job.id, req.plan)
    return {"jobId": job.id, "status": "queued"}


@app.get("/api/export/ffmpeg/{job_id}")
def check_export(job_id: str):
    status = get_job_status(job_id)
    if status is None:
        return {"error": "Job not found"}
    return status


@app.post("/api/transcribe/local")
def transcribe_local_endpoint(req: TranscribeLocalRequest):
    result = transcribe_local(req.audioPath, req.pythonPath, req.modelSize, req.language)
    if "error" in result:
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=200, content=result)
    return result


@app.post("/api/media/thumbnail")
def thumbnail(req: ThumbnailRequest):
    data = extract_thumbnail(req.path, req.time, req.width, req.height)
    if data is None:
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=404, content={"error": "Thumbnail extraction failed"})
    from fastapi.responses import Response
    return Response(content=data, media_type="image/jpeg")


@app.post("/api/media/keyframes")
async def media_keyframes(req: KeyframeRequest):
    try:
        result = extract_keyframes(req.path, req.max_frames)
        return result
    except Exception as e:
        from fastapi.responses import JSONResponse
        return JSONResponse(status_code=400, content={"error": str(e)})


@app.post("/silence-detect")
async def silence_detect(request: SilenceDetectRequest):
    try:
        silences = detect_silence(
            request.file_path,
            request.threshold_db,
            request.min_duration
        )
        return {"success": True, "silences": silences}
    except FileNotFoundError:
        return {"success": False, "error": "文件不存在"}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "分析超时"}
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/scene-detect")
async def scene_detect(request: SceneDetectRequest):
    """分镜检测API"""
    try:
        scenes = detect_scenes(
            request.file_path,
            request.threshold,
            request.min_duration
        )
        return {"success": True, "scenes": scenes, "count": len(scenes)}
    except FileNotFoundError:
        return {"success": False, "error": "文件不存在"}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "检测超时"}
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/analyze-style")
async def analyze_style(request: AnalyzeStyleRequest):
    """视频风格分析API"""
    try:
        style = analyze_video_style(request.file_path)
        return {"success": True, "style": style}
    except FileNotFoundError:
        return {"success": False, "error": "文件不存在"}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "分析超时"}
    except Exception as e:
        return {"success": False, "error": str(e)}


@app.post("/api/beat-detect")
async def beat_detect(req: BeatDetectRequest):
    try:
        result = detect_beats(req.audio_path, req.sensitivity)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


@app.post("/api/bgm-adapt")
async def bgm_adapt(req: BgmAdaptRequest):
    try:
        result = adapt_bgm(req.bgm_path, req.target_duration)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=8910)
