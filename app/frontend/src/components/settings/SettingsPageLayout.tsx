import React from 'react';

export type SettingStatus = 'active' | 'stored_only' | 'placeholder';

interface SettingsPageLayoutProps {
  title: string;
  children: React.ReactNode;
  onSave: () => void;
  onCancel: () => void;
  onReset: () => void;
  hasChanges: boolean;
}

export default function SettingsPageLayout({
  title, children, onSave, onCancel, onReset, hasChanges,
}: SettingsPageLayoutProps) {
  return (
    <div className="settings-page">
      <h2 className="settings-page-title">{title}</h2>
      <div className="settings-page-content">{children}</div>
      <div className="settings-page-footer">
        <button className="btn" onClick={onReset}>恢复默认</button>
        <button className="btn" onClick={onCancel} disabled={!hasChanges}>取消</button>
        <button className="btn btn-primary" onClick={onSave} disabled={!hasChanges}>保存设置</button>
      </div>
    </div>
  );
}

interface SettingsRowProps {
  label: string;
  status?: SettingStatus;
  children: React.ReactNode;
}

export function SettingsRow({ label, status, children }: SettingsRowProps) {
  const statusLabel: Record<SettingStatus, string> = {
    active: '已接入',
    stored_only: '保存偏好',
    placeholder: '即将支持',
  };

  return (
    <div className="settings-row">
      <div className="settings-row-label">
        <span>{label}</span>
        {status && (
          <span className={`settings-row-status ${status}`}>{statusLabel[status]}</span>
        )}
      </div>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`settings-toggle ${checked ? 'checked' : ''}`}
      onClick={() => onChange(!checked)}
      type="button"
    >
      <span className="settings-toggle-knob" />
    </button>
  );
}
