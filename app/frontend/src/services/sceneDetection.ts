const BASE_URL = 'http://127.0.0.1:8910';

export interface SceneDetectionResult {
  time: number;
  confidence: number;
  type: 'cut' | 'fade' | 'dissolve';
}

export interface SceneDetectionOptions {
  threshold?: number;
  minDuration?: number;
}

export async function detectScenes(
  filePath: string,
  options: SceneDetectionOptions = {},
): Promise<SceneDetectionResult[]> {
  const { threshold = 0.3, minDuration = 0.5 } = options;

  const response = await fetch(`${BASE_URL}/scene-detect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_path: filePath,
      threshold,
      min_duration: minDuration,
    }),
  });

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.error || '分镜检测失败');
  }

  return result.scenes;
}
