export type {
  Seconds,
  Timeline,
  Track,
  TrackType,
  Clip,
  ClipType,
  BaseClip,
  MediaClip,
  SubtitleClip,
  ClipTransform,
  SubtitleStyleRef,
  TimelineMarker,
  TimelineSelection,
  TimelinePatch,
  CreateClipInput,
  TrimClipInput,
  SplitClipInput,
  MoveClipInput,
  BatchMoveClipsInput,
  DeleteClipInput,
  UpdateSubtitleClipInput,
  UpdateAudioClipInput,
  TimelineValidationError,
  TimelineValidationResult,
} from './types';

export { defaultTracks } from './types';
export { createClip, trimClip, splitClip, moveClip, batchMoveClips, deleteClip, updateSubtitleClip, updateAudioClip, reorderClips } from './operations';
export { validateTimeline } from './validator';
export { createUndoRedoState, pushPatch, undo, redo, canUndo, canRedo } from './undoRedo';
export type { UndoRedoState } from './undoRedo';
export { clipAtTime, sourceMediaPathAtTime, findNextVideoClip } from './previewMapper';
export type { ClipAtTimeResult } from './previewMapper';
export { addClipsFromSegments } from './multiMediaOperations';
export type { SegmentAddOrder, AddClipsFromSegmentsOptions } from './multiMediaOperations';

import type { Timeline } from './types';
import { defaultTracks } from './types';

export function createDefaultTimeline(projectId: string, fps: number, width: number, height: number): Timeline {
  return {
    id: `timeline_${projectId}`,
    name: '主时间线',
    version: 1,
    fps,
    width,
    height,
    duration: 0,
    tracks: JSON.parse(JSON.stringify(defaultTracks)),
    markers: [],
    playhead: 0,
    selection: { clipIds: [], trackIds: [] },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}
