import React from 'react';
import { useUIStore } from '../../store/uiStore';
import TopBar from './TopBar';
import MainWorkspace from '../../pages/MainWorkspace';
import SettingsCenter from '../SettingsCenter';
import ExportCenter from '../ExportCenter';

export default function AppShell() {
  const currentView = useUIStore((s) => s.currentView);

  return (
    <div className="app-shell">
      <TopBar />
      <main className="app-shell-main">
        {currentView === 'workspace' && <MainWorkspace />}
        {currentView === 'settings' && <SettingsCenter />}
        {currentView === 'export' && <ExportCenter mode="page" />}
      </main>
    </div>
  );
}
