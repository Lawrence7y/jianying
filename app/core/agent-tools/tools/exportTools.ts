import type { Tool, ToolResult, ToolContext } from '../types';

export const exportGetCapabilitiesTool: Tool = {
  name: 'export.getCapabilities',
  description: '获取当前可用的导出选项',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    return {
      success: true,
      data: {
        formats: ['jianying_draft', 'mp4', 'mov', 'mp3', 'wav'],
        requiresTimeline: true,
        notes: '剪映草稿导出需要配置CLI/Skill路径',
      },
      tool: 'export.getCapabilities',
    };
  },
};

// Note: Actual export tools (export.jianyingDraft, export.video, etc.)
// will be registered from the frontend layer because they need access to
// Electron APIs and exportService
