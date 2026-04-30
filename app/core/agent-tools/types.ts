// AI Agent Tool Interface - Core Types
// MCP (Model Context Protocol) style tool definitions

export interface ToolParameter {
  type: string;
  description: string;
  required?: boolean;
  enum?: string[];
  default?: any;
}

export interface ToolSchema {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
}

export type ToolCategory = 'safe' | 'normal' | 'dangerous';

export interface ToolContext {
  projectId: string;
  projectFile: any; // AieditProjectFile
  timeline: any; // Timeline
  media: any[]; // MediaAsset[]
  transcripts: any[]; // TranscriptDocument[]
  settings: any;
  // Phase 1: 注入操作函数
  actions?: ToolActions;
}

export interface ToolCall {
  tool: string;
  parameters: Record<string, any>;
  id?: string; // for tracking multi-turn calls
}

export interface ToolResult {
  success: boolean;
  data?: any;
  error?: string;
  tool: string;
}

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
  category: ToolCategory;
  handler: (args: Record<string, any>, context: ToolContext) => Promise<ToolResult>;
}

export interface BatchResult {
  results: ToolResult[];
  allSuccess: boolean;
  failedCount: number;
}

// Confirmation modes for security
export type ConfirmationMode = 'auto' | 'manual' | 'double';

// Audit log entry
export interface AuditLogEntry {
  timestamp: string;
  tool: string;
  parameters: Record<string, any>;
  result: ToolResult;
  userConfirmed: boolean;
}

// ToolActions - 注入的操作函数，让Tool handler不直接依赖frontend store
export interface ToolActions {
  // Timeline 操作
  addClipFromTranscript: (
    mediaId: string,
    trackId: string,
    sourceIn: number,
    sourceOut: number,
    timelineIn: number,
    text: string,
    ids: string[]
  ) => void;
  addClipsFromRanges: (ranges: Array<{ mediaId: string; sourceIn: number; sourceOut: number }>) => void;
  deleteClips: (clipIds: string[]) => void;
  trimClip: (clipId: string, timelineOut: number) => void;
  splitClip: (clipId: string, time: number) => void;
  moveClip: (clipId: string, timelineIn: number) => void;
  reorderClips: (trackId: string, clipIds: string[]) => void;
  // Smart edit 操作
  removeSilence: (mediaId: string, options: {
    thresholdDb?: number;
    minSilenceDuration?: number;
    paddingBefore?: number;
    paddingAfter?: number;
  }) => Promise<void>;
  removeFillerWords: (fillerSegmentIds: string[]) => void;
  extractHighlights: (options: {
    mediaIds?: string[];
    targetDuration?: number;
    maxSegments?: number;
    criteria?: string[];
    createTimeline?: boolean;
  }) => void;
  compressToDuration: (targetDuration: number, strategy: string) => void;
  // Generate 操作
  generateSubtitles: (transcriptDocumentId: string, options: {
    maxLines?: number;
    maxCharsPerLine?: number;
  }) => void;
  generateTitle: () => void;
  generateCoverCopy: () => void;
  // Export 操作
  exportJianying: () => Promise<void>;
  exportVideo: () => Promise<void>;
  exportAudio: () => Promise<void>;
  createExportJob: (targets: Array<{ format: string; presetId?: string }>) => Promise<void>;
  // Beat sync 操作
  beatSync: (mediaId: string, bgmMediaId: string, options: { sensitivity?: string; snapToBeat?: boolean }) => Promise<void>;
  autoTransition: (clipIds: string[], transitionType: string, duration?: number) => void;
  oneClickSync: (mediaId: string, bgmMediaId: string, options: { transitionType?: string; syncMode?: string }) => Promise<void>;
}
