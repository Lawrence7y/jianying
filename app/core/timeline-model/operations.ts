import type {
  Seconds,
  Timeline,
  Track,
  Clip,
  MediaClip,
  SubtitleClip,
  CreateClipInput,
  TrimClipInput,
  SplitClipInput,
  MoveClipInput,
  BatchMoveClipsInput,
  DeleteClipInput,
  UpdateSubtitleClipInput,
  UpdateAudioClipInput,
  TimelinePatch,
} from './types';

let clipCounter = 0;
let patchCounter = 0;

function nextClipId(): string {
  clipCounter += 1;
  return `clip_${String(clipCounter).padStart(3, '0')}`;
}

function nextPatchId(): string {
  patchCounter += 1;
  return `patch_${String(patchCounter).padStart(3, '0')}`;
}

// ─── Helpers ────────────────────────────────────────────────────────

function cloneTimeline(timeline: Timeline): Timeline {
  return JSON.parse(JSON.stringify(timeline));
}

function findTrack(timeline: Timeline, trackId: string): Track | undefined {
  return timeline.tracks.find((t) => t.id === trackId);
}

function findClip(timeline: Timeline, clipId: string): { track: Track; clip: Clip } | undefined {
  for (const track of timeline.tracks) {
    const clip = track.clips.find((c) => c.id === clipId);
    if (clip) return { track, clip };
  }
  return undefined;
}

function assertTrackNotLocked(timeline: Timeline, trackId: string, operation: string): void {
  const track = findTrack(timeline, trackId);
  if (track?.locked) {
    throw new Error(`Cannot ${operation}: track ${trackId} is locked`);
  }
}

function isMediaClip(clip: Clip): clip is MediaClip {
  return clip.type === 'video' || clip.type === 'audio' || clip.type === 'image';
}

function assertMediaClipDurationsMatch(clip: MediaClip, context: string): void {
  if (clip.speed <= 0) {
    throw new Error(`${context}: invalid speed ${clip.speed} for clip ${clip.id}`);
  }

  const timelineDuration = clip.timelineOut - clip.timelineIn;
  const sourceDuration = (clip.sourceOut - clip.sourceIn) / clip.speed;
  if (Math.abs(timelineDuration - sourceDuration) > 0.001) {
    throw new Error(
      `${context}: timeline duration ${timelineDuration} does not match source duration ${sourceDuration} for clip ${clip.id}`,
    );
  }
}

function recalcDuration(timeline: Timeline): void {
  let maxOut = 0;
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.timelineOut > maxOut) maxOut = clip.timelineOut;
    }
  }
  timeline.duration = maxOut;
}

// ─── createClip ─────────────────────────────────────────────────────

export function createClip(timeline: Timeline, input: CreateClipInput): { timeline: Timeline; patch: TimelinePatch; clip: Clip } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const track = findTrack(timeline2, input.trackId);
  if (!track) throw new Error(`Track not found: ${input.trackId}`);
  assertTrackNotLocked(timeline2, input.trackId, 'create clip');

  const id = nextClipId();
  const baseOverride = { id, trackId: input.trackId, timelineIn: input.timelineIn };

  let clip: Clip;

  if (input.type === 'subtitle') {
    const sClip: SubtitleClip = {
      ...baseOverride,
      type: 'subtitle',
      timelineOut: input.timelineIn + 2,
      text: input.text ?? '',
      transcriptSegmentIds: input.transcriptSegmentIds,
    };
    if (input.timelineIn !== undefined && input.sourceOut !== undefined) {
      sClip.timelineOut = input.sourceOut;
    }
    clip = sClip;
  } else {
    const sourceIn = input.sourceIn ?? 0;
    const sourceOut = input.sourceOut ?? (sourceIn + 1);
    const mClip: MediaClip = {
      ...baseOverride,
      type: input.type as 'video' | 'audio' | 'image',
      mediaId: input.mediaId ?? '',
      sourceIn,
      sourceOut,
      speed: 1,
      timelineOut: input.timelineIn + (sourceOut - sourceIn),
    };
    clip = mClip;
  }

  track.clips.push(clip);
  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `创建片段 ${clip.id}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch, clip };
}

// ─── trimClip ───────────────────────────────────────────────────────

export function trimClip(timeline: Timeline, input: TrimClipInput): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  assertTrackNotLocked(timeline2, found.track.id, 'trim clip');

  if (!isMediaClip(found.clip)) {
    throw new Error(`Invalid trim: clip ${input.clipId} is not a media clip`);
  }

  const clip = found.clip;
  const { mode } = input;

  if (mode === 'left' || mode === 'both') {
    if (input.sourceIn !== undefined) clip.sourceIn = input.sourceIn;
    if (input.timelineIn !== undefined) clip.timelineIn = input.timelineIn;
  }
  if (mode === 'right' || mode === 'both') {
    if (input.sourceOut !== undefined) clip.sourceOut = input.sourceOut;
    if (input.timelineOut !== undefined) clip.timelineOut = input.timelineOut;
  }

  if (clip.timelineIn < 0 || clip.timelineOut <= clip.timelineIn) {
    throw new Error(`Invalid trim: timeline range [${clip.timelineIn}, ${clip.timelineOut}] for clip ${input.clipId}`);
  }
  if (clip.sourceIn < 0 || clip.sourceOut <= clip.sourceIn) {
    throw new Error(`Invalid trim: source range [${clip.sourceIn}, ${clip.sourceOut}] for clip ${input.clipId}`);
  }
  assertMediaClipDurationsMatch(clip, 'Invalid trim');

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `裁剪片段 ${input.clipId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── splitClip ──────────────────────────────────────────────────────

export function splitClip(timeline: Timeline, input: SplitClipInput): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  assertTrackNotLocked(timeline2, found.track.id, 'split clip');

  const original = found.clip;
  if (input.time <= original.timelineIn || input.time >= original.timelineOut) {
    throw new Error(`Split time ${input.time} is outside clip bounds [${original.timelineIn}, ${original.timelineOut}]`);
  }

  const mOriginal = original as MediaClip;
  const splitSourceTime = mOriginal.sourceIn + (input.time - mOriginal.timelineIn) * mOriginal.speed;

  const clip1: MediaClip = {
    ...mOriginal,
    timelineOut: input.time,
    sourceOut: splitSourceTime,
  };

  const clip2: MediaClip = {
    ...mOriginal,
    id: nextClipId(),
    timelineIn: input.time,
    sourceIn: splitSourceTime,
    timelineOut: mOriginal.timelineOut,
    sourceOut: mOriginal.sourceOut,
  };

  found.track.clips = found.track.clips.map((c) => (c.id === original.id ? clip1 : c));
  found.track.clips.push(clip2);

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `分割片段 ${input.clipId} 在 ${input.time}s`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── moveClip ───────────────────────────────────────────────────────

export function moveClip(timeline: Timeline, input: MoveClipInput): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  assertTrackNotLocked(timeline2, found.track.id, 'move clip');

  const duration = found.clip.timelineOut - found.clip.timelineIn;
  const offset = input.timelineIn - found.clip.timelineIn;

  found.clip.timelineIn = input.timelineIn;
  found.clip.timelineOut = input.timelineIn + duration;

  // NOTE: When a clip is moved to a different timeline position, its sourceIn/sourceOut
  // should remain unchanged because the content being shown is the same segment of the
  // original media. Only timeline position changes. If future UI supports "slip" or
  // "slide" operations, sourceIn may need adjustment here.

  if (input.targetTrackId && input.targetTrackId !== found.clip.trackId) {
    const targetTrack = findTrack(timeline2, input.targetTrackId);
    if (!targetTrack) throw new Error(`Target track not found: ${input.targetTrackId}`);
    found.track.clips = found.track.clips.filter((c) => c.id !== found.clip.id);
    found.clip.trackId = input.targetTrackId;
    targetTrack.clips.push(found.clip);
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `移动片段 ${input.clipId} 到 ${input.timelineIn}s`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── batchMoveClips ────────────────────────────────────────────────

export function batchMoveClips(timeline: Timeline, input: BatchMoveClipsInput): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const clipTrackPairs: Array<{ clip: Clip; track: Track }> = [];
  for (const track of timeline2.tracks) {
    for (const clip of track.clips) {
      if (input.clipIds.includes(clip.id)) {
        clipTrackPairs.push({ clip, track });
      }
    }
  }

  if (clipTrackPairs.length === 0) {
    throw new Error(`No matching clips found for batch move`);
  }

  for (const { track } of clipTrackPairs) {
    assertTrackNotLocked(timeline2, track.id, 'batch move clips');
  }

  for (const { clip } of clipTrackPairs) {
    const duration = clip.timelineOut - clip.timelineIn;
    clip.timelineIn = Math.max(0, clip.timelineIn + input.delta);
    clip.timelineOut = clip.timelineIn + duration;
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `批量移动 ${input.clipIds.length} 个片段`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── deleteClip ─────────────────────────────────────────────────────

export function deleteClip(timeline: Timeline, input: DeleteClipInput): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  for (const track of timeline2.tracks) {
    const hasClip = track.clips.some((c) => input.clipIds.includes(c.id));
    if (hasClip) assertTrackNotLocked(timeline2, track.id, 'delete clip');
    track.clips = track.clips.filter((c) => !input.clipIds.includes(c.id));
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();
  recalcDuration(timeline2);

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `删除片段 ${input.clipIds.join(', ')}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── updateSubtitleClip ───────────────────────────────────────────────

export function updateSubtitleClip(
  timeline: Timeline,
  input: UpdateSubtitleClipInput,
): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  assertTrackNotLocked(timeline2, found.track.id, 'update subtitle');
  if (found.clip.type !== 'subtitle') {
    throw new Error(`Clip ${input.clipId} is not a subtitle clip`);
  }

  const text = input.text.trim();
  if (!text) throw new Error('Subtitle text cannot be empty');

  found.clip.text = text;
  if (input.style) found.clip.style = { ...(found.clip.style ?? {}), ...input.style };

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `Update subtitle ${input.clipId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── updateAudioClip ─────────────────────────────────────────────────

export function updateAudioClip(
  timeline: Timeline,
  input: UpdateAudioClipInput,
): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  assertTrackNotLocked(timeline2, found.track.id, 'update audio');
  if (found.clip.type !== 'audio') {
    throw new Error(`Clip ${input.clipId} is not an audio clip`);
  }

  if (input.volume !== undefined) {
    if (input.volume < 0 || input.volume > 2) {
      throw new Error('Audio volume must be between 0 and 2');
    }
    found.clip.volume = input.volume;
  }
  if (input.disabled !== undefined) found.clip.disabled = input.disabled;

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `Update audio ${input.clipId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── StyleProfile ────────────────────────────────────────────────────

export interface StyleProfile {
  rhythm?: { averageClipDuration?: number; clipDurationVariance?: number; cutFrequency?: number };
  transitions?: Array<{ type: string; duration: number }>;
  color?: { brightness?: number; contrast?: number; saturation?: number; hue?: number };
}

export function applyStyleToTimeline(
  timeline: Timeline,
  style: StyleProfile,
  options?: { adjustDuration?: boolean; addTransitions?: boolean; applyColor?: boolean },
): { timeline: Timeline; patch: TimelinePatch; clipCount: number } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const adjustDuration = options?.adjustDuration !== false;
  const addTransitions = options?.addTransitions !== false;
  const applyColor = options?.applyColor !== false;

  let affectedClips = 0;

  for (const track of timeline2.tracks) {
    if (track.type === 'subtitle') continue;

    for (const clip of track.clips) {
      if (!isMediaClip(clip)) continue;

      affectedClips++;

      if (adjustDuration && style.rhythm?.averageClipDuration) {
        const targetDuration = style.rhythm.averageClipDuration;
        const currentDuration = clip.timelineOut - clip.timelineIn;
        const newDuration = Math.max(0.5, Math.min(targetDuration, currentDuration));
        const durationDelta = newDuration - currentDuration;
        clip.timelineOut = clip.timelineIn + newDuration;
        clip.sourceOut = clip.sourceIn + newDuration * clip.speed;

        // Shift subsequent clips on the same track
        const clipIndex = track.clips.indexOf(clip);
        for (let i = clipIndex + 1; i < track.clips.length; i++) {
          const next = track.clips[i];
          next.timelineIn += durationDelta;
          next.timelineOut += durationDelta;
        }
      }

      clip.metadata = {
        ...clip.metadata,
        styleTransfer: {
          appliedAt: new Date().toISOString(),
          averageClipDuration: adjustDuration ? style.rhythm?.averageClipDuration : undefined,
          transition: addTransitions ? style.transitions?.[0]?.type ?? 'cut' : undefined,
          color: applyColor ? style.color : undefined,
        },
      };
    }
  }

  if (addTransitions && style.rhythm?.averageClipDuration) {
    timeline2.markers = [
      ...timeline2.markers,
      {
        id: `style_marker_${Date.now()}`,
        time: Math.max(0, style.rhythm.averageClipDuration),
        label: 'style-transfer',
        color: '#3b82f6',
      },
    ];
  }

  recalcDuration(timeline2);
  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `应用风格 (平均${style.rhythm?.averageClipDuration?.toFixed(1) ?? '?'}s)`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch, clipCount: affectedClips };
}

// ─── reorderClips (内部排序) ────────────────────────────────────────

export function reorderClips(timeline: Timeline, trackId: string, clipIds: string[]): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const track = findTrack(timeline2, trackId);
  if (!track) throw new Error(`Track not found: ${trackId}`);

  const clipMap = new Map(track.clips.map((c) => [c.id, c]));
  const reordered = clipIds.map((id) => clipMap.get(id)).filter(Boolean) as Clip[];
  const rest = track.clips.filter((c) => !clipIds.includes(c.id));
  track.clips = [...reordered, ...rest];

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `重排片段 ${trackId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}
