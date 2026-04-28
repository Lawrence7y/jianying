import type { Timeline, Seconds, MediaClip } from './types';

export interface ClipAtTimeResult {
  clip: MediaClip;
  sourceTime: Seconds;
}

export function clipAtTime(timeline: Timeline, time: Seconds): ClipAtTimeResult | null {
  const videoTrack = timeline.tracks.find((t) => t.type === 'video');
  if (!videoTrack) return null;
  const sorted = [...videoTrack.clips].sort((a, b) => a.timelineIn - b.timelineIn);
  for (const clip of sorted) {
    if (time >= clip.timelineIn && time < clip.timelineOut) {
      const mc = clip as MediaClip;
      return {
        clip: mc,
        sourceTime: mc.sourceIn + (time - mc.timelineIn) * mc.speed,
      };
    }
  }
  return null;
}

export function sourceMediaPathAtTime(
  timeline: Timeline,
  time: Seconds,
  mediaPathMap: Map<string, string>,
): string | null {
  const result = clipAtTime(timeline, time);
  if (!result) return null;
  return mediaPathMap.get(result.clip.mediaId) ?? null;
}

export function findNextVideoClip(
  timeline: Timeline,
  time: Seconds,
): MediaClip | null {
  const videoTrack = timeline.tracks.find((t) => t.type === 'video');
  if (!videoTrack) return null;
  const clips = [...videoTrack.clips].sort((a, b) => a.timelineIn - b.timelineIn);
  for (const clip of clips) {
    const mc = clip as MediaClip;
    if (mc.timelineIn >= time) return mc;
  }
  return null;
}
