import type { Tool, ToolResult } from '../types';

export const exportJianyingDraftTool: Tool = {
  name: 'export.jianyingDraft',
  description: '导出剪映草稿',
  category: 'dangerous',
  parameters: {
    outputPath: { type: 'string', description: '输出路径（可选）' },
    openInJianying: { type: 'boolean', description: '导出后打开剪映' },
    compatibleVersion: { type: 'string', description: '兼容版本（如 jianying-windows-5.9）' },
    includeSubtitles: { type: 'boolean', description: '包含字幕' },
    includeAudio: { type: 'boolean', description: '包含音频' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      await context.actions.exportJianying();
      return { success: true, data: { format: 'jianying_draft' }, tool: 'export.jianyingDraft' };
    } catch (e: any) {
      return { success: false, error: `剪映草稿导出失败: ${e.message}`, tool: 'export.jianyingDraft' };
    }
  },
};

export const exportVideoTool: Tool = {
  name: 'export.video',
  description: '导出MP4/MOV视频',
  category: 'dangerous',
  parameters: {
    presetId: { type: 'string', description: '预设ID' },
    format: { type: 'string', description: '格式: mp4/mov', enum: ['mp4', 'mov'] },
    resolution: { type: 'string', description: '分辨率: 1080p/720p/custom', enum: ['1080p', '720p', 'custom'] },
    width: { type: 'number', description: '宽度（custom时）' },
    height: { type: 'number', description: '高度（custom时）' },
    fps: { type: 'number', description: '帧率' },
    codec: { type: 'string', description: '编码: h264/h265', enum: ['h264', 'h265'] },
    bitrate: { type: 'string', description: '码率' },
    outputPath: { type: 'string', description: '输出路径' },
    openFolderAfterExport: { type: 'boolean', description: '导出后打开文件夹' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      await context.actions.exportVideo();
      return { success: true, data: { format: args.format || 'mp4' }, tool: 'export.video' };
    } catch (e: any) {
      return { success: false, error: `视频导出失败: ${e.message}`, tool: 'export.video' };
    }
  },
};

export const exportAudioTool: Tool = {
  name: 'export.audio',
  description: '导出音频文件（MP3/WAV）',
  category: 'dangerous',
  parameters: {
    outputPath: { type: 'string', description: '输出路径' },
    format: { type: 'string', description: '格式: mp3/wav', enum: ['mp3', 'wav'] },
    bitrate: { type: 'string', description: '码率' },
    openFolderAfterExport: { type: 'boolean', description: '导出后打开文件夹' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      await context.actions.exportAudio();
      return { success: true, data: { format: args.format || 'mp3' }, tool: 'export.audio' };
    } catch (e: any) {
      return { success: false, error: `音频导出失败: ${e.message}`, tool: 'export.audio' };
    }
  },
};

export const exportCreateJobTool: Tool = {
  name: 'export.createJob',
  description: '创建批量导出任务',
  category: 'dangerous',
  parameters: {
    targets: { type: 'array', description: '导出目标数组 [{format, presetId}]', required: true },
    presetId: { type: 'string', description: '全局预设ID' },
    outputRoot: { type: 'string', description: '输出根目录' },
    addToQueue: { type: 'boolean', description: '添加到队列' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const targets = args.targets as Array<{ format: string; presetId?: string }>;
    if (!targets || targets.length === 0) {
      return { success: false, error: '无导出目标', tool: 'export.createJob' };
    }
    try {
      await context.actions.createExportJob(targets);
      return { success: true, data: { jobCount: targets.length }, tool: 'export.createJob' };
    } catch (e: any) {
      return { success: false, error: `导出任务创建失败: ${e.message}`, tool: 'export.createJob' };
    }
  },
};
