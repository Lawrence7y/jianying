const BASE_URL = 'http://127.0.0.1:8910';

export interface BackendMediaInfo {
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  sampleRate?: number;
  channels?: number;
  format?: string;
  codec?: string;
  sizeBytes: number;
}

export interface BackendTranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  words?: Array<{
    id: string;
    start: number;
    end: number;
    text: string;
    confidence?: number;
  }>;
}

export interface BackendExportJobStatus {
  status: string;
  progress: number;
  outputPath?: string;
  error?: string;
}

export async function getMediaInfo(filePath: string): Promise<BackendMediaInfo> {
  const res = await fetch(`${BASE_URL}/api/media/info`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath }),
  });
  if (!res.ok) throw new Error(`Media info failed: ${res.statusText}`);
  return res.json();
}

export type TranscriptionProvider = 'mock' | 'local-faster-whisper' | 'remote-whisper-api';

export interface TranscribeOptions {
  language?: string;
  whisperServiceUrl?: string;
  provider?: TranscriptionProvider;
  pythonPath?: string;
  modelSize?: string;
  /** Source video duration (seconds), used by mock to generate proportional segments */
  sourceDuration?: number;
  /** Source file path or name, used by mock to seed varied content */
  sourcePath?: string;
}

// ─── Dynamic mock transcript generator ────────────────────────────

const MOCK_TOPICS = [
  { keywords: ['产品', '功能', '设计', '用户', '体验'], template: '今天我们来介绍{s}这款产品的{k}。{s}的核心价值在于高效和易用。用户可以在几分钟内完成{k}相关的操作。' },
  { keywords: ['项目', '开发', '代码', '测试', '部署'], template: '关于{s}的开发进度，{k}部分已经完成。接下来我们需要重点关注测试和部署环节。整个项目预计在月底前完成{m}。' },
  { keywords: ['市场', '销售', '客户', '数据', '分析'], template: '根据最新的{k}数据，{s}在市场的表现超出预期。客户的反馈主要集中在{m}方面，我们需要尽快优化。' },
  { keywords: ['团队', '会议', '计划', '目标', '进度'], template: '本周团队的重点是{k}相关的工作。{s}需要大家配合完成，预计周五前会有初步结果。{m}是下一步的关键。' },
  { keywords: ['技术', '方案', '架构', '性能', '优化'], template: '针对{s}的技术方案，我们经过{k}后决定采用新的架构。这样可以大幅提升性能，尤其在{m}场景下效果显著。' },
];

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) { hash = ((hash << 5) - hash) + str.charCodeAt(i); hash |= 0; }
  return Math.abs(hash);
}

function pickFromSeed<T>(arr: T[], seed: number): T {
  return arr[seed % arr.length];
}

function shuffleSeed<T>(arr: T[], seed: number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = (seed + i * 17) % (i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function generateMockSegments(sourcePath: string, totalDuration: number): BackendTranscriptSegment[] {
  const seed = simpleHash(sourcePath || `${Date.now()}`);
  const topic = pickFromSeed(MOCK_TOPICS, seed);
  const keywords = shuffleSeed(topic.keywords, seed);
  const template = topic.template;

  const effectiveDuration = totalDuration > 0 ? Math.max(3, totalDuration * (0.6 + (seed % 26) * 0.01)) : 10;
  const minSegDuration = 1.5;
  const maxSegDuration = 5.0;
  const avgGap = Math.max(0.2, effectiveDuration * 0.05);
  const segments: BackendTranscriptSegment[] = [];

  const fillTemplate = (tmpl: string, idx: number): string => {
    return tmpl
      .replace(/\{s\}/g, keywords[idx % keywords.length])
      .replace(/\{k\}/g, keywords[(idx + 1) % keywords.length])
      .replace(/\{m\}/g, keywords[(idx + 2) % keywords.length]);
  };

  const rawSentences = template.split(/[。！？]/).filter(s => s.trim());
  const sentences = shuffleSeed(rawSentences, seed + 3);

  let cursor = 0;
  let segIdx = 0;
  while (cursor < effectiveDuration) {
    const segLen = Math.min(maxSegDuration, Math.max(minSegDuration, effectiveDuration - cursor - avgGap));
    const end = Math.min(cursor + segLen, effectiveDuration);
    if (end <= cursor) break;

    const textIdx = segIdx % sentences.length;
    const text = fillTemplate(sentences[textIdx], segIdx);

    const words: BackendTranscriptSegment['words'] = [];
    const chars = text.replace(/[，。！？\s]/g, '');
    const charDuration = (end - cursor) / Math.max(chars.length, 1);
    let wCursor = cursor;
    let wIdx = 0;
    for (let i = 0; i < chars.length; i += (1 + (seed + i) % 3)) {
      const chunk = chars.slice(i, Math.min(i + 3, chars.length));
      if (!chunk) break;
      const wStart = wCursor;
      const wEnd = wCursor + charDuration * chunk.length;
      words.push({
        id: `w_${String(segIdx + 1).padStart(4, '0')}_${String(wIdx).padStart(3, '0')}`,
        start: wStart,
        end: wEnd,
        text: chunk,
        confidence: 0.78 + ((seed + i) % 20) * 0.01,
      });
      wIdx++;
      wCursor = wEnd;
    }

    segments.push({
      id: `seg_${String(segIdx + 1).padStart(4, '0')}`,
      start: cursor,
      end,
      text,
      words,
    });

    cursor = end + avgGap * (0.5 + (seed + segIdx) % 5 * 0.1);
    segIdx++;
  }

  if (segments.length <= 1) {
    segments.push({
      id: `seg_${String(segIdx + 1).padStart(4, '0')}`,
      start: effectiveDuration - 3,
      end: effectiveDuration,
      text: '以上是本段内容的概括总结。',
      words: [
        { id: `w_x_001`, start: effectiveDuration - 3, end: effectiveDuration - 2, text: '以上', confidence: 0.92 },
        { id: `w_x_002`, start: effectiveDuration - 2, end: effectiveDuration - 1, text: '是本段', confidence: 0.94 },
        { id: `w_x_003`, start: effectiveDuration - 1, end: effectiveDuration, text: '内容的概括总结', confidence: 0.90 },
      ],
    });
  }

  return segments;
}

export async function transcribeAudio(
  audioPath: string,
  options?: TranscribeOptions,
): Promise<{ segments: BackendTranscriptSegment[]; source: 'mock' | 'real' }> {
  const provider = options?.provider ?? 'mock';

  if (provider === 'mock') {
    return {
      segments: generateMockSegments(options?.sourcePath ?? '', options?.sourceDuration ?? 0),
      source: 'mock' as const,
    };
  }

  if (provider === 'remote-whisper-api') {
    const url = options?.whisperServiceUrl ?? 'http://127.0.0.1:8000';
    const formData = new FormData();
    const audioBlob = await fetch(`file://${audioPath}`).then((r) => r.blob());
    formData.append('audio_file', audioBlob, 'audio.wav');
    const params = new URLSearchParams({ response_format: 'verbose_json' });
    if (options?.language) params.set('language', options.language);
    const res = await fetch(`${url}/v1/audio/transcriptions?${params}`, {
      method: 'POST', body: formData,
    });
    if (!res.ok) throw new Error(`Remote Whisper failed: ${res.statusText}`);
    const data = await res.json();
    return { ..._parseRemoteResult(data), source: 'real' };
  }

  if (provider === 'local-faster-whisper') {
    const res = await fetch(`${BASE_URL}/api/transcribe/local`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        audioPath,
        language: options?.language,
        pythonPath: options?.pythonPath ?? 'python',
        modelSize: options?.modelSize ?? 'base',
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Local Whisper failed: ${res.statusText}`);
    }
    const data = await res.json();
    if (data.error) {
      throw new Error(data.error);
    }
    return { ...data, source: 'real' };
  }

  throw new Error(`Unknown provider: ${provider}`);
}

function _parseRemoteResult(data: any): { segments: BackendTranscriptSegment[] } {
  const segments = data.segments || [];
  return {
    segments: segments.map((seg: any) => ({
      id: seg.id || `seg_${Math.random().toString(36)}`,
      start: seg.start || 0,
      end: seg.end || 0,
      text: seg.text || '',
      words: (seg.words || []).map((w: any) => ({
        id: w.id || `w_${Math.random().toString(36)}`,
        start: w.start || 0,
        end: w.end || 0,
        text: w.word || w.text || '',
        confidence: w.probability || w.confidence,
      })),
    })),
  };
}

export async function startExport(plan: unknown): Promise<{ jobId: string; status: string }> {
  const res = await fetch(`${BASE_URL}/api/export/ffmpeg`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ plan }),
  });
  if (!res.ok) throw new Error(`Export start failed: ${res.statusText}`);
  return res.json();
}

export async function getExportStatus(jobId: string): Promise<BackendExportJobStatus> {
  const res = await fetch(`${BASE_URL}/api/export/ffmpeg/${jobId}`);
  if (!res.ok) throw new Error(`Export status failed: ${res.statusText}`);
  return res.json();
}

export interface KeyframeResult {
  duration: number;
  frameCount: number;
  frames: Array<{ timestamp: number; index: number; data: string }>;
}

export async function getKeyframes(path: string, maxFrames = 8): Promise<KeyframeResult> {
  const res = await fetch(`${BASE_URL}/api/media/keyframes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, maxFrames }),
  });
  if (!res.ok) throw new Error(`Keyframe extraction failed: ${res.statusText}`);
  return res.json();
}

export async function getThumbnail(filePath: string, time?: number, width?: number, height?: number): Promise<string | null> {
  const res = await fetch(`${BASE_URL}/api/media/thumbnail`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path: filePath, time: time ?? 0, width: width ?? 160, height: height ?? 90 }),
  });
  if (!res.ok) return null;
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
