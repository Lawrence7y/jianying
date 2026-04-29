# AI Agent Tool Interface - Phase 1 Design

> **范围:** 将现有18个AI命令包装为Agent Tools，使Agent Bridge能够执行实际操作。
> **日期:** 2026-04-29
> **前提:** Phase 0框架已完成（ToolRegistry + AgentBridge + SecurityMiddleware + 14个safe信息工具）

## 背景

Phase 0建立了Agent Tool框架，但只有safe级别的信息获取工具（timeline.getClips, media.getList等）。Phase 1需要将现有的18个AI命令（create_clip_from_transcript, export_jianying_draft, remove_silence等）包装为可执行的Agent Tool，让Agent Bridge能真正操作应用。

## 设计决策

### 架构模式：Action Injection

不在tool handler中直接引用前端store（避免core层依赖frontend层），而是通过扩展的`ToolContext`注入预绑定好的操作函数。

```typescript
interface ToolContext {
  // 原有字段
  projectId: string;
  projectFile: any;
  timeline: any;
  media: any[];
  transcripts: any[];
  settings: any;
  // 新增：操作注入
  actions: ToolActions;
}
```

### 为什么选择Action Injection而非直接Store引用？

- **分层隔离**：core层不应依赖frontend层的zustand store
- **测试友好**：测试tool handler时只需mock actions对象
- **复用**：现有`createCommandExecutor(callbacks)`的callbacks可直接映射为actions
- **渐进迁移**：未来从命令系统完全迁移到Tool系统时，只需替换注入点

## Tool清单（Phase 1）

### Timeline Tools

| Tool名称 | 级别 | 说明 | 对应命令 | 依赖的action |
|---------|------|------|---------|-------------|
| timeline.addClip | normal | 添加片段到时间线 | create_clip_from_transcript | addClipFromTranscript, addClipsFromRanges |
| timeline.addClipsFromRanges | normal | 从范围添加片段 | create_clips_from_ranges | addClipsFromRanges |
| timeline.trimClip | normal | 裁剪片段 | trim_clip | trimClip |
| timeline.splitClip | normal | 分割片段 | split_clip | splitClip |
| timeline.moveClip | normal | 移动片段 | move_clip | moveClip |
| timeline.reorderClips | normal | 重排片段 | reorder_clips | reorderClips |
| timeline.deleteClips | dangerous | 删除片段 | delete_clip | deleteClips |

### Export Tools

| Tool名称 | 级别 | 说明 | 对应命令 | 依赖的action |
|---------|------|------|---------|-------------|
| export.jianyingDraft | dangerous | 导出剪映草稿 | export_jianying_draft | exportJianying |
| export.video | dangerous | 导出MP4/MOV | export_final_video | exportVideo |
| export.audio | dangerous | 导出音频 | export_audio_only | exportAudio |
| export.createJob | dangerous | 创建导出任务 | create_export_job | createExportJob |

### Smart Edit Tools

| Tool名称 | 级别 | 说明 | 对应命令 | 依赖的action |
|---------|------|------|---------|-------------|
| smart.removeSilence | dangerous | 移除静音段 | remove_silence | removeSilence |
| smart.removeFillerWords | dangerous | 移除语气词片段 | remove_filler_words | removeFillerWords |
| smart.extractHighlights | normal | 提取高光片段 | extract_highlights | extractHighlights |
| smart.compressDuration | normal | 压缩时长 | compress_to_duration | compressToDuration |

### Generate Tools

| Tool名称 | 级别 | 说明 | 对应命令 | 依赖的action |
|---------|------|------|---------|-------------|
| generate.subtitles | normal | 生成字幕 | generate_subtitles | generateSubtitles |
| generate.title | normal | 生成标题 | generate_title | generateTitle |
| generate.coverCopy | normal | 生成封面文案 | generate_cover_copy | generateCoverCopy |

### Clarification Tools

| Tool名称 | 级别 | 说明 | 对应命令 |
|---------|------|------|---------|
| ask.clarification | safe | 请求用户澄清 | ask_clarification |

## ToolActions接口

```typescript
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

## 实现细节

### 1. actionTools.ts 结构

每个tool的handler做两件事：
1. **参数校验**（使用ToolSchema的parameters定义）
2. **调用context.actions.xxx()**

不直接在handler中写业务逻辑，业务逻辑全部委托给actions。

### 2. 参数映射

LLM生成的参数名 → 现有命令payload字段名 → actions参数 需要保持兼容。

现有命令的payload字段与Tool参数的映射关系：

| 命令 | payload字段 | Tool参数 | 说明 |
|------|-----------|---------|------|
| create_clip_from_transcript | mediaId, transcriptSegmentIds, targetTrackId, appendToTimeline, paddingBefore, paddingAfter | mediaId, transcriptSegmentIds, targetTrackId, appendToTimeline, paddingBefore, paddingAfter | 直接映射 |
| delete_clip | clipIds | clipIds | 直接映射 |
| trim_clip | clipId, sourceIn, sourceOut, timelineIn, timelineOut, mode | clipId, sourceIn, sourceOut, timelineIn, timelineOut, mode | 直接映射 |
| split_clip | clipId, time | clipId, time | 直接映射 |
| move_clip | clipId, targetTrackId, timelineIn, ripple, snap | clipId, targetTrackId, timelineIn, ripple, snap | 直接映射 |
| reorder_clips | trackId, clipIds | trackId, clipIds | 直接映射 |
| export_jianying_draft | outputPath, openInJianying, compatibleVersion, includeSubtitles, includeAudio | outputPath, openInJianying, compatibleVersion, includeSubtitles, includeAudio | 直接映射 |
| remove_silence | mediaId, thresholdDb, minSilenceDuration, paddingBefore, paddingAfter, applyToTimeline | mediaId, thresholdDb, minSilenceDuration, paddingBefore, paddingAfter, applyToTimeline | 直接映射 |
| remove_filler_words | transcriptDocumentIds, fillerWords, aggressiveness, applyToTimeline | transcriptDocumentIds, fillerWords, aggressiveness, applyToTimeline | 直接映射 |
| extract_highlights | mediaIds, targetDuration, maxSegments, criteria, createMarkers, createTimeline | mediaIds, targetDuration, maxSegments, criteria, createMarkers, createTimeline | 直接映射 |
| compress_to_duration | targetDuration, strategy, preserveRequiredClips | targetDuration, strategy, preserveRequiredClips | 直接映射 |
| generate_subtitles | transcriptDocumentId, targetTrackId, maxLines, maxCharsPerLine, styleId | transcriptDocumentId, targetTrackId, maxLines, maxCharsPerLine, styleId | 直接映射 |
| generate_title | timelineId, count, style | timelineId, count, style | 直接映射 |
| generate_cover_copy | timelineId, count, maxChars | timelineId, count, maxChars | 直接映射 |

### 3. aiCommandStore.ts 集成

在`confirmPlan`中，创建AgentBridge并传入actions：

```typescript
import { createAgentBridge } from '@core/agent-tools';

const bridge = createAgentBridge({
  projectId: ps.projectFile?.project.id ?? '',
  projectFile: ps.projectFile,
  timeline: ps.getTimeline(),
  media: ps.projectFile?.media ?? [],
  transcripts: ps.projectFile?.transcripts ?? [],
  settings: useSettingsStore.getState(),
  actions: {
    addClipFromTranscript: callbacks.onAddClipFromTranscript,
    deleteClips: callbacks.onDeleteClip,
    // ... 所有callbacks映射
  }
});

// 用bridge执行plan中的命令（替代现有的executor.execute）
for (const command of currentPlan.commands) {
  const result = await bridge.execute({
    tool: `timeline.${command.type}`, // 或映射表
    parameters: command.payload,
  });
}
```

### 4. 权限分级依据

| 级别 | 标准 | 示例 |
|------|------|------|
| safe | 只读，无副作用 | 所有信息获取工具，ask_clarification |
| normal | 修改数据但可撤销（通过undo） | 添加/裁剪/移动片段，生成字幕 |
| dangerous | 破坏性操作或不可逆，或跨系统影响 | 删除片段，导出（涉及文件系统），移除静音（修改时间线） |

## 不在Phase 1范围

- LLM直接输出Tool Call格式（Phase 2）
- 多轮Tool Call（Phase 3）
- 新的业务逻辑实现（全部复用现有callbacks）
- 修改SecurityMiddleware（已足够支撑Phase 1）

## 测试策略

1. **单元测试**：每个action tool的handler，使用mock actions验证参数传递正确
2. **集成测试**：在aiCommandStore中通过Agent Bridge执行一个完整plan
3. **权限测试**：验证dangerous工具在manual模式下需要确认

## 风险与缓解

| 风险 | 缓解 |
|------|------|
| Tool参数与命令payload命名不一致 | 建立明确的映射表，在handler中做转换 |
| actions注入后ToolContext体积过大 | actions是引用，不会复制数据 |
| 权限分级争议 | 保守策略：不确定时设为更高级别 |
| 向后兼容性破坏 | 现有commandExecutor继续存在，Agent Bridge是新增层 |
