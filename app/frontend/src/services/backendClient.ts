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
    const res = await fetch(`${BASE_URL}/api/transcribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ audioPath, whisperServiceUrl: '' }),
    });
    if (!res.ok) throw new Error(`Mock transcribe failed: ${res.statusText}`);
    const data = await res.json();
    return { ...data, source: 'mock' };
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
