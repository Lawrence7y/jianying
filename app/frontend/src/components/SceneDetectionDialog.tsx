import React, { useState } from 'react';
import { detectScenes, type SceneDetectionResult } from '../services/sceneDetection';
import { useTimelineStore } from '../store/timelineStore';
import { useProjectStore } from '../store/projectStore';

interface SceneDetectionDialogProps {
  onClose: () => void;
}

export default function SceneDetectionDialog({ onClose }: SceneDetectionDialogProps) {
  const [threshold, setThreshold] = useState(0.3);
  const [minDuration, setMinDuration] = useState(0.5);
  const [scenes, setScenes] = useState<SceneDetectionResult[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generateMarkers, setGenerateMarkers] = useState(true);
  const [autoSplit, setAutoSplit] = useState(false);
  const [confidenceFilter, setConfidenceFilter] = useState(0.3);

  const handleDetect = async () => {
    const ps = useProjectStore.getState();
    const media = ps.projectFile?.media?.[0];

    if (!media?.path) {
      setError('没有可用的媒体文件');
      return;
    }

    setIsDetecting(true);
    setError(null);

    try {
      const results = await detectScenes(media.path, { threshold, minDuration });
      setScenes(results);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsDetecting(false);
    }
  };

  const filteredScenes = scenes.filter((s) => s.confidence >= confidenceFilter);

  const sceneSegments = filteredScenes.map((scene, i) => {
    const start = scene.time;
    const end = filteredScenes[i + 1]?.time ?? scene.time;
    return { ...scene, start, end, duration: Math.max(0, end - start) };
  });

  const totalDuration = sceneSegments.reduce((sum, s) => sum + s.duration, 0);

  const handleMarkAllToTimeline = () => {
    const timelineStore = useTimelineStore.getState();
    filteredScenes.forEach((scene) => {
      timelineStore.addMarker(scene.time);
    });
  };

  const handleApply = () => {
    const timelineStore = useTimelineStore.getState();

    if (generateMarkers) {
      filteredScenes.forEach((scene) => {
        timelineStore.addMarker(scene.time);
      });
    }

    if (autoSplit) {
      // TODO: 实现自动分割逻辑
    }

    onClose();
  };

  return (
    <div className="modal-overlay workflow-dialog-overlay">
      <div className="modal workflow-dialog">
        <div className="modal-header">
          <h2>自动分镜检测</h2>
          <button className="btn" onClick={onClose}>关闭</button>
        </div>

        <div className="modal-body workflow-dialog-grid">
          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">检测设置</div>

            <label className="workflow-field">
              <span>灵敏度 {threshold.toFixed(2)}</span>
              <input
                type="range"
                min="0.1"
                max="0.9"
                step="0.05"
                value={threshold}
                onChange={(event) => setThreshold(parseFloat(event.target.value))}
              />
            </label>

            <label className="workflow-field">
              <span>最小分镜时长</span>
              <input
                className="input"
                type="number"
                min="0.1"
                max="5"
                step="0.1"
                value={minDuration}
                onChange={(event) => setMinDuration(parseFloat(event.target.value))}
              />
            </label>

            <button className="btn btn-primary" onClick={handleDetect} disabled={isDetecting}>
              {isDetecting ? '检测中...' : '开始检测'}
            </button>

            <div className="workflow-dialog-section-title">结果处理</div>
            <label className="workflow-checkbox">
              <input
                type="checkbox"
                checked={generateMarkers}
                onChange={(event) => setGenerateMarkers(event.target.checked)}
              />
              生成分镜标记
            </label>
            <label className="workflow-checkbox">
              <input
                type="checkbox"
                checked={autoSplit}
                onChange={(event) => setAutoSplit(event.target.checked)}
              />
              自动分割片段
            </label>
          </div>

          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">检测结果</div>

            {isDetecting && (
              <div className="ui-state ui-state-loading">
                <strong>正在检测分镜点</strong>
                <span>完成后会在这里显示时间点和置信度。</span>
              </div>
            )}

            {error && (
              <div className="ui-state ui-state-error">
                <strong>检测失败</strong>
                <span>{error}</span>
              </div>
            )}

            {!isDetecting && !error && scenes.length === 0 && (
              <div className="ui-state ui-state-empty">
                <strong>暂无检测结果</strong>
                <span>调整参数后点击开始检测。</span>
              </div>
            )}

            {scenes.length > 0 && (
              <>
                <label className="workflow-field">
                  <span>置信度过滤 ≥ {(confidenceFilter * 100).toFixed(0)}%</span>
                  <input
                    type="range"
                    min="0.3"
                    max="0.8"
                    step="0.05"
                    value={confidenceFilter}
                    onChange={(e) => setConfidenceFilter(parseFloat(e.target.value))}
                  />
                </label>

                <div className="workflow-summary">
                  <span>共 {filteredScenes.length} 个分镜</span>
                  <span>总时长 {formatTime(totalDuration)}</span>
                </div>

                <button className="btn btn-primary" onClick={handleMarkAllToTimeline} disabled={filteredScenes.length === 0}>
                  全部标记到时间线
                </button>

                <div className="workflow-result-list">
                  <div className="workflow-result-row workflow-result-header">
                    <span>#</span>
                    <span>起始</span>
                    <span>结束</span>
                    <span>时长</span>
                    <span>置信度</span>
                    <span>类型</span>
                  </div>
                  {sceneSegments.map((seg, index) => (
                    <div className="workflow-result-row" key={`${seg.time}-${index}`}>
                      <span>{index + 1}</span>
                      <span>{formatTime(seg.start)}</span>
                      <span>{formatTime(seg.end)}</span>
                      <span>{formatDuration(seg.duration)}</span>
                      <span>{(seg.confidence * 100).toFixed(0)}%</span>
                      <span>{sceneTypeLabel(seg.type)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" onClick={handleApply} disabled={filteredScenes.length === 0}>
            应用
          </button>
        </div>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
  if (seconds >= 60) {
    const m = Math.floor(seconds / 60);
    const s = (seconds % 60).toFixed(1);
    return `${m}m${s}s`;
  }
  return `${seconds.toFixed(1)}s`;
}

function sceneTypeLabel(type: string): string {
  switch (type) {
    case 'cut': return '硬切';
    case 'fade': return '淡变';
    case 'dissolve': return '叠化';
    default: return type;
  }
}
