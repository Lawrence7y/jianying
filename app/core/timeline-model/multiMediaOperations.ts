import type { SelectedSegment } from '../project-model/projectTypes';
import type { Timeline, MediaClip, SubtitleClip } from './types';

export type SegmentAddOrder = 'selection' | 'media' | 'time';

export interface AddClipsFromSegmentsOptions {
  order: SegmentAddOrder;
  mergeGapSec?: number;        // default 0.5
  createSubtitleClips?: boolean; // default false
}

export interface AddClipsFromSegmentsResult {
  timeline: Timeline;
  addedClipCount: number;
  addedSubtitleClipCount: number;
}

interface ClipTemplate {
  mediaId: string;
  sourceIn: number;
  sourceOut: number;
  text: string;
  segmentIds: string[];
}

function segmentsToClipTemplates(
  segments: SelectedSegment[],
  options: AddClipsFromSegmentsOptions
): ClipTemplate[] {
  const gap = options.mergeGapSec ?? 0.5;
  const templates: ClipTemplate[] = [];

  const tryMerge = (seg: SelectedSegment): boolean => {
    const last = templates[templates.length - 1];
    if (last && last.mediaId === seg.mediaId && seg.start - last.sourceOut <= gap) {
      last.sourceOut = Math.max(last.sourceOut, seg.end);
      last.text += ' ' + seg.text;
      last.segmentIds.push(seg.segmentId);
      return true;
    }
    return false;
  };

  const addTemplate = (seg: SelectedSegment) => {
    templates.push({
      mediaId: seg.mediaId,
      sourceIn: seg.start,
      sourceOut: seg.end,
      text: seg.text,
      segmentIds: [seg.segmentId],
    });
  };

  if (options.order === 'selection') {
    for (const seg of segments) {
      if (!tryMerge(seg)) addTemplate(seg);
    }
  } else if (options.order === 'media') {
    const groups = new Map<string, SelectedSegment[]>();
    for (const seg of segments) {
      if (!groups.has(seg.mediaId)) groups.set(seg.mediaId, []);
      groups.get(seg.mediaId)!.push(seg);
    }
    for (const segs of groups.values()) {
      for (const seg of segs) {
        if (!tryMerge(seg)) addTemplate(seg);
      }
    }
  } else {
    const sorted = [...segments].sort((a, b) =>
      a.start - b.start ||
      a.end - b.end ||
      a.mediaId.localeCompare(b.mediaId) ||
      a.segmentId.localeCompare(b.segmentId)
    );
    for (const seg of sorted) {
      if (!tryMerge(seg)) addTemplate(seg);
    }
  }

  return templates;
}

export function addClipsFromSegments(
  timeline: Timeline,
  segments: SelectedSegment[],
  targetTrackId: string,
  options: AddClipsFromSegmentsOptions
): AddClipsFromSegmentsResult {
  if (segments.length === 0) return { timeline, addedClipCount: 0, addedSubtitleClipCount: 0 };

  const templates = segmentsToClipTemplates(segments, options);
  const track = timeline.tracks.find(t => t.id === targetTrackId);
  if (!track || templates.length === 0) return { timeline, addedClipCount: 0, addedSubtitleClipCount: 0 };

  let cursor = Math.max(0, ...track.clips.map(c => c.timelineOut));
  const subtitleTrack = timeline.tracks.find(t => t.id === 'track_subtitle_main');
  const createSubtitles = options.createSubtitleClips === true && !!subtitleTrack;
  const newSubtitleClips: SubtitleClip[] = [];

  const newClips: MediaClip[] = templates.map((tmpl, i) => {
    const duration = tmpl.sourceOut - tmpl.sourceIn + 0.45;
    const timelineIn = cursor;
    const timelineOut = cursor + duration;
    const clipIdSuffix = `${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    const clip: MediaClip = {
      id: `clip_${clipIdSuffix}`,
      type: 'video',
      trackId: targetTrackId,
      mediaId: tmpl.mediaId,
      sourceIn: Math.max(0, tmpl.sourceIn - 0.2),
      sourceOut: Math.min(tmpl.sourceOut + 0.25, 999999),
      timelineIn,
      timelineOut,
      speed: 1,
      name: tmpl.text.slice(0, 30),
      metadata: { segmentIds: tmpl.segmentIds },
    };

    const subtitleText = tmpl.text.trim();
    if (createSubtitles && subtitleText) {
      newSubtitleClips.push({
        id: `sub_${clipIdSuffix}`,
        type: 'subtitle',
        trackId: 'track_subtitle_main',
        timelineIn,
        timelineOut,
        text: subtitleText,
        transcriptSegmentIds: tmpl.segmentIds,
      });
    }

    cursor = clip.timelineOut;
    return clip;
  });

  return {
    timeline: {
      ...timeline,
      tracks: timeline.tracks.map(t => {
        if (t.id === targetTrackId) return { ...t, clips: [...t.clips, ...newClips] };
        if (createSubtitles && t.id === 'track_subtitle_main') {
          return { ...t, clips: [...t.clips, ...newSubtitleClips] };
        }
        return t;
      }),
      duration: Math.max(timeline.duration, cursor),
      version: timeline.version + 1,
      updatedAt: new Date().toISOString(),
    },
    addedClipCount: newClips.length,
    addedSubtitleClipCount: newSubtitleClips.length,
  };
}
