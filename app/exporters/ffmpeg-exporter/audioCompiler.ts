import type { Timeline, MediaClip } from '../../core/timeline-model/types';
import type { MediaAsset } from '../../core/project-model/projectTypes';
import type { FFmpegExportPlan, FFmpegExportSegment } from './index';

export function compileAudioOnlyPlan(
  timeline: Timeline,
  media: MediaAsset[],
  outputPath: string,
  format: 'mp3' | 'wav',
): FFmpegExportPlan {
  const mediaMap = new Map(media.map((m) => [m.id, m]));
  const segments: FFmpegExportSegment[] = [];

  for (const track of timeline.tracks) {
    if (track.type === 'subtitle') continue;
    for (const clip of track.clips) {
      if (clip.type === 'subtitle') continue;
      const mc = clip as MediaClip;
      const asset = mediaMap.get(mc.mediaId);
      if (!asset) continue;

      segments.push({
        mediaPath: asset.path,
        sourceIn: mc.sourceIn,
        sourceOut: mc.sourceOut,
        timelineIn: mc.timelineIn,
        timelineOut: mc.timelineOut,
      });
    }
  }

  segments.sort((a, b) => a.timelineIn - b.timelineIn);

  return {
    segments,
    width: timeline.width,
    height: timeline.height,
    fps: timeline.fps,
    outputFormat: format,
    outputPath,
    codec: 'h264',
    hasAudio: segments.length > 0,
    audioSegments: segments,
  };
}
