import React, { useState } from 'react';
import { analyzeVideoStyle, type StyleProfile, type StyleTransferOptions } from '../services/styleAnalysis';
import { useTimelineStore } from '../store/timelineStore';
import { useProjectStore } from '../store/projectStore';

interface StyleTransferDialogProps {
  onClose: () => void;
}

export default function StyleTransferDialog({ onClose }: StyleTransferDialogProps) {
  const [filePath, setFilePath] = useState<string | null>(null);
  const [style, setStyle] = useState<StyleProfile | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState<StyleTransferOptions>({
    adjustDuration: true,
    addTransitions: true,
    applyColor: true,
  });

  const handleSelectFile = async () => {
    const api = window.electronAPI;
    if (!api) return;

    try {
      const result = await api.selectFilePath([
        { name: '视频文件', extensions: ['mp4', 'mov', 'avi', 'mkv'] }
      ]);
      
      if (result) {
        setFilePath(result);
        setStyle(null);
        setError(null);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleAnalyze = async () => {
    if (!filePath) {
      setError('请先选择参考视频');
      return;
    }

    setIsAnalyzing(true);
    setError(null);

    try {
      const result = await analyzeVideoStyle(filePath);
      setStyle(result);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApply = () => {
    if (!style) return;

    const timelineStore = useTimelineStore.getState();
    
    // TODO: 应用风格到当前项目
    // 1. 调整片段时长
    // 2. 添加转场效果
    // 3. 应用颜色风格
    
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
        <h2 style={{ margin: '0 0 20px 0', color: '#fff' }}>风格模仿剪辑</h2>
        
        {/* 参考视频选择 */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>参考视频</h3>
          <div style={{ display: 'flex', gap: '12px' }}>
            <button
              onClick={handleSelectFile}
              style={{
                padding: '8px 16px',
                backgroundColor: '#444',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              选择文件
            </button>
            <span style={{ color: '#fff', lineHeight: '32px' }}>
              {filePath || '未选择文件'}
            </span>
          </div>
        </div>

        {/* 分析按钮 */}
        <button
          onClick={handleAnalyze}
          disabled={!filePath || isAnalyzing}
          style={{
            width: '100%',
            padding: '12px',
            backgroundColor: (!filePath || isAnalyzing) ? '#666' : '#3b82f6',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: (!filePath || isAnalyzing) ? 'not-allowed' : 'pointer',
            marginBottom: '20px',
          }}
        >
          {isAnalyzing ? '分析中...' : '开始分析'}
        </button>

        {/* 错误信息 */}
        {error && (
          <div style={{ color: '#ef4444', marginBottom: '20px' }}>
            {error}
          </div>
        )}

        {/* 分析结果 */}
        {style && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>分析结果</h3>
            
            <div style={{
              backgroundColor: '#2a2a2a',
              borderRadius: '6px',
              padding: '12px',
              marginBottom: '12px',
            }}>
              <h4 style={{ color: '#fff', margin: '0 0 8px 0' }}>节奏</h4>
              <div style={{ color: '#888', fontSize: '14px' }}>
                <div>平均片段时长: {style.rhythm.averageClipDuration.toFixed(1)}秒</div>
                <div>切换频率: {style.rhythm.cutFrequency.toFixed(1)}次/分钟</div>
              </div>
            </div>
            
            <div style={{
              backgroundColor: '#2a2a2a',
              borderRadius: '6px',
              padding: '12px',
              marginBottom: '12px',
            }}>
              <h4 style={{ color: '#fff', margin: '0 0 8px 0' }}>转场</h4>
              <div style={{ color: '#888', fontSize: '14px' }}>
                {style.transitions.map((t, idx) => (
                  <div key={idx}>{t.type} ({t.duration}秒)</div>
                ))}
              </div>
            </div>
            
            <div style={{
              backgroundColor: '#2a2a2a',
              borderRadius: '6px',
              padding: '12px',
            }}>
              <h4 style={{ color: '#fff', margin: '0 0 8px 0' }}>颜色</h4>
              <div style={{ color: '#888', fontSize: '14px' }}>
                <div>亮度: {style.color.brightness.toFixed(2)}</div>
                <div>对比度: {style.color.contrast.toFixed(2)}</div>
                <div>饱和度: {style.color.saturation.toFixed(2)}</div>
                <div>色调: {style.color.hue}°</div>
              </div>
            </div>
          </div>
        )}

        {/* 应用设置 */}
        {style && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>应用设置</h3>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff', marginBottom: '8px' }}>
              <input
                type="checkbox"
                checked={options.adjustDuration}
                onChange={(e) => setOptions({ ...options, adjustDuration: e.target.checked })}
                style={{ marginRight: '8px' }}
              />
              调整片段时长
            </label>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff', marginBottom: '8px' }}>
              <input
                type="checkbox"
                checked={options.addTransitions}
                onChange={(e) => setOptions({ ...options, addTransitions: e.target.checked })}
                style={{ marginRight: '8px' }}
              />
              添加转场效果
            </label>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff' }}>
              <input
                type="checkbox"
                checked={options.applyColor}
                onChange={(e) => setOptions({ ...options, applyColor: e.target.checked })}
                style={{ marginRight: '8px' }}
              />
              应用颜色风格
            </label>
          </div>
        )}

        {/* 按钮 */}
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
            disabled={!style}
            style={{
              padding: '8px 16px',
              backgroundColor: style ? '#3b82f6' : '#666',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: style ? 'pointer' : 'not-allowed',
            }}
          >
            应用
          </button>
        </div>
      </div>
    </div>
  );
}
