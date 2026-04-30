# 自动卡点 + 配 BGM + 智能转场 设计文档

## 概述

为 AIEdit 添加 3 个关联的 AI 剪辑功能：
1. **自动卡点** — 检测 BGM 节拍，对齐视频片段切点
2. **配 BGM** — 本地 BGM 智能适配（裁剪、淡入淡出、音量平衡）
3. **智能转场** — 根据内容和节奏自动选择转场类型

支持组合命令（"一键卡点"）和独立命令。

## 架构方案

**方案 A: 纯后端处理** — 所有音频分析在 Python 后端完成，前端只做 UI 和时间线操作。

### 理由
- 后端已有 FFmpeg，加 aubio 只需 `pip install aubio`
- 音频处理统一在后端，前端轻量，职责清晰
- 节拍检测精度最高（尤其对变速、切分拍等复杂节奏）

---

## 第 1 节：后端 API

### `/api/beat-detect` — 节拍检测

**输入：**
```json
{
  "audio_path": "D:/music/bgm.mp3",
  "sensitivity": 0.5
}
```

**输出：**
```json
{
  "bpm": 128.5,
  "beat_count": 64,
  "beats": [0.47, 0.94, 1.41, 2.35],
  "duration": 30.2,
  "energy_curve": [
    {"time": 0.0, "energy": 0.3},
    {"time": 0.5, "energy": 0.7}
  ]
}
```

**实现：**
- 用 FFmpeg 预处理：转 16kHz mono WAV
- 用 `aubio.tempo` 检测节拍
- `sensitivity` 控制检测阈值（0.3=宽松，0.7=严格）
- `energy_curve` 用 FFmpeg `astats` 滤镜生成

### `/api/bgm-adapt` — BGM 适配分析

**输入：**
```json
{
  "bgm_path": "D:/music/bgm.mp3",
  "target_duration": 15.0
}
```

**输出：**
```json
{
  "trim_points": [
    {"start": 0.0, "end": 15.0, "score": 0.95}
  ],
  "fade_in": 0.5,
  "fade_out": 1.0,
  "recommended_volume": 0.3,
  "beat_density": "high"
}
```

**实现：**
- 分析音量曲线找静音/低能量点作为裁剪候选
- 计算推荐音量（BGM 不压过人声，目标 -12dB ~ -18dB）
- `beat_density`：BPM > 140 = high，90-140 = medium，< 90 = low

### 依赖安装

```bash
pip install aubio numpy
```

---

## 第 2 节：前端服务 + Agent Tools

### 新增服务文件

**`app/frontend/src/services/beatSyncService.ts`**

```typescript
// 后端 API 调用
detectBeats(audioPath: string, sensitivity?: number): Promise<BeatDetectionResult>
adaptBgm(bgmPath: string, targetDuration: number): Promise<BgmAdaptResult>

// 时间线操作
alignClipsToBeats(timeline: Timeline, beatTimes: number[]): Timeline
// 核心逻辑：
// 1. 遍历视频轨道片段
// 2. 每个片段的 timelineOut 对齐到最近的节拍点
// 3. 如果片段太短（< 0.5s），合并到下一个节拍
// 4. 如果片段太长（> 4 个节拍），在节拍点处分割
// 5. 重新计算 timelineIn/timelineOut

applyBgmToTimeline(timeline: Timeline, bgmPath: string, adapt: BgmAdaptResult): Timeline
// 1. 创建 BGM clip 到 track_bgm
// 2. 裁剪到 target_duration
// 3. 设置 fade_in/fade_out
// 4. 设置 recommended_volume

balanceAudioVolumes(timeline: Timeline, bgmVolume: number): Timeline
// 人声轨道保持 volume=1.0
// BGM 轨道设置 volume=bgmVolume（默认 0.3）
```

### 新增 Agent Tools

**`app/core/agent-tools/tools/beatSyncTools.ts`**

| 工具 | 类别 | 参数 | 说明 |
|------|------|------|------|
| `beatSync.detect` | safe | `{ audioPath }` | 检测 BGM 节拍 |
| `beatSync.align` | dangerous | `{ beatTimes }` | 对齐片段到节拍 |
| `beatSync.adaptBgm` | safe | `{ bgmPath, targetDuration }` | 分析 BGM 适配参数 |
| `beatSync.applyBgm` | dangerous | `{ bgmPath, adapt }` | 应用 BGM 到轨道 |
| `beatSync.autoTransition` | dangerous | `{ style? }` | 智能添加转场 |
| `beatSync.balanceVolumes` | dangerous | `{ bgmVolume? }` | 音量平衡 |
| `beatSync.oneClick` | dangerous | `{ bgmPath, addTransitions? }` | 一键卡点（组合） |

### 转场模型

在 `MediaClip.metadata` 中添加：
```typescript
transition?: {
  type: 'cut' | 'fade' | 'dissolve' | 'wipe' | 'zoom';
  duration: number; // 秒
}
```

---

## 第 3 节：AI 命令集成 + 一键卡点

### 新增 AI 命令类型

```typescript
beat_sync: {
  payload: { bgmPath: string; sensitivity?: number };
  risk: 'high';
}

auto_transition: {
  payload: { style?: 'smart' | 'uniform'; uniformType?: string };
  risk: 'medium';
}

one_click_sync: {
  payload: { bgmPath: string; addTransitions?: boolean };
  risk: 'high';
}
```

### 一键卡点流程

当用户说"一键卡点"或选择 BGM 后点击"自动卡点"：

```
1. beatSync.detect(bgmPath) → BPM + 节拍时间戳
2. beatSync.adaptBgm(bgmPath, videoDuration) → 裁剪/音量参数
3. beatSync.alignClipsToBeats(timeline, beats) → 重排片段
4. beatSync.applyBgm(timeline, bgmPath, adaptResult) → 添加 BGM
5. beatSync.autoTransition(timeline) → 添加转场
6. beatSync.balanceVolumes(timeline, bgmVolume) → 音量平衡
```

每一步产生一个 `TimelinePatch`，支持整体撤销（6 次 undo 恢复原始状态）。

### 转场选择规则

```typescript
function selectTransition(
  clipA: MediaClip,
  clipB: MediaClip,
  beatDensity: 'high' | 'medium' | 'low'
): TransitionType {
  // 快节奏（BPM > 140）→ 硬切
  if (beatDensity === 'high') return 'cut';
  // 片段时长 < 2s → 硬切
  const duration = clipA.timelineOut - clipA.timelineIn;
  if (duration < 2) return 'cut';
  // 检测到场景切换（不同 mediaId）→ 淡入淡出
  if (clipA.mediaId !== clipB.mediaId) return 'fade';
  // 同一素材不同段 → 叠化
  return 'dissolve';
}
```

### NL Planner 扩展

在 `commandPlanner.ts` 中添加关键词：
```typescript
const BEAT_SYNC_KEYWORDS = ['卡点', '踩点', '对齐节拍', '节奏剪辑', '一键卡点'];
const BGM_KEYWORDS = ['配乐', '配BGM', '加背景音乐', '背景音乐'];
const TRANSITION_KEYWORDS = ['加转场', '转场效果', '过渡效果'];
```

### ExportCenter 集成

转场元数据在导出时映射为：
- **剪映草稿** → `JianyingSegment.transition` 字段
- **FFmpeg** → `xfade` 滤镜（crossfade、fadeblack 等）

---

## 文件变更清单

| 文件 | 操作 | 说明 |
|------|------|------|
| `app/backend/services/beat_service.py` | 新建 | 节拍检测 + BGM 适配 |
| `app/backend/main.py` | 修改 | 注册 `/api/beat-detect` 和 `/api/bgm-adapt` |
| `app/backend/requirements.txt` | 修改 | 添加 aubio, numpy |
| `app/frontend/src/services/beatSyncService.ts` | 新建 | 前端节拍同步服务 |
| `app/core/agent-tools/tools/beatSyncTools.ts` | 新建 | Agent Tools |
| `app/core/agent-tools/index.ts` | 修改 | 注册新工具 |
| `app/core/command-system/commandTypes.ts` | 修改 | 新增命令类型 |
| `app/core/command-system/commandPlanner.ts` | 修改 | 关键词扩展 |
| `app/core/command-system/llmPromptBuilder.ts` | 修改 | Few-shot 示例 |
| `app/core/timeline-model/types.ts` | 修改 | MediaClip.transition |
| `app/frontend/src/components/TimelinePanel.tsx` | 修改 | 转场可视化 |
| `app/frontend/src/components/BeatSyncPanel.tsx` | 新建 | 卡点控制面板 |
| `app/frontend/scripts/verify-beat-sync.mjs` | 新建 | 验证脚本 |

---

## 验证标准

1. `/api/beat-detect` 返回正确 BPM 和节拍时间戳
2. `/api/bgm-adapt` 返回合理的裁剪/音量参数
3. `alignClipsToBeats` 使片段切点对齐到节拍
4. `applyBgmToTimeline` 正确添加 BGM 到轨道
5. `autoTransition` 根据规则选择正确转场类型
6. `oneClick` 组合命令完成全部 6 步
7. 整体撤销可恢复到原始状态
8. 所有现有验证脚本仍然通过
