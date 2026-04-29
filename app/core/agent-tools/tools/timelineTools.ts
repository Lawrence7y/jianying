import type { Tool, ToolResult, ToolContext } from '../types';

// Timeline Tools - 时间线操作

export const timelineGetClipsTool: Tool = {
  name: 'timeline.getClips',
  description: '获取时间线上所有片段的列表',
  category: 'safe',
  parameters: {
    trackId: { type: 'string', description: '轨道ID（可选，不提供则返回所有轨道）', required: false },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const timeline = context.timeline;
    if (!timeline) {
      return { success: false, error: '没有时间线', tool: 'timeline.getClips' };
    }

    const clips = args.trackId
      ? timeline.tracks.find((t: any) => t.id === args.trackId)?.clips || []
      : timeline.tracks.flatMap((t: any) => t.clips);

    return {
      success: true,
      data: clips.map((c: any) => ({
        id: c.id,
        type: c.type,
        mediaId: c.mediaId,
        timelineIn: c.timelineIn,
        timelineOut: c.timelineOut,
        sourceIn: c.sourceIn,
        sourceOut: c.sourceOut,
        text: c.text,
      })),
      tool: 'timeline.getClips',
    };
  },
};

export const timelineGetTracksTool: Tool = {
  name: 'timeline.getTracks',
  description: '获取时间线轨道列表',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    const timeline = context.timeline;
    if (!timeline) {
      return { success: false, error: '没有时间线', tool: 'timeline.getTracks' };
    }

    return {
      success: true,
      data: timeline.tracks.map((t: any) => ({
        id: t.id,
        type: t.type,
        name: t.name,
        clipCount: t.clips.length,
        duration: Math.max(0, ...t.clips.map((c: any) => c.timelineOut)),
      })),
      tool: 'timeline.getTracks',
    };
  },
};

export const timelineGetStatsTool: Tool = {
  name: 'timeline.getStats',
  description: '获取时间线统计信息（总时长、片段数等）',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    const timeline = context.timeline;
    if (!timeline) {
      return { success: false, error: '没有时间线', tool: 'timeline.getStats' };
    }

    const totalDuration = Math.max(0, ...timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut)));
    const clipCount = timeline.tracks.reduce((sum: number, t: any) => sum + t.clips.length, 0);
    const videoClips = timeline.tracks.find((t: any) => t.type === 'video')?.clips.length || 0;
    const audioClips = timeline.tracks.find((t: any) => t.type === 'audio')?.clips.length || 0;
    const subtitleClips = timeline.tracks.find((t: any) => t.type === 'subtitle')?.clips.length || 0;

    return {
      success: true,
      data: { totalDuration, clipCount, videoClips, audioClips, subtitleClips },
      tool: 'timeline.getStats',
    };
  },
};
