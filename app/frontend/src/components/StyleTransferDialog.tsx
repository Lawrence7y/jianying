import React, { useState, useMemo } from 'react';
import { analyzeVideoStyle, type StyleProfile, type StyleTransferOptions } from '../services/styleAnalysis';
import { useProjectStore } from '../store/projectStore';
import { applyStyleToTimeline } from '../../../core/timeline-model/operations';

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
        { name: '视频文件', extensions: ['mp4', 'mov', 'avi', 'mkv'] },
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

  const projectFile = useProjectStore((s) => s.projectFile);

  const videoClipCount = useMemo(() => {
    if (!projectFile) return 0;
    return projectFile.timeline.tracks
      .filter((t) => t.type !== 'subtitle')
      .flatMap((t) => t.clips)
      .filter((c) => c.type === 'video' || c.type === 'audio' || c.type === 'image').length;
  }, [projectFile]);

  const handleApply = () => {
    if (!style || !projectFile) {
      setError('当前没有打开的项目');
      return;
    }

    const { timeline: updatedTimeline } = applyStyleToTimeline(
      projectFile.timeline,
      style,
      options,
    );

    const now = new Date().toISOString();
    const updatedProjectFile = {
      ...projectFile,
      timeline: updatedTimeline,
      ai: {
        ...projectFile.ai,
        analysisResults: [
          ...(projectFile.ai?.analysisResults ?? []),
          {
            id: `style_transfer_${Date.now()}`,
            type: 'style_transfer',
            result: { style, options, sourceFilePath: filePath, appliedAt: now },
            createdAt: now,
          },
        ],
      },
      updatedAt: now,
    };

    useProjectStore.setState({
      projectFile: updatedProjectFile,
      isDirty: true,
    });

    onClose();
  };

  return (
    <div className="modal-overlay workflow-dialog-overlay">
      <div className="modal workflow-dialog">
        <div className="modal-header">
          <h2>风格模仿剪辑</h2>
          <button className="btn" onClick={onClose}>关闭</button>
        </div>

        <div className="modal-body workflow-dialog-grid">
          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">参考视频</div>
            <div className="workflow-file-row">
              <button className="btn" onClick={handleSelectFile}>选择文件</button>
              <span title={filePath ?? undefined}>{filePath || '未选择文件'}</span>
            </div>

            <button className="btn btn-primary" onClick={handleAnalyze} disabled={!filePath || isAnalyzing}>
              {isAnalyzing ? '分析中...' : '开始分析'}
            </button>

            <div className="workflow-dialog-section-title">应用设置</div>
            <label className="workflow-checkbox">
              <input
                type="checkbox"
                checked={options.adjustDuration}
                onChange={(event) => setOptions({ ...options, adjustDuration: event.target.checked })}
              />
              调整片段时长
            </label>
            <label className="workflow-checkbox">
              <input
                type="checkbox"
                checked={options.addTransitions}
                onChange={(event) => setOptions({ ...options, addTransitions: event.target.checked })}
              />
              添加转场效果
            </label>
            <label className="workflow-checkbox">
              <input
                type="checkbox"
                checked={options.applyColor}
                onChange={(event) => setOptions({ ...options, applyColor: event.target.checked })}
              />
              应用颜色风格
            </label>
          </div>

          <div className="workflow-dialog-section">
            <div className="workflow-dialog-section-title">分析结果</div>

            {isAnalyzing && (
              <div className="ui-state ui-state-loading">
                <strong>正在分析参考视频</strong>
                <span>完成后会显示节奏、转场和颜色特征。</span>
              </div>
            )}

            {error && (
              <div className="ui-state ui-state-error">
                <strong>分析失败</strong>
                <span>{error}</span>
              </div>
            )}

            {!isAnalyzing && !error && !style && (
              <div className="ui-state ui-state-empty">
                <strong>暂无风格结果</strong>
                <span>选择参考视频后开始分析。</span>
              </div>
            )}

            {style && (
              <>
                <div className="workflow-dialog-summary">
                  <dl className="workflow-dialog-kv">
                    <div><dt>平均片段</dt><dd>{style.rhythm.averageClipDuration.toFixed(1)}s</dd></div>
                    <div><dt>切换频率</dt><dd>{style.rhythm.cutFrequency.toFixed(1)}/min</dd></div>
                    <div><dt>转场</dt><dd>{style.transitions.map((item) => item.type).join(', ') || 'cut'}</dd></div>
                    <div><dt>亮度</dt><dd>{style.color.brightness.toFixed(2)}</dd></div>
                    <div><dt>对比度</dt><dd>{style.color.contrast.toFixed(2)}</dd></div>
                    <div><dt>饱和度</dt><dd>{style.color.saturation.toFixed(2)}</dd></div>
                  </dl>
                </div>
                <div className="workflow-dialog-section-title" style={{ marginTop: 12 }}>应用预览</div>
                <div className="workflow-dialog-summary">
                  <dl className="workflow-dialog-kv">
                    {options.adjustDuration && (
                      <div><dt>将调整</dt><dd>{videoClipCount} 个片段的时长</dd></div>
                    )}
                    {options.adjustDuration && (
                      <div><dt>目标平均时长</dt><dd>{style.rhythm.averageClipDuration.toFixed(1)}s</dd></div>
                    )}
                    {options.addTransitions && (
                      <div><dt>转场类型</dt><dd>{style.transitions[0]?.type ?? 'cut'}</dd></div>
                    )}
                    {options.applyColor && (
                      <div><dt>颜色风格</dt><dd>亮度 {style.color.brightness.toFixed(2)} / 对比 {style.color.contrast.toFixed(2)}</dd></div>
                    )}
                  </dl>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn btn-primary" onClick={handleApply} disabled={!style}>
            应用
          </button>
        </div>
      </div>
    </div>
  );
}
