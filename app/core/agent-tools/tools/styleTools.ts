import type { Tool, ToolResult, ToolContext } from '../types';
import { applyStyleToTimeline } from '../../timeline-model/operations';

// 风格模仿工具

export const styleAnalyzeTool: Tool = {
  name: 'style.analyze',
  description: '分析视频的剪辑风格（节奏、转场、颜色）',
  category: 'safe',
  parameters: {
    mediaId: { type: 'string', description: '素材ID（可选，使用当前激活素材）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      // 获取媒体文件路径
      let mediaPath: string | null = null;
      
      if (args.mediaId) {
        const media = context.media?.find((m: any) => m.id === args.mediaId);
        if (!media) {
          return { success: false, error: `素材 ${args.mediaId} 不存在`, tool: 'style.analyze' };
        }
        mediaPath = media.path;
      } else {
        // 使用第一个视频素材
        const videoMedia = context.media?.find((m: any) => m.type === 'video');
        if (!videoMedia) {
          return { success: false, error: '没有可用的视频素材', tool: 'style.analyze' };
        }
        mediaPath = videoMedia.path;
      }

      if (!mediaPath) {
        return { success: false, error: '无法获取媒体文件路径', tool: 'style.analyze' };
      }

      // 调用后端API
      const response = await fetch('http://127.0.0.1:8910/analyze-style', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_path: mediaPath,
        }),
      });

      const result = await response.json();

      if (!result.success) {
        return { success: false, error: result.error || '风格分析失败', tool: 'style.analyze' };
      }

      const style = result.style;

      return {
        success: true,
        data: {
          style,
          summary: {
            avgClipDuration: style.rhythm.averageClipDuration.toFixed(1) + '秒',
            cutFrequency: style.rhythm.cutFrequency.toFixed(1) + '次/分钟',
            mainTransition: style.transitions[0]?.type || 'cut',
            brightness: style.color.brightness.toFixed(2),
            contrast: style.color.contrast.toFixed(2),
            saturation: style.color.saturation.toFixed(2),
          },
          message: '风格分析完成',
        },
        tool: 'style.analyze',
      };
    } catch (e: any) {
      return { success: false, error: `风格分析失败: ${e.message}`, tool: 'style.analyze' };
    }
  },
};

export const styleTransferTool: Tool = {
  name: 'style.transfer',
  description: '将参考视频的风格应用到当前项目',
  category: 'normal',
  parameters: {
    mediaId: { type: 'string', description: '参考素材ID（可选）' },
    adjustDuration: { type: 'boolean', description: '调整片段时长（默认true）' },
    addTransitions: { type: 'boolean', description: '添加转场效果（默认true）' },
    applyColor: { type: 'boolean', description: '应用颜色风格（默认true）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      const analyzeResult = await styleAnalyzeTool.handler(args, context);
      if (!analyzeResult.success) {
        return analyzeResult;
      }

      const style = analyzeResult.data?.style;

      const { useProjectStore } = await import('../../../frontend/src/store/projectStore');
      const projectStore = useProjectStore.getState();
      const projectFile = projectStore.projectFile;

      if (!projectFile) {
        return { success: false, error: '当前没有打开的项目', tool: 'style.transfer' };
      }

      const options = {
        adjustDuration: args.adjustDuration !== false,
        addTransitions: args.addTransitions !== false,
        applyColor: args.applyColor !== false,
      };

      const { timeline: updatedTimeline, clipCount } = applyStyleToTimeline(
        projectFile.timeline,
        style,
        options,
      );

      const now = new Date().toISOString();
      const updatedProjectFile = {
        ...projectFile,
        timeline: updatedTimeline,
        ai: {
          ...projectFile.ai,
          analysisResults: [
            ...(projectFile.ai?.analysisResults ?? []),
            {
              id: `style_transfer_${Date.now()}`,
              type: 'style_transfer',
              mediaId: args.mediaId as string | undefined,
              result: { style, options, sourceMediaId: args.mediaId || null, appliedAt: now },
              createdAt: now,
            },
          ],
        },
        updatedAt: now,
      };

      useProjectStore.setState({
        projectFile: updatedProjectFile,
        isDirty: true,
      });

      return {
        success: true,
        data: {
          style,
          options,
          appliedClipCount: clipCount,
          message: `已应用风格到 ${clipCount} 个片段${options.adjustDuration ? `，目标平均时长 ${style.rhythm.averageClipDuration.toFixed(1)}s` : ''}`,
        },
        tool: 'style.transfer',
      };
    } catch (e: any) {
      return { success: false, error: `风格转移失败: ${e.message}`, tool: 'style.transfer' };
    }
  },
};
