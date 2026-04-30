import type { Tool, ToolResult, ToolContext } from '../types';

// 自动分镜检测工具

export const sceneDetectTool: Tool = {
  name: 'scene.detect',
  description: '检测视频中的分镜点（镜头切换点）',
  category: 'normal',
  parameters: {
    mediaId: { type: 'string', description: '素材ID（可选，使用当前激活素材）' },
    threshold: { type: 'number', description: '检测灵敏度（0-1，默认0.3，越小越敏感）' },
    minDuration: { type: 'number', description: '最小分镜时长（秒，默认0.5）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      // 获取媒体文件路径
      let mediaPath: string | null = null;
      
      if (args.mediaId) {
        const media = context.media?.find((m: any) => m.id === args.mediaId);
        if (!media) {
          return { success: false, error: `素材 ${args.mediaId} 不存在`, tool: 'scene.detect' };
        }
        mediaPath = media.path;
      } else {
        // 使用第一个视频素材
        const videoMedia = context.media?.find((m: any) => m.type === 'video');
        if (!videoMedia) {
          return { success: false, error: '没有可用的视频素材', tool: 'scene.detect' };
        }
        mediaPath = videoMedia.path;
      }

      if (!mediaPath) {
        return { success: false, error: '无法获取媒体文件路径', tool: 'scene.detect' };
      }

      // 调用后端API
      const threshold = args.threshold || 0.3;
      const minDuration = args.minDuration || 0.5;

      const response = await fetch('http://127.0.0.1:8910/scene-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_path: mediaPath,
          threshold,
          min_duration: minDuration,
        }),
      });

      const result = await response.json();

      if (!result.success) {
        return { success: false, error: result.error || '分镜检测失败', tool: 'scene.detect' };
      }

      return {
        success: true,
        data: {
          scenes: result.scenes,
          count: result.count,
          message: `检测到 ${result.count} 个分镜点`,
        },
        tool: 'scene.detect',
      };
    } catch (e: any) {
      return { success: false, error: `分镜检测失败: ${e.message}`, tool: 'scene.detect' };
    }
  },
};

export const sceneDetectAndMarkTool: Tool = {
  name: 'scene.detectAndMark',
  description: '检测分镜并在时间线上生成标记',
  category: 'normal',
  parameters: {
    mediaId: { type: 'string', description: '素材ID（可选）' },
    threshold: { type: 'number', description: '检测灵敏度（0-1，默认0.3）' },
    minDuration: { type: 'number', description: '最小分镜时长（秒，默认0.5）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      // 先检测分镜
      const detectResult = await sceneDetectTool.handler(args, context);
      
      if (!detectResult.success) {
        return detectResult;
      }

      const scenes = detectResult.data?.scenes || [];

      // 在时间线上添加标记
      const { useTimelineStore } = await import('../../../frontend/src/store/timelineStore');
      const timelineStore = useTimelineStore.getState();

      let addedCount = 0;
      for (const scene of scenes) {
        timelineStore.addMarker(scene.time);
        addedCount++;
      }

      return {
        success: true,
        data: {
          scenes,
          addedMarkers: addedCount,
          message: `检测到 ${scenes.length} 个分镜点，已添加 ${addedCount} 个标记`,
        },
        tool: 'scene.detectAndMark',
      };
    } catch (e: any) {
      return { success: false, error: `分镜检测失败: ${e.message}`, tool: 'scene.detectAndMark' };
    }
  },
};
