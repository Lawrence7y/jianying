import type { AieditProjectFile, ProjectMeta, ProjectSettingsSnapshot, CacheState } from './projectTypes';
import { SCHEMA_VERSION } from './projectTypes';
import { createDefaultTimeline } from '../timeline-model/index';
import { validateProject } from './projectValidator';
import type { ProjectValidationResult } from './projectValidator';

export interface FsAdapter {
  exists(path: string): boolean;
  mkdir(path: string): void;
  readFile(path: string): string;
  writeFile(path: string, content: string): void;
  rename(oldPath: string, newPath: string): void;
  unlink(path: string): void;
  join(...paths: string[]): string;
  dirname(path: string): string;
}

const defaultProjectDirName = 'Project_New';

const defaultSettingsSnapshot: ProjectSettingsSnapshot = {
  general: {
    autoSave: true,
    cachePath: '',
    processFilesEnabled: true,
    processFilesPathMode: 'follow_project_cache' as const,
    processFilesPath: '',
  },
  ai: {
    providerId: 'openai',
    modelName: 'gpt-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    useLocalModel: false,
  },
  transcription: {
    languageMode: 'auto',
    wordTimestamp: true,
    sentenceTimestamp: true,
    model: '通用模型',
  },
  export: {
    defaultFormat: 'mp4',
    defaultResolution: '1080p',
    outputPath: '',
    attachJianyingDraft: true,
    attachCliSkillPackage: true,
  },
};

// ─── Helpers ────────────────────────────────────────────────────────

function ensureDirs(fs: FsAdapter, rootPath: string, cacheRoot: string): void {
  const dirs = [
    rootPath,
    fs.join(rootPath, 'media'),
    fs.join(rootPath, 'cache'),
    fs.join(rootPath, 'cache', 'thumbnails'),
    fs.join(rootPath, 'cache', 'waveform'),
    fs.join(rootPath, 'cache', 'proxy'),
    fs.join(rootPath, 'cache', 'transcript'),
    fs.join(rootPath, 'cache', 'ai-results'),
    fs.join(rootPath, 'cache', 'process-files'),
    fs.join(rootPath, 'exports'),
    fs.join(rootPath, 'exports', 'final-video'),
    fs.join(rootPath, 'exports', 'audio'),
    fs.join(rootPath, 'exports', 'subtitles'),
    fs.join(rootPath, 'exports', 'jianying-draft'),
    fs.join(rootPath, 'logs'),
  ];
  for (const dir of dirs) {
    if (!fs.exists(dir)) fs.mkdir(dir);
  }
}

function buildCacheState(rootPath: string, cacheRoot: string): CacheState {
  return {
    rootPath: cacheRoot,
    thumbnailsPath: fsJoin(cacheRoot, 'thumbnails'),
    waveformPath: fsJoin(cacheRoot, 'waveform'),
    proxyPath: fsJoin(cacheRoot, 'proxy'),
    transcriptPath: fsJoin(cacheRoot, 'transcript'),
    aiResultsPath: fsJoin(cacheRoot, 'ai-results'),
    processFilesPath: fsJoin(cacheRoot, 'process-files'),
    maxSizeGB: 20,
    cleanupPolicy: 'keep_7_days_after_export',
    files: [],
  };
}

function fsJoin(a: string, b: string): string {
  return `${a}/${b}`;
}

// ─── createProject ──────────────────────────────────────────────────

export interface CreateProjectOptions {
  fs: FsAdapter;
  rootPath: string;
  name?: string;
  width?: number;
  height?: number;
  fps?: number;
  cacheRoot?: string;
}

export function createProject(options: CreateProjectOptions): AieditProjectFile {
  const { fs, rootPath } = options;
  const name = options.name ?? defaultProjectDirName;
  const width = options.width ?? 1080;
  const height = options.height ?? 1920;
  const fps = options.fps ?? 30;
  const cacheRoot = options.cacheRoot ?? fs.join(rootPath, 'cache');

  ensureDirs(fs, rootPath, cacheRoot);

  const projectId = `proj_${Date.now().toString(36)}`;
  const now = new Date().toISOString();
  const projectFilePath = fs.join(rootPath, 'project.aiedit.json');
  const timeline = createDefaultTimeline(projectId, fps, width, height);

  const settings = { ...defaultSettingsSnapshot };
  settings.general.cachePath = cacheRoot;
  settings.general.processFilesPath = fs.join(cacheRoot, 'process-files');
  settings.export.outputPath = fs.join(rootPath, 'exports');

  const projectFile: AieditProjectFile = {
    schemaVersion: SCHEMA_VERSION,
    appVersion: '1.0.0-preview.1',
    project: {
      id: projectId,
      name,
      rootPath,
      projectFilePath,
      width,
      height,
      fps,
      defaultLanguage: 'zh-CN',
      createdAt: now,
      updatedAt: now,
    },
    settingsSnapshot: settings,
    media: [],
    transcripts: [],
    timeline,
    ai: {
      conversations: [],
      commandHistory: [],
      analysisResults: [],
    },
    exports: [],
    tasks: [],
    cache: buildCacheState(rootPath, cacheRoot),
    integrations: {
      dependencyChecks: [],
      detectedVersions: {},
      lastDependencyCheckAt: undefined,
    },
    createdAt: now,
    updatedAt: now,
  };

  saveProjectFile(fs, projectFilePath, projectFile);
  return projectFile;
}

// ─── openProject ────────────────────────────────────────────────────

export interface OpenProjectOptions {
  fs: FsAdapter;
  projectFilePath: string;
}

export interface OpenProjectResult {
  projectFile: AieditProjectFile;
  validation: ProjectValidationResult;
}

export function openProject(options: OpenProjectOptions): OpenProjectResult {
  const { fs, projectFilePath } = options;

  if (!fs.exists(projectFilePath)) {
    throw new Error(`项目文件不存在: ${projectFilePath}`);
  }

  const raw = fs.readFile(projectFilePath);
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error(`项目文件 JSON 解析失败: ${projectFilePath}`);
  }

  const validation = validateProject(data);
  const projectFile = data as AieditProjectFile;

  if (typeof projectFile.project === 'object') {
    projectFile.project.lastOpenedAt = new Date().toISOString();
  }

  return { projectFile, validation };
}

// ─── saveProject ────────────────────────────────────────────────────

export function saveProjectFile(fs: FsAdapter, projectFilePath: string, projectFile: AieditProjectFile): void {
  projectFile.updatedAt = new Date().toISOString();
  if (projectFile.project) {
    projectFile.project.updatedAt = projectFile.updatedAt;
  }

  const tmpPath = projectFilePath + '.tmp';
  fs.writeFile(tmpPath, JSON.stringify(projectFile, null, 2));
  fs.rename(tmpPath, projectFilePath);
}

// ─── autosaveProject ────────────────────────────────────────────────

export function autosaveProjectFile(fs: FsAdapter, projectFilePath: string, projectFile: AieditProjectFile): void {
  const autosavePath = projectFilePath.replace('.aiedit.json', '.autosave.aiedit.json');
  projectFile.updatedAt = new Date().toISOString();
  fs.writeFile(autosavePath, JSON.stringify(projectFile, null, 2));
}
