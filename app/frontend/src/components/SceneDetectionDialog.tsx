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

  const handleApply = () => {
    const timelineStore = useTimelineStore.getState();
    
    if (generateMarkers) {
      scenes.forEach(scene => {
        timelineStore.addMarker(scene.time);
      });
    }
    
    if (autoSplit) {
      // TODO: 实现自动分割逻辑
    }
    
    onClose();
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000,
    }}>
      <div style={{
        backgroundColor: '#1e1e1e',
        borderRadius: '12px',
        padding: '24px',
        width: '500px',
        maxHeight: '80vh',
        overflow: 'auto',
      }}>
        <h2 style={{ margin: '0 0 20px 0', color: '#fff' }}>自动分镜检测</h2>
        
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>检测设置</h3>
          
          <div style={{ marginBottom: '12px' }}>
            <label style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>
              灵敏度: {threshold.toFixed(2)}
            </label>
            <input
              type="range"
              min="0.1"
              max="0.9"
              step="0.05"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              style={{ width: '100%' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#888', fontSize: '12px' }}>
              <span>高</span>
              <span>低</span>
            </div>
          </div>
          
          <div>
            <label style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>
              最小分镜时长: {minDuration.toFixed(1)} 秒
            </label>
            <input
              type="number"
              min="0.1"
              max="5"
              step="0.1"
              value={minDuration}
              onChange={(e) => setMinDuration(parseFloat(e.target.value))}
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: '#2a2a2a',
                color: '#fff',
                border: '1px solid #444',
                borderRadius: '4px',
              }}
            />
          </div>
        </div>

        <button
          onClick={handleDetect}
          disabled={isDetecting}
          style={{
            width: '100%',
            padding: '12px',
            backgroundColor: isDetecting ? '#666' : '#3b82f6',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: isDetecting ? 'not-allowed' : 'pointer',
            marginBottom: '20px',
          }}
        >
          {isDetecting ? '检测中...' : '开始检测'}
        </button>

        {error && (
          <div style={{ color: '#ef4444', marginBottom: '20px' }}>
            {error}
          </div>
        )}

        {scenes.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>
              检测结果（找到 {scenes.length} 个分镜点）
            </h3>
            <div style={{
              maxHeight: '200px',
              overflow: 'auto',
              backgroundColor: '#2a2a2a',
              borderRadius: '6px',
              padding: '12px',
            }}>
              {scenes.map((scene, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '4px 0',
                  borderBottom: idx < scenes.length - 1 ? '1px solid #444' : 'none',
                }}>
                  <span style={{ color: '#fff' }}>
                    {formatTime(scene.time)}
                  </span>
                  <span style={{ color: '#888' }}>
                    置信度: {(scene.confidence * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {scenes.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>结果处理</h3>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff', marginBottom: '8px' }}>
              <input
                type="checkbox"
                checked={generateMarkers}
                onChange={(e) => setGenerateMarkers(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              生成分镜标记
            </label>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff' }}>
              <input
                type="checkbox"
                checked={autoSplit}
                onChange={(e) => setAutoSplit(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              自动分割片段
            </label>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              backgroundColor: '#444',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            取消
          </button>
          <button
            onClick={handleApply}
            disabled={scenes.length === 0}
            style={{
              padding: '8px 16px',
              backgroundColor: scenes.length > 0 ? '#3b82f6' : '#666',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: scenes.length > 0 ? 'pointer' : 'not-allowed',
            }}
          >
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
