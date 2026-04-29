# 子项目A: AI对话增强 设计文档

> **目标:** 将AI聊天面板从单次无状态交互升级为支持多轮上下文记忆和流式响应的完整对话界面。

## 决策记录

| 决策 | 选择 | 理由 |
|------|------|------|
| 记忆范围 | 会话内记忆 | 简单可靠，不增加项目文件复杂度 |
| 流式方案 | IPC流式 | 对现有架构改动最小，保持main进程的错误处理和日志 |
| 界面风格 | 完整对话气泡 | 用户可以看到AI的实际回复内容 |
| 上下文窗口 | 最近5轮 | 平衡token消耗(~3000 tokens)和记忆深度 |
| 取消支持 | 需要 | 防止用户等待过长 |

## 架构

```
用户输入 → AIChatPanel
  → 构建 messages[] (最近5轮 + system prompt)
  → electronAPI.planWithLLM({ messages, stream: true })
  → Main进程 fetch(stream:true) → OpenAI SSE
  → IPC chunk事件 → renderer逐字显示
  → 完成后解析JSON → AiCommandPlan
```

## 1. 对话消息模型

### 类型定义

```typescript
// app/frontend/src/store/aiCommandStore.ts
interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;        // 用户输入文本 or AI的JSON摘要文本
  timestamp: string;      // ISO时间戳
  planId?: string;        // 关联的plan ID (仅assistant消息)
}
```

### 存储位置

- 存储在 `aiCommandStore` 的 Zustand state 中（取代 AIChatPanel 的本地 `useState<HistoryEntry[]>`）
- 新增 state 字段：
  - `messages: ChatMessage[]` — 完整对话历史
  - `streamingContent: string` — 流式累积的AI回复文本
  - `isStreaming: boolean` — 是否正在流式接收

### 上下文构建

每次发送LLM请求时：
1. 取 `messages` 中最近5轮（10条消息）
2. 构建为 OpenAI `messages` 格式：`[{ role: 'system', content: systemPrompt }, ...recentMessages, { role: 'user', content: currentPrompt }]`
3. 发送给 main 进程

## 2. IPC流式传输

### Main进程改动 (`main.ts`)

**改造 `llm:plan` handler:**

```typescript
// 新增接口
interface LlmPlanRequest {
  userPrompt: string;
  systemPrompt: string;
  plannerContext: PlannerContext;
  messages?: Array<{ role: string; content: string }>;  // 新增：对话历史
  stream?: boolean;                                       // 新增：是否流式
}

// handler内部
ipcMain.handle('llm:plan', async (event, request: LlmPlanRequest) => {
  const abortController = new AbortController();
  currentAbortController = abortController;  // 存储以便取消

  if (request.stream) {
    // 流式模式
    const response = await fetch(openaiUrl, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model, messages: request.messages,
        response_format: { type: 'json_object' },
        stream: true,
      }),
      signal: abortController.signal,
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let fullContent = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      // 解析SSE data行
      for (const line of chunk.split('\n')) {
        if (line.startsWith('data: ') && line !== 'data: [DONE]') {
          const data = JSON.parse(line.slice(6));
          const delta = data.choices[0]?.delta?.content || '';
          if (delta) {
            fullContent += delta;
            event.sender.send('llm:chunk', { delta });
          }
        }
      }
    }

    event.sender.send('llm:done', { fullContent });
    return { content: fullContent };
  } else {
    // 非流式模式 (保持现有逻辑)
    // ...
  }
});

// 新增取消handler
ipcMain.on('llm:cancel', () => {
  currentAbortController?.abort();
  currentAbortController = null;
});
```

### Preload改动 (`preload.ts`)

```typescript
// 新增暴露的API
electronAPI: {
  // 现有...
  onLlmChunk: (callback: (data: { delta: string }) => void) => {
    ipcRenderer.on('llm:chunk', (_, data) => callback(data));
  },
  onLlmDone: (callback: (data: { fullContent: string }) => void) => {
    ipcRenderer.on('llm:done', (_, data) => callback(data));
  },
  removeLlmListeners: () => {
    ipcRenderer.removeAllListeners('llm:chunk');
    ipcRenderer.removeAllListeners('llm:done');
  },
  cancelLlmPlan: () => {
    ipcRenderer.send('llm:cancel');
  },
}
```

## 3. 聊天气泡UI

### AIChatPanel.tsx 改造

**消息列表区域:**
- 替换当前的 `history` 渲染为 `messages` 渲染
- 每条消息根据 `role` 渲染为不同样式的气泡
- 用户消息：右对齐，蓝色背景
- AI消息：左对齐，深色背景，内容格式化显示

**AI消息内容格式化:**
- 将 `AiCommandPlan` 的JSON摘要渲染为可读格式：
  - `summary` 显示为正文
  - `commands[]` 显示为命令列表（带类型图标）
  - `warnings[]` 显示为黄色警告条
  - `risks[]` 显示为红色风险条

**流式显示:**
- 当 `isStreaming === true` 时：
  - 最后一条assistant消息实时更新 `streamingContent`
  - 显示打字光标动画
  - 内容区域使用 `white-space: pre-wrap` 保留格式
- 流式完成时：
  - 解析完整JSON
  - 渲染为格式化的命令卡片
  - 显示确认/取消按钮

**取消按钮:**
- 在 `mode === 'planning'` 或 `isStreaming` 时显示
- 点击调用 `electronAPI.cancelLlmPlan()`
- UI 回退到 idle，显示"已取消"提示

## 4. Zustand Store 改造

### aiCommandStore.ts 新增字段

```typescript
interface AiCommandStoreState {
  // 现有字段...
  messages: ChatMessage[];          // 新增：对话历史
  streamingContent: string;         // 新增：流式累积内容
  isStreaming: boolean;             // 新增：是否流式中

  // 新增方法
  addMessage: (msg: ChatMessage) => void;
  clearMessages: () => void;
  setStreamingContent: (content: string) => void;
  setIsStreaming: (v: boolean) => void;
  abortPlan: () => void;            // 取消当前请求
}
```

### parseAndPlan 改造

```typescript
parseAndPlan: async () => {
  const { userPrompt, useLLM, messages } = get();
  if (!userPrompt.trim()) return;

  // 添加用户消息
  const userMsg: ChatMessage = { role: 'user', content: userPrompt, timestamp: new Date().toISOString() };
  set({ messages: [...messages, userMsg], mode: 'planning', isStreaming: useLLM, streamingContent: '' });

  try {
    const ctx = buildContext();
    if (useLLM) {
      // 流式模式：通过事件接收
      const recentMessages = get().messages.slice(-10); // 最近5轮
      const result = await llmPlannerProvider.planStream({
        userPrompt, context: ctx, messages: recentMessages,
      });
      // 流式完成后result是完整的AiCommandPlan
      const assistantMsg: ChatMessage = {
        role: 'assistant', content: result.summary,
        timestamp: new Date().toISOString(), planId: result.id,
      };
      set({ messages: [...get().messages, assistantMsg], currentPlan: result, mode: 'plan_ready', isStreaming: false });
    } else {
      // 规则模式：保持现有逻辑
      const plan = await ruleBasedPlanner.plan({ userPrompt, context: ctx });
      const assistantMsg: ChatMessage = {
        role: 'assistant', content: plan.summary,
        timestamp: new Date().toISOString(), planId: plan.id,
      };
      set({ messages: [...get().messages, assistantMsg], currentPlan: plan, mode: 'plan_ready' });
    }
  } catch (e: any) {
    // 错误处理...
  }
}
```

## 5. 需要修改的文件清单

| 文件 | 改动类型 | 改动内容 |
|------|---------|---------|
| `app/frontend/electron/main.ts` | 修改 | `llm:plan` 改为流式，新增 `llm:cancel` handler |
| `app/frontend/electron/preload.ts` | 修改 | 暴露 `onLlmChunk`, `onLlmDone`, `removeLlmListeners`, `cancelLlmPlan` |
| `app/frontend/src/store/aiCommandStore.ts` | 修改 | 新增 `messages[]`, `streamingContent`, `isStreaming`, `abortPlan()` |
| `app/frontend/src/components/AIChatPanel.tsx` | 大改 | 对话气泡、流式显示、取消按钮、移除本地history状态 |
| `app/core/command-system/llmPlannerProvider.ts` | 修改 | 新增 `planStream()` 方法 |

## 6. 不在范围内

- 对话历史持久化到项目文件
- 对话导出/分享
- 消息搜索
- 多会话管理
- AI消息的编辑/重新生成
