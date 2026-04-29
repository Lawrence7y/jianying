import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import { useAiCommandStore } from '../../store/aiCommandStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';
import ApiKeyDialog from './ApiKeyDialog';
import { DEFAULT_RUNTIME_LLM, LLM_PROVIDER_CONFIGS, normalizeRuntimeLlm, syncLlmSettings, type RuntimeLlmSettings } from '../../utils/llmSettings';

const DEFAULT_AI = {
  defaultModel: 'gpt-4o',
  autoRoughCut: true,
  highlightSensitivity: 0.7,
  fillerRemoval: 'moderate',
  summaryLength: 'medium',
  textSelectionMode: 'sentence',
  titleGeneration: true,
  coverGeneration: false,
  contextMemory: true,
  confirmationMode: 'smart',
};

export default function AiSettingsPage() {
  const store = useSettingsStore();
  const [ai, setAi] = useState(store.ai);
  const [hasChanges, setHasChanges] = useState(false);

  const useLLM = useAiCommandStore((s) => s.useLLM);
  const togglePlanner = useAiCommandStore((s) => s.togglePlanner);

  const [llm, setLlm] = useState<RuntimeLlmSettings>(DEFAULT_RUNTIME_LLM);
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [hasStoredKey, setHasStoredKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    setAi(store.ai);
  }, [store.ai]);

  useEffect(() => {
    window.electronAPI?.loadSettings?.().then((s: any) => {
      const normalized = normalizeRuntimeLlm(s?.llm, s?.integration);
      setLlm(normalized);
      setHasStoredKey(Boolean(s?.llm && s.llm.hasApiKey));
    });
  }, []);

  const updateAi = (patch: Partial<typeof ai>) => {
    setAi((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const saveApiKey = async (newKey: string) => {
    const api = window.electronAPI;
    if (!api) return;
    setApiKeySaving(true);
    try {
      await api.saveApiKey(newKey);
      setHasStoredKey(true);
      setApiKeyDialogOpen(false);
    } finally {
      setApiKeySaving(false);
    }
  };

  const handleSave = () => {
    useSettingsStore.setState((state) => ({
      ai,
      integration: {
        ...state.integration,
        llmBaseUrl: llm.baseUrl,
        llmModel: llm.model,
        llmJsonMode: llm.supportsJsonMode,
      },
    }));
    (async () => {
      const api = window.electronAPI;
      if (api) {
        await store.saveGlobalSettings();
        const existing = (await api.loadSettings()) as any;
        await api.saveSettings(syncLlmSettings(existing, { ...llm }));
      }
    })();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setAi(store.ai);
    setHasChanges(false);
    window.electronAPI?.loadSettings?.().then((s: any) => {
      const normalized = normalizeRuntimeLlm(s?.llm, s?.integration);
      setLlm(normalized);
      setHasStoredKey(Boolean(s?.llm && s.llm.hasApiKey));
    });
  };

  const handleReset = () => {
    setAi(DEFAULT_AI);
    const config = LLM_PROVIDER_CONFIGS[llm.provider] ?? LLM_PROVIDER_CONFIGS.openai;
    setLlm({
      provider: llm.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      timeout: DEFAULT_RUNTIME_LLM.timeout,
      temperature: DEFAULT_RUNTIME_LLM.temperature,
      maxTokens: config.maxTokens ?? DEFAULT_RUNTIME_LLM.maxTokens,
      supportsJsonMode: config.supportsJsonMode,
    });
    setHasChanges(true);
  };

  const handleTestConnection = async () => {
    setTesting(true);
    const api = window.electronAPI;
    if (!api) return;
    const existing = (await api.loadSettings()) as any;
    await api.saveSettings(syncLlmSettings(existing, { ...llm }));

    const result = await api.testLLMConnection();
    setTestResult({
      success: result.success,
      message: result.success ? `连接成功 (${result.modelCount} 个模型)` : result.error,
    });
    setTesting(false);
  };

  return (
    <SettingsPageLayout title="AI 设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '12px 0 8px' }}>AI 功能设置</div>
      <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: 12 }}>
        以下为预览偏好：当前主要用于记录你的剪辑倾向，后续版本逐步接入实际 planner；不会直接自动执行粗剪、高光删除或封面生成。
      </div>

      <SettingsRow label="默认模型" status="stored_only">
        <select className="input" value={ai.defaultModel} onChange={(e) => updateAi({ defaultModel: e.target.value })}>
          <option value="gpt-4o">GPT-4o</option>
          <option value="gpt-4o-mini">GPT-4o Mini</option>
          <option value="claude-3-5-sonnet">Claude 3.5 Sonnet</option>
          <option value="deepseek-chat">DeepSeek Chat</option>
        </select>
      </SettingsRow>

      <SettingsRow label="自动粗剪" status="stored_only">
        <Toggle checked={ai.autoRoughCut} onChange={(v) => updateAi({ autoRoughCut: v })} />
      </SettingsRow>

      <SettingsRow label="高光识别灵敏度" status="stored_only">
        <input
          className="input"
          type="range"
          min={0}
          max={1}
          step={0.1}
          value={ai.highlightSensitivity}
          onChange={(e) => updateAi({ highlightSensitivity: Number(e.target.value) })}
          style={{ width: 120 }}
        />
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', minWidth: 32 }}>{Math.round(ai.highlightSensitivity * 100)}%</span>
      </SettingsRow>

      <SettingsRow label="废话/停顿删除" status="stored_only">
        <select className="input" value={ai.fillerRemoval} onChange={(e) => updateAi({ fillerRemoval: e.target.value })}>
          <option value="none">不删除</option>
          <option value="mild">轻度</option>
          <option value="moderate">中度</option>
          <option value="aggressive">激进</option>
        </select>
      </SettingsRow>

      <SettingsRow label="摘要长度偏好" status="stored_only">
        <select className="input" value={ai.summaryLength} onChange={(e) => updateAi({ summaryLength: e.target.value })}>
          <option value="short">简短</option>
          <option value="medium">中等</option>
          <option value="long">详细</option>
        </select>
      </SettingsRow>

      <SettingsRow label="文本选片模式" status="stored_only">
        <select className="input" value={ai.textSelectionMode} onChange={(e) => updateAi({ textSelectionMode: e.target.value })}>
          <option value="word">词级</option>
          <option value="sentence">句级</option>
          <option value="paragraph">段落级</option>
        </select>
      </SettingsRow>

      <SettingsRow label="标题生成" status="stored_only">
        <Toggle checked={ai.titleGeneration} onChange={(v) => updateAi({ titleGeneration: v })} />
      </SettingsRow>

      <SettingsRow label="封面文案生成" status="stored_only">
        <Toggle checked={ai.coverGeneration} onChange={(v) => updateAi({ coverGeneration: v })} />
      </SettingsRow>

      <SettingsRow label="多轮对话上下文记忆" status="stored_only">
        <Toggle checked={ai.contextMemory} onChange={(v) => updateAi({ contextMemory: v })} />
      </SettingsRow>

      <SettingsRow label="AI 结果确认模式" status="stored_only">
        <select className="input" value={ai.confirmationMode} onChange={(e) => updateAi({ confirmationMode: e.target.value })}>
          <option value="always">始终确认</option>
          <option value="smart">智能确认</option>
        </select>
      </SettingsRow>

      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '20px 0 8px' }}>模型来源</div>

      <SettingsRow label="Planner 模式" status="active">
        <select className="input" value={useLLM ? 'llm' : 'rule'} onChange={() => togglePlanner()}>
          <option value="rule">规则模式</option>
          <option value="llm">LLM 模式</option>
        </select>
      </SettingsRow>
      <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6, margin: '4px 0 12px' }}>
        AI 只生成操作计划；所有时间线修改仍需经过 PlanDiff、用户确认和 Undo。规则模式不需要 API Key，LLM 模式需要 API Key。
      </div>

      {useLLM && (
        <>
          <SettingsRow label="模型类型" status="active">
            <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="radio" name="modelType" checked={llm.provider !== 'local'} onChange={() => setLlm((p) => ({ ...p, provider: 'openai' }))} />
                云端模型
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="radio" name="modelType" checked={llm.provider === 'local'} onChange={() => setLlm((p) => ({ ...p, provider: 'local' }))} />
                本地模型
              </label>
            </div>
          </SettingsRow>

          <SettingsRow label="提供商" status="active">
            <select
              className="input"
              value={llm.provider}
              onChange={(e) => {
                const provider = e.target.value;
                const config = LLM_PROVIDER_CONFIGS[provider] ?? LLM_PROVIDER_CONFIGS.openai;
                setLlm((p) => ({
                  ...p,
                  provider,
                  baseUrl: config.baseUrl,
                  model: config.model,
                  supportsJsonMode: config.supportsJsonMode,
                  maxTokens: config.maxTokens ?? p.maxTokens ?? DEFAULT_RUNTIME_LLM.maxTokens,
                }));
              }}
            >
              <option value="openai">OpenAI</option>
              <option value="azure">Azure</option>
              <option value="deepseek">DeepSeek</option>
              <option value="siliconflow">SiliconFlow</option>
              <option value="minimax">MiniMax</option>
              <option value="local">本地 (Ollama)</option>
            </select>
          </SettingsRow>

          <SettingsRow label="请求地址 / Base URL" status="active">
            <input className="input" type="text" value={llm.baseUrl} onChange={(e) => setLlm((p) => ({ ...p, baseUrl: e.target.value }))} placeholder="https://api.openai.com/v1" style={{ flex: 1, maxWidth: 360 }} />
          </SettingsRow>

          <SettingsRow label="模型名称" status="active">
            <input className="input" type="text" value={llm.model} onChange={(e) => setLlm((p) => ({ ...p, model: e.target.value }))} placeholder="gpt-4o-mini" style={{ flex: 1, maxWidth: 240 }} />
          </SettingsRow>

          <SettingsRow label="API Key" status="active">
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
              {hasStoredKey ? '已设置（仅显示状态）' : '未设置'}
            </span>
            <button className="btn" onClick={() => setApiKeyDialogOpen(true)} style={{ marginLeft: 8 }}>
              {hasStoredKey ? '修改 API Key' : '设置 API Key'}
            </button>
          </SettingsRow>

          <SettingsRow label="Timeout (ms)" status="active">
            <input className="input" type="number" value={llm.timeout} onChange={(e) => setLlm((p) => ({ ...p, timeout: Number(e.target.value) }))} style={{ width: 120 }} />
          </SettingsRow>

          <SettingsRow label="Temperature" status="active">
            <input className="input" type="number" step={0.1} min={0} max={2} value={llm.temperature} onChange={(e) => setLlm((p) => ({ ...p, temperature: Number(e.target.value) }))} style={{ width: 120 }} />
          </SettingsRow>

          <SettingsRow label="Max Tokens" status="active">
            <input className="input" type="number" value={llm.maxTokens} onChange={(e) => setLlm((p) => ({ ...p, maxTokens: Number(e.target.value) }))} style={{ width: 120 }} />
          </SettingsRow>

          <SettingsRow label="JSON Mode" status="active">
            <Toggle checked={llm.supportsJsonMode} onChange={(v) => setLlm((p) => ({ ...p, supportsJsonMode: v }))} />
          </SettingsRow>

          <SettingsRow label="检测连接" status="active">
            <button className="btn" onClick={handleTestConnection} disabled={testing}>
              {testing ? '检测中...' : '检测连接'}
            </button>
            {testResult && (
              <span style={{ fontSize: 12, color: testResult.success ? 'var(--color-success)' : 'var(--color-primary)' }}>
                {testResult.message}
              </span>
            )}
          </SettingsRow>
        </>
      )}
      <ApiKeyDialog
        open={apiKeyDialogOpen}
        title="设置 LLM API Key"
        maskedKey={hasStoredKey ? '已设置' : '未设置'}
        saving={apiKeySaving}
        onCancel={() => setApiKeyDialogOpen(false)}
        onSave={saveApiKey}
      />
    </SettingsPageLayout>
  );
}
