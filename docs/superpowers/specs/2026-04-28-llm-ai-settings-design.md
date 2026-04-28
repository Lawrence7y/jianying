# LLM AI 指令与设置精简设计

日期: 2026-04-28

## 背景

当前 AI 助手支持两条规划路径:

- 规则模式: `AIChatPanel -> aiCommandStore.parseAndPlan() -> ruleBasedPlanner -> parseUserPrompt()`
- LLM 模式: `AIChatPanel -> aiCommandStore.parseAndPlan() -> llmPlannerProvider -> Electron llm:plan`

规则模式主要靠固定短语和正则匹配，适合稳定快捷命令，但不适合口语化表达。用户已选择方案 B: 强化 LLM 模式作为口语化指令主路径。

设置中心当前包含大量 `stored_only` 或 `placeholder` 设置。部分设置已经被真实功能消费，部分只是保存到配置里，容易让用户以为功能已经可用。

## 目标

1. 让 LLM 模式成为口语化 AI 指令的主能力，能处理自然表达、同义表达和部分组合意图。
2. 保持安全边界: LLM 只能生成结构化计划，实际执行仍通过 schema 校验、预览确认、执行器和撤销。
3. 精简设置中心，只保留有真实闭环或本次能补齐闭环的选项。
4. 消除 AI 设置和集成设置中重复的 LLM 配置入口，避免保存了但不生效。

## 非目标

本次不实现新的剪辑算法能力，例如自动高光评分、自动滤镜、转场、多轨智能混剪、自动封面图生成、后台导出队列、完整代理栈。相关入口如果没有闭环，应隐藏或删除，而不是继续作为设置项展示。

## 方案概览

采用 “LLM 主路径 + 规则兜底 + 设置瘦身”。

LLM 模式默认用于 AI 面板自然语言规划。规则模式保留为离线兜底和低依赖 fallback。LLM 失败时，系统给出明确提示并尝试规则模式，不让用户误以为口语化理解已经成功。

设置中心分成三类:

- 保留并完善: 已经被代码消费，或本次能补齐到真实功能闭环。
- 移除/隐藏: 只是保存偏好，没有实际消费，且短期实现价值不高。
- 合并入口: 同一配置只保留一个权威入口。

## LLM 指令设计

### Prompt 传递

`buildLlmPrompt()` 已经生成了完整的 `systemPrompt` 和带上下文的 `userPrompt`。现状中 Electron `llm:plan` 仍使用一段较短的内置 system prompt。实现时应:

- 更新 preload 类型和 IPC 入参，允许传入 `systemPrompt`。
- `llmPlannerProvider` 调用 `window.electronAPI.planWithLLM({ systemPrompt, userPrompt, plannerContext })`。
- Electron `llm:plan` 优先使用传入的 `systemPrompt`，没有传入时才使用内置安全 prompt。

### 安全命令边界

继续限制 LLM 只输出以下命令:

- `create_clip_from_transcript`
- `delete_clip`
- `trim_clip`
- `create_clips_from_ranges`
- `export_final_video`
- `export_jianying_draft`

LLM 不得输出代码、shell 命令、Python 脚本或未实现的高风险命令。解析后仍通过 `parseLlmResponse()`、schema 校验、预览确认和 executor。

### 默认行为

- AI 面板默认使用 LLM 模式。
- 如果 API Key 未配置、连接失败、请求超时、JSON 解析失败，提示原因并 fallback 到规则模式。
- 规则模式仍显示为 “离线规则”，用于无 API Key 或网络不可用场景。

### 口语化能力期望

LLM 应能把以下表达映射到安全计划:

- “帮我挑重点/精华剪一下/把亮点做成一版” -> transcript 选片或粗剪时间线。
- “发剪映/弄个剪映草稿/导到剪映里” -> `export_jianying_draft`。
- “给我导个视频/出片/来个 mp4” -> `export_final_video`。
- “前面那段不要/删第一个/这段删掉” -> 需要结合选中 clip 或序号生成 `delete_clip`，不明确时请求澄清。
- “把选中的内容排成时间线” -> `create_clip_from_transcript` 且 `appendToTimeline: true`。

## 设置精简设计

### AI 设置页

保留并作为 LLM 唯一配置入口:

- Planner 模式: LLM / 规则。
- Base URL。
- 模型名称。
- API Key 状态和修改弹窗。
- JSON Mode。
- Timeout。
- Temperature。
- Max Tokens。
- 连接测试。

删除或隐藏:

- 默认模型列表中与实际 `settings.llm.model` 重复的 `ai.defaultModel`。
- 自动粗剪。
- 高光识别灵敏度。
- 废话/停顿删除。
- 摘要长度偏好。
- 文本选片模式。
- 标题生成。
- 封面文案生成。
- 多轮对话上下文记忆。
- AI 结果确认模式。

原因: 这些选项当前没有可靠执行闭环，继续展示会过度承诺。

### 集成设置页

保留:

- 一键检测全部。
- 依赖检测面板。
- FFmpeg 路径。
- 剪映路径。
- CLI/Skill 路径。
- Python 环境路径。
- 缓存目录。
- 导出目录。
- 帮助/使用指南。
- 导出诊断包、打开日志目录、复制修复建议。

删除或隐藏:

- Whisper 服务路径。
- 本地模型目录。
- 插件目录。
- 网络代理设置。
- LLM Base URL。
- LLM Model。
- API Key。
- JSON Mode。
- LLM 连接测试。

原因: Whisper 实际使用的是 `whisperServiceUrl`，LLM 配置应集中在 AI 设置页，代理/插件/本地模型目录暂时没有端到端消费。

### 常规设置页

保留:

- 自动保存及间隔。
- 项目缓存位置。
- 缓存容量上限。
- 最近项目数量，如果已有最近项目列表消费；如果没有消费，则隐藏。
- 默认项目保存位置，如果新建项目流程消费；如果没有消费，则隐藏。
- 日志级别，如果 logger 消费；如果没有消费，则隐藏。

隐藏:

- 语言。
- 主题模式。
- 启动时恢复上次项目。
- 崩溃恢复。
- UI 缩放。
- 启用过程文件生成。
- 过程文件保存位置。
- 自动清理策略。

### 时间线设置页

保留:

- 默认轨道高度。
- 滚轮缩放。
- 播放头跟随。
- 快捷键相关页面独立保留。

若已被 `TimelinePanel` 消费，也可保留:

- 吸附。
- 自动对齐。
- 拖动灵敏度。
- 时间轴刻度密度。
- 显示视频/音频/字幕轨。
- 分割后自动选中。
- 双击行为。
- 缩略图密度。
- 波形显示。

如果实现阶段确认某项没有消费，则隐藏该项。

### 转写设置页

保留:

- 识别模型。
- 语言识别，如果传入转写请求。
- 词级/句级时间戳，如果后端支持或 mock/real 输出消费。
- 字幕最大行数、单行最大字数，如果字幕生成/导出消费。

隐藏:

- 说话人分离。
- 标点恢复。
- 口语修正。
- 术语热词表。
- 噪声抑制。
- VAD 静音阈值。
- 自动生成字幕样式。

### 导出设置页

保留:

- 默认导出格式。
- 默认分辨率。
- 帧率。
- 编码。
- 视频码率。
- 音频采样率。
- 音频码率。
- 默认导出路径。
- 导出后打开文件夹，如果导出流程实际消费；如果没有消费则补齐。

隐藏:

- 导出完成提示。
- 加入队列默认开启。
- 覆盖同名文件。
- 剪映草稿附加导出。
- CLI/Skill 工程包导出。
- 后台导出策略。

## 数据流

```mermaid
flowchart TD
  A["用户输入口语化指令"] --> B["AIChatPanel"]
  B --> C["aiCommandStore.buildContext"]
  C --> D["llmPlannerProvider"]
  D --> E["buildLlmPrompt"]
  E --> F["Electron llm:plan"]
  F --> G["OpenAI-compatible chat completions"]
  G --> H["parseLlmResponse"]
  H --> I["AiPlanPreview"]
  I --> J["用户确认"]
  J --> K["commandExecutor"]
  K --> L["timeline/export mutation"]
```

## 错误处理

- 未配置 API Key: AI 面板提示去 AI 设置页配置，并 fallback 到规则模式。
- LLM 连接失败或超时: 显示错误摘要，fallback 到规则模式。
- LLM 返回非 JSON: 先走现有 repair prompt；repair 失败后 fallback 到规则模式。
- LLM 输出未允许命令: 解析失败，fallback 到规则模式。
- 执行失败: 保持现有 snapshot rollback 和错误展示。

## 测试设计

先写失败验证，再实现:

1. LLM IPC 入参测试: `llmPlannerProvider` 必须把 `systemPrompt` 传给 `window.electronAPI.planWithLLM`。
2. Prompt 内容测试: system prompt 包含可用命令、安全限制、只输出 JSON、禁止 shell/Python。
3. 设置显示测试: AI 设置保留 LLM 配置，集成设置不再显示重复 LLM 配置。
4. 设置保存测试: AI 设置保存后 Electron `settings.llm` 能被 `llm:plan` 使用。
5. 回归测试: `verify:ai-phase4`、renderer TypeScript、Electron TypeScript、Vite build。

## 实现边界

实现应尽量局部:

- `app/core/command-system/llmPlannerProvider.ts`
- `app/core/command-system/llmPromptBuilder.ts` 如需强化 prompt
- `app/frontend/electron/main.ts`
- `app/frontend/electron/preload.ts`
- `app/frontend/src/components/settings/AiSettingsPage.tsx`
- `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`
- 必要时调整其他设置页和 `settingsStore.ts`
- 添加或扩展 `app/frontend/scripts/verify-*.mjs`

不得重写命令执行器、时间线模型或导出架构。

## 自查结论

- 没有未定义的外部依赖。
- 设置删改范围按真实消费闭环划分。
- LLM 能力增强不绕过确认和撤销。
- 本设计适合一个实现计划，不需要拆成多个独立项目。
