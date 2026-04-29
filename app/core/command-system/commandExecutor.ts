import type { AiCommandEnvelope, AiCommandExecutionResult, CommandContext, CommandPreview } from './commandTypes';
import { validateCommand } from './commandValidator';
import type { ValidationResult } from './commandValidator';
import { addTrace } from './commandTrace';
import type { SelectedSegment } from '../project-model/projectTypes';

export interface AiCommandExecutor {
  validate(command: AiCommandEnvelope, context: CommandContext): ValidationResult;
  preview(command: AiCommandEnvelope, context: CommandContext): CommandPreview;
  execute(command: AiCommandEnvelope, context: CommandContext): Promise<AiCommandExecutionResult>;
}

export interface AiCommandExecutorCallbacks {
  onSelectTranscript?: (ids: string[]) => void;
  onAddClipFromTranscript?: (mediaId: string, sourceIn: number, sourceOut: number, timelineIn: number, text: string, ids: string[]) => void;
  onAddSegmentsToTimeline?: (segments: SelectedSegment[]) => void;
  onDeleteClip?: (clipIds: string[]) => void;
  onTrimClip?: (clipId: string, timelineOut: number) => void;
  onSplitClip?: (clipId: string, time: number) => void;
  onMoveClip?: (clipId: string, timelineIn: number) => void;
  onReorderClips?: (trackId: string, clipIds: string[]) => void;
  onExportVideo?: () => void | Promise<void>;
  onExportAudio?: () => void | Promise<void>;
  onExportJianying?: () => void | Promise<void>;
  onAddClipsFromRanges?: (ranges: Array<{mediaId: string; sourceIn: number; sourceOut: number}>) => void;
  onRemoveSilence?: (mediaId: string, options: { thresholdDb?: number; minSilenceDuration?: number; paddingBefore?: number; paddingAfter?: number }) => void | Promise<void>;
  onRemoveFillerWords?: (fillerSegmentIds: string[]) => void;
  onExtractHighlights?: (options: { mediaIds?: string[]; targetDuration?: number; maxSegments?: number; criteria?: string[]; createTimeline?: boolean }) => void;
  onCompressToDuration?: (targetDuration: number, strategy: string) => void;
  onGenerateSubtitles?: (transcriptDocumentId: string, options: { maxLines?: number; maxCharsPerLine?: number }) => void;
  onGenerateTitle?: () => void;
  onGenerateCoverCopy?: () => void;
  onCreateExportJob?: (targets: Array<{ format: string; presetId?: string }>) => void | Promise<void>;
}

const IMPLEMENTED_TYPES = new Set([
  'create_clip_from_transcript', 'create_clips_from_ranges', 'delete_clip',
  'trim_clip', 'split_clip', 'move_clip', 'reorder_clips',
  'export_final_video', 'export_jianying_draft', 'export_audio_only',
  'remove_silence', 'remove_filler_words', 'extract_highlights',
  'compress_to_duration', 'generate_subtitles', 'generate_title',
  'generate_cover_copy', 'create_export_job', 'ask_clarification',
]);

export function createCommandExecutor(
  callbacks: AiCommandExecutorCallbacks = {},
): AiCommandExecutor {
  const {
    onSelectTranscript,
    onAddClipFromTranscript,
    onAddSegmentsToTimeline,
    onDeleteClip,
    onTrimClip,
    onSplitClip,
    onMoveClip,
    onReorderClips,
    onExportVideo,
    onExportAudio,
    onExportJianying,
    onAddClipsFromRanges,
    onRemoveSilence,
    onRemoveFillerWords,
    onExtractHighlights,
    onCompressToDuration,
    onGenerateSubtitles,
    onGenerateTitle,
    onGenerateCoverCopy,
    onCreateExportJob,
  } = callbacks;

  function resolveSelectedSegments(ids: string[], context: CommandContext): SelectedSegment[] {
    const selected: SelectedSegment[] = [];
    for (const transcript of context.transcripts) {
      for (const segment of transcript.segments) {
        if (ids.includes(segment.id)) {
          selected.push({
            mediaId: transcript.mediaId,
            transcriptId: transcript.id,
            segmentId: segment.id,
            text: segment.text,
            start: segment.start,
            end: segment.end,
            orderIndex: selected.length,
          });
        }
      }
    }
    return selected;
  }

  return {
    validate(command: AiCommandEnvelope, context: CommandContext): ValidationResult {
      return validateCommand(command, context);
    },

    preview(command: AiCommandEnvelope, context: CommandContext): CommandPreview {
      const affectedClipIds: string[] = [];
      const affectedTrackIds: string[] = [];
      const payload = command.payload as Record<string, unknown>;
      if (typeof payload.clipId === 'string') affectedClipIds.push(payload.clipId);
      if (Array.isArray(payload.clipIds)) affectedClipIds.push(...(payload.clipIds as string[]));
      if (typeof payload.targetTrackId === 'string') affectedTrackIds.push(payload.targetTrackId);
      return { commandId: command.id, summary: command.reason ?? `执行 ${command.type}`, affectedClipIds, affectedTrackIds, warnings: [] };
    },

    async execute(command: AiCommandEnvelope, context: CommandContext): Promise<AiCommandExecutionResult> {
      const validation = validateCommand(command, context);
      if (!validation.valid) {
        addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '命令校验失败' });
        return { commandId: command.id, status: 'failed', message: '命令校验失败', errors: validation.errors };
      }

      if (!IMPLEMENTED_TYPES.has(command.type)) {
        addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: `命令类型尚未实现: ${command.type}` });
        return { commandId: command.id, status: 'failed', message: `命令类型尚未实现: ${command.type}` };
      }

      const payload = command.payload as Record<string, any>;

      addTrace(command.id, 'executor', `开始执行: ${command.type}`);

      switch (command.type) {
        case 'create_clip_from_transcript': {
          const ids = payload.transcriptSegmentIds as string[];
          if (!ids || ids.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无选中文本片段' });
            return { commandId: command.id, status: 'failed', message: '无选中文本片段' };
          }
          onSelectTranscript?.(ids);
          const mediaId = (payload.mediaId as string) || '';
          if (payload.appendToTimeline && onAddSegmentsToTimeline) {
            const segments = resolveSelectedSegments(ids, context);
            if (segments.length > 0) onAddSegmentsToTimeline(segments);
          } else if (payload.appendToTimeline && mediaId && onAddClipFromTranscript) {
            const allSegs = context.transcripts.flatMap((t: any) => t.segments);
            const selected = allSegs.filter((s: any) => ids.includes(s.id));
            if (selected.length > 0) {
              const sorted = [...selected].sort((a: any, b: any) => a.start - b.start);
              const sourceIn = Math.max(0, sorted[0].start - ((payload.paddingBefore as number) ?? 0.2));
              const sourceOut = sorted[sorted.length - 1].end + ((payload.paddingAfter as number) ?? 0.25);
              const text = sorted.map((s: any) => s.text).join('');
              const maxOut = Math.max(0, ...context.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut)));
              onAddClipFromTranscript(mediaId, sourceIn, sourceOut, maxOut, text, ids);
            }
          }
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已选择 ${ids.length} 个文本片段` };
        }
        case 'delete_clip': {
          const clipIds = payload.clipIds as string[];
          if (!clipIds || clipIds.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无片段 ID' });
            return { commandId: command.id, status: 'failed', message: '无片段 ID' };
          }
          onDeleteClip?.(clipIds);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已删除 ${clipIds.length} 个片段` };
        }
        case 'trim_clip': {
          const clipId = payload.clipId as string;
          if (!clipId) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无片段 ID' });
            return { commandId: command.id, status: 'failed', message: '无片段 ID' };
          }
          if (payload.timelineOut !== undefined) onTrimClip?.(clipId, payload.timelineOut);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '片段已裁剪' };
        }
        case 'split_clip': {
          const clipId = payload.clipId as string;
          const time = payload.time as number;
          if (!clipId || typeof time !== 'number') {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '参数不完整' });
            return { commandId: command.id, status: 'failed', message: '分割参数不完整' };
          }
          onSplitClip?.(clipId, time);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已在 ${time.toFixed(2)}s 处分割片段` };
        }
        case 'move_clip': {
          const clipId = payload.clipId as string;
          const timelineIn = payload.timelineIn as number;
          if (!clipId || typeof timelineIn !== 'number') {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '参数不完整' });
            return { commandId: command.id, status: 'failed', message: '移动参数不完整' };
          }
          onMoveClip?.(clipId, timelineIn);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `片段已移动到 ${timelineIn.toFixed(2)}s` };
        }
        case 'reorder_clips': {
          const trackId = payload.trackId as string;
          const clipIds = payload.clipIds as string[];
          if (!trackId || !clipIds || clipIds.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '参数不完整' });
            return { commandId: command.id, status: 'failed', message: '重排参数不完整' };
          }
          onReorderClips?.(trackId, clipIds);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已重排 ${clipIds.length} 个片段` };
        }
        case 'create_clips_from_ranges': {
          const ranges = payload.ranges as Array<{mediaId: string; sourceIn: number; sourceOut: number}>;
          if (!ranges || ranges.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无素材范围' });
            return { commandId: command.id, status: 'failed', message: 'ranges 不能为空' };
          }
          if (!onAddClipsFromRanges) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '回调未接入' });
            return { commandId: command.id, status: 'failed', message: '自动添加素材功能未接入' };
          }
          onAddClipsFromRanges(ranges);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已添加 ${ranges.length} 个素材片段` };
        }
        case 'export_final_video':
          await onExportVideo?.();
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '已发起 MP4 导出任务' };
        case 'export_audio_only':
          await onExportAudio?.();
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '已发起音频导出任务' };
        case 'export_jianying_draft':
          if (!onExportJianying) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '剪映导出回调未接入' });
            return { commandId: command.id, status: 'failed', message: '剪映草稿导出功能未就绪' };
          }
          addTrace(command.id, 'executor', `开始执行: 剪映草稿导出`);
          try {
            await onExportJianying();
            addTrace(command.id, 'executor', `执行成功: 剪映草稿导出`);
            return { commandId: command.id, status: 'success', message: '剪映草稿导出成功 (Skill/JyProject)' };
          } catch (e: any) {
            addTrace(command.id, 'executor', `执行失败: 剪映草稿导出`, { error: e.message });
            return { commandId: command.id, status: 'failed', message: `剪映草稿导出失败: ${e.message}` };
          }
        case 'remove_silence': {
          const mediaId = payload.mediaId as string;
          if (!mediaId) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无媒体 ID' });
            return { commandId: command.id, status: 'failed', message: '无媒体 ID' };
          }
          if (!onRemoveSilence) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '静音移除回调未接入' });
            return { commandId: command.id, status: 'failed', message: '静音移除功能未就绪' };
          }
          try {
            await onRemoveSilence(mediaId, {
              thresholdDb: payload.thresholdDb,
              minSilenceDuration: payload.minSilenceDuration,
              paddingBefore: payload.paddingBefore,
              paddingAfter: payload.paddingAfter,
            });
            addTrace(command.id, 'executor', `执行成功: ${command.type}`);
            return { commandId: command.id, status: 'success', message: '静音检测完成' };
          } catch (e: any) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: e.message });
            return { commandId: command.id, status: 'failed', message: `静音移除失败: ${e.message}` };
          }
        }
        case 'remove_filler_words': {
          const fillerSegmentIds = payload.fillerSegmentIds as string[];
          if (!fillerSegmentIds || fillerSegmentIds.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无语气词片段 ID' });
            return { commandId: command.id, status: 'failed', message: '无语气词片段 ID' };
          }
          onRemoveFillerWords?.(fillerSegmentIds);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已移除 ${fillerSegmentIds.length} 个语气词片段` };
        }
        case 'extract_highlights': {
          if (!onExtractHighlights) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '高光提取回调未接入' });
            return { commandId: command.id, status: 'failed', message: '高光提取功能未就绪' };
          }
          onExtractHighlights({
            mediaIds: payload.mediaIds,
            targetDuration: payload.targetDuration,
            maxSegments: payload.maxSegments,
            criteria: payload.criteria,
            createTimeline: payload.createTimeline,
          });
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '高光片段提取完成' };
        }
        case 'compress_to_duration': {
          const targetDuration = payload.targetDuration as number;
          if (typeof targetDuration !== 'number' || targetDuration <= 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '目标时长无效' });
            return { commandId: command.id, status: 'failed', message: '目标时长无效' };
          }
          const strategy = (payload.strategy as string) || 'auto';
          onCompressToDuration?.(targetDuration, strategy);
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: `已压缩到 ${targetDuration}s` };
        }
        case 'generate_subtitles': {
          const transcriptDocumentId = payload.transcriptDocumentId as string;
          if (!transcriptDocumentId) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无转写文档 ID' });
            return { commandId: command.id, status: 'failed', message: '无转写文档 ID' };
          }
          onGenerateSubtitles?.(transcriptDocumentId, {
            maxLines: payload.maxLines,
            maxCharsPerLine: payload.maxCharsPerLine,
          });
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '字幕生成完成' };
        }
        case 'generate_title':
          onGenerateTitle?.();
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '标题生成完成' };
        case 'generate_cover_copy':
          onGenerateCoverCopy?.();
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '封面文案生成完成' };
        case 'create_export_job': {
          const targets = payload.targets as Array<{ format: string; presetId?: string }>;
          if (!targets || targets.length === 0) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '无导出目标' });
            return { commandId: command.id, status: 'failed', message: '无导出目标' };
          }
          if (!onCreateExportJob) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: '导出任务回调未接入' });
            return { commandId: command.id, status: 'failed', message: '导出任务功能未就绪' };
          }
          try {
            await onCreateExportJob(targets);
            addTrace(command.id, 'executor', `执行成功: ${command.type}`);
            return { commandId: command.id, status: 'success', message: `已创建 ${targets.length} 个导出任务` };
          } catch (e: any) {
            addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: e.message });
            return { commandId: command.id, status: 'failed', message: `导出任务创建失败: ${e.message}` };
          }
        }
        case 'ask_clarification':
          addTrace(command.id, 'executor', `执行成功: ${command.type}`);
          return { commandId: command.id, status: 'success', message: '已请求澄清' };
        default:
          addTrace(command.id, 'executor', `执行失败: ${command.type}`, { error: `未实现: ${command.type}` });
          return { commandId: command.id, status: 'failed', message: `未实现: ${command.type}` };
      }
    },
  };
}
