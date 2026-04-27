import React, { useState, useEffect } from 'react';
import { useSettingsStore } from '../../store/settingsStore';
import SettingsPageLayout, { SettingsRow, Toggle } from './SettingsPageLayout';

const DEFAULT_TRANSCRIPTION = {
  language: 'auto',
  wordTimestamp: false,
  sentenceTimestamp: true,
  speakerDiarization: false,
  punctuationRestore: true,
  oralCorrection: true,
  subtitleMaxLines: 2,
  subtitleMaxChars: 20,
  glossaryPath: '',
  noiseSuppression: true,
  vadThreshold: 0.5,
  subtitleStyle: 'default',
};

export default function TranscriptionSettingsPage() {
  const store = useSettingsStore();
  const [modelSize, setModelSize] = useState(store.modelSize);
  const [transcription, setTranscription] = useState(store.transcription);
  const [hasChanges, setHasChanges] = useState(false);

  useEffect(() => {
    setModelSize(store.modelSize);
    setTranscription(store.transcription);
  }, [store.modelSize, store.transcription]);

  const update = (patch: Partial<typeof transcription>) => {
    setTranscription((prev) => ({ ...prev, ...patch }));
    setHasChanges(true);
  };

  const handleSave = () => {
    useSettingsStore.setState({ modelSize, transcription });
    store.saveGlobalSettings();
    setHasChanges(false);
  };

  const handleCancel = () => {
    setModelSize(store.modelSize);
    setTranscription(store.transcription);
    setHasChanges(false);
  };

  const handleReset = () => {
    setModelSize('base');
    setTranscription(DEFAULT_TRANSCRIPTION);
    setHasChanges(true);
  };

  return (
    <SettingsPageLayout title="转写设置" onSave={handleSave} onCancel={handleCancel} onReset={handleReset} hasChanges={hasChanges}>
      <SettingsRow label="识别模型" status="active">
        <select className="input" value={modelSize} onChange={(e) => { setModelSize(e.target.value); setHasChanges(true); }}>
          <option value="tiny">tiny</option>
          <option value="base">base</option>
          <option value="small">small</option>
          <option value="medium">medium</option>
        </select>
      </SettingsRow>

      <SettingsRow label="语言识别" status="stored_only">
        <select className="input" value={transcription.language} onChange={(e) => update({ language: e.target.value })}>
          <option value="auto">自动检测</option>
          <option value="zh">中文</option>
          <option value="en">English</option>
          <option value="ja">日本語</option>
          <option value="ko">한국어</option>
        </select>
      </SettingsRow>

      <SettingsRow label="词级时间戳" status="stored_only">
        <Toggle checked={transcription.wordTimestamp} onChange={(v) => update({ wordTimestamp: v })} />
      </SettingsRow>

      <SettingsRow label="句级时间戳" status="stored_only">
        <Toggle checked={transcription.sentenceTimestamp} onChange={(v) => update({ sentenceTimestamp: v })} />
      </SettingsRow>

      <SettingsRow label="说话人分离" status="stored_only">
        <Toggle checked={transcription.speakerDiarization} onChange={(v) => update({ speakerDiarization: v })} />
      </SettingsRow>

      <SettingsRow label="标点恢复" status="stored_only">
        <Toggle checked={transcription.punctuationRestore} onChange={(v) => update({ punctuationRestore: v })} />
      </SettingsRow>

      <SettingsRow label="口语修正" status="stored_only">
        <Toggle checked={transcription.oralCorrection} onChange={(v) => update({ oralCorrection: v })} />
      </SettingsRow>

      <SettingsRow label="字幕最大行数" status="stored_only">
        <select className="input" value={transcription.subtitleMaxLines} onChange={(e) => update({ subtitleMaxLines: Number(e.target.value) })}>
          <option value={1}>1</option>
          <option value={2}>2</option>
          <option value={3}>3</option>
        </select>
      </SettingsRow>

      <SettingsRow label="单行最大字数" status="stored_only">
        <select className="input" value={transcription.subtitleMaxChars} onChange={(e) => update({ subtitleMaxChars: Number(e.target.value) })}>
          <option value={10}>10</option>
          <option value={15}>15</option>
          <option value={20}>20</option>
          <option value={25}>25</option>
          <option value={30}>30</option>
        </select>
      </SettingsRow>

      <SettingsRow label="术语热词表" status="stored_only">
        <input className="input" type="text" value={transcription.glossaryPath} onChange={(e) => update({ glossaryPath: e.target.value })} placeholder="选择术语表文件" style={{ flex: 1, maxWidth: 300 }} />
        <button className="btn" onClick={async () => {
          const api = window.electronAPI;
          if (!api) return;
          const dir = await api.selectDirectory();
          if (dir) update({ glossaryPath: dir });
        }}>选择</button>
      </SettingsRow>

      <SettingsRow label="噪声抑制" status="stored_only">
        <Toggle checked={transcription.noiseSuppression} onChange={(v) => update({ noiseSuppression: v })} />
      </SettingsRow>

      <SettingsRow label="VAD 静音阈值" status="stored_only">
        <input className="input" type="range" min={0} max={1} step={0.1} value={transcription.vadThreshold} onChange={(e) => update({ vadThreshold: Number(e.target.value) })} style={{ width: 120 }} />
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', minWidth: 32 }}>{transcription.vadThreshold}</span>
      </SettingsRow>

      <SettingsRow label="自动生成字幕样式" status="stored_only">
        <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="radio" name="subtitleStyle" checked={transcription.subtitleStyle === 'default'} onChange={() => update({ subtitleStyle: 'default' })} />
            默认
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="radio" name="subtitleStyle" checked={transcription.subtitleStyle === 'minimal'} onChange={() => update({ subtitleStyle: 'minimal' })} />
            极简
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="radio" name="subtitleStyle" checked={transcription.subtitleStyle === 'karaoke'} onChange={() => update({ subtitleStyle: 'karaoke' })} />
            卡拉OK
          </label>
        </div>
      </SettingsRow>
    </SettingsPageLayout>
  );
}
