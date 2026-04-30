import type { Tool, ToolResult, ToolContext } from '../types';

// 时间线标记工具

export const timelineAddMarkerTool: Tool = {
  name: 'timeline.addMarker',
  description: '在时间线上添加标记点',
  category: 'normal',
  parameters: {
    time: { type: 'number', description: '标记时间点（秒）', required: true },
    label: { type: 'string', description: '标记标签（可选）' },
    color: { type: 'string', description: '标记颜色（默认黄色）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const time = args.time as number;
    if (typeof time !== 'number' || time < 0) {
      return { success: false, error: '无效的时间点', tool: 'timeline.addMarker' };
    }

    try {
      // 调用timelineStore的addMarker方法
      const { useTimelineStore } = await import('../../../frontend/src/store/timelineStore');
      const timelineStore = useTimelineStore.getState();
      timelineStore.addMarker(time);

      return {
        success: true,
        data: { time, message: `已在 ${time.toFixed(2)}s 处添加标记` },
        tool: 'timeline.addMarker',
      };
    } catch (e: any) {
      return { success: false, error: `添加标记失败: ${e.message}`, tool: 'timeline.addMarker' };
    }
  },
};

export const timelineRemoveMarkerTool: Tool = {
  name: 'timeline.removeMarker',
  description: '删除时间线上的标记点',
  category: 'normal',
  parameters: {
    markerId: { type: 'string', description: '标记ID', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const markerId = args.markerId as string;
    if (!markerId) {
      return { success: false, error: '缺少标记ID', tool: 'timeline.removeMarker' };
    }

    try {
      const { useTimelineStore } = await import('../../../frontend/src/store/timelineStore');
      const timelineStore = useTimelineStore.getState();
      timelineStore.removeMarker(markerId);

      return {
        success: true,
        data: { markerId, message: `已删除标记 ${markerId}` },
        tool: 'timeline.removeMarker',
      };
    } catch (e: any) {
      return { success: false, error: `删除标记失败: ${e.message}`, tool: 'timeline.removeMarker' };
    }
  },
};

export const timelineGetMarkersTool: Tool = {
  name: 'timeline.getMarkers',
  description: '获取时间线上的所有标记',
  category: 'safe',
  parameters: {},
  handler: async (_args, context): Promise<ToolResult> => {
    const timeline = context.timeline;
    if (!timeline) {
      return { success: false, error: '没有时间线', tool: 'timeline.getMarkers' };
    }

    return {
      success: true,
      data: { markers: timeline.markers || [] },
      tool: 'timeline.getMarkers',
    };
  },
};
