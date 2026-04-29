import { create } from 'zustand';
import type { TranscriptionProvider } from '../services/backendClient';
import type { DependencyCheckResult } from '@core/project-model';
import { useProjectStore } from './projectStore';

export interface GeneralSettings {
  autoSave: boolean;
  autoSaveIntervalMin: number;
  language: 'zh-CN';
  theme: 'light' | 'dark' | 'system';
  restoreLastProject: boolean;
  recentProjectCount: number;
  defaultProjectPath: string;
  crashRecovery: boolean;
  logLevel: string;
  uiScale: number;
  processFileEnabled: boolean;
  processFilePath: string;
  cleanupPolicy: string;
}

export interface AISettings {
  defaultModel: string;
  autoRoughCut: boolean;
  highlightSensitivity: number;
  fillerRemoval: string;
  summaryLength: string;
  textSelectionMode: string;
  titleGeneration: boolean;
  coverGeneration: boolean;
  contextMemory: boolean;
  confirmationMode: string;
}

export interface TimelineSettings {
  snap: boolean;
  defaultTrackHeight: 'small' | 'medium' | 'large';
  autoAlign: boolean;
  dragSensitivity: number;
  timelineDensity: 'low' | 'medium' | 'high';
  showVideoTrack: boolean;
  showAudioTrack: boolean;
  wheelZoom: string;
  playheadFollow: string;
  autoSelectAfterSplit: boolean;
  doubleClickBehavior: string;
  showSubtitleTrack: boolean;
  thumbnailDensity: 'low' | 'medium' | 'high';
  waveformDisplay: boolean;
  previewCachePolicy: string;
}

export interface TranscriptionSettings {
  language: string;
  wordTimestamp: boolean;
  sentenceTimestamp: boolean;
  speakerDiarization: boolean;
  punctuationRestore: boolean;
  oralCorrection: boolean;
  subtitleMaxLines: number;
  subtitleMaxChars: number;
  glossaryPath: string;
  noiseSuppression: boolean;
  vadThreshold: number;
  subtitleStyle: string;
}

export interface ExportSettingsGroup {
  frameRate: string;
  videoBitrate: string;
  openFolderAfterExport: boolean;
  notifyOnComplete: boolean;
  autoQueueExport: boolean;
  overwritePolicy: string;
  attachJianyingDraft: boolean;
  attachCliSkill: boolean;
  backgroundExportPolicy: string;
  autoOpenJianyingAfterExport: boolean;
}

export interface ShortcutSettings {
  shortcuts: Record<string, string>;
}

export interface LLMConfig {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  active: boolean;
}

export interface IntegrationSettings {
  ffmpegPath: string;
  jianyingPath: string;
  cliSkillPath: string;
  pythonEnvPath: string;
  whisperServicePath: string;
  localModelDir: string;
  externalPluginDir: string;
  proxyMode: string;
  httpProxy: string;
  httpsProxy: string;
  noProxy: string;
  llmBaseUrl: string;
  llmModel: string;
  llmJsonMode: boolean;
  llmConfigs: LLMConfig[];
  dependencyChecks: DependencyCheckResult[];
  lastDependencyCheckAt: string | null;
}

interface SettingsStoreState {
  provider: TranscriptionProvider;
  whisperServiceUrl: string;
  modelSize: string;
  pythonPath: string;
  cachePath: string;
  cacheMaxSizeGB: number;
  defaultFormat: 'mp4' | 'mov' | 'mp3' | 'wav';
  defaultPreset: '720p' | '1080p' | 'source';
  defaultCodec: 'h264' | 'h265' | 'copy';
  defaultExportPath: string;
  audioBitrate: string;
  audioSampleRate: string;
  general: GeneralSettings;
  ai: AISettings;
  timeline: TimelineSettings;
  transcription: TranscriptionSettings;
  exportSettings: ExportSettingsGroup;
  shortcuts: ShortcutSettings;
  integration: IntegrationSettings;

  setProvider: (p: TranscriptionProvider) => void;
  setPythonPath: (p: string) => void;
  loadFromProject: () => void;
  saveToProject: () => void;
  runDependencyCheck: () => Promise<void>;
  saveGlobalSettings: () => Promise<void>;
}

export const useSettingsStore = create<SettingsStoreState>((set, get) => ({
  provider: 'mock',
  whisperServiceUrl: 'http://127.0.0.1:8000',
  modelSize: 'base',
  pythonPath: 'C:\\Program Files\\Python311\\python.exe',
  cachePath: 'C:\\Users\\26707\\AppData\\Local\\aiedit\\cache',
  cacheMaxSizeGB: 20,
  defaultFormat: 'mp4',
  defaultPreset: '1080p',
  defaultCodec: 'h264',
  defaultExportPath: 'C:\\Users\\26707\\Desktop\\aiedit-exports',
  audioBitrate: '192',
  audioSampleRate: '48000',
  general: {
    autoSave: true,
    autoSaveIntervalMin: 5,
    language: 'zh-CN',
    theme: 'system',
    restoreLastProject: true,
    recentProjectCount: 10,
    defaultProjectPath: '',
    crashRecovery: true,
    logLevel: 'info',
    uiScale: 1,
    processFileEnabled: false,
    processFilePath: '',
    cleanupPolicy: 'ask',
  },
  ai: {
    defaultModel: 'gpt-4o',
    autoRoughCut: true,
    highlightSensitivity: 0.7,
    fillerRemoval: 'moderate',
    summaryLength: 'medium',
    textSelectionMode: 'sentence',
    titleGeneration: true,
    coverGeneration: false,
    contextMemory: true,
    confirmationMode: 'smart',
  },
  timeline: {
    snap: true,
    defaultTrackHeight: 'medium',
    autoAlign: true,
    dragSensitivity: 1,
    timelineDensity: 'medium',
    showVideoTrack: true,
    showAudioTrack: true,
    wheelZoom: 'ctrl',
    playheadFollow: 'smooth',
    autoSelectAfterSplit: true,
    doubleClickBehavior: 'play',
    showSubtitleTrack: true,
    thumbnailDensity: 'medium',
    waveformDisplay: true,
    previewCachePolicy: 'auto',
  },
  transcription: {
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
  },
  exportSettings: {
    frameRate: 'auto',
    videoBitrate: 'auto',
    openFolderAfterExport: true,
    notifyOnComplete: true,
    autoQueueExport: false,
    overwritePolicy: 'ask',
    attachJianyingDraft: false,
    attachCliSkill: false,
    backgroundExportPolicy: 'auto',
    autoOpenJianyingAfterExport: true,
  },
  shortcuts: {
    shortcuts: {},
  },
  integration: {
    ffmpegPath: 'C:\\ffmpeg\\ffmpeg-8.1-essentials_build\\bin\\ffmpeg.exe',
    jianyingPath: 'C:\\Users\\26707\\AppData\\Local\\JianyingPro\\Apps\\JianyingPro.exe',
    cliSkillPath: 'E:\\AiProject\\skills\\jianying',
    pythonEnvPath: 'C:\\Program Files\\Python311\\python.exe',
    whisperServicePath: '',
    localModelDir: '',
    externalPluginDir: '',
    proxyMode: 'system',
    httpProxy: '',
    httpsProxy: '',
    noProxy: '',
    llmBaseUrl: '',
    llmModel: 'gpt-4o',
    llmJsonMode: true,
    llmConfigs: [
      { id: 'default', name: '默认 (OpenAI)', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', active: true },
    ],
    dependencyChecks: [],
    lastDependencyCheckAt: null,
  },

  setProvider: (p) => set({ provider: p }),
  setPythonPath: (p) => set({ pythonPath: p }),

  loadFromProject: () => {
    const pf = useProjectStore.getState().projectFile;
    if (!pf) return;
    const s = pf.settingsSnapshot;
    const oldTopLevel = pf.integrations?.dependencyChecks ?? [];
    set({
      cachePath: s.general.cachePath ?? '',
      cacheMaxSizeGB: pf.cache.maxSizeGB ?? 20,
      defaultFormat: (s.export.defaultFormat as any) ?? 'mp4',
      defaultExportPath: s.export.outputPath ?? '',
      integration: {
        ...get().integration,
        dependencyChecks: oldTopLevel.length > 0 ? oldTopLevel : get().integration.dependencyChecks,
        lastDependencyCheckAt: pf.integrations?.lastDependencyCheckAt ?? get().integration.lastDependencyCheckAt,
      },
    });
  },

  saveToProject: () => {
    const s = get();
    const pf = useProjectStore.getState().projectFile;
    if (!pf) return;
    pf.settingsSnapshot.general.cachePath = s.cachePath;
    pf.settingsSnapshot.export.defaultFormat = s.defaultFormat;
    pf.settingsSnapshot.export.outputPath = s.defaultExportPath;
    pf.cache.maxSizeGB = s.cacheMaxSizeGB;
    pf.integrations.dependencyChecks = s.integration.dependencyChecks;
    pf.integrations.lastDependencyCheckAt = s.integration.lastDependencyCheckAt ?? undefined;
    useProjectStore.getState().markDirty();
  },

  runDependencyCheck: async () => {
    const api = window.electronAPI;
    if (!api || !api.depsCheckAll) return;
    const s = get();
    const results = await api.depsCheckAll({
      ffmpegPath: s.integration.ffmpegPath,
      pythonPath: s.integration.pythonEnvPath || s.pythonPath,
      backendDir: '',
      whisperServiceUrl: s.whisperServiceUrl,
      jianyingPath: s.integration.jianyingPath,
      cliSkillPath: s.integration.cliSkillPath,
      cachePath: s.cachePath,
      exportPath: s.defaultExportPath,
      llmBaseUrl: s.integration.llmBaseUrl,
    });
    set((state) => ({
      integration: {
        ...state.integration,
        dependencyChecks: results,
        lastDependencyCheckAt: new Date().toISOString(),
      },
    }));
    const pf = useProjectStore.getState().projectFile;
    if (pf) {
      pf.integrations.dependencyChecks = results;
      pf.integrations.lastDependencyCheckAt = new Date().toISOString();
      useProjectStore.getState().markDirty();
    }
  },

  saveGlobalSettings: async () => {
    const api = window.electronAPI;
    if (!api) return;
    const s = get();
    const existing = await api.loadSettings().catch(() => ({} as Record<string, unknown>));
    const payload = {
      ...existing,
      provider: s.provider,
      whisperServiceUrl: s.whisperServiceUrl,
      modelSize: s.modelSize,
      pythonPath: s.pythonPath,
      cachePath: s.cachePath,
      cacheMaxSizeGB: s.cacheMaxSizeGB,
      defaultFormat: s.defaultFormat,
      defaultPreset: s.defaultPreset,
      defaultCodec: s.defaultCodec,
      defaultExportPath: s.defaultExportPath,
      audioBitrate: s.audioBitrate,
      audioSampleRate: s.audioSampleRate,
      general: s.general,
      ai: s.ai,
      timeline: s.timeline,
      transcription: s.transcription,
      exportSettings: s.exportSettings,
      shortcuts: s.shortcuts,
      integration: s.integration,
    };
    const existingLlm = (existing as any)?.llm;
    if (existingLlm) {
      const { hasApiKey, apiKeyMasked, ...llmPayload } = existingLlm as Record<string, unknown>;
      (payload as any).llm = llmPayload;
    }
    await api.saveSettings(payload);
  },
}));
