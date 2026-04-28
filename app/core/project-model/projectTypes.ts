import type { Timeline } from '../timeline-model/types';
import type { ProjectTask } from '../task-model/types';
import type { DependencyCheckResult } from './dependencyTypes';

export const SCHEMA_VERSION = '1.1.0';

// ─── Project Metadata ───────────────────────────────────────────────

export interface ProjectMeta {
  id: string;
  name: string;
  description?: string;
  rootPath: string;
  projectFilePath: string;
  width: number;
  height: number;
  fps: number;
  defaultLanguage: string;
  thumbnail?: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
}

// ─── Media Asset ────────────────────────────────────────────────────

export type MediaType = 'video' | 'audio' | 'image' | 'subtitle';

export interface MediaAsset {
  id: string;
  type: MediaType;
  name: string;
  path: string;
  originalPath: string;
  relativePath?: string;
  fileHash?: string;
  fingerprint: string;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  sampleRate?: number;
  channels?: number;
  format?: string;
  codec?: string;
  sizeBytes: number;
  importedAt: string;
  lastCheckedAt?: string;
  missing?: boolean;
  isMock?: boolean;
  cache?: MediaCacheRef;
  metadata?: Record<string, unknown>;
}

export interface MediaCacheRef {
  thumbnailPath?: string;
  waveformPath?: string;
  proxyPath?: string;
}

// ─── Transcript ─────────────────────────────────────────────────────

export interface TranscriptDocument {
  id: string;
  mediaId: string;
  language: string;
  model: string;
  status: 'pending' | 'processing' | 'done' | 'failed';
  segments: TranscriptSegment[];
  sourceAudioPath?: string;
  processFileRefs?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speakerId?: string;
  words?: TranscriptWord[];
}

export interface TranscriptWord {
  id: string;
  start: number;
  end: number;
  text: string;
  confidence?: number;
}

// ─── Settings Snapshot ──────────────────────────────────────────────

export interface ProjectSettingsSnapshot {
  general: {
    autoSave: boolean;
    cachePath: string;
    processFilesEnabled: boolean;
    processFilesPathMode: 'follow_project_cache' | 'custom';
    processFilesPath: string;
  };
  ai: {
    providerId: string;
    modelName: string;
    baseUrl?: string;
    useLocalModel: boolean;
  };
  transcription: {
    languageMode: 'auto' | 'specific';
    language?: string;
    wordTimestamp: boolean;
    sentenceTimestamp: boolean;
    glossaryPath?: string;
    model: string;
  };
  export: {
    defaultFormat: string;
    defaultResolution: string;
    outputPath: string;
    attachJianyingDraft: boolean;
    attachCliSkillPackage: boolean;
    autoOpenJianyingAfterExport?: boolean;        // 新增
    jianyingConflictPolicy?: 'overwrite' | 'rename' | 'ask'; // 新增
  };
}

// ─── AI Project State ───────────────────────────────────────────────

export interface AiProjectState {
  conversations: AiConversation[];
  commandHistory: AiCommandRecord[];
  analysisResults: AiAnalysisResult[];
}

export interface AiConversation {
  id: string;
  title: string;
  messages: AiMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  commandIds?: string[];
  createdAt: string;
}

export interface AiCommandRecord {
  id: string;
  conversationId?: string;
  command: unknown;
  status: 'proposed' | 'confirmed' | 'executed' | 'rejected' | 'failed';
  patchId?: string;
  reason?: string;
  createdAt: string;
  executedAt?: string;
}

export interface AiAnalysisResult {
  id: string;
  type: string;
  mediaId?: string;
  result: unknown;
  createdAt: string;
}

// ─── Cache State ────────────────────────────────────────────────────

export interface CacheState {
  rootPath: string;
  thumbnailsPath: string;
  waveformPath: string;
  proxyPath: string;
  transcriptPath: string;
  aiResultsPath: string;
  processFilesPath: string;
  maxSizeGB: number;
  cleanupPolicy: 'keep_7_days_after_export' | 'keep_30_days' | 'manual' | 'on_project_close';
  lastCleanupAt?: string;
  files: CacheFileRef[];
}

export interface CacheFileRef {
  id: string;
  type: 'thumbnail' | 'waveform' | 'proxy' | 'transcript' | 'ai_result' | 'process_file';
  path: string;
  sizeBytes: number;
  relatedMediaId?: string;
  relatedTaskId?: string;
  createdAt: string;
}

// ─── Export Record ──────────────────────────────────────────────────

export type ExportTarget = 'final_video' | 'jianying_draft' | 'audio_only' | 'subtitle_only' | 'cli_skill_package' | 'batch';

export interface ExportRecord {
  id: string;
  target: ExportTarget;
  status: 'queued' | 'running' | 'success' | 'failed' | 'cancelled';
  outputPath: string;
  settings: ExportSettingsSnapshot;
  timelineVersion: number;
  startedAt?: string;
  finishedAt?: string;
  error?: ExportError;
  logs?: string[];
}

export interface ExportSettingsSnapshot {
  format: string;
  resolution: string;
  fps: number;
  codec: string;
  bitrate?: string;
  audioSampleRate?: number;
  audioBitrate?: string;
}

export interface ExportError {
  code: string;
  message: string;
  details?: string;
}

// ─── Integration Snapshot ───────────────────────────────────────────

export interface IntegrationSnapshot {
  ffmpegPath?: string;
  jianyingPath?: string;
  pythonPath?: string;
  cliSkillPath?: string;
  whisperServiceUrl?: string;
  dependencyChecks: DependencyCheckResult[];
  detectedVersions: Record<string, string>;
  lastDependencyCheckAt?: string;
}

// ─── Top-Level Project File ─────────────────────────────────────────

export interface AieditProjectFile {
  schemaVersion: string;
  appVersion: string;
  project: ProjectMeta;
  settingsSnapshot: ProjectSettingsSnapshot;
  media: MediaAsset[];
  transcripts: TranscriptDocument[];
  timeline: Timeline;
  ai: AiProjectState;
  tasks: ProjectTask[];
  exports: ExportRecord[];
  cache: CacheState;
  integrations: IntegrationSnapshot;
  createdAt: string;
  updatedAt: string;
}

// ─── V0.7 Multi-Media Selection ─────────────────────────────────────

export interface SelectedSegment {
  mediaId: string;
  transcriptId: string;
  segmentId: string;
  text: string;
  start: number;
  end: number;
  orderIndex?: number;
}

export function getSelectedSegmentKey(s: SelectedSegment): string {
  return `${s.mediaId}:${s.transcriptId}:${s.segmentId}`;
}
