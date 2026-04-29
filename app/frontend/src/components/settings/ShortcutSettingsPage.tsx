import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import SettingsPageLayout from './SettingsPageLayout';

const GROUPS = [
  {
    name: '播放控制',
    items: [
      { key: 'playPause', label: '播放 / 暂停', default: 'Space' },
      { key: 'prevFrame', label: '上一帧', default: 'Left' },
      { key: 'nextFrame', label: '下一帧', default: 'Right' },
      { key: 'goToStart', label: '跳到开头', default: 'Home' },
      { key: 'goToEnd', label: '跳到结尾', default: 'End' },
    ],
  },
  {
    name: '时间线编辑',
    items: [
      { key: 'split', label: '分割片段', default: 'S' },
      { key: 'delete', label: '删除片段', default: 'Delete' },
      { key: 'copy', label: '复制片段', default: 'Ctrl+C' },
      { key: 'paste', label: '粘贴片段', default: 'Ctrl+V' },
      { key: 'undo', label: '撤销', default: 'Ctrl+Z' },
      { key: 'redo', label: '重做', default: 'Ctrl+Y' },
    ],
  },
  {
    name: '片段操作',
    items: [
      { key: 'trimStart', label: '裁剪入点', default: 'I' },
      { key: 'trimEnd', label: '裁剪出点', default: 'O' },
      { key: 'selectAll', label: '全选', default: 'Ctrl+A' },
      { key: 'deselect', label: '取消选择', default: 'Esc' },
    ],
  },
  {
    name: '导出与设置',
    items: [
      { key: 'export', label: '快速导出', default: 'Ctrl+E' },
      { key: 'settings', label: '打开设置', default: 'Ctrl+,' },
    ],
  },
];

const IMPLEMENTED_SHORTCUTS = new Set(['split', 'delete', 'export', 'settings', 'undo', 'redo']);

export default function ShortcutSettingsPage() {
  const store = useSettingsStore();
  const [shortcuts, setShortcuts] = useState(store.shortcuts.shortcuts);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    setShortcuts(store.shortcuts.shortcuts);
  }, [store.shortcuts.shortcuts]);

  const handleSave = () => {
    useSettingsStore.setState({ shortcuts: { shortcuts } });
    store.saveGlobalSettings();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setShortcuts(store.shortcuts.shortcuts);
    setHasChanges(false);
  };

  const handleReset = () => {
    setShortcuts({});
    setHasChanges(true);
  };

  const updateShortcut = (key: string, value: string) => {
    setShortcuts((prev) => ({ ...prev, [key]: value }));
    setHasChanges(true);
  };

  return (
    <SettingsPageLayout title="快捷键设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <div style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: 12 }}>
        当前仅有部分快捷键已接入真实行为。标记为“未接入”的项目暂时只展示规划，不会随这里的修改立即生效。
      </div>
      {GROUPS.map((group) => (
        <div key={group.name} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-secondary)', margin: '12px 0 8px' }}>{group.name}</div>
          <div className="shortcut-table">
            <div className="shortcut-table-header">
              <span>命令</span>
              <span>默认快捷键</span>
              <span>当前快捷键</span>
              <span></span>
            </div>
            {group.items.map((item) => (
              (() => {
                const implemented = IMPLEMENTED_SHORTCUTS.has(item.key);
                return (
                  <div key={item.key} className="shortcut-table-row">
                    <span>{item.label}</span>
                    <span className="shortcut-default">{item.default}</span>
                    <input
                      className="input"
                      type="text"
                      value={shortcuts[item.key] || ''}
                      onChange={(e) => updateShortcut(item.key, e.target.value)}
                      placeholder={item.default}
                      disabled={!implemented}
                    />
                    <span
                      className={`settings-row-status ${implemented ? 'active' : 'placeholder'}`}
                      style={{
                        fontSize: 11,
                        padding: '1px 6px',
                        borderRadius: 4,
                        fontWeight: 500,
                        background: implemented ? '#dcfce7' : '#f3f4f6',
                        color: implemented ? '#16a34a' : '#6b7280',
                      }}
                    >
                      {implemented ? '已接入' : '未接入'}
                    </span>
                  </div>
                );
              })()
            ))}
          </div>
        </div>
      ))}
    </SettingsPageLayout>
  );
}
