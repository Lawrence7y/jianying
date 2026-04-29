import type { Tool, ToolResult, ToolContext } from '../types';

export const smartGetFillerWordsTool: Tool = {
  name: 'smart.getFillerWords',
  description: '分析转写文本中的语气词分布',
  category: 'safe',
  parameters: {
    mediaId: { type: 'string', description: '素材ID（可选，不提供则分析所有）', required: false },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const fillerWords = ['嗯', '啊', '呃', '然后', '就是', '那个', '这个', '其实'];
    const transcripts = context.transcripts || [];
    const results: any[] = [];

    for (const t of transcripts) {
      if (args.mediaId && t.mediaId !== args.mediaId) continue;

      const found: any[] = [];
      for (const seg of t.segments) {
        for (const fw of fillerWords) {
          if (seg.text.includes(fw)) {
            found.push({ segmentId: seg.id, text: seg.text, word: fw, start: seg.start, end: seg.end });
          }
        }
      }

      if (found.length > 0) {
        results.push({
          mediaId: t.mediaId,
          mediaName: context.media?.find((m: any) => m.id === t.mediaId)?.name,
          count: found.length,
          examples: found.slice(0, 5),
        });
      }
    }

    return {
      success: true,
      data: { totalFound: results.reduce((sum, r) => sum + r.count, 0), results },
      tool: 'smart.getFillerWords',
    };
  },
};

export const smartGetHighlightsTool: Tool = {
  name: 'smart.getHighlights',
  description: '基于关键词密度和位置分析高光片段候选',
  category: 'safe',
  parameters: {
    mediaId: { type: 'string', description: '素材ID（可选）', required: false },
    maxResults: { type: 'number', description: '返回的最大结果数', required: false },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const keywords = ['重点', '核心', '关键', '重要', '总结', '首先', '其次', '最后', '注意', '必看', '关键点', '干货'];
    const transcripts = context.transcripts || [];
    const maxResults = args.maxResults || 10;
    const scored: any[] = [];

    for (const t of transcripts) {
      if (args.mediaId && t.mediaId !== args.mediaId) continue;

      const allSegments = t.segments;
      for (let idx = 0; idx < allSegments.length; idx++) {
        const seg = allSegments[idx];
        let keywordScore = 0;
        for (const kw of keywords) {
          if (seg.text.includes(kw)) keywordScore += 1;
        }

        const position = idx / allSegments.length;
        const positionWeight = (position < 0.1 || position > 0.9) ? 1.5 : 1.0;
        const duration = seg.end - seg.start;
        let durationWeight = 1.0;
        if (duration >= 10 && duration <= 30) durationWeight = 1.2;

        if (keywordScore > 0) {
          scored.push({
            mediaId: t.mediaId,
            segmentId: seg.id,
            text: seg.text,
            start: seg.start,
            end: seg.end,
            score: keywordScore * positionWeight * durationWeight,
          });
        }
      }
    }

    scored.sort((a, b) => b.score - a.score);

    return {
      success: true,
      data: scored.slice(0, maxResults),
      tool: 'smart.getHighlights',
    };
  },
};

export const smartAnalyzeSilenceTool: Tool = {
  name: 'smart.analyzeSilence',
  description: '获取已分析的静音段信息（需要预先执行removeSilence）',
  category: 'safe',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    // This would require storing silence analysis results in the project
    // For now, return a placeholder
    return {
      success: true,
      data: { note: '静音分析结果需要在执行removeSilence后查看', mediaId: args.mediaId },
      tool: 'smart.analyzeSilence',
    };
  },
};
