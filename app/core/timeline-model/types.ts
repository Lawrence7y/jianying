export type Seconds = number;

// ─── Timeline ───────────────────────────────────────────────────────

export interface Timeline {
  id: string;
  name: string;
  version: number;
  fps: number;
  width: number;
  height: number;
  duration: Seconds;
  tracks: Track[];
  markers: TimelineMarker[];
  playhead: Seconds;
  selection: TimelineSelection;
  createdAt: string;
  updatedAt: string;
}

// ─── Track ──────────────────────────────────────────────────────────

export type TrackType = 'video' | 'audio' | 'subtitle' | 'image' | 'bgm';

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  order: number;
  locked: boolean;
  muted: boolean;
  visible: boolean;
  height: number;
  clips: Clip[];
}

export const defaultTracks: Track[] = [
  { id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [] },
  { id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [] },
  { id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [] },
  { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] },
];

// ─── Clip ───────────────────────────────────────────────────────────

export type ClipType = 'video' | 'audio' | 'subtitle' | 'image' | 'generated';

export interface BaseClip {
  id: string;
  type: ClipType;
  trackId: string;
  timelineIn: Seconds;
  timelineOut: Seconds;
  name?: string;
  color?: string;
  disabled?: boolean;
  metadata?: Record<string, unknown>;
}

export interface MediaClip extends BaseClip {
  type: 'video' | 'audio' | 'image';
  mediaId: string;
  sourceIn: Seconds;
  sourceOut: Seconds;
  speed: number;
  volume?: number;
  transform?: ClipTransform;
}

export interface SubtitleClip extends BaseClip {
  type: 'subtitle';
  text: string;
  transcriptSegmentIds?: string[];
  style?: SubtitleStyleRef;
}

export type Clip = MediaClip | SubtitleClip;

// ─── Transform ──────────────────────────────────────────────────────

export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}

// ─── Subtitle Style ─────────────────────────────────────────────────

export interface SubtitleStyleRef {
  fontFamily?: string;
  fontSize?: number;
  color?: string;
  backgroundColor?: string;
  alignment?: 'left' | 'center' | 'right';
}

// ─── Marker ─────────────────────────────────────────────────────────

export interface TimelineMarker {
  id: string;
  time: Seconds;
  label: string;
  color?: string;
}

// ─── Selection ──────────────────────────────────────────────────────

export interface TimelineSelection {
  clipIds: string[];
  trackIds: string[];
}

// ─── Patch (undo/redo) ──────────────────────────────────────────────

export interface TimelinePatch {
  id: string;
  commandId?: string;
  description: string;
  before: Timeline;
  after: Timeline;
  createdAt: string;
}

// ─── Operation Inputs ───────────────────────────────────────────────

export interface CreateClipInput {
  trackId: string;
  mediaId?: string;
  type: ClipType;
  sourceIn?: Seconds;
  sourceOut?: Seconds;
  timelineIn: Seconds;
  text?: string;
  transcriptSegmentIds?: string[];
}

export interface TrimClipInput {
  clipId: string;
  sourceIn?: Seconds;
  sourceOut?: Seconds;
  timelineIn?: Seconds;
  timelineOut?: Seconds;
  mode: 'left' | 'right' | 'both';
}

export interface SplitClipInput {
  clipId: string;
  time: Seconds;
}

export interface MoveClipInput {
  clipId: string;
  targetTrackId?: string;
  timelineIn: Seconds;
  ripple?: boolean;
  snap?: boolean;
}

export interface BatchMoveClipsInput {
  clipIds: string[];
  trackId: string;
  delta: number; // offset in seconds (positive = move right, negative = move left)
}

export interface DeleteClipInput {
  clipIds: string[];
  ripple?: boolean;
}

export interface UpdateSubtitleClipInput {
  clipId: string;
  text: string;
  style?: SubtitleStyleRef;
}

export interface UpdateAudioClipInput {
  clipId: string;
  volume?: number;
  disabled?: boolean;
}

// ─── Validation ─────────────────────────────────────────────────────

export interface TimelineValidationError {
  type: 'invalid_time' | 'overlap' | 'missing_media' | 'source_out_of_range' | 'missing_track' | 'empty_subtitle' | 'duration_anomaly';
  message: string;
  clipId?: string;
  trackId?: string;
}

export interface TimelineValidationResult {
  valid: boolean;
  errors: TimelineValidationError[];
}
