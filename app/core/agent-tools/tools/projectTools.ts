import type { Tool, ToolResult, ToolContext } from '../types';

export const projectGetStatusTool: Tool = {
  name: 'project.getStatus',
  description: '获取当前项目的整体状态',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    const pf = context.projectFile;
    if (!pf) {
      return { success: false, error: '没有打开的项目', tool: 'project.getStatus' };
    }

    return {
      success: true,
      data: {
        name: pf.project?.name,
        mediaCount: context.media?.length || 0,
        transcriptCount: context.transcripts?.length || 0,
        timelineClipCount: context.timeline?.tracks?.reduce((sum: number, t: any) => sum + (t.clips?.length || 0), 0) || 0,
        totalDuration: context.timeline ? Math.max(0, ...context.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut))) : 0,
        isDirty: false, // Would need to get from store
      },
      tool: 'project.getStatus',
    };
  },
};

export const projectGetSettingsTool: Tool = {
  name: 'project.getSettings',
  description: '获取项目设置信息',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    return {
      success: true,
      data: {
        ai: context.settings?.ai || {},
        export: context.settings?.export || {},
        transcription: context.settings?.transcription || {},
      },
      tool: 'project.getSettings',
    };
  },
};
