import React, { useState } from 'react';
import { useProjectStore } from '../store/projectStore';

interface BatchTranscribeDialogProps {
  onClose: () => void;
}

export default function BatchTranscribeDialog({ onClose }: BatchTranscribeDialogProps) {
  const projectFile = useProjectStore((s) => s.projectFile);

  const media = (projectFile?.media ?? []).filter((m) => m.type === 'video');
  const transcripts = projectFile?.transcripts ?? [];

  const [checked, setChecked] = useState<Set<string>>(
    new Set(media.map((m) => m.id)),
  );
  const [mode, setMode] = useState<'skip' | 'overwrite'>('skip');

  function hasTranscriptForMedia(mediaId: string): boolean {
    return transcripts.some((t) => t.mediaId === mediaId && t.segments.length > 0);
  }

  const handleStart = () => {
    setChecked(new Set());
    onClose();
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal batch-transcribe-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>批量转写</h2>
        </div>
        <div className="modal-body">
          {media.length === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              没有可转写的视频素材
            </p>
          ) : (
            media.map((m) => (
              <label
                key={m.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 0',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={checked.has(m.id)}
                  onChange={(e) => {
                    const next = new Set(checked);
                    if (e.target.checked) next.add(m.id);
                    else next.delete(m.id);
                    setChecked(next);
                  }}
                />
                <span style={{ flex: 1, fontSize: 13 }}>{m.name}</span>
                {hasTranscriptForMedia(m.id) && (
                  <span style={{ fontSize: 11, color: '#16a34a' }}>已有转写</span>
                )}
              </label>
            ))
          )}
        </div>
        <div className="modal-body" style={{ paddingTop: 0 }}>
          <div className="settings-field">
            <span>转写选项</span>
            <select
              className="input"
              value={mode}
              onChange={(e) => setMode(e.target.value as any)}
            >
              <option value="skip">跳过已有转写</option>
              <option value="overwrite">全部重新转写</option>
            </select>
          </div>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={onClose}>
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={handleStart}
            disabled={checked.size === 0}
          >
            开始批量转写
          </button>
        </div>
      </div>
    </div>
  );
}
