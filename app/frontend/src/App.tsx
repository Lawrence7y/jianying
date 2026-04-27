import React, { useState, useEffect } from 'react';
import { useProjectStore } from './store/projectStore';
import { useSettingsStore } from './store/settingsStore';
import AppShell from './components/layout/AppShell';
import SaveGuard from './components/SaveGuard';
import ErrorBoundary from './components/ErrorBoundary';
import FirstLaunchWizard from './components/FirstLaunchWizard';
import { createDemoProject } from '@core/demo-project/demoProjectFactory';

function WelcomeOverlay({ onNew, onOpen, onDemo }: { onNew: () => void; onOpen: () => void; onDemo: () => void }) {
  return (
    <div className="welcome-overlay">
      <div className="welcome-card">
        <h1>AI 剪辑工作台</h1>
        <p className="welcome-desc">AI 驱动的剪映级工作流编辑器</p>
        <div className="welcome-actions">
          <button className="btn btn-primary btn-large" onClick={onNew}>新建项目</button>
          <button className="btn btn-large" onClick={onOpen}>打开项目</button>
          <button className="btn btn-large" onClick={onDemo}>打开示例项目</button>
        </div>
      </div>
    </div>
  );
}

function useAutoSave() {
  const isDirty = useProjectStore((s) => s.isDirty);
  const saveProject = useProjectStore((s) => s.saveProject);
  const autoSave = useSettingsStore((s) => s.general.autoSave);
  const intervalMin = useSettingsStore((s) => s.general.autoSaveIntervalMin);

  useEffect(() => {
    if (!autoSave || intervalMin <= 0) return;
    const timer = setInterval(() => {
      if (isDirty) {
        saveProject().catch(() => {});
      }
    }, intervalMin * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoSave, intervalMin, isDirty, saveProject]);
}

export default function App() {
  const projectOpened = useProjectStore((s) => s.projectOpened);
  const createProject = useProjectStore((s) => s.createProject);
  const openProject = useProjectStore((s) => s.openProject);
  const [isDemoProject, setIsDemoProject] = useState(false);

  useAutoSave();

  const openDemoProject = () => {
    const demoProject = createDemoProject();
    useProjectStore.setState({
      projectOpened: true,
      projectFile: demoProject,
      projectFilePath: null,
      isDirty: false,
    });
    setIsDemoProject(true);
  };

  return (
    <ErrorBoundary>
      {!projectOpened
        ? <><WelcomeOverlay onNew={createProject} onOpen={openProject} onDemo={openDemoProject} /><FirstLaunchWizard /></>
        : <>
            {isDemoProject && (
              <div style={{
                background: '#fefce8', borderBottom: '1px solid #fde68a',
                padding: '8px 16px', fontSize: 12, color: '#92400e',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                📌 示例项目 — 使用演示数据，部分功能受限。请导入真实素材后使用完整功能。
                <button onClick={() => setIsDemoProject(false)} style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: '#92400e' }}>✕</button>
              </div>
            )}
            <AppShell /><SaveGuard />
          </>
      }
    </ErrorBoundary>
  );
}
