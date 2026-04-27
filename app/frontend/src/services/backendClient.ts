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
}

export async function transcribeAudio(
  audioPath: string,
  options?: TranscribeOptions,
): Promise<{ segments: BackendTranscriptSegment[]; source: 'mock' | 'real' }> {
  const provider = options?.provider ?? 'mock';

  if (provider === 'mock') {
    return {
      segments: [
        {
          id: 'seg_0001', start: 0.0, end: 3.2,
          text: '这是一个演示转写片段，用于测试时间线功能。',
          words: [
            { id: 'w_0001', start: 0.0, end: 0.5, text: '这是', confidence: 0.92 },
            { id: 'w_0002', start: 0.5, end: 1.0, text: '一个', confidence: 0.95 },
            { id: 'w_0003', start: 1.0, end: 1.5, text: '演示', confidence: 0.88 },
            { id: 'w_0004', start: 1.5, end: 2.0, text: '转写', confidence: 0.91 },
            { id: 'w_0005', start: 2.0, end: 2.5, text: '片段', confidence: 0.90 },
            { id: 'w_0006', start: 2.5, end: 3.2, text: '，用于测试时间线功能。', confidence: 0.87 },
          ],
        },
        {
          id: 'seg_0002', start: 3.5, end: 7.0,
          text: '实际使用时请连接Whisper服务或配置本地转写。',
          words: [
            { id: 'w_0007', start: 3.5, end: 3.8, text: '实际', confidence: 0.93 },
            { id: 'w_0008', start: 3.8, end: 4.2, text: '使用时', confidence: 0.89 },
            { id: 'w_0009', start: 4.2, end: 4.5, text: '请', confidence: 0.96 },
            { id: 'w_0010', start: 4.5, end: 5.0, text: '连接', confidence: 0.91 },
            { id: 'w_0011', start: 5.0, end: 5.5, text: 'Whisper', confidence: 0.78 },
            { id: 'w_0012', start: 5.5, end: 5.8, text: '服务', confidence: 0.94 },
            { id: 'w_0013', start: 5.8, end: 6.2, text: '或', confidence: 0.98 },
            { id: 'w_0014', start: 6.2, end: 6.5, text: '配置', confidence: 0.92 },
            { id: 'w_0015', start: 6.5, end: 7.0, text: '本地转写。', confidence: 0.85 },
          ],
        },
        {
          id: 'seg_0003', start: 7.5, end: 10.8,
          text: '在设置页面可以切换转写提供商和服务地址。',
          words: [
            { id: 'w_0016', start: 7.5, end: 7.8, text: '在', confidence: 0.97 },
            { id: 'w_0017', start: 7.8, end: 8.2, text: '设置', confidence: 0.94 },
            { id: 'w_0018', start: 8.2, end: 8.5, text: '页面', confidence: 0.96 },
            { id: 'w_0019', start: 8.5, end: 8.8, text: '可以', confidence: 0.95 },
            { id: 'w_0020', start: 8.8, end: 9.2, text: '切换', confidence: 0.93 },
            { id: 'w_0021', start: 9.2, end: 9.6, text: '转写', confidence: 0.91 },
            { id: 'w_0022', start: 9.6, end: 10.0, text: '提供商', confidence: 0.89 },
            { id: 'w_0023', start: 10.0, end: 10.3, text: '和', confidence: 0.98 },
            { id: 'w_0024', start: 10.3, end: 10.8, text: '服务地址。', confidence: 0.86 },
          ],
        },
      ],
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
