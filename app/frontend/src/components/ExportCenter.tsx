import React, { useState, useEffect } from 'react';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { useTaskStore } from '../store/taskStore';
import { useSettingsStore } from '../store/settingsStore';
import { exportVideo } from '../services/exportService';
import { checkJianyingCompatibility } from '@core/exporters/jianying/compatibility';
import { compileJianyingDraft } from '@core/exporters/jianying/draftCompiler';
import { generateDebugPackage } from '@core/exporters/jianying/draftWriter';
import { generateJyProjectScript } from '@core/exporters/jianying/skillAdapter';
import ExportTargetCard from './export/ExportTargetCard';
import { SettingsRow } from './settings/SettingsPageLayout';

export default function ExportCenter({ mode = 'modal' }: { mode?: 'page' | 'drawer' | 'modal' }) {
  const toggleExport = useUIStore((s) => s.toggleExport);
  const setCurrentView = useUIStore((s) => s.setCurrentView);
  const projectFile = useProjectStore((s) => s.projectFile);
  const { createTask, markRunning, markSuccess, markFailed, updateProgress } = useTaskStore();

  const [exportTarget, setExportTarget] = useState<'jianying' | 'video' | 'audio' | 'batch'>('jianying');
  const [draftName, setDraftName] = useState(projectFile?.project.name || '');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [compatReport, setCompatReport] = useState<any>(null);

  const [format, setFormat] = useState<'mp4' | 'mov' | 'mp3' | 'wav'>('mp4');
  const [codec, setCodec] = useState<'h264' | 'h265'>('h264');
  const [outputDir, setOutputDir] = useState((projectFile?.settingsSnapshot.export.outputPath ?? '') + '/final-video');
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [exportStatus, setExportStatus] = useState<'idle' | 'running' | 'success' | 'failed'>('idle');

  // Real-time export progress from taskStore
  useEffect(() => {
    if (!exporting) return;
    const interval = setInterval(() => {
      const tasks = useTaskStore.getState().getAllTasks();
      const exportTask = tasks.find((t) => (t.type === 'export_video' || t.type === 'export_audio') && (t.status === 'running' || t.status === 'queued'));
      if (exportTask) {
        setProgress(exportTask.progress ?? 0);
        setStatusText(exportTask.status);
      }
    }, 500);
    return () => clearInterval(interval);
  }, [exporting]);

  const settingsStore = useSettingsStore();
  const [preset, setPreset] = useState<'720p' | '1080p' | 'source'>(settingsStore.defaultPreset);

  const encoderCheck = settingsStore.integration.dependencyChecks.find((c) => c.id === 'ffmpeg_encoders');
  const h264Available = encoderCheck?.message?.includes('h264可用:') && !encoderCheck.message.includes('h264可用: 无');
  const h265Available = encoderCheck?.message?.includes('h265可用:') && !encoderCheck.message.includes('h265可用: 无');

  const timeline = useProjectStore.getState().getTimeline();
  const isAudioOnly = exportTarget === 'audio' || format === 'mp3' || format === 'wav';
  const videoClips = timeline?.tracks?.find((t) => t.type === 'video')?.clips ?? [];
  const subtitleClips = timeline?.tracks?.find((t) => t.type === 'subtitle')?.clips ?? [];
  const hasSubtitleClips = subtitleClips.length > 0;
  const canCopy = videoClips.length === 1 && preset === 'source' && !isAudioOnly;

  const handleSelectDir = async () => {
    const api = window.electronAPI;
    if (!api) return;
    const dir = await api.selectDirectory();
    if (dir) setOutputDir(dir);
  };

  const handleExport = async () => {
    if (!projectFile) return;
    const ext = format;
    const outputPath = `${outputDir}/output.${ext}`;
    setExporting(true);
    setProgress(0);
    setStatusText('exporting');
    setExportStatus('running');
    try {
      const resultPath = await exportVideo({ format: ext, codec, outputPath });
      setProgress(100);
      setStatusText('success');
      setExportStatus('success');
      setExporting(false);
      if (resultPath) {
        const api = window.electronAPI;
        if (api) {
          const dir = resultPath.replace(/\\/g, '/').substring(0, resultPath.replace(/\\/g, '/').lastIndexOf('/'));
          api.openPath(dir);
        }
      }
    } catch (e: any) {
      setStatusText(e.message || '导出失败');
      setExportStatus('failed');
      setExporting(false);
    }
  };

  const handleCheckCompat = () => {
    if (!projectFile) return;
    const report = checkJianyingCompatibility(projectFile);
    setCompatReport(report);
    if (!report.ok) {
      alert(`兼容性检查未通过:\n${report.errors.join('\n')}`);
    } else {
      alert('兼容性检查通过');
    }
  };

  const handleJianyingDebugExport = async () => {
    if (!projectFile) return;
    const report = checkJianyingCompatibility(projectFile);
    if (!report.ok) {
      alert(`无法导出:\n${report.errors.join('\n')}`);
      return;
    }

    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
    const task = createTask('export.jianying_draft');
    markRunning(task.id);

    try {
      const compileResult = compileJianyingDraft({
        project: projectFile,
        includeSubtitles,
        targetVersion: 'jianying-windows-5.9',
      });

      const pkg = generateDebugPackage({
        model: compileResult.model,
        outputDir,
        draftName: draftName || projectFile.project.name,
        includeSubtitles,
        dryRun: false,
      }, report);

      const api = window.electronAPI;
      if (api) {
        const debugDir = `${outputDir}/${draftName || projectFile.project.name}.aiedit-jianying-debug`;
        await api.mkdir(debugDir);
        await api.writeProjectFile(`${debugDir}/aiedit_jianying_model.json`, pkg.modelJson);
        await api.writeProjectFile(`${debugDir}/compatibility_report.json`, pkg.compatibilityReportJson);
        await api.writeProjectFile(`${debugDir}/write_plan.json`, pkg.writePlanJson);
        await api.writeProjectFile(`${debugDir}/task_log.txt`, pkg.taskLog);
        api.openPath(debugDir);
      }

      markSuccess(task.id, '调试包导出完成');
    } catch (e: any) {
      markFailed(task.id, e.message || '剪映草稿导出失败');
    }
  };

  const handleJianyingSkillExport = async () => {
    if (!projectFile) return;

    const report = checkJianyingCompatibility(projectFile);
    if (!report.ok) {
      alert(`无法导出:\n${report.errors.join('\n')}`);
      return;
    }

    const { createTask, markRunning, markSuccess, markFailed, appendLog } = useTaskStore.getState();
    const task = createTask('export.jianying_draft');
    markRunning(task.id);

    try {
      const compileResult = compileJianyingDraft({
        project: projectFile,
        includeSubtitles,
        targetVersion: 'jianying-windows-5.9',
      });

      const skillRoot = settingsStore.integration.cliSkillPath;
      if (!skillRoot) {
        markFailed(task.id, '请在 设置 → 集成 中配置 CLI/Skill 路径后再导出');
        return;
      }
      const pythonPath = settingsStore.integration.pythonEnvPath || settingsStore.pythonPath || 'python';

      const script = generateJyProjectScript({
        model: compileResult.model,
        skillRoot,
        pythonPath,
        width: projectFile.project.width || 1920,
        height: projectFile.project.height || 1080,
      });

      appendLog(task.id, `Script generated, sending to Electron main...`);

      const api = window.electronAPI as any;
      if (!api) throw new Error('electronAPI not available');

      const result = await api.jianyingExport({
        script,
        pythonPath,
        draftName: compileResult.model.name || 'aiedit_draft',
      });

      if (result.success) {
        appendLog(task.id, `Draft created: ${result.draftPath || 'unknown'}`);
        appendLog(task.id, `Log: ${result.logPath}`);
        markSuccess(task.id, `草稿导出成功: ${result.draftPath || ''}`);
      } else {
        appendLog(task.id, `Exit code: ${result.exitCode}`);
        appendLog(task.id, `STDERR: ${result.stderr}`);
        appendLog(task.id, `Script: ${result.scriptPath}`);
        appendLog(task.id, `Log: ${result.logPath}`);
        markFailed(task.id, result.stderr || result.error || 'Skill 导出失败');
      }
    } catch (e: any) {
      appendLog(task.id, `Error: ${e.message}`);
      markFailed(task.id, e.message || 'Skill 导出异常');
    }
  };

  const handleReset = () => {
    setExportTarget('jianying');
    setDraftName(projectFile?.project.name || '');
    setIncludeSubtitles(true);
    setCompatReport(null);
    setFormat('mp4');
    setCodec('h264');
    setOutputDir((projectFile?.settingsSnapshot.export.outputPath ?? '') + '/final-video');
    setExporting(false);
    setProgress(0);
    setStatusText('');
    setExportStatus('idle');
    setPreset(settingsStore.defaultPreset);
  };

  const handleCancel = () => {
    if (mode === 'page') {
      setCurrentView('workspace');
    } else {
      toggleExport();
    }
  };

  const getLatestExportTask = () => {
    const tasks = useTaskStore.getState().getAllTasks();
    return [...tasks].reverse().find((task) => (
      task.type === 'export_video' ||
      task.type === 'export_audio' ||
      task.type === 'export.jianying_draft'
    ));
  };

  const buildExportErrorText = () => {
    const lastExport = getLatestExportTask();
    return [
      'AIEdit 导出失败',
      `状态: ${exportStatus}`,
      `错误: ${statusText || lastExport?.error || '未知错误'}`,
      lastExport ? `任务: ${lastExport.id}` : '任务: 未记录',
      '日志:',
      ...((lastExport?.logs ?? []).slice(-30)),
    ].join('\n');
  };

  const handleCopyExportError = async () => {
    await navigator.clipboard.writeText(buildExportErrorText()).catch(() => {});
  };

  const handleExportDiagnosticFromFailure = async () => {
    const api = window.electronAPI;
    if (!api?.exportDiagnosticLog) return;
    const snapshot = {
      appVersion: await api.getAppVersion?.() ?? '1.0.0-preview.1',
      settingsSnapshot: useSettingsStore.getState().integration,
      dependencyChecks: useSettingsStore.getState().integration.dependencyChecks,
      recentExportError: buildExportErrorText(),
    };
    const result = await api.exportDiagnosticLog(snapshot);
    if (result) await api.openPath(result);
  };

  const handleOpenIntegrationSettings = () => {
    useUIStore.getState().setSettingsTab('integration');
    useUIStore.getState().setCurrentView('settings');
  };

  const handleBatchExport = async () => {
    if (!projectFile) return;
    const formats: Array<'mp4' | 'mp3' | 'wav'> = ['mp4', 'mp3'];
    const results: string[] = [];
    for (const f of formats) {
      try {
        const out = `${outputDir}/batch_${f}_${Date.now()}.${f}`;
        const p = await exportVideo({ format: f, outputPath: out });
        if (p) results.push(p);
      } catch (e: any) {
        results.push(`${f} 失败: ${e.message}`);
      }
    }
    setExportStatus('success');
    setStatusText(`批量导出完成: ${results.length} 个文件`);
  };

  const handleStartExport = () => {
    if (exportTarget === 'jianying') {
      handleJianyingSkillExport();
    } else if (exportTarget === 'batch') {
      handleBatchExport();
    } else {
      handleExport();
    }
  };

  const settingsContent = (
    <>
      {exportTarget === 'jianying' ? (
        <>
          <SettingsRow label="草稿名称">
            <input
              className="input"
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder={projectFile?.project.name || '未命名草稿'}
              style={{ maxWidth: 280 }}
            />
          </SettingsRow>
          <SettingsRow label="输出目录">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input className="input" style={{ width: 240 }} value={outputDir} readOnly />
              <button className="btn" onClick={handleSelectDir}>选择</button>
            </div>
          </SettingsRow>
          <SettingsRow label="是否导出字幕">
            <select
              className="input"
              value={includeSubtitles ? 'yes' : 'no'}
              onChange={(e) => setIncludeSubtitles(e.target.value === 'yes')}
            >
              <option value="yes">是</option>
              <option value="no">否</option>
            </select>
          </SettingsRow>
          <SettingsRow label="兼容版本">
            <input className="input" value="剪映 Windows 5.9" disabled style={{ maxWidth: 280 }} />
          </SettingsRow>
          <SettingsRow label="调试工具">
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn" onClick={handleCheckCompat}>检查兼容性</button>
              <button className="btn" onClick={handleJianyingDebugExport}>导出调试包</button>
            </div>
          </SettingsRow>
        </>
      ) : exportTarget === 'batch' ? (
        <>
          <SettingsRow label="批量格式">
            <div style={{ fontSize: 13, color: '#666' }}>
              将依次导出 MP4（视频）和 MP3（音频）两种格式到同一目录
            </div>
          </SettingsRow>
          <SettingsRow label="输出目录">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input className="input" style={{ width: 240 }} value={outputDir} readOnly />
              <button className="btn" onClick={handleSelectDir}>选择</button>
            </div>
          </SettingsRow>
        </>
      ) : (
        <>
          <SettingsRow label="格式">
            <select className="input" value={format} onChange={(e) => setFormat(e.target.value as any)}>
              <option value="mp4">MP4 视频</option>
              <option value="mov">MOV 视频</option>
              <option value="mp3">MP3 音频</option>
              <option value="wav">WAV 音频</option>
            </select>
          </SettingsRow>
          {!isAudioOnly && (
            <SettingsRow label="编码">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <select className="input" value={codec} onChange={(e) => setCodec(e.target.value as any)}>
                  {h264Available && <option value="h264">H.264</option>}
                  {h265Available && <option value="h265">H.265</option>}
                  {canCopy && <option value="copy">Copy (无损)</option>}
                </select>
                {!h264Available && !h265Available && (
                  <span style={{ fontSize: 11, color: '#e03a3a' }}>未检测到可用编码器，请安装 FFmpeg</span>
                )}
              </div>
            </SettingsRow>
          )}
          <SettingsRow label="输出目录">
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input className="input" style={{ width: 240 }} value={outputDir} readOnly />
              <button className="btn" onClick={handleSelectDir}>选择</button>
            </div>
          </SettingsRow>
          <SettingsRow label="预设">
            <select className="input" value={preset} onChange={(e) => setPreset(e.target.value as any)}>
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
              <option value="source">源质量</option>
            </select>
          </SettingsRow>
          {!isAudioOnly && hasSubtitleClips && (
            <SettingsRow label="字幕">
              <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>
                字幕已在时间线中，可随剪映草稿/Debug 包导出；当前 MP4 导出暂不烧录字幕。
              </div>
            </SettingsRow>
          )}
        </>
      )}
    </>
  );

  const progressContent = (
    <>
      {exporting && (
        <div className="export-progress">
          <div className="progress-bar">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <div className="progress-text">状态: {statusText} ({progress}%)</div>
        </div>
      )}
      {exportStatus === 'failed' && (
        <div style={{ marginTop: 10, padding: 12, border: '1px solid #fecaca', borderRadius: 8, background: '#fef2f2', color: '#7f1d1d', fontSize: 12, lineHeight: 1.6 }}>
          <p style={{ fontWeight: 700, marginBottom: 4 }}>导出没有完成</p>
          <p>可能原因：FFmpeg/Python/剪映路径未配置、素材路径失效、编码器不可用，或输出目录不可写。</p>
          <p>建议：先复制错误信息，再到“设置 → 集成”执行一键检测；如果要反馈问题，请导出诊断包，不要填写 API Key。</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button className="btn" onClick={handleCopyExportError}>复制错误信息</button>
            <button className="btn" onClick={handleExportDiagnosticFromFailure}>导出诊断包</button>
            <button className="btn" onClick={handleOpenIntegrationSettings}>打开集成设置</button>
          </div>
        </div>
      )}
    </>
  );

  const footerButtons = (
    <>
      <button className="btn" onClick={handleReset}>恢复默认</button>
      <button className="btn" onClick={handleCancel}>取消</button>
      {exportTarget !== 'batch' && (
        <button className="btn btn-primary" onClick={handleStartExport} disabled={exporting}>
          {exporting ? '导出中...' : '开始导出'}
        </button>
      )}
    </>
  );

  if (mode === 'page') {
    return (
      <div className="export-center-page">
        <div className="export-center-page-header">
          <button className="btn" onClick={() => setCurrentView('workspace')}>✕</button>
          <h2>导出中心</h2>
          <div />
        </div>
        <div className="export-center-page-body">
          <div className="export-targets-row">
            <ExportTargetCard target="jianying" selected={exportTarget === 'jianying'} onClick={() => setExportTarget('jianying')} />
            <ExportTargetCard target="video" selected={exportTarget === 'video'} onClick={() => setExportTarget('video')} />
            <ExportTargetCard target="audio" selected={exportTarget === 'audio'} onClick={() => setExportTarget('audio')} />
            <ExportTargetCard target="batch" selected={exportTarget === 'batch'} onClick={() => setExportTarget('batch')} />
          </div>
          <div className="settings-group">
            <h3>导出设置</h3>
            {settingsContent}
          </div>
          {progressContent}
        </div>
        <div className="export-center-page-footer">
          {footerButtons}
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={toggleExport}>
      <div className="modal export-center-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>导出中心</h2>
          <button className="btn" onClick={toggleExport}>✕</button>
        </div>
        <div className="modal-body">
          <div className="export-targets-row">
            <ExportTargetCard target="jianying" selected={exportTarget === 'jianying'} onClick={() => setExportTarget('jianying')} />
            <ExportTargetCard target="video" selected={exportTarget === 'video'} onClick={() => setExportTarget('video')} />
            <ExportTargetCard target="audio" selected={exportTarget === 'audio'} onClick={() => setExportTarget('audio')} />
            <ExportTargetCard target="batch" selected={exportTarget === 'batch'} onClick={() => setExportTarget('batch')} />
          </div>
          <div className="settings-group">
            <h3>导出设置</h3>
            {settingsContent}
          </div>
          {progressContent}
        </div>
        <div className="modal-footer">
          {footerButtons}
        </div>
      </div>
    </div>
  );
}
