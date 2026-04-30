import type { Timeline } from '../timeline-model/types';
import type { MediaAsset } from '../project-model/projectTypes';
import type { TranscriptDocument } from '../project-model/projectTypes';
import type { ProjectSettingsSnapshot } from '../project-model/projectTypes';
import type { SelectedSegment } from '../project-model/projectTypes';

// ─── Envelope ───────────────────────────────────────────────────────

export interface AiCommandEnvelope {
  id: string;
  conversationId?: string;
  type: AiCommandType;
  payload: Record<string, unknown>;
  reason?: string;
  confidence?: number;
  requiresConfirmation: boolean;
  dryRun?: boolean;
  createdAt: string;
}

// ─── Command Types ──────────────────────────────────────────────────

export type AiCommandType =
  | 'create_clip_from_transcript'
  | 'create_clips_from_ranges'
  | 'trim_clip'
  | 'split_clip'
  | 'move_clip'
  | 'delete_clip'
  | 'reorder_clips'
  | 'remove_silence'
  | 'remove_filler_words'
  | 'extract_highlights'
  | 'compress_to_duration'
  | 'generate_subtitles'
  | 'generate_title'
  | 'generate_cover_copy'
  | 'export_final_video'
  | 'export_jianying_draft'
  | 'export_audio_only'
  | 'create_export_job'
  | 'beat_sync'
  | 'auto_transition'
  | 'one_click_sync'
  | 'ask_clarification';

// ─── Risk Level ─────────────────────────────────────────────────────

export type AiCommandRiskLevel = 'low' | 'medium' | 'high';

export const COMMAND_RISK_MAP: Record<AiCommandType, AiCommandRiskLevel> = {
  create_clip_from_transcript: 'medium',
  create_clips_from_ranges: 'medium',
  trim_clip: 'medium',
  split_clip: 'medium',
  move_clip: 'medium',
  delete_clip: 'high',
  reorder_clips: 'low',
  remove_silence: 'high',
  remove_filler_words: 'high',
  extract_highlights: 'medium',
  compress_to_duration: 'high',
  generate_subtitles: 'low',
  generate_title: 'low',
  generate_cover_copy: 'low',
  export_final_video: 'high',
  export_jianying_draft: 'high',
  export_audio_only: 'high',
  create_export_job: 'high',
  beat_sync: 'high',
  auto_transition: 'medium',
  one_click_sync: 'high',
  ask_clarification: 'low',
};

// ─── Payloads ───────────────────────────────────────────────────────

export interface CreateClipFromTranscriptPayload {
  mediaId: string;
  transcriptSegmentIds: string[];
  targetTrackId: string;
  subtitleTrackId?: string;
  appendToTimeline: boolean;
  paddingBefore?: number;
  paddingAfter?: number;
}

export interface CreateClipsFromRangesPayload {
  mediaId: string;
  ranges: Array<{ sourceIn: number; sourceOut: number }>;
  targetTrackId: string;
  appendToTimeline: boolean;
}

export interface TrimClipPayload {
  clipId: string;
  sourceIn?: number;
  sourceOut?: number;
  timelineIn?: number;
  timelineOut?: number;
  mode: 'left' | 'right' | 'both';
}

export interface SplitClipPayload {
  clipId: string;
  time: number;
}

export interface MoveClipPayload {
  clipId: string;
  targetTrackId?: string;
  timelineIn: number;
  ripple?: boolean;
  snap?: boolean;
}

export interface DeleteClipPayload {
  clipIds: string[];
  ripple?: boolean;
}

export interface ReorderClipsPayload {
  trackId: string;
  clipIds: string[];
}

export interface RemoveSilencePayload {
  mediaIds?: string[];
  thresholdDb?: number;
  minSilenceDuration?: number;
  paddingBefore?: number;
  paddingAfter?: number;
  applyToTimeline: boolean;
}

export interface RemoveFillerWordsPayload {
  transcriptDocumentIds: string[];
  fillerWords: string[];
  aggressiveness: 'low' | 'medium' | 'high';
  applyToTimeline: boolean;
}

export interface ExtractHighlightsPayload {
  mediaIds: string[];
  targetDuration?: number;
  maxSegments?: number;
  criteria: Array<'conflict' | 'information_density' | 'emotion' | 'conclusion' | 'novelty'>;
  createMarkers: boolean;
  createTimeline: boolean;
}

export interface CompressToDurationPayload {
  targetDuration: number;
  strategy: 'remove_silence' | 'remove_redundancy' | 'keep_highlights' | 'balanced';
  preserveRequiredClips?: string[];
}

export interface GenerateSubtitlesPayload {
  transcriptDocumentId: string;
  targetTrackId: string;
  maxLines: number;
  maxCharsPerLine: number;
  styleId?: string;
}

export interface GenerateTitlePayload {
  timelineId: string;
  count: number;
  style: 'direct' | 'curiosity' | 'dramatic' | 'knowledge' | 'social';
}

export interface GenerateCoverCopyPayload {
  timelineId: string;
  count: number;
  maxChars: number;
}

export interface ExportFinalVideoPayload {
  presetId?: string;
  format: 'mp4' | 'mov';
  resolution: '1080p' | '720p' | 'custom';
  width?: number;
  height?: number;
  fps: number;
  codec: 'h264' | 'h265';
  bitrate?: string;
  outputPath: string;
  openFolderAfterExport: boolean;
}

export interface ExportJianyingDraftPayload {
  outputPath: string;
  openInJianying: boolean;
  compatibleVersion: '5.9';
  includeSubtitles: boolean;
  includeAudio: boolean;
}

export interface CreateExportJobPayload {
  targets: Array<'final_video' | 'jianying_draft' | 'audio_only' | 'cli_skill_package'>;
  presetId?: string;
  outputRoot: string;
  addToQueue: boolean;
}

export interface AskClarificationPayload {
  question: string;
  options?: string[];
}

export interface BeatSyncPayload {
  mediaId: string;
  bgmMediaId: string;
  targetTrackId: string;
  sensitivity?: 'low' | 'medium' | 'high';
  snapToBeat?: boolean;
}

export interface AutoTransitionPayload {
  clipIds: string[];
  transitionType: 'crossfade' | 'dissolve' | 'wipe' | 'zoom' | 'auto';
  duration?: number;
}

export interface OneClickSyncPayload {
  mediaId: string;
  bgmMediaId: string;
  targetTrackId: string;
  transitionType?: 'crossfade' | 'dissolve' | 'auto';
  syncMode?: 'beat' | 'phrase' | 'bar';
}

// ─── Execution Result ───────────────────────────────────────────────

export interface AiCommandExecutionResult {
  commandId: string;
  status: 'success' | 'failed' | 'requires_confirmation' | 'requires_clarification';
  patchId?: string;
  exportJobId?: string;
  generatedText?: string;
  message: string;
  warnings?: string[];
  errors?: string[];
}

// ─── Context ────────────────────────────────────────────────────────

export interface CommandContext {
  projectId: string;
  timeline: Timeline;
  media: MediaAsset[];
  transcripts: TranscriptDocument[];
  settings: ProjectSettingsSnapshot;
}

// ─── Preview ────────────────────────────────────────────────────────

export interface CommandPreview {
  commandId: string;
  summary: string;
  affectedClipIds: string[];
  affectedTrackIds: string[];
  estimatedDurationChange?: number;
  warnings: string[];
  beforeTimelineSnapshotId?: string;
  afterTimelineSnapshotId?: string;
}

// ─── AI Command Plan ─────────────────────────────────────────────

export type AiCommandPlanStatus = 'ready' | 'needs_clarification' | 'unsupported';

export interface RoughCutPlanMetadata {
  criteria: 'keyword' | 'topic' | 'filler_candidate';
  query: string;
  matchedSegmentIds: string[];
  matchedMediaCount: number;
  willChangeTimeline: boolean;
}

export interface GeneratedTextSuggestions {
  titles?: string[];
  summary?: string;
  coverCopy?: string[];
  highlights?: Array<{ segmentId: string; text: string; score: number }>;
  removedSilence?: Array<{ start: number; end: number }>;
  removedFillers?: Array<{ segmentId: string; text: string }>;
}

export interface AiCommandPlan {
  id: string;
  status: AiCommandPlanStatus;
  userPrompt: string;
  summary: string;
  commands: AiCommandEnvelope[];
  clarificationMessage?: string;
  warnings: string[];
  risks: string[];
  requiresConfirmation: boolean;
  requiresDoubleConfirm?: boolean;
  roughCut?: RoughCutPlanMetadata;
  generatedText?: GeneratedTextSuggestions;
  createdAt: string;
  toolCall?: { tool: string; parameters: Record<string, any> };
}

// ─── LLM Plan Response ───────────────────────────────────────────

export interface LlmPlanResponse {
  status: 'ready' | 'needs_clarification' | 'unsupported';
  summary: string;
  commands: AiCommandEnvelope[];
  warnings: string[];
  risks: string[];
}

// ─── Snapshot for Undo ───────────────────────────────────────────

export interface AiSnapshot {
  timeline: Timeline;
  selectedTranscriptIds?: string[];   // DEPRECATED: backward compat
  selectedSegments: SelectedSegment[]; // V0.7 source of truth
}
