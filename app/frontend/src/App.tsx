import React, { useState, useEffect } from 'react';
import { useProjectStore } from './store/projectStore';
import { useSettingsStore } from './store/settingsStore';
import AppShell from './components/layout/AppShell';
import SaveGuard from './components/SaveGuard';
import ErrorBoundary from './components/ErrorBoundary';
import FirstLaunchWizard from './components/FirstLaunchWizard';
import { createDemoProject } from '@core/demo-project/demoProjectFactory';

function WelcomeOverlay({ onNew, onOpen, onDemo, onJianying }: { onNew: () => void; onOpen: () => void; onDemo: () => void; onJianying: () => void }) {
  return (
    <div className="welcome-overlay">
      <div className="welcome-card">
        <h1>AI 剪辑工作台</h1>
        <p className="welcome-desc">基于剪映 Skill 的 AI 剪辑草稿生成器</p>
        <div className="welcome-actions">
          <button className="btn btn-primary btn-large" onClick={onNew}>新建项目</button>
          <button className="btn btn-large" onClick={onJianying}>打开剪映草稿</button>
          <button className="btn btn-large" onClick={onOpen}>打开项目</button>
          <button className="btn btn-large" onClick={onDemo}>打开示例项目</button>
        </div>
      </div>
    </div>
  );
}

function useAutoSave() {
  const isDirty = useProjectStore((s) => s.isDirty);
  const saveProject = useProjectStore((s) => s.saveProject);
  const autoSave = useSettingsStore((s) => s.general.autoSave);
  const intervalMin = useSettingsStore((s) => s.general.autoSaveIntervalMin);

  useEffect(() => {
    if (!autoSave || intervalMin <= 0) return;
    const timer = setInterval(() => {
      if (isDirty) {
        saveProject().catch(() => {});
      }
    }, intervalMin * 60 * 1000);
    return () => clearInterval(timer);
  }, [autoSave, intervalMin, isDirty, saveProject]);
}

export default function App() {
  const projectOpened = useProjectStore((s) => s.projectOpened);
  const createProject = useProjectStore((s) => s.createProject);
  const openProject = useProjectStore((s) => s.openProject);
  const [isDemoProject, setIsDemoProject] = useState(false);

  useAutoSave();

  const openDemoProject = () => {
    const demoProject = createDemoProject();
    useProjectStore.setState({
      projectOpened: true,
      projectFile: demoProject,
      projectFilePath: null,
      isDirty: false,
    });
    setIsDemoProject(true);
  };

  const openJianyingDraft = async () => {
    const api = window.electronAPI as any;
    if (!api?.importJianyingDraft) return;
    const result = await api.importJianyingDraft();
    if (!result || result.error) {
      alert(result?.error || '无法打开剪映草稿');
      return;
    }
    // Convert Jianying draft to internal project
    const draft = result.draftData;
    const now = new Date().toISOString();
    const mediaList: any[] = [];
    const tracks: any[] = [
      { id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [] },
      { id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [] },
      { id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [] },
      { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] },
    ];

    // Extract materials and segments from draft
    const materials = draft.materials || draft.material || [];
    const draftTracks = draft.tracks || draft.track || [];

    for (const mat of materials) {
      const matType = mat.type || mat.media_type || 'video';
      const matPath = mat.path || mat.source_path || mat.url || `draft://${mat.id || 'material'}`;
      const isRealPath = fsLikePath(matPath);
      mediaList.push({
        id: `media_imported_${mat.id || mediaList.length}`,
        type: matType === 'audio' ? 'audio' : matType === 'text' ? 'subtitle' : 'video',
        name: mat.name || mat.file_name || '草稿素材',
        path: matPath,
        originalPath: matPath,
        fingerprint: `${matPath}_${Date.now()}`,
        duration: mat.duration || mat.duration_us ? (mat.duration_us ?? mat.duration * 1000000) / 1000000 : undefined,
        width: mat.width || 1920,
        height: mat.height || 1080,
        sizeBytes: 0,
        importedAt: now,
        isMock: !isRealPath,
        missing: !isRealPath,
      });
    }

    function fsLikePath(p: string): boolean {
      return !!(p && (p.includes(':\\') || p.includes(':/') || p.startsWith('/')));
    }

    for (const track of draftTracks) {
      const trackType = track.type || 'video';
      let targetTrackId = 'track_video_main';
      if (trackType === 'audio') targetTrackId = 'track_audio_main';
      else if (trackType === 'text' || trackType === 'subtitle') targetTrackId = 'track_subtitle_main';

      const targetTrack = tracks.find(t => t.id === targetTrackId)!;
      const segments = track.segments || track.clips || [];

      for (const seg of segments) {
        const timelineIn = (seg.target_timerange_start || seg.start || seg.timelineIn || 0) / 1000000;
        const dur = (seg.target_timerange_duration || seg.duration || 5000000) / 1000000;
        const sourceIn = (seg.source_timerange_start || seg.sourceIn || 0) / 1000000;
        const clip = {
          id: `clip_import_${targetTrack.clips.length}`,
          type: targetTrackId === 'track_subtitle_main' ? 'subtitle' as const : targetTrackId === 'track_audio_main' ? 'audio' as const : 'video' as const,
          trackId: targetTrackId,
          mediaId: mediaList.find(m => m.id.includes(seg.material_id || seg.materialId || ''))?.id || mediaList[0]?.id || '',
          timelineIn,
          timelineOut: timelineIn + dur,
          sourceIn,
          sourceOut: sourceIn + dur,
          speed: 1,
          name: seg.name || '',
        };
        if (clip.type === 'subtitle') {
          (clip as any).text = seg.text || seg.content || '';
          (clip as any).transcriptSegmentIds = [];
        }
        targetTrack.clips.push(clip);
      }
    }

    const projectFile = {
      schemaVersion: '1.1.0',
      appVersion: '1.0.0-preview.1',
      project: {
        id: `project_jy_${Date.now().toString(36)}`,
        name: draft.draft_name || draft.name || '剪映草稿',
        rootPath: result.draftDir || '',
        projectFilePath: '',
        width: draft.width || 1920,
        height: draft.height || 1080,
        fps: 30,
        defaultLanguage: 'zh-CN',
        createdAt: now,
        updatedAt: now,
      },
      settingsSnapshot: {
        general: { autoSave: false, cachePath: '', processFilesEnabled: false, processFilesPathMode: 'follow_project_cache' as const, processFilesPath: '' },
        ai: { providerId: 'openai', modelName: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', useLocalModel: false },
        transcription: { languageMode: 'auto' as const, wordTimestamp: true, sentenceTimestamp: true, model: 'mock' },
        export: { defaultFormat: 'mp4', defaultResolution: '1080p', outputPath: result.draftDir || '', attachJianyingDraft: false, attachCliSkillPackage: false },
      },
      media: mediaList,
      transcripts: [],
      timeline: {
        id: `timeline_jy_${Date.now().toString(36)}`,
        name: '主时间线',
        version: 1,
        fps: 30,
        width: draft.width || 1920,
        height: draft.height || 1080,
        duration: Math.max(...tracks.flatMap(t => t.clips.map((c: any) => c.timelineOut)), 10),
        tracks,
        markers: [],
        playhead: 0,
        selection: { clipIds: [], trackIds: [] },
        createdAt: now,
        updatedAt: now,
      },
      ai: { conversations: [], commandHistory: [], analysisResults: [] },
      exports: [],
      tasks: [],
      cache: {
        rootPath: '', thumbnailsPath: '', waveformPath: '', proxyPath: '', transcriptPath: '', aiResultsPath: '',
        processFilesPath: '', maxSizeGB: 20, cleanupPolicy: 'keep_7_days_after_export' as const, files: [],
      },
      integrations: { dependencyChecks: [], detectedVersions: {}, lastDependencyCheckAt: undefined },
      createdAt: now,
      updatedAt: now,
    };

    useProjectStore.setState({
      projectOpened: true,
      projectFile,
      projectFilePath: null,
      isDirty: true,
    });
    setIsDemoProject(false);
  };

  return (
    <ErrorBoundary>
      {!projectOpened
        ? <><WelcomeOverlay onNew={createProject} onOpen={openProject} onDemo={openDemoProject} onJianying={openJianyingDraft} /><FirstLaunchWizard /></>
        : <>
            {isDemoProject && (
              <div style={{
                background: '#fefce8', borderBottom: '1px solid #fde68a',
                padding: '8px 16px', fontSize: 12, color: '#92400e',
                display: 'flex', alignItems: 'center', gap: 8,
              }}>
                📌 示例项目 — 使用演示数据，部分功能受限。请导入真实素材后使用完整功能。
                <button onClick={() => setIsDemoProject(false)} style={{ marginLeft: 'auto', border: 'none', background: 'none', cursor: 'pointer', color: '#92400e' }}>✕</button>
              </div>
            )}
            <AppShell /><SaveGuard />
          </>
      }
    </ErrorBoundary>
  );
}
