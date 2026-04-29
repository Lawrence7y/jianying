import type { Tool, ToolResult } from '../types';

export const generateSubtitlesTool: Tool = {
  name: 'generate.subtitles',
  description: '根据转写文档生成字幕片段',
  category: 'normal',
  parameters: {
    transcriptDocumentId: { type: 'string', description: '转写文档ID', required: true },
    targetTrackId: { type: 'string', description: '字幕轨道ID', required: true },
    maxLines: { type: 'number', description: '每屏最大行数', required: true },
    maxCharsPerLine: { type: 'number', description: '每行最大字符数', required: true },
    styleId: { type: 'string', description: '字幕样式ID（可选）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const transcriptDocumentId = args.transcriptDocumentId as string;
    if (!transcriptDocumentId) {
      return { success: false, error: '无转写文档 ID', tool: 'generate.subtitles' };
    }
    try {
      context.actions.generateSubtitles(transcriptDocumentId, {
        maxLines: args.maxLines,
        maxCharsPerLine: args.maxCharsPerLine,
      });
      return { success: true, data: { transcriptDocumentId }, tool: 'generate.subtitles' };
    } catch (e: any) {
      return { success: false, error: `字幕生成失败: ${e.message}`, tool: 'generate.subtitles' };
    }
  },
};

export const generateTitleTool: Tool = {
  name: 'generate.title',
  description: '根据时间线内容生成视频标题',
  category: 'normal',
  parameters: {
    timelineId: { type: 'string', description: '时间线ID', required: true },
    count: { type: 'number', description: '生成标题数量', required: true },
    style: { type: 'string', description: '风格: direct/curiosity/dramatic/knowledge/social', enum: ['direct', 'curiosity', 'dramatic', 'knowledge', 'social'], required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    context.actions.generateTitle();
    return { success: true, data: { count: args.count, style: args.style }, tool: 'generate.title' };
  },
};

export const generateCoverCopyTool: Tool = {
  name: 'generate.coverCopy',
  description: '生成封面文案',
  category: 'normal',
  parameters: {
    timelineId: { type: 'string', description: '时间线ID', required: true },
    count: { type: 'number', description: '生成数量', required: true },
    maxChars: { type: 'number', description: '最大字符数', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    context.actions.generateCoverCopy();
    return { success: true, data: { count: args.count, maxChars: args.maxChars }, tool: 'generate.coverCopy' };
  },
};
