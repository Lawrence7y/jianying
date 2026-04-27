import React from 'react';
import { Settings, Sparkles, SlidersHorizontal, Type, Upload, Keyboard, Plug } from 'lucide-react';
import { useUIStore, type SettingsTabKey } from '../../store/uiStore';

const TABS: { key: SettingsTabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'general', label: '常规', icon: <Settings size={18} /> },
  { key: 'ai', label: 'AI', icon: <Sparkles size={18} /> },
  { key: 'timeline', label: '时间线', icon: <SlidersHorizontal size={18} /> },
  { key: 'transcription', label: '转写', icon: <Type size={18} /> },
  { key: 'export', label: '导出', icon: <Upload size={18} /> },
  { key: 'shortcuts', label: '快捷键', icon: <Keyboard size={18} /> },
  { key: 'integration', label: '集成', icon: <Plug size={18} /> },
];

export default function SettingsSidebar() {
  const settingsTab = useUIStore((s) => s.settingsTab);
  const setSettingsTab = useUIStore((s) => s.setSettingsTab);

  return (
    <aside className="settings-sidebar">
      <div className="settings-sidebar-header">设置中心</div>
      <nav className="settings-sidebar-nav">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`settings-sidebar-item ${settingsTab === t.key ? 'active' : ''}`}
            onClick={() => setSettingsTab(t.key)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
