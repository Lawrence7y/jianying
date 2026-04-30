import React, { useCallback, useEffect, useRef, useState } from 'react';
import { detectBeats, adaptBgm, type BeatDetectionResult, type BgmAdaptResult } from '../services/beatSyncService';
import { useTaskStore } from '../store/taskStore';

export default function BeatSyncPanel() {
  const [collapsed, setCollapsed] = useState(false);
  const [bgmPath, setBgmPath] = useState('');
  const [sensitivity, setSensitivity] = useState(0.5);
  const [detecting, setDetecting] = useState(false);
  const [beatResult, setBeatResult] = useState<BeatDetectionResult | null>(null);
  const [adaptResult, setAdaptResult] = useState<BgmAdaptResult | null>(null);
  const [adapting, setAdapting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const handleBrowse = useCallback(async () => {
    const api = window.electronAPI;
    if (!api) return;
    const filePath = await api.selectFilePath([
      { name: '音频文件', extensions: ['mp3', 'wav', 'aac', 'flac', 'ogg', 'm4a'] },
    ]);
    if (filePath) {
      setBgmPath(filePath);
      setBeatResult(null);
      setAdaptResult(null);
      setError(null);
    }
  }, []);

  const handleDetect = useCallback(async () => {
    if (!bgmPath) return;
    setDetecting(true);
    setError(null);
    try {
      const result = await detectBeats(bgmPath, sensitivity);
      setBeatResult(result);
      setAdaptResult(null);
    } catch (e: any) {
      setError(e.message || '节拍检测失败');
    }
    setDetecting(false);
  }, [bgmPath, sensitivity]);

  const handleAdapt = useCallback(async () => {
    if (!bgmPath) return;
    setAdapting(true);
    setError(null);
    try {
      const result = await adaptBgm(bgmPath, beatResult?.duration ?? 60);
      setAdaptResult(result);
    } catch (e: any) {
      setError(e.message || 'BGM适配失败');
    }
    setAdapting(false);
  }, [bgmPath, beatResult]);

  const handleOneClickSync = useCallback(async () => {
    if (!bgmPath) return;
    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
    const task = createTask('beat_sync');
    markRunning(task.id);
    setSyncing(true);
    setError(null);
    try {
      let adapt = adaptResult;
      if (!adapt) {
        adapt = await adaptBgm(bgmPath, beatResult?.duration ?? 60);
        setAdaptResult(adapt);
      }
      const resp = await fetch('http://127.0.0.1:8910/beat-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_path: bgmPath, sensitivity }),
      });
      const data = await resp.json();
      if (!data.success) throw new Error(data.error || '一键卡点失败');
      markSuccess(task.id, '一键卡点完成');
    } catch (e: any) {
      setError(e.message || '一键卡点失败');
      markFailed(task.id, e.message);
    }
    setSyncing(false);
  }, [bgmPath, sensitivity, beatResult, adaptResult]);

  const handleAlignBeats = useCallback(async () => {
    if (!beatResult) return;
    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
    const task = createTask('beat_align');
    markRunning(task.id);
    try {
      const resp = await fetch('http://127.0.0.1:8910/beat-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_path: bgmPath, mode: 'align', beats: beatResult.beats }),
      });
      const data = await resp.json();
      if (!data.success) throw new Error(data.error || '对齐失败');
      markSuccess(task.id, '节拍对齐完成');
    } catch (e: any) {
      markFailed(task.id, e.message);
    }
  }, [bgmPath, beatResult]);

  const handleAddTransitions = useCallback(async () => {
    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
    const task = createTask('beat_transitions');
    markRunning(task.id);
    try {
      const resp = await fetch('http://127.0.0.1:8910/beat-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_path: bgmPath, mode: 'transitions' }),
      });
      const data = await resp.json();
      if (!data.success) throw new Error(data.error || '添加转场失败');
      markSuccess(task.id, '转场添加完成');
    } catch (e: any) {
      markFailed(task.id, e.message);
    }
  }, [bgmPath]);

  const handleApplyBgm = useCallback(async () => {
    if (!adaptResult) return;
    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
    const task = createTask('beat_bgm');
    markRunning(task.id);
    try {
      const resp = await fetch('http://127.0.0.1:8910/beat-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ file_path: bgmPath, mode: 'apply_bgm', adapt: adaptResult }),
      });
      const data = await resp.json();
      if (!data.success) throw new Error(data.error || '配BGM失败');
      markSuccess(task.id, 'BGM已应用');
    } catch (e: any) {
      markFailed(task.id, e.message);
    }
  }, [bgmPath, adaptResult]);

  // Draw energy curve on canvas
  useEffect(() => {
    if (!beatResult?.energy_curve?.length || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    const points = beatResult.energy_curve;
    const maxEnergy = Math.max(...points.map((p) => p.energy), 1);
    const maxTime = points[points.length - 1]?.time ?? 1;

    ctx.clearRect(0, 0, w, h);

    // Draw energy curve
    ctx.beginPath();
    ctx.moveTo(0, h);
    for (const pt of points) {
      const x = (pt.time / maxTime) * w;
      const y = h - (pt.energy / maxEnergy) * (h - 4);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = 'rgba(59, 130, 246, 0.15)';
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < points.length; i++) {
      const x = (points[i].time / maxTime) * w;
      const y = h - (points[i].energy / maxEnergy) * (h - 4);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#3b82f6';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Draw beat markers
    ctx.strokeStyle = 'rgba(239, 68, 68, 0.5)';
    ctx.lineWidth = 1;
    for (const beat of beatResult.beats) {
      const x = (beat / maxTime) * w;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
  }, [beatResult]);

  return (
    <div className="panel" id="panel-beat-sync">
      <div className="panel-header" style={{ cursor: 'pointer' }} onClick={() => setCollapsed(!collapsed)}>
        <div className="panel-header-main">
          <span className="panel-title">卡点同步</span>
          <span className="panel-subtitle">Beat Sync</span>
        </div>
        <span style={{ fontSize: 12, color: 'var(--color-text-secondary)' }}>{collapsed ? '▶' : '▼'}</span>
      </div>
      {!collapsed && (
        <div className="panel-body" style={{ gap: 10 }}>
          {/* BGM File Selector */}
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input
              type="text"
              className="btn"
              style={{ flex: 1, cursor: 'pointer', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12, padding: '4px 8px' }}
              value={bgmPath ? bgmPath.split(/[/\\]/).pop() : '选择BGM文件...'}
              readOnly
              onClick={handleBrowse}
            />
            <button className="btn" onClick={handleBrowse} style={{ flexShrink: 0, padding: '4px 10px', fontSize: 12 }}>
              浏览
            </button>
          </div>

          {/* Sensitivity Slider */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12, color: 'var(--color-text-secondary)', flexShrink: 0 }}>灵敏度</span>
            <input
              type="range"
              min={0.3}
              max={0.7}
              step={0.05}
              value={sensitivity}
              onChange={(e) => setSensitivity(parseFloat(e.target.value))}
              style={{ flex: 1 }}
            />
            <span style={{ fontSize: 12, color: 'var(--color-text)', width: 32, textAlign: 'right' }}>{sensitivity.toFixed(2)}</span>
          </div>

          {/* Detect Button */}
          <button
            className="btn btn-primary"
            onClick={handleDetect}
            disabled={!bgmPath || detecting}
            style={{ fontSize: 13 }}
          >
            {detecting ? '检测中...' : '检测节拍'}
          </button>

          {/* BPM Display */}
          {beatResult && (
            <div style={{ display: 'flex', gap: 16, fontSize: 12, color: 'var(--color-text)' }}>
              <span>BPM: <strong>{beatResult.bpm}</strong></span>
              <span>节拍: <strong>{beatResult.beat_count}</strong></span>
              <span>时长: <strong>{beatResult.duration.toFixed(1)}s</strong></span>
            </div>
          )}

          {/* Energy Curve */}
          {beatResult?.energy_curve?.length ? (
            <div style={{ position: 'relative' }}>
              <canvas
                ref={canvasRef}
                style={{ width: '100%', height: 60, borderRadius: 4, background: 'var(--color-bg)' }}
              />
              <span style={{ position: 'absolute', top: 2, left: 4, fontSize: 10, color: 'var(--color-text-secondary)' }}>
                能量曲线
              </span>
            </div>
          ) : (
            <div style={{ height: 60, borderRadius: 4, background: 'var(--color-bg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>能量曲线（检测后显示）</span>
            </div>
          )}

          {/* One-Click Sync */}
          <button
            className="btn btn-primary"
            onClick={handleOneClickSync}
            disabled={!bgmPath || syncing}
            style={{ fontSize: 14, padding: '8px 16px', fontWeight: 600 }}
          >
            {syncing ? '同步中...' : '一键卡点'}
          </button>

          {/* Individual Action Buttons */}
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button
              className="btn"
              onClick={handleAlignBeats}
              disabled={!beatResult}
              style={{ flex: 1, fontSize: 11, padding: '4px 6px', minWidth: 0 }}
            >
              仅对齐节拍
            </button>
            <button
              className="btn"
              onClick={handleAddTransitions}
              disabled={!bgmPath}
              style={{ flex: 1, fontSize: 11, padding: '4px 6px', minWidth: 0 }}
            >
              仅加转场
            </button>
            <button
              className="btn"
              onClick={handleApplyBgm}
              disabled={!adaptResult}
              style={{ flex: 1, fontSize: 11, padding: '4px 6px', minWidth: 0 }}
            >
              仅配BGM
            </button>
          </div>

          {/* Adapt Results */}
          {beatResult && (
            <button className="btn" onClick={handleAdapt} disabled={adapting} style={{ fontSize: 12 }}>
              {adapting ? '适配中...' : '适配BGM'}
            </button>
          )}
          {adaptResult && (
            <div style={{ fontSize: 11, color: 'var(--color-text)', background: 'var(--color-bg)', borderRadius: 4, padding: 8 }}>
              <div style={{ marginBottom: 4, fontWeight: 600 }}>适配结果</div>
              <div>BPM: {adaptResult.bpm}</div>
              <div>淡入: {adaptResult.fade_in}s / 淡出: {adaptResult.fade_out}s</div>
              <div>推荐音量: {Math.round(adaptResult.recommended_volume * 100)}%</div>
              <div>节拍密度: {adaptResult.beat_density === 'high' ? '高' : adaptResult.beat_density === 'medium' ? '中' : '低'}</div>
              {adaptResult.trim_points.length > 0 && (
                <div style={{ marginTop: 4 }}>
                  <div style={{ fontWeight: 600 }}>裁切点 ({adaptResult.trim_points.length}):</div>
                  {adaptResult.trim_points.slice(0, 5).map((tp, i) => (
                    <div key={i}>{tp.start.toFixed(1)}s - {tp.end.toFixed(1)}s (评分: {tp.score.toFixed(2)})</div>
                  ))}
                  {adaptResult.trim_points.length > 5 && <div>...共 {adaptResult.trim_points.length} 个</div>}
                </div>
              )}
            </div>
          )}

          {/* Error Display */}
          {error && (
            <div style={{ fontSize: 12, color: '#ef4444', padding: 6, background: 'rgba(239,68,68,0.08)', borderRadius: 4 }}>
              {error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
