import subprocess
import os
import tempfile
import numpy as np
from typing import List, Dict


def detect_beats(audio_path: str, sensitivity: float = 0.5) -> dict:
    """Detect beats in an audio file using librosa.

    Args:
        audio_path: Path to audio file
        sensitivity: Beat detection sensitivity (0-1, higher = more beats)

    Returns:
        Dict with bpm, beat_count, beats (list of timestamps in seconds),
        duration, and energy_curve
    """
    import librosa

    tmp_wav = None
    try:
        # Convert to 16kHz mono WAV via FFmpeg for consistent analysis
        tmp_fd, tmp_wav = tempfile.mkstemp(suffix=".wav")
        os.close(tmp_fd)

        cmd = [
            "ffmpeg", "-y", "-i", audio_path,
            "-ar", "16000", "-ac", "1",
            "-acodec", "pcm_s16le",
            tmp_wav,
        ]
        subprocess.run(cmd, capture_output=True, text=True, timeout=60)

        # Load audio
        y, sr = librosa.load(tmp_wav, sr=16000, mono=True)
        duration = librosa.get_duration(y=y, sr=sr)

        # Adjust hop_length based on sensitivity (smaller = more beats)
        hop_length = int(256 + (1.0 - sensitivity) * 256)

        # Detect tempo and beats
        tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, hop_length=hop_length)
        bpm = float(tempo) if np.isscalar(tempo) else float(tempo[0])
        beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop_length)
        beats = [float(t) for t in beat_times]
        beat_count = len(beats)

        # Compute energy curve
        energy_curve = _compute_energy_curve(y, sr)

        return {
            "bpm": round(bpm, 1),
            "beat_count": beat_count,
            "beats": [round(b, 3) for b in beats],
            "duration": round(duration, 3),
            "energy_curve": energy_curve,
        }

    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def adapt_bgm(bgm_path: str, target_duration: float) -> dict:
    """Analyze BGM and provide adaptation parameters for a target duration.

    Args:
        bgm_path: Path to BGM audio file
        target_duration: Desired output duration in seconds

    Returns:
        Dict with bpm, duration, trim_points, fade_in, fade_out,
        recommended_volume, beat_density, beats
    """
    beat_info = detect_beats(bgm_path)
    bpm = beat_info["bpm"]
    duration = beat_info["duration"]
    beats = beat_info["beats"]
    energy_curve = beat_info["energy_curve"]

    # Find trim points based on energy and beat alignment
    trim_points = _find_trim_points(energy_curve, target_duration, beats)

    # Calculate fade based on BPM (faster BPM = shorter fade)
    beat_period = 60.0 / bpm if bpm > 0 else 0.5
    fade_in = round(min(2.0, max(0.3, beat_period * 2)), 2)
    fade_out = round(min(3.0, max(0.5, beat_period * 4)), 2)

    # Recommended volume based on BPM
    if bpm > 140:
        recommended_volume = 0.25
    elif bpm >= 100:
        recommended_volume = 0.3
    else:
        recommended_volume = 0.35

    # Beat density = beats per second
    beat_density = round(len(beats) / duration, 2) if duration > 0 else 0

    return {
        "bpm": bpm,
        "duration": round(duration, 3),
        "trim_points": trim_points,
        "fade_in": fade_in,
        "fade_out": fade_out,
        "recommended_volume": recommended_volume,
        "beat_density": beat_density,
        "beats": [round(b, 3) for b in beats],
    }


def _compute_energy_curve(y: np.ndarray, sr: int, window_sec: float = 0.5) -> List[Dict[str, float]]:
    """Compute energy curve from audio samples.

    Args:
        y: Audio samples (numpy array)
        sr: Sample rate
        window_sec: Window size in seconds for energy calculation

    Returns:
        List of {time, energy} dicts
    """
    import librosa

    # Compute RMS energy
    frame_length = int(window_sec * sr)
    hop_length = frame_length // 2
    rms = librosa.feature.rms(y=y, frame_length=frame_length, hop_length=hop_length)[0]
    times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop_length)

    # Normalize
    max_energy = float(np.max(rms)) if len(rms) > 0 else 1.0
    if max_energy == 0:
        max_energy = 1.0

    curve = []
    for t, e in zip(times, rms):
        curve.append({"time": round(float(t), 3), "energy": round(float(e / max_energy), 4)})

    return curve


def _find_trim_points(
    energy_curve: List[Dict[str, float]],
    target_duration: float,
    beats: List[float],
) -> List[Dict[str, float]]:
    """Find optimal trim points in low-energy regions aligned to beats.

    Args:
        energy_curve: List of {time, energy} dicts
        target_duration: Desired output duration in seconds
        beats: List of beat timestamps in seconds

    Returns:
        List of {start, end} trim segments
    """
    if not energy_curve or target_duration <= 0:
        return []

    total_duration = energy_curve[-1]["time"] if energy_curve else 0
    if total_duration <= target_duration:
        # Audio is shorter than target, return full range
        return [{"start": 0, "end": round(total_duration, 3)}]

    # Score each point by: proximity to low energy + proximity to a beat
    best_start = 0
    best_score = float("inf")

    beats_set = set()
    for b in beats:
        # Round to nearest 0.5s for matching
        beats_set.add(round(b * 2) / 2)

    for point in energy_curve:
        t = point["time"]
        end_t = t + target_duration
        if end_t > total_duration:
            break

        # Find energy at start and end regions
        start_energy = point["energy"]

        # Find the closest energy point to end_t
        end_energy = 1.0
        for ep in energy_curve:
            if abs(ep["time"] - end_t) < 0.5:
                end_energy = ep["energy"]
                break

        # Check beat alignment (penalty for not being near a beat)
        near_beat_penalty = 0
        if beats_set:
            min_dist = min(abs(t - b) for b in beats_set)
            near_beat_penalty = min_dist * 0.5

        # Lower score is better (low energy + beat aligned)
        score = start_energy + end_energy + near_beat_penalty

        if score < best_score:
            best_score = score
            best_start = t

    best_end = min(best_start + target_duration, total_duration)

    return [{"start": round(best_start, 3), "end": round(best_end, 3)}]
