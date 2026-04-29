import type { Tool, ToolResult } from '../types';

export const smartRemoveSilenceTool: Tool = {
  name: 'smart.removeSilence',
  description: '检测并移除素材中的静音段',
  category: 'dangerous',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
    thresholdDb: { type: 'number', description: '静音阈值(dB)，默认-30' },
    minSilenceDuration: { type: 'number', description: '最小静音时长(秒)，默认0.5' },
    paddingBefore: { type: 'number', description: '开头保留padding(秒)' },
    paddingAfter: { type: 'number', description: '结尾保留padding(秒)' },
    applyToTimeline: { type: 'boolean', description: '是否应用到时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const mediaId = args.mediaId as string;
    if (!mediaId) {
      return { success: false, error: '无媒体 ID', tool: 'smart.removeSilence' };
    }
    try {
      await context.actions.removeSilence(mediaId, {
        thresholdDb: args.thresholdDb,
        minSilenceDuration: args.minSilenceDuration,
        paddingBefore: args.paddingBefore,
        paddingAfter: args.paddingAfter,
      });
      return { success: true, data: { mediaId }, tool: 'smart.removeSilence' };
    } catch (e: any) {
      return { success: false, error: `静音移除失败: ${e.message}`, tool: 'smart.removeSilence' };
    }
  },
};

export const smartRemoveFillerWordsTool: Tool = {
  name: 'smart.removeFillerWords',
  description: '移除语气词片段',
  category: 'dangerous',
  parameters: {
    transcriptDocumentIds: { type: 'array', description: '转写文档ID数组', required: true },
    fillerWords: { type: 'array', description: '要移除的语气词列表', required: true },
    aggressiveness: { type: 'string', description: '强度: low/medium/high', enum: ['low', 'medium', 'high'], required: true },
    applyToTimeline: { type: 'boolean', description: '是否应用到时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const fillerSegmentIds = args.fillerSegmentIds as string[];
    if (!fillerSegmentIds || fillerSegmentIds.length === 0) {
      return { success: false, error: '无语气词片段 ID', tool: 'smart.removeFillerWords' };
    }
    context.actions.removeFillerWords(fillerSegmentIds);
    return { success: true, data: { removedCount: fillerSegmentIds.length }, tool: 'smart.removeFillerWords' };
  },
};

export const smartExtractHighlightsTool: Tool = {
  name: 'smart.extractHighlights',
  description: '提取高光片段',
  category: 'normal',
  parameters: {
    mediaIds: { type: 'array', description: '素材ID数组', required: true },
    targetDuration: { type: 'number', description: '目标总时长(秒)' },
    maxSegments: { type: 'number', description: '最大片段数' },
    criteria: { type: 'array', description: '提取标准关键词', required: true },
    createMarkers: { type: 'boolean', description: '是否创建标记', required: true },
    createTimeline: { type: 'boolean', description: '是否创建时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      context.actions.extractHighlights({
        mediaIds: args.mediaIds,
        targetDuration: args.targetDuration,
        maxSegments: args.maxSegments,
        criteria: args.criteria,
        createTimeline: args.createTimeline,
      });
      return { success: true, data: { criteria: args.criteria }, tool: 'smart.extractHighlights' };
    } catch (e: any) {
      return { success: false, error: `高光提取失败: ${e.message}`, tool: 'smart.extractHighlights' };
    }
  },
};

export const smartCompressDurationTool: Tool = {
  name: 'smart.compressDuration',
  description: '压缩视频到目标时长',
  category: 'normal',
  parameters: {
    targetDuration: { type: 'number', description: '目标时长(秒)', required: true },
    strategy: { type: 'string', description: '策略: remove_silence/remove_redundancy/keep_highlights/balanced', enum: ['remove_silence', 'remove_redundancy', 'keep_highlights', 'balanced'], required: true },
    preserveRequiredClips: { type: 'array', description: '必须保留的片段ID' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const targetDuration = args.targetDuration as number;
    if (typeof targetDuration !== 'number' || targetDuration <= 0) {
      return { success: false, error: '目标时长无效', tool: 'smart.compressDuration' };
    }
    const strategy = (args.strategy as string) || 'balanced';
    context.actions.compressToDuration(targetDuration, strategy);
    return { success: true, data: { targetDuration, strategy }, tool: 'smart.compressDuration' };
  },
};
