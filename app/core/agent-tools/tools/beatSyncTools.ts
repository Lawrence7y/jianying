import type { Tool, ToolResult, ToolContext } from '../types';
import {
  alignClipsToBeats,
  applyBgmToTimeline,
  applyTransitions,
  balanceVolumes,
  oneClickSync,
  type BgmAdaptData,
} from './beatSyncOperations';

const BACKEND_URL = 'http://127.0.0.1:8910';

function checkTimeline(ctx: ToolContext): { ok: boolean; error?: ToolResult } {
  if (!ctx.timeline) {
    return { ok: false, error: { success: false, error: '没有时间线', tool: '' } };
  }
  return { ok: true };
}

async function applyAndStore(ctx: ToolContext, newTimeline: any): Promise<void> {
  const { useProjectStore } = await import('../../../frontend/src/store/projectStore');
  const projectStore = useProjectStore.getState();
  if (!projectStore.projectFile) return;
  useProjectStore.setState({
    projectFile: { ...projectStore.projectFile, timeline: newTimeline, updatedAt: new Date().toISOString() },
    isDirty: true,
  });
}

// ─── beatSync.detect ───────────────────────────────────────────────

export const beatSyncDetectTool: Tool = {
  name: 'beatSync.detect',
  description: '检测音频文件的节拍点（BPM、beat时间戳）',
  category: 'safe',
  parameters: {
    audioPath: { type: 'string', description: '音频文件路径', required: true },
    sensitivity: { type: 'number', description: '检测灵敏度（0-1，默认0.5）' },
  },
  handler: async (args): Promise<ToolResult> => {
    try {
      const audioPath = args.audioPath as string;
      if (!audioPath) return { success: false, error: '需要音频文件路径', tool: 'beatSync.detect' };

      const sensitivity = (args.sensitivity as number) ?? 0.5;
      const resp = await fetch(`${BACKEND_URL}/api/beat-detect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ audio_path: audioPath, sensitivity }),
      });

      if (!resp.ok) return { success: false, error: `节拍检测失败: ${resp.statusText}`, tool: 'beatSync.detect' };
      const data = await resp.json();

      return {
        success: true,
        data: {
          bpm: data.bpm,
          beat_count: data.beat_count,
          beats: data.beats,
          duration: data.duration,
          message: `检测到 ${data.beat_count} 个节拍，BPM: ${data.bpm}`,
        },
        tool: 'beatSync.detect',
      };
    } catch (e: any) {
      return { success: false, error: `节拍检测失败: ${e.message}`, tool: 'beatSync.detect' };
    }
  },
};

// ─── beatSync.align ────────────────────────────────────────────────

export const beatSyncAlignTool: Tool = {
  name: 'beatSync.align',
  description: '将视频片段对齐到节拍点（修改时间线）',
  category: 'dangerous',
  parameters: {
    beats: { type: 'array', description: '节拍时间点数组（秒）', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'beatSync.align' };

    const beats = args.beats as number[];
    if (!beats || beats.length === 0) {
      return { success: false, error: '需要节拍时间点数组', tool: 'beatSync.align' };
    }

    try {
      const result = alignClipsToBeats(context.timeline, beats);
      await await applyAndStore(context, result.timeline);
      return {
        success: true,
        data: {
          alignedCount: result.alignedCount,
          message: `已对齐 ${result.alignedCount} 个片段到 ${beats.length} 个节拍点`,
        },
        tool: 'beatSync.align',
      };
    } catch (e: any) {
      return { success: false, error: `节拍对齐失败: ${e.message}`, tool: 'beatSync.align' };
    }
  },
};

// ─── beatSync.adaptBgm ─────────────────────────────────────────────

export const beatSyncAdaptBgmTool: Tool = {
  name: 'beatSync.adaptBgm',
  description: '分析BGM并生成适配方案（裁剪、淡入淡出、音量）',
  category: 'safe',
  parameters: {
    bgmPath: { type: 'string', description: 'BGM文件路径', required: true },
    targetDuration: { type: 'number', description: '目标时长（秒）', required: true },
  },
  handler: async (args): Promise<ToolResult> => {
    try {
      const bgmPath = args.bgmPath as string;
      const targetDuration = args.targetDuration as number;
      if (!bgmPath || !targetDuration) {
        return { success: false, error: '需要BGM路径和目标时长', tool: 'beatSync.adaptBgm' };
      }

      const resp = await fetch(`${BACKEND_URL}/api/bgm-adapt`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bgm_path: bgmPath, target_duration: targetDuration }),
      });

      if (!resp.ok) return { success: false, error: `BGM适配失败: ${resp.statusText}`, tool: 'beatSync.adaptBgm' };
      const data = await resp.json();

      return {
        success: true,
        data: {
          bpm: data.bpm,
          duration: data.duration,
          trim_points: data.trim_points,
          fade_in: data.fade_in,
          fade_out: data.fade_out,
          recommended_volume: data.recommended_volume,
          beat_density: data.beat_density,
          beats: data.beats,
          message: `BGM适配完成: ${data.bpm} BPM, 节拍密度 ${data.beat_density}`,
        },
        tool: 'beatSync.adaptBgm',
      };
    } catch (e: any) {
      return { success: false, error: `BGM适配失败: ${e.message}`, tool: 'beatSync.adaptBgm' };
    }
  },
};

// ─── beatSync.applyBgm ─────────────────────────────────────────────

export const beatSyncApplyBgmTool: Tool = {
  name: 'beatSync.applyBgm',
  description: '将BGM应用到时间线BGM轨道（修改时间线）',
  category: 'dangerous',
  parameters: {
    bgmPath: { type: 'string', description: 'BGM文件路径', required: true },
    adaptData: { type: 'object', description: 'adaptBgm返回的适配数据', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'beatSync.applyBgm' };

    try {
      const bgmPath = args.bgmPath as string;
      const adapt = args.adaptData as BgmAdaptData;
      if (!bgmPath || !adapt) {
        return { success: false, error: '需要BGM路径和适配数据', tool: 'beatSync.applyBgm' };
      }

      const result = applyBgmToTimeline(context.timeline, bgmPath, adapt);
      await applyAndStore(context, result.timeline);
      return {
        success: true,
        data: {
          bpm: adapt.bpm,
          beat_density: adapt.beat_density,
          message: `已应用BGM (${adapt.bpm} BPM) 到时间线`,
        },
        tool: 'beatSync.applyBgm',
      };
    } catch (e: any) {
      return { success: false, error: `应用BGM失败: ${e.message}`, tool: 'beatSync.applyBgm' };
    }
  },
};

// ─── beatSync.autoTransition ───────────────────────────────────────

export const beatSyncAutoTransitionTool: Tool = {
  name: 'beatSync.autoTransition',
  description: '自动为视频片段添加转场效果（修改时间线）',
  category: 'dangerous',
  parameters: {
    style: { type: 'string', description: '转场风格: auto/cut/fade/dissolve/wipe/zoom', enum: ['auto', 'cut', 'fade', 'dissolve', 'wipe', 'zoom'] },
    uniformType: { type: 'string', description: '统一转场类型（可选，覆盖auto）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'beatSync.autoTransition' };

    try {
      const style = (args.style as string) || 'auto';
      const result = applyTransitions(context.timeline, style as any, args.uniformType as string | undefined);
      await applyAndStore(context, result.timeline);
      return {
        success: true,
        data: {
          transitionCount: result.transitionCount,
          style,
          message: `已应用 ${result.transitionCount} 个转场 (${style})`,
        },
        tool: 'beatSync.autoTransition',
      };
    } catch (e: any) {
      return { success: false, error: `转场应用失败: ${e.message}`, tool: 'beatSync.autoTransition' };
    }
  },
};

// ─── beatSync.balanceVolumes ───────────────────────────────────────

export const beatSyncBalanceVolumesTool: Tool = {
  name: 'beatSync.balanceVolumes',
  description: '平衡BGM音量（修改时间线）',
  category: 'dangerous',
  parameters: {
    bgmVolume: { type: 'number', description: 'BGM音量（0-1，默认0.3）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'beatSync.balanceVolumes' };

    try {
      const bgmVolume = (args.bgmVolume as number) ?? 0.3;
      const result = balanceVolumes(context.timeline, bgmVolume);
      await applyAndStore(context, result.timeline);
      return {
        success: true,
        data: {
          balancedCount: result.balancedCount,
          bgmVolume,
          message: `已平衡 ${result.balancedCount} 个BGM音量至 ${bgmVolume}`,
        },
        tool: 'beatSync.balanceVolumes',
      };
    } catch (e: any) {
      return { success: false, error: `音量平衡失败: ${e.message}`, tool: 'beatSync.balanceVolumes' };
    }
  },
};

// ─── beatSync.oneClick ─────────────────────────────────────────────

export const beatSyncOneClickTool: Tool = {
  name: 'beatSync.oneClick',
  description: '一键节拍同步：对齐片段+应用BGM+平衡音量+添加转场',
  category: 'dangerous',
  parameters: {
    bgmPath: { type: 'string', description: 'BGM文件路径', required: true },
    adaptData: { type: 'object', description: 'adaptBgm返回的适配数据', required: true },
    addTransitions: { type: 'boolean', description: '是否添加转场（默认true）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'beatSync.oneClick' };

    try {
      const bgmPath = args.bgmPath as string;
      const adapt = args.adaptData as BgmAdaptData;
      const addTransitions = args.addTransitions !== false;

      if (!bgmPath || !adapt) {
        return { success: false, error: '需要BGM路径和适配数据', tool: 'beatSync.oneClick' };
      }

      const result = oneClickSync(context.timeline, bgmPath, adapt, addTransitions);
      await applyAndStore(context, result.timeline);
      return {
        success: true,
        data: {
          aligned: result.summary.aligned,
          transitions: result.summary.transitions,
          bgm: result.summary.bgm,
          bpm: adapt.bpm,
          message: `一键同步完成: 对齐${result.summary.aligned}片段, ${result.summary.transitions}转场, BGM已应用 (${adapt.bpm} BPM)`,
        },
        tool: 'beatSync.oneClick',
      };
    } catch (e: any) {
      return { success: false, error: `一键同步失败: ${e.message}`, tool: 'beatSync.oneClick' };
    }
  },
};

// ─── Export all tools ──────────────────────────────────────────────

export function createBeatSyncTools(): Tool[] {
  return [
    beatSyncDetectTool,
    beatSyncAlignTool,
    beatSyncAdaptBgmTool,
    beatSyncApplyBgmTool,
    beatSyncAutoTransitionTool,
    beatSyncBalanceVolumesTool,
    beatSyncOneClickTool,
  ];
}
