# 技术差距分析实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 10 项技术差距转化为可执行的分阶段改进，提升 AI 剪辑工作台的产品完整度。

**Architecture:** 按依赖关系分 4 个阶段：基础能力补全 → AI 感知增强 → 产品化打磨 → 自动化验证。每阶段内任务独立可交付。

**Tech Stack:** TypeScript, Electron, React, Zustand, Python/FastAPI, FFmpeg, OpenAI-compatible API

---

## 阶段总览

| 阶段 | 主题 | 包含差距 | 预估工作量 |
|------|------|----------|-----------|
| P1 | 基础能力闭环 | #3 时间线编辑增强, #4 字幕导出闭环, #10 启动模式(已完成) | 3-5 天 |
| P2 | AI 感知增强 | #1 视频帧理解, #2 自然语言剪辑, #5 风格模仿落地 | 5-8 天 |
| P3 | 产品化打磨 | #6 分镜检测验证, #7 导出场景验证, #8 模板产品化 | 3-5 天 |
| P4 | 自动化验证 | #9 UI 自动化测试 | 3-5 天 |

---

## P1: 基础能力闭环

### Task 1: 时间线多选片段批量操作

**差距:** #3 时间线编辑 — 缺少多选片段批量移动

**Files:**
- Modify: `app/core/timeline-model/types.ts` — 扩展 `TimelineSelection` 支持多 clipId
- Modify: `app/core/timeline-model/operations.ts` — 新增 `batchMoveClips` 操作
- Modify: `app/frontend/src/components/TimelinePanel.tsx` — 多选 UI (Ctrl+Click, 框选)
- Modify: `app/frontend/src/store/timelineStore.ts` — 多选状态管理
- Test: `app/frontend/scripts/verify-timeline-multiselect.mjs`

- [ ] **Step 1: 写失败的验证脚本**

```javascript
// verify-timeline-multiselect.mjs
import { createTimeline, createClip, batchMoveClips } from '../src/core/timeline-model/index.ts';

const timeline = createTimeline();
const clip1 = createClip({ trackId: 'track_video_main', timelineIn: 0, timelineOut: 5, sourceIn: 0, sourceOut: 5, mediaId: 'm1' });
const clip2 = createClip({ trackId: 'track_video_main', timelineIn: 5, timelineOut: 10, sourceIn: 0, sourceOut: 5, mediaId: 'm2' });
let t = timeline;
t = { ...t, tracks: t.tracks.map(tr => tr.id === 'track_video_main' ? { ...tr, clips: [clip1, clip2] } : tr) };

// batchMoveClips 应该同时移动多个片段
const result = batchMoveClips(t, { clipIds: [clip1.id, clip2.id], delta: 2, trackId: 'track_video_main' });
assert(result.tracks.find(tr => tr.id === 'track_video_main').clips[0].timelineIn === 2);
assert(result.tracks.find(tr => tr.id === 'track_video_main').clips[1].timelineIn === 7);
console.log('PASS: batchMoveClips');
```

- [ ] **Step 2: 运行验证确认失败**

Run: `node --experimental-strip-types app/frontend/scripts/verify-timeline-multiselect.mjs`
Expected: FAIL — `batchMoveClips` 未定义

- [ ] **Step 3: 实现 batchMoveClips**

在 `operations.ts` 中添加:
```typescript
export function batchMoveClips(timeline: Timeline, input: { clipIds: string[]; delta: number; trackId: string }): Timeline {
  const t = cloneTimeline(timeline);
  const track = t.tracks.find(tr => tr.id === input.trackId);
  if (!track) return t;
  for (const clip of track.clips) {
    if (input.clipIds.includes(clip.id)) {
      clip.timelineIn = Math.max(0, clip.timelineIn + input.delta);
      clip.timelineOut = clip.timelineIn + (clip.timelineOut - clip.timelineIn);
    }
  }
  recalcDuration(t);
  return t;
}
```

- [ ] **Step 4: 运行验证确认通过**

Run: `node --experimental-strip-types app/frontend/scripts/verify-timeline-multiselect.mjs`
Expected: PASS

- [ ] **Step 5: 实现 TimelinePanel 多选 UI**

在 `TimelinePanel.tsx` 中:
- Ctrl+Click 切换选中状态（支持多 clipId）
- 框选（拖拽选区）批量选中
- 选中后拖拽任一片段时，所有选中片段同步移动

- [ ] **Step 6: 运行完整验证套件**

Run: `npm.cmd run verify:timeline-phase1 && npm.cmd run verify:timeline-operations`
Expected: 全部 PASS

- [ ] **Step 7: Commit**

```bash
git add app/core/timeline-model/operations.ts app/core/timeline-model/types.ts app/frontend/src/components/TimelinePanel.tsx app/frontend/src/store/timelineStore.ts app/frontend/scripts/verify-timeline-multiselect.mjs
git commit -m "feat(timeline): add multi-select batch move for clips"
```

---

### Task 2: 时间线吸附/对齐可视化

**差距:** #3 时间线编辑 — 吸附/对齐缺少可视化指示

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx` — 吸附指示线渲染
- Modify: `app/frontend/src/store/timelineStore.ts` — snap indicator 状态
- Test: `app/frontend/scripts/verify-timeline-snap-visual.mjs`

- [ ] **Step 1: 写失败验证**

验证 `timelineStore` 导出 `snapIndicator` 状态和 `setSnapIndicator` action。

- [ ] **Step 2: 运行确认失败**

Run: `node --experimental-strip-types app/frontend/scripts/verify-timeline-snap-visual.mjs`
Expected: FAIL

- [ ] **Step 3: 实现 snap indicator**

在 `timelineStore.ts` 添加:
```typescript
snapIndicator: { visible: false, position: 0, type: 'clip-edge' as 'clip-edge' | 'playhead' | 'marker' },
setSnapIndicator: (indicator) => set({ snapIndicator: indicator }),
```

在 `TimelinePanel.tsx` canvas 渲染中:
- 当拖拽片段触发吸附时，绘制竖线指示吸附位置
- 吸附线颜色区分类型（片段边缘=蓝，播放头=绿，标记=黄）

- [ ] **Step 4: 运行确认通过**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(timeline): add snap indicator visualization"
```

---

### Task 3: 轨道锁定/隐藏/静音交互

**差距:** #3 时间线编辑 — 缺少轨道锁定/隐藏/静音完整交互

**Files:**
- Modify: `app/core/timeline-model/types.ts` — Track 增加 `locked` 字段
- Modify: `app/core/timeline-model/operations.ts` — 锁定轨道禁止编辑
- Modify: `app/frontend/src/components/TimelinePanel.tsx` — 轨道控制按钮
- Modify: `app/frontend/src/store/timelineStore.ts` — toggleTrackLocked/toggleTrackHidden

- [ ] **Step 1: 写失败验证**

验证 `Track` 类型有 `locked` 字段，`toggleTrackLocked` 存在。

- [ ] **Step 2: 实现 Track 类型扩展**

在 `types.ts` 的 `Track` 接口添加:
```typescript
locked?: boolean;
```

- [ ] **Step 3: 实现轨道操作**

在 `timelineStore.ts` 添加:
```typescript
toggleTrackLocked: (trackId: string) => {
  const project = get().project;
  if (!project) return;
  const timeline = { ...project.timeline };
  timeline.tracks = timeline.tracks.map(tr =>
    tr.id === trackId ? { ...tr, locked: !tr.locked } : tr
  );
  get().updateTimeline(timeline);
},
toggleTrackHidden: (trackId: string) => {
  // 类似实现，控制轨道可见性
},
toggleTrackMuted: (trackId: string) => {
  // 类似实现，控制轨道静音
},
```

- [ ] **Step 4: 实现 TimelinePanel 轨道控制 UI**

在轨道头部添加:
- 🔒 锁定按钮（锁定后禁止编辑该轨道片段）
- 👁 隐藏按钮（隐藏轨道渲染）
- 🔇 静音按钮（仅音频轨道，静音播放）

- [ ] **Step 5: 实现锁定保护**

在 `operations.ts` 的编辑操作中检查 `track.locked`:
```typescript
if (track.locked) throw new Error('轨道已锁定');
```

- [ ] **Step 6: 运行验证套件**

Run: `npm.cmd run verify:timeline-phase1 && npm.cmd run verify:timeline-operations`

- [ ] **Step 7: Commit**

```bash
git commit -m "feat(timeline): add track lock/hide/mute controls"
```

---

### Task 4: 字幕烧录导出

**差距:** #4 字幕功能 — MP4 导出缺少字幕烧录

**Files:**
- Modify: `app/backend/services/ffmpeg_service.py` — 添加 subtitles filter
- Modify: `app/frontend/src/services/exportService.ts` — 传递字幕参数
- Modify: `app/frontend/src/components/ExportCenter.tsx` — 字幕烧录选项
- Test: `app/frontend/scripts/verify-subtitle-burnin.mjs`

- [ ] **Step 1: 写失败验证**

验证 `exportService.compilePlan()` 在 `includeSubtitles=true` 时生成 `subtitleSegments` 字段。

- [ ] **Step 2: 运行确认失败**

Run: `node --experimental-strip-types app/frontend/scripts/verify-subtitle-burnin.mjs`
Expected: FAIL — `subtitleSegments` 未定义

- [ ] **Step 3: 实现前端字幕编译**

在 `exportService.ts` 的 `compilePlan()` 中:
```typescript
if (options.includeSubtitles) {
  const subtitleClips = timeline.tracks
    .find(tr => tr.id === 'track_subtitle_main')?.clips || [];
  plan.subtitleSegments = subtitleClips.map(clip => ({
    text: clip.text,
    startTime: clip.timelineIn,
    endTime: clip.timelineOut,
    style: clip.style || {},
  }));
}
```

- [ ] **Step 4: 实现后端字幕烧录**

在 `ffmpeg_service.py` 的 `run_export()` 中，当 `plan.subtitleSegments` 存在时:
```python
if plan.subtitle_segments:
    # 生成 SRT 临时文件
    srt_path = generate_srt(plan.subtitle_segments)
    # 使用 subtitles filter 烧录
    filter_complex = f"subtitles={srt_path}:force_style='FontSize=24,PrimaryColour=&H00FFFFFF'"
```

- [ ] **Step 5: ExportCenter 添加字幕烧录开关**

在视频导出选项中添加 "烧录字幕" 复选框，默认关闭，附说明文字:
"将时间线上的字幕烧录到视频画面中（Beta）"

- [ ] **Step 6: 运行验证**

Run: `node --experimental-strip-types app/frontend/scripts/verify-subtitle-burnin.mjs`

- [ ] **Step 7: Commit**

```bash
git commit -m "feat(export): add subtitle burn-in for MP4 export"
```

---

## P2: AI 感知增强

### Task 5: 关键帧提取服务

**差距:** #1 AI 视频帧理解 — 后端缺少关键帧提取能力

**Files:**
- Modify: `app/backend/main.py` — 新增 `/api/media/keyframes` 端点
- Create: `app/backend/services/keyframe_service.py` — 关键帧提取逻辑
- Modify: `app/frontend/src/services/backendClient.ts` — 添加 `getKeyframes` 方法
- Test: 后端端点手动测试

- [ ] **Step 1: 创建关键帧提取服务**

```python
# app/backend/services/keyframe_service.py
import subprocess, json, base64, tempfile, os
from pathlib import Path

def extract_keyframes(video_path: str, max_frames: int = 8, method: str = 'interval') -> dict:
    """从视频中提取关键帧，返回 base64 编码的缩略图列表"""
    # 获取视频时长
    probe_cmd = ['ffprobe', '-v', 'quiet', '-print_format', 'json', '-show_format', video_path]
    probe_result = subprocess.run(probe_cmd, capture_output=True, text=True)
    duration = float(json.loads(probe_result.stdout)['format']['duration'])

    # 按间隔提取帧
    interval = duration / (max_frames + 1)
    frames = []
    for i in range(max_frames):
        timestamp = interval * (i + 1)
        with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as tmp:
            tmp_path = tmp.name
        cmd = ['ffmpeg', '-ss', str(timestamp), '-i', video_path, '-vframes', '1', '-q:v', '2', '-y', tmp_path]
        subprocess.run(cmd, capture_output=True)
        if os.path.exists(tmp_path):
            with open(tmp_path, 'rb') as f:
                frames.append({
                    'timestamp': timestamp,
                    'index': i,
                    'data': base64.b64encode(f.read()).decode('utf-8'),
                })
            os.unlink(tmp_path)

    return {'duration': duration, 'frameCount': len(frames), 'frames': frames}
```

- [ ] **Step 2: 注册后端端点**

在 `main.py` 中:
```python
from services.keyframe_service import extract_keyframes

@app.post("/api/media/keyframes")
async def media_keyframes(request: Request):
    body = await request.json()
    result = extract_keyframes(body['path'], body.get('maxFrames', 8))
    return result
```

- [ ] **Step 3: 前端客户端方法**

在 `backendClient.ts` 中:
```typescript
export async function getKeyframes(path: string, maxFrames = 8): Promise<KeyframeResult> {
  const resp = await fetch(`${BACKEND_URL}/api/media/keyframes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ path, maxFrames }),
  });
  return resp.json();
}
```

- [ ] **Step 4: 验证端点**

Run: `curl -X POST http://127.0.0.1:8910/api/media/keyframes -H "Content-Type: application/json" -d '{"path":"test.mp4","maxFrames":4}'`

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(backend): add keyframe extraction endpoint"
```

---

### Task 6: Visual Summarizer 层

**差距:** #1 AI 视频帧理解 — 缺少视觉摘要注入 LLM 上下文

**Files:**
- Create: `app/core/visual-summarizer/types.ts` — VisualSummary 类型
- Create: `app/core/visual-summarizer/summarizer.ts` — 视觉摘要生成器
- Modify: `app/core/command-system/llmPromptBuilder.ts` — 注入 visualSummaries
- Modify: `app/frontend/src/store/aiCommandStore.ts` — 调用视觉摘要流程

- [ ] **Step 1: 定义类型**

```typescript
// app/core/visual-summarizer/types.ts
export interface VisualSummary {
  mediaId: string;
  frames: Array<{
    timestamp: number;
    description: string;  // 由 vision model 生成
    tags: string[];       // 如: '人物', '舞蹈', '户外', '夜景'
  }>;
  overallDescription: string;  // 整体画面风格摘要
  dominantElements: string[];  // 主要视觉元素
}

export interface VisualSummarizerConfig {
  provider: 'openai' | 'local';
  model: string;
  apiKey?: string;
  baseUrl?: string;
}
```

- [ ] **Step 2: 实现 summarizer**

```typescript
// app/core/visual-summarizer/summarizer.ts
export async function generateVisualSummary(
  keyframes: KeyframeResult,
  config: VisualSummarizerConfig
): Promise<VisualSummary> {
  // 构建 vision prompt
  const messages = [{
    role: 'user',
    content: [
      { type: 'text', text: '请分析这些视频关键帧，描述画面内容、风格、人物动作、场景...' },
      ...keyframes.frames.map(f => ({
        type: 'image_url',
        image_url: { url: `data:image/jpeg;base64,${f.data}` }
      }))
    ]
  }];
  // 调用 vision API
  const response = await callVisionAPI(messages, config);
  return parseVisualSummary(response, keyframes);
}
```

- [ ] **Step 3: 注入 LLM 上下文**

在 `llmPromptBuilder.ts` 的 system prompt 中:
```
## 视觉上下文
如果提供了 visualSummaries，请基于画面内容理解用户意图。
${visualSummaries.map(s => `- ${s.mediaId}: ${s.overallDescription}`).join('\n')}
```

- [ ] **Step 4: 在 AI 流程中调用**

在 `aiCommandStore.ts` 的 plan 阶段:
```typescript
// 获取当前项目媒体的关键帧
const keyframes = await getKeyframes(activeMedia.path);
// 生成视觉摘要（如果有 vision provider）
if (settings.llm.supportsVision) {
  const summary = await generateVisualSummary(keyframes, llmConfig);
  context.visualSummaries = [summary];
}
```

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(ai): add visual summarizer layer for video understanding"
```

---

### Task 7: 自然语言剪辑增强 — 规则 planner 扩展

**差距:** #2 自然语言剪辑 — 规则 planner 覆盖面不足

**Files:**
- Modify: `app/core/command-system/commandPlanner.ts` — 扩展关键词匹配
- Modify: `app/core/command-system/llmPromptBuilder.ts` — 丰富 prompt 示例
- Test: `app/frontend/scripts/verify-nl-planner.mjs`

- [ ] **Step 1: 写失败验证**

新增测试用例覆盖 "抖音风格"、"卡点"、"突出人物" 等口语化指令。

- [ ] **Step 2: 运行确认失败**

- [ ] **Step 3: 扩展关键词映射**

在 `commandPlanner.ts` 的 `parseUserPrompt()` 中添加:
```typescript
const STYLE_KEYWORDS = {
  douyin: ['抖音', '卡点', '节奏感', '短平快'],
  cinematic: ['电影感', '大片', '慢镜头', '大气'],
  vlog: ['vlog', '日常', '生活', '轻松'],
  tutorial: ['教程', '教学', '步骤', '讲解'],
};

const ACTION_KEYWORDS = {
  highlight: ['高光', '精彩', '亮点', '最好看的'],
  remove_filler: ['去掉', '删除', '剪掉', '废话', '停顿'],
  compress: ['压缩', '缩短', '精简', '太长了'],
  reorder: ['重排', '调整顺序', '先', '后'],
};
```

- [ ] **Step 4: 丰富 LLM prompt**

在 `llmPromptBuilder.ts` 中添加更多 few-shot 示例:
```
用户: "帮我把这几个素材剪成抖音风格的舞蹈视频"
→ 思考: 用户要抖音风格，需要快节奏、卡点、短片段
→ 工具调用: smart.extractHighlights + timeline.reorderClips + export.video
```

- [ ] **Step 5: 运行验证**

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(ai): expand rule planner with style/action keywords"
```

---

### Task 8: 风格模仿实际应用

**差距:** #5 风格模仿 — style.transfer 仅写元数据，未实际调整剪辑

**Files:**
- Modify: `app/core/agent-tools/tools/styleTools.ts` — style.transfer 实际应用
- Modify: `app/frontend/src/components/StyleTransferDialog.tsx` — 应用预览
- Modify: `app/core/timeline-model/operations.ts` — 新增 `applyStyleToTimeline`

- [ ] **Step 1: 写失败验证**

验证 `applyStyleToTimeline` 函数根据 StyleProfile 调整片段时长和转场。

- [ ] **Step 2: 实现 applyStyleToTimeline**

```typescript
// operations.ts
export function applyStyleToTimeline(timeline: Timeline, style: StyleProfile): Timeline {
  const t = cloneTimeline(timeline);
  const videoTrack = t.tracks.find(tr => tr.id === 'track_video_main');
  if (!videoTrack) return t;

  // 根据风格节奏调整片段时长
  if (style.rhythm.avgShotDuration) {
    for (const clip of videoTrack.clips) {
      const targetDuration = style.rhythm.avgShotDuration;
      const currentDuration = clip.timelineOut - clip.timelineIn;
      if (Math.abs(currentDuration - targetDuration) > 0.5) {
        clip.timelineOut = clip.timelineIn + targetDuration;
        clip.sourceOut = clip.sourceIn + targetDuration;
      }
    }
  }

  // 重新排列片段避免重叠
  let cursor = 0;
  for (const clip of videoTrack.clips) {
    const duration = clip.timelineOut - clip.timelineIn;
    clip.timelineIn = cursor;
    clip.timelineOut = cursor + duration;
    cursor = clip.timelineOut;
  }

  recalcDuration(t);
  return t;
}
```

- [ ] **Step 3: 更新 style.transfer 工具**

在 `styleTools.ts` 的 `style.transfer` handler 中:
```typescript
handler: async (params, context) => {
  const style = await analyzeStyle(params.referencePath);
  const newTimeline = applyStyleToTimeline(context.project.timeline, style);
  context.actions.updateTimeline(newTimeline);
  return { success: true, appliedStyle: style };
}
```

- [ ] **Step 4: StyleTransferDialog 添加预览**

在对话框中添加 "应用到时间线" 按钮，点击后:
1. 预览调整后的时间线缩略图
2. 显示变更摘要（调整了 N 个片段，平均时长 X→Y 秒）
3. 确认后执行

- [ ] **Step 5: 运行验证**

Run: `npm.cmd run verify:ai-phase4`

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(style): apply style profile to timeline clips"
```

---

## P3: 产品化打磨

### Task 9: 分镜检测质量验证

**差距:** #6 分镜检测 — 需要真实视频验证

**Files:**
- Test: 使用项目中的 MP4 文件验证 `/scene-detect`
- Modify: `app/frontend/src/components/SceneDetectionDialog.tsx` — 结果展示优化

- [ ] **Step 1: 用真实视频测试分镜检测**

```bash
curl -X POST http://127.0.0.1:8910/scene-detect \
  -H "Content-Type: application/json" \
  -d '{"path":"D:\\360Downloads\\jianying\\11b96e09-6c9f-4539-8dc8-5e6241b80c7f_original.mp4"}'
```

记录: 返回的场景数量、时间戳精度、是否遗漏明显切换点。

- [ ] **Step 2: 优化结果展示**

在 `SceneDetectionDialog.tsx` 中:
- 场景缩略图预览（每个场景起始帧）
- 场景时长分布图
- 一键 "全部标记到时间线" 按钮
- 单个场景 "跳转预览" 功能

- [ ] **Step 3: 添加置信度阈值滑块**

允许用户调整检测灵敏度（0.3-0.8），过滤低置信度切换点。

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(scene): improve detection result display and sensitivity control"
```

---

### Task 10: 导出场景矩阵验证

**差距:** #7 导出 — 缺少真实场景覆盖

**Files:**
- Create: `app/frontend/scripts/verify-export-matrix.mjs` — 导出场景矩阵测试
- Modify: `app/backend/services/ffmpeg_service.py` — 修复发现的问题

- [ ] **Step 1: 创建导出测试矩阵**

```javascript
// verify-export-matrix.mjs
const TEST_CASES = [
  { name: '单视频无音频', segments: 1, audioSegments: 0, format: 'mp4' },
  { name: '单视频有BGM', segments: 1, audioSegments: 1, format: 'mp4' },
  { name: '多视频拼接', segments: 3, audioSegments: 0, format: 'mp4' },
  { name: '多视频+多音频', segments: 3, audioSegments: 2, format: 'mp4' },
  { name: '仅音频导出', segments: 0, audioSegments: 1, format: 'mp3' },
  { name: '含字幕导出', segments: 1, audioSegments: 0, format: 'mp4', subtitles: true },
  { name: '剪映草稿导出', segments: 2, audioSegments: 1, format: 'jianying' },
  { name: '长视频(>10min)', segments: 1, audioSegments: 0, format: 'mp4', longVideo: true },
  { name: '4K素材', segments: 1, audioSegments: 0, format: 'mp4', resolution: '3840x2160' },
  { name: '路径含中文', segments: 1, audioSegments: 0, format: 'mp4', chinesePath: true },
];
```

- [ ] **Step 2: 运行 dry-run 测试**

对每个测试用例运行 `compilePlan()` + `FFmpeg dry-run`，验证:
- 命令行参数正确性
- 不会因路径问题崩溃
- 输出文件路径有效

- [ ] **Step 3: 运行真实导出测试**

对关键用例运行真实 FFmpeg 导出:
- 输出文件可播放
- 音视频同步
- 字幕可见（如启用）

- [ ] **Step 4: 修复发现的问题**

根据测试结果修复 `ffmpeg_service.py` 中的问题。

- [ ] **Step 5: Commit**

```bash
git commit -m "test(export): add export matrix verification and fix edge cases"
```

---

### Task 11: 项目模板产品化

**差距:** #8 模板 — 模板仅改配置，不够产品化

**Files:**
- Modify: `app/core/templates/types.ts` — 扩展 TemplateConfig
- Modify: `app/core/templates/presets.ts` — 丰富预设模板
- Modify: `app/frontend/src/components/TemplateSelector.tsx` — 模板预览增强
- Modify: `app/frontend/src/store/templateStore.ts` — 模板应用逻辑

- [ ] **Step 1: 扩展模板类型**

在 `types.ts` 的 `TemplateConfig` 中添加:
```typescript
export interface TemplateConfig {
  // 现有字段...
  trackStructure?: TrackPreset[];     // 预设轨道结构
  introOutro?: IntroOutroConfig;       // 片头片尾配置
  subtitleStyle?: SubtitleStyleConfig; // 字幕样式预设
  aiPromptPresets?: string[];          // AI prompt 预设
  platformSpec?: PlatformSpec;         // 平台规格约束
}

export interface TrackPreset {
  id: string;
  type: 'video' | 'audio' | 'subtitle' | 'bgm';
  name: string;
  locked?: boolean;
  muted?: boolean;
}

export interface PlatformSpec {
  maxDuration?: number;       // 最大时长(秒)
  maxFileSize?: number;       // 最大文件大小(MB)
  requiredFormat?: string;    // 必须格式
  aspectRatio?: string;       // 宽高比
  recommendedFps?: number;    // 推荐帧率
}
```

- [ ] **Step 2: 丰富预设模板**

更新 `presets.ts` 中的 5 个预设:
```typescript
{
  id: 'douyin',
  name: '抖音竖版',
  config: {
    width: 1080, height: 1920, fps: 30,
    trackStructure: [
      { id: 'track_video_main', type: 'video', name: '主视频' },
      { id: 'track_audio_main', type: 'audio', name: '配音' },
      { id: 'track_subtitle_main', type: 'subtitle', name: '字幕' },
      { id: 'track_bgm', type: 'bgm', name: '背景音乐' },
    ],
    subtitleStyle: { fontSize: 28, fontFamily: 'PingFang SC', color: '#FFFFFF', outline: true },
    aiPromptPresets: ['帮我剪成抖音卡点风格', '提取精彩片段做成15秒短视频'],
    platformSpec: { maxDuration: 60, aspectRatio: '9:16', recommendedFps: 30 },
  }
}
```

- [ ] **Step 3: TemplateSelector 预览增强**

在模板选择器中:
- 模板卡片显示平台规格标签（如 "9:16 | ≤60s | 30fps"）
- 悬停显示模板详情（轨道结构、字幕样式、AI prompt 预设）
- 选择后显示 "将创建 N 条轨道" 预览

- [ ] **Step 4: 模板应用创建完整轨道结构**

在 `templateStore.ts` 的 `applyTemplate()` 中:
```typescript
// 根据 trackStructure 创建预设轨道
if (template.config.trackStructure) {
  for (const trackPreset of template.config.trackStructure) {
    // 确保轨道存在
    if (!timeline.tracks.find(tr => tr.id === trackPreset.id)) {
      timeline.tracks.push({
        id: trackPreset.id,
        type: trackPreset.type,
        name: trackPreset.name,
        clips: [],
        locked: trackPreset.locked,
        muted: trackPreset.muted,
      });
    }
  }
}
```

- [ ] **Step 5: 运行验证**

Run: `npm.cmd run verify:ai-test-interface`

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(templates): enhance templates with track structure and platform specs"
```

---

## P4: 自动化验证

### Task 12: Playwright UI 自动化测试框架

**差距:** #9 AI 调试 — 缺少真实 UI 自动化

**Files:**
- Create: `app/frontend/e2e/` — E2E 测试目录
- Create: `app/frontend/e2e/playwright.config.ts` — Playwright 配置
- Create: `app/frontend/e2e/smoke.spec.ts` — 冒烟测试
- Modify: `app/frontend/package.json` — 添加 e2e 脚本

- [ ] **Step 1: 安装 Playwright**

```bash
cd app/frontend
npm.cmd install -D @playwright/test
npx.cmd playwright install chromium
```

- [ ] **Step 2: 创建 Playwright 配置**

```typescript
// app/frontend/e2e/playwright.config.ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  use: {
    baseURL: 'http://localhost:5173', // 或 Electron 的 URL
    screenshot: 'on',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'electron', use: { ... } }, // Electron 测试配置
  ],
});
```

- [ ] **Step 3: 编写冒烟测试**

```typescript
// app/frontend/e2e/smoke.spec.ts
import { test, expect, _electron as electron } from '@playwright/test';

test('app launches and shows welcome page', async () => {
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();
  await expect(window.locator('text=AIEdit')).toBeVisible();
  await app.close();
});

test('can open demo project', async () => {
  const app = await electron.launch({ args: ['.'] });
  const window = await app.firstWindow();
  await window.click('text=演示项目');
  await expect(window.locator('[data-testid="timeline-panel"]')).toBeVisible();
  await app.close();
});

test('thumbnail displays correctly', async () => {
  // 验证缩略图是否真实显示
});

test('toast notification appears on export', async () => {
  // 验证导出 Toast 是否出现
});
```

- [ ] **Step 4: 添加 package.json 脚本**

```json
{
  "scripts": {
    "test:e2e": "playwright test",
    "test:e2e:headed": "playwright test --headed"
  }
}
```

- [ ] **Step 5: 运行验证**

Run: `npm.cmd run test:e2e`

- [ ] **Step 6: Commit**

```bash
git commit -m "test(e2e): add Playwright UI automation framework"
```

---

### Task 13: AI 测试接口截图级检查

**差距:** #9 AI 调试 — AI test interface 缺少视觉验证

**Files:**
- Modify: `app/frontend/electron/ai-test/aiTestService.ts` — 添加截图命令
- Create: `app/frontend/electron/ai-test/screenshotVerifier.ts` — 截图验证逻辑

- [ ] **Step 1: 添加 screenshot 命令到 AI test interface**

```typescript
// aiTestService.ts
case 'test.screenshot':
  return await handleScreenshot(params);
```

- [ ] **Step 2: 实现截图验证器**

```typescript
// screenshotVerifier.ts
export async function captureAndCompare(
  page: Page,
  testName: string,
  options?: { threshold?: number }
): Promise<{ match: boolean; diff?: string }> {
  const screenshot = await page.screenshot();
  const baselinePath = `e2e/baselines/${testName}.png`;

  if (!fs.existsSync(baselinePath)) {
    fs.writeFileSync(baselinePath, screenshot);
    return { match: true }; // 首次运行，保存为基线
  }

  const baseline = fs.readFileSync(baselinePath);
  // 使用 pixelmatch 或类似工具比较
  return compareImages(baseline, screenshot, options?.threshold || 0.1);
}
```

- [ ] **Step 3: 集成到回归测试套件**

在 `aiTestService` 的 `basic` regression 中添加:
```
test.screenshot:welcome → 验证欢迎页渲染
test.screenshot:timeline → 验证时间线渲染
test.screenshot:export → 验证导出面板
```

- [ ] **Step 4: Commit**

```bash
git commit -m "test(ai): add screenshot verification to AI test interface"
```

---

## 依赖关系图

```
Task 5 (关键帧提取) ──→ Task 6 (Visual Summarizer) ──→ Task 7 (NL Planner 增强)
                                                         ↓
Task 1 (多选) ──→ Task 2 (吸附可视化) ──→ Task 3 (轨道控制)    Task 8 (风格应用)
                                                         ↓
Task 4 (字幕烧录)                                        Task 9-10 (验证)
                                                         ↓
Task 11 (模板产品化)                              Task 12-13 (UI 自动化)
```

## 优先级建议

| 优先级 | 任务 | 理由 |
|--------|------|------|
| P0 | Task 4 (字幕烧录) | 用户预期落差最大，时间线有字幕但导出没有 |
| P0 | Task 1-3 (时间线增强) | 基础编辑体验，影响日常使用 |
| P1 | Task 5-6 (视觉理解) | AI 能力质的提升，但依赖 vision provider |
| P1 | Task 8 (风格模仿) | 已有基础设施，补全最后一步 |
| P2 | Task 7 (NL Planner) | 渐进改进，不影响核心功能 |
| P2 | Task 11 (模板) | 体验提升，非阻塞 |
| P3 | Task 9-10 (验证) | 质量保障，可在功能稳定后集中进行 |
| P3 | Task 12-13 (UI 自动化) | 长期投资，建议尽早启动但不阻塞发布 |
