export type { MediaType, MediaAsset, MediaCacheRef } from '../project-model/projectTypes';
export type { TranscriptDocument, TranscriptSegment, TranscriptWord } from '../project-model/projectTypes';

export interface MediaImportResult {
  asset: import('../project-model/projectTypes').MediaAsset;
  success: boolean;
  error?: string;
}

export interface MediaInfo {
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
