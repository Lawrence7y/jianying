import type { JianyingCompatibilityReport } from './types';

export function checkJianyingCompatibility(project: {
  timeline?: any;
  media?: any[];
}, options?: { 
  multiSourceSupported?: boolean;
  targetVersion?: string;
}): JianyingCompatibilityReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const unsupportedFeatures: string[] = [];

  const multiSourceSupported = options?.multiSourceSupported ?? true; // AIEdit supports multi-source drafts by default
  const targetVersion = options?.targetVersion ?? 'jianying-windows-5.9';

  const timeline = project.timeline;
  const media = project.media ?? [];

  if (!timeline || !timeline.tracks || timeline.tracks.every((t: any) => !t.clips || t.clips.length === 0)) {
    errors.push('时间线为空');
    return { ok: false, errors, warnings, unsupportedFeatures };
  }

  let hasVideoTrack = false;
  for (const track of timeline.tracks) {
    if (track.type === 'video') {
      if (hasVideoTrack) { errors.push('不支持多视频轨'); }
      hasVideoTrack = true;
    }
    if (track.type === 'image') { unsupportedFeatures.push('图片轨'); }

    for (const clip of (track.clips || [])) {
      if (clip.type === 'image' || clip.type === 'generated') {
        unsupportedFeatures.push(`不支持的 clip 类型: ${clip.type}`);
        errors.push(`不支持的 clip 类型: ${clip.type} (${clip.id})`);
      }
      if (clip.type === 'subtitle') {
        if (!clip.text || !clip.text.trim()) {
          warnings.push(`字幕片段 ${clip.id} 文本为空`);
        }
      }
    }
  }

  const clipMediaIds = new Set<string>();
  for (const track of timeline.tracks) {
    for (const clip of (track.clips || [])) {
      if (clip.mediaId) clipMediaIds.add(clip.mediaId);
    }
  }

  const mediaMap = new Map(media.map((m: any) => [m.id, m]));
  for (const mid of clipMediaIds) {
    const m = mediaMap.get(mid);
    if (!m) { errors.push(`素材 ${mid} 不存在`); continue; }
    if (m.isMock) { errors.push(`mock/demo 素材 ${mid} 不能导出为剪映草稿`); }
    if (m.missing) { errors.push(`素材 ${mid} 已丢失，请重新定位`); }
    if (m.path && m.path.startsWith('demo://')) { errors.push(`demo 素材 ${mid} 不能导出为剪映草稿`); }
  }

  // V0.7: multi-media source detection
  const videoTrack = timeline?.tracks.find((t: any) => t.type === 'video');
  if (videoTrack) {
    const videoMediaIds = new Set<string>();
    for (const clip of (videoTrack.clips || [])) {
      if (clip.mediaId) videoMediaIds.add(clip.mediaId);
    }
    if (videoMediaIds.size > 1) {
      // Phase: multi-source support is now considered experimental
      // Only add a warning, not an error
      warnings.push(`检测到多素材草稿 (${videoMediaIds.size} 个素材)。多素材导出目前处于实验性支持阶段，如遇到问题请反馈。`);
    }
  }

  return { ok: errors.length === 0, errors, warnings, unsupportedFeatures };
}
