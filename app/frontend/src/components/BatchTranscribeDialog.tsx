import React, { useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import { transcribeAudio } from '../services/backendClient';
import type { TranscriptDocument } from '@core/project-model';

interface BatchTranscribeDialogProps {
  onClose: () => void;
}

interface BatchProgress {
  total: number;
  completed: number;
  failed: number;
  currentMediaId: string | null;
}

export default function BatchTranscribeDialog({ onClose }: BatchTranscribeDialogProps) {
  const projectFile = useProjectStore((s) => s.projectFile);
  const addTranscript = useProjectStore((s) => s.addTranscript);
  const saveProject = useProjectStore((s) => s.saveProject);
  const { createTask, markRunning, markSuccess, markFailed, getTask } = useTaskStore();

  const media = (projectFile?.media ?? []).filter((m) => m.type === 'video');
  const transcripts = projectFile?.transcripts ?? [];

  const [checked, setChecked] = useState<Set<string>>(
    new Set(media.map((m) => m.id)),
  );
  const [mode, setMode] = useState<'skip' | 'overwrite'>('skip');
  const [pending, setPending] = useState(false);
  const [progress, setProgress] = useState<BatchProgress>({
    total: 0,
    completed: 0,
    failed: 0,
    currentMediaId: null,
  });

  function hasTranscriptForMedia(mediaId: string): boolean {
    return transcripts.some((t) => t.mediaId === mediaId && t.segments.length > 0);
  }

  const handleStart = async () => {
    const settings = useSettingsStore.getState();
    const toProcess =
      mode === 'skip'
        ? [...checked].filter((id) => !hasTranscriptForMedia(id))
        : [...checked];

    if (toProcess.length === 0) {
      onClose();
      return;
    }

    setPending(true);
    setProgress({ total: toProcess.length, completed: 0, failed: 0, currentMediaId: null });

    let completed = 0;
    let failed = 0;

    for (const mediaId of toProcess) {
      const m = media.find((m) => m.id === mediaId);
      if (!m) continue;

      setProgress({ total: toProcess.length, completed, failed, currentMediaId: mediaId });

      const task = createTask('transcribe', { mediaId });
      markRunning(task.id);
      const runId = getTask(task.id)?.runId || '';

      try {
        const result = await transcribeAudio(m.path, {
          provider: settings.provider,
          pythonPath: settings.pythonPath,
          modelSize: settings.modelSize,
          whisperServiceUrl: settings.whisperServiceUrl,
          sourceDuration: m.duration,
          sourcePath: m.path,
        });

        const currentTask = getTask(task.id);
        if (!currentTask || currentTask.runId !== runId || currentTask.status === 'cancelled') {
          continue;
        }

        const isMock = result.source === 'mock';

        const doc: TranscriptDocument = {
          id: `transcript_${Date.now().toString(36)}`,
          mediaId,
          language: 'zh',
          model: isMock ? 'mock' : 'whisper',
          status: 'done',
          segments: result.segments.map((seg) => ({
            id: seg.id,
            start: seg.start,
            end: seg.end,
            text: seg.text,
            words: seg.words?.map((w) => ({
              id: w.id,
              start: w.start,
              end: w.end,
              text: w.text,
              confidence: w.confidence,
            })),
          })),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        addTranscript(doc);
        completed++;

        if (isMock) {
          markSuccess(task.id, '使用演示数据完成');
          const t = getTask(task.id);
          if (t) {
            t.source = 'mock';
            useProjectStore.getState().upsertTask(t);
            useProjectStore.getState().markTaskDirty();
          }
        } else {
          markSuccess(task.id, '转写完成');
        }
      } catch (e: any) {
        const currentTask = getTask(task.id);
        if (currentTask && currentTask.runId === runId && currentTask.status !== 'cancelled') {
          markFailed(task.id, e.message || '转写失败');
        }
        failed++;
      }

      setProgress({ total: toProcess.length, completed, failed, currentMediaId: null });
    }

    await saveProject();
    setPending(false);
  };

  const completedTotal = progress.completed + progress.failed;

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
                  opacity: pending ? 0.5 : 1,
                }}
              >
                <input
                  type="checkbox"
                  checked={checked.has(m.id)}
                  disabled={pending}
                  onChange={(e) => {
                    const next = new Set(checked);
                    if (e.target.checked) next.add(m.id);
                    else next.delete(m.id);
                    setChecked(next);
                  }}
                />
                <span style={{ flex: 1, fontSize: 13 }}>
                  {m.name}
                  {progress.currentMediaId === m.id && (
                    <span style={{ color: '#3b82f6', marginLeft: 6, fontSize: 11 }}>
                      转写中...
                    </span>
                  )}
                </span>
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
              disabled={pending}
              onChange={(e) => setMode(e.target.value as any)}
            >
              <option value="skip">跳过已有转写</option>
              <option value="overwrite">全部重新转写</option>
            </select>
          </div>
        </div>
        {pending && (
          <div className="modal-body" style={{ paddingTop: 0 }}>
            <div style={{ fontSize: 13 }}>
              进度: {completedTotal} / {progress.total}
              {progress.failed > 0 && (
                <span style={{ color: '#e03a3a', marginLeft: 8 }}>
                  失败 {progress.failed}
                </span>
              )}
            </div>
            <div
              style={{
                height: 4,
                background: '#e5e7eb',
                borderRadius: 2,
                marginTop: 6,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${progress.total > 0 ? ((completedTotal / progress.total) * 100) : 0}%`,
                  background: '#3b82f6',
                  borderRadius: 2,
                  transition: 'width 0.3s ease',
                }}
              />
            </div>
          </div>
        )}
        <div className="modal-footer">
          <button className="btn" onClick={onClose} disabled={pending}>
            取消
          </button>
          <button
            className="btn btn-primary"
            onClick={handleStart}
            disabled={checked.size === 0 || pending}
          >
            {pending ? '转写中...' : '开始批量转写'}
          </button>
        </div>
      </div>
    </div>
  );
}
