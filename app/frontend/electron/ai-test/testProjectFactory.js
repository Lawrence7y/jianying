"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDemoProject = createDemoProject;
const node_path_1 = __importDefault(require("node:path"));
const testWorkspace_1 = require("./testWorkspace");
async function createDemoProject(options) {
    const workspace = await (0, testWorkspace_1.ensureAiTestWorkspace)();
    const now = new Date().toISOString();
    const projectId = options.projectId || `test_project_${options.preset}_${Date.now().toString(36)}`;
    const projectRoot = node_path_1.default.join(workspace, 'projects', projectId);
    const projectFilePath = node_path_1.default.join(projectRoot, 'project.aiedit.json');
    const project = {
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
                cachePath: node_path_1.default.join(projectRoot, 'cache'),
                processFilesEnabled: false,
                processFilesPathMode: 'follow_project_cache',
                processFilesPath: node_path_1.default.join(projectRoot, 'cache', 'process-files'),
            },
            ai: { providerId: 'mock', modelName: 'mock-agent-test', baseUrl: '', useLocalModel: true },
            transcription: { languageMode: 'auto', wordTimestamp: true, sentenceTimestamp: true, model: 'mock' },
            export: {
                defaultFormat: 'mp4',
                defaultResolution: '1080p',
                outputPath: node_path_1.default.join(projectRoot, 'exports'),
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
            rootPath: node_path_1.default.join(projectRoot, 'cache'),
            thumbnailsPath: node_path_1.default.join(projectRoot, 'cache', 'thumbnails'),
            waveformPath: node_path_1.default.join(projectRoot, 'cache', 'waveform'),
            proxyPath: node_path_1.default.join(projectRoot, 'cache', 'proxy'),
            transcriptPath: node_path_1.default.join(projectRoot, 'cache', 'transcript'),
            aiResultsPath: node_path_1.default.join(projectRoot, 'cache', 'ai-results'),
            processFilesPath: node_path_1.default.join(projectRoot, 'cache', 'process-files'),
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
    await (0, testWorkspace_1.writeWorkspaceJson)(node_path_1.default.join('projects', projectId, 'project.aiedit.json'), project);
    return project;
}
function createEmptyTimeline(projectId) {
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
