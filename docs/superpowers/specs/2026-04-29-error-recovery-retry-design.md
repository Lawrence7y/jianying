# Phase 3: 错误恢复 + 自动重试设计文档

> **目标:** 增强Agent循环的错误恢复能力，让LLM根据错误信息决策重试策略。

## 背景

Phase 2实现了基本的Agent循环，但错误处理较简单：
- Tool Call失败后，只是记录错误并继续下一轮
- LLM收到错误反馈后，没有明确的重试指示
- 没有重试次数追踪

Phase 3需要增强错误恢复能力，让LLM能够根据错误类型决策是否重试。

## 设计目标

1. **LLM决策重试策略**：Tool Call失败后，将错误反馈给LLM，让LLM决定是否重试或调整策略
2. **重试次数限制**：每个Tool Call最多重试2次
3. **固定1秒间隔**：重试之间等待1秒
4. **重试信息展示**：UI显示重试次数和状态

## 数据结构扩展

### AgentRound接口扩展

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

## 反馈消息增强

### 成功反馈
```
Tool 执行结果：
- 工具: timeline.deleteClips
- 状态: 成功
- 数据: {"deletedCount": 1}
- 当前时间线: 3个片段，总时长45.2s

请继续执行下一个操作，或回复【COMPLETE】结束。
```

### 失败反馈（可重试）
```
Tool 执行结果：
- 工具: timeline.deleteClips
- 状态: 失败
- 错误: Clip "clip_3" not found
- 已重试: 0/2 次

你可以选择：
1. 重试相同操作（输出相同的Tool Call）
2. 调整参数后重试（输出修改后的Tool Call）
3. 放弃此操作，执行其他操作
4. 输出【COMPLETE】结束任务
```

### 失败反馈（达到最大重试次数）
```
Tool 执行结果：
- 工具: timeline.deleteClips
- 状态: 失败
- 错误: Clip "clip_3" not found
- 已重试: 2/2 次

已达到最大重试次数，无法继续重试此操作。
你可以选择：
1. 放弃此操作，执行其他操作
2. 输出【COMPLETE】结束任务
```

## 重试检测逻辑

通过 `tool + parameters` 组合判断是否是重试：

```typescript
const currentToolCallKey = `${toolCall.tool}:${JSON.stringify(toolCall.parameters)}`;
const lastRetryCount = get().agentLoopHistory
  .filter(r => `${r.toolCall.tool}:${JSON.stringify(r.toolCall.parameters)}` === currentToolCallKey)
  .reduce((max, r) => Math.max(max, r.retryCount || 0), 0);

const newRetryCount = result.success ? 0 : lastRetryCount + 1;
```

## 文件改动

| 文件 | 改动内容 |
|------|---------|
| `app/frontend/src/store/aiCommandStore.ts` | 扩展AgentRound接口，修改buildFeedbackMessage，追踪重试次数 |
| `app/frontend/src/components/AIChatPanel.tsx` | ToolCallCard显示重试信息 |

## 安全考虑

1. **重试次数限制**：最多2次，防止无限循环
2. **总轮数限制**：仍然受agentLoopMaxRounds（5轮）限制
3. **用户中断**：用户可随时中断Agent循环
4. **相同Tool Call检测**：通过tool+parameters组合判断是否是重试

## 不在Phase 3范围

- 自动重试（不经过LLM决策）
- 指数退避策略
- 并行执行多个Tool Call
- 错误分类（可重试 vs 不可重试）

## 测试策略

1. **单元测试**：重试次数追踪、反馈消息生成
2. **集成测试**：完整的错误恢复流程
3. **UI测试**：重试信息展示

## 回滚方案

如果出现问题：
1. 通过feature flag关闭重试功能
2. 回退到Phase 2的简单错误处理
