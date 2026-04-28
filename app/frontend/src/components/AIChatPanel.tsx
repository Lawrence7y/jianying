import React, { useState } from 'react';
import { useAiCommandStore } from '../store/aiCommandStore';
import { useSettingsStore } from '../store/settingsStore';
import { useUIStore } from '../store/uiStore';
import { hasUndo } from '@core/command-system';

const QUICK_COMMANDS = [
  { label: '📦 生成剪映草稿', cmd: '使用全部素材生成剪映草稿并导出' },
  { label: '✂️ 关键词粗剪', cmd: '根据关键词"重点"生成粗剪' },
  { label: '🎬 导出草稿', cmd: '导出剪映草稿' },
  { label: '📄 生成标题', cmd: '生成标题和摘要' },
];

const CAPABILITIES = ['素材导入', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LIMITATIONS = ['自动高光', '滤镜转场', '多轨合成'];

interface HistoryEntry {
  prompt: string;
  result: 'ok' | 'error';
  summary: string;
  time: string;
}

export default function AIChatPanel() {
  const userPrompt = useAiCommandStore((s) => s.userPrompt);
  const setPrompt = useAiCommandStore((s) => s.setPrompt);
  const parseAndPlan = useAiCommandStore((s) => s.parseAndPlan);
  const mode = useAiCommandStore((s) => s.mode);
  const lastError = useAiCommandStore((s) => s.lastError);
  const undoLast = useAiCommandStore((s) => s.undoLast);
  const useLLM = useAiCommandStore((s) => s.useLLM);
  const togglePlanner = useAiCommandStore((s) => s.togglePlanner);
  const currentPlan = useAiCommandStore((s) => s.currentPlan);
  const toggleExport = useUIStore((s) => s.toggleExport);
  const setCurrentView = useUIStore((s) => s.setCurrentView);

  const integration = useSettingsStore((s) => s.integration);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const canUndo = hasUndo();

  const handleSend = () => {
    if (!userPrompt.trim() || mode === 'planning' || mode === 'executing') return;
    setHistory(prev => [...prev, {
      prompt: userPrompt,
      result: 'ok' as const,
      summary: '计划已生成',
      time: new Date().toLocaleTimeString(),
    }].slice(-20));
    parseAndPlan();
  };

  const handleQuickCommand = (cmd: string) => {
    setPrompt(cmd);
    // Defer sending so React updates prompt first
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
            {useLLM ? `LLM · ${integration.llmModel || 'gpt-4o'}` : '规则模式'}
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
        {/* Conversation Area */}
        <div style={{ flex: 1, width: '100%', overflowY: 'auto', fontSize: 12, lineHeight: 1.6 }}>
          {/* Welcome / Idle */}
          {mode === 'idle' && history.length === 0 && (
            <div style={{ color: '#6b7280' }}>
              <p style={{ marginBottom: 10, fontSize: 13 }}>
                👋 输入指令让 AI 帮你处理素材
              </p>

              <p style={{ fontWeight: 600, marginBottom: 6, fontSize: 11, color: '#9ca3af' }}>
                快捷操作
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 14 }}>
                {QUICK_COMMANDS.map((c) => (
                  <button
                    key={c.label}
                    className="btn"
                    style={{ fontSize: 11, padding: '3px 10px' }}
                    onClick={() => handleQuickCommand(c.cmd)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>
                能力
              </p>
              <p style={{ marginBottom: 8 }}>{CAPABILITIES.join(' · ')}</p>

              <p style={{ fontWeight: 600, marginBottom: 4, fontSize: 11, color: '#9ca3af' }}>
                暂不支持
              </p>
              <p>{LIMITATIONS.join(' · ')}</p>
            </div>
          )}

          {/* Conversation History */}
          {history.map((entry, i) => (
            <div key={i} style={{ marginBottom: 10 }}>
              <div style={{
                background: '#f0f4ff', borderRadius: 8, padding: '6px 10px',
                marginBottom: 4, marginLeft: 8,
              }}>
                <span style={{ fontSize: 10, color: '#9ca3af' }}>{entry.time}</span>
                <p style={{ marginTop: 2, color: '#1e3a5f' }}>{entry.prompt}</p>
              </div>
              <div style={{ fontSize: 11, color: entry.result === 'ok' ? '#16a34a' : '#e03a3a', paddingLeft: 12 }}>
                {entry.summary}
              </div>
            </div>
          ))}

          {/* Status */}
          {mode === 'planning' && (
            <p style={{ color: useLLM ? '#8b5cf6' : '#6b7280', padding: 8 }}>
              {useLLM ? '🤖 LLM 思考中...' : '📋 生成计划中...'}
            </p>
          )}
          {mode === 'plan_ready' && currentPlan && (
            <div style={{
              background: '#fefce8', borderRadius: 8, padding: '8px 12px',
              border: '1px solid #fde68a', marginBottom: 8,
            }}>
              <p style={{ fontWeight: 600, fontSize: 12, color: '#92400e', marginBottom: 4 }}>
                📋 {currentPlan.summary}
              </p>
              {currentPlan.warnings.map((w, i) => (
                <p key={i} style={{ fontSize: 11, color: '#b45309' }}>⚠️ {w}</p>
              ))}
              {currentPlan.requiresDoubleConfirm && (
                <p style={{ fontSize: 11, color: '#e03a3a', marginTop: 4 }}>🔴 此操作需二次确认</p>
              )}
            </div>
          )}
          {mode === 'executing' && <p style={{ color: '#3b82f6', padding: 8 }}>⏳ 执行中...</p>}
          {mode === 'done' && <p style={{ color: '#16a34a', padding: 8, fontSize: 13 }}>✅ 操作完成</p>}
          {mode === 'error' && (
            <div style={{ color: '#e03a3a', padding: 8 }}>
              <p>❌ {lastError || '执行失败'}</p>
              {useLLM && (
                <button className="btn" onClick={() => {
                  togglePlanner();
                  parseAndPlan();
                }} style={{ marginTop: 6, width: '100%' }}>
                  改用规则模式重试
                </button>
              )}
            </div>
          )}
        </div>

        {/* Quick Actions */}
        <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
          <button
            className="btn btn-primary"
            style={{ flex: 1, fontSize: 11, padding: '4px 8px' }}
            onClick={() => {
              const prompt = '导出剪映草稿';
              setPrompt(prompt);
              setTimeout(() => {
                const store = useAiCommandStore.getState();
                if (store.userPrompt === prompt && store.mode === 'idle') store.parseAndPlan();
              }, 50);
            }}
          >
            🎬 导出到剪映
          </button>
          <button
            className="btn"
            style={{ fontSize: 11, padding: '4px 8px' }}
            onClick={() => { toggleExport(); }}
          >
            ⚙️ 导出中心
          </button>
        </div>

        {/* Undo */}
        {canUndo && (
          <button className="btn" onClick={undoLast} style={{ marginBottom: 6, width: '100%', fontSize: 11 }}>
            ↩️ 撤销最近操作
          </button>
        )}

        {/* Input Area */}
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
