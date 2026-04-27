import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';

const DEFAULT_GENERAL = {
  autoSave: true,
  autoSaveIntervalMin: 5,
  language: 'zh-CN' as const,
  theme: 'system' as const,
  restoreLastProject: true,
  recentProjectCount: 10,
  defaultProjectPath: '',
  crashRecovery: true,
  logLevel: 'info',
  uiScale: 1,
  processFileEnabled: false,
  processFilePath: '',
  cleanupPolicy: 'ask',
};

export default function GeneralSettingsPage() {
  const store = useSettingsStore();
  const [cachePath, setCachePath] = useState(store.cachePath);
  const [cacheMaxSizeGB, setCacheMaxSizeGB] = useState(store.cacheMaxSizeGB);
  const [general, setGeneral] = useState(store.general);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    setCachePath(store.cachePath);
    setCacheMaxSizeGB(store.cacheMaxSizeGB);
    setGeneral(store.general);
  }, [store.cachePath, store.cacheMaxSizeGB, store.general]);

  const updateGeneral = (patch: Partial<typeof general>) => {
    setGeneral((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const handleSave = () => {
    useSettingsStore.setState({ cachePath, cacheMaxSizeGB, general });
    store.saveGlobalSettings();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setCachePath(store.cachePath);
    setCacheMaxSizeGB(store.cacheMaxSizeGB);
    setGeneral(store.general);
    setHasChanges(false);
  };

  const handleReset = () => {
    setCachePath('');
    setCacheMaxSizeGB(20);
    setGeneral(DEFAULT_GENERAL);
    setHasChanges(true);
  };

  const selectDirectory = async (setter: (path: string) => void) => {
    const api = window.electronAPI;
    if (!api) return;
    const dir = await api.selectDirectory();
    if (dir) setter(dir);
  };

  return (
    <SettingsPageLayout title="常规设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <SettingsRow label="自动保存" status="stored_only">
        <Toggle checked={general.autoSave} onChange={(v) => updateGeneral({ autoSave: v })} />
        <select
          className="input"
          value={general.autoSaveIntervalMin}
          onChange={(e) => updateGeneral({ autoSaveIntervalMin: Number(e.target.value) })}
          style={{ marginLeft: 8 }}
        >
          <option value={1}>1 分钟</option>
          <option value={5}>5 分钟</option>
          <option value={10}>10 分钟</option>
          <option value={15}>15 分钟</option>
        </select>
      </SettingsRow>

      <SettingsRow label="项目缓存位置" status="active">
        <input className="input" type="text" value={cachePath} onChange={(e) => { setCachePath(e.target.value); setHasChanges(true); }} placeholder="选择缓存目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory(setCachePath)}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="语言" status="placeholder">
        <select className="input" value={general.language} onChange={(e) => updateGeneral({ language: e.target.value as typeof general.language })}>
          <option value="zh-CN">简体中文</option>
        </select>
      </SettingsRow>

      <SettingsRow label="主题模式" status="placeholder">
        <select className="input" value={general.theme} onChange={(e) => updateGeneral({ theme: e.target.value as typeof general.theme })}>
          <option value="light">浅色</option>
          <option value="dark">深色</option>
          <option value="system">跟随系统</option>
        </select>
      </SettingsRow>

      <SettingsRow label="启动时恢复上次项目" status="placeholder">
        <Toggle checked={general.restoreLastProject} onChange={(v) => updateGeneral({ restoreLastProject: v })} />
      </SettingsRow>

      <SettingsRow label="最近项目数量" status="stored_only">
        <select className="input" value={general.recentProjectCount} onChange={(e) => updateGeneral({ recentProjectCount: Number(e.target.value) })}>
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={20}>20</option>
        </select>
      </SettingsRow>

      <SettingsRow label="默认项目保存位置" status="stored_only">
        <input className="input" type="text" value={general.defaultProjectPath} onChange={(e) => updateGeneral({ defaultProjectPath: e.target.value })} placeholder="选择默认保存目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => updateGeneral({ defaultProjectPath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="崩溃恢复" status="placeholder">
        <Toggle checked={general.crashRecovery} onChange={(v) => updateGeneral({ crashRecovery: v })} />
      </SettingsRow>

      <SettingsRow label="日志级别" status="stored_only">
        <select className="input" value={general.logLevel} onChange={(e) => updateGeneral({ logLevel: e.target.value })}>
          <option value="debug">Debug</option>
          <option value="info">Info</option>
          <option value="warn">Warn</option>
          <option value="error">Error</option>
        </select>
      </SettingsRow>

      <SettingsRow label="UI 缩放" status="placeholder">
        <select className="input" value={general.uiScale} onChange={(e) => updateGeneral({ uiScale: Number(e.target.value) })}>
          <option value={0.75}>75%</option>
          <option value={1}>100%</option>
          <option value={1.25}>125%</option>
          <option value={1.5}>150%</option>
        </select>
      </SettingsRow>

      <SettingsRow label="启用过程文件生成" status="stored_only">
        <Toggle checked={general.processFileEnabled} onChange={(v) => updateGeneral({ processFileEnabled: v })} />
      </SettingsRow>

      <SettingsRow label="过程文件保存位置" status="stored_only">
        <input className="input" type="text" value={general.processFilePath} onChange={(e) => updateGeneral({ processFilePath: e.target.value })} placeholder="选择过程文件目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={() => selectDirectory((dir) => updateGeneral({ processFilePath: dir }))}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="自动清理策略" status="stored_only">
        <select className="input" value={general.cleanupPolicy} onChange={(e) => updateGeneral({ cleanupPolicy: e.target.value })}>
          <option value="ask">每次询问</option>
          <option value="auto">自动清理</option>
          <option value="keep">保留所有</option>
        </select>
      </SettingsRow>

      <SettingsRow label="缓存容量上限" status="active">
        <select className="input" value={String(cacheMaxSizeGB)} onChange={(e) => { setCacheMaxSizeGB(Number(e.target.value)); setHasChanges(true); }}>
          <option value="5">5 GB</option>
          <option value="10">10 GB</option>
          <option value="20">20 GB</option>
          <option value="50">50 GB</option>
        </select>
      </SettingsRow>
    </SettingsPageLayout>
  );
}
