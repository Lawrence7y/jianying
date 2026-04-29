const BASE_URL = 'http://127.0.0.1:8910';

export interface StyleProfile {
  rhythm: {
    averageClipDuration: number;
    clipDurationVariance: number;
    cutFrequency: number;
  };
  transitions: {
    type: 'cut' | 'fade' | 'dissolve';
    duration: number;
  }[];
  color: {
    brightness: number;
    contrast: number;
    saturation: number;
    hue: number;
  };
}

export interface StyleTransferOptions {
  adjustDuration?: boolean;
  addTransitions?: boolean;
  applyColor?: boolean;
}

export async function analyzeVideoStyle(
  filePath: string,
): Promise<StyleProfile> {
  const response = await fetch(`${BASE_URL}/analyze-style`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_path: filePath,
    }),
  });

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.error || '风格分析失败');
  }

  return result.style;
}
