import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';

const DEFAULT_EXPORT = {
  frameRate: 'auto',
  videoBitrate: 'auto',
  openFolderAfterExport: true,
  notifyOnComplete: true,
  autoQueueExport: false,
  overwritePolicy: 'ask',
  attachJianyingDraft: false,
  attachCliSkill: false,
  backgroundExportPolicy: 'auto',
  autoOpenJianyingAfterExport: true,
};

export default function ExportSettingsPage() {
  const store = useSettingsStore();
  const [defaultFormat, setDefaultFormat] = useState(store.defaultFormat);
  const [defaultPreset, setDefaultPreset] = useState(store.defaultPreset);
  const [defaultCodec, setDefaultCodec] = useState(store.defaultCodec);
  const [defaultExportPath, setDefaultExportPath] = useState(store.defaultExportPath);
  const [audioBitrate, setAudioBitrate] = useState(store.audioBitrate);
  const [audioSampleRate, setAudioSampleRate] = useState(store.audioSampleRate);
  const [exportSettings, setExportSettings] = useState(store.exportSettings);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    setDefaultFormat(store.defaultFormat);
    setDefaultPreset(store.defaultPreset);
    setDefaultCodec(store.defaultCodec);
    setDefaultExportPath(store.defaultExportPath);
    setAudioBitrate(store.audioBitrate);
    setAudioSampleRate(store.audioSampleRate);
    setExportSettings(store.exportSettings);
  }, [store.defaultFormat, store.defaultPreset, store.defaultCodec, store.defaultExportPath, store.audioBitrate, store.audioSampleRate, store.exportSettings]);

  const updateExport = (patch: Partial<typeof exportSettings>) => {
    setExportSettings((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const handleSave = () => {
    useSettingsStore.setState({
      defaultFormat,
      defaultPreset,
      defaultCodec,
      defaultExportPath,
      audioBitrate,
      audioSampleRate,
      exportSettings,
    });
    store.saveGlobalSettings();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setDefaultFormat(store.defaultFormat);
    setDefaultPreset(store.defaultPreset);
    setDefaultCodec(store.defaultCodec);
    setDefaultExportPath(store.defaultExportPath);
    setAudioBitrate(store.audioBitrate);
    setAudioSampleRate(store.audioSampleRate);
    setExportSettings(store.exportSettings);
    setHasChanges(false);
  };

  const handleReset = () => {
    setDefaultFormat('mp4');
    setDefaultPreset('1080p');
    setDefaultCodec('h264');
    setDefaultExportPath('');
    setAudioBitrate('192');
    setAudioSampleRate('48000');
    setExportSettings(DEFAULT_EXPORT);
    setHasChanges(true);
  };

  return (
    <SettingsPageLayout title="导出设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <SettingsRow label="默认导出格式" status="active">
        <select className="input" value={defaultFormat} onChange={(e) => { setDefaultFormat(e.target.value as typeof defaultFormat); setHasChanges(true); }}>
          <option value="mp4">MP4</option>
          <option value="mov">MOV</option>
          <option value="mp3">MP3</option>
          <option value="wav">WAV</option>
        </select>
      </SettingsRow>

      <SettingsRow label="默认分辨率" status="active">
        <select className="input" value={defaultPreset} onChange={(e) => { setDefaultPreset(e.target.value as typeof defaultPreset); setHasChanges(true); }}>
          <option value="720p">720p</option>
          <option value="1080p">1080p</option>
          <option value="source">原始分辨率</option>
        </select>
      </SettingsRow>

      <SettingsRow label="帧率" status="stored_only">
        <select className="input" value={exportSettings.frameRate} onChange={(e) => updateExport({ frameRate: e.target.value })}>
          <option value="auto">自动</option>
          <option value="24">24 fps</option>
          <option value="25">25 fps</option>
          <option value="30">30 fps</option>
          <option value="60">60 fps</option>
        </select>
      </SettingsRow>

      <SettingsRow label="编码" status="active">
        <select className="input" value={defaultCodec} onChange={(e) => { setDefaultCodec(e.target.value as typeof defaultCodec); setHasChanges(true); }}>
          <option value="h264">H.264</option>
          <option value="h265">H.265</option>
          <option value="copy">复制</option>
        </select>
      </SettingsRow>

      <SettingsRow label="视频码率" status="stored_only">
        <select className="input" value={exportSettings.videoBitrate} onChange={(e) => updateExport({ videoBitrate: e.target.value })}>
          <option value="auto">自动</option>
          <option value="2M">2 Mbps</option>
          <option value="4M">4 Mbps</option>
          <option value="8M">8 Mbps</option>
          <option value="12M">12 Mbps</option>
        </select>
      </SettingsRow>

      <SettingsRow label="音频采样率" status="active">
        <select className="input" value={audioSampleRate} onChange={(e) => { setAudioSampleRate(e.target.value); setHasChanges(true); }}>
          <option value="44100">44100 Hz</option>
          <option value="48000">48000 Hz</option>
        </select>
      </SettingsRow>

      <SettingsRow label="音频码率" status="active">
        <select className="input" value={audioBitrate} onChange={(e) => { setAudioBitrate(e.target.value); setHasChanges(true); }}>
          <option value="128">128 kbps</option>
          <option value="192">192 kbps</option>
          <option value="256">256 kbps</option>
          <option value="320">320 kbps</option>
        </select>
      </SettingsRow>

      <SettingsRow label="导出后打开文件夹" status="stored_only">
        <Toggle checked={exportSettings.openFolderAfterExport} onChange={(v) => updateExport({ openFolderAfterExport: v })} />
      </SettingsRow>

      <SettingsRow label="导出完成提示" status="stored_only">
        <Toggle checked={exportSettings.notifyOnComplete} onChange={(v) => updateExport({ notifyOnComplete: v })} />
      </SettingsRow>

      <SettingsRow label="加入队列默认开启" status="stored_only">
        <Toggle checked={exportSettings.autoQueueExport} onChange={(v) => updateExport({ autoQueueExport: v })} />
      </SettingsRow>

      <SettingsRow label="覆盖同名文件" status="stored_only">
        <select className="input" value={exportSettings.overwritePolicy} onChange={(e) => updateExport({ overwritePolicy: e.target.value })}>
          <option value="ask">每次询问</option>
          <option value="always">总是覆盖</option>
          <option value="never">从不覆盖</option>
        </select>
      </SettingsRow>

      <SettingsRow label="默认导出路径" status="active">
        <input className="input" type="text" value={defaultExportPath} onChange={(e) => { setDefaultExportPath(e.target.value); setHasChanges(true); }} placeholder="选择默认导出目录" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={async () => {
          const api = window.electronAPI;
          if (!api) return;
          const dir = await api.selectDirectory();
          if (dir) { setDefaultExportPath(dir); setHasChanges(true); }
        }}>选择文件夹</button>
      </SettingsRow>

      <SettingsRow label="剪映草稿附加导出" status="stored_only">
        <Toggle checked={exportSettings.attachJianyingDraft} onChange={(v) => updateExport({ attachJianyingDraft: v })} />
      </SettingsRow>

      <SettingsRow label="CLI/Skill 工程包导出" status="stored_only">
        <Toggle checked={exportSettings.attachCliSkill} onChange={(v) => updateExport({ attachCliSkill: v })} />
      </SettingsRow>

      <SettingsRow label="导出剪映草稿后自动打开剪映" status="active">
        <Toggle checked={exportSettings.autoOpenJianyingAfterExport ?? true} onChange={(v) => updateExport({ autoOpenJianyingAfterExport: v })} />
      </SettingsRow>

      <SettingsRow label="后台导出策略" status="stored_only">
        <select className="input" value={exportSettings.backgroundExportPolicy} onChange={(e) => updateExport({ backgroundExportPolicy: e.target.value })}>
          <option value="auto">自动</option>
          <option value="foreground">前台导出</option>
          <option value="background">后台导出</option>
        </select>
      </SettingsRow>
    </SettingsPageLayout>
  );
}
