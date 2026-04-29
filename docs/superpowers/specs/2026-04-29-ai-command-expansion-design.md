# 子项目B: AI命令扩展 设计文档

> **目标:** 将LLM可用命令从6种扩展到全部18种，并实现8个未完成的命令执行器。

## 决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| LLM命令范围 | 全部18种 | 最大灵活性，高风险命令通过double-confirm保护 |
| 未实现命令 | 全部真正实现 | 功能完整性 |
| 静音检测 | FFmpeg silencedetect | 成熟可靠，无需额外依赖 |
| 高光提取 | 关键词+位置评分 | 纯规则，不依赖LLM，速度快 |
| 标题/封面生成 | LLM生成 | 质量最高 |

## 第一部分：LLM命令扩展

### llmPromptBuilder.ts 改动

系统提示扩展为全部18种命令，每种命令附带payload格式说明。高风险命令标注requiresConfirmation。

### llmPlannerProvider.ts 改动

```typescript
// 当前 (6种)
const VALID_COMMAND_TYPES = [
  'create_clip_from_transcript', 'delete_clip', 'trim_clip',
  'export_final_video', 'export_jianying_draft', 'create_clips_from_ranges',
];

// 改为 (18种)
const VALID_COMMAND_TYPES = [
  'create_clip_from_transcript', 'create_clips_from_ranges',
  'trim_clip', 'split_clip', 'move_clip', 'delete_clip', 'reorder_clips',
  'remove_silence', 'remove_filler_words', 'extract_highlights', 'compress_to_duration',
  'generate_subtitles', 'generate_title', 'generate_cover_copy',
  'export_final_video', 'export_jianying_draft', 'export_audio_only', 'create_export_job',
  'ask_clarification',
];
```

## 第二部分：8个命令实现

### 2.1 remove_silence — 静音检测移除

**流程：**
1. 获取clip对应的媒体文件路径
2. 调用后端 `detect_silence(path, thresholdDb, minSilenceDuration)`
3. 后端用 `ffmpeg -i input -af silencedetect=noise={threshold}dB:d={duration} -f null -` 分析
4. 解析stderr输出中的 `silence_start` / `silence_end` 得到静音段列表
5. 减去paddingBefore/After
6. 将非静音段创建为新clips替换原clip

**后端新增函数 `detect_silence()`:**
```python
def detect_silence(file_path: str, threshold_db: float = -30, min_duration: float = 0.5):
    """返回 [{start: float, end: float}, ...]"""
    cmd = ['ffmpeg', '-i', file_path, '-af',
           f'silencedetect=noise={threshold_db}dB:d={min_duration}',
           '-f', 'null', '-']
    result = subprocess.run(cmd, capture_output=True, text=True)
    # 解析 stderr 中的 silence_start/silence_end
    ...
```

**新增API端点:** `POST /silence-detect`

### 2.2 remove_filler_words — 语气词移除

**流程：**
1. 定义语气词词库，按aggressiveness分级：
   - low: ['嗯', '啊', '呃', '呃啊']
   - medium: + ['然后', '就是', '那个', '这个', '怎么说呢']
   - high: + ['其实', '可能', '应该', '基本上', '反正']
2. 遍历transcript segments，标记包含语气词的segment
3. 从timeline中移除对应clips
4. 返回被移除的segment列表供UI显示

### 2.3 extract_highlights — 高光提取

**评分算法：**
```
score(seg) = keyword_score × position_weight × duration_weight

keyword_score: segment文本中命中关键词库的次数
  关键词库: ['重点', '核心', '关键', '重要', '总结', '首先', '其次', '最后', '注意', '必看', '关键点', '干货']

position_weight:
  位置在前10%: 1.5
  位置在后10%: 1.5
  其他: 1.0

duration_weight:
  10-30秒: 1.2
  5-10秒或30-60秒: 1.0
  <5秒或>60秒: 0.8
```

**流程：**
1. 计算所有segments的得分
2. 取topN (由maxSegments参数决定，默认5)
3. 按时间顺序排序
4. 如果createTimeline=true，创建timeline clips
5. 如果createMarkers=true，返回标记点列表

### 2.4 compress_to_duration — 时长压缩

**四种策略实现：**

- **remove_silence**: 调用2.1，按静音段长度从长到短移除直到达标
- **remove_redundancy**: 比较相邻segments的文本相似度(简单的Jaccard系数)，合并相似度>0.7的segments
- **keep_highlights**: 调用2.3得到高光segments，只保留它们
- **balanced**: 先去静音 → 再移除低分段 → 再压缩长段

**流程：**
1. 计算当前总时长与目标时长的差值
2. 按策略生成候选移除列表
3. 按优先级逐个移除，每移除一个检查是否达标
4. 保留preserveRequiredClips标记的clips

### 2.5 generate_subtitles — 字幕生成

**流程：**
1. 获取transcript segments
2. 按maxLines(默认2)和maxCharsPerLine(默认18)拆分长文本
3. 为每个segment创建subtitle track的clip
4. timelineIn/timelineOut对齐到源视频时间
5. 文本居中，应用默认样式

### 2.6 generate_title — 标题生成

**流程：**
1. 从timeline transcript提取前20个segment的文本（约500字）
2. 构建LLM prompt：
   ```
   请为这个视频生成{count}个标题建议。
   风格要求：{style}
   视频内容摘要：{text}
   请返回JSON格式：{"titles": ["标题1", "标题2", ...]}
   ```
3. 调用LLM (复用现有electronAPI.planWithLLM通道，或新增专用通道)
4. 返回 `generatedText.titles: string[]`

**注意：** 此命令不修改timeline，只返回文本建议。

### 2.7 generate_cover_copy — 封面文案

**流程类似generate_title：**
1. 提取transcript摘要
2. LLM prompt: "请生成{count}条封面文案，不超过{maxChars}字"
3. 返回 `generatedText.coverCopy: string[]`

### 2.8 create_export_job — 批量导出

**流程：**
1. 解析targets[]，每个target有format和preset
2. 按顺序执行每个export job
3. 每个job调用对应的export函数
4. 汇总所有job的结果

### 2.9 ask_clarification — AI主动提问

**纯UI命令：**
1. 不修改任何数据
2. 将payload.question显示为AI消息气泡
3. 如果有options，显示为可点击按钮
4. 用户点击后将选择作为新prompt重新发送

## 需要修改的文件

| 文件 | 改动类型 | 改动内容 |
|------|---------|---------|
| `app/core/command-system/llmPromptBuilder.ts` | 修改 | 系统提示扩展到18种命令+payload格式 |
| `app/core/command-system/llmPlannerProvider.ts` | 修改 | VALID_COMMAND_TYPES扩展 |
| `app/core/command-system/commandExecutor.ts` | 大改 | 实现8个新命令的dispatch+回调 |
| `app/frontend/src/store/aiCommandStore.ts` | 修改 | confirmPlan中添加新回调(onRemoveSilence等) |
| `app/backend/services/ffmpeg_service.py` | 修改 | 新增detect_silence() |
| `app/backend/main.py` | 修改 | 新增/silence-detect端点 |
| `app/core/command-system/commandTypes.ts` | 微调 | generatedText字段扩展(titles, coverCopy) |
| `app/frontend/src/components/AIChatPanel.tsx` | 修改 | generatedText展示UI(标题/文案选择) |

## 不在范围内

- ML/AI模型本地推理
- 实时音频波形分析
- 自定义高光评分规则UI
- 导出队列持久化和恢复
