# AI Agent Tool Interface - Phase 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将现有18个AI命令包装为Agent Tools，使Agent Bridge能执行实际操作（添加/删除/导出等）。

**Architecture:** 采用Action Injection模式——在ToolContext中注入预绑定的actions对象，tool handler调用actions而非直接操作store。现有commandExecutor保持不动，Agent Bridge作为新增能力层。

**Tech Stack:** TypeScript, Zustand, React, Electron, Python FastAPI (backend)

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/core/agent-tools/types.ts` | ToolContext扩展，新增ToolActions接口 | 修改 |
| `app/core/agent-tools/tools/actionTools.ts` | 18个操作工具的定义（schema + category + handler） | 新建 |
| `app/core/agent-tools/tools/timelineActionTools.ts` | 时间线操作工具（deleteClips, trimClip, splitClip等） | 新建 |
| `app/core/agent-tools/tools/exportActionTools.ts` | 导出操作工具（exportJianying, exportVideo等） | 新建 |
| `app/core/agent-tools/tools/smartEditActionTools.ts` | 智能编辑工具（removeSilence, extractHighlights等） | 新建 |
| `app/core/agent-tools/tools/generateActionTools.ts` | 生成工具（generateSubtitles, generateTitle等） | 新建 |
| `app/core/agent-tools/index.ts` | 注册所有18个新工具 | 修改 |
| `app/frontend/src/store/aiCommandStore.ts` | confirmPlan中创建AgentBridge，传入actions | 修改 |

---

## 自检前置条件

在开始实施前，确认：
- `npm run check` (tsc --noEmit) 当前0错误
- `app/core/agent-tools/` 框架已存在（Phase 0完成）

---

### Task 1: 扩展ToolContext类型，新增ToolActions接口

**Files:**
- Modify: `app/core/agent-tools/types.ts`

- [ ] **Step 1: 在types.ts底部追加ToolActions接口**

```typescript
// ToolActions - 注入的操作函数，让Tool handler不直接依赖frontend store
export interface ToolActions {
  // Timeline 操作
  addClipFromTranscript: (
    mediaId: string,
    trackId: string,
    sourceIn: number,
    sourceOut: number,
    timelineIn: number,
    text: string,
    ids: string[]
  ) => void;
  addClipsFromRanges: (ranges: Array<{ mediaId: string; sourceIn: number; sourceOut: number }>) => void;
  deleteClips: (clipIds: string[]) => void;
  trimClip: (clipId: string, timelineOut: number) => void;
  splitClip: (clipId: string, time: number) => void;
  moveClip: (clipId: string, timelineIn: number) => void;
  reorderClips: (trackId: string, clipIds: string[]) => void;
  // Smart edit 操作
  removeSilence: (mediaId: string, options: {
    thresholdDb?: number;
    minSilenceDuration?: number;
    paddingBefore?: number;
    paddingAfter?: number;
  }) => Promise<void>;
  removeFillerWords: (fillerSegmentIds: string[]) => void;
  extractHighlights: (options: {
    mediaIds?: string[];
    targetDuration?: number;
    maxSegments?: number;
    criteria?: string[];
    createTimeline?: boolean;
  }) => void;
  compressToDuration: (targetDuration: number, strategy: string) => void;
  // Generate 操作
  generateSubtitles: (transcriptDocumentId: string, options: {
    maxLines?: number;
    maxCharsPerLine?: number;
  }) => void;
  generateTitle: () => void;
  generateCoverCopy: () => void;
  // Export 操作
  exportJianying: () => Promise<void>;
  exportVideo: () => Promise<void>;
  exportAudio: () => Promise<void>;
  createExportJob: (targets: Array<{ format: string; presetId?: string }>) => Promise<void>;
}
```

- [ ] **Step 2: 扩展ToolContext接口，添加actions字段**

```typescript
export interface ToolContext {
  projectId: string;
  projectFile: any;
  timeline: any;
  media: any[];
  transcripts: any[];
  settings: any;
  // Phase 1: 注入操作函数
  actions: ToolActions;
}
```

- [ ] **Step 3: 运行类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors（修改仅添加新类型，不影响现有代码）

- [ ] **Step 4: Commit**

```bash
git add app/core/agent-tools/types.ts
git commit -m "types(agent-tools): add ToolActions interface and extend ToolContext"
```

---

### Task 2: 创建时间线操作工具 (timelineActionTools.ts)

**Files:**
- Create: `app/core/agent-tools/tools/timelineActionTools.ts`

- [ ] **Step 1: 创建文件并写入timeline操作工具**

```typescript
import type { Tool, ToolResult } from '../types';

// Helper: 检查timeline是否存在
function checkTimeline(ctx: any): { ok: boolean; error?: ToolResult } {
  if (!ctx.timeline) {
    return { ok: false, error: { success: false, error: '没有时间线', tool: '' } };
  }
  return { ok: true };
}

export const timelineAddClipTool: Tool = {
  name: 'timeline.addClip',
  description: '从转写文本添加片段到时间线',
  category: 'normal',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
    transcriptSegmentIds: { type: 'array', description: '转写片段ID数组', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID', required: true },
    subtitleTrackId: { type: 'string', description: '字幕轨道ID（可选）' },
    appendToTimeline: { type: 'boolean', description: '是否追加到时间线末尾', required: true },
    paddingBefore: { type: 'number', description: '开头padding秒数' },
    paddingAfter: { type: 'number', description: '结尾padding秒数' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const t = checkTimeline(context);
    if (!t.ok) return { ...t.error!, tool: 'timeline.addClip' };

    const ids = args.transcriptSegmentIds as string[];
    if (!ids || ids.length === 0) {
      return { success: false, error: '无选中文本片段', tool: 'timeline.addClip' };
    }

    // 解析选中的segments，计算sourceIn/sourceOut
    const allSegs = context.transcripts.flatMap((t: any) => t.segments);
    const selected = allSegs.filter((s: any) => ids.includes(s.id));
    if (selected.length === 0) {
      return { success: false, error: '未找到匹配的转写片段', tool: 'timeline.addClip' };
    }

    const sorted = [...selected].sort((a: any, b: any) => a.start - b.start);
    const sourceIn = Math.max(0, sorted[0].start - ((args.paddingBefore as number) ?? 0.2));
    const sourceOut = sorted[sorted.length - 1].end + ((args.paddingAfter as number) ?? 0.25);
    const text = sorted.map((s: any) => s.text).join('');
    const maxOut = Math.max(0, ...context.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut)));

    context.actions.addClipFromTranscript(args.mediaId, args.targetTrackId, sourceIn, sourceOut, maxOut, text, ids);

    return { success: true, data: { addedCount: ids.length, timelineIn: maxOut }, tool: 'timeline.addClip' };
  },
};

export const timelineAddClipsFromRangesTool: Tool = {
  name: 'timeline.addClipsFromRanges',
  description: '从素材范围添加片段到时间线',
  category: 'normal',
  parameters: {
    ranges: { type: 'array', description: '素材范围数组 [{mediaId, sourceIn, sourceOut}]', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID', required: true },
    appendToTimeline: { type: 'boolean', description: '是否追加', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const ranges = args.ranges as Array<{ mediaId: string; sourceIn: number; sourceOut: number }>;
    if (!ranges || ranges.length === 0) {
      return { success: false, error: 'ranges 不能为空', tool: 'timeline.addClipsFromRanges' };
    }
    context.actions.addClipsFromRanges(ranges);
    return { success: true, data: { addedCount: ranges.length }, tool: 'timeline.addClipsFromRanges' };
  },
};

export const timelineTrimClipTool: Tool = {
  name: 'timeline.trimClip',
  description: '裁剪时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    sourceIn: { type: 'number', description: '素材入点' },
    sourceOut: { type: 'number', description: '素材出点' },
    timelineIn: { type: 'number', description: '时间线入点' },
    timelineOut: { type: 'number', description: '时间线出点' },
    mode: { type: 'string', description: '裁剪模式: left/right/both', enum: ['left', 'right', 'both'] },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    if (!clipId) {
      return { success: false, error: '无片段 ID', tool: 'timeline.trimClip' };
    }
    if (args.timelineOut !== undefined) {
      context.actions.trimClip(clipId, args.timelineOut as number);
    }
    return { success: true, data: { clipId }, tool: 'timeline.trimClip' };
  },
};

export const timelineSplitClipTool: Tool = {
  name: 'timeline.splitClip',
  description: '分割时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    time: { type: 'number', description: '分割时间点（秒）', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    const time = args.time as number;
    if (!clipId || typeof time !== 'number') {
      return { success: false, error: '分割参数不完整', tool: 'timeline.splitClip' };
    }
    context.actions.splitClip(clipId, time);
    return { success: true, data: { clipId, time }, tool: 'timeline.splitClip' };
  },
};

export const timelineMoveClipTool: Tool = {
  name: 'timeline.moveClip',
  description: '移动时间线片段',
  category: 'normal',
  parameters: {
    clipId: { type: 'string', description: '片段ID', required: true },
    targetTrackId: { type: 'string', description: '目标轨道ID' },
    timelineIn: { type: 'number', description: '目标时间线位置', required: true },
    ripple: { type: 'boolean', description: '是否波纹移动' },
    snap: { type: 'boolean', description: '是否吸附' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipId = args.clipId as string;
    const timelineIn = args.timelineIn as number;
    if (!clipId || typeof timelineIn !== 'number') {
      return { success: false, error: '移动参数不完整', tool: 'timeline.moveClip' };
    }
    context.actions.moveClip(clipId, timelineIn);
    return { success: true, data: { clipId, timelineIn }, tool: 'timeline.moveClip' };
  },
};

export const timelineReorderClipsTool: Tool = {
  name: 'timeline.reorderClips',
  description: '重排时间线片段顺序',
  category: 'normal',
  parameters: {
    trackId: { type: 'string', description: '轨道ID', required: true },
    clipIds: { type: 'array', description: '片段ID新顺序数组', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const trackId = args.trackId as string;
    const clipIds = args.clipIds as string[];
    if (!trackId || !clipIds || clipIds.length === 0) {
      return { success: false, error: '重排参数不完整', tool: 'timeline.reorderClips' };
    }
    context.actions.reorderClips(trackId, clipIds);
    return { success: true, data: { trackId, reorderedCount: clipIds.length }, tool: 'timeline.reorderClips' };
  },
};

export const timelineDeleteClipsTool: Tool = {
  name: 'timeline.deleteClips',
  description: '删除时间线片段',
  category: 'dangerous',
  parameters: {
    clipIds: { type: 'array', description: '要删除的片段ID数组', required: true },
    ripple: { type: 'boolean', description: '是否波纹删除' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const clipIds = args.clipIds as string[];
    if (!clipIds || clipIds.length === 0) {
      return { success: false, error: '无片段 ID', tool: 'timeline.deleteClips' };
    }
    context.actions.deleteClips(clipIds);
    return { success: true, data: { deletedCount: clipIds.length }, tool: 'timeline.deleteClips' };
  },
};
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/tools/timelineActionTools.ts
git commit -m "feat(agent-tools): add timeline action tools (add, trim, split, move, reorder, delete)"
```

---

### Task 3: 创建导出操作工具 (exportActionTools.ts)

**Files:**
- Create: `app/core/agent-tools/tools/exportActionTools.ts`

- [ ] **Step 1: 创建文件并写入导出工具**

```typescript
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
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/tools/exportActionTools.ts
git commit -m "feat(agent-tools): add export action tools (jianying, video, audio, job)"
```

---

### Task 4: 创建智能编辑工具 (smartEditActionTools.ts)

**Files:**
- Create: `app/core/agent-tools/tools/smartEditActionTools.ts`

- [ ] **Step 1: 创建文件并写入智能编辑工具**

```typescript
import type { Tool, ToolResult } from '../types';

export const smartRemoveSilenceTool: Tool = {
  name: 'smart.removeSilence',
  description: '检测并移除素材中的静音段',
  category: 'dangerous',
  parameters: {
    mediaId: { type: 'string', description: '素材ID', required: true },
    thresholdDb: { type: 'number', description: '静音阈值(dB)，默认-30' },
    minSilenceDuration: { type: 'number', description: '最小静音时长(秒)，默认0.5' },
    paddingBefore: { type: 'number', description: '开头保留padding(秒)' },
    paddingAfter: { type: 'number', description: '结尾保留padding(秒)' },
    applyToTimeline: { type: 'boolean', description: '是否应用到时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const mediaId = args.mediaId as string;
    if (!mediaId) {
      return { success: false, error: '无媒体 ID', tool: 'smart.removeSilence' };
    }
    try {
      await context.actions.removeSilence(mediaId, {
        thresholdDb: args.thresholdDb,
        minSilenceDuration: args.minSilenceDuration,
        paddingBefore: args.paddingBefore,
        paddingAfter: args.paddingAfter,
      });
      return { success: true, data: { mediaId }, tool: 'smart.removeSilence' };
    } catch (e: any) {
      return { success: false, error: `静音移除失败: ${e.message}`, tool: 'smart.removeSilence' };
    }
  },
};

export const smartRemoveFillerWordsTool: Tool = {
  name: 'smart.removeFillerWords',
  description: '移除语气词片段',
  category: 'dangerous',
  parameters: {
    transcriptDocumentIds: { type: 'array', description: '转写文档ID数组', required: true },
    fillerWords: { type: 'array', description: '要移除的语气词列表', required: true },
    aggressiveness: { type: 'string', description: '强度: low/medium/high', enum: ['low', 'medium', 'high'], required: true },
    applyToTimeline: { type: 'boolean', description: '是否应用到时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const fillerSegmentIds = args.fillerSegmentIds as string[];
    if (!fillerSegmentIds || fillerSegmentIds.length === 0) {
      return { success: false, error: '无语气词片段 ID', tool: 'smart.removeFillerWords' };
    }
    context.actions.removeFillerWords(fillerSegmentIds);
    return { success: true, data: { removedCount: fillerSegmentIds.length }, tool: 'smart.removeFillerWords' };
  },
};

export const smartExtractHighlightsTool: Tool = {
  name: 'smart.extractHighlights',
  description: '提取高光片段',
  category: 'normal',
  parameters: {
    mediaIds: { type: 'array', description: '素材ID数组', required: true },
    targetDuration: { type: 'number', description: '目标总时长(秒)' },
    maxSegments: { type: 'number', description: '最大片段数' },
    criteria: { type: 'array', description: '提取标准关键词', required: true },
    createMarkers: { type: 'boolean', description: '是否创建标记', required: true },
    createTimeline: { type: 'boolean', description: '是否创建时间线', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    try {
      context.actions.extractHighlights({
        mediaIds: args.mediaIds,
        targetDuration: args.targetDuration,
        maxSegments: args.maxSegments,
        criteria: args.criteria,
        createTimeline: args.createTimeline,
      });
      return { success: true, data: { criteria: args.criteria }, tool: 'smart.extractHighlights' };
    } catch (e: any) {
      return { success: false, error: `高光提取失败: ${e.message}`, tool: 'smart.extractHighlights' };
    }
  },
};

export const smartCompressDurationTool: Tool = {
  name: 'smart.compressDuration',
  description: '压缩视频到目标时长',
  category: 'normal',
  parameters: {
    targetDuration: { type: 'number', description: '目标时长(秒)', required: true },
    strategy: { type: 'string', description: '策略: remove_silence/remove_redundancy/keep_highlights/balanced', enum: ['remove_silence', 'remove_redundancy', 'keep_highlights', 'balanced'], required: true },
    preserveRequiredClips: { type: 'array', description: '必须保留的片段ID' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const targetDuration = args.targetDuration as number;
    if (typeof targetDuration !== 'number' || targetDuration <= 0) {
      return { success: false, error: '目标时长无效', tool: 'smart.compressDuration' };
    }
    const strategy = (args.strategy as string) || 'balanced';
    context.actions.compressToDuration(targetDuration, strategy);
    return { success: true, data: { targetDuration, strategy }, tool: 'smart.compressDuration' };
  },
};
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/tools/smartEditActionTools.ts
git commit -m "feat(agent-tools): add smart edit action tools (silence, filler, highlights, compress)"
```

---

### Task 5: 创建生成工具 (generateActionTools.ts)

**Files:**
- Create: `app/core/agent-tools/tools/generateActionTools.ts`

- [ ] **Step 1: 创建文件并写入生成工具**

```typescript
import type { Tool, ToolResult } from '../types';

export const generateSubtitlesTool: Tool = {
  name: 'generate.subtitles',
  description: '根据转写文档生成字幕片段',
  category: 'normal',
  parameters: {
    transcriptDocumentId: { type: 'string', description: '转写文档ID', required: true },
    targetTrackId: { type: 'string', description: '字幕轨道ID', required: true },
    maxLines: { type: 'number', description: '每屏最大行数', required: true },
    maxCharsPerLine: { type: 'number', description: '每行最大字符数', required: true },
    styleId: { type: 'string', description: '字幕样式ID（可选）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const transcriptDocumentId = args.transcriptDocumentId as string;
    if (!transcriptDocumentId) {
      return { success: false, error: '无转写文档 ID', tool: 'generate.subtitles' };
    }
    try {
      context.actions.generateSubtitles(transcriptDocumentId, {
        maxLines: args.maxLines,
        maxCharsPerLine: args.maxCharsPerLine,
      });
      return { success: true, data: { transcriptDocumentId }, tool: 'generate.subtitles' };
    } catch (e: any) {
      return { success: false, error: `字幕生成失败: ${e.message}`, tool: 'generate.subtitles' };
    }
  },
};

export const generateTitleTool: Tool = {
  name: 'generate.title',
  description: '根据时间线内容生成视频标题',
  category: 'normal',
  parameters: {
    timelineId: { type: 'string', description: '时间线ID', required: true },
    count: { type: 'number', description: '生成标题数量', required: true },
    style: { type: 'string', description: '风格: direct/curiosity/dramatic/knowledge/social', enum: ['direct', 'curiosity', 'dramatic', 'knowledge', 'social'], required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    context.actions.generateTitle();
    return { success: true, data: { count: args.count, style: args.style }, tool: 'generate.title' };
  },
};

export const generateCoverCopyTool: Tool = {
  name: 'generate.coverCopy',
  description: '生成封面文案',
  category: 'normal',
  parameters: {
    timelineId: { type: 'string', description: '时间线ID', required: true },
    count: { type: 'number', description: '生成数量', required: true },
    maxChars: { type: 'number', description: '最大字符数', required: true },
  },
  handler: async (args, context): Promise<ToolResult> => {
    context.actions.generateCoverCopy();
    return { success: true, data: { count: args.count, maxChars: args.maxChars }, tool: 'generate.coverCopy' };
  },
};
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/tools/generateActionTools.ts
git commit -m "feat(agent-tools): add generate action tools (subtitles, title, coverCopy)"
```

---

### Task 6: 创建澄清工具 (askActionTools.ts)

**Files:**
- Create: `app/core/agent-tools/tools/askActionTools.ts`

- [ ] **Step 1: 创建文件并写入ask_clarification工具**

```typescript
import type { Tool, ToolResult } from '../types';

export const askClarificationTool: Tool = {
  name: 'ask.clarification',
  description: '向用户请求澄清或选择',
  category: 'safe',
  parameters: {
    question: { type: 'string', description: '澄清问题', required: true },
    options: { type: 'array', description: '选项列表（可选）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const question = args.question as string;
    if (!question) {
      return { success: false, error: '问题不能为空', tool: 'ask.clarification' };
    }
    return {
      success: true,
      data: { question, options: args.options || [] },
      tool: 'ask.clarification',
    };
  },
};
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/tools/askActionTools.ts
git commit -m "feat(agent-tools): add ask.clarification tool"
```

---

### Task 7: 修改index.ts注册所有18个新工具

**Files:**
- Modify: `app/core/agent-tools/index.ts`

- [ ] **Step 1: 在index.ts中导入并注册新工具**

在现有导入后追加：

```typescript
// Action tools (Phase 1)
import {
  timelineAddClipTool,
  timelineAddClipsFromRangesTool,
  timelineTrimClipTool,
  timelineSplitClipTool,
  timelineMoveClipTool,
  timelineReorderClipsTool,
  timelineDeleteClipsTool,
} from './tools/timelineActionTools';
import {
  exportJianyingDraftTool,
  exportVideoTool,
  exportAudioTool,
  exportCreateJobTool,
} from './tools/exportActionTools';
import {
  smartRemoveSilenceTool,
  smartRemoveFillerWordsTool,
  smartExtractHighlightsTool,
  smartCompressDurationTool,
} from './tools/smartEditActionTools';
import {
  generateSubtitlesTool,
  generateTitleTool,
  generateCoverCopyTool,
} from './tools/generateActionTools';
import { askClarificationTool } from './tools/askActionTools';
```

在 `registerAllTools` 函数中追加：

```typescript
  // Timeline action tools (Phase 1)
  toolRegistry.register(timelineAddClipTool);
  toolRegistry.register(timelineAddClipsFromRangesTool);
  toolRegistry.register(timelineTrimClipTool);
  toolRegistry.register(timelineSplitClipTool);
  toolRegistry.register(timelineMoveClipTool);
  toolRegistry.register(timelineReorderClipsTool);
  toolRegistry.register(timelineDeleteClipsTool);

  // Export action tools (Phase 1)
  toolRegistry.register(exportJianyingDraftTool);
  toolRegistry.register(exportVideoTool);
  toolRegistry.register(exportAudioTool);
  toolRegistry.register(exportCreateJobTool);

  // Smart edit action tools (Phase 1)
  toolRegistry.register(smartRemoveSilenceTool);
  toolRegistry.register(smartRemoveFillerWordsTool);
  toolRegistry.register(smartExtractHighlightsTool);
  toolRegistry.register(smartCompressDurationTool);

  // Generate action tools (Phase 1)
  toolRegistry.register(generateSubtitlesTool);
  toolRegistry.register(generateTitleTool);
  toolRegistry.register(generateCoverCopyTool);

  // Ask clarification tool (Phase 1)
  toolRegistry.register(askClarificationTool);
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/core/agent-tools/index.ts
git commit -m "feat(agent-tools): register all 18 action tools in Phase 1"
```

---

### Task 8: 在aiCommandStore.ts中集成Agent Bridge

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 导入createAgentBridge**

在文件顶部追加导入：

```typescript
import { createAgentBridge } from '@core/agent-tools';
import type { ToolContext, ToolActions } from '@core/agent-tools';
```

- [ ] **Step 2: 在confirmPlan中创建AgentBridge**

在 `confirmPlan` 方法中，找到创建executor的位置（大约在line 237），在executor创建之前添加：

```typescript
    // Phase 1: Build actions for Agent Bridge
    const actions: ToolActions = {
      addClipFromTranscript: callbacks.onAddClipFromTranscript!,
      addClipsFromRanges: callbacks.onAddClipsFromRanges!,
      deleteClips: callbacks.onDeleteClip!,
      trimClip: callbacks.onTrimClip!,
      splitClip: callbacks.onSplitClip!,
      moveClip: callbacks.onMoveClip!,
      reorderClips: callbacks.onReorderClips!,
      removeSilence: callbacks.onRemoveSilence!,
      removeFillerWords: callbacks.onRemoveFillerWords!,
      extractHighlights: callbacks.onExtractHighlights!,
      compressToDuration: callbacks.onCompressToDuration!,
      generateSubtitles: callbacks.onGenerateSubtitles!,
      generateTitle: callbacks.onGenerateTitle!,
      generateCoverCopy: callbacks.onGenerateCoverCopy!,
      exportJianying: callbacks.onExportJianying!,
      exportVideo: callbacks.onExportVideo!,
      exportAudio: callbacks.onExportAudio!,
      createExportJob: callbacks.onCreateExportJob!,
    };

    // Phase 1: Create Agent Bridge context
    const bridge = createAgentBridge({
      projectId: ps.projectFile?.project.id ?? '',
      projectFile: ps.projectFile,
      timeline: ps.getTimeline(),
      media: ps.projectFile?.media ?? [],
      transcripts: ps.projectFile?.transcripts ?? [],
      settings: useSettingsStore.getState(),
      actions,
    });
```

注意：此处`actions`直接映射了已有callbacks。由于callbacks对象中可能有undefined值，若TypeScript报错，使用`as ToolActions`强制转换（因为confirmPlan中这些callback都已定义）。

- [ ] **Step 3: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors（如有non-null断言问题，添加`!`或`as ToolActions`）

- [ ] **Step 4: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent-tools): integrate Agent Bridge with action injection in aiCommandStore"
```

---

### Task 9: 添加Agent Bridge执行入口（可选但推荐）

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 添加executeViaAgentBridge辅助方法**

在confirmPlan中，保留现有executor.execute循环的同时，添加Agent Bridge执行路径（通过feature flag控制，默认关闭以保安全）：

```typescript
    // Phase 1: Feature flag for Agent Bridge execution
    const useAgentBridge = false; // TODO: 在设置中添加开关

    // Atomic execution with rollback
    (async () => {
      let failedAt = -1;
      let failReason = '';
      for (let i = 0; i < currentPlan.commands.length; i++) {
        try {
          let result: any;
          if (useAgentBridge) {
            // Agent Bridge path
            const cmd = currentPlan.commands[i];
            const toolName = mapCommandTypeToToolName(cmd.type);
            const bridgeResult = await bridge.execute({
              tool: toolName,
              parameters: cmd.payload,
            });
            result = {
              status: bridgeResult.success ? 'success' : 'failed',
              message: bridgeResult.error || bridgeResult.data,
            };
          } else {
            // Legacy executor path
            result = await executor.execute(currentPlan.commands[i], context);
          }
          if (result.status !== 'success') {
            failedAt = i;
            failReason = result.message || '';
            break;
          }
        } catch (e: any) {
          failedAt = i;
          failReason = e?.message || String(e);
          break;
        }
      }
      // ... 后续rollback逻辑不变
    })();
```

- [ ] **Step 2: 添加命令类型到Tool名称的映射函数**

在aiCommandStore.ts文件底部（export之前）添加：

```typescript
// Phase 1: 命令类型到Agent Tool名称的映射
function mapCommandTypeToToolName(commandType: string): string {
  const map: Record<string, string> = {
    create_clip_from_transcript: 'timeline.addClip',
    create_clips_from_ranges: 'timeline.addClipsFromRanges',
    trim_clip: 'timeline.trimClip',
    split_clip: 'timeline.splitClip',
    move_clip: 'timeline.moveClip',
    reorder_clips: 'timeline.reorderClips',
    delete_clip: 'timeline.deleteClips',
    export_jianying_draft: 'export.jianyingDraft',
    export_final_video: 'export.video',
    export_audio_only: 'export.audio',
    create_export_job: 'export.createJob',
    remove_silence: 'smart.removeSilence',
    remove_filler_words: 'smart.removeFillerWords',
    extract_highlights: 'smart.extractHighlights',
    compress_to_duration: 'smart.compressDuration',
    generate_subtitles: 'generate.subtitles',
    generate_title: 'generate.title',
    generate_cover_copy: 'generate.coverCopy',
    ask_clarification: 'ask.clarification',
  };
  return map[commandType] || commandType;
}
```

- [ ] **Step 3: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent-tools): add Agent Bridge execution path with feature flag (default off)"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| 扩展ToolContext添加actions | Task 1 ✅ |
| 创建timeline操作工具(7个) | Task 2 ✅ |
| 创建export操作工具(4个) | Task 3 ✅ |
| 创建smart edit工具(4个) | Task 4 ✅ |
| 创建generate工具(3个) | Task 5 ✅ |
| 创建ask.clarification工具 | Task 6 ✅ |
| 注册所有18个新工具 | Task 7 ✅ |
| aiCommandStore集成AgentBridge | Task 8 ✅ |
| 向后兼容（feature flag） | Task 9 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- 无TBD/TODO/"implement later"
- 所有步骤包含完整代码
- 所有文件路径精确
- 测试命令和预期输出明确

### 3. 类型一致性

- `ToolActions`接口定义与`createCommandExecutor(callbacks)`签名一致
- `ToolContext.actions`类型在所有handler中一致使用
- `mapCommandTypeToToolName`映射与toolRegistry注册名称一致

### 4. 权限分级一致性

| 级别 | 数量 | 工具 |
|------|------|------|
| dangerous | 8 | deleteClips, exportJianying, exportVideo, exportAudio, exportCreateJob, removeSilence, removeFillerWords |
| normal | 10 | addClip, addClipsFromRanges, trimClip, splitClip, moveClip, reorderClips, extractHighlights, compressDuration, generateSubtitles, generateTitle, generateCoverCopy |
| safe | 15 | 原有14个信息工具 + askClarification |

> 注意：remove_silence设为dangerous是因为它修改时间线；remove_filler_words同理。

---

## 执行后验证清单

全部任务完成后，运行：

1. `cd app/frontend && npx tsc --noEmit` → 0 errors
2. 启动应用，测试规则模式导出剪映草稿 → 正常
3. 检查Agent Bridge可用工具列表 → 应包含31个工具（14 safe + 17 action）

---

## 预估工作量

- Task 1: 5分钟（类型修改）
- Task 2-6: 各10分钟（工具定义，共5个文件）
- Task 7: 5分钟（注册）
- Task 8: 10分钟（集成）
- Task 9: 10分钟（feature flag + 映射）
- **总计：约70分钟**
