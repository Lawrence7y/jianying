import type { Seconds } from '../../timeline-model/types';

export const secondsToUs = (seconds: Seconds): number =>
  Math.round(seconds * 1_000_000);

export type JianyingMaterialType = 'video' | 'audio' | 'text';

export interface JianyingDraftModel {
  draftId: string;
  name: string;
  version: string;
  materials: JianyingMaterial[];
  tracks: JianyingTrack[];
  metadata: Record<string, unknown>;
}

export interface JianyingMaterial {
  id: string;
  type: JianyingMaterialType;
  name: string;
  sourcePath?: string;
  durationUs?: number;
}

export interface JianyingTrack {
  id: string;
  type: 'video' | 'audio' | 'text';
  order: number;
  segments: JianyingSegment[];
}

export interface JianyingSegment {
  id: string;
  materialId: string;
  trackId: string;
  targetStartUs: number;
  targetDurationUs: number;
  sourceStartUs?: number;
  sourceDurationUs?: number;
  text?: string;
}

export interface DraftCompileInput {
  project: any;
  includeSubtitles: boolean;
  targetVersion: 'jianying-windows-5.9';
}

export interface DraftCompileResult {
  model: JianyingDraftModel;
  warnings: string[];
}

export interface JianyingCompatibilityReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  unsupportedFeatures: string[];
}

export interface JianyingDraftAnalysisReport {
  ok: boolean;
  draftDir: string;
  detectedVersion?: string;
  schemaFingerprint: string;
  candidateFiles: string[];
  topLevelKeys: Record<string, string>;
  jsonFiles: Array<{ path: string; sizeBytes: number; topLevelKeys: string[] }>;
  materialsSummary: { videoCount: number; audioCount: number; textCount: number };
  tracksSummary: { videoTracks: number; audioTracks: number; textTracks: number };
  fieldHints: {
    durationFields: string[];
    targetStartFields: string[];
    targetDurationFields: string[];
    sourceStartFields: string[];
    sourceDurationFields: string[];
    textFields: string[];
  };
  warnings: string[];
  errors: string[];
}

export interface JianyingDraftTemplate {
  id: string;
  sourceDraftDir: string;
  version: string;
  schemaFingerprint: string;
  candidateFiles: string[];
  topLevelKeys: Record<string, string>;
  jsonSnapshots: Record<string, unknown>;
  analysisReport: JianyingDraftAnalysisReport;
  createdAt: string;
}

export interface DraftWriteInput {
  model: JianyingDraftModel;
  outputDir: string;
  draftName: string;
  template?: JianyingDraftTemplate;
  includeSubtitles: boolean;
  dryRun: boolean;
}

// ─── Export Pipeline Stage ─────────────────────────────────────────

export type ExportStage =
  | 'preflight'
  | 'compile'
  | 'scriptGen'
  | 'scriptValidate'
  | 'execute'
  | 'verify';

export interface StageResult {
  stage: ExportStage;
  success: boolean;
  message: string;
  detail?: any;
}

export interface JianyingPreflightResult {
  ok: boolean;
  checks: Array<{
    name: string;
    passed: boolean;
    message?: string;
    fixSuggestion?: string;
  }>;
  version?: string;
  versionWarning?: string;
}
