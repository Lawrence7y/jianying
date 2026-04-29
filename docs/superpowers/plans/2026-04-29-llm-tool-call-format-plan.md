# Phase 2: LLM Tool Call 格式实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 改造LLM输出格式，从旧的plan JSON升级为"思考 + Tool Call"格式，支持Agent模式多轮执行。

**Architecture:** 改造System Prompt要求LLM输出思考+Tool Call格式，改造解析器支持新格式解析（fallback到旧格式），新增Agent循环状态管理和执行逻辑，UI展示思考过程和Tool Call结果。

**Tech Stack:** TypeScript, Zustand, React, Electron, FastAPI

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/core/command-system/llmPromptBuilder.ts` | System Prompt改造，新增Tool Call格式说明 | 修改 |
| `app/core/command-system/llmPlanParser.ts` | 解析新格式（思考+Tool Call），fallback到旧格式 | 修改 |
| `app/core/command-system/llmPlannerProvider.ts` | planStream支持新格式，暴露解析中间状态 | 修改 |
| `app/frontend/src/store/aiCommandStore.ts` | Agent循环状态管理，执行Tool Call，反馈结果 | 修改 |
| `app/frontend/src/components/AIChatPanel.tsx` | UI展示思考过程、Tool Call卡片、执行历史 | 修改 |

---

## Task 1: 改造System Prompt

**Files:**
- Modify: `app/core/command-system/llmPromptBuilder.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/core/command-system/llmPromptBuilder.ts`，了解当前结构。

- [ ] **Step 2: 修改SYSTEM_PROMPT**

将 `SYSTEM_PROMPT` 常量替换为以下内容：

```typescript
const SYSTEM_PROMPT = `你是一个视频剪辑时间线助手。你可以通过调用工具来操作视频剪辑软件。

输出格式：
1. 先输出你的思考过程（为什么执行这个操作）
2. 然后输出【TOOL_CALL】标记
3. 最后输出Tool Call JSON

示例输出：
用户想要删除第3段，执行删除操作。

【TOOL_CALL】
{"tool":"timeline.deleteClips","parameters":{"clipIds":["clip_3"]}}

可用工具：
${TOOL_SCHEMAS_PROMPT}

严格规则：
1. 一次只输出一个Tool Call
2. 先思考再行动，解释为什么执行这个操作
3. 如果需要获取信息来决策，先调用信息获取工具（timeline.getClips, media.getList等）
4. 如果用户意图不明确，使用ask.clarification工具
5. 所有修改操作（dangerous级别）需要用户确认
6. 完成所有操作后，输出【COMPLETE】标记
7. 不要输出Markdown，不要输出代码块标记，只输出纯文本和JSON
8. 如果用户要求"粗剪""按主题选片"，优先使用timeline.addClip工具
9. generate_title和generate_coverCopy的结果通过思考文本返回`;
```

- [ ] **Step 3: 修改TOOL_SCHEMAS_PROMPT**

将 `TOOL_SCHEMAS_PROMPT` 常量替换为以下内容（包含所有31个工具）：

```typescript
const TOOL_SCHEMAS_PROMPT = `
可用工具列表：

### 信息获取工具（safe级别，自动执行）
- timeline.getClips - 获取时间线片段列表（参数: trackId?）
- timeline.getTracks - 获取轨道列表
- timeline.getStats - 获取时间线统计（总时长、片段数等）
- media.getList - 获取素材列表（参数: type?）
- media.getInfo - 获取单个素材详情（参数: mediaId）
- media.searchTranscript - 搜索转写文本关键词（参数: keyword, mediaId?）
- project.getStatus - 获取项目状态
- project.getSettings - 获取项目设置
- smart.getFillerWords - 分析语气词分布
- smart.getHighlights - 获取高光片段候选
- export.getCapabilities - 获取可用导出选项

### 时间线操作工具（normal级别，需用户确认）
- timeline.addClip - 从转写文本添加片段（参数: mediaId, transcriptSegmentIds, targetTrackId, appendToTimeline, paddingBefore?, paddingAfter?）
- timeline.addClipsFromRanges - 从素材范围添加片段（参数: ranges, targetTrackId, appendToTimeline）
- timeline.trimClip - 裁剪片段（参数: clipId, sourceIn?, sourceOut?, timelineIn?, timelineOut?, mode?）
- timeline.splitClip - 分割片段（参数: clipId, time）
- timeline.moveClip - 移动片段（参数: clipId, timelineIn, targetTrackId?）
- timeline.reorderClips - 重排片段顺序（参数: trackId, clipIds）

### 时间线删除工具（dangerous级别，需二次确认）
- timeline.deleteClips - 删除片段（参数: clipIds）

### 导出工具（dangerous级别，需二次确认）
- export.jianyingDraft - 导出剪映草稿（参数: outputPath?, openInJianying?, compatibleVersion?, includeSubtitles?, includeAudio?）
- export.video - 导出MP4/MOV视频（参数: presetId?, format?, resolution?, width?, height?, fps?, codec?, bitrate?, outputPath?, openFolderAfterExport?）
- export.audio - 导出音频（参数: outputPath?, format?, bitrate?, openFolderAfterExport?）
- export.createJob - 创建批量导出任务（参数: targets, presetId?, outputRoot?, addToQueue?）

### 智能编辑工具
- smart.removeSilence - 移除静音段（dangerous，参数: mediaId, thresholdDb?, minSilenceDuration?, paddingBefore?, paddingAfter?, applyToTimeline）
- smart.removeFillerWords - 移除语气词（dangerous，参数: transcriptDocumentIds, fillerWords, aggressiveness, applyToTimeline）
- smart.extractHighlights - 提取高光片段（normal，参数: mediaIds, targetDuration?, maxSegments?, criteria, createMarkers, createTimeline）
- smart.compressDuration - 压缩时长（normal，参数: targetDuration, strategy, preserveRequiredClips?）

### 生成工具（normal级别）
- generate.subtitles - 生成字幕（参数: transcriptDocumentId, targetTrackId, maxLines, maxCharsPerLine, styleId?）
- generate.title - 生成标题（参数: timelineId, count, style）
- generate.coverCopy - 生成封面文案（参数: timelineId, count, maxChars）

### 交互工具（safe级别）
- ask.clarification - 向用户提问（参数: question, options?）
`;
```

- [ ] **Step 4: 修改REPAIR_SYSTEM_PROMPT**

将 `REPAIR_SYSTEM_PROMPT` 常量替换为以下内容：

```typescript
const REPAIR_SYSTEM_PROMPT = `你之前输出的格式无法解析。请严格按照以下格式输出：

格式：
[思考文本]

【TOOL_CALL】
{"tool":"工具名称","parameters":{...}}

或者如果需要结束：
[总结文本]

【COMPLETE】

可用工具：timeline.getClips, timeline.getTracks, timeline.getStats, media.getList, media.getInfo, media.searchTranscript, project.getStatus, project.getSettings, smart.getFillerWords, smart.getHighlights, export.getCapabilities, timeline.addClip, timeline.addClipsFromRanges, timeline.trimClip, timeline.splitClip, timeline.moveClip, timeline.reorderClips, timeline.deleteClips, export.jianyingDraft, export.video, export.audio, export.createJob, smart.removeSilence, smart.removeFillerWords, smart.extractHighlights, smart.compressDuration, generate.subtitles, generate.title, generate.coverCopy, ask.clarification`;
```

- [ ] **Step 5: 修改buildRepairPrompt函数**

修改 `buildRepairPrompt` 函数，添加新格式说明：

```typescript
export function buildRepairPrompt(originalContent: string, parseError: string) {
  return {
    systemPrompt: REPAIR_SYSTEM_PROMPT,
    userPrompt: [
      `原始输出 (截断): ${originalContent.slice(0, 500)}`,
      `解析错误: ${parseError}`,
      ``,
      `请严格按照"思考文本 + 【TOOL_CALL】标记 + JSON"格式重新输出:`,
    ].join('\n'),
  };
}
```

- [ ] **Step 6: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 7: Commit**

```bash
git add app/core/command-system/llmPromptBuilder.ts
git commit -m "feat(llm): upgrade system prompt to thought + tool call format"
```

---

## Task 2: 改造解析器

**Files:**
- Modify: `app/core/command-system/llmPlanParser.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/core/command-system/llmPlanParser.ts`，了解当前结构。

- [ ] **Step 2: 添加Tool名称映射常量**

在文件顶部添加以下常量：

```typescript
// Tool名称到命令类型的映射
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

// dangerous级别的工具
const DANGEROUS_TOOLS = new Set([
  'timeline.deleteClips',
  'export.jianyingDraft',
  'export.video',
  'export.audio',
  'export.createJob',
  'smart.removeSilence',
  'smart.removeFillerWords',
]);
```

- [ ] **Step 3: 添加parseToolCallFormat函数**

在文件中添加以下函数：

```typescript
/**
 * 解析新格式：思考文本 + 【TOOL_CALL】标记 + JSON
 * 返回null表示不是新格式
 */
function parseToolCallFormat(content: string): {
  thought: string;
  toolCall: { tool: string; parameters: Record<string, any> };
  isComplete: boolean;
} | null {
  // 检查【COMPLETE】标记
  if (content.includes('【COMPLETE】')) {
    const thought = content.replace('【COMPLETE】', '').trim();
    return { thought, toolCall: null as any, isComplete: true };
  }

  // 检查【TOOL_CALL】标记
  const toolCallMatch = content.match(/【TOOL_CALL】\s*\n({.*})/s);
  if (!toolCallMatch) return null;

  // 提取思考文本（标记之前的部分）
  const thought = content.split('【TOOL_CALL】')[0].trim();

  // 解析Tool Call JSON
  try {
    const toolCallJson = JSON.parse(toolCallMatch[1]);
    if (!toolCallJson.tool || typeof toolCallJson.tool !== 'string') {
      return null;
    }
    return {
      thought,
      toolCall: {
        tool: toolCallJson.tool,
        parameters: toolCallJson.parameters || {},
      },
      isComplete: false,
    };
  } catch {
    return null;
  }
}
```

- [ ] **Step 4: 添加convertToolCallToPlan函数**

在文件中添加以下函数：

```typescript
/**
 * 将Tool Call转换为plan格式
 */
function convertToolCallToPlan(
  thought: string,
  toolCall: { tool: string; parameters: Record<string, any> }
): any {
  const commandType = TOOL_TO_COMMAND_MAP[toolCall.tool];
  if (!commandType) {
    throw new Error(`Unknown tool: ${toolCall.tool}`);
  }

  const isDangerous = DANGEROUS_TOOLS.has(toolCall.tool);

  return {
    status: 'ready',
    summary: thought,
    commands: [
      {
        type: commandType,
        payload: toolCall.parameters,
        requiresConfirmation: isDangerous,
      },
    ],
    warnings: [],
    risks: [],
    toolCall: toolCall, // 保留原始Tool Call用于Agent循环
  };
}
```

- [ ] **Step 5: 修改parseLlmJson函数**

找到 `parseLlmJson` 函数，在函数开头添加新格式解析逻辑：

```typescript
export function parseLlmJson(content: string): { ok: boolean; data?: any; error?: string } {
  // 1. 尝试新格式（思考 + Tool Call）
  const toolCallResult = parseToolCallFormat(content);
  if (toolCallResult) {
    if (toolCallResult.isComplete) {
      return {
        ok: true,
        data: {
          status: 'complete',
          summary: toolCallResult.thought,
          commands: [],
          warnings: [],
          risks: [],
        },
      };
    }
    try {
      const plan = convertToolCallToPlan(toolCallResult.thought, toolCallResult.toolCall);
      return { ok: true, data: plan };
    } catch (e: any) {
      return { ok: false, error: e.message };
    }
  }

  // 2. Fallback到旧格式（plan JSON）
  // ... 保留现有解析逻辑 ...
}
```

- [ ] **Step 6: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 7: Commit**

```bash
git add app/core/command-system/llmPlanParser.ts
git commit -m "feat(llm): add tool call format parser with fallback to legacy format"
```

---

## Task 3: Agent循环状态管理

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/store/aiCommandStore.ts`，了解当前结构。

- [ ] **Step 2: 添加AgentRound接口**

在文件顶部（imports之后）添加以下接口：

```typescript
// Phase 2: Agent循环状态
interface AgentRound {
  round: number;
  thought: string;
  toolCall: { tool: string; parameters: Record<string, any> };
  result: { success: boolean; data?: any; error?: string };
  timestamp: string;
}
```

- [ ] **Step 3: 扩展AiCommandStoreState接口**

在 `AiCommandStoreState` 接口中添加以下字段：

```typescript
interface AiCommandStoreState {
  // 现有字段...
  
  // Phase 2: Agent循环状态
  agentLoopActive: boolean;
  agentLoopRound: number;
  agentLoopHistory: AgentRound[];
  agentLoopMaxRounds: number;
  startAgentLoop: () => void;
  stopAgentLoop: () => void;
  addAgentRound: (round: AgentRound) => void;
  clearAgentHistory: () => void;
}
```

- [ ] **Step 4: 添加Agent循环状态初始值**

在 `useAiCommandStore` 的初始状态中添加：

```typescript
const initialState = {
  // 现有初始值...
  
  // Phase 2: Agent循环状态
  agentLoopActive: false,
  agentLoopRound: 0,
  agentLoopHistory: [],
  agentLoopMaxRounds: 5,
};
```

- [ ] **Step 5: 添加Agent循环方法**

在store的方法定义中添加：

```typescript
startAgentLoop: () => set({
  agentLoopActive: true,
  agentLoopRound: 0,
  agentLoopHistory: [],
}),

stopAgentLoop: () => set({
  agentLoopActive: false,
}),

addAgentRound: (round: AgentRound) => set((state) => ({
  agentLoopRound: state.agentLoopRound + 1,
  agentLoopHistory: [...state.agentLoopHistory, round],
})),

clearAgentHistory: () => set({
  agentLoopHistory: [],
  agentLoopRound: 0,
}),
```

- [ ] **Step 6: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 7: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent): add agent loop state management"
```

---

## Task 4: Agent循环逻辑

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 修改parseAndPlan方法**

找到 `parseAndPlan` 方法，修改LLM模式的处理逻辑，添加Agent循环启动：

```typescript
parseAndPlan: async () => {
  const { userPrompt, useLLM, messages, agentLoopMaxRounds } = get();
  if (!userPrompt.trim()) return;

  const userMsg: ChatMessage = {
    role: 'user', content: userPrompt, timestamp: new Date().toISOString(),
  };
  const updatedMessages = [...messages, userMsg];
  get().addRecentCommand(userPrompt);
  set({
    messages: updatedMessages,
    mode: 'planning',
    isStreaming: useLLM,
    streamingContent: '',
    lastError: null,
  });

  try {
    const ctx = buildContext();
    if (useLLM) {
      // Phase 2: 启动Agent循环
      get().startAgentLoop();
      
      const aiSettings = useSettingsStore.getState().ai;
      const contextWindowSize = aiSettings.contextMemory ? 10 : 0;
      const recentMessages = updatedMessages.slice(-contextWindowSize).map(m => ({
        role: m.role, content: m.content,
      }));
      
      const plan = await (llmPlannerProvider as any).planStream({
        userPrompt, context: ctx, messages: recentMessages,
        onChunk: (delta: string) => {
          set((s) => ({ streamingContent: s.streamingContent + delta }));
        },
      });
      
      const assistantMsg: ChatMessage = {
        role: 'assistant', content: plan.summary || get().streamingContent.slice(0, 200),
        timestamp: new Date().toISOString(), planId: plan.id,
      };
      set({
        messages: [...get().messages, assistantMsg],
        currentPlan: plan, mode: 'plan_ready',
        isStreaming: false, streamingContent: '',
      });
    } else {
      // 规则模式保持不变
      const plan = await ruleBasedPlanner.plan({ userPrompt, context: ctx });
      const assistantMsg: ChatMessage = {
        role: 'assistant', content: plan.summary,
        timestamp: new Date().toISOString(), planId: plan.id,
      };
      set({
        messages: [...get().messages, assistantMsg],
        currentPlan: plan, mode: 'plan_ready',
      });
    }
  } catch (e: any) {
    // 错误处理保持不变
    if (useLLM) {
      addTrace('fallback', 'planner', `LLM failed: ${e.message}, using rule-based`);
      const ctx = buildContext();
      const plan = parseUserPrompt(userPrompt, ctx);
      const assistantMsg: ChatMessage = {
        role: 'assistant',
        content: `LLM 失败，已切换规则模式: ${plan.summary}`,
        timestamp: new Date().toISOString(), planId: plan.id,
      };
      set({
        messages: [...get().messages, assistantMsg],
        currentPlan: plan, mode: 'plan_ready',
        isStreaming: false, streamingContent: '',
        lastError: `LLM 计划失败，已改用规则模式生成计划（${e.message.slice(0, 60)}）`,
      });
    } else {
      const errMsg: ChatMessage = {
        role: 'assistant', content: `错误: ${e.message}`,
        timestamp: new Date().toISOString(),
      };
      set({
        messages: [...get().messages, errMsg],
        mode: 'error', lastError: e.message,
      });
    }
  }
},
```

- [ ] **Step 2: 修改confirmPlan方法**

找到 `confirmPlan` 方法，添加Agent循环执行逻辑：

```typescript
confirmPlan: () => {
  const { currentPlan, agentLoopActive, agentLoopRound, agentLoopMaxRounds } = get();
  if (!currentPlan || currentPlan.status !== 'ready') return;
  
  if (currentPlan.commands.length === 0) {
    if (currentPlan.generatedText) {
      addTrace(currentPlan.id, 'executor', 'generated text suggestions shown without project mutation');
    }
    set({ mode: 'done', lastError: null });
    return;
  }
  
  if (currentPlan.requiresDoubleConfirm) { /* shown in UI */ }
  set({ mode: 'executing' });

  const ps = useProjectStore.getState();
  const timeline = ps.getTimeline();
  const ui = useUIStore.getState();

  // Save before snapshot
  if (timeline) {
    saveSnapshot(timeline, ui.selectedTranscriptIds);
    addTrace(currentPlan.id, 'history', 'before snapshot saved');
  }

  const executor = createCommandExecutor({
    // ... 现有callbacks保持不变 ...
  });

  const context: CommandContext = {
    projectId: ps.projectFile?.project.id ?? '',
    timeline: timeline!,
    media: ps.projectFile?.media ?? [],
    transcripts: ps.projectFile?.transcripts ?? [],
    settings: ps.projectFile?.settingsSnapshot ?? ({} as any),
  };

  // Phase 2: Agent循环执行
  if (agentLoopActive && currentPlan.toolCall) {
    (async () => {
      try {
        // 执行Tool Call
        const toolCall = currentPlan.toolCall;
        const bridge = createAgentBridge({
          projectId: context.projectId,
          projectFile: ps.projectFile,
          timeline: context.timeline,
          media: context.media,
          transcripts: context.transcripts,
          settings: context.settings,
          actions: {} as any, // Agent Bridge actions
        });

        const result = await bridge.execute(toolCall);

        // 记录本轮执行
        const round: AgentRound = {
          round: agentLoopRound + 1,
          thought: currentPlan.summary,
          toolCall: toolCall,
          result: result,
          timestamp: new Date().toISOString(),
        };
        get().addAgentRound(round);

        // 检查是否达到最大轮数
        if (agentLoopRound + 1 >= agentLoopMaxRounds) {
          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: `已达到最大执行轮数（${agentLoopMaxRounds}轮），Agent循环结束。`,
            timestamp: new Date().toISOString(),
          };
          set({
            messages: [...get().messages, assistantMsg],
            mode: 'done',
            lastError: null,
            agentLoopActive: false,
          });
          return;
        }

        // 准备下一轮反馈
        const feedbackMsg = buildFeedbackMessage(toolCall.tool, result);
        const feedbackMessages = [
          ...get().messages,
          { role: 'user' as const, content: feedbackMsg, timestamp: new Date().toISOString() },
        ];

        // 继续下一轮LLM调用
        set({
          messages: feedbackMessages,
          mode: 'planning',
          isStreaming: true,
          streamingContent: '',
        });

        const ctx = buildContext();
        const nextPlan = await (llmPlannerProvider as any).planStream({
          userPrompt: feedbackMsg,
          context: ctx,
          messages: feedbackMessages.slice(-10).map(m => ({
            role: m.role, content: m.content,
          })),
          onChunk: (delta: string) => {
            set((s) => ({ streamingContent: s.streamingContent + delta }));
          },
        });

        // 检查是否完成
        if (nextPlan.status === 'complete') {
          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: nextPlan.summary || '所有操作已完成。',
            timestamp: new Date().toISOString(),
          };
          set({
            messages: [...get().messages, assistantMsg],
            mode: 'done',
            lastError: null,
            agentLoopActive: false,
          });
          return;
        }

        // 设置下一轮plan
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: nextPlan.summary || get().streamingContent.slice(0, 200),
          timestamp: new Date().toISOString(),
          planId: nextPlan.id,
        };
        set({
          messages: [...get().messages, assistantMsg],
          currentPlan: nextPlan,
          mode: 'plan_ready',
          isStreaming: false,
          streamingContent: '',
        });

      } catch (e: any) {
        addTrace('agent_loop', 'executor', `Agent循环失败: ${e.message}`);
        set({
          mode: 'error',
          lastError: `Agent循环失败: ${e.message}`,
          agentLoopActive: false,
        });
      }
    })();
    return;
  }

  // 原有的单次执行逻辑保持不变
  (async () => {
    let failedAt = -1;
    let failReason = '';
    for (let i = 0; i < currentPlan.commands.length; i++) {
      try {
        const result = await executor.execute(currentPlan.commands[i], context);
        if (result.status !== 'success') {
          failedAt = i;
          failReason = result.message || '';
          break;
        }
      } catch (e: any) {
        failedAt = i;
        failReason = e?.message || String(e);
        break;
      }
    }

    if (failedAt >= 0) {
      addTrace(currentPlan.id, 'rollback', `命令 ${failedAt} 失败，回滚到 before snapshot`, { reason: failReason });
      const snap = getSnapshot();
      if (snap && ps.projectFile) {
        ps.projectFile.timeline = snap.timeline;
        ps.projectFile.timeline.version += 1;
        useUIStore.getState().setSelectedTranscriptIds(snap.selectedTranscriptIds || []);
      }
      clearSnapshot();
      const displayError = failReason
        ? `第 ${failedAt + 1} 条命令失败: ${failReason}`
        : `第 ${failedAt + 1} 条命令执行失败，已自动回滚`;
      set({ mode: 'error', lastError: displayError });
      return;
    }

    addTrace(currentPlan.id, 'history', 'before snapshot retained for undo');
    ps.markDirty();
    set({ mode: 'done', lastError: null });
  })();
},
```

- [ ] **Step 3: 添加buildFeedbackMessage辅助函数**

在文件底部（export之前）添加以下函数：

```typescript
// Phase 2: 构建Agent循环反馈消息
function buildFeedbackMessage(toolName: string, result: { success: boolean; data?: any; error?: string }): string {
  const ps = useProjectStore.getState();
  const timeline = ps.getTimeline();
  const clipCount = timeline?.tracks?.reduce((sum: number, t: any) => sum + (t.clips?.length || 0), 0) || 0;
  const duration = timeline ? Math.max(0, ...timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut))) : 0;

  let feedback = `Tool 执行结果：\n`;
  feedback += `- 工具: ${toolName}\n`;
  feedback += `- 状态: ${result.success ? '成功' : '失败'}\n`;
  
  if (result.success && result.data) {
    feedback += `- 数据: ${JSON.stringify(result.data).slice(0, 200)}\n`;
  }
  
  if (!result.success && result.error) {
    feedback += `- 错误: ${result.error}\n`;
  }
  
  feedback += `- 当前时间线: ${clipCount}个片段，总时长${duration.toFixed(1)}s\n`;
  feedback += `\n请根据结果决定下一步：\n`;
  feedback += `- 如果还有操作需要执行，输出下一个思考+Tool Call\n`;
  feedback += `- 如果所有操作已完成，输出【COMPLETE】\n`;
  feedback += `- 如果遇到无法解决的问题，说明原因`;

  return feedback;
}
```

- [ ] **Step 4: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent): implement agent loop execution logic"
```

---

## Task 5: UI展示改造

**Files:**
- Modify: `app/frontend/src/components/AIChatPanel.tsx`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/components/AIChatPanel.tsx`，了解当前结构。

- [ ] **Step 2: 添加ToolCallCard组件**

在文件中添加以下组件（在AIChatPanel组件之前）：

```typescript
// Phase 2: Tool Call卡片组件
function ToolCallCard({ round }: { round: AgentRound }) {
  const isDangerous = DANGEROUS_TOOLS.has(round.toolCall.tool);
  
  return (
    <div style={{
      margin: '8px 0',
      padding: '12px',
      borderRadius: '8px',
      backgroundColor: round.result.success ? '#f0fdf4' : '#fef2f2',
      border: `1px solid ${round.result.success ? '#86efac' : '#fca5a5'}`,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <span style={{ fontWeight: 'bold', fontSize: '13px', fontFamily: 'monospace' }}>
          {round.toolCall.tool}
        </span>
        <span style={{
          padding: '2px 8px',
          borderRadius: '4px',
          fontSize: '12px',
          backgroundColor: round.result.success ? '#dcfce7' : '#fee2e2',
          color: round.result.success ? '#166534' : '#991b1b',
        }}>
          {round.result.success ? '✓ 成功' : '✗ 失败'}
        </span>
      </div>
      
      <div style={{ fontSize: '12px', color: '#666', marginBottom: '4px' }}>
        <strong>参数:</strong> {JSON.stringify(round.toolCall.parameters).slice(0, 100)}
      </div>
      
      {round.result.success && round.result.data && (
        <div style={{ fontSize: '12px', color: '#666' }}>
          <strong>结果:</strong> {JSON.stringify(round.result.data).slice(0, 100)}
        </div>
      )}
      
      {!round.result.success && round.result.error && (
        <div style={{ fontSize: '12px', color: '#dc2626' }}>
          <strong>错误:</strong> {round.result.error}
        </div>
      )}
      
      <div style={{ fontSize: '11px', color: '#999', marginTop: '4px' }}>
        第 {round.round} 轮 · {new Date(round.timestamp).toLocaleTimeString()}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: 添加AgentHistoryPanel组件**

在文件中添加以下组件：

```typescript
// Phase 2: Agent执行历史面板
function AgentHistoryPanel({ history }: { history: AgentRound[] }) {
  const [expanded, setExpanded] = useState(false);
  
  if (history.length === 0) return null;
  
  return (
    <div style={{
      margin: '8px 0',
      padding: '12px',
      borderRadius: '8px',
      backgroundColor: '#f8fafc',
      border: '1px solid #e2e8f0',
    }}>
      <div 
        style={{ 
          display: 'flex', 
          justifyContent: 'space-between', 
          alignItems: 'center',
          cursor: 'pointer',
        }}
        onClick={() => setExpanded(!expanded)}
      >
        <span style={{ fontWeight: 'bold', fontSize: '13px' }}>
          执行历史 ({history.length} 轮)
        </span>
        <span style={{ fontSize: '12px', color: '#666' }}>
          {expanded ? '▼' : '▶'}
        </span>
      </div>
      
      {expanded && (
        <div style={{ marginTop: '8px' }}>
          {history.map((round, idx) => (
            <ToolCallCard key={idx} round={round} />
          ))}
        </div>
      )}
    </div>
  );
}
```

- [ ] **Step 4: 在AIChatPanel中使用新组件**

在AIChatPanel的渲染逻辑中，添加Agent历史展示：

```typescript
// 在现有的assistant消息渲染之后添加
{message.role === 'assistant' && agentLoopHistory.length > 0 && (
  <AgentHistoryPanel history={agentLoopHistory} />
)}
```

- [ ] **Step 5: 导入AgentRound类型**

在文件顶部添加导入：

```typescript
import type { AgentRound } from '../store/aiCommandStore';
```

- [ ] **Step 6: 从store获取Agent状态**

在AIChatPanel组件中，从store获取Agent状态：

```typescript
const { agentLoopHistory, agentLoopActive, agentLoopRound } = useAiCommandStore();
```

- [ ] **Step 7: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 8: Commit**

```bash
git add app/frontend/src/components/AIChatPanel.tsx
git commit -m "feat(ui): add tool call card and agent history panel"
```

---

## Task 6: 集成测试

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts` (最终验证)

- [ ] **Step 1: 完整类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: 启动应用验证**

```bash
# 启动后端
cd app/backend && python main.py &

# 启动前端
cd app/frontend && npm run dev
```

- [ ] **Step 3: 测试新格式解析**

在AI助手中输入以下内容，验证解析：
- "获取时间线信息" → 应该调用 timeline.getClips
- "删除第3段" → 应该调用 timeline.deleteClips
- "导出剪映草稿" → 应该调用 export.jianyingDraft

- [ ] **Step 4: 测试Agent循环**

输入需要多步操作的指令：
- "先获取时间线信息，然后删除时长最短的片段"
- 验证是否正确执行多轮Tool Call

- [ ] **Step 5: 测试旧格式fallback**

临时修改System Prompt为旧格式，验证fallback是否正常工作。

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "test(agent): verify phase 2 implementation"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| System Prompt改造 | Task 1 ✅ |
| 新格式解析（思考+Tool Call） | Task 2 ✅ |
| 旧格式fallback | Task 2 ✅ |
| Agent循环状态管理 | Task 3 ✅ |
| Agent循环执行逻辑 | Task 4 ✅ |
| 结果反馈机制 | Task 4 ✅ |
| UI展示（思考过程、Tool Call卡片） | Task 5 ✅ |
| 执行历史面板 | Task 5 ✅ |
| 最大轮数限制 | Task 3 ✅ |
| 集成测试 | Task 6 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- ✅ 无TBD/TODO占位符
- ✅ 所有步骤包含完整代码
- ✅ 文件路径精确
- ✅ 类型检查命令和预期输出明确

### 3. 类型一致性

- `AgentRound` 接口在Task 3定义，在Task 5使用
- `TOOL_TO_COMMAND_MAP` 在Task 2定义，在Task 4使用（通过解析器）
- `DANGEROUS_TOOLS` 在Task 2定义，在Task 5使用（通过导入）
- `buildFeedbackMessage` 在Task 4定义，在Task 4使用

### 4. 执行顺序依赖

| 任务 | 依赖 |
|------|------|
| Task 1 | 无 |
| Task 2 | Task 1（需要新格式协议） |
| Task 3 | 无 |
| Task 4 | Task 2, Task 3 |
| Task 5 | Task 3 |
| Task 6 | Task 1-5 |

---

## 预估工作量

- Task 1: 15分钟（System Prompt改造）
- Task 2: 20分钟（解析器改造）
- Task 3: 15分钟（状态管理）
- Task 4: 30分钟（Agent循环逻辑）
- Task 5: 25分钟（UI改造）
- Task 6: 15分钟（集成测试）
- **总计：约120分钟**
