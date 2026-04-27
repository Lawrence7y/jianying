import type { Timeline, MediaClip } from '../../core/timeline-model/types';
import type { MediaAsset } from '../../core/project-model/projectTypes';
import type { FFmpegExportPlan, FFmpegExportSegment } from './index';

export function compileTimelineToPlan(
  timeline: Timeline,
  media: MediaAsset[],
  outputPath: string,
  options?: { format?: 'mp4' | 'mov'; codec?: 'h264' | 'h265'; bitrate?: string },
): FFmpegExportPlan {
  const mediaMap = new Map(media.map((m) => [m.id, m]));

  const segments: FFmpegExportSegment[] = [];
  const audioSegments: FFmpegExportSegment[] = [];

  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.type === 'subtitle') continue;

      const mc = clip as MediaClip;
      const asset = mediaMap.get(mc.mediaId);
      if (!asset) continue;

      const seg: FFmpegExportSegment = {
        mediaPath: asset.path,
        sourceIn: mc.sourceIn,
        sourceOut: mc.sourceOut,
        timelineIn: mc.timelineIn,
        timelineOut: mc.timelineOut,
      };

      if (track.type === 'video' || track.type === 'image') {
        segments.push(seg);
      } else if (track.type === 'audio' || track.type === 'bgm') {
        audioSegments.push(seg);
      }
    }
  }

  segments.sort((a, b) => a.timelineIn - b.timelineIn);
  audioSegments.sort((a, b) => a.timelineIn - b.timelineIn);

  return {
    segments,
    width: timeline.width,
    height: timeline.height,
    fps: timeline.fps,
    outputFormat: options?.format ?? 'mp4',
    outputPath,
    codec: options?.codec ?? 'h264',
    bitrate: options?.bitrate,
    hasAudio: audioSegments.length > 0,
    audioSegments,
  };
}
