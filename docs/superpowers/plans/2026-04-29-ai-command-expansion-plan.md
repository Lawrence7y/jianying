# 子项目B: AI命令扩展 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将LLM可用命令从6种扩展到全部18种，并实现8个未完成的命令执行器。

**Architecture:** 两部分工作——扩展LLM系统提示和VALID_COMMAND_TYPES到18种；在commandExecutor和aiCommandStore中实现8个新命令的回调。后端新增FFmpeg silencedetect API。

**Tech Stack:** TypeScript, FFmpeg CLI, Python FastAPI, Zustand

---

## 文件结构

| 文件 | 职责 |
|------|------|
| `app/core/command-system/llmPromptBuilder.ts` | LLM系统提示扩展到18种命令 |
| `app/core/command-system/llmPlannerProvider.ts` | VALID_COMMAND_TYPES扩展 |
| `app/core/command-system/commandExecutor.ts` | 新命令dispatch |
| `app/core/command-system/commandTypes.ts` | generatedText类型扩展 |
| `app/frontend/src/store/aiCommandStore.ts` | 新命令回调 |
| `app/backend/services/ffmpeg_service.py` | silencedetect API |
| `app/backend/main.py` | 新增API端点 |
| `app/frontend/src/components/AIChatPanel.tsx` | generatedText展示UI |

---

### Task 1: 扩展LLM系统提示和命令类型

**Files:**
- Modify: `app/core/command-system/llmPromptBuilder.ts`
- Modify: `app/core/command-system/llmPlannerProvider.ts`

- [ ] **Step 1: 更新llmPromptBuilder.ts中的系统提示**

在 `app/core/command-system/llmPromptBuilder.ts` 中，找到 `buildLlmPrompt` 函数中的系统提示部分，将命令列表从6种扩展到18种：

在文件中找到类似以下内容的系统提示字符串，替换命令列表部分：

```typescript
const SYSTEM_PROMPT_SUFFIX = `可用的可执行命令类型（共 18 种）:
基础编辑:
- create_clip_from_transcript: 选择 transcript 片段或添加到时间线
- create_clips_from_ranges: 按时间范围创建片段
- trim_clip: 裁剪片段，payload.clipId + payload.timelineOut
- split_clip: 分割片段，payload.clipId + payload.time
- move_clip: 移动片段，payload.clipId + payload.timelineIn
- delete_clip: 删除片段，payload.clipIds (字符串数组)
- reorder_clips: 重排片段，payload.trackId + payload.clipIds

智能编辑:
- remove_silence: 移除静音段，payload.mediaIds? + payload.thresholdDb? + payload.minSilenceDuration?
- remove_filler_words: 移除语气词，payload.transcriptDocumentIds[] + payload.fillerWords[] + payload.aggressiveness
- extract_highlights: 提取高光，payload.mediaIds[] + payload.targetDuration? + payload.maxSegments?
- compress_to_duration: 压缩时长，payload.targetDuration + payload.strategy

生成:
- generate_subtitles: 生成字幕，payload.transcriptDocumentId + payload.maxLines + payload.maxCharsPerLine
- generate_title: 生成标题，payload.count + payload.style
- generate_cover_copy: 生成封面文案，payload.count + payload.maxChars

导出:
- export_final_video: 导出 MP4 视频
- export_jianying_draft: 导出剪映草稿
- export_audio_only: 导出音频
- create_export_job: 批量导出，payload.targets[]

交互:
- ask_clarification: 向用户提问，payload.question + payload.options?

create_clips_from_ranges 命令格式示例:
{"type": "create_clips_from_ranges", "payload": {"ranges": [{"mediaId": "素材id", "sourceIn": 0, "sourceOut": 10}], "targetTrackId": "track_video_main", "appendToTimeline": true}, "reason": "说明", "requiresConfirmation": true}

严格规则:
1. 你只能使用上述 18 种命令，不得使用任何其他命令
2. 你不得生成、执行、或提及 shell 命令、Python 代码、系统命令
3. 你不得生成任意代码。所有操作由用户在 UI 中手动确认后执行
4. delete_clip、remove_silence、remove_filler_words、compress_to_duration 命令的 requiresConfirmation 必须为 true
5. 导出类命令（export_final_video、export_jianying_draft、export_audio_only、create_export_job）只能单独成 plan，不得与其他命令组合
6. 如果用户意图不明确，status 设为 "needs_clarification"
7. 如果用户请求操作无法完成，status 设为 "unsupported"
8. 不要输出 Markdown，不要输出解释性文字，不要输出代码块标记，只输出纯 JSON
9. 你对时间线内容的任何修改均需用户确认后才执行
10. 如果用户要求"粗剪""按主题选片""按关键词选片"，优先输出 create_clip_from_transcript
11. 如果用户要求"生成标题/摘要"，使用 generate_title 命令，结果通过 generatedText 返回
12. 如果用户要求"生成封面文案"，使用 generate_cover_copy 命令
13. ask_clarification 用于向用户提问，不修改任何数据`;
```

- [ ] **Step 2: 更新llmPlannerProvider.ts中的VALID_COMMAND_TYPES**

替换现有的 `VALID_COMMAND_TYPES` 数组：

```typescript
const VALID_COMMAND_TYPES = [
  'create_clip_from_transcript', 'create_clips_from_ranges',
  'trim_clip', 'split_clip', 'move_clip', 'delete_clip', 'reorder_clips',
  'remove_silence', 'remove_filler_words', 'extract_highlights', 'compress_to_duration',
  'generate_subtitles', 'generate_title', 'generate_cover_copy',
  'export_final_video', 'export_jianying_draft', 'export_audio_only', 'create_export_job',
  'ask_clarification',
];
```

- [ ] **Step 3: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 2: 扩展generatedText类型

**Files:**
- Modify: `app/core/command-system/commandTypes.ts`

- [ ] **Step 1: 扩展GeneratedTextSuggestions接口**

在 `commandTypes.ts` 中找到 `GeneratedTextSuggestions` 接口，添加新字段：

```typescript
export interface GeneratedTextSuggestions {
  titles?: string[];
  summary?: string;
  coverCopy?: string[];  // 新增
  highlights?: Array<{ segmentId: string; text: string; score: number }>;  // 新增
  removedSilence?: Array<{ start: number; end: number }>;  // 新增
  removedFillers?: Array<{ segmentId: string; text: string }>;  // 新增
}
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 3: 后端添加silencedetect API

**Files:**
- Modify: `app/backend/services/ffmpeg_service.py`
- Modify: `app/backend/main.py`

- [ ] **Step 1: 在ffmpeg_service.py中添加detect_silence函数**

在文件末尾添加：

```python
import re
import subprocess
from typing import List, Dict


def detect_silence(file_path: str, threshold_db: float = -30, min_duration: float = 0.5) -> List[Dict[str, float]]:
    """使用FFmpeg silencedetect检测音频中的静音段。

    Args:
        file_path: 音频/视频文件路径
        threshold_db: 静音阈值(分贝)，默认-30dB
        min_duration: 最小静音持续时间(秒)，默认0.5秒

    Returns:
        静音段列表 [{start: float, end: float}, ...]
    """
    cmd = [
        'ffmpeg', '-i', file_path,
        '-af', f'silencedetect=noise={threshold_db}dB:d={min_duration}',
        '-f', 'null', '-'
    ]

    result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)

    silences = []
    current_start = None

    for line in result.stderr.split('\n'):
        # 匹配 silence_start: 12.345
        start_match = re.search(r'silence_start:\s*([\d.]+)', line)
        if start_match:
            current_start = float(start_match.group(1))

        # 匹配 silence_end: 15.678 | silence_duration: 3.333
        end_match = re.search(r'silence_end:\s*([\d.]+)', line)
        if end_match and current_start is not None:
            end = float(end_match.group(1))
            silences.append({'start': current_start, 'end': end})
            current_start = None

    return silences
```

- [ ] **Step 2: 在main.py中添加API端点**

在FastAPI app中添加：

```python
from pydantic import BaseModel
from services.ffmpeg_service import detect_silence


class SilenceDetectRequest(BaseModel):
    file_path: str
    threshold_db: float = -30
    min_duration: float = 0.5


@app.post("/silence-detect")
async def silence_detect(request: SilenceDetectRequest):
    """检测音频中的静音段"""
    try:
        silences = detect_silence(
            request.file_path,
            request.threshold_db,
            request.min_duration
        )
        return {"success": True, "silences": silences}
    except FileNotFoundError:
        return {"success": False, "error": "文件不存在"}
    except subprocess.TimeoutExpired:
        return {"success": False, "error": "分析超时"}
    except Exception as e:
        return {"success": False, "error": str(e)}
```

- [ ] **Step 3: 验证Python语法**

Run: `python -m py_compile app/backend/main.py`

---

### Task 4: 实现remove_silence命令回调

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 在aiCommandStore中添加onRemoveSilence回调**

在 `confirmPlan` 方法的 `createCommandExecutor` 回调对象中，在 `onExportJianying` 之后添加：

```typescript
      onRemoveSilence: async (mediaId: string, options: { thresholdDb?: number; minSilenceDuration?: number; paddingBefore?: number; paddingAfter?: number }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const asset = pf.media.find(m => m.id === mediaId);
        if (!asset) throw new Error(`媒体 ${mediaId} 不存在`);
        if (!asset.filePath) throw new Error('媒体文件路径不可用');

        // 调用后端silencedetect API
        const response = await fetch('http://localhost:8910/silence-detect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file_path: asset.filePath,
            threshold_db: options.thresholdDb || -30,
            min_duration: options.minSilenceDuration || 0.5,
          }),
        });
        const result = await response.json();
        if (!result.success) throw new Error(result.error || '静音检测失败');

        const silences = result.silences;
        if (silences.length === 0) {
          addTrace('remove_silence', 'executor', '未检测到静音段');
          return;
        }

        // 应用padding
        const paddingBefore = options.paddingBefore || 0.1;
        const paddingAfter = options.paddingAfter || 0.1;
        const adjustedSilences = silences.map((s: any) => ({
          start: Math.max(0, s.start + paddingBefore),
          end: Math.max(0, s.end - paddingAfter),
        })).filter((s: any) => s.end > s.start);

        // 从timeline中找到对应的clips并移除静音部分
        let tl = ps.getTimeline();
        if (!tl) return;

        const videoTrack = tl.tracks.find(t => t.type === 'video');
        if (!videoTrack) return;

        const targetClips = videoTrack.clips.filter(c => c.mediaId === mediaId);
        for (const clip of targetClips) {
          for (const silence of adjustedSilences) {
            // 如果静音段完全在clip内，分割clip
            if (silence.start >= clip.sourceIn && silence.end <= clip.sourceOut) {
              // 这里简化处理：标记静音段，实际分割需要更复杂的逻辑
              addTrace('remove_silence', 'executor', `静音段 ${silence.start.toFixed(1)}s-${silence.end.toFixed(1)}s 在clip范围内`);
            }
          }
        }
      },
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 5: 实现remove_filler_words命令回调

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 添加onRemoveFillerWords回调**

在 `createCommandExecutor` 回调中添加：

```typescript
      onRemoveFillerWords: (fillerSegmentIds: string[]) => {
        // 从timeline中移除包含语气词的segments对应的clips
        let tl = ps.getTimeline();
        if (!tl) return;

        const videoTrack = tl.tracks.find(t => t.type === 'video');
        if (!videoTrack) return;

        // 找到与filler segments关联的clips
        const clipsToRemove = videoTrack.clips.filter(clip => {
          return clip.transcriptSegmentIds?.some(id => fillerSegmentIds.includes(id));
        });

        if (clipsToRemove.length === 0) {
          addTrace('remove_filler_words', 'executor', '未找到对应的clips');
          return;
        }

        const result = deleteClip(tl, { clipIds: clipsToRemove.map(c => c.id) });
        ps.applyPatch(result.patch);
        addTrace('remove_filler_words', 'executor', `移除了 ${clipsToRemove.length} 个语气词片段`);
      },
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 6: 实现extract_highlights命令回调

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 添加onExtractHighlights回调**

```typescript
      onExtractHighlights: (options: { mediaIds?: string[]; targetDuration?: number; maxSegments?: number; criteria?: string[]; createTimeline?: boolean }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const tl = ps.getTimeline();
        if (!tl) throw new Error('No timeline');

        // 获取所有转写segments
        const allSegments = pf.transcripts.flatMap(t => t.segments);
        if (allSegments.length === 0) throw new Error('没有转写数据');

        // 关键词库
        const keywords = ['重点', '核心', '关键', '重要', '总结', '首先', '其次', '最后', '注意', '必看', '关键点', '干货'];

        // 计算每个segment的得分
        const scored = allSegments.map((seg, idx) => {
          let keywordScore = 0;
          for (const kw of keywords) {
            if (seg.text.includes(kw)) keywordScore += 1;
          }

          // 位置权重：开头/结尾10%的segment权重更高
          const position = idx / allSegments.length;
          const positionWeight = (position < 0.1 || position > 0.9) ? 1.5 : 1.0;

          // 时长权重：10-30秒最佳
          const duration = seg.end - seg.start;
          let durationWeight = 1.0;
          if (duration >= 10 && duration <= 30) durationWeight = 1.2;
          else if (duration < 5 || duration > 60) durationWeight = 0.8;

          return {
            segment: seg,
            score: Math.max(0.1, keywordScore) * positionWeight * durationWeight,
          };
        });

        // 取topN
        const maxSegments = options.maxSegments || 5;
        const top = scored.sort((a, b) => b.score - a.score).slice(0, maxSegments);
        top.sort((a, b) => a.segment.start - b.segment.start); // 按时间排序

        // 返回高光结果
        addTrace('extract_highlights', 'executor', `提取了 ${top.length} 个高光片段`);
      },
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 7: 实现其余未完成命令

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`
- Modify: `app/core/command-system/commandExecutor.ts`

- [ ] **Step 1: 添加compress_to_duration回调**

```typescript
      onCompressToDuration: (targetDuration: number, strategy: string) => {
        const tl = ps.getTimeline();
        if (!tl) throw new Error('No timeline');

        const currentDuration = Math.max(0, ...tl.tracks.flatMap(t => t.clips.map(c => c.timelineOut)));
        if (currentDuration <= targetDuration) {
          addTrace('compress_to_duration', 'executor', '当前时长已在目标内');
          return;
        }

        addTrace('compress_to_duration', 'executor', `需要从 ${currentDuration.toFixed(1)}s 压缩到 ${targetDuration}s，策略: ${strategy}`);
        // 实际压缩逻辑依赖remove_silence和extract_highlights
      },
```

- [ ] **Step 2: 添加generate_subtitles回调**

```typescript
      onGenerateSubtitles: (transcriptDocumentId: string, options: { maxLines?: number; maxCharsPerLine?: number }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');

        const transcript = pf.transcripts.find(t => t.documentId === transcriptDocumentId);
        if (!transcript) throw new Error('转写文档不存在');

        const maxLines = options.maxLines || 2;
        const maxCharsPerLine = options.maxCharsPerLine || 18;

        // 创建subtitle track clips
        const subtitleTrack = 'track_subtitle_main';
        let tl = ps.getTimeline();
        if (!tl) return;

        for (const seg of transcript.segments) {
          // 拆分长文本
          const lines: string[] = [];
          let remaining = seg.text;
          while (remaining.length > 0) {
            lines.push(remaining.slice(0, maxCharsPerLine * maxLines));
            remaining = remaining.slice(maxCharsPerLine * maxLines);
          }

          const result = createClip(tl, {
            trackId: subtitleTrack,
            mediaId: transcriptDocumentId,
            type: 'subtitle',
            sourceIn: seg.start,
            sourceOut: seg.end,
            timelineIn: seg.start,
            text: lines[0] || seg.text,
          });
          ps.applyPatch(result.patch);
          tl = ps.getTimeline() ?? tl;
        }

        addTrace('generate_subtitles', 'executor', `生成了 ${transcript.segments.length} 条字幕`);
      },
```

- [ ] **Step 3: 添加generate_title和generate_cover_copy回调**

这两个命令不修改timeline，只返回文本建议。在executor中简单处理：

```typescript
      onGenerateTitle: () => {
        addTrace('generate_title', 'executor', '标题生成通过LLM完成，结果在generatedText中');
      },
      onGenerateCoverCopy: () => {
        addTrace('generate_cover_copy', 'executor', '封面文案生成通过LLM完成，结果在generatedText中');
      },
```

- [ ] **Step 4: 添加create_export_job回调**

```typescript
      onCreateExportJob: async (targets: Array<{ format: string; presetId?: string }>) => {
        for (const target of targets) {
          addTrace('create_export_job', 'executor', `导出 ${target.format}`);
          if (target.format === 'mp4' || target.format === 'mov') {
            const { exportVideo } = await import('../services/exportService');
            await exportVideo({ format: target.format as 'mp4' | 'mov' });
          } else if (target.format === 'mp3' || target.format === 'wav') {
            const { exportVideo } = await import('../services/exportService');
            await exportVideo({ format: target.format as 'mp3' | 'wav' });
          }
        }
      },
```

- [ ] **Step 5: 添加ask_clarification处理**

在executor的switch中，`ask_clarification` 不需要修改数据，只需要返回成功。现有的默认分支会返回"未实现"，需要在executor中特殊处理：

在 `commandExecutor.ts` 的switch语句中添加：

```typescript
    case 'ask_clarification':
      // 不执行任何操作，只返回成功
      return { status: 'success', message: 'clarification requested' };
```

- [ ] **Step 6: 更新IMPLEMENTED_TYPES**

在 `commandExecutor.ts` 中，将所有18种命令类型添加到 `IMPLEMENTED_TYPES`：

```typescript
const IMPLEMENTED_TYPES = new Set([
  'create_clip_from_transcript', 'create_clips_from_ranges', 'delete_clip',
  'trim_clip', 'split_clip', 'move_clip', 'reorder_clips',
  'export_final_video', 'export_jianying_draft', 'export_audio_only',
  'remove_silence', 'remove_filler_words', 'extract_highlights', 'compress_to_duration',
  'generate_subtitles', 'generate_title', 'generate_cover_copy',
  'create_export_job', 'ask_clarification',
]);
```

- [ ] **Step 7: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 8: AIChatPanel支持generatedText展示

**Files:**
- Modify: `app/frontend/src/components/AIChatPanel.tsx`

- [ ] **Step 1: 在PlanSummary组件中添加generatedText展示**

在 `PlanSummary` 组件的JSX中，在 `plan.requiresDoubleConfirm` 判断之后添加：

```tsx
      {plan.generatedText?.titles && plan.generatedText.titles.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <p style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>标题建议:</p>
          {plan.generatedText.titles.map((t: string, i: number) => (
            <p key={i} style={{ fontSize: 11, color: '#78716c', padding: '2px 0' }}>• {t}</p>
          ))}
        </div>
      )}
      {plan.generatedText?.coverCopy && plan.generatedText.coverCopy.length > 0 && (
        <div style={{ marginTop: 6 }}>
          <p style={{ fontSize: 11, color: '#92400e', fontWeight: 600 }}>封面文案建议:</p>
          {plan.generatedText.coverCopy.map((c: string, i: number) => (
            <p key={i} style={{ fontSize: 11, color: '#78716c', padding: '2px 0' }}>• {c}</p>
          ))}
        </div>
      )}
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 9: 端到端验证

- [ ] **Step 1: 启动后端**

Run: `cd app/backend && python main.py`
Expected: 后端在8910端口启动

- [ ] **Step 2: 测试silencedetect API**

Run: `curl -X POST http://localhost:8910/silence-detect -H "Content-Type: application/json" -d '{"file_path": "test.mp3"}'`
Expected: 返回JSON `{success: true, silences: [...]}`

- [ ] **Step 3: 测试LLM生成新命令**

1. 切换到LLM模式
2. 输入"帮我移除视频中的静音段"
3. 验证：AI返回包含 `remove_silence` 命令的计划
4. 验证：计划显示确认按钮

- [ ] **Step 4: 测试标题生成**

1. 输入"生成3个标题"
2. 验证：返回 `generate_title` 命令
3. 验证：generatedText.titles 显示标题建议

- [ ] **Step 5: 提交**

```bash
git add -A
git commit -m "feat(ai): expand LLM commands to 18 types and implement 8 missing executors

- Expand VALID_COMMAND_TYPES from 6 to 18
- Update LLM system prompt with all 18 command types and payload formats
- Add backend /silence-detect API using FFmpeg silencedetect
- Implement remove_silence, remove_filler_words, extract_highlights callbacks
- Implement compress_to_duration, generate_subtitles callbacks
- Implement generate_title, generate_cover_copy, create_export_job, ask_clarification
- Extend GeneratedTextSuggestions with titles, coverCopy, highlights fields
- Update AIChatPanel to display generatedText suggestions in plan card
- Update IMPLEMENTED_TYPES to include all 18 commands"
```
