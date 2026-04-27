import React from 'react';
import { useAiCommandStore } from '../store/aiCommandStore';
import { hasUndo } from '@core/command-system';

const QUICK_COMMANDS = [
  '选择包含"重点"的句子',
  '添加选中文本到时间线',
  '删除第 1 个片段',
  '清空时间线',
  '剪成 10 秒',
  '导出 MP4',
  '导出剪映草稿',
];

const CAPABILITIES = ['文本选择', '时间线编辑', '导出 MP4', '剪映草稿'];
const LIMITATIONS = ['自动剪辑', '滤镜', '转场', '多轨合成'];

export default function AIChatPanel() {
  const userPrompt = useAiCommandStore((s) => s.userPrompt);
  const setPrompt = useAiCommandStore((s) => s.setPrompt);
  const parseAndPlan = useAiCommandStore((s) => s.parseAndPlan);
  const mode = useAiCommandStore((s) => s.mode);
  const lastError = useAiCommandStore((s) => s.lastError);
  const undoLast = useAiCommandStore((s) => s.undoLast);

  const canUndo = hasUndo();

  const handleSend = () => { if (!userPrompt.trim()) return; parseAndPlan(); };

  const handleQuickCommand = (cmd: string) => { setPrompt(cmd); parseAndPlan(); };

  const handleKeyDown = (e: React.KeyboardEvent) => { if (e.key === 'Enter') handleSend(); };

  return (
    <div className="panel" id="panel-ai">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">AI 对话区</span>
          <span className="panel-subtitle">
            {useAiCommandStore.getState().useLLM ? 'LLM 模式' : '规则模式'}
          </span>
        </div>
      </div>
      <div className="panel-body ai-chat-body">
        <div style={{ flex: 1, width: '100%', overflowY: 'auto', fontSize: 12 }}>
          {mode === 'idle' && (
            <div style={{ color: '#6b7280', lineHeight: 1.6 }}>
              <p style={{ marginBottom: 8 }}>输入自然语言指令，AI 将生成操作计划供你确认。</p>
              <p style={{ fontWeight: 500, marginBottom: 4 }}>快捷指令：</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 12 }}>
                {QUICK_COMMANDS.map((c) => (
                  <button key={c} className="btn" style={{ fontSize: 11, padding: '2px 8px' }}
                    onClick={() => handleQuickCommand(c)}>{c}</button>
                ))}
              </div>
              <p style={{ fontWeight: 500, marginBottom: 2 }}>当前支持：</p>
              <p>{CAPABILITIES.join(' · ')}</p>
              <p style={{ fontWeight: 500, marginTop: 8, marginBottom: 2 }}>暂不支持：</p>
              <p>{LIMITATIONS.join(' · ')}</p>
            </div>
          )}
          {mode === 'planning' && (
            <p style={{ color: useAiCommandStore.getState().useLLM ? '#8b5cf6' : '#6b7280' }}>
              {useAiCommandStore.getState().useLLM ? 'LLM 思考中...' : '生成计划中...'}
            </p>
          )}
          {mode === 'executing' && <p style={{ color: '#3b82f6' }}>执行中...</p>}
          {mode === 'done' && <p style={{ color: '#16a34a' }}>✅ 操作完成</p>}
          {mode === 'error' && <p style={{ color: '#e03a3a' }}>❌ {lastError || '执行失败'}</p>}
          {mode === 'error' && useAiCommandStore.getState().useLLM && (
            <button className="btn" onClick={() => {
              useAiCommandStore.getState().togglePlanner();
              useAiCommandStore.getState().parseAndPlan();
            }} style={{ marginTop: 4, width: '100%' }}>改用规则模式重试</button>
          )}
        </div>
        <div className="ai-chat-input" style={{ marginTop: 8 }}>
          <input type="text" value={userPrompt} onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={handleKeyDown} placeholder="输入指令..."
            disabled={mode === 'planning' || mode === 'executing'} />
          <button className="btn btn-primary" onClick={handleSend}
            disabled={!userPrompt.trim() || mode === 'planning' || mode === 'executing'}>发送</button>
        </div>
        {canUndo && (
          <button className="btn" onClick={undoLast} style={{ marginTop: 4, width: '100%' }}>撤销最近一次操作</button>
        )}
      </div>
    </div>
  );
}
