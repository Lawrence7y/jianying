import React, { useState } from 'react';
import { useSettingsStore } from '../store/settingsStore';

const STATUS_ICON: Record<string, string> = {
  ok: '\u2705',
  warn: '\u26A0\uFE0F',
  error: '\u274C',
  missing: '\u274C',
  invalid: '\u274C',
  warning: '\u26A0\uFE0F',
};

export default function DependencyPanel() {
  const checks = useSettingsStore((s) => s.integration.dependencyChecks);
  const lastCheck = useSettingsStore((s) => s.integration.lastDependencyCheckAt);
  const runCheck = useSettingsStore((s) => s.runDependencyCheck);
  const [checking, setChecking] = useState(false);
  const [expandedFix, setExpandedFix] = useState<string | null>(null);

  const handleRecheckAll = async () => {
    setChecking(true);
    await runCheck();
    setChecking(false);
  };

  const handleRecheckOne = async (key: string) => {
    const api = window.electronAPI;
    if (!api) return;
    setChecking(true);
    const result = await api.depsCheckOne(key, {
      ffmpegPath: useSettingsStore.getState().integration.ffmpegPath,
      pythonPath: useSettingsStore.getState().integration.pythonEnvPath || useSettingsStore.getState().pythonPath,
      backendDir: '',
      whisperServiceUrl: useSettingsStore.getState().whisperServiceUrl,
      jianyingPath: useSettingsStore.getState().integration.jianyingPath,
      cliSkillPath: useSettingsStore.getState().integration.cliSkillPath,
      cachePath: useSettingsStore.getState().cachePath,
      exportPath: useSettingsStore.getState().defaultExportPath,
      llmBaseUrl: useSettingsStore.getState().integration.llmBaseUrl,
    });
    if (result) {
      const state = useSettingsStore.getState();
      const existing = [...state.integration.dependencyChecks];
      const idx = existing.findIndex((c: any) => (c.key ?? c.id) === key);
      if (idx >= 0) existing[idx] = result;
      else existing.push(result);
      useSettingsStore.setState({ integration: { ...state.integration, dependencyChecks: existing, lastDependencyCheckAt: new Date().toISOString() } });
    }
    setChecking(false);
  };

  const rowKey = (c: any) => c.key ?? c.id;
  const rowStatus = (c: any) => c.status ?? 'error';
  const rowName = (c: any) => c.name ?? '';
  const rowVersion = (c: any) => c.version ?? '';
  const rowMessage = (c: any) => c.message ?? '';
  const rowDetails = (c: any) => c.details ?? '';
  const rowFix = (c: any) => c.fix ?? null;

  const getRowColor = (status: string) => {
    if (status === 'ok') return '#f0fdf4';
    if (status === 'warn' || status === 'warning') return '#fefce8';
    return '#fef2f2';
  };

  const getRowIcon = (status: string) => STATUS_ICON[status] ?? '\u2753';

  const doFixAction = async (fix: any) => {
    if (!fix.action) return;
    const api = window.electronAPI;
    if (!api) return;
    if (fix.action === 'open_url') {
      const url = fix.steps?.[0] ?? '';
      if (url) window.open(url, '_blank');
    } else if (fix.action === 'select_path') {
      const dir = await api.selectDirectory();
      if (dir) alert(`请将路径设置为: ${dir}\n然后重新运行检测`);
    } else if (fix.action === 'copy_command') {
      const cmd = fix.steps?.join(' && ') ?? '';
      await navigator.clipboard.writeText(cmd);
      alert('命令已复制到剪贴板');
    } else if (fix.action === 'run_check') {
      await handleRecheckAll();
    }
  };

  return (
    <div className="settings-group">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h3>依赖检测</h3>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-primary" onClick={handleRecheckAll} disabled={checking}>
            {checking ? '检测中...' : '一键检测全部'}
          </button>
        </div>
      </div>
      {lastCheck && (
        <div style={{ fontSize: 11, color: '#6b7280', marginBottom: 12 }}>
          上次检测: {new Date(lastCheck).toLocaleString()}
        </div>
      )}
      {(checks as any[]).length === 0 ? (
        <p style={{ fontSize: 12, color: '#6b7280' }}>尚未运行依赖检测，请点击"一键检测全部"</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {(checks as any[]).map((c) => {
            const key = rowKey(c);
            const status = rowStatus(c);
            const name = rowName(c);
            const version = rowVersion(c);
            const message = rowMessage(c);
            const details = rowDetails(c);
            const fix = rowFix(c);
            const isExpanded = expandedFix === key;
            return (
              <div key={key} style={{
                display: 'flex', flexDirection: 'column', gap: 4, padding: '6px 8px',
                borderRadius: 6, background: getRowColor(status), fontSize: 12,
              }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                  <span>{getRowIcon(status)}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500 }}>{name}{version ? ` ${version}` : ''}</div>
                    <div style={{ color: '#6b7280' }}>{message}</div>
                    {details && <div style={{ color: '#6b7280', fontSize: 11, marginTop: 2 }}>{details}</div>}
                    {(c as any).fixHint && !fix && <div style={{ color: '#e03a3a', fontSize: 11 }}>修复: {(c as any).fixHint}</div>}
                  </div>
                  <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                    {status !== 'ok' && <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => handleRecheckOne(key)} title="重新检测此项">重试</button>}
                    {fix && (
                      <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={() => setExpandedFix(isExpanded ? null : key)}>
                        {isExpanded ? '收起' : '修复'}
                      </button>
                    )}
                  </div>
                </div>
                {fix && isExpanded && (
                  <div style={{ marginLeft: 24, padding: 8, background: 'rgba(255,255,255,0.6)', borderRadius: 6, fontSize: 12, border: '1px solid var(--color-border)' }}>
                    <div style={{ fontWeight: 600, marginBottom: 4 }}>{fix.title ?? ''}</div>
                    <div style={{ color: '#6b7280', marginBottom: 6 }}>{fix.reason ?? ''}</div>
                    {fix.steps?.length > 0 && (
                      <ol style={{ margin: '4px 0', paddingLeft: 16 }}>
                        {fix.steps.map((step: string, i: number) => (
                          <li key={i} style={{ marginBottom: 2, lineHeight: 1.5 }}>{step}</li>
                        ))}
                      </ol>
                    )}
                    {fix.action && (
                      <button className="btn btn-primary" style={{ fontSize: 11, padding: '2px 10px', marginTop: 4 }} onClick={() => doFixAction(fix)}>
                        {fix.action === 'select_path' ? '选择路径' : fix.action === 'open_url' ? '打开链接' : fix.action === 'copy_command' ? '复制命令' : fix.action === 'run_check' ? '重新检测' : '执行'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
