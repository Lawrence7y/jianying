const BACKEND_URL = 'http://127.0.0.1:8910';

export interface BeatDetectionResult {
  bpm: number;
  beat_count: number;
  beats: number[];
  duration: number;
  energy_curve: Array<{ time: number; energy: number }>;
}

export interface BgmAdaptResult {
  bpm: number;
  duration: number;
  trim_points: Array<{ start: number; end: number; score: number }>;
  fade_in: number;
  fade_out: number;
  recommended_volume: number;
  beat_density: 'high' | 'medium' | 'low';
  beats: number[];
}

export type TransitionType = 'cut' | 'fade' | 'dissolve' | 'wipe' | 'zoom';

export async function detectBeats(audioPath: string, sensitivity = 0.5): Promise<BeatDetectionResult> {
  const resp = await fetch(`${BACKEND_URL}/api/beat-detect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_path: audioPath, sensitivity }),
  });
  if (!resp.ok) throw new Error(`Beat detection failed: ${resp.statusText}`);
  return resp.json();
}

export async function adaptBgm(bgmPath: string, targetDuration: number): Promise<BgmAdaptResult> {
  const resp = await fetch(`${BACKEND_URL}/api/bgm-adapt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bgm_path: bgmPath, target_duration: targetDuration }),
  });
  if (!resp.ok) throw new Error(`BGM adaptation failed: ${resp.statusText}`);
  return resp.json();
}

export function selectTransition(
  clipA: { mediaId: string; timelineIn: number; timelineOut: number },
  clipB: { mediaId: string; timelineIn: number; timelineOut: number },
  beatDensity: 'high' | 'medium' | 'low'
): TransitionType {
  if (beatDensity === 'high') return 'cut';
  const duration = clipA.timelineOut - clipA.timelineIn;
  if (duration < 2) return 'cut';
  if (clipA.mediaId !== clipB.mediaId) return 'fade';
  return 'dissolve';
}
