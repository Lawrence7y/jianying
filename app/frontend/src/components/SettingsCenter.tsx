import React from 'react';
import { useUIStore } from '../store/uiStore';
import SettingsSidebar from './settings/SettingsSidebar';
import GeneralSettingsPage from './settings/GeneralSettingsPage';
import AiSettingsPage from './settings/AiSettingsPage';
import TimelineSettingsPage from './settings/TimelineSettingsPage';
import TranscriptionSettingsPage from './settings/TranscriptionSettingsPage';
import ExportSettingsPage from './settings/ExportSettingsPage';
import ShortcutSettingsPage from './settings/ShortcutSettingsPage';
import IntegrationSettingsPage from './settings/IntegrationSettingsPage';

export default function SettingsCenter() {
  const settingsTab = useUIStore((s) => s.settingsTab);

  return (
    <div className="settings-center">
      <SettingsSidebar />
      <div className="settings-center-content">
        {settingsTab === 'general' && <GeneralSettingsPage />}
        {settingsTab === 'ai' && <AiSettingsPage />}
        {settingsTab === 'timeline' && <TimelineSettingsPage />}
        {settingsTab === 'transcription' && <TranscriptionSettingsPage />}
        {settingsTab === 'export' && <ExportSettingsPage />}
        {settingsTab === 'shortcuts' && <ShortcutSettingsPage />}
        {settingsTab === 'integration' && <IntegrationSettingsPage />}
      </div>
    </div>
  );
}
