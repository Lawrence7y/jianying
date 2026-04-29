import type { Tool, ToolResult, ToolContext } from '../types';

export const mediaGetListTool: Tool = {
  name: 'media.getList',
  description: '获取项目中所有素材的列表',
  category: 'safe',
  parameters: {
    type: { type: 'string', description: '筛选类型: video/audio/image', required: false },
  },
  handler: async (args, context): Promise<ToolResult> => {
    let media = context.media || [];
    if (args.type) {
      media = media.filter((m: any) => m.type === args.type);
    }

    return {
      success: true,
      data: media.map((m: any) => ({
        id: m.id,
        name: m.name,
        type: m.type,
        duration: m.duration,
        width: m.width,
        height: m.height,
        hasTranscript: context.transcripts?.some((t: any) => t.mediaId === m.id),
      })),
      tool: 'media.getList',
    };
  },
};

export const mediaGetInfoTool: Tool = {
  name: 'media.getInfo',
  description: '获取单个素材的详细信息',
  category: 'safe',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const media = context.media?.find((m: any) => m.id === args.mediaId);
    if (!media) {
      return { success: false, error: `素材 ${args.mediaId} 不存在`, tool: 'media.getInfo' };
    }

    const transcript = context.transcripts?.find((t: any) => t.mediaId === args.mediaId);

    return {
      success: true,
      data: {
        ...media,
        transcript: transcript ? {
          segmentCount: transcript.segments.length,
          language: transcript.language,
          preview: transcript.segments.slice(0, 3).map((s: any) => s.text),
        } : null,
      },
      tool: 'media.getInfo',
    };
  },
};

export const mediaSearchTranscriptTool: Tool = {
  name: 'media.searchTranscript',
  description: '在所有转写文本中搜索关键词',
  category: 'safe',
  parameters: {
    keyword: { type: 'string', description: '搜索关键词', required: true },
    mediaId: { type: 'string', description: '限制搜索特定素材（可选）', required: false },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const results: any[] = [];
    const transcripts = context.transcripts || [];

    for (const t of transcripts) {
      if (args.mediaId && t.mediaId !== args.mediaId) continue;

      const matched = t.segments.filter((s: any) => s.text.includes(args.keyword));
      if (matched.length > 0) {
        results.push({
          mediaId: t.mediaId,
          mediaName: context.media?.find((m: any) => m.id === t.mediaId)?.name,
          matches: matched.map((s: any) => ({
            segmentId: s.id,
            text: s.text,
            start: s.start,
            end: s.end,
          })),
        });
      }
    }

    return {
      success: true,
      data: { keyword: args.keyword, totalMatches: results.reduce((sum, r) => sum + r.matches.length, 0), results },
      tool: 'media.searchTranscript',
    };
  },
};
