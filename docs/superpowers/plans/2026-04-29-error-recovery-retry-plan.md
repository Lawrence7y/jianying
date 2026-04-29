# Phase 3: 错误恢复 + 自动重试实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking。

**Goal:** 增强Agent循环的错误恢复能力，让LLM根据错误信息决策重试策略。

**Architecture:** 扩展AgentRound接口追踪重试次数，修改buildFeedbackMessage提供重试指示，修改Agent循环逻辑追踪重试状态，UI展示重试信息。

**Tech Stack:** TypeScript, Zustand, React

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/frontend/src/store/aiCommandStore.ts` | AgentRound接口扩展，buildFeedbackMessage修改，重试次数追踪 | 修改 |
| `app/frontend/src/components/AIChatPanel.tsx` | ToolCallCard显示重试信息 | 修改 |

---

## Task 1: 扩展AgentRound接口

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/store/aiCommandStore.ts`，找到 `AgentRound` 接口定义。

- [ ] **Step 2: 扩展AgentRound接口**

在 `AgentRound` 接口中添加 `retryCount` 和 `isRetry` 字段：

```typescript
export interface AgentRound {
  round: number;
  thought: string;
  toolCall: { tool: string; parameters: Record<string, any> };
  result: { success: boolean; data?: any; error?: string };
  timestamp: string;
  retryCount?: number;      // 本次Tool Call已重试次数
  isRetry?: boolean;        // 是否是重试执行
}
```

- [ ] **Step 3: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent): extend AgentRound interface with retry tracking"
```

---

## Task 2: 修改buildFeedbackMessage函数

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/store/aiCommandStore.ts`，找到 `buildFeedbackMessage` 函数。

- [ ] **Step 2: 修改buildFeedbackMessage函数**

将现有的 `buildFeedbackMessage` 函数替换为以下版本：

```typescript
// Phase 2: 构建Agent循环反馈消息（Phase 3: 增强重试指示）
function buildFeedbackMessage(
  toolName: string, 
  result: { success: boolean; data?: any; error?: string },
  retryCount: number = 0,
  maxRetries: number = 2
): string {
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
    feedback += `- 已重试: ${retryCount}/${maxRetries} 次\n`;
    
    if (retryCount < maxRetries) {
      feedback += `\n你可以选择：\n`;
      feedback += `1. 重试相同操作（输出相同的Tool Call）\n`;
      feedback += `2. 调整参数后重试（输出修改后的Tool Call）\n`;
      feedback += `3. 放弃此操作，执行其他操作\n`;
      feedback += `4. 输出【COMPLETE】结束任务\n`;
    } else {
      feedback += `\n已达到最大重试次数，无法继续重试此操作。\n`;
      feedback += `你可以选择：\n`;
      feedback += `1. 放弃此操作，执行其他操作\n`;
      feedback += `2. 输出【COMPLETE】结束任务\n`;
    }
  }
  
  if (result.success) {
    feedback += `- 当前时间线: ${clipCount}个片段，总时长${duration.toFixed(1)}s\n`;
    feedback += `\n请继续执行下一个操作，或回复【COMPLETE】结束。`;
  }

  return feedback;
}
```

- [ ] **Step 3: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent): enhance buildFeedbackMessage with retry instructions"
```

---

## Task 3: 修改Agent循环逻辑追踪重试次数

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/store/aiCommandStore.ts`，找到Agent循环执行逻辑（大约在554-650行）。

- [ ] **Step 2: 修改Agent循环逻辑**

找到以下代码块（在 `const result = await agentBridge.execute(toolCall);` 之后）：

```typescript
const round: AgentRound = {
  round: agentLoopRound + 1,
  thought: currentPlan.summary,
  toolCall: toolCall,
  result: result,
  timestamp: new Date().toISOString(),
};
get().addAgentRound(round);
```

替换为：

```typescript
// Phase 3: 追踪重试次数
const currentToolCallKey = `${toolCall.tool}:${JSON.stringify(toolCall.parameters)}`;
const lastRetryCount = get().agentLoopHistory
  .filter(r => `${r.toolCall.tool}:${JSON.stringify(r.toolCall.parameters)}` === currentToolCallKey)
  .reduce((max, r) => Math.max(max, r.retryCount || 0), 0);

const newRetryCount = result.success ? 0 : lastRetryCount + 1;

const round: AgentRound = {
  round: agentLoopRound + 1,
  thought: currentPlan.summary,
  toolCall: toolCall,
  result: result,
  timestamp: new Date().toISOString(),
  retryCount: newRetryCount,
  isRetry: newRetryCount > 0,
};
get().addAgentRound(round);
```

- [ ] **Step 3: 修改buildFeedbackMessage调用**

找到 `buildFeedbackMessage` 的调用：

```typescript
const feedbackMsg = buildFeedbackMessage(toolCall.tool, result);
```

替换为：

```typescript
const feedbackMsg = buildFeedbackMessage(toolCall.tool, result, newRetryCount);
```

- [ ] **Step 4: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add app/frontend/src/store/aiCommandStore.ts
git commit -m "feat(agent): track retry count in agent loop"
```

---

## Task 4: UI展示重试信息

**Files:**
- Modify: `app/frontend/src/components/AIChatPanel.tsx`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/components/AIChatPanel.tsx`，找到 `ToolCallCard` 组件。

- [ ] **Step 2: 修改ToolCallCard组件**

在 `ToolCallCard` 组件中，在现有的 `<div style={{ fontSize: '11px', color: '#999', marginTop: '4px' }}>` 之前，添加重试信息展示：

```typescript
{round.isRetry && (
  <div style={{ fontSize: '11px', color: '#f59e0b', marginTop: '4px' }}>
    重试第 {round.retryCount} 次
  </div>
)}
```

完整的ToolCallCard组件应该是：

```typescript
function ToolCallCard({ round }: { round: import('../store/aiCommandStore').AgentRound }) {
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
      
      {round.isRetry && (
        <div style={{ fontSize: '11px', color: '#f59e0b', marginTop: '4px' }}>
          重试第 {round.retryCount} 次
        </div>
      )}
      
      <div style={{ fontSize: '11px', color: '#999', marginTop: '4px' }}>
        第 {round.round} 轮 · {new Date(round.timestamp).toLocaleTimeString()}
      </div>
    </div>
  );
}
```

- [ ] **Step 3: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
git add app/frontend/src/components/AIChatPanel.tsx
git commit -m "feat(ui): display retry information in ToolCallCard"
```

---

## Task 5: 集成测试

**Files:**
- No file changes

- [ ] **Step 1: 完整类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: 测试重试逻辑**

在浏览器中执行以下测试：

1. **测试1：成功执行**
   - 输入"获取时间线信息"
   - 验证：Tool Call成功，retryCount为0，isRetry为false

2. **测试2：失败后重试**
   - 输入"删除不存在的片段xyz"
   - 验证：第一次失败，retryCount为1，isRetry为true
   - LLM应该收到重试指示并决策是否重试

3. **测试3：达到最大重试次数**
   - 连续重试相同失败操作
   - 验证：达到2次后，反馈消息显示"已达到最大重试次数"

4. **测试4：UI展示**
   - 验证：重试信息正确显示在ToolCallCard中

- [ ] **Step 3: 最终Commit**

```bash
git add -A
git commit -m "feat(phase3): complete error recovery with retry tracking"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| AgentRound接口扩展 | Task 1 ✅ |
| 反馈消息增强（重试指示） | Task 2 ✅ |
| 重试次数追踪 | Task 3 ✅ |
| UI展示重试信息 | Task 4 ✅ |
| 集成测试 | Task 5 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- ✅ 无TBD/TODO占位符
- ✅ 所有步骤包含完整代码
- ✅ 文件路径精确
- ✅ 类型检查命令和预期输出明确

### 3. 类型一致性

- `AgentRound` 接口在Task 1扩展，在Task 4使用
- `buildFeedbackMessage` 函数在Task 2修改，在Task 3调用
- `retryCount` 和 `isRetry` 字段在Task 1定义，在Task 3设置，在Task 4展示

---

## 预估工作量

- Task 1: 5分钟（接口扩展）
- Task 2: 10分钟（反馈消息修改）
- Task 3: 15分钟（重试逻辑修改）
- Task 4: 10分钟（UI展示）
- Task 5: 10分钟（集成测试）
- **总计：约50分钟**
