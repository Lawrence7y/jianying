import path from 'node:path';
import type { DemoProjectPreset } from './aiTestTypes';
import { ensureAiTestWorkspace, writeWorkspaceJson } from './testWorkspace';

type DemoProjectOptions = {
  preset: DemoProjectPreset;
  projectId?: string;
};

export async function createDemoProject(options: DemoProjectOptions): Promise<any> {
  const workspace = await ensureAiTestWorkspace();
  const now = new Date().toISOString();
  const projectId = options.projectId || `test_project_${options.preset}_${Date.now().toString(36)}`;
  const projectRoot = path.join(workspace, 'projects', projectId);
  const projectFilePath = path.join(projectRoot, 'project.aiedit.json');

  const project: any = {
    schemaVersion: '1.1.0',
    appVersion: '1.0.0-preview.1',
    isTestProject: true,
    project: {
      id: projectId,
      name: `AI Test ${options.preset}`,
      rootPath: projectRoot,
      projectFilePath,
      width: 1920,
      height: 1080,
      fps: 30,
      defaultLanguage: 'zh-CN',
      createdAt: now,
      updatedAt: now,
    },
    settingsSnapshot: {
      general: {
        autoSave: false,
        cachePath: path.join(projectRoot, 'cache'),
        processFilesEnabled: false,
        processFilesPathMode: 'follow_project_cache',
        processFilesPath: path.join(projectRoot, 'cache', 'process-files'),
      },
      ai: { providerId: 'mock', modelName: 'mock-agent-test', baseUrl: '', useLocalModel: true },
      transcription: { languageMode: 'auto', wordTimestamp: true, sentenceTimestamp: true, model: 'mock' },
      export: {
        defaultFormat: 'mp4',
        defaultResolution: '1080p',
        outputPath: path.join(projectRoot, 'exports'),
        attachJianyingDraft: false,
        attachCliSkillPackage: false,
      },
    },
    media: [],
    transcripts: [],
    timeline: createEmptyTimeline(projectId),
    ai: { conversations: [], commandHistory: [], analysisResults: [] },
    exports: [],
    tasks: [],
    cache: {
      rootPath: path.join(projectRoot, 'cache'),
      thumbnailsPath: path.join(projectRoot, 'cache', 'thumbnails'),
      waveformPath: path.join(projectRoot, 'cache', 'waveform'),
      proxyPath: path.join(projectRoot, 'cache', 'proxy'),
      transcriptPath: path.join(projectRoot, 'cache', 'transcript'),
      aiResultsPath: path.join(projectRoot, 'cache', 'ai-results'),
      processFilesPath: path.join(projectRoot, 'cache', 'process-files'),
      maxSizeGB: 1,
      cleanupPolicy: 'manual',
      files: [],
    },
    integrations: { dependencyChecks: [], detectedVersions: {}, lastDependencyCheckAt: undefined },
    createdAt: now,
    updatedAt: now,
  };

  if (options.preset === 'dependency-missing') {
    project.integrations.dependencyChecks = [
      { key: 'ffmpeg', status: 'missing', message: 'Simulated missing ffmpeg for AI test suite' },
    ];
  }

  await writeWorkspaceJson(path.join('projects', projectId, 'project.aiedit.json'), project);
  return project;
}

function createEmptyTimeline(projectId: string): any {
  const now = new Date().toISOString();
  return {
    id: `timeline_${projectId}`,
    name: 'AI Test Timeline',
    version: 1,
    fps: 30,
    width: 1920,
    height: 1080,
    duration: 0,
    tracks: [
      { id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [] },
      { id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [] },
      { id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [] },
      { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] },
    ],
    markers: [],
    playhead: 0,
    selection: { clipIds: [], trackIds: [] },
    createdAt: now,
    updatedAt: now,
  };
}
