import type { Tool, ToolResult } from '../types';

// Helper: 检查timeline是否存在
function checkTimeline(ctx: any): { ok: boolean; error?: ToolResult } {
  if (!ctx.timeline) {
    return { ok: false, error: { success: false, error: '没有时间线', tool: '' } };
  }
  return { ok: true };
}

export const timelineAddClipTool: Tool = {
  name: 'timeline.addClip',
  description: '从转写文本添加片段到时间线',
  category: 'normal',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
    transcriptSegmentIds: { type: 'array', description: '转写片段ID数组', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID', required: true },
    subtitleTrackId: { type: 'string', description: '字幕轨道ID（可选）' },
    appendToTimeline: { type: 'boolean', description: '是否追加到时间线末尾', required: true },
    paddingBefore: { type: 'number', description: '开头padding秒数' },
    paddingAfter: { type: 'number', description: '结尾padding秒数' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'timeline.addClip' };

    const ids = args.transcriptSegmentIds as string[];
    if (!ids || ids.length === 0) {
      return { success: false, error: '无选中文本片段', tool: 'timeline.addClip' };
    }

    // 解析选中的segments，计算sourceIn/sourceOut
    const allSegs = context.transcripts.flatMap((t: any) => t.segments);
    const selected = allSegs.filter((s: any) => ids.includes(s.id));
    if (selected.length === 0) {
      return { success: false, error: '未找到匹配的转写片段', tool: 'timeline.addClip' };
    }

    const sorted = [...selected].sort((a: any, b: any) => a.start - b.start);
    const sourceIn = Math.max(0, sorted[0].start - ((args.paddingBefore as number) ?? 0.2));
    const sourceOut = sorted[sorted.length - 1].end + ((args.paddingAfter as number) ?? 0.25);
    const text = sorted.map((s: any) => s.text).join('');
    const maxOut = Math.max(0, ...context.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut)));

    context.actions.addClipFromTranscript(args.mediaId, args.targetTrackId, sourceIn, sourceOut, maxOut, text, ids);

    return { success: true, data: { addedCount: ids.length, timelineIn: maxOut }, tool: 'timeline.addClip' };
  },
};

export const timelineAddClipsFromRangesTool: Tool = {
  name: 'timeline.addClipsFromRanges',
  description: '从素材范围添加片段到时间线',
  category: 'normal',
  parameters: {
    ranges: { type: 'array', description: '素材范围数组 [{mediaId, sourceIn, sourceOut}]', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID', required: true },
    appendToTimeline: { type: 'boolean', description: '是否追加', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const ranges = args.ranges as Array<{ mediaId: string; sourceIn: number; sourceOut: number }>;
    if (!ranges || ranges.length === 0) {
      return { success: false, error: 'ranges 不能为空', tool: 'timeline.addClipsFromRanges' };
    }
    context.actions.addClipsFromRanges(ranges);
    return { success: true, data: { addedCount: ranges.length }, tool: 'timeline.addClipsFromRanges' };
  },
};

export const timelineTrimClipTool: Tool = {
  name: 'timeline.trimClip',
  description: '裁剪时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    sourceIn: { type: 'number', description: '素材入点' },
    sourceOut: { type: 'number', description: '素材出点' },
    timelineIn: { type: 'number', description: '时间线入点' },
    timelineOut: { type: 'number', description: '时间线出点' },
    mode: { type: 'string', description: '裁剪模式: left/right/both', enum: ['left', 'right', 'both'] },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    if (!clipId) {
      return { success: false, error: '无片段 ID', tool: 'timeline.trimClip' };
    }
    if (args.timelineOut !== undefined) {
      context.actions.trimClip(clipId, args.timelineOut as number);
    }
    return { success: true, data: { clipId }, tool: 'timeline.trimClip' };
  },
};

export const timelineSplitClipTool: Tool = {
  name: 'timeline.splitClip',
  description: '分割时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    time: { type: 'number', description: '分割时间点（秒）', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    const time = args.time as number;
    if (!clipId || typeof time !== 'number') {
      return { success: false, error: '分割参数不完整', tool: 'timeline.splitClip' };
    }
    context.actions.splitClip(clipId, time);
    return { success: true, data: { clipId, time }, tool: 'timeline.splitClip' };
  },
};

export const timelineMoveClipTool: Tool = {
  name: 'timeline.moveClip',
  description: '移动时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID' },
    timelineIn: { type: 'number', description: '目标时间线位置', required: true },
    ripple: { type: 'boolean', description: '是否波纹移动' },
    snap: { type: 'boolean', description: '是否吸附' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    const timelineIn = args.timelineIn as number;
    if (!clipId || typeof timelineIn !== 'number') {
      return { success: false, error: '移动参数不完整', tool: 'timeline.moveClip' };
    }
    context.actions.moveClip(clipId, timelineIn);
    return { success: true, data: { clipId, timelineIn }, tool: 'timeline.moveClip' };
  },
};

export const timelineReorderClipsTool: Tool = {
  name: 'timeline.reorderClips',
  description: '重排时间线片段顺序',
  category: 'normal',
  parameters: {
    trackId: { type: 'string', description: '轨道ID', required: true },
    clipIds: { type: 'array', description: '片段ID新顺序数组', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const trackId = args.trackId as string;
    const clipIds = args.clipIds as string[];
    if (!trackId || !clipIds || clipIds.length === 0) {
      return { success: false, error: '重排参数不完整', tool: 'timeline.reorderClips' };
    }
    context.actions.reorderClips(trackId, clipIds);
    return { success: true, data: { trackId, reorderedCount: clipIds.length }, tool: 'timeline.reorderClips' };
  },
};

export const timelineDeleteClipsTool: Tool = {
  name: 'timeline.deleteClips',
  description: '删除时间线片段',
  category: 'dangerous',
  parameters: {
    clipIds: { type: 'array', description: '要删除的片段ID数组', required: true },
    ripple: { type: 'boolean', description: '是否波纹删除' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipIds = args.clipIds as string[];
    if (!clipIds || clipIds.length === 0) {
      return { success: false, error: '无片段 ID', tool: 'timeline.deleteClips' };
    }
    context.actions.deleteClips(clipIds);
    return { success: true, data: { deletedCount: clipIds.length }, tool: 'timeline.deleteClips' };
  },
};
