import { useTaskStore } from '../store/taskStore';
import { useProjectStore } from '../store/projectStore';
import { useSettingsStore } from '../store/settingsStore';
import { showToast } from '../utils/toast';
import { startExport, getExportStatus } from './backendClient';
import type { Timeline, MediaClip } from '@core/timeline-model';
import type { MediaAsset } from '@core/project-model';

interface ExportOptions {
  format?: string;
  codec?: 'h264' | 'h265' | 'copy';
  outputPath?: string;
  fps?: number;
  bitrate?: string;
  includeSubtitles?: boolean;
}

interface FFmpegExportSegment {
  mediaPath: string; sourceIn: number; sourceOut: number;
  timelineIn: number; timelineOut: number;
  hasAudio?: boolean;
  volume?: number;
}
interface FFmpegSubtitleSegment {
  text: string; startTime: number; endTime: number;
  style?: Record<string, unknown>;
}
interface FFmpegExportPlan {
  segments: FFmpegExportSegment[]; width: number; height: number; fps: number;
  outputFormat: string; outputPath: string; codec: string;
  hasAudio: boolean; audioSegments: FFmpegExportSegment[];
  multiMedia?: boolean;
  bitrate?: string;
  subtitleSegments?: FFmpegSubtitleSegment[];
}

function getUniqueMediaIds(clips: MediaClip[]): number {
  return new Set(clips.map(c => c.mediaId)).size;
}

function getTimelineMediaClips(timeline: Timeline): MediaClip[] {
  const clips: MediaClip[] = [];
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.type !== 'subtitle') {
        clips.push(clip as MediaClip);
      }
    }
  }
  return clips;
}

function getTimelineVisualMediaClips(timeline: Timeline): MediaClip[] {
  const clips: MediaClip[] = [];
  for (const track of timeline.tracks) {
    if (track.type !== 'video' && track.type !== 'image') continue;
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'subtitle' && !clip.disabled) {
        clips.push(clip as MediaClip);
      }
    }
  }
  return clips;
}

export function compilePlan(timeline: Timeline, media: MediaAsset[], outputPath: string, options?: ExportOptions): FFmpegExportPlan {
  const mediaMap = new Map(media.map((m) => [m.id, m]));
  const segments: FFmpegExportSegment[] = [];
  const audioSegments: FFmpegExportSegment[] = [];
  const isAudioOnly = options?.format === 'mp3' || options?.format === 'wav';

  for (const track of timeline.tracks) {
    if (track.muted) continue;
    if (isAudioOnly && track.type === 'subtitle') continue;
    for (const clip of track.clips) {
      if (clip.type === 'subtitle') continue;
      if (clip.disabled) continue;
      const mc = clip as MediaClip;
      const asset = mediaMap.get(mc.mediaId);
      if (!asset) continue;
      const hasAudio = (asset.channels ?? 0) > 0;
      const seg: FFmpegExportSegment = {
        mediaPath: asset.path, sourceIn: mc.sourceIn, sourceOut: mc.sourceOut,
        timelineIn: mc.timelineIn, timelineOut: mc.timelineOut,
        hasAudio,
        volume: mc.volume ?? 1,
      };
      if (isAudioOnly || track.type === 'audio' || track.type === 'bgm') audioSegments.push(seg);
      if (!isAudioOnly && (track.type === 'video' || track.type === 'image')) segments.push(seg);
    }
  }
  segments.sort((a, b) => a.timelineIn - b.timelineIn);
  audioSegments.sort((a, b) => a.timelineIn - b.timelineIn);

  const multiMedia = getUniqueMediaIds(getTimelineVisualMediaClips(timeline)) > 1;

  const plan: FFmpegExportPlan = {
    segments: isAudioOnly ? audioSegments : segments,
    width: timeline.width, height: timeline.height,
    fps: options?.fps ?? timeline.fps,
    outputFormat: options?.format ?? 'mp4', outputPath,
    codec: options?.codec ?? 'h264',
    hasAudio: audioSegments.length > 0,
    audioSegments: isAudioOnly ? audioSegments : audioSegments,
    multiMedia,
    bitrate: options?.bitrate,
  };

  if (options?.includeSubtitles && !isAudioOnly) {
    const subtitleTrack = timeline.tracks.find(tr => tr.id === 'track_subtitle_main');
    if (subtitleTrack) {
      plan.subtitleSegments = subtitleTrack.clips
        .filter(c => c.type === 'subtitle')
        .map(c => ({
          text: (c as any).text,
          startTime: c.timelineIn,
          endTime: c.timelineOut,
          style: (c as any).style,
        }));
    }
  }

  return plan;
}

export async function exportVideo(options?: ExportOptions): Promise<string | null> {
  const pf = useProjectStore.getState().projectFile;
  if (!pf) throw new Error('No project open');

  const taskStore = useTaskStore.getState();
  const task = taskStore.createTask('export_video');
  taskStore.markRunning(task.id);

  const format = options?.format ?? 'mp4';
  const settingsState = useSettingsStore.getState();
  const defaultDir = settingsState.defaultExportPath || pf.settingsSnapshot.export.outputPath;
  const outputPath = options?.outputPath ?? `${defaultDir}/output.${format}`;

  // Read export settings from settingsStore
  const exportSettings = useSettingsStore.getState().exportSettings;
  const fpsOverride = exportSettings.frameRate ? parseInt(exportSettings.frameRate, 10) : undefined;
  const bitrateOverride = exportSettings.videoBitrate || undefined;

  const plan = compilePlan(pf.timeline, pf.media, outputPath, {
    ...options,
    format,
    codec: (options?.codec as any) ?? 'h264',
    fps: fpsOverride,
    bitrate: bitrateOverride,
  });

  if (plan.multiMedia) {
    const uniqueCount = getUniqueMediaIds(getTimelineVisualMediaClips(pf.timeline));
    taskStore.appendLog(task.id, `检测到多素材 (${plan.segments.length} 个片段，${uniqueCount} 个素材源)`);
    if (options?.codec === 'copy') {
      taskStore.markFailed(task.id, '多素材导出不支持 codec=copy，请使用 h264');
      throw new Error('多素材导出不支持 codec=copy，请使用 h264');
    }
    const mediaMap = new Map(pf.media.map(m => [m.id, m]));
    for (const track of pf.timeline.tracks) {
      for (const clip of track.clips) {
        if (clip.type === 'subtitle') continue;
        const mc = clip as MediaClip;
        const asset = mediaMap.get(mc.mediaId);
        if (!asset || asset.missing) {
          taskStore.markFailed(task.id, `素材不可用: ${mc.mediaId}`);
          throw new Error(`素材不可用: ${mc.mediaId}`);
        }
      }
    }
    plan.codec = 'h264';
    taskStore.appendLog(task.id, '使用 normalized segment 多素材导出模式');
  } else {
    taskStore.appendLog(task.id, '单素材导出模式');
  }

  try {
    const result = await startExport(plan);
    return new Promise((resolve, reject) => {
      const poll = setInterval(async () => {
        const status = await getExportStatus(result.jobId);
        taskStore.updateProgress(task.id, status.progress, status.status);
        if (status.status === 'success') { clearInterval(poll); taskStore.markSuccess(task.id); showToast('导出完成', 'success'); resolve(status.outputPath ?? null); }
        if (status.status === 'failed') { clearInterval(poll); taskStore.markFailed(task.id, status.error || ''); showToast('导出失败', 'error'); reject(new Error(status.error)); }
      }, 500);
    });
  } catch (e: any) {
    taskStore.markFailed(task.id, e.message);
    showToast('导出失败', 'error');
    throw e;
  }
}
