import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';

const DEFAULT_TIMELINE = {
  snap: true,
  defaultTrackHeight: 'medium' as const,
  autoAlign: true,
  dragSensitivity: 1,
  timelineDensity: 'medium' as const,
  showVideoTrack: true,
  showAudioTrack: true,
  wheelZoom: 'ctrl',
  playheadFollow: 'smooth',
  autoSelectAfterSplit: true,
  doubleClickBehavior: 'play',
  showSubtitleTrack: true,
  thumbnailDensity: 'medium' as const,
  waveformDisplay: true,
  previewCachePolicy: 'auto',
};

export default function TimelineSettingsPage() {
  const store = useSettingsStore();
  const [timeline, setTimeline] = useState(store.timeline);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    setTimeline(store.timeline);
  }, [store.timeline]);

  const update = (patch: Partial<typeof timeline>) => {
    setTimeline((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const handleSave = () => {
    useSettingsStore.setState({ timeline });
    store.saveGlobalSettings();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setTimeline(store.timeline);
    setHasChanges(false);
  };

  const handleReset = () => {
    setTimeline(DEFAULT_TIMELINE);
    setHasChanges(true);
  };

  const leftRows = (
    <>
      <SettingsRow label="吸附" status="stored_only">
        <Toggle checked={timeline.snap} onChange={(v) => update({ snap: v })} />
      </SettingsRow>
      <SettingsRow label="默认轨道高度" status="stored_only">
        <select className="input" value={timeline.defaultTrackHeight} onChange={(e) => update({ defaultTrackHeight: e.target.value as typeof timeline.defaultTrackHeight })}>
          <option value="small">小</option>
          <option value="medium">中</option>
          <option value="large">大</option>
        </select>
      </SettingsRow>
      <SettingsRow label="自动对齐" status="stored_only">
        <Toggle checked={timeline.autoAlign} onChange={(v) => update({ autoAlign: v })} />
      </SettingsRow>
      <SettingsRow label="拖动灵敏度" status="stored_only">
        <input className="input" type="range" min={0.5} max={3} step={0.5} value={timeline.dragSensitivity} onChange={(e) => update({ dragSensitivity: Number(e.target.value) })} style={{ width: 120 }} />
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', minWidth: 24 }}>{timeline.dragSensitivity}x</span>
      </SettingsRow>
      <SettingsRow label="时间轴刻度密度" status="stored_only">
        <select className="input" value={timeline.timelineDensity} onChange={(e) => update({ timelineDensity: e.target.value as typeof timeline.timelineDensity })}>
          <option value="low">稀疏</option>
          <option value="medium">适中</option>
          <option value="high">密集</option>
        </select>
      </SettingsRow>
      <SettingsRow label="默认显示视频轨" status="stored_only">
        <Toggle checked={timeline.showVideoTrack} onChange={(v) => update({ showVideoTrack: v })} />
      </SettingsRow>
      <SettingsRow label="默认显示音频轨" status="stored_only">
        <Toggle checked={timeline.showAudioTrack} onChange={(v) => update({ showAudioTrack: v })} />
      </SettingsRow>
    </>
  );

  const rightRows = (
    <>
      <SettingsRow label="滚轮缩放" status="stored_only">
        <select className="input" value={timeline.wheelZoom} onChange={(e) => update({ wheelZoom: e.target.value })}>
          <option value="none">无</option>
          <option value="ctrl">Ctrl + 滚轮</option>
          <option value="alt">Alt + 滚轮</option>
          <option value="always">直接滚轮</option>
        </select>
      </SettingsRow>
      <SettingsRow label="播放头跟随" status="stored_only">
        <select className="input" value={timeline.playheadFollow} onChange={(e) => update({ playheadFollow: e.target.value })}>
          <option value="none">不跟随</option>
          <option value="smooth">平滑跟随</option>
          <option value="jump">跳切跟随</option>
        </select>
      </SettingsRow>
      <SettingsRow label="分割后自动选中" status="stored_only">
        <Toggle checked={timeline.autoSelectAfterSplit} onChange={(v) => update({ autoSelectAfterSplit: v })} />
      </SettingsRow>
      <SettingsRow label="双击行为" status="stored_only">
        <select className="input" value={timeline.doubleClickBehavior} onChange={(e) => update({ doubleClickBehavior: e.target.value })}>
          <option value="play">播放</option>
          <option value="rename">重命名</option>
          <option value="trim">裁剪</option>
        </select>
      </SettingsRow>
      <SettingsRow label="默认显示字幕轨" status="stored_only">
        <Toggle checked={timeline.showSubtitleTrack} onChange={(v) => update({ showSubtitleTrack: v })} />
      </SettingsRow>
      <SettingsRow label="缩略图密度" status="stored_only">
        <select className="input" value={timeline.thumbnailDensity} onChange={(e) => update({ thumbnailDensity: e.target.value as typeof timeline.thumbnailDensity })}>
          <option value="low">低</option>
          <option value="medium">中</option>
          <option value="high">高</option>
        </select>
      </SettingsRow>
      <SettingsRow label="波形显示" status="stored_only">
        <Toggle checked={timeline.waveformDisplay} onChange={(v) => update({ waveformDisplay: v })} />
      </SettingsRow>
      <SettingsRow label="预览缓存策略" status="stored_only">
        <select className="input" value={timeline.previewCachePolicy} onChange={(e) => update({ previewCachePolicy: e.target.value })}>
          <option value="auto">自动</option>
          <option value="aggressive">积极缓存</option>
          <option value="minimal">最小缓存</option>
        </select>
      </SettingsRow>
    </>
  );

  return (
    <SettingsPageLayout title="时间线设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <div className="timeline-settings-grid">
        <div className="timeline-settings-col">{leftRows}</div>
        <div className="timeline-settings-col">{rightRows}</div>
      </div>
    </SettingsPageLayout>
  );
}
