import React, { useEffect, useState } from 'react';
import ApiKeyDialog from './settings/ApiKeyDialog';
import { normalizeRuntimeLlm, syncLlmSettings } from '../utils/llmSettings';
import TemplateSelector from './TemplateSelector';
import type { ProjectTemplate } from '@core/templates';

type WizardStep = 'welcome' | 'cache' | 'ffmpeg' | 'backend' | 'jianying' | 'llm' | 'complete';

interface WizardCheckResult {
  key: string;
  name: string;
  status: 'ok' | 'warn' | 'error';
  message: string;
  details?: string;
  fix?: { title: string; reason: string; steps: string[]; action?: string };
  checkedAt: string;
}

const STEPS: WizardStep[] = ['welcome', 'cache', 'ffmpeg', 'backend', 'jianying', 'llm', 'complete'];

function parseResult(raw: any): WizardCheckResult {
  return {
    key: raw.key ?? raw.id ?? 'unknown',
    name: raw.name ?? '',
    status: raw.status === 'ok' || raw.status === 'warn' || raw.status === 'error' ? raw.status : 'error',
    message: raw.message ?? '',
    details: raw.details ?? raw.fixHint,
    fix: raw.fix,
    checkedAt: raw.checkedAt ?? new Date().toISOString(),
  };
}

async function runCheckWithTimeout(
  key: string, settings: Record<string, string>, timeoutMs: number
): Promise<WizardCheckResult> {
  const api = window.electronAPI;
  if (!api?.depsCheckOne) {
    return { key, name: key, status: 'warn', message: 'IPC unavailable', checkedAt: new Date().toISOString() };
  }
  const timer = new Promise<WizardCheckResult>((resolve) => {
    setTimeout(() => resolve({
      key, name: key, status: 'warn',
      message: `检测超时 (${timeoutMs / 1000}s)，可跳过后在设置页重试`,
      checkedAt: new Date().toISOString(),
    }), timeoutMs);
  });
  const check = api.depsCheckOne(key, settings).then(parseResult);
  return Promise.race([check, timer]);
}

export default function FirstLaunchWizard() {
  const [visible, setVisible] = useState(false);
  const [step, setStep] = useState<WizardStep>('welcome');
  const [cacheDir, setCacheDir] = useState('');
  const [ffmpegResult, setFfmpegResult] = useState<WizardCheckResult | null>(null);
  const [backendResult, setBackendResult] = useState<WizardCheckResult | null>(null);
  const [jianyingResult, setJianyingResult] = useState<WizardCheckResult | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [llmBaseUrl, setLlmBaseUrl] = useState('');
  const [llmModel, setLlmModel] = useState('gpt-4o');
  const [apiKeyStatus, setApiKeyStatus] = useState({ hasApiKey: false, apiKeyMasked: '' });
  const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
  const [apiKeySaving, setApiKeySaving] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [showTemplateSelector, setShowTemplateSelector] = useState(false);

  useEffect(() => {
    (async () => {
      const api = window.electronAPI;
      if (!api?.loadSettings) return;
      const settings = await api.loadSettings();
      if (!settings || !settings.firstLaunchDone) {
        setVisible(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!visible) return;
    switch (step) {
      case 'ffmpeg':
        if (!ffmpegResult && !checking) {
          setChecking('ffmpeg');
          runCheckWithTimeout('ffmpeg', { ffmpegPath: '' }, 10000).then((result) => {
            setFfmpegResult(result);
            setChecking(null);
          });
        }
        break;
      case 'backend':
        if (!backendResult && !checking) {
          setChecking('backend');
          (async () => {
            const timer = new Promise<WizardCheckResult>((resolve) => {
              setTimeout(() => resolve({
                key: 'backend', name: 'Python/后端服务', status: 'warn',
                message: '检测超时 (15s)，可跳过后在设置页重试',
                checkedAt: new Date().toISOString(),
              }), 15000);
            });
            const api = window.electronAPI;
            const check = api?.depsCheckAll
              ? api.depsCheckAll({
                  pythonPath: 'python', backendDir: '', whisperServiceUrl: 'http://127.0.0.1:8000',
                  cachePath: '', exportPath: '', llmBaseUrl: '',
                }).then((results: any[]) => {
                  if (!results || results.length === 0) {
                    return { key: 'backend', name: 'Python/后端服务', status: 'error', message: '无检测结果', checkedAt: new Date().toISOString() } as WizardCheckResult;
                  }
                  const failed = results.find((r: any) => r.status !== 'ok');
                  return parseResult(failed || results[0]);
                })
              : Promise.resolve({ key: 'backend', name: 'Python/后端服务', status: 'error', message: 'IPC unavailable', checkedAt: new Date().toISOString() } as WizardCheckResult);
            const result = await Promise.race([check, timer]);
            setBackendResult(result);
            setChecking(null);
          })();
        }
        break;
      case 'jianying':
        if (!jianyingResult && !checking) {
          setChecking('jianying');
          runCheckWithTimeout('jianying', { jianyingPath: '' }, 10000).then((result) => {
            setJianyingResult(result);
            setChecking(null);
          });
        }
        break;
      case 'llm':
        (async () => {
          const api = window.electronAPI;
          if (!api) return;
          const status = await api.getApiKeyStatus();
          setApiKeyStatus(status);
          const settings = await api.loadSettings();
          const runtimeLlm = normalizeRuntimeLlm((settings as any)?.llm, (settings as any)?.integration);
          setLlmBaseUrl(runtimeLlm.baseUrl);
          setLlmModel(runtimeLlm.model);
        })();
        break;
    }
  }, [visible, step]);

  const persistWizardLlmSettings = async () => {
    const api = window.electronAPI;
    if (!api?.loadSettings || !api.saveSettings) return;
    const existing = await api.loadSettings().catch(() => ({}));
    await api.saveSettings(syncLlmSettings(existing, {
      baseUrl: llmBaseUrl || undefined,
      model: llmModel || undefined,
    }));
  };

  const handleFinish = async () => {
    const api = window.electronAPI;
    if (api?.saveSettings) {
      const existing = await api.loadSettings().catch(() => ({}));
      const synced = syncLlmSettings(existing, {
        baseUrl: llmBaseUrl || undefined,
        model: llmModel || undefined,
      });
      await api.saveSettings({
        ...existing,
        ...synced,
        firstLaunchDone: true,
        firstLaunchVersion: '1.0.0-preview.1',
        cachePath: cacheDir || (existing as any)?.cachePath,
        integration: {
          ...(synced as any)?.integration,
        },
      });
    }
    setVisible(false);
  };

  const handleSelectCacheDir = async () => {
    const api = window.electronAPI;
    if (!api) return;
    const dir = await api.selectDirectory();
    if (dir) setCacheDir(dir);
  };

  const handleSaveApiKey = async (key: string) => {
    const api = window.electronAPI;
    if (!api) return;
    setApiKeySaving(true);
    try {
      await api.saveApiKey(key);
      const status = await api.getApiKeyStatus();
      setApiKeyStatus(status);
      setApiKeyDialogOpen(false);
    } finally {
      setApiKeySaving(false);
    }
  };

  const handleTestLlm = async () => {
    const api = window.electronAPI;
    if (!api) return;
    setTestingLlm(true);
    setTestResult(null);
    try {
      await persistWizardLlmSettings();
      const result = await api.testLLMConnection();
      setTestResult((result?.success || result?.ok) ? '✅ 连接成功' : `❌ ${result?.error || '连接失败'}`);
    } catch {
      setTestResult('❌ 连接异常');
    }
    setTestingLlm(false);
  };

  const applyTemplate = (template: ProjectTemplate) => {
    const config = template.config;

    // 应用项目设置
    // 这里需要根据实际的项目创建逻辑调整
    // 例如：setWidth(config.project.width), setHeight(config.project.height)等

    // 关闭模板选择器
    setShowTemplateSelector(false);
  };

  if (!visible) return null;

  const currentIdx = STEPS.indexOf(step);
  const allResults = [ffmpegResult, backendResult, jianyingResult].filter(Boolean) as WizardCheckResult[];
  const okCount = allResults.filter(r => r.status === 'ok').length;
  const failCount = allResults.filter(r => r.status !== 'ok').length;

  const renderStepIndicator = () => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4, marginBottom: 16, justifyContent: 'center' }}>
      {STEPS.map((s, i) => (
        <React.Fragment key={s}>
          {i > 0 && (
            <div style={{
              width: 12, height: 2, borderRadius: 1,
              background: i <= currentIdx ? '#E60012' : '#E5E5E5',
            }} />
          )}
          <div style={{
            width: 22, height: 22, borderRadius: '50%', display: 'flex',
            alignItems: 'center', justifyContent: 'center',
            fontSize: 11, fontWeight: 600,
            background: i <= currentIdx ? '#E60012' : '#E5E5E5',
            color: i <= currentIdx ? '#fff' : '#666',
          }}>
            {i < currentIdx ? '✓' : i + 1}
          </div>
        </React.Fragment>
      ))}
    </div>
  );

  const renderBody = () => {
    switch (step) {
      case 'welcome':
        return (
          <>
            <div style={{ textAlign: 'center', padding: '20px 0' }}>
              <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>AI 剪辑工作台</h2>
              <p style={{ fontSize: 14, color: '#666', lineHeight: 1.6 }}>
                AI 驱动的剪映级工作流编辑器<br />本向导将帮助您快速完成环境配置
              </p>
            </div>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
              <button className="btn btn-primary btn-large" onClick={() => setStep('cache')}>开始配置</button>
            </div>
          </>
        );

      case 'cache':
        return (
          <>
            <p style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>选择项目缓存和临时文件的存储位置</p>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input className="input" style={{ flex: 1 }} value={cacheDir || '%APPDATA%/AIEdit/cache'} readOnly />
              <button className="btn" onClick={handleSelectCacheDir}>浏览</button>
            </div>
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none' }}>
              <button className="btn" onClick={() => setStep('ffmpeg')}>跳过</button>
              <button className="btn btn-primary" onClick={() => setStep('ffmpeg')}>下一步</button>
            </div>
          </>
        );

      case 'ffmpeg':
        return (
          <>
            <p style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>检测 FFmpeg 是否可用（超时 10 秒）</p>
            {checking === 'ffmpeg' && <p style={{ textAlign: 'center', padding: 16, color: '#666' }}>检测中...</p>}
            {ffmpegResult && (
              <div style={{
                padding: 12, borderRadius: 8, border: '1px solid #E5E5E5',
                background: ffmpegResult.status === 'ok' ? '#f0fdf4' : ffmpegResult.status === 'warn' ? '#fefce8' : '#fef2f2',
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span>{ffmpegResult.status === 'ok' ? '✅' : ffmpegResult.status === 'warn' ? '⚠️' : '❌'}</span>
                  <div>
                    <div style={{ fontWeight: 500, color: ffmpegResult.status === 'ok' ? '#16a34a' : ffmpegResult.status === 'warn' ? '#ca8a04' : '#e03a3a' }}>{ffmpegResult.name}</div>
                    <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{ffmpegResult.message}</div>
                  </div>
                </div>
                {ffmpegResult.fix && (
                  <div style={{ marginTop: 8, padding: 10, background: '#fefce8', borderRadius: 6, fontSize: 12, border: '1px solid #E5E5E5' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{ffmpegResult.fix.title}</div>
                    <div style={{ color: '#666', marginBottom: 4 }}>{ffmpegResult.fix.reason}</div>
                    {ffmpegResult.fix.steps.length > 0 && (
                      <ol style={{ margin: '4px 0', paddingLeft: 16, lineHeight: 1.6 }}>
                        {ffmpegResult.fix.steps.map((s, i) => <li key={i}>{s}</li>)}
                      </ol>
                    )}
                  </div>
                )}
              </div>
            )}
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none' }}>
              <button className="btn" onClick={() => setStep('backend')}>跳过，后续配置</button>
              {ffmpegResult?.status === 'ok' && <button className="btn btn-primary" onClick={() => setStep('backend')}>下一步</button>}
            </div>
          </>
        );

      case 'backend':
        return (
          <>
            <p style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>检测 Python 环境和后端服务（超时 15 秒）</p>
            {checking === 'backend' && <p style={{ textAlign: 'center', padding: 16, color: '#666' }}>检测中...</p>}
            {backendResult && (
              <div style={{
                padding: 12, borderRadius: 8, border: '1px solid #E5E5E5',
                background: backendResult.status === 'ok' ? '#f0fdf4' : backendResult.status === 'warn' ? '#fefce8' : '#fef2f2',
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span>{backendResult.status === 'ok' ? '✅' : backendResult.status === 'warn' ? '⚠️' : '❌'}</span>
                  <div>
                    <div style={{ fontWeight: 500, color: backendResult.status === 'ok' ? '#16a34a' : backendResult.status === 'warn' ? '#ca8a04' : '#e03a3a' }}>{backendResult.name}</div>
                    <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{backendResult.message}</div>
                  </div>
                </div>
              </div>
            )}
            {backendResult?.status !== 'ok' && (
              <div style={{ padding: 10, background: '#fefce8', borderRadius: 8, fontSize: 12, color: '#92400e', border: '1px solid #E5E5E5' }}>
                local backend provider 不可用，mock/remote provider 仍可按配置工作
              </div>
            )}
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none' }}>
              <button className="btn" onClick={() => setStep('jianying')}>跳过</button>
              {backendResult && <button className="btn btn-primary" onClick={() => setStep('jianying')}>下一步</button>}
            </div>
          </>
        );

      case 'jianying':
        return (
          <>
            <p style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>检测剪映是否安装（超时 10 秒）</p>
            {checking === 'jianying' && <p style={{ textAlign: 'center', padding: 16, color: '#666' }}>检测中...</p>}
            {jianyingResult && (
              <div style={{
                padding: 12, borderRadius: 8, border: '1px solid #E5E5E5',
                background: jianyingResult.status === 'ok' ? '#f0fdf4' : jianyingResult.status === 'warn' ? '#fefce8' : '#fef2f2',
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span>{jianyingResult.status === 'ok' ? '✅' : jianyingResult.status === 'warn' ? '⚠️' : '❌'}</span>
                  <div>
                    <div style={{ fontWeight: 500, color: jianyingResult.status === 'ok' ? '#16a34a' : jianyingResult.status === 'warn' ? '#ca8a04' : '#e03a3a' }}>{jianyingResult.name}</div>
                    <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>{jianyingResult.message}</div>
                  </div>
                </div>
              </div>
            )}
            {jianyingResult?.status !== 'ok' && (
              <p style={{ fontSize: 12, color: '#92400e' }}>剪映导出不可用，不影响核心剪辑</p>
            )}
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none' }}>
              <button className="btn" onClick={() => setStep('llm')}>跳过</button>
              {jianyingResult && <button className="btn btn-primary" onClick={() => setStep('llm')}>下一步</button>}
            </div>
          </>
        );

      case 'llm':
        return (
          <>
            <p style={{ fontSize: 13, color: '#666', marginBottom: 12 }}>配置 AI 语言模型连接</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Base URL</div>
                <input className="input" style={{ width: '100%' }} placeholder="https://api.openai.com/v1" value={llmBaseUrl} onChange={e => setLlmBaseUrl(e.target.value)} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>Model</div>
                <input className="input" style={{ width: '100%' }} placeholder="gpt-4o" value={llmModel} onChange={e => setLlmModel(e.target.value)} />
              </div>
              <div>
                <div style={{ fontSize: 12, color: '#666', marginBottom: 4 }}>API Key</div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input className="input" style={{ flex: 1 }} value={apiKeyStatus.hasApiKey ? apiKeyStatus.apiKeyMasked : '未设置'} readOnly />
                  <button className="btn" onClick={() => setApiKeyDialogOpen(true)}>{apiKeyStatus.hasApiKey ? '更新' : '设置'}</button>
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <button className="btn" onClick={handleTestLlm} disabled={testingLlm}>
                  {testingLlm ? '测试中...' : '测试连接'}
                </button>
                {testResult && <span style={{ fontSize: 12 }}>{testResult}</span>}
              </div>
            </div>
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none' }}>
              <button className="btn" onClick={async () => {
                await persistWizardLlmSettings();
                setStep('complete');
              }}>跳过使用规则模式</button>
              <button className="btn btn-primary" onClick={async () => {
                await persistWizardLlmSettings();
                setStep('complete');
              }}>保存并继续</button>
            </div>
          </>
        );

      case 'complete':
        return (
          <>
            <div style={{ textAlign: 'center', padding: '12px 0' }}>
              <h3 style={{ fontSize: 18, fontWeight: 600, marginBottom: 8 }}>配置完成</h3>
              <p style={{ fontSize: 13, color: '#666' }}>
                {allResults.length > 0
                  ? `${okCount} 项正常${failCount > 0 ? `，${failCount} 项需关注` : ''}`
                  : '未执行依赖检测'}
              </p>
            </div>
            {allResults.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {allResults.map(r => (
                  <div key={r.key} style={{
                    display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
                    borderRadius: 6, fontSize: 12,
                    background: r.status === 'ok' ? '#f0fdf4' : r.status === 'warn' ? '#fefce8' : '#fef2f2',
                  }}>
                    <span>{r.status === 'ok' ? '✅' : r.status === 'warn' ? '⚠️' : '❌'}</span>
                    <span style={{ flex: 1, fontWeight: 500 }}>{r.name}</span>
                    <span style={{ color: '#666' }}>{r.message}</span>
                  </div>
                ))}
              </div>
            )}
            {failCount > 0 && (
              <div style={{ padding: 10, background: '#fefce8', borderRadius: 8, fontSize: 12, color: '#92400e', border: '1px solid #E5E5E5' }}>
                降级模式：部分功能不可用，可在设置页中随时重新配置
              </div>
            )}
            <div className="modal-footer" style={{ padding: '16px 0 0 0', borderTop: 'none', justifyContent: 'center' }}>
              <button
                onClick={() => setShowTemplateSelector(true)}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#3b82f6',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  marginRight: '8px',
                }}
              >
                选择模板
              </button>
              <button className="btn btn-primary btn-large" onClick={handleFinish}>完成</button>
            </div>
          </>
        );
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal" style={{ width: 500 }}>
        <div className="modal-header">
          <h2>首次配置向导</h2>
        </div>
        <div className="modal-body">
          {step !== 'welcome' && renderStepIndicator()}
          {renderBody()}
        </div>
      </div>
      <ApiKeyDialog
        open={apiKeyDialogOpen}
        title="设置 LLM API Key"
        maskedKey={apiKeyStatus.hasApiKey ? apiKeyStatus.apiKeyMasked : '未设置'}
        saving={apiKeySaving}
        onCancel={() => setApiKeyDialogOpen(false)}
        onSave={handleSaveApiKey}
      />
      {showTemplateSelector && (
        <TemplateSelector
          onSelect={(template) => {
            applyTemplate(template);
            setShowTemplateSelector(false);
          }}
          onCancel={() => setShowTemplateSelector(false)}
        />
      )}
    </div>
  );
}
