import React from 'react';
import { Film, Music, Sparkles, Layers, Check } from 'lucide-react';

export type ExportTarget = 'video' | 'jianying' | 'audio' | 'batch';

interface ExportTargetCardProps {
  target: ExportTarget;
  selected: boolean;
  onClick: () => void;
}

const targetMeta: Record<ExportTarget, { title: string; description: string; icon: React.ElementType }> = {
  video: { title: '成片视频', description: '导出为 MP4/MOV 格式', icon: Film },
  audio: { title: '音频', description: '导出为 MP3/WAV 格式', icon: Music },
  jianying: { title: '剪映草稿', description: '导出到剪映编辑', icon: Sparkles },
  batch: { title: '批量导出', description: '批量处理多个项目', icon: Layers },
};

export default function ExportTargetCard({ target, selected, onClick }: ExportTargetCardProps) {
  const meta = targetMeta[target];
  const Icon = meta.icon;

  return (
    <div className={`export-target-card ${selected ? 'selected' : ''}`} onClick={onClick}>
      {selected && (
        <div className="export-target-check">
          <Check size={14} strokeWidth={3} />
        </div>
      )}
      <Icon size={32} color={selected ? 'var(--color-primary)' : 'var(--color-text-secondary)'} />
      <span className="export-target-title">{meta.title}</span>
      <span className="export-target-desc">{meta.description}</span>
    </div>
  );
}
