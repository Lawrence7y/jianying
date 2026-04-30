import type { Timeline, Track, MediaClip, TimelinePatch } from '../../timeline-model/types';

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

function cloneTimeline(timeline: Timeline): Timeline {
  return JSON.parse(JSON.stringify(timeline));
}

function findTrack(timeline: Timeline, trackId: string): Track | undefined {
  return timeline.tracks.find((t) => t.id === trackId);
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

function isMediaClip(clip: any): clip is MediaClip {
  return clip.type === 'video' || clip.type === 'audio' || clip.type === 'image';
}

function nearestBeat(time: number, beats: number[]): number {
  if (beats.length === 0) return time;
  let closest = beats[0];
  let minDist = Math.abs(time - closest);
  for (const b of beats) {
    const dist = Math.abs(time - b);
    if (dist < minDist) {
      minDist = dist;
      closest = b;
    }
  }
  return closest;
}

// ─── alignClipsToBeats ─────────────────────────────────────────────

export function alignClipsToBeats(
  timeline: Timeline,
  beats: number[],
): { timeline: Timeline; patch: TimelinePatch; alignedCount: number } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const videoTrack = timeline2.tracks.find((t) => t.type === 'video');
  if (!videoTrack) throw new Error('No video track found');

  const sortedClips = [...videoTrack.clips].sort((a, b) => a.timelineIn - b.timelineIn);
  let cursor = 0;
  let alignedCount = 0;

  for (const clip of sortedClips) {
    if (!isMediaClip(clip)) continue;

    const duration = clip.timelineOut - clip.timelineIn;
    const snapIn = nearestBeat(cursor, beats);
    const snapOut = nearestBeat(snapIn + duration, beats);

    if (Math.abs(snapIn - clip.timelineIn) > 0.05 || Math.abs(snapOut - clip.timelineOut) > 0.05) {
      alignedCount++;
    }

    clip.timelineIn = snapIn;
    clip.timelineOut = Math.max(snapOut, snapIn + 0.1);
    cursor = clip.timelineOut;
  }

  recalcDuration(timeline2);
  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `对齐 ${alignedCount} 个片段到节拍`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch, alignedCount };
}

// ─── applyBgmToTimeline ────────────────────────────────────────────

export interface BgmAdaptData {
  bpm: number;
  duration: number;
  trim_points: Array<{ start: number; end: number; score: number }>;
  fade_in: number;
  fade_out: number;
  recommended_volume: number;
  beat_density: 'high' | 'medium' | 'low';
  beats: number[];
}

export function applyBgmToTimeline(
  timeline: Timeline,
  bgmPath: string,
  adapt: BgmAdaptData,
): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  let bgmTrack = findTrack(timeline2, 'track_bgm');
  if (!bgmTrack) {
    bgmTrack = {
      id: 'track_bgm',
      type: 'bgm',
      name: 'BGM 轨道',
      order: 4,
      locked: false,
      muted: false,
      visible: true,
      height: 48,
      clips: [],
    };
    timeline2.tracks.push(bgmTrack);
  }

  // Remove existing BGM clips
  bgmTrack.clips = [];

  const bestTrim = adapt.trim_points.length > 0
    ? adapt.trim_points.reduce((best, cur) => cur.score > best.score ? cur : best)
    : { start: 0, end: adapt.duration, score: 1 };

  const bgmClip: MediaClip = {
    id: nextClipId(),
    type: 'audio',
    trackId: 'track_bgm',
    mediaId: bgmPath,
    sourceIn: bestTrim.start,
    sourceOut: bestTrim.end,
    timelineIn: 0,
    timelineOut: bestTrim.end - bestTrim.start,
    speed: 1,
    volume: adapt.recommended_volume,
    metadata: {
      bgm: {
        bpm: adapt.bpm,
        fade_in: adapt.fade_in,
        fade_out: adapt.fade_out,
        beat_density: adapt.beat_density,
      },
    },
  };

  bgmTrack.clips.push(bgmClip);

  recalcDuration(timeline2);
  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `应用BGM (${adapt.bpm} BPM)`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}

// ─── applyTransitions ──────────────────────────────────────────────

export type TransitionStyle = 'auto' | 'cut' | 'fade' | 'dissolve' | 'wipe' | 'zoom';

export function applyTransitions(
  timeline: Timeline,
  style: TransitionStyle = 'auto',
  uniformType?: string,
): { timeline: Timeline; patch: TimelinePatch; transitionCount: number } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const videoTrack = timeline2.tracks.find((t) => t.type === 'video');
  if (!videoTrack) throw new Error('No video track found');

  const sortedClips = [...videoTrack.clips].sort((a, b) => a.timelineIn - b.timelineIn);
  let transitionCount = 0;

  for (let i = 0; i < sortedClips.length - 1; i++) {
    const clip = sortedClips[i];
    const nextClip = sortedClips[i + 1];

    let transitionType: string;
    if (style === 'auto') {
      const duration = clip.timelineOut - clip.timelineIn;
      if (duration < 2) {
        transitionType = 'cut';
      } else if (isMediaClip(clip) && isMediaClip(nextClip) && clip.mediaId !== nextClip.mediaId) {
        transitionType = 'fade';
      } else {
        transitionType = 'dissolve';
      }
    } else {
      transitionType = uniformType ?? style;
    }

    clip.metadata = {
      ...clip.metadata,
      transition: {
        type: transitionType,
        nextClipId: nextClip.id,
        appliedAt: new Date().toISOString(),
      },
    };
    transitionCount++;
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `应用 ${transitionCount} 个转场 (${style})`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch, transitionCount };
}

// ─── balanceVolumes ────────────────────────────────────────────────

export function balanceVolumes(
  timeline: Timeline,
  bgmVolume: number = 0.3,
): { timeline: Timeline; patch: TimelinePatch; balancedCount: number } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  let balancedCount = 0;

  for (const track of timeline2.tracks) {
    if (track.type === 'bgm') {
      for (const clip of track.clips) {
        if (isMediaClip(clip)) {
          clip.volume = bgmVolume;
          balancedCount++;
        }
      }
    }
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `平衡 ${balancedCount} 个BGM音量至 ${bgmVolume}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch, balancedCount };
}

// ─── oneClickSync ──────────────────────────────────────────────────

export function oneClickSync(
  timeline: Timeline,
  bgmPath: string,
  adapt: BgmAdaptData,
  addTransitions: boolean = true,
): { timeline: Timeline; patch: TimelinePatch; summary: { aligned: number; transitions: number; bgm: boolean } } {
  const before = cloneTimeline(timeline);
  let timeline2 = cloneTimeline(timeline);

  // Step 1: Align clips to beats
  const alignResult = alignClipsToBeats(timeline2, adapt.beats);
  timeline2 = alignResult.timeline;

  // Step 2: Apply BGM
  const bgmResult = applyBgmToTimeline(timeline2, bgmPath, adapt);
  timeline2 = bgmResult.timeline;

  // Step 3: Balance volumes
  const volResult = balanceVolumes(timeline2, adapt.recommended_volume);
  timeline2 = volResult.timeline;

  // Step 4: Apply transitions
  let transitionCount = 0;
  if (addTransitions) {
    const transResult = applyTransitions(timeline2, 'auto');
    timeline2 = transResult.timeline;
    transitionCount = transResult.transitionCount;
  }

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `一键节拍同步 (对齐${alignResult.alignedCount}片段, ${transitionCount}转场)`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return {
    timeline: timeline2,
    patch,
    summary: {
      aligned: alignResult.alignedCount,
      transitions: transitionCount,
      bgm: true,
    },
  };
}
