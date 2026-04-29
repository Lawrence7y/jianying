# Phase 2: LLM Tool Call 格式设计文档

> **目标:** 改造LLM输出格式，从旧的plan JSON升级为"思考 + Tool Call"格式，支持Agent模式多轮执行。

## 背景

当前LLM输出格式是单一的plan JSON对象：
```json
{
  "status": "ready",
  "summary": "...",
  "commands": [...],
  "warnings": [...]
}
```

这种格式的问题：
1. LLM一次性输出所有命令，无法根据执行结果调整
2. 无法展示LLM的思考过程
3. 与Agent Tool Interface的Tool Call格式不一致

## 设计目标

1. **思考 + Tool Call**：LLM先输出思考文本，再输出Tool Call
2. **新格式优先 + 旧格式fallback**：解析时先尝试新格式，失败则尝试旧格式
3. **Agent模式**：单个Tool Call → 执行 → 结果反馈 → LLM继续决策
4. **流式体验**：实时显示思考过程和Tool Call结果

## 输出格式协议

### LLM输出格式

```
[思考文本，解释为什么执行这个操作]

【TOOL_CALL】
{"tool":"tool.name","parameters":{...}}
```

**示例1：单个操作**
```
用户想要导出剪映草稿，我需要执行export.jianyingDraft工具。

【TOOL_CALL】
{"tool":"export.jianyingDraft","parameters":{}}
```

**示例2：需要先获取信息**
```
用户想要删除高光片段，但我不知道有哪些片段。先获取时间线信息。

【TOOL_CALL】
{"tool":"timeline.getClips","parameters":{}}
```

**示例3：根据结果继续操作**
```
已获取时间线信息，有3个片段。用户想要删除第3段，执行删除操作。

【TOOL_CALL】
{"tool":"timeline.deleteClips","parameters":{"clipIds":["clip_3"]}}
```

**示例4：需要澄清**
```
用户要求"优化视频"，但我不确定具体指什么操作。需要向用户澄清。

【TOOL_CALL】
{"tool":"ask.clarification","parameters":{"question":"您想要哪种优化？","options":["移除静音段","提取高光片段","压缩时长"]}}
```

### 执行结果反馈格式

发送给LLM的反馈消息：

```
Tool 执行结果：
- 工具: timeline.deleteClips
- 状态: 成功
- 数据: {"deletedCount": 1}
- 当前时间线: 3个片段，总时长45.2s

请继续执行下一个操作，或回复"完成"结束。
```

如果执行失败：
```
Tool 执行结果：
- 工具: timeline.deleteClips
- 状态: 失败
- 错误: Clip "clip_3" not found

请根据错误信息调整操作，或回复"取消"放弃。
```

### 结束标记

当LLM认为所有操作已完成时，输出：

```
已完成所有操作。删除了1个片段，当前时间线剩余3个片段。

【COMPLETE】
```

## 架构改动

### 数据流

```
用户输入
  ↓
aiCommandStore.parseAndPlan()
  ↓
llmPlannerProvider.planStream()
  ↓
[流式输出思考文本] → UI实时显示（streamingContent）
  ↓
[遇到【TOOL_CALL】标记] → 解析Tool Call JSON
  ↓
[思考文本保存为plan.summary，Tool Call保存为plan.commands[0]]
  ↓
aiCommandStore.confirmPlan()
  ↓
agentBridge.execute(toolCall)
  ↓
[执行结果保存]
  ↓
[将结果反馈给LLM] → 再次调用planStream()
  ↓
[LLM输出下一个思考+Tool Call 或 【COMPLETE】]
  ↓
[循环直到LLM输出【COMPLETE】或达到最大轮数]
```

### 文件改动

| 文件 | 改动内容 |
|------|---------|
| `llmPromptBuilder.ts` | System prompt改造，要求输出思考+Tool Call格式 |
| `llmPlanParser.ts` | 解析新格式（思考文本 + 【TOOL_CALL】标记），fallback到旧格式 |
| `llmPlannerProvider.ts` | planStream支持新格式解析，暴露解析中间状态 |
| `aiCommandStore.ts` | Agent循环管理，执行Tool Call，反馈结果，最大轮数限制 |
| `AIChatPanel.tsx` | UI展示思考过程、Tool Call结果、执行历史 |

### 新增状态

在 `aiCommandStore` 中新增状态：

```typescript
interface AiCommandStoreState {
  // 现有状态...
  
  // Phase 2: Agent循环状态
  agentLoopActive: boolean;        // 是否在Agent循环中
  agentLoopRound: number;          // 当前轮数
  agentLoopHistory: AgentRound[];  // 执行历史
  agentLoopMaxRounds: number;      // 最大轮数（默认5）
}

interface AgentRound {
  round: number;
  thought: string;      // LLM的思考文本
  toolCall: ToolCall;   // 执行的Tool Call
  result: ToolResult;   // 执行结果
  timestamp: string;
}
```

### 解析器改造

`llmPlanParser.ts` 新增解析逻辑：

```typescript
function parseToolCallFormat(content: string): ParsedResult | null {
  // 1. 检查是否包含【TOOL_CALL】标记
  const toolCallMatch = content.match(/【TOOL_CALL】\s*\n({.*})/s);
  if (!toolCallMatch) return null;
  
  // 2. 提取思考文本（标记之前的部分）
  const thought = content.split('【TOOL_CALL】')[0].trim();
  
  // 3. 解析Tool Call JSON
  const toolCallJson = JSON.parse(toolCallMatch[1]);
  
  // 4. 转换为plan格式
  return {
    status: 'ready',
    summary: thought,
    commands: [{
      type: mapToolNameToCommandType(toolCallJson.tool),
      payload: toolCallJson.parameters,
      requiresConfirmation: isDangerousTool(toolCallJson.tool),
    }],
    warnings: [],
    risks: [],
    toolCall: toolCallJson, // 保留原始Tool Call
  };
}
```

### Tool名称映射

需要一个映射函数，将Agent Tool名称转换为现有命令类型：

```typescript
const TOOL_TO_COMMAND_MAP: Record<string, string> = {
  'timeline.addClip': 'create_clip_from_transcript',
  'timeline.addClipsFromRanges': 'create_clips_from_ranges',
  'timeline.trimClip': 'trim_clip',
  'timeline.splitClip': 'split_clip',
  'timeline.moveClip': 'move_clip',
  'timeline.reorderClips': 'reorder_clips',
  'timeline.deleteClips': 'delete_clip',
  'export.jianyingDraft': 'export_jianying_draft',
  'export.video': 'export_final_video',
  'export.audio': 'export_audio_only',
  'export.createJob': 'create_export_job',
  'smart.removeSilence': 'remove_silence',
  'smart.removeFillerWords': 'remove_filler_words',
  'smart.extractHighlights': 'extract_highlights',
  'smart.compressDuration': 'compress_to_duration',
  'generate.subtitles': 'generate_subtitles',
  'generate.title': 'generate_title',
  'generate.coverCopy': 'generate_cover_copy',
  'ask.clarification': 'ask_clarification',
};
```

## System Prompt 改造

### 新System Prompt

```
你是一个视频剪辑时间线助手。你可以通过调用工具来操作视频剪辑软件。

输出格式：
1. 先输出你的思考过程（为什么执行这个操作）
2. 然后输出【TOOL_CALL】标记
3. 最后输出Tool Call JSON

示例输出：
用户想要删除第3段，执行删除操作。

【TOOL_CALL】
{"tool":"timeline.deleteClips","parameters":{"clipIds":["clip_3"]}}

可用工具：
[此处列出所有31个工具的schema]

严格规则：
1. 一次只输出一个Tool Call
2. 先思考再行动，解释为什么执行这个操作
3. 如果需要获取信息来决策，先调用信息获取工具
4. 如果用户意图不明确，使用ask.clarification工具
5. 所有修改操作需要用户确认（dangerous级别）
6. 完成所有操作后，输出【COMPLETE】标记
7. 不要输出Markdown，不要输出代码块标记
```

### Agent循环提示

当Tool Call执行后，发送给LLM的反馈：

```
Tool 执行结果：
- 工具: {toolName}
- 状态: {成功/失败}
- 数据: {resultData}
- 错误: {errorMessage}（如果失败）
- 当前时间线: {clipCount}个片段，总时长{duration}s

请根据结果决定下一步：
- 如果还有操作需要执行，输出下一个思考+Tool Call
- 如果所有操作已完成，输出【COMPLETE】
- 如果遇到无法解决的问题，输出【ERROR】并说明原因
```

## 旧格式Fallback

解析器优先尝试新格式，失败则fallback到旧格式：

```typescript
function parseLlmOutput(content: string): ParsedResult {
  // 1. 尝试新格式（思考 + Tool Call）
  const toolCallResult = parseToolCallFormat(content);
  if (toolCallResult) return toolCallResult;
  
  // 2. 检查【COMPLETE】标记
  if (content.includes('【COMPLETE】')) {
    return { status: 'complete', summary: content.replace('【COMPLETE】', '').trim() };
  }
  
  // 3. Fallback到旧格式（plan JSON）
  const planResult = parsePlanJson(content);
  if (planResult) return planResult;
  
  // 4. 都失败则报错
  throw new Error('Unable to parse LLM output');
}
```

## UI展示

### AIChatPanel 改造

1. **思考过程展示**：在assistant消息中，思考文本以普通文字显示
2. **Tool Call展示**：以卡片形式显示，包含工具名称、参数、执行状态
3. **执行历史**：可折叠的列表，显示每轮的详细信息
4. **Agent循环指示器**：显示当前轮数和状态

### Tool Call卡片UI

```tsx
<div className="tool-call-card">
  <div className="tool-call-header">
    <span className="tool-name">timeline.deleteClips</span>
    <span className="tool-status success">✓ 成功</span>
  </div>
  <div className="tool-call-params">
    clipIds: ["clip_3"]
  </div>
  <div className="tool-call-result">
    已删除1个片段
  </div>
</div>
```

## 安全考虑

1. **最大轮数限制**：默认5轮，防止无限循环
2. **超时限制**：每轮执行超时30秒
3. **用户中断**：支持用户随时中断Agent循环
4. **dangerous工具确认**：dangerous级别的Tool Call仍需用户确认
5. **错误恢复**：某轮执行失败时，LLM可以调整策略或请求澄清

## 不在Phase 2范围

- 多个Tool Call并行执行（Phase 3）
- Tool Call结果的自动重试（Phase 3）
- 自定义工具注册（V2）
- 插件系统（V2）

## 测试策略

1. **单元测试**：解析器对新格式、旧格式、【COMPLETE】标记的解析
2. **集成测试**：完整的Agent循环（输入→思考→Tool Call→反馈→继续）
3. **UI测试**：思考过程展示、Tool Call卡片、执行历史
4. **边界测试**：最大轮数、超时、用户中断、错误恢复

## 回滚方案

如果新格式出现问题：
1. 通过feature flag快速切换回旧格式
2. 旧格式fallback机制自动处理
3. 用户可在设置中选择使用哪种格式
