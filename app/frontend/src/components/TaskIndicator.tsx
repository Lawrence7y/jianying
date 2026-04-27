import React from 'react';
import { useTaskStore } from '../store/taskStore';

export default function TaskIndicator() {
  const running = useTaskStore((s) => s.getRunningTasks());
  const allTasks = useTaskStore((s) => s.getAllTasks());
  const failedCount = allTasks.filter((t) => t.status === 'failed' || t.status === 'interrupted').length;

  if (running.length === 0 && failedCount === 0) return null;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px',
      fontSize: 12, color: '#6b7280', borderLeft: '1px solid var(--color-border)',
    }}>
      {running.map((t) => (
        <span key={t.id} style={{ color: '#3b82f6' }}>
          {t.type === 'transcribe' ? '转写' : t.type === 'export_video' ? '导出视频' : t.type === 'export_audio' ? '导出音频' : '导入'} {t.progress}%
        </span>
      ))}
      {failedCount > 0 && running.length === 0 && (
        <span style={{ color: '#e03a3a' }}>{failedCount} 个任务失败</span>
      )}
    </div>
  );
}
