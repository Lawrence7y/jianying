# Timeline Model 设计文档

> 核心原则：Timeline Model 是唯一真相源。剪映草稿、FFmpeg 命令、预览状态、AI 修改结果，都必须从内部 Timeline Model 编译得到。

---

## 1. 设计目标

Timeline Model 同时服务：

```text
用户手动编辑
AI 结构化修改
粗剪预览
成片导出
剪映草稿导出
撤销 / 重做
```

它必须满足：

1. 可序列化到项目文件。
2. 可被 UI 渲染为时间线。
3. 可被 AI Command 修改。
4. 可生成 undo / redo 记录。
5. 可编译为 FFmpeg 导出任务。
6. 可编译为剪映草稿。
7. 不强绑定剪映草稿格式。

---

## 2. 时间单位

内部统一使用秒：

```ts
type Seconds = number;
```

规则：

```text
sourceIn / sourceOut / timelineIn / timelineOut 全部使用秒
UI 显示时再转换为 00:00:12.340
导出时再转换为 FFmpeg / 剪映需要的单位
```

禁止在核心模型中混用帧编号、毫秒整数、剪映内部单位。

---

## 3. 核心对象关系

```text
Project
└─ Timeline
   ├─ Track[]
   │  └─ Clip[]
   ├─ Marker[]
   ├─ Playhead
   └─ Selection

MediaAsset
└─ 被 Clip 通过 mediaId 引用

TranscriptSegment
└─ 可生成 MediaClip / SubtitleClip
```

---

## 4. TypeScript 核心类型

### 4.1 Timeline

```ts
export interface Timeline {
  id: string;
  name: string;
  version: number;
  fps: number;
  width: number;
  height: number;
  duration: Seconds;
  tracks: Track[];
  markers: TimelineMarker[];
  playhead: Seconds;
  selection: TimelineSelection;
  createdAt: string;
  updatedAt: string;
}
```

### 4.2 Track

```ts
export type TrackType = 'video' | 'audio' | 'subtitle' | 'image' | 'bgm';

export interface Track {
  id: string;
  type: TrackType;
  name: string;
  order: number;
  locked: boolean;
  muted: boolean;
  visible: boolean;
  height: number;
  clips: Clip[];
}
```

### 4.3 Clip

```ts
export type ClipType = 'video' | 'audio' | 'subtitle' | 'image' | 'generated';

export interface BaseClip {
  id: string;
  type: ClipType;
  trackId: string;
  timelineIn: Seconds;
  timelineOut: Seconds;
  name?: string;
  color?: string;
  disabled?: boolean;
  metadata?: Record<string, unknown>;
}

export interface MediaClip extends BaseClip {
  type: 'video' | 'audio' | 'image';
  mediaId: string;
  sourceIn: Seconds;
  sourceOut: Seconds;
  speed: number;
  volume?: number;
  transform?: ClipTransform;
}

export interface SubtitleClip extends BaseClip {
  type: 'subtitle';
  text: string;
  transcriptSegmentIds?: string[];
  style?: SubtitleStyleRef;
}

export type Clip = MediaClip | SubtitleClip;
```

### 4.4 Transform

```ts
export interface ClipTransform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
}
```

第一版只保存 transform，不做复杂关键帧。

---

## 5. 第一版轨道约束

第一版只开放粗剪级轨道：

```text
主视频轨
原声音频轨
字幕轨
BGM 轨
```

建议默认轨道：

```ts
const defaultTracks: Track[] = [
  { id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [] },
  { id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [] },
  { id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [] },
  { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] }
];
```

---

## 6. 时间规则

```text
timelineOut > timelineIn
sourceOut > sourceIn
sourceIn >= 0
sourceOut <= mediaAsset.duration
timelineIn >= 0
```

当 `speed = 1`：

```text
timelineOut - timelineIn = sourceOut - sourceIn
```

当 `speed != 1`：

```text
timelineDuration = sourceDuration / speed
```

第一版同一轨道默认不允许片段重叠。

---

## 7. 核心编辑操作

### createClip

```ts
interface CreateClipInput {
  trackId: string;
  mediaId?: string;
  type: ClipType;
  sourceIn?: Seconds;
  sourceOut?: Seconds;
  timelineIn: Seconds;
  text?: string;
  transcriptSegmentIds?: string[];
}
```

### trimClip

```ts
interface TrimClipInput {
  clipId: string;
  sourceIn?: Seconds;
  sourceOut?: Seconds;
  timelineIn?: Seconds;
  timelineOut?: Seconds;
  mode: 'left' | 'right' | 'both';
}
```

### splitClip

```ts
interface SplitClipInput {
  clipId: string;
  time: Seconds;
}
```

规则：

```text
time 必须落在 clip.timelineIn 与 clip.timelineOut 之间
分割后生成两个 clip
第二个 clip 获取新 id
source 时间保持连续
```

### moveClip

```ts
interface MoveClipInput {
  clipId: string;
  targetTrackId?: string;
  timelineIn: Seconds;
  ripple?: boolean;
  snap?: boolean;
}
```

### deleteClip

```ts
interface DeleteClipInput {
  clipIds: string[];
  ripple?: boolean;
}
```

---

## 8. 撤销 / 重做

所有用户操作和 AI 操作都必须生成 `TimelinePatch`。

```ts
export interface TimelinePatch {
  id: string;
  commandId?: string;
  description: string;
  before: Timeline;
  after: Timeline;
  createdAt: string;
}
```

第一版可以用完整快照实现 undo / redo，后期再优化为 JSON Patch。

---

## 9. 文本选片到时间线

```text
用户选中文本
↓
定位 TranscriptSegment / TranscriptWord
↓
计算 sourceIn / sourceOut
↓
前后扩展 0.15 - 0.3 秒
↓
创建 MediaClip
↓
创建 SubtitleClip
```

默认扩展：

```text
sourceIn = max(0, selectedStart - 0.2)
sourceOut = min(mediaDuration, selectedEnd + 0.25)
```

---

## 10. 粗剪预览策略

第一版只做结构预览：

```text
playhead 位于 timeline 时间 T
↓
找到当前 video clip
↓
sourceTime = clip.sourceIn + (T - clip.timelineIn) * clip.speed
↓
播放器 seek 到 sourceTime
↓
播放到 clip.sourceOut 后跳到下一个 clip
↓
字幕轨根据 T 叠加显示
```

不预览复杂滤镜、调色、转场、多层合成、复杂关键帧。

---

## 11. 导出编译

### FFmpeg

```text
TimelineModel
↓
裁剪临时片段
↓
统一编码参数
↓
concat 合并
↓
叠加字幕或导出 SRT
```

### 剪映草稿

```text
TimelineModel
↓
JianyingDraftCompiler
↓
materials / tracks / segments / texts
↓
剪映草稿目录
```

剪映草稿编译器不得反向污染 TimelineModel。

---

## 12. 校验器

导出前必须校验：

```text
clip 时间非法
overlap 冲突
mediaId 不存在
sourceOut 超过素材时长
trackId 不存在
subtitle 文本为空
timeline duration 异常
```

---

## 13. 最小实现顺序

```text
1. Timeline / Track / Clip 类型
2. create / trim / split / move / delete
3. validateTimeline
4. undo / redo 快照
5. 文本选片生成 Clip
6. 粗剪预览映射
7. FFmpegExportPlan
8. JianyingDraftCompiler
```

---

## 14. 给 AI 编码工具的提示词

```text
你正在实现一个 AI 视频剪辑工作台的内部 Timeline Model。
要求：
1. 使用 TypeScript 定义 Timeline、Track、Clip、MediaClip、SubtitleClip、TimelineMarker 等类型。
2. Timeline 是唯一真相源，不允许依赖剪映草稿格式。
3. 实现 createClip、trimClip、splitClip、moveClip、deleteClip、reorderClips。
4. 所有操作必须返回 TimelinePatch，支持 undo/redo。
5. 实现 validateTimeline，检查时间非法、片段重叠、素材不存在、轨道不存在。
6. 实现 transcript selection 到 MediaClip/SubtitleClip 的转换。
7. 实现用于粗剪预览的 timelineTimeToSourceTime 映射。
8. 不实现复杂特效、转场、关键帧和多层合成。
输出代码时拆分为 types.ts、operations.ts、validator.ts、previewMapper.ts、undoRedo.ts。
```
