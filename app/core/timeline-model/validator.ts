import type { Timeline, Clip, MediaClip, Track } from './types';
import type { TimelineValidationError, TimelineValidationResult } from './types';

export function validateTimeline(
  timeline: Timeline,
  mediaDurations: Map<string, number> = new Map(),
): TimelineValidationResult {
  const errors: TimelineValidationError[] = [];

  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      // 时间合法性
      if (clip.timelineIn < 0 || clip.timelineOut <= clip.timelineIn) {
        errors.push({
          type: 'invalid_time',
          message: `片段 ${clip.id}: timelineIn=${clip.timelineIn}, timelineOut=${clip.timelineOut}`,
          clipId: clip.id,
          trackId: track.id,
        });
      }

      // source 合法性 (仅 MediaClip)
      if (isMediaClip(clip)) {
        if (clip.sourceIn < 0 || clip.sourceOut <= clip.sourceIn) {
          errors.push({
            type: 'invalid_time',
            message: `片段 ${clip.id}: sourceIn=${clip.sourceIn}, sourceOut=${clip.sourceOut}`,
            clipId: clip.id,
            trackId: track.id,
          });
        }

        const mediaDur = mediaDurations.get(clip.mediaId);
        if (mediaDur !== undefined && clip.sourceOut > mediaDur) {
          errors.push({
            type: 'source_out_of_range',
            message: `片段 ${clip.id}: sourceOut=${clip.sourceOut} > media duration=${mediaDur}`,
            clipId: clip.id,
            trackId: track.id,
          });
        }
      }

      // subtitle 文本为空
      if (clip.type === 'subtitle' && !('text' in clip && clip.text.trim())) {
        errors.push({
          type: 'empty_subtitle',
          message: `字幕片段 ${clip.id} 文本为空`,
          clipId: clip.id,
          trackId: track.id,
        });
      }
    }

    // 同轨重叠检测 (第一版不允许重叠)
    const sorted = [...track.clips].sort((a, b) => a.timelineIn - b.timelineIn);
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i].timelineOut > sorted[i + 1].timelineIn) {
        errors.push({
          type: 'overlap',
          message: `轨道 ${track.id}: ${sorted[i].id} 与 ${sorted[i + 1].id} 重叠`,
          clipId: sorted[i].id,
          trackId: track.id,
        });
      }
    }
  }

  // 轨道 ID 检查 — clips 中的 trackId 必须指向存在的 track
  const trackIds = new Set(timeline.tracks.map((t) => t.id));
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (!trackIds.has(clip.trackId)) {
        errors.push({
          type: 'missing_track',
          message: `片段 ${clip.id} 引用了不存在的轨道 ${clip.trackId}`,
          clipId: clip.id,
          trackId: clip.trackId,
        });
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

function isMediaClip(clip: Clip): clip is MediaClip {
  return clip.type === 'video' || clip.type === 'audio' || clip.type === 'image';
}
