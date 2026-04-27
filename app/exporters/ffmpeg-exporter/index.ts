import type { Seconds } from '@core/timeline-model';

export interface FFmpegExportSegment {
  mediaPath: string;
  sourceIn: Seconds;
  sourceOut: Seconds;
  timelineIn: Seconds;
  timelineOut: Seconds;
}

export interface FFmpegExportPlan {
  segments: FFmpegExportSegment[];
  width: number;
  height: number;
  fps: number;
  outputFormat: 'mp4' | 'mov' | 'mp3' | 'wav';
  outputPath: string;
  codec: 'h264' | 'h265';
  bitrate?: string;
  hasAudio: boolean;
  audioSegments: FFmpegExportSegment[];
}
