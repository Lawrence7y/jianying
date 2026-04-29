import React, { useEffect, useRef, useState } from 'react';
import { useAiCommandStore } from '../store/aiCommandStore';
import { useUIStore } from '../store/uiStore';
import { hasUndo } from '@core/command-system';

const QUICK_COMMANDS = [
  { label: '📦 生成剪映草稿', cmd: '导出剪映草稿' },
  { label: '✂️ 关键词粗剪', cmd: '根据关键词"重点"生成粗剪' },
  { label: '📄 生成标题', cmd: '生成标题和摘要' },
];

const CAPABILITIES = ['素材导入', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LIMITATIONS = ['自动高光', '滤镜转场', '多轨合成'];

// Phase 2: dangerous工具列表
const DANGEROUS_TOOLS = new Set([
  'timeline.deleteClips',
  'export.jianyingDraft',
  'export.video',
  'export.audio',
  'export.createJob',
  'smart.removeSilence',
  'smart.removeFillerWords',
]);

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
    </div>
  );
}

// Phase 2: Tool Call卡片组件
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

// Phase 2: Agent执行历史面板
function AgentHistoryPanel({ history }: { history: import('../store/aiCommandStore').AgentRound[] }) {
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
  const recentCommands = useAiCommandStore((s) => s.recentCommands);
  const agentLoopHistory = useAiCommandStore((s) => s.agentLoopHistory);
  const agentLoopActive = useAiCommandStore((s) => s.agentLoopActive);
  const agentLoopRound = useAiCommandStore((s) => s.agentLoopRound);
  const toggleExport = useUIStore((s) => s.toggleExport);

  const [llmModelLabel, setLlmModelLabel] = useState('gpt-4o');
  const canUndo = hasUndo();
  const messagesEndRef = useRef<HTMLDivElement>(null);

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
        <div style={{ flex: 1, width: '100%', overflowY: 'auto', fontSize: 12, lineHeight: 1.6 }}>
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
              {recentCommands.length > 0 && (
                <>
                  <p style={{ fontWeight: 600, marginBottom: 6, marginTop: 14, fontSize: 11, color: '#9ca3af' }}>
                    最近使用
                  </p>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 14 }}>
                    {recentCommands.map((cmd, i) => (
                      <button
                        key={i}
                        className="btn"
                        style={{ fontSize: 11, padding: '3px 10px', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                        onClick={() => handleQuickCommand(cmd)}
                        title={cmd}
                      >
                        {cmd.length > 20 ? cmd.slice(0, 20) + '...' : cmd}
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>能力</p>
              <p style={{ marginBottom: 8 }}>{CAPABILITIES.join(' · ')}</p>
              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>暂不支持</p>
              <p>{LIMITATIONS.join(' · ')}</p>
            </div>
          )}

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

          {messages.some((m) => m.role === 'assistant') && agentLoopHistory.length > 0 && (
            <AgentHistoryPanel history={agentLoopHistory} />
          )}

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

          {mode === 'planning' && !isStreaming && (
            <p style={{ color: useLLM ? '#8b5cf6' : '#6b7280', padding: 8 }}>
              {useLLM ? '🤖 LLM 思考中...' : '📋 生成计划中...'}
            </p>
          )}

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

        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <button className="btn" style={{ flex: 1, fontSize: 11, padding: '4px 8px' }}
            onClick={() => { toggleExport(); }}>🎬 导出中心</button>
        </div>

        {canUndo && (
          <button className="btn" onClick={undoLast}
            style={{ marginBottom: 6, width: '100%', fontSize: 11 }}>↩️ 撤销最近操作</button>
        )}

        {(isStreaming || mode === 'planning') && (
          <button className="btn" onClick={abortPlan}
            style={{ marginBottom: 6, width: '100%', fontSize: 11, color: '#e03a3a' }}>
            ⏹ 取消请求
          </button>
        )}

        {mode === 'idle' && messages.length > 0 && recentCommands.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6, padding: '0 4px' }}>
            <span style={{ fontSize: 11, color: '#9ca3af', marginRight: 4 }}>最近:</span>
            {recentCommands.slice(0, 5).map((cmd, i) => (
              <button key={i} className="btn" style={{ fontSize: 10, padding: '2px 8px' }}
                onClick={() => handleQuickCommand(cmd)} title={cmd}>
                {cmd.length > 15 ? cmd.slice(0, 15) + '...' : cmd}
              </button>
            ))}
          </div>
        )}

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
