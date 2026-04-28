import React from 'react';
import { Film, Music, Sparkles, Layers, Check } from 'lucide-react';

export type ExportTarget = 'video' | 'jianying' | 'audio' | 'batch';

interface ExportTargetCardProps {
  target: ExportTarget;
  selected: boolean;
  onClick: () => void;
}

const targetMeta: Record<ExportTarget, { title: string; description: string; icon: React.ElementType }> = {
  jianying: { title: '剪映草稿', description: '导出到剪映专业版编辑', icon: Sparkles },
  video: { title: '本地视频 (MP4)', description: '导出为 MP4/MOV 文件', icon: Film },
  audio: { title: '本地音频 (MP3)', description: '导出为 MP3/WAV 文件', icon: Music },
  batch: { title: '批量导出', description: '一次生成多个格式', icon: Layers },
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
