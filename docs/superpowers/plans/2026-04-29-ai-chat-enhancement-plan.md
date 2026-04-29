# 子项目A: AI对话增强 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将AI聊天面板从单次无状态交互升级为支持多轮上下文记忆和流式响应的完整对话界面。

**Architecture:** 通过IPC流式传输LLM响应，Zustand store管理对话历史(最近5轮)，AIChatPanel渲染对话气泡和流式内容。Main进程用fetch stream接收OpenAI SSE，通过IPC chunk事件转发到renderer。

**Tech Stack:** Electron IPC, Zustand, React 18, OpenAI SSE, fetch ReadableStream

---

## 文件结构

| 文件 | 职责 |
|------|------|
| `app/frontend/electron/main.ts` | IPC handler: 流式LLM请求 + 取消 |
| `app/frontend/electron/preload.ts` | 暴露流式IPC API到renderer |
| `app/frontend/src/store/aiCommandStore.ts` | 对话消息状态 + 流式内容 + 取消 |
| `app/frontend/src/components/AIChatPanel.tsx` | 对话气泡UI + 流式显示 + 取消按钮 |
| `app/core/command-system/llmPlannerProvider.ts` | 适配流式接口 |

---

### Task 1: 定义ChatMessage类型并扩展aiCommandStore

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 在aiCommandStore.ts顶部添加ChatMessage类型**

在 `import` 语句之后、`type AiMode` 之前添加：

```typescript
export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  planId?: string;
}
```

- [ ] **Step 2: 扩展AiCommandStoreState接口**

在 `AiCommandStoreState` 接口中，在 `useLLM: boolean;` 之后添加：

```typescript
  // 对话历史
  messages: ChatMessage[];
  streamingContent: string;
  isStreaming: boolean;

  // 对话方法
  addMessage: (msg: ChatMessage) => void;
  clearMessages: () => void;
  setStreamingContent: (content: string) => void;
  setIsStreaming: (v: boolean) => void;
  abortPlan: () => void;
```

- [ ] **Step 3: 在store初始值中添加新state**

在 `useLLM: false,` 之后添加：

```typescript
  messages: [],
  streamingContent: '',
  isStreaming: false,
```

- [ ] **Step 4: 实现新方法**

在 `setPrompt: (p) => set({ userPrompt: p }),` 之后添加：

```typescript
  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg].slice(-20) })),
  clearMessages: () => set({ messages: [] }),
  setStreamingContent: (content) => set({ streamingContent: content }),
  setIsStreaming: (v) => set({ isStreaming: v }),
  abortPlan: () => {
    const api = (window as any).electronAPI;
    if (api?.cancelLlmPlan) api.cancelLlmPlan();
    set({ mode: 'idle', isStreaming: false, streamingContent: '' });
  },
```

- [ ] **Step 5: 改造parseAndPlan方法**

将现有的 `parseAndPlan` 替换为以下版本。关键改动：
- 添加用户消息到messages
- LLM模式下设置isStreaming
- 成功后添加assistant消息

```typescript
  parseAndPlan: async () => {
    const { userPrompt, useLLM, messages } = get();
    if (!userPrompt.trim()) return;

    // 添加用户消息
    const userMsg: ChatMessage = {
      role: 'user', content: userPrompt, timestamp: new Date().toISOString(),
    };
    const updatedMessages = [...messages, userMsg];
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
        // 流式模式：llmPlannerProvider.planStream处理流式+解析
        const recentMessages = updatedMessages.slice(-10).map(m => ({
          role: m.role, content: m.content,
        }));
        const plan = await llmPlannerProvider.planStream({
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
        // 规则模式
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

- [ ] **Step 6: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 无类型错误

---

### Task 2: Main进程添加流式LLM IPC handler

**Files:**
- Modify: `app/frontend/electron/main.ts`

- [ ] **Step 1: 在main.ts的LLM Planner区域添加流式handler**

在现有 `ipcMain.handle('llm:plan', ...)` 之后（约第932行后），添加以下代码：

```typescript
// ─── Streaming LLM Planner ─────────────────────────────────────────

// 存储当前流式请求的AbortController
let currentStreamController: AbortController | null = null;

ipcMain.handle('llm:plan:stream', async (event, input: {
  userPrompt: string;
  plannerContext: any;
  systemPrompt?: string;
  messages?: Array<{ role: string; content: string }>;
}) => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}

  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, statusCode: 401, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  const provider = llm.provider || 'openai';
  const isMiniMax = provider === 'minimax';

  const systemPrompt = input.systemPrompt || DEFAULT_LLM_SYSTEM_PROMPT;

  // 构建messages数组：system + 历史对话 + 当前prompt
  const apiMessages: Array<{ role: string; content: string }> = [
    { role: 'system', content: systemPrompt },
  ];
  if (input.messages && input.messages.length > 0) {
    // 添加历史对话（已包含当前user prompt）
    apiMessages.push(...input.messages);
  } else {
    apiMessages.push({ role: 'user', content: input.userPrompt });
  }

  const body: any = {
    model: llm.model || (isMiniMax ? 'abab6.5-chat' : 'gpt-4o-mini'),
    temperature: Math.min(Math.max(llm.temperature ?? 0.3, 0), isMiniMax ? 1 : 2),
    max_tokens: llm.maxTokens || 2000,
    messages: apiMessages,
    stream: true,
  };
  if (llm.supportsJsonMode !== false && !isMiniMax) {
    body.response_format = { type: 'json_object' };
  }

  const controller = new AbortController();
  currentStreamController = controller;
  const timeout = setTimeout(() => controller.abort(), (llm.timeout || 60) * 1000); // 流式超时更长

  try {
    logMain(`[llm:plan:stream] Request to ${baseUrl}/chat/completions, model=${body.model}`);
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${llm.apiKey}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      let errorMsg = errorText.slice(0, 500);
      try {
        const errData = JSON.parse(errorText);
        if (errData.error?.message) errorMsg = errData.error.message;
        else if (errData.base_resp?.status_msg) errorMsg = errData.base_resp.status_msg;
      } catch {}
      logMain(`[llm:plan:stream] HTTP ${response.status}: ${errorMsg}`);
      return { success: false, statusCode: response.status, error: errorMsg };
    }

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let fullContent = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || ''; // 保留不完整的行

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data: ')) continue;
        const data = trimmed.slice(6);
        if (data === '[DONE]') continue;

        try {
          const parsed = JSON.parse(data);
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            fullContent += delta;
            // 发送chunk到renderer
            event.sender.send('llm:chunk', { delta });
          }
        } catch {
          // 忽略解析错误的行
        }
      }
    }

    logMain(`[llm:plan:stream] Done, content length=${fullContent.length}`);
    event.sender.send('llm:done', { fullContent });
    return { success: true, content: fullContent };

  } catch (e: any) {
    clearTimeout(timeout);
    if (e.name === 'AbortError') {
      logMain('[llm:plan:stream] Aborted by user');
      return { success: false, statusCode: 0, error: 'cancelled' };
    }
    logMain(`[llm:plan:stream] Error: ${e.message}`);
    return { success: false, statusCode: 0, error: e.message };
  } finally {
    currentStreamController = null;
  }
});

// 取消当前流式请求
ipcMain.on('llm:cancel', () => {
  if (currentStreamController) {
    logMain('[llm:cancel] Aborting current stream');
    currentStreamController.abort();
    currentStreamController = null;
  }
});
```

- [ ] **Step 2: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit --skipLibCheck`
Expected: 无新增错误

---

### Task 3: Preload暴露流式IPC API

**Files:**
- Modify: `app/frontend/electron/preload.ts`

- [ ] **Step 1: 扩展ElectronAPI接口**

在 `ElectronAPI` 接口中，在 `importJianyingDraft` 之后添加：

```typescript
  // 流式LLM
  planWithLLMStream: (input: { userPrompt: string; plannerContext: any; systemPrompt?: string; messages?: Array<{ role: string; content: string }> }) => Promise<any>;
  onLlmChunk: (callback: (data: { delta: string }) => void) => void;
  onLlmDone: (callback: (data: { fullContent: string }) => void) => void;
  removeLlmListeners: () => void;
  cancelLlmPlan: () => void;
```

- [ ] **Step 2: 实现API方法**

在 `const api: ElectronAPI = {` 对象中，在 `importJianyingDraft` 之后添加：

```typescript
  planWithLLMStream: (input) => ipcRenderer.invoke('llm:plan:stream', input),
  onLlmChunk: (callback: (data: { delta: string }) => void) => {
    ipcRenderer.on('llm:chunk', (_event, data) => callback(data));
  },
  onLlmDone: (callback: (data: { fullContent: string }) => void) => {
    ipcRenderer.on('llm:done', (_event, data) => callback(data));
  },
  removeLlmListeners: () => {
    ipcRenderer.removeAllListeners('llm:chunk');
    ipcRenderer.removeAllListeners('llm:done');
  },
  cancelLlmPlan: () => {
    ipcRenderer.send('llm:cancel');
  },
```

- [ ] **Step 3: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 无类型错误

---

### Task 4: llmPlannerProvider添加planStream方法

**Files:**
- Modify: `app/core/command-system/llmPlannerProvider.ts`

- [ ] **Step 1: 扩展CommandPlannerInput类型支持messages**

在文件顶部 `import` 之后，添加扩展输入类型：

```typescript
export interface LlmStreamInput extends CommandPlannerInput {
  messages?: Array<{ role: string; content: string }>;
  onChunk?: (delta: string) => void;
}
```

- [ ] **Step 2: 在llmPlannerProvider中添加planStream方法**

在 `llmPlannerProvider` 对象的 `plan` 方法之后，添加 `planStream`：

```typescript
  async planStream(input: LlmStreamInput): Promise<AiCommandPlan> {
    const startTime = Date.now();
    addTrace('llm', 'planner', 'LLM stream planner start');

    const { systemPrompt, userPrompt } = buildLlmPrompt(input.userPrompt, input.context);

    // 注册chunk监听
    const api = (window as any).electronAPI;
    if (input.onChunk) {
      api.onLlmChunk((data: { delta: string }) => {
        input.onChunk!(data.delta);
      });
    }

    let result: { success: boolean; content?: string; statusCode?: number; error?: string };
    try {
      result = await api.planWithLLMStream({
        userPrompt,
        systemPrompt,
        plannerContext: input.context,
        messages: input.messages,
      });
    } catch (e: any) {
      addTrace('llm', 'planner', `Stream IPC failed: ${e.message}`);
      throw e;
    } finally {
      // 清理监听器
      api.removeLlmListeners();
    }

    const elapsed = Date.now() - startTime;
    addTrace('llm', 'planner', `LLM stream done in ${elapsed}ms`);

    if (!result.success) {
      if (result.error === 'cancelled') {
        throw new Error('用户取消');
      }
      if (result.statusCode === 401 || result.statusCode === 403) {
        throw new Error(`API Key 无效 (${result.statusCode})`);
      }
      throw new Error(`LLM 错误: ${result.error?.slice(0, 100)}`);
    }

    // 解析JSON响应
    const parseResult = parseLlmResponse(result.content || '', VALID_COMMAND_TYPES);

    let finalData: any;
    if (!parseResult.ok) {
      addTrace('llm', 'planner', `Parse failed: ${parseResult.error}, repairing`);
      const repair = buildRepairPrompt(result.content || '', parseResult.error || '');
      let repairResult: { success: boolean; content?: string; statusCode?: number; error?: string };
      try {
        repairResult = await api.planWithLLM({
          userPrompt: repair.userPrompt,
          systemPrompt: repair.systemPrompt,
          plannerContext: { projectOpened: false, projectName: '', hasMedia: false, timeline: null, transcripts: [], selectedTranscriptIds: [], selectedClipIds: [], hasSkillExport: false },
        });
      } catch (e: any) {
        throw new Error(`LLM 输出解析失败，修复请求也失败: ${e.message}`);
      }
      if (!repairResult.success) throw new Error(`修复失败: ${repairResult.error || '未知错误'}`);
      if (!repairResult.content) throw new Error('修复失败: LLM 返回空内容');
      const repaired = parseLlmResponse(repairResult.content, VALID_COMMAND_TYPES);
      if (!repaired.ok || !repaired.data) throw new Error(`修复后仍无法解析: ${repaired.error || '未知错误'}`);
      finalData = repaired.data;
    } else {
      finalData = parseResult.data!;
    }

    return wrapIntoPlan(finalData, input.userPrompt);
  },
```

- [ ] **Step 3: 导出LlmStreamInput类型**

在 `app/core/command-system/index.ts` 中添加导出：

```typescript
export type { LlmStreamInput } from './llmPlannerProvider';
```

- [ ] **Step 4: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 无类型错误

---

### Task 5: 重写AIChatPanel为对话气泡UI

**Files:**
- Modify: `app/frontend/src/components/AIChatPanel.tsx`

- [ ] **Step 1: 替换整个AIChatPanel组件**

用以下代码完全替换 `AIChatPanel.tsx` 的内容：

```tsx
import React, { useEffect, useRef, useState } from 'react';
import { useAiCommandStore, type ChatMessage } from '../store/aiCommandStore';
import { useUIStore } from '../store/uiStore';
import { hasUndo } from '@core/command-system';

const QUICK_COMMANDS = [
  { label: '📦 生成剪映草稿', cmd: '导出剪映草稿' },
  { label: '✂️ 关键词粗剪', cmd: '根据关键词"重点"生成粗剪' },
  { label: '📄 生成标题', cmd: '生成标题和摘要' },
];

const CAPABILITIES = ['素材导入', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LIMITATIONS = ['自动高光', '滤镜转场', '多轨合成'];

function formatTime(iso: string): string {
  try { return new Date(iso).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }); }
  catch { return ''; }
}

function PlanSummary({ plan }: { plan: any }) {
  return (
    <div style={{
      background: '#fefce8', borderRadius: 8, padding: '8px 12px',
      border: '1px solid #fde68a', marginTop: 6,
    }}>
      <p style={{ fontWeight: 600, fontSize: 12, color: '#92400e', marginBottom: 4 }}>
        📋 {plan.summary}
      </p>
      {plan.commands?.length > 0 && (
        <div style={{ fontSize: 11, color: '#78716c', marginBottom: 4 }}>
          {plan.commands.map((cmd: any, i: number) => (
            <div key={i} style={{ padding: '1px 0' }}>• {cmd.type}</div>
          ))}
        </div>
      )}
      {plan.warnings?.map((w: string, i: number) => (
        <p key={i} style={{ fontSize: 11, color: '#b45309' }}>⚠️ {w}</p>
      ))}
      {plan.risks?.map((r: string, i: number) => (
        <p key={i} style={{ fontSize: 11, color: '#e03a3a' }}>🔴 {r}</p>
      ))}
      {plan.requiresDoubleConfirm && (
        <p style={{ fontSize: 11, color: '#e03a3a', marginTop: 4 }}>此操作需二次确认</p>
      )}
    </div>
  );
}

export default function AIChatPanel() {
  const userPrompt = useAiCommandStore((s) => s.userPrompt);
  const setPrompt = useAiCommandStore((s) => s.setPrompt);
  const parseAndPlan = useAiCommandStore((s) => s.parseAndPlan);
  const confirmPlan = useAiCommandStore((s) => s.confirmPlan);
  const cancelPlan = useAiCommandStore((s) => s.cancelPlan);
  const mode = useAiCommandStore((s) => s.mode);
  const lastError = useAiCommandStore((s) => s.lastError);
  const undoLast = useAiCommandStore((s) => s.undoLast);
  const useLLM = useAiCommandStore((s) => s.useLLM);
  const togglePlanner = useAiCommandStore((s) => s.togglePlanner);
  const currentPlan = useAiCommandStore((s) => s.currentPlan);
  const messages = useAiCommandStore((s) => s.messages);
  const streamingContent = useAiCommandStore((s) => s.streamingContent);
  const isStreaming = useAiCommandStore((s) => s.isStreaming);
  const abortPlan = useAiCommandStore((s) => s.abortPlan);
  const toggleExport = useUIStore((s) => s.toggleExport);

  const [llmModelLabel, setLlmModelLabel] = useState('gpt-4o');
  const canUndo = hasUndo();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // 自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingContent]);

  useEffect(() => {
    let active = true;
    if (!useLLM) return undefined;
    window.electronAPI?.loadSettings?.().then((settings: any) => {
      if (!active) return;
      setLlmModelLabel(settings?.llm?.model || settings?.integration?.llmModel || 'gpt-4o');
    });
    return () => { active = false; };
  }, [useLLM]);

  const handleSend = () => {
    if (!userPrompt.trim() || mode === 'planning' || mode === 'executing') return;
    parseAndPlan();
  };

  const handleQuickCommand = (cmd: string) => {
    setPrompt(cmd);
    setTimeout(() => {
      const store = useAiCommandStore.getState();
      if (store.userPrompt === cmd && store.mode === 'idle') {
        store.parseAndPlan();
      }
    }, 50);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <div className="panel" id="panel-ai">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">AI 助手</span>
          <span className="panel-subtitle" style={{ color: useLLM ? '#8b5cf6' : '#6b7280' }}>
            {useLLM ? `LLM · ${llmModelLabel}` : '规则模式'}
          </span>
        </div>
        <button
          className="btn"
          style={{ fontSize: 11, padding: '2px 6px' }}
          onClick={togglePlanner}
          title="切换规则模式 / LLM 模式"
        >
          {useLLM ? '切换规则' : '切换LLM'}
        </button>
      </div>
      <div className="panel-body ai-chat-body">
        {/* 消息列表 */}
        <div style={{ flex: 1, width: '100%', overflowY: 'auto', fontSize: 12, lineHeight: 1.6 }}>
          {/* 欢迎页 */}
          {mode === 'idle' && messages.length === 0 && (
            <div style={{ color: '#6b7280' }}>
              <p style={{ marginBottom: 10, fontSize: 13 }}>👋 输入指令让 AI 帮你处理素材</p>
              <p style={{ fontWeight: 600, marginBottom: 6, fontSize: 11, color: '#9ca3af' }}>快捷操作</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 14 }}>
                {QUICK_COMMANDS.map((c) => (
                  <button key={c.label} className="btn" style={{ fontSize: 11, padding: '3px 10px' }}
                    onClick={() => handleQuickCommand(c.cmd)}>{c.label}</button>
                ))}
              </div>
              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>能力</p>
              <p style={{ marginBottom: 8 }}>{CAPABILITIES.join(' · ')}</p>
              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>暂不支持</p>
              <p>{LIMITATIONS.join(' · ')}</p>
            </div>
          )}

          {/* 对话消息 */}
          {messages.map((msg, i) => (
            <div key={i} style={{ marginBottom: 12 }}>
              {msg.role === 'user' ? (
                <div style={{
                  background: '#f0f4ff', borderRadius: 8, padding: '6px 10px',
                  marginLeft: 24, marginBottom: 2,
                }}>
                  <span style={{ fontSize: 10, color: '#9ca3af' }}>{formatTime(msg.timestamp)}</span>
                  <p style={{ marginTop: 2, color: '#1e3a5f', whiteSpace: 'pre-wrap' }}>{msg.content}</p>
                </div>
              ) : (
                <div style={{
                  background: '#1e1e2e', borderRadius: 8, padding: '6px 10px',
                  marginRight: 24, marginBottom: 2,
                }}>
                  <span style={{ fontSize: 10, color: '#6b7280' }}>{formatTime(msg.timestamp)}</span>
                  <p style={{ marginTop: 2, color: '#e0e0e0', whiteSpace: 'pre-wrap' }}>{msg.content}</p>
                </div>
              )}
            </div>
          ))}

          {/* 流式内容显示 */}
          {isStreaming && streamingContent && (
            <div style={{
              background: '#1e1e2e', borderRadius: 8, padding: '6px 10px',
              marginRight: 24, marginBottom: 2,
            }}>
              <span style={{ fontSize: 10, color: '#8b5cf6' }}>AI 思考中...</span>
              <p style={{ marginTop: 2, color: '#e0e0e0', whiteSpace: 'pre-wrap' }}>
                {streamingContent}
                <span style={{ animation: 'blink 1s infinite', color: '#8b5cf6' }}>▌</span>
              </p>
            </div>
          )}

          {/* 状态指示 */}
          {mode === 'planning' && !isStreaming && (
            <p style={{ color: useLLM ? '#8b5cf6' : '#6b7280', padding: 8 }}>
              {useLLM ? '🤖 LLM 思考中...' : '📋 生成计划中...'}
            </p>
          )}

          {/* 计划确认区 */}
          {mode === 'plan_ready' && currentPlan && (
            <div style={{ padding: '0 4px' }}>
              <PlanSummary plan={currentPlan} />
              <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                <button className="btn btn-primary" onClick={confirmPlan}
                  style={{ flex: 1, fontSize: 11, padding: '6px 12px' }}>
                  ✅ 确认执行
                </button>
                <button className="btn" onClick={cancelPlan}
                  style={{ fontSize: 11, padding: '6px 12px' }}>
                  ❌ 取消
                </button>
              </div>
            </div>
          )}

          {mode === 'executing' && <p style={{ color: '#3b82f6', padding: 8 }}>⏳ 执行中...</p>}
          {mode === 'done' && <p style={{ color: '#16a34a', padding: 8, fontSize: 13 }}>✅ 操作完成</p>}
          {mode === 'error' && (
            <div style={{ color: '#e03a3a', padding: 8 }}>
              <p>❌ {lastError || '执行失败'}</p>
              {useLLM && (
                <button className="btn" onClick={() => { togglePlanner(); parseAndPlan(); }}
                  style={{ marginTop: 6, width: '100%' }}>改用规则模式重试</button>
              )}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* 快捷操作 */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <button className="btn" style={{ flex: 1, fontSize: 11, padding: '4px 8px' }}
            onClick={() => { toggleExport(); }}>🎬 导出中心</button>
        </div>

        {/* 撤销 */}
        {canUndo && (
          <button className="btn" onClick={undoLast}
            style={{ marginBottom: 6, width: '100%', fontSize: 11 }}>↩️ 撤销最近操作</button>
        )}

        {/* 取消按钮 - 流式/规划中显示 */}
        {(isStreaming || mode === 'planning') && (
          <button className="btn" onClick={abortPlan}
            style={{ marginBottom: 6, width: '100%', fontSize: 11, color: '#e03a3a' }}>
            ⏹ 取消请求
          </button>
        )}

        {/* 输入区 */}
        <div className="ai-chat-input" style={{ display: 'flex', gap: 6 }}>
          <input
            type="text"
            value={userPrompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="输入指令，让 AI 帮你剪辑..."
            disabled={mode === 'planning' || mode === 'executing'}
            style={{ flex: 1 }}
          />
          <button
            className="btn btn-primary"
            onClick={handleSend}
            disabled={!userPrompt.trim() || mode === 'planning' || mode === 'executing'}
            style={{ minWidth: 56 }}
          >
            {mode === 'planning' ? '...' : '发送'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 添加CSS动画**

在项目的全局CSS文件（如 `App.css` 或 `index.css`）中添加：

```css
@keyframes blink {
  0%, 100% { opacity: 1; }
  50% { opacity: 0; }
}
```

- [ ] **Step 3: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 无类型错误

---

### Task 6: 端到端验证

- [ ] **Step 1: 启动开发环境**

Run: `cd app/frontend && npm run dev`
Expected: Electron窗口正常打开

- [ ] **Step 2: 测试规则模式对话**

1. 打开AI助手面板
2. 输入"导出剪映草稿"
3. 验证：用户消息显示为右对齐蓝色气泡
4. 验证：AI回复显示为左对齐深色气泡
5. 验证：显示"确认执行"和"取消"按钮

- [ ] **Step 3: 测试LLM流式模式**

1. 点击"切换LLM"按钮
2. 输入一个指令
3. 验证：流式内容逐字显示，有闪烁光标
4. 验证：完成后转为格式化的计划卡片
5. 验证：显示"取消请求"按钮

- [ ] **Step 4: 测试取消功能**

1. 在LLM模式下发送请求
2. 在流式过程中点击"取消请求"
3. 验证：请求停止，UI回到idle状态

- [ ] **Step 5: 测试多轮上下文**

1. 在LLM模式下连续发送2-3条相关指令
2. 验证：AI能引用之前的对话内容
3. 验证：消息列表正确滚动

---

### Task 7: 清理旧代码

- [ ] **Step 1: 删除旧的HistoryEntry接口**

从AIChatPanel.tsx中删除（如果还残留）：

```typescript
// 删除这4行
interface HistoryEntry {
  prompt: string;
  result: 'ok' | 'error';
  summary: string;
  time: string;
}
```

- [ ] **Step 2: 确认无残留引用**

Run: `cd app/frontend && grep -r "HistoryEntry" src/`
Expected: 无匹配结果

- [ ] **Step 3: 最终TypeScript编译检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 无类型错误

- [ ] **Step 4: 提交**

```bash
git add app/frontend/src/store/aiCommandStore.ts app/frontend/electron/main.ts app/frontend/electron/preload.ts app/core/command-system/llmPlannerProvider.ts app/frontend/src/components/AIChatPanel.tsx
git commit -m "feat(ai): add multi-turn conversation memory and streaming LLM response

- Add ChatMessage type and messages/streamingContent/isStreaming to aiCommandStore
- Add streaming IPC handler (llm:plan:stream) with SSE parsing in main.ts
- Expose onLlmChunk/onLlmDone/cancelLlmPlan in preload.ts
- Add planStream method to llmPlannerProvider with chunk callback
- Rewrite AIChatPanel with conversation bubbles, streaming display, cancel button
- Support abort via AbortController in main process
- Context window: last 5 turns sent to LLM
- Session-level memory (not persisted to project file)"
```
