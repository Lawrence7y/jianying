import React, { useState, useEffect } from 'react';
import { useSettingsStore, type LLMConfig } from '../../store/settingsStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';
import DependencyPanel from '../DependencyPanel';
import type { DependencyCheckResult } from '@core/project-model';
import ApiKeyDialog from './ApiKeyDialog';
import { normalizeRuntimeLlm, syncLlmSettings } from '../../utils/llmSettings';

interface IntegrationFormState {
  ffmpegPath: string;
  jianyingPath: string;
  cliSkillPath: string;
  pythonEnvPath: string;
  whisperServicePath: string;
  localModelDir: string;
  externalPluginDir: string;
  cachePath: string;
  defaultExportPath: string;
  proxyMode: string;
  httpProxy: string;
  httpsProxy: string;
  noProxy: string;
  llmBaseUrl: string;
  llmModel: string;
  llmJsonMode: boolean;
  llmConfigs: LLMConfig[];
  dependencyChecks: DependencyCheckResult[];
  lastDependencyCheckAt: string | null;
}

const DEFAULT_INTEGRATION: IntegrationFormState = {
  ffmpegPath: '',
  jianyingPath: '',
  cliSkillPath: '',
  pythonEnvPath: '',
  whisperServicePath: '',
  localModelDir: '',
  externalPluginDir: '',
  cachePath: '',
  defaultExportPath: '',
  proxyMode: 'system',
  httpProxy: '',
  httpsProxy: '',
  noProxy: '',
  llmBaseUrl: '',
  llmModel: 'gpt-4o',
  llmJsonMode: true,
  llmConfigs: [{ id: 'default', name: '默认 (OpenAI)', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', active: true }],
  dependencyChecks: [],
  lastDependencyCheckAt: null,
};

export default function IntegrationSettingsPage() {
  const store = useSettingsStore();
  const [integration, setIntegration] = useState<IntegrationFormState>(() => ({
    ...store.integration,
    cachePath: store.cachePath,
    defaultExportPath: store.defaultExportPath,
  }));
  const [hasChanges, setHasChanges] = useState(false);
  const [pathWarnings, setPathWarnings] = useState<Record<string, 'missing' | 'not_writable'>>({});
  const [apiKeyStatus, setApiKeyStatus] = useState<{ hasApiKey: boolean; apiKeyMasked: string }>({ hasApiKey: false, apiKeyMasked: '' });
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [llmTesting, setLlmTesting] = useState(false);
  const [llmTestResult, setLlmTestResult] = useState<string | null>(null);
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [jianyingVersion, setJianyingVersion] = useState<string | null>(null);

  useEffect(() => {
    setIntegration({
      ...store.integration,
      cachePath: store.cachePath,
      defaultExportPath: store.defaultExportPath,
    });
    const api = window.electronAPI;
    if (api?.getApiKeyStatus) {
      api.getApiKeyStatus().then(setApiKeyStatus);
    }
    if (api?.loadSettings) {
      api.loadSettings().then((settings: any) => {
        const runtimeLlm = normalizeRuntimeLlm(settings?.llm, settings?.integration);
        setIntegration((prev) => ({
          ...prev,
          llmBaseUrl: runtimeLlm.baseUrl,
          llmModel: runtimeLlm.model,
          llmJsonMode: runtimeLlm.supportsJsonMode,
        }));
      });
    }
    // Detect jianying version
    (async () => {
      const api = window.electronAPI;
      if (!api?.jianyingPreflight) return;
      if (!integration.jianyingPath) {
        setJianyingVersion(null);
        return;
      }
      try {
        const result = await api.jianyingPreflight({
          pythonPath: integration.pythonEnvPath || '',
          skillRoot: integration.cliSkillPath || '',
          jianyingPath: integration.jianyingPath,
        });
        setJianyingVersion(result.version || null);
      } catch {
        setJianyingVersion(null);
      }
    })();
  }, [store.integration, store.cachePath, store.defaultExportPath]);

  const update = (patch: Partial<typeof integration>) => {
    setIntegration((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    const { cachePath, defaultExportPath, ...rest } = integration;
    useSettingsStore.setState({
      integration: rest,
      cachePath,
      defaultExportPath,
      pythonPath: integration.pythonEnvPath || store.pythonPath,
    });
    await store.saveGlobalSettings();
    const api = window.electronAPI;
    if (api?.loadSettings && api.saveSettings) {
      const existing = await api.loadSettings().catch(() => ({}));
      await api.saveSettings(syncLlmSettings(existing, {
        baseUrl: integration.llmBaseUrl,
        model: integration.llmModel,
        supportsJsonMode: integration.llmJsonMode,
      }));
    }
    setHasChanges(false);
  };

  const handleCancel = () => {
    setIntegration({
      ...store.integration,
      cachePath: store.cachePath,
      defaultExportPath: store.defaultExportPath,
    });
    setHasChanges(false);
  };

  const handleReset = () => {
    setIntegration(DEFAULT_INTEGRATION);
    setHasChanges(true);
  };

  const selectDirectory = async (setter: (path: string) => void) => {
    const api = window.electronAPI;
    if (!api) return;
    const dir = await api.selectDirectory();
    if (dir) setter(dir);
  };

  const selectFile = async (setter: (path: string) => void, filters: { name: string; extensions: string[] }[]) => {
    const api = window.electronAPI;
    if (!api) return;
    const fp = await api.selectFilePath(filters);
    if (fp) setter(fp);
  };

  useEffect(() => {
    (async () => {
      const api = window.electronAPI;
      if (!api) return;
      const w: Record<string, 'missing' | 'not_writable'> = {};
      if (integration.ffmpegPath) {
        const ok = await api.checkPathExists(integration.ffmpegPath);
        if (!ok) w.ffmpeg = 'missing';
      }
      if (integration.pythonEnvPath) {
        const ok = await api.checkPathExists(integration.pythonEnvPath);
        if (!ok) w.python = 'missing';
      }
      if (integration.cachePath) {
        const ok = await api.checkPathWritable(integration.cachePath);
        if (!ok) w.cache = 'not_writable';
      }
      if (integration.defaultExportPath) {
        const ok = await api.checkPathWritable(integration.defaultExportPath);
        if (!ok) w.export = 'not_writable';
      }
      setPathWarnings(w);
    })();
  }, [integration.ffmpegPath, integration.pythonEnvPath, integration.cachePath, integration.defaultExportPath]);

  const handleApiKeySave = async (newKey: string) => {
    const api = window.electronAPI;
    if (!api) return;
    setApiKeySaving(true);
    try {
      await api.saveApiKey(newKey);
      const status = await api.getApiKeyStatus();
      setApiKeyStatus(status);
      setApiKeyDialogOpen(false);
    } finally {
      setApiKeySaving(false);
    }
  };

  const handleTestLLM = async () => {
    setLlmTesting(true);
    setLlmTestResult(null);
    const api = window.electronAPI;
    if (!api) return;
    try {
      if (api.loadSettings && api.saveSettings) {
        const existing = await api.loadSettings().catch(() => ({}));
        await api.saveSettings(syncLlmSettings(existing, {
          baseUrl: integration.llmBaseUrl,
          model: integration.llmModel,
          supportsJsonMode: integration.llmJsonMode,
        }));
      }
      const result = await api.testLLMConnection();
      setLlmTestResult((result?.success || result?.ok) ? '连接成功' : `连接失败${result?.error ? `: ${result.error}` : ''}`);
    } catch {
      setLlmTestResult('连接失败');
    } finally {
      setLlmTesting(false);
    }
  };

  const copyFixSuggestions = async () => {
    const all = store.integration.dependencyChecks;
    const lines: string[] = [];
    for (const c of all) {
      const name = (c as any).name ?? '';
      const fix = (c as any).fix ?? (c as any).fixHint;
      if (fix) {
        if (typeof fix === 'string') {
          lines.push(`[${name}] ${fix}`);
        } else {
          lines.push(`[${name}] ${fix.title ?? ''}: ${fix.reason ?? ''}`);
          if (fix.steps?.length) lines.push(`  Steps: ${fix.steps.join('; ')}`);
        }
      }
    }
    if (lines.length === 0) {
      alert('没有可用的修复建议');
      return;
    }
    await navigator.clipboard.writeText(lines.join('\n'));
    alert('修复建议已复制到剪贴板');
  };

  const handleExportDiagnostic = async () => {
    const api = window.electronAPI;
    if (!api) return;
    const snapshot = {
      appVersion: await window.electronAPI?.getAppVersion() ?? '1.0.0-preview.1',
      settingsSnapshot: store.integration,
      dependencyChecks: store.integration.dependencyChecks,
    };
    const result = await api.exportDiagnosticLog(snapshot);
    if (result) {
      setExportResult(result);
      alert(`诊断包已导出到:\n${result}`);
    }
  };

  const warningTag = (type: 'missing' | 'not_writable') => {
    if (type === 'missing') return <span style={{ color: 'var(--color-primary)', fontSize: 11, marginLeft: 4 }}>路径不存在</span>;
    return <span style={{ color: 'var(--color-primary)', fontSize: 11, marginLeft: 4 }}>目录不可写</span>;
  };

  return (
    <SettingsPageLayout title="集成设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '12px 0 8px' }}>一键安装与配置</div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        <button className="btn" onClick={async () => {
          const api = window.electronAPI;
          if (!api?.openUserGuide) return;
          const result = await api.openUserGuide();
          if (!result.ok) {
            alert(`文档未找到，请前往项目 docs/user/ 目录查看。\n${result.error || ''}`);
          }
        }}>帮助/使用指南</button>
        <button className="btn btn-primary" onClick={() => store.runDependencyCheck()}>一键检测全部</button>
        <button className="btn" onClick={async () => {
          if (exportResult) {
            const api = window.electronAPI;
            if (api) await api.openPath(exportResult);
          } else {
            await handleExportDiagnostic();
          }
        }}>{exportResult ? '打开诊断包' : '导出并打开诊断包'}</button>
        <button className="btn" onClick={handleExportDiagnostic}>导出诊断包</button>
        <button className="btn" onClick={copyFixSuggestions}>复制修复建议</button>
      </div>

      <DependencyPanel />

      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '20px 0 8px' }}>路径设置</div>

      <SettingsRow label="FFmpeg 路径" status="stored_only">
        <div style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 4 }}>
          <input className="input" type="text" value={integration.ffmpegPath} onChange={(e) => update({ ffmpegPath: e.target.value })} placeholder="FFmpeg 可执行文件路径" style={{ flex: 1, maxWidth: 270 }} />
          {pathWarnings.ffmpeg && warningTag('missing')}
        </div>
        <button className="btn" onClick={() => selectFile((fp) => update({ ffmpegPath: fp }), [{ name: 'FFmpeg', extensions: ['exe'] }])}>选择文件</button>
      </SettingsRow>

      <SettingsRow label="剪映路径" status="stored_only">
        <input className="input" type="text" value={integration.jianyingPath} onChange={(e) => update({ jianyingPath: e.target.value })} placeholder="剪映安装目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => update({ jianyingPath: dir }))}>选择文件夹</button>
      </SettingsRow>
      {jianyingVersion && (
        <SettingsRow label="检测到的剪映版本" status="active">
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{jianyingVersion}</span>
          {jianyingVersion.startsWith('5.9') ? (
            <span style={{ fontSize: 11, color: '#16a34a', marginLeft: 8 }}>✓ 兼容</span>
          ) : (
            <span style={{ fontSize: 11, color: '#ca8a04', marginLeft: 8 }}>⚠ 未正式验证</span>
          )}
        </SettingsRow>
      )}

      <SettingsRow label="CLI/Skill 路径" status="stored_only">
        <input className="input" type="text" value={integration.cliSkillPath} onChange={(e) => update({ cliSkillPath: e.target.value })} placeholder="CLI/Skill 目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => update({ cliSkillPath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="Python 环境路径" status="stored_only">
        <div style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 4 }}>
          <input className="input" type="text" value={integration.pythonEnvPath} onChange={(e) => update({ pythonEnvPath: e.target.value })} placeholder="Python 可执行文件路径" style={{ flex: 1, maxWidth: 270 }} />
          {pathWarnings.python && warningTag('missing')}
        </div>
        <button className="btn" onClick={() => selectFile((fp) => update({ pythonEnvPath: fp }), [{ name: 'Python', extensions: ['exe'] }])}>选择文件</button>
      </SettingsRow>

      <SettingsRow label="Whisper 服务路径" status="stored_only">
        <input className="input" type="text" value={integration.whisperServicePath} onChange={(e) => update({ whisperServicePath: e.target.value })} placeholder="Whisper 服务目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => update({ whisperServicePath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="本地模型目录" status="stored_only">
        <input className="input" type="text" value={integration.localModelDir} onChange={(e) => update({ localModelDir: e.target.value })} placeholder="本地模型存放目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => update({ localModelDir: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="插件目录" status="stored_only">
        <input className="input" type="text" value={integration.externalPluginDir} onChange={(e) => update({ externalPluginDir: e.target.value })} placeholder="外部插件目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => update({ externalPluginDir: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="缓存目录" status="stored_only">
        <div style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 4 }}>
          <input className="input" type="text" value={integration.cachePath} onChange={(e) => update({ cachePath: e.target.value })} placeholder="缓存文件存放目录" style={{ flex: 1, maxWidth: 270 }} />
          {pathWarnings.cache && warningTag('not_writable')}
        </div>
        <button className="btn" onClick={() => selectDirectory((dir) => update({ cachePath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="导出目录" status="stored_only">
        <div style={{ display: 'flex', alignItems: 'center', flex: 1, gap: 4 }}>
          <input className="input" type="text" value={integration.defaultExportPath} onChange={(e) => update({ defaultExportPath: e.target.value })} placeholder="默认导出目录" style={{ flex: 1, maxWidth: 270 }} />
          {pathWarnings.export && warningTag('not_writable')}
        </div>
        <button className="btn" onClick={() => selectDirectory((dir) => update({ defaultExportPath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '20px 0 8px' }}>网络代理设置</div>

      <SettingsRow label="代理模式" status="placeholder">
        <select className="input" value={integration.proxyMode} onChange={(e) => update({ proxyMode: e.target.value })}>
          <option value="system">使用系统代理</option>
          <option value="manual">手动设置</option>
          <option value="none">不使用代理</option>
        </select>
      </SettingsRow>

      <SettingsRow label="HTTP 代理" status="placeholder">
        <input className="input" type="text" value={integration.httpProxy} onChange={(e) => update({ httpProxy: e.target.value })} placeholder="http://proxy.example.com:8080" style={{ flex: 1, maxWidth: 300 }} />
      </SettingsRow>

      <SettingsRow label="HTTPS 代理" status="placeholder">
        <input className="input" type="text" value={integration.httpsProxy} onChange={(e) => update({ httpsProxy: e.target.value })} placeholder="https://proxy.example.com:8080" style={{ flex: 1, maxWidth: 300 }} />
      </SettingsRow>

      <SettingsRow label="不代理地址" status="placeholder">
        <input className="input" type="text" value={integration.noProxy} onChange={(e) => update({ noProxy: e.target.value })} placeholder="localhost, 127.0.0.1" style={{ flex: 1, maxWidth: 300 }} />
      </SettingsRow>

      <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '20px 0 8px' }}>LLM / AI 设置</div>

      <SettingsRow label="LLM Base URL" status="stored_only">
        <input className="input" type="text" value={integration.llmBaseUrl} onChange={(e) => update({ llmBaseUrl: e.target.value })} placeholder="https://api.openai.com/v1" style={{ flex: 1, maxWidth: 300 }} />
      </SettingsRow>

      <SettingsRow label="LLM Model" status="stored_only">
        <input className="input" type="text" value={integration.llmModel} onChange={(e) => update({ llmModel: e.target.value })} placeholder="gpt-4o" style={{ flex: 1, maxWidth: 300 }} />
      </SettingsRow>

      <SettingsRow label="API Key" status="stored_only">
        <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
          {apiKeyStatus.hasApiKey ? apiKeyStatus.apiKeyMasked : '(未设置)'}
        </span>
        <button className="btn" onClick={() => setApiKeyDialogOpen(true)} style={{ marginLeft: 8 }}>{apiKeyStatus.hasApiKey ? '修改' : '设置'}</button>
      </SettingsRow>

      <SettingsRow label="JSON Mode">
        <Toggle checked={integration.llmJsonMode} onChange={(v) => update({ llmJsonMode: v })} />
      </SettingsRow>

      <SettingsRow label="连接测试">
        <button className="btn" onClick={handleTestLLM} disabled={llmTesting} style={{ minWidth: 80 }}>
          {llmTesting ? '测试中...' : '测试连接'}
        </button>
        {llmTestResult && (
          <span style={{ marginLeft: 8, fontSize: 12, color: llmTestResult.includes('成功') ? '#16a34a' : 'var(--color-primary)' }}>
            {llmTestResult}
          </span>
        )}
      </SettingsRow>
      <ApiKeyDialog
        open={apiKeyDialogOpen}
        title="设置 LLM API Key"
        maskedKey={apiKeyStatus.hasApiKey ? apiKeyStatus.apiKeyMasked : '未设置'}
        saving={apiKeySaving}
        onCancel={() => setApiKeyDialogOpen(false)}
        onSave={handleApiKeySave}
      />
    </SettingsPageLayout>
  );
}
