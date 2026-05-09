import React, { useEffect, useRef, useState } from 'react';
import { useAiCommandStore } from '../store/aiCommandStore';
import { useUIStore } from '../store/uiStore';
import { hasUndo } from '@core/command-system';
import SceneDetectionDialog from './SceneDetectionDialog';
import StyleTransferDialog from './StyleTransferDialog';

const LLM_QUICK_COMMANDS = [
  { label: '📦 生成剪映草稿', cmd: '导出剪映草稿' },
  { label: '✂️ 关键词粗剪', cmd: '根据关键词"重点"生成粗剪' },
  { label: '📄 生成标题', cmd: '生成标题和摘要' },
];

interface QuickCmd { label: string; cmd: string; group: string; dialog?: 'scene' | 'style' }

const RULE_QUICK_COMMANDS: QuickCmd[] = [
  { group: '智能编辑', label: '剪气口', cmd: '去掉沉默和停顿' },
  { group: '智能编辑', label: '废话检测', cmd: '检测废话和口头禅' },
  { group: '智能编辑', label: '卡点对齐', cmd: '把视频片段卡点对齐到BGM' },
  { group: '智能编辑', label: '分镜检测', cmd: '', dialog: 'scene' },
  { group: '智能编辑', label: '风格模仿', cmd: '', dialog: 'style' },
  { group: '时间线', label: '清空', cmd: '清空时间线' },
  { group: '时间线', label: '删除片段', cmd: '删除第1个片段' },
  { group: '时间线', label: '剪成60秒', cmd: '剪成60秒' },
  { group: '导出', label: '导出MP4', cmd: '导出视频' },
  { group: '导出', label: '导出剪映草稿', cmd: '导出剪映草稿' },
];

const LLM_CAPABILITIES = ['素材导入', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LLM_LIMITATIONS = ['自动高光', '滤镜转场', '多轨合成'];
const RULE_CAPABILITIES = ['关键词粗剪', '废话检测', '节拍同步', '高光提取', '导出'];
const RULE_LIMITATIONS = ['自然语言理解', '多步推理', '上下文记忆'];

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

function CopyableCard({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <div
      onClick={handleCopy}
      title="点击复制"
      style={{
        cursor: 'pointer', padding: '5px 10px', borderRadius: 6, marginTop: 4,
        background: copied ? '#dcfce7' : '#fff', border: `1px solid ${copied ? '#86efac' : '#e5e7eb'}`,
        fontSize: 12, color: copied ? '#166534' : '#374151',
        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6,
        transition: 'all 0.15s ease',
      }}
    >
      <span style={{ flex: 1 }}>{text}</span>
      <span style={{ fontSize: 10, color: copied ? '#16a34a' : '#9ca3af', flexShrink: 0 }}>
        {copied ? '✓ 已复制' : '📋 复制'}
      </span>
    </div>
  );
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
        <div style={{ marginTop: 8 }}>
          <p style={{ fontSize: 11, color: '#92400e', fontWeight: 600, marginBottom: 2 }}>💡 标题建议（点击复制）:</p>
          {plan.generatedText.titles.map((t: string, i: number) => (
            <CopyableCard key={i} text={t} label="标题" />
          ))}
        </div>
      )}
      {plan.generatedText?.coverCopy && plan.generatedText.coverCopy.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <p style={{ fontSize: 11, color: '#92400e', fontWeight: 600, marginBottom: 2 }}>🖼 封面文案（点击复制）:</p>
          {plan.generatedText.coverCopy.map((c: string, i: number) => (
            <CopyableCard key={i} text={c} label="封面文案" />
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
  const [showDialog, setShowDialog] = useState<'scene' | 'style' | null>(null);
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
              {useLLM ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 14 }}>
                  {LLM_QUICK_COMMANDS.map((c) => (
                    <button key={c.label} className="btn" style={{ fontSize: 11, padding: '3px 10px' }}
                      onClick={() => handleQuickCommand(c.cmd)}>{c.label}</button>
                  ))}
                </div>
              ) : (
                <div style={{ marginBottom: 14 }}>
                  {(() => {
                    const groups: Record<string, QuickCmd[]> = {};
                    for (const c of RULE_QUICK_COMMANDS) {
                      (groups[c.group] ??= []).push(c);
                    }
                    return Object.entries(groups).map(([group, cmds]) => (
                      <div key={group} style={{ marginBottom: 6 }}>
                        <span style={{ fontSize: 10, color: '#9ca3af', marginRight: 6 }}>{group}</span>
                        {cmds.map((c) => (
                          <button key={c.label} className="btn"
                            style={{ fontSize: 11, padding: '2px 8px', marginRight: 3, marginBottom: 3 }}
                            onClick={() => c.dialog ? setShowDialog(c.dialog) : handleQuickCommand(c.cmd)}>{c.label}</button>
                        ))}
                      </div>
                    ));
                  })()}
                </div>
              )}
              {useLLM && recentCommands.length > 0 && (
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
              <p style={{ marginBottom: 8 }}>{(useLLM ? LLM_CAPABILITIES : RULE_CAPABILITIES).join(' · ')}</p>
              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>暂不支持</p>
              <p>{(useLLM ? LLM_LIMITATIONS : RULE_LIMITATIONS).join(' · ')}</p>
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

          {((mode === 'plan_ready') || (mode === 'idle' && currentPlan?.status === 'needs_clarification')) && currentPlan && (
            <div style={{ padding: '0 4px' }}>
              <PlanSummary plan={currentPlan} />
              {currentPlan.status === 'needs_clarification' ? (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontSize: 11, color: '#92400e', marginBottom: 6 }}>
                    💡 AI 需要明确信息才能继续。请在输入框中补充说明后重试。
                  </p>
                  {currentPlan.clarificationMessage && (
                    <p style={{ fontSize: 10, color: '#78716c', whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'auto' }}>
                      {currentPlan.clarificationMessage.length > 300 ? currentPlan.clarificationMessage.slice(0, 300) + '...' : currentPlan.clarificationMessage}
                    </p>
                  )}
                  <button className="btn" onClick={cancelPlan}
                    style={{ fontSize: 11, padding: '6px 12px', marginTop: 8 }}>
                    ❌ 关闭
                  </button>
                </div>
              ) : currentPlan.commands?.length > 0 ? (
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
              ) : (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontSize: 11, color: '#92400e', marginBottom: 4 }}>此计划无可用操作</p>
                  <button className="btn" onClick={cancelPlan}
                    style={{ fontSize: 11, padding: '6px 12px' }}>
                    ❌ 关闭
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === 'executing' && <p style={{ color: '#3b82f6', padding: 8 }}>⏳ 执行中...</p>}
          {mode === 'done' && <p style={{ color: '#16a34a', padding: 8, fontSize: 13 }}>✅ 操作完成</p>}
          {mode === 'error' && (
            <div style={{
              background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8,
              padding: '10px 12px', margin: '4px 0',
            }}>
              <p style={{ color: '#dc2626', fontWeight: 600, fontSize: 12, marginBottom: 4 }}>❌ 执行遇到问题</p>
              <p style={{ color: '#7f1d1d', fontSize: 11, marginBottom: 8, whiteSpace: 'pre-wrap' }}>
                {lastError
                  ? (lastError.length > 200 ? lastError.slice(0, 200) + '...' : lastError)
                  : '未知错误，请重试'}
              </p>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  style={{ fontSize: 11, padding: '4px 10px', flex: 1 }}
                  onClick={() => parseAndPlan()}
                >🔄 重试</button>
                {useLLM && (
                  <button
                    className="btn"
                    style={{ fontSize: 11, padding: '4px 10px', flex: 1 }}
                    onClick={() => { togglePlanner(); parseAndPlan(); }}
                  >🔧 切换规则模式重试</button>
                )}
              </div>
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

        {mode === 'idle' && messages.length > 0 && useLLM && recentCommands.length > 0 && (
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
      {showDialog === 'scene' && (
        <SceneDetectionDialog onClose={() => setShowDialog(null)} />
      )}
      {showDialog === 'style' && (
        <StyleTransferDialog onClose={() => setShowDialog(null)} />
      )}
    </div>
  );
}
