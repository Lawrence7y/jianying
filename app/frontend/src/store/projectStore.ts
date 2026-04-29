import { create } from 'zustand';
import type { AieditProjectFile, MediaAsset, TranscriptDocument, ProjectTask } from '@core/project-model';
import type { Timeline, TimelinePatch } from '@core/timeline-model';
import type { UndoRedoState } from '@core/timeline-model';
import { createUndoRedoState, pushPatch, undo, redo, canUndo, canRedo } from '@core/timeline-model';
import type { TaskStatus } from '@core/task-model';

interface ProjectState {
  projectOpened: boolean;
  projectFile: AieditProjectFile | null;
  projectFilePath: string | null;
  undoRedo: UndoRedoState | null;
  isDirty: boolean;
  lastSavedAt: string | null;

  createProject: () => Promise<void>;
  openProject: () => Promise<void>;
  closeProject: () => Promise<boolean>;
  saveProject: () => Promise<void>;
  saveProjectAs: () => Promise<void>;

  markDirty: () => void;
  clearDirty: () => void;

  addMedia: (asset: MediaAsset) => void;
  removeMedia: (mediaId: string) => void;
  addTranscript: (transcript: TranscriptDocument) => void;
  applyPatch: (patch: TimelinePatch) => void;
  undoAction: () => void;
  redoAction: () => void;
  getTimeline: () => Timeline | null;

  upsertTask: (task: ProjectTask) => void;
  markTaskDirty: () => void;
  clearRunningTasks: () => void;
}

function makeTimeline(projectId: string): Timeline {
  const now = new Date().toISOString();
  return {
    id: `timeline_${projectId}`, name: '主时间线', version: 1, fps: 30, width: 1080, height: 1920, duration: 0,
    tracks: [
      { id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [] },
      { id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [] },
      { id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [] },
      { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] },
    ],
    markers: [], playhead: 0, selection: { clipIds: [], trackIds: [] },
    createdAt: now, updatedAt: now,
  };
}

function makeDefaultProject(projectId: string, rootPath: string, projectFilePath: string, cacheRoot: string): AieditProjectFile {
  const now = new Date().toISOString();
  return {
    schemaVersion: '1.1.0',
    appVersion: '1.0.0-preview.1',
    project: {
      id: projectId, name: '新项目', rootPath, projectFilePath,
      width: 1080, height: 1920, fps: 30, defaultLanguage: 'zh-CN',
      createdAt: now, updatedAt: now,
    },
    settingsSnapshot: {
      general: { autoSave: true, cachePath: cacheRoot, processFilesEnabled: true, processFilesPathMode: 'follow_project_cache', processFilesPath: `${cacheRoot}/process-files` },
      ai: { providerId: 'openai', modelName: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', useLocalModel: false },
      transcription: { languageMode: 'auto', wordTimestamp: true, sentenceTimestamp: true, model: '通用模型' },
      export: { defaultFormat: 'mp4', defaultResolution: '1080p', outputPath: `${rootPath}/exports`, attachJianyingDraft: true, attachCliSkillPackage: true },
    },
    media: [],
    transcripts: [],
    timeline: makeTimeline(projectId),
    ai: { conversations: [], commandHistory: [], analysisResults: [] },
    exports: [],
    tasks: [],
    cache: {
      rootPath: cacheRoot, thumbnailsPath: `${cacheRoot}/thumbnails`, waveformPath: `${cacheRoot}/waveform`,
      proxyPath: `${cacheRoot}/proxy`, transcriptPath: `${cacheRoot}/transcript`, aiResultsPath: `${cacheRoot}/ai-results`,
      processFilesPath: `${cacheRoot}/process-files`, maxSizeGB: 20, cleanupPolicy: 'keep_7_days_after_export', files: [],
    },
    integrations: { dependencyChecks: [], detectedVersions: {}, lastDependencyCheckAt: undefined },
    createdAt: now, updatedAt: now,
  };
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projectOpened: false,
  projectFile: null,
  projectFilePath: null,
  undoRedo: null,
  isDirty: false,
  lastSavedAt: null,

  markDirty: () => set({ isDirty: true }),
  clearDirty: () => set({ isDirty: false, lastSavedAt: new Date().toISOString() }),

  // ─── createProject ─────────────────────────────────────────────
  createProject: async () => {
    // dirty guard
    const s = get();
    if (s.isDirty && s.projectOpened) {
      const ok = await s.closeProject();
      if (!ok) return;
    }

    const api = window.electronAPI;
    if (!api) return;
    const rootPath = await api.createProjectDialog();
    if (!rootPath) return;

    const projectId = `proj_${Date.now().toString(36)}`;
    const cacheRoot = `${rootPath}/cache`;
    const projectFilePath = `${rootPath}/project.aiedit.json`;

    await api.mkdir(rootPath);
    await api.mkdir(cacheRoot);

    const projectFile = makeDefaultProject(projectId, rootPath, projectFilePath, cacheRoot);
    await api.writeProjectFile(projectFilePath, JSON.stringify(projectFile, null, 2));

    set({
      projectOpened: true, projectFile, projectFilePath,
      undoRedo: createUndoRedoState(projectFile.timeline),
      isDirty: false, lastSavedAt: new Date().toISOString(),
    });
  },

  // ─── openProject ───────────────────────────────────────────────
  openProject: async () => {
    const s = get();
    if (s.isDirty && s.projectOpened) {
      const ok = await s.closeProject();
      if (!ok) return;
    }

    const api = window.electronAPI;
    if (!api) return;
    const result = await api.openProject();
    if (!result) return;

    try {
      let data = JSON.parse(result.content);
      // Migration
      if (!data.schemaVersion || data.schemaVersion !== '1.1.0') {
        const { migrateProject } = await import('@core/project-model');
        const oldContent = result.content;
        data = migrateProject(data);
        // Backup old file
        const backupPath = result.filePath + '.v1.0.backup.json';
        await api.writeProjectFile(backupPath, oldContent);
        // Save migrated file
        await api.writeProjectFile(result.filePath, JSON.stringify(data, null, 2));
      }

      const projectFile = data as AieditProjectFile;
      // Clear running tasks on open
      const tasks = projectFile.tasks ?? [];
      for (const t of tasks) {
        if (t.status === 'running' || t.status === 'queued') {
          t.status = 'interrupted'; t.retryable = true; t.updatedAt = new Date().toISOString();
        }
      }

      set({
        projectOpened: true, projectFile, projectFilePath: result.filePath,
        undoRedo: createUndoRedoState(projectFile.timeline),
        isDirty: false, lastSavedAt: null,
      });
    } catch (e) {
      console.error('项目文件 JSON 解析失败', e);
    }
  },

  // ─── closeProject ──────────────────────────────────────────────
  closeProject: async () => {
    const { isDirty } = get();
    if (isDirty) {
      // Return false — caller should show SaveGuard dialog
      return false;
    }
    set({ projectOpened: false, projectFile: null, projectFilePath: null, undoRedo: null, isDirty: false, lastSavedAt: null });
    return true;
  },

  // ─── saveProject ───────────────────────────────────────────────
  saveProject: async () => {
    const { projectFile, projectFilePath } = get();
    if (!projectFile || !projectFilePath) return;
    const api = window.electronAPI;
    if (!api) return;
    projectFile.updatedAt = new Date().toISOString();
    await api.writeProjectFile(projectFilePath, JSON.stringify(projectFile, null, 2));
    set({ lastSavedAt: projectFile.updatedAt, isDirty: false });
    api.setDirty(false);
  },

  // ─── saveProjectAs ─────────────────────────────────────────────
  saveProjectAs: async () => {
    const { projectFile, saveProject } = get();
    if (!projectFile) return;
    const api = window.electronAPI;
    if (!api) return;
    const newPath = await api.saveAsProject();
    if (!newPath) return;
    const rootPath = newPath.substring(0, newPath.lastIndexOf('/'));
    projectFile.project.rootPath = rootPath;
    projectFile.project.projectFilePath = newPath;
    for (const m of projectFile.media) {
      if (m.originalPath.startsWith(projectFile.project.rootPath)) {
        m.relativePath = m.originalPath.substring(projectFile.project.rootPath.length + 1);
      }
    }
    set({ projectFilePath: newPath });
    await saveProject();
  },

  // ─── mutations (all mark dirty) ────────────────────────────────
  addMedia: (asset: MediaAsset) => {
    set((s) => {
      if (!s.projectFile) return { isDirty: true };
      return { projectFile: { ...s.projectFile, media: [...s.projectFile.media, asset] }, isDirty: true };
    });
  },
  removeMedia: (mediaId: string) => {
    set((s) => {
      if (!s.projectFile) return { isDirty: true };
      // 同时从时间线中移除使用该素材的clips
      const tl = s.undoRedo?.currentTimeline ?? s.projectFile.timeline;
      const newTracks = tl.tracks.map((track) => ({
        ...track,
        clips: track.clips.filter((clip) => (clip as any).mediaId !== mediaId),
      }));
      const newTimeline = { ...tl, tracks: newTracks, updatedAt: new Date().toISOString() };
      const newUndoRedo = s.undoRedo ? { ...s.undoRedo, currentTimeline: newTimeline } : s.undoRedo;
      return {
        projectFile: {
          ...s.projectFile,
          media: s.projectFile.media.filter((m) => m.id !== mediaId),
          transcripts: s.projectFile.transcripts.filter((t) => t.mediaId !== mediaId),
          timeline: newTimeline,
        },
        undoRedo: newUndoRedo,
        isDirty: true,
      };
    });
  },
  addTranscript: (transcript: TranscriptDocument) => {
    set((s) => {
      if (!s.projectFile) return { isDirty: true };
      return { projectFile: { ...s.projectFile, transcripts: [...s.projectFile.transcripts, transcript] }, isDirty: true };
    });
  },
  applyPatch: (patch: TimelinePatch) => {
    set((s) => {
      if (!s.undoRedo) return s;
      const newUR = pushPatch(s.undoRedo, patch);
      const tl = newUR.currentTimeline;
      const pf = s.projectFile ? { ...s.projectFile, timeline: tl, updatedAt: new Date().toISOString() } : s.projectFile;
      return { undoRedo: newUR, projectFile: pf, isDirty: true };
    });
  },
  undoAction: () => {
    set((s) => {
      if (!s.undoRedo || !canUndo(s.undoRedo)) return s;
      const newUR = undo(s.undoRedo);
      const tl = newUR.currentTimeline;
      const pf = s.projectFile ? { ...s.projectFile, timeline: tl } : s.projectFile;
      return { undoRedo: newUR, projectFile: pf, isDirty: true };
    });
  },
  redoAction: () => {
    set((s) => {
      if (!s.undoRedo || !canRedo(s.undoRedo)) return s;
      const newUR = redo(s.undoRedo);
      const tl = newUR.currentTimeline;
      const pf = s.projectFile ? { ...s.projectFile, timeline: tl } : s.projectFile;
      return { undoRedo: newUR, projectFile: pf, isDirty: true };
    });
  },

  getTimeline: () => {
    const s = get();
    return s.undoRedo?.currentTimeline ?? s.projectFile?.timeline ?? null;
  },

  // ─── task management ───────────────────────────────────────────
  upsertTask: (task: ProjectTask) => {
    set((s) => {
      if (!s.projectFile) return s;
      const tasks = [...s.projectFile.tasks];
      const idx = tasks.findIndex((t) => t.id === task.id);
      if (idx >= 0) tasks[idx] = task;
      else tasks.push(task);
      return { projectFile: { ...s.projectFile, tasks, updatedAt: new Date().toISOString() } };
    });
  },
  markTaskDirty: () => {
    set({ isDirty: true });
    window.electronAPI?.setDirty(true);
  },
  clearRunningTasks: () => {
    set((s) => {
      if (!s.projectFile) return s;
      const tasks = s.projectFile.tasks.map((t) => {
        if (t.status === 'running' || t.status === 'queued') {
          return { ...t, status: 'interrupted' as TaskStatus, retryable: true, updatedAt: new Date().toISOString() };
        }
        return t;
      });
      return { projectFile: { ...s.projectFile, tasks } };
    });
  },
}));
