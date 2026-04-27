# AI Command Schema 设计文档

> 核心原则：AI 不能直接操作 UI，不能直接修改剪映草稿，只能输出结构化命令；命令由 Timeline Engine / Export Engine 校验、预览、确认和执行。

---

## 1. 设计目标

```text
用户自然语言
↓
AI 理解意图
↓
输出结构化命令
↓
系统校验命令
↓
用户确认或自动执行
↓
生成 TimelinePatch / ExportJob
↓
可撤销 / 可审计 / 可复现
```

目标：

1. AI 输出可解析 JSON。
2. 每个命令有明确 type。
3. 每个命令有 payload schema。
4. 执行前必须校验。
5. 修改项目的命令必须进入历史记录。
6. 高风险命令需要用户确认。
7. 执行结果必须可撤销或可追踪。

---

## 2. 命令总包结构

```ts
export interface AiCommandEnvelope {
  id: string;
  conversationId?: string;
  type: AiCommandType;
  payload: Record<string, unknown>;
  reason?: string;
  confidence?: number;
  requiresConfirmation: boolean;
  dryRun?: boolean;
  createdAt: string;
}
```

---

## 3. 命令类型

```ts
export type AiCommandType =
  | 'create_clip_from_transcript'
  | 'create_clips_from_ranges'
  | 'trim_clip'
  | 'split_clip'
  | 'move_clip'
  | 'delete_clip'
  | 'reorder_clips'
  | 'remove_silence'
  | 'remove_filler_words'
  | 'extract_highlights'
  | 'compress_to_duration'
  | 'generate_subtitles'
  | 'generate_title'
  | 'generate_cover_copy'
  | 'export_final_video'
  | 'export_jianying_draft'
  | 'export_audio_only'
  | 'create_export_job'
  | 'ask_clarification';
```

---

## 4. 执行结果

```ts
export interface AiCommandExecutionResult {
  commandId: string;
  status: 'success' | 'failed' | 'requires_confirmation' | 'requires_clarification';
  patchId?: string;
  exportJobId?: string;
  generatedText?: string;
  message: string;
  warnings?: string[];
  errors?: string[];
}
```

---

## 5. Timeline 修改命令

### create_clip_from_transcript

```ts
export interface CreateClipFromTranscriptPayload {
  mediaId: string;
  transcriptSegmentIds: string[];
  targetTrackId: string;
  subtitleTrackId?: string;
  appendToTimeline: boolean;
  paddingBefore?: number;
  paddingAfter?: number;
}
```

示例：

```json
{
  "id": "cmd_001",
  "type": "create_clip_from_transcript",
  "payload": {
    "mediaId": "media_001",
    "transcriptSegmentIds": ["seg_010", "seg_011"],
    "targetTrackId": "track_video_main",
    "subtitleTrackId": "track_subtitle_main",
    "appendToTimeline": true,
    "paddingBefore": 0.2,
    "paddingAfter": 0.25
  },
  "reason": "用户选中了这两句文本，需要生成对应视频片段。",
  "confidence": 0.96,
  "requiresConfirmation": false,
  "createdAt": "2026-04-25T00:00:00.000Z"
}
```

### trim_clip

```ts
export interface TrimClipPayload {
  clipId: string;
  sourceIn?: number;
  sourceOut?: number;
  timelineIn?: number;
  timelineOut?: number;
  mode: 'left' | 'right' | 'both';
}
```

### split_clip

```ts
export interface SplitClipPayload {
  clipId: string;
  time: number;
}
```

### move_clip

```ts
export interface MoveClipPayload {
  clipId: string;
  targetTrackId?: string;
  timelineIn: number;
  ripple?: boolean;
  snap?: boolean;
}
```

### delete_clip

```ts
export interface DeleteClipPayload {
  clipIds: string[];
  ripple?: boolean;
}
```

删除类命令默认需要确认。

---

## 6. 自动剪辑命令

### remove_silence

```ts
export interface RemoveSilencePayload {
  mediaIds?: string[];
  thresholdDb?: number;
  minSilenceDuration?: number;
  paddingBefore?: number;
  paddingAfter?: number;
  applyToTimeline: boolean;
}
```

### remove_filler_words

```ts
export interface RemoveFillerWordsPayload {
  transcriptDocumentIds: string[];
  fillerWords: string[];
  aggressiveness: 'low' | 'medium' | 'high';
  applyToTimeline: boolean;
}
```

### extract_highlights

```ts
export interface ExtractHighlightsPayload {
  mediaIds: string[];
  targetDuration?: number;
  maxSegments?: number;
  criteria: Array<'conflict' | 'information_density' | 'emotion' | 'conclusion' | 'novelty'>;
  createMarkers: boolean;
  createTimeline: boolean;
}
```

### compress_to_duration

```ts
export interface CompressToDurationPayload {
  targetDuration: number;
  strategy: 'remove_silence' | 'remove_redundancy' | 'keep_highlights' | 'balanced';
  preserveRequiredClips?: string[];
}
```

---

## 7. 字幕与文案命令

```ts
export interface GenerateSubtitlesPayload {
  transcriptDocumentId: string;
  targetTrackId: string;
  maxLines: number;
  maxCharsPerLine: number;
  styleId?: string;
}

export interface GenerateTitlePayload {
  timelineId: string;
  count: number;
  style: 'direct' | 'curiosity' | 'dramatic' | 'knowledge' | 'social';
}

export interface GenerateCoverCopyPayload {
  timelineId: string;
  count: number;
  maxChars: number;
}
```

---

## 8. 导出命令

### export_final_video

```ts
export interface ExportFinalVideoPayload {
  presetId?: string;
  format: 'mp4' | 'mov';
  resolution: '1080p' | '720p' | 'custom';
  width?: number;
  height?: number;
  fps: number;
  codec: 'h264' | 'h265';
  bitrate?: string;
  outputPath: string;
  openFolderAfterExport: boolean;
}
```

### export_jianying_draft

```ts
export interface ExportJianyingDraftPayload {
  outputPath: string;
  openInJianying: boolean;
  compatibleVersion: '5.9';
  includeSubtitles: boolean;
  includeAudio: boolean;
}
```

### create_export_job

```ts
export interface CreateExportJobPayload {
  targets: Array<'final_video' | 'jianying_draft' | 'audio_only' | 'cli_skill_package'>;
  presetId?: string;
  outputRoot: string;
  addToQueue: boolean;
}
```

---

## 9. 澄清命令

当用户意图不明确时，AI 不应猜测执行。

```ts
export interface AskClarificationPayload {
  question: string;
  options?: string[];
}
```

示例：

```json
{
  "id": "cmd_clarify_001",
  "type": "ask_clarification",
  "payload": {
    "question": "你想导出成片视频，还是导出剪映草稿继续精修？",
    "options": ["导出成片", "导出剪映草稿", "两个都导出"]
  },
  "requiresConfirmation": false,
  "createdAt": "2026-04-25T00:00:00.000Z"
}
```

---

## 10. 命令风险级别

```ts
export type AiCommandRiskLevel = 'low' | 'medium' | 'high';
```

| 风险级别 | 命令示例 | 是否需要确认 |
|---|---|---|
| low | generate_title, generate_cover_copy | 否 |
| medium | create_clip_from_transcript, trim_clip, split_clip | 可配置 |
| high | delete_clip, remove_filler_words, compress_to_duration, export_* | 是 |

默认策略：

```text
生成建议：不需要确认
修改时间线：需要生成预览，可撤销
删除内容：需要确认
导出任务：需要确认
```

---

## 11. 校验流程

```text
AI 输出 JSON
↓
解析 JSON
↓
校验 envelope 字段
↓
根据 type 校验 payload schema
↓
检查资源引用是否存在
↓
检查时间范围是否合法
↓
检查是否需要用户确认
↓
执行或生成预览
↓
写入 commandHistory
```

---

## 12. Command Preview

```ts
export interface CommandPreview {
  commandId: string;
  summary: string;
  affectedClipIds: string[];
  affectedTrackIds: string[];
  estimatedDurationChange?: number;
  warnings: string[];
  beforeTimelineSnapshotId?: string;
  afterTimelineSnapshotId?: string;
}
```

---

## 13. 用户语句到命令映射

| 用户语句 | 命令 |
|---|---|
| 帮我剪成 60 秒 | compress_to_duration |
| 删除停顿 | remove_silence |
| 删除口头禅 | remove_filler_words |
| 提取高光 | extract_highlights |
| 把这句话加到时间线 | create_clip_from_transcript |
| 导出成片 | export_final_video |
| 导出剪映草稿 | export_jianying_draft |
| 两个都导出 | create_export_job |
| 生成标题 | generate_title |
| 生成封面文案 | generate_cover_copy |

---

## 14. AI 系统提示词

```text
你是一个视频剪辑时间线助手。
你不能直接操作 UI，也不能直接修改文件。
你只能输出符合 AiCommandEnvelope 的 JSON 命令。
如果用户意图不明确，输出 ask_clarification 命令。
如果命令会删除片段、压缩时间线或导出文件，requiresConfirmation 必须为 true。
不要输出 Markdown，不要输出解释性文字，只输出 JSON。
```

---

## 15. 执行器接口

```ts
export interface AiCommandExecutor {
  validate(command: AiCommandEnvelope, context: CommandContext): ValidationResult;
  preview(command: AiCommandEnvelope, context: CommandContext): CommandPreview;
  execute(command: AiCommandEnvelope, context: CommandContext): Promise<AiCommandExecutionResult>;
}

export interface CommandContext {
  projectId: string;
  timeline: Timeline;
  media: MediaAsset[];
  transcripts: TranscriptDocument[];
  settings: ProjectSettingsSnapshot;
}
```

---

## 16. 最小实现顺序

```text
1. 定义 AiCommandEnvelope 和 AiCommandType
2. 为每个 command type 定义 payload 类型
3. 实现 command schema validator
4. 实现 ask_clarification
5. 实现 create_clip_from_transcript
6. 实现 trim / split / move / delete
7. 实现 remove_silence / extract_highlights 的占位逻辑
8. 实现 export_final_video / export_jianying_draft
9. 实现 command preview
10. 实现 commandHistory 持久化
```

---

## 17. 给 AI 编码工具的提示词

```text
你正在实现一个 AI 视频剪辑工作台的 AI Command Schema 和执行器。
要求：
1. AI 不能直接操作 UI，只能输出 JSON 命令。
2. 定义 AiCommandEnvelope、AiCommandType、各类 payload 类型。
3. 使用 zod 或类似 schema 校验每个命令。
4. 实现 validateCommand、previewCommand、executeCommand。
5. 高风险命令必须 requiresConfirmation=true。
6. 所有修改 Timeline 的命令必须返回 TimelinePatch，并支持 undo/redo。
7. 实现 ask_clarification，当用户意图不明确时不要猜测执行。
8. 实现导出类命令 export_final_video、export_jianying_draft、create_export_job。
9. 实现 commandHistory 记录，包括 proposed、confirmed、executed、failed 状态。
10. 输出代码时拆分为 commandTypes.ts、commandSchemas.ts、commandValidator.ts、commandExecutor.ts、commandPreview.ts。
```
