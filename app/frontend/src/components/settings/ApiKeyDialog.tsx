import React from 'react';

interface ApiKeyDialogProps {
  open: boolean;
  title: string;
  maskedKey?: string;
  saving?: boolean;
  onCancel: () => void;
  onSave: (apiKey: string) => Promise<void> | void;
}

export default function ApiKeyDialog({
  open,
  title,
  maskedKey,
  saving = false,
  onCancel,
  onSave,
}: ApiKeyDialogProps) {
  const [apiKey, setApiKey] = React.useState('');

  React.useEffect(() => {
    if (!open) setApiKey('');
  }, [open]);

  if (!open) return null;

  const handleCancel = () => {
    setApiKey('');
    onCancel();
  };

  const handleSave = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) return;
    await onSave(trimmed);
    setApiKey('');
  };

  return (
    <div className="modal-overlay api-key-dialog-overlay" onClick={handleCancel}>
      <div className="modal api-key-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">
          <p className="api-key-dialog-note">
            API Key 仅通过 Electron main process 保存；不会写入项目文件、诊断包或反馈内容。
          </p>
          {maskedKey && (
            <p className="api-key-dialog-current">当前状态：{maskedKey}</p>
          )}
          <input
            className="input"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="粘贴新的 API Key"
            autoFocus
          />
          <p className="api-key-dialog-warning">
            不要在截图、日志或反馈表中填写 API Key。
          </p>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={handleCancel} disabled={saving}>取消</button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving || !apiKey.trim()}>
            {saving ? '保存中...' : '保存 API Key'}
          </button>
        </div>
      </div>
    </div>
  );
}
