# 自动卡点 + 配 BGM + 智能转场 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 实现自动卡点（BGM 节拍检测 + 片段对齐）、配 BGM（本地 BGM 智能适配）、智能转场，支持组合命令和独立命令。

**Architecture:** 纯后端处理 — 音频分析在 Python 后端（FFmpeg + aubio），前端负责 UI 和时间线操作。Agent Tools 桥接前后端。

**Tech Stack:** Python/aubio/FFmpeg (后端), TypeScript/React/Zustand (前端), MCP-style Agent Tools

---

## 阶段总览

| 阶段 | 任务 | 预估 |
|------|------|------|
| P1 | 后端节拍检测 + BGM 适配 API | 2-3 天 |
| P2 | 前端服务 + Agent Tools | 2-3 天 |
| P3 | AI 命令集成 + 一键卡点 | 2-3 天 |
| P4 | UI 面板 + 转场可视化 | 1-2 天 |

---

## P1: 后端 API

### Task 1: 安装 aubio 依赖 + 创建 beat_service.py

**Files:**
- Modify: `app/backend/requirements.txt` — 添加 aubio, numpy
- Create: `app/backend/services/beat_service.py` — 节拍检测 + BGM 适配

- [ ] **Step 1: 更新 requirements.txt**

添加：
```
aubio>=0.4.9
numpy>=1.24.0
```

- [ ] **Step 2: 创建 beat_service.py**

```python
"""节拍检测 + BGM 适配服务"""
import subprocess
import tempfile
import os
import json
import numpy as np

def detect_beats(audio_path: str, sensitivity: float = 0.5) -> dict:
    """检测音频的 BPM 和节拍时间戳"""
    # 用 FFmpeg 转为 16kHz mono WAV
    tmp_wav = tempfile.mktemp(suffix='.wav')
    try:
        subprocess.run([
            'ffmpeg', '-i', audio_path,
            '-ar', '16000', '-ac', '1', '-y', tmp_wav
        ], capture_output=True, check=True)
        
        # 用 aubio 检测节拍
        import aubio
        hop_size = 512
        samplerate = 16000
        src = aubio.source(tmp_wav, samplerate, hop_size)
        tempo = aubio.tempo("default", hop_size * 2, hop_size, samplerate)
        
        beats = []
        total_frames = 0
        while True:
            data, read = src()
            is_beat = tempo(data)
            if is_beat:
                beat_time = total_frames / float(samplerate)
                beats.append(round(beat_time, 3))
            total_frames += read
            if read < hop_size:
                break
        
        bpm = round(float(tempo.get_bpm()), 1)
        duration = total_frames / float(samplerate)
        
        # 计算能量曲线（每 0.5 秒）
        energy_curve = _compute_energy_curve(tmp_wav)
        
        return {
            'bpm': bpm,
            'beat_count': len(beats),
            'beats': beats,
            'duration': round(duration, 3),
            'energy_curve': energy_curve,
        }
    finally:
        if os.path.exists(tmp_wav):
            os.unlink(tmp_wav)


def adapt_bgm(bgm_path: str, target_duration: float) -> dict:
    """分析 BGM 适配参数"""
    # 先检测节拍
    beat_info = detect_beats(bgm_path)
    duration = beat_info['duration']
    bpm = beat_info['bpm']
    beats = beat_info['beats']
    
    # 找最佳裁剪点（在低能量区域）
    energy_curve = beat_info['energy_curve']
    trim_points = _find_trim_points(energy_curve, target_duration, beats)
    
    # 计算淡入淡出
    fade_in = 0.5 if bpm < 120 else 0.3
    fade_out = min(1.0, target_duration * 0.05)
    
    # 推荐音量（基于 BPM）
    if bpm > 140:
        recommended_volume = 0.25
    elif bpm > 100:
        recommended_volume = 0.3
    else:
        recommended_volume = 0.35
    
    # 节拍密度
    beat_density = 'high' if bpm > 140 else ('medium' if bpm > 90 else 'low')
    
    return {
        'bpm': bpm,
        'duration': duration,
        'trim_points': trim_points,
        'fade_in': fade_in,
        'fade_out': fade_out,
        'recommended_volume': recommended_volume,
        'beat_density': beat_density,
        'beats': beats,
    }


def _compute_energy_curve(wav_path: str, window_sec: float = 0.5) -> list:
    """计算音频能量曲线"""
    import wave
    with wave.open(wav_path, 'r') as wf:
        frames = wf.readframes(-1)
        sample_rate = wf.getframerate()
        samples = np.frombuffer(frames, dtype=np.int16).astype(np.float32)
    
    window_size = int(sample_rate * window_sec)
    curve = []
    for i in range(0, len(samples), window_size):
        chunk = samples[i:i + window_size]
        if len(chunk) > 0:
            energy = float(np.sqrt(np.mean(chunk ** 2)) / 32768.0)
            curve.append({
                'time': round(i / sample_rate, 3),
                'energy': round(energy, 4),
            })
    return curve


def _find_trim_points(energy_curve: list, target_duration: float, beats: list) -> list:
    """找最佳裁剪点（在低能量 + 节拍对齐位置）"""
    if not energy_curve:
        return [{'start': 0, 'end': target_duration, 'score': 0.5}]
    
    # 找能量最低的起始点
    best_start = 0
    best_score = 0
    
    for ec in energy_curve:
        if ec['time'] + target_duration > energy_curve[-1]['time']:
            break
        # 计算该区域的平均能量（越低越好）
        region_energy = sum(
            e['energy'] for e in energy_curve
            if ec['time'] <= e['time'] <= ec['time'] + target_duration
        ) / max(1, target_duration * 2)
        
        # 检查是否接近节拍点
        beat_proximity = min(
            abs(ec['time'] - b) for b in beats
        ) if beats else 1.0
        beat_bonus = 0.2 if beat_proximity < 0.1 else 0
        
        score = (1 - region_energy) + beat_bonus
        if score > best_score:
            best_score = score
            best_start = ec['time']
    
    return [{
        'start': round(best_start, 3),
        'end': round(best_start + target_duration, 3),
        'score': round(best_score, 3),
    }]
```

- [ ] **Step 3: 运行依赖安装**

Run: `pip install aubio numpy`

- [ ] **Step 4: Commit**

```bash
git add app/backend/requirements.txt app/backend/services/beat_service.py
git commit -m "feat(backend): add beat detection and BGM adaptation service"
```

---

### Task 2: 注册后端 API 端点

**Files:**
- Modify: `app/backend/main.py` — 注册 `/api/beat-detect` 和 `/api/bgm-adapt`

- [ ] **Step 1: 添加导入和端点**

在 main.py 中：
```python
from services.beat_service import detect_beats, adapt_bgm

class BeatDetectRequest(BaseModel):
    audio_path: str
    sensitivity: float = 0.5

class BgmAdaptRequest(BaseModel):
    bgm_path: str
    target_duration: float

@app.post("/api/beat-detect")
async def beat_detect(req: BeatDetectRequest):
    try:
        result = detect_beats(req.audio_path, req.sensitivity)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/api/bgm-adapt")
async def bgm_adapt(req: BgmAdaptRequest):
    try:
        result = adapt_bgm(req.bgm_path, req.target_duration)
        return result
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
```

- [ ] **Step 2: 验证端点**

Run: `curl -X POST http://127.0.0.1:8910/api/beat-detect -H "Content-Type: application/json" -d '{"audio_path":"test.mp3"}'`

- [ ] **Step 3: Commit**

```bash
git add app/backend/main.py
git commit -m "feat(backend): register beat-detect and bgm-adapt endpoints"
```

---

## P2: 前端服务 + Agent Tools

### Task 3: 创建 beatSyncService.ts

**Files:**
- Create: `app/frontend/src/services/beatSyncService.ts`

- [ ] **Step 1: 创建服务文件**

```typescript
// app/frontend/src/services/beatSyncService.ts
const BACKEND_URL = 'http://127.0.0.1:8910';

export interface BeatDetectionResult {
  bpm: number;
  beat_count: number;
  beats: number[];
  duration: number;
  energy_curve: Array<{ time: number; energy: number }>;
}

export interface BgmAdaptResult {
  bpm: number;
  duration: number;
  trim_points: Array<{ start: number; end: number; score: number }>;
  fade_in: number;
  fade_out: number;
  recommended_volume: number;
  beat_density: 'high' | 'medium' | 'low';
  beats: number[];
}

export async function detectBeats(audioPath: string, sensitivity = 0.5): Promise<BeatDetectionResult> {
  const resp = await fetch(`${BACKEND_URL}/api/beat-detect`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ audio_path: audioPath, sensitivity }),
  });
  if (!resp.ok) throw new Error(`Beat detection failed: ${resp.statusText}`);
  return resp.json();
}

export async function adaptBgm(bgmPath: string, targetDuration: number): Promise<BgmAdaptResult> {
  const resp = await fetch(`${BACKEND_URL}/api/bgm-adapt`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bgm_path: bgmPath, target_duration: targetDuration }),
  });
  if (!resp.ok) throw new Error(`BGM adaptation failed: ${resp.statusText}`);
  return resp.json();
}

export type TransitionType = 'cut' | 'fade' | 'dissolve' | 'wipe' | 'zoom';

export function selectTransition(
  clipA: { mediaId: string; timelineIn: number; timelineOut: number },
  clipB: { mediaId: string; timelineIn: number; timelineOut: number },
  beatDensity: 'high' | 'medium' | 'low'
): TransitionType {
  if (beatDensity === 'high') return 'cut';
  const duration = clipA.timelineOut - clipA.timelineIn;
  if (duration < 2) return 'cut';
  if (clipA.mediaId !== clipB.mediaId) return 'fade';
  return 'dissolve';
}
```

- [ ] **Step 2: Commit**

```bash
git add app/frontend/src/services/beatSyncService.ts
git commit -m "feat(frontend): add beat sync service"
```

---

### Task 4: 创建 beatSyncTools.ts Agent Tools

**Files:**
- Create: `app/core/agent-tools/tools/beatSyncTools.ts`
- Modify: `app/core/agent-tools/index.ts` — 注册新工具

- [ ] **Step 1: 创建工具文件**

```typescript
// app/core/agent-tools/tools/beatSyncTools.ts
import type { Tool } from '../types';

export function createBeatSyncTools(): Tool[] {
  return [
    {
      name: 'beatSync.detect',
      description: '检测 BGM 的 BPM 和节拍时间戳',
      category: 'safe',
      parameters: {
        audioPath: { type: 'string', required: true, description: 'BGM 音频文件路径' },
        sensitivity: { type: 'number', description: '检测灵敏度 0.3-0.7，默认 0.5' },
      },
      handler: async (params, context) => {
        const { detectBeats } = await import('../../services/beatSyncService');
        return detectBeats(params.audioPath, params.sensitivity);
      },
    },
    {
      name: 'beatSync.align',
      description: '对齐视频片段到节拍点',
      category: 'dangerous',
      parameters: {
        beatTimes: { type: 'array', required: true, description: '节拍时间戳数组（秒）' },
      },
      handler: async (params, context) => {
        const { alignClipsToBeats } = await import('./beatSyncOperations');
        const result = alignClipsToBeats(context.project.timeline, params.beatTimes);
        context.actions.updateTimeline(result.timeline);
        context.actions.pushPatch(result.patch);
        return { success: true, alignedClips: result.alignedCount };
      },
    },
    {
      name: 'beatSync.adaptBgm',
      description: '分析 BGM 适配参数（裁剪、淡入淡出、音量）',
      category: 'safe',
      parameters: {
        bgmPath: { type: 'string', required: true, description: 'BGM 文件路径' },
        targetDuration: { type: 'number', required: true, description: '目标时长（秒）' },
      },
      handler: async (params, context) => {
        const { adaptBgm } = await import('../../services/beatSyncService');
        return adaptBgm(params.bgmPath, params.targetDuration);
      },
    },
    {
      name: 'beatSync.applyBgm',
      description: '应用 BGM 到时间线轨道（裁剪+淡入淡出+音量）',
      category: 'dangerous',
      parameters: {
        bgmPath: { type: 'string', required: true, description: 'BGM 文件路径' },
        adapt: { type: 'object', required: true, description: 'adaptBgm 返回的适配参数' },
      },
      handler: async (params, context) => {
        const { applyBgmToTimeline } = await import('./beatSyncOperations');
        const result = applyBgmToTimeline(context.project.timeline, params.bgmPath, params.adapt);
        context.actions.updateTimeline(result.timeline);
        context.actions.pushPatch(result.patch);
        return { success: true, bgmDuration: params.adapt.trim_points[0]?.end - params.adapt.trim_points[0]?.start };
      },
    },
    {
      name: 'beatSync.autoTransition',
      description: '智能添加转场效果',
      category: 'dangerous',
      parameters: {
        style: { type: 'string', description: '转场风格：smart（默认）或 uniform' },
        uniformType: { type: 'string', description: '统一转场类型（uniform 模式时使用）' },
      },
      handler: async (params, context) => {
        const { applyTransitions } = await import('./beatSyncOperations');
        const result = applyTransitions(context.project.timeline, params.style, params.uniformType);
        context.actions.updateTimeline(result.timeline);
        context.actions.pushPatch(result.patch);
        return { success: true, transitionCount: result.transitionCount };
      },
    },
    {
      name: 'beatSync.balanceVolumes',
      description: '平衡人声和 BGM 音量',
      category: 'dangerous',
      parameters: {
        bgmVolume: { type: 'number', description: 'BGM 音量 0-1，默认 0.3' },
      },
      handler: async (params, context) => {
        const { balanceVolumes } = await import('./beatSyncOperations');
        const result = balanceVolumes(context.project.timeline, params.bgmVolume ?? 0.3);
        context.actions.updateTimeline(result.timeline);
        context.actions.pushPatch(result.patch);
        return { success: true };
      },
    },
    {
      name: 'beatSync.oneClick',
      description: '一键卡点：检测节拍→对齐片段→添加BGM→添加转场→音量平衡',
      category: 'dangerous',
      parameters: {
        bgmPath: { type: 'string', required: true, description: 'BGM 文件路径' },
        addTransitions: { type: 'boolean', description: '是否添加转场，默认 true' },
      },
      handler: async (params, context) => {
        const { oneClickSync } = await import('./beatSyncOperations');
        const result = await oneClickSync(context.project.timeline, params.bgmPath, params.addTransitions !== false);
        context.actions.updateTimeline(result.timeline);
        for (const patch of result.patches) {
          context.actions.pushPatch(patch);
        }
        return { success: true, steps: result.steps };
      },
    },
  ];
}
```

- [ ] **Step 2: 创建操作文件**

```typescript
// app/core/agent-tools/tools/beatSyncOperations.ts
import type { Timeline, TimelinePatch, MediaClip } from '../../timeline-model/types';

export function alignClipsToBeats(timeline: Timeline, beatTimes: number[]): { timeline: Timeline; patch: TimelinePatch; alignedCount: number } {
  // 实现：重排视频片段切点对齐到节拍
  // 1. 找到视频轨道
  // 2. 遍历片段，调整 timelineOut 到最近节拍
  // 3. 后续片段 timelineIn = 前一片段 timelineOut
  // ...
}

export function applyBgmToTimeline(timeline: Timeline, bgmPath: string, adapt: any): { timeline: Timeline; patch: TimelinePatch } {
  // 实现：添加 BGM clip 到 track_bgm
  // 1. 创建 MediaClip
  // 2. 设置 timelineIn/timelineOut 根据 trim_points
  // 3. 设置 volume = recommended_volume
  // ...
}

export function applyTransitions(timeline: Timeline, style?: string, uniformType?: string): { timeline: Timeline; patch: TimelinePatch; transitionCount: number } {
  // 实现：为相邻片段添加转场元数据
  // 1. 遍历视频轨道相邻片段
  // 2. 根据规则选择转场类型
  // 3. 写入 clip.metadata.transition
  // ...
}

export function balanceVolumes(timeline: Timeline, bgmVolume: number): { timeline: Timeline; patch: TimelinePatch } {
  // 实现：设置 BGM 轨道音量
  // 1. 找 track_bgm 的所有 clips
  // 2. 设置 volume = bgmVolume
  // ...
}

export async function oneClickSync(timeline: Timeline, bgmPath: string, addTransitions: boolean): Promise<{ timeline: Timeline; patches: TimelinePatch[]; steps: string[] }> {
  // 实现：组合全部步骤
  // 1. detectBeats → beats
  // 2. adaptBgm → adapt params
  // 3. alignClipsToBeats
  // 4. applyBgmToTimeline
  // 5. applyTransitions (if addTransitions)
  // 6. balanceVolumes
  // ...
}
```

- [ ] **Step 3: 注册到 index.ts**

在 `app/core/agent-tools/index.ts` 的 `registerAllTools()` 中添加：
```typescript
import { createBeatSyncTools } from './tools/beatSyncTools';
// ...
for (const tool of createBeatSyncTools()) {
  registry.register(tool);
}
```

- [ ] **Step 4: Commit**

```bash
git add app/core/agent-tools/tools/beatSyncTools.ts app/core/agent-tools/tools/beatSyncOperations.ts app/core/agent-tools/index.ts
git commit -m "feat(agent-tools): add beat sync tools"
```

---

## P3: AI 命令集成

### Task 5: 扩展命令类型 + Planner

**Files:**
- Modify: `app/core/command-system/commandTypes.ts` — 新增 3 个命令类型
- Modify: `app/core/command-system/commandPlanner.ts` — 关键词扩展
- Modify: `app/core/command-system/llmPromptBuilder.ts` — Few-shot 示例

- [ ] **Step 1: 添加命令类型**

在 `AiCommandType` 联合类型中添加：
```typescript
| 'beat_sync'
| 'auto_transition'
| 'one_click_sync'
```

在 `COMMAND_RISK_MAP` 中添加：
```typescript
beat_sync: 'high',
auto_transition: 'medium',
one_click_sync: 'high',
```

- [ ] **Step 2: 扩展 Planner 关键词**

在 `commandPlanner.ts` 中添加：
```typescript
const BEAT_SYNC_KEYWORDS = ['卡点', '踩点', '对齐节拍', '节奏剪辑', '一键卡点'];
const BGM_KEYWORDS = ['配乐', '配BGM', '加背景音乐', '背景音乐'];
const TRANSITION_KEYWORDS = ['加转场', '转场效果', '过渡效果'];
```

在 `parseUserPrompt()` 中添加匹配逻辑。

- [ ] **Step 3: 添加 LLM Few-shot 示例**

```
用户: "帮我把这段视频卡点对齐这首BGM"
→ 检测BGM节拍，对齐视频片段切点
→ 工具调用: beatSync.detect + beatSync.align

用户: "一键卡点，加上转场"
→ 完整卡点流程
→ 工具调用: beatSync.oneClick

用户: "在片段之间加转场"
→ 智能选择转场类型
→ 工具调用: beatSync.autoTransition
```

- [ ] **Step 4: Commit**

```bash
git add app/core/command-system/commandTypes.ts app/core/command-system/commandPlanner.ts app/core/command-system/llmPromptBuilder.ts
git commit -m "feat(ai): add beat sync and transition command types"
```

---

### Task 6: 实现命令执行回调

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts` — 添加回调

- [ ] **Step 1: 添加 beat_sync 回调**

在 `aiCommandStore.ts` 的回调中添加：
```typescript
beat_sync: async (payload) => {
  const result = await callAgentTool('beatSync.detect', { audioPath: payload.bgmPath });
  const alignResult = await callAgentTool('beatSync.align', { beatTimes: result.beats });
  return alignResult;
},
auto_transition: async (payload) => {
  return await callAgentTool('beatSync.autoTransition', { style: payload.style });
},
one_click_sync: async (payload) => {
  return await callAgentTool('beatSync.oneClick', { bgmPath: payload.bgmPath, addTransitions: payload.addTransitions });
},
```

- [ ] **Step 2: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(ai): add beat sync command callbacks"
```

---

## P4: UI + 转场可视化

### Task 7: BeatSyncPanel UI

**Files:**
- Create: `app/frontend/src/components/BeatSyncPanel.tsx` — 卡点控制面板

- [ ] **Step 1: 创建面板组件**

```tsx
// BeatSyncPanel.tsx — 卡点控制面板
// 功能：
// 1. 选择 BGM 文件（本地导入）
// 2. 显示节拍检测结果（BPM、节拍数、能量曲线缩略图）
// 3. 灵敏度滑块（0.3-0.7）
// 4. "一键卡点" 按钮
// 5. "仅对齐节拍" / "仅加转场" / "仅配BGM" 独立按钮
// 6. 显示适配结果（裁剪区间、推荐音量）
```

- [ ] **Step 2: 集成到 MainWorkspace**

在 `MainWorkspace.tsx` 中添加 BeatSyncPanel 入口。

- [ ] **Step 3: Commit**

```bash
git add app/frontend/src/components/BeatSyncPanel.tsx app/frontend/src/pages/MainWorkspace.tsx
git commit -m "feat(ui): add beat sync control panel"
```

---

### Task 8: 转场可视化

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx` — 转场标记渲染

- [ ] **Step 1: 渲染转场标记**

在 TimelinePanel canvas 中：
- 当片段有 `metadata.transition` 时，在片段边界绘制转场图标
- 不同类型不同图标（cut=无图标, fade=渐变, dissolve=交叉）
- 悬停显示转场类型和时长

- [ ] **Step 2: Commit**

```bash
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat(timeline): render transition markers on clips"
```

---

### Task 9: 验证脚本

**Files:**
- Create: `app/frontend/scripts/verify-beat-sync.mjs`

- [ ] **Step 1: 创建验证脚本**

验证：
- beatSyncService.ts 类型和函数存在
- beatSyncTools.ts 工具注册正确
- 命令类型扩展正确
- Planner 关键词匹配

- [ ] **Step 2: 运行验证**

Run: `node --experimental-strip-types app/frontend/scripts/verify-beat-sync.mjs`

- [ ] **Step 3: Commit**

```bash
git add app/frontend/scripts/verify-beat-sync.mjs
git commit -m "test: add beat sync verification script"
```

---

## 依赖关系

```
Task 1 (后端 beat_service) → Task 2 (注册端点) → Task 3 (前端服务) → Task 4 (Agent Tools)
                                                                         ↓
Task 5 (命令类型) ← Task 4                                    Task 7 (UI 面板)
      ↓
Task 6 (命令回调)                                            Task 8 (转场可视化)
      ↓                                                           ↓
Task 9 (验证脚本) ←──────────────────────────────────────────────┘
```

## 优先级

| 优先级 | 任务 | 理由 |
|--------|------|------|
| P0 | Task 1-2 | 后端 API 是所有功能的基础 |
| P0 | Task 3-4 | 前端服务和 Agent Tools 是核心 |
| P1 | Task 5-6 | AI 命令集成让用户可以通过对话触发 |
| P2 | Task 7-8 | UI 面板和转场可视化是体验增强 |
| P2 | Task 9 | 验证保障 |
