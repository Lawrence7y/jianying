import React from 'react';
import { Settings, Upload, Menu } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import TaskIndicator from '../TaskIndicator';

export default function TopBar() {
  const currentView = useUIStore((s) => s.currentView);
  const setCurrentView = useUIStore((s) => s.setCurrentView);
  const saveProject = useProjectStore((s) => s.saveProject);

  const isSettings = currentView === 'settings';
  const isExport = currentView === 'export';

  return (
    <header className="app-topbar">
      <div className="app-topbar-left">
        <span className="app-topbar-title">AI 剪辑工作台</span>
      </div>
      <div className="app-topbar-actions">
        <TaskIndicator />
        <button
          className={`app-topbar-btn ${isSettings ? 'active' : ''}`}
          onClick={() => setCurrentView(isSettings ? 'workspace' : 'settings')}
        >
          <Settings size={16} />
          <span>设置</span>
        </button>
        <button
          className={`app-topbar-btn ${isExport ? 'active' : ''}`}
          onClick={() => setCurrentView(isExport ? 'workspace' : 'export')}
        >
          <Upload size={16} />
          <span>导出</span>
        </button>
        <button className="app-topbar-btn" onClick={saveProject}>保存</button>
        <button className="app-topbar-btn menu-btn">
          <Menu size={16} />
        </button>
      </div>
    </header>
  );
}
