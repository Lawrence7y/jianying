import type { AieditProjectFile } from '../project-model/projectTypes';
import { SCHEMA_VERSION } from '../project-model/projectTypes';

export function createDemoProject(): AieditProjectFile {
  const now = new Date().toISOString();

  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion: '1.0.0-preview.1',
    project: {
      id: 'demo_project', name: '示例项目 (演示)', rootPath: '', projectFilePath: '',
      width: 1920, height: 1080, fps: 30, defaultLanguage: 'zh-CN',
      createdAt: now, updatedAt: now,
    },
    settingsSnapshot: {
      general: { autoSave: false, cachePath: '', processFilesEnabled: false, processFilesPathMode: 'follow_project_cache', processFilesPath: '' },
      ai: { providerId: 'openai', modelName: 'gpt-4o-mini', baseUrl: 'https://api.openai.com/v1', useLocalModel: false },
      transcription: { languageMode: 'auto', wordTimestamp: true, sentenceTimestamp: true, model: 'mock' },
      export: { defaultFormat: 'mp4', defaultResolution: '1080p', outputPath: '', attachJianyingDraft: false, attachCliSkillPackage: false },
    },
    media: [
      {
        id: 'media_demo_video', type: 'video', name: '产品介绍视频 (演示)',
        path: 'demo://product-intro.mp4', originalPath: 'demo://product-intro.mp4',
        isMock: true, missing: true, fingerprint: 'demo_video',
        duration: 30, width: 1920, height: 1080, fps: 30, sizeBytes: 0, format: 'mp4', codec: 'h264', importedAt: now,
      },
      {
        id: 'media_demo_audio', type: 'audio', name: '采访录音 (演示)',
        path: 'demo://interview.wav', originalPath: 'demo://interview.wav',
        isMock: true, missing: true, fingerprint: 'demo_audio',
        duration: 20, width: 0, height: 0, fps: 0, sizeBytes: 0, format: 'wav', codec: 'pcm', importedAt: now,
      },
    ],
    transcripts: [
      {
        id: 'transcript_demo_video', mediaId: 'media_demo_video', language: 'zh', model: 'mock', status: 'done',
        segments: [
          { id: 'seg_v_001', start: 0, end: 3, text: '今天为大家介绍我们这款产品的核心功能。' },
          { id: 'seg_v_002', start: 3, end: 6, text: '这款产品的**重点**在于高效和易用。' },
          { id: 'seg_v_003', start: 6, end: 9, text: '首先我们来看看它的界面设计。' },
          { id: 'seg_v_004', start: 9, end: 12, text: '用户可以在几分钟内完成**重点**剪辑操作。' },
          { id: 'seg_v_005', start: 12, end: 15, text: '不需要复杂的学习过程。' },
          { id: 'seg_v_006', start: 15, end: 18, text: '这就是我们**产品**的核心价值。' },
          { id: 'seg_v_007', start: 18, end: 21, text: '支持多种格式的导入和导出。' },
          { id: 'seg_v_008', start: 21, end: 24, text: '**重点**功能包括智能转写和文本选片。' },
          { id: 'seg_v_009', start: 24, end: 27, text: '欢迎你亲自体验这款**产品**。' },
          { id: 'seg_v_010', start: 27, end: 30, text: '如有问题可以查看帮助文档。' },
        ],
        createdAt: now, updatedAt: now,
      },
      {
        id: 'transcript_demo_audio', mediaId: 'media_demo_audio', language: 'zh', model: 'mock', status: 'done',
        segments: [
          { id: 'seg_a_001', start: 0, end: 4, text: '您认为这个**产品**在市场上的表现如何？' },
          { id: 'seg_a_002', start: 4, end: 8, text: '我觉得**重点**应该放在用户体验优化上。' },
          { id: 'seg_a_003', start: 8, end: 12, text: '目前来看用户反馈还是比较积极的。' },
          { id: 'seg_a_004', start: 12, end: 16, text: '我们接下来会持续改进**产品**的功能。' },
          { id: 'seg_a_005', start: 16, end: 20, text: '相信不久的将来会有更好的**表现**。' },
        ],
        createdAt: now, updatedAt: now,
      },
    ],
    timeline: {
      id: 'timeline_demo', name: '主时间线', version: 1, fps: 30, width: 1920, height: 1080, duration: 20,
      tracks: [
        {
          id: 'track_video_main', type: 'video', name: '视频轨道', order: 1, locked: false, muted: false, visible: true, height: 60, clips: [
            { id: 'clip_demo_001', type: 'video', trackId: 'track_video_main', mediaId: 'media_demo_video', timelineIn: 0, timelineOut: 10, sourceIn: 0, sourceOut: 10, speed: 1, name: '产品介绍-开场' },
            { id: 'clip_demo_002', type: 'video', trackId: 'track_video_main', mediaId: 'media_demo_video', timelineIn: 10, timelineOut: 20, sourceIn: 15, sourceOut: 25, speed: 1, name: '产品介绍-功能展示' },
          ]
        },
        {
          id: 'track_audio_main', type: 'audio', name: '音频轨道', order: 2, locked: false, muted: false, visible: true, height: 48, clips: [
            { id: 'clip_demo_a001', type: 'audio', trackId: 'track_audio_main', mediaId: 'media_demo_audio', timelineIn: 2, timelineOut: 12, sourceIn: 0, sourceOut: 10, speed: 1 },
          ]
        },
        {
          id: 'track_subtitle_main', type: 'subtitle', name: '字幕轨道', order: 3, locked: false, muted: false, visible: true, height: 40, clips: [
            { id: 'sub_demo_001', type: 'subtitle', trackId: 'track_subtitle_main', timelineIn: 0, timelineOut: 3, text: '今天为大家介绍这款产品的核心功能', transcriptSegmentIds: ['seg_v_001'] },
            { id: 'sub_demo_002', type: 'subtitle', trackId: 'track_subtitle_main', timelineIn: 3, timelineOut: 6, text: '这款产品的重点在于高效和易用', transcriptSegmentIds: ['seg_v_002'] },
            { id: 'sub_demo_003', type: 'subtitle', trackId: 'track_subtitle_main', timelineIn: 10, timelineOut: 15, text: '不需要复杂的学习过程', transcriptSegmentIds: ['seg_v_005'] },
            { id: 'sub_demo_a001', type: 'subtitle', trackId: 'track_subtitle_main', timelineIn: 2, timelineOut: 6, text: '您认为这个产品在市场上的表现如何', transcriptSegmentIds: ['seg_a_001'] },
          ]
        },
        { id: 'track_bgm', type: 'bgm', name: 'BGM 轨道', order: 4, locked: false, muted: false, visible: true, height: 48, clips: [] },
      ],
      markers: [], playhead: 0, selection: { clipIds: [], trackIds: [] }, createdAt: now, updatedAt: now,
    },
    ai: { conversations: [], commandHistory: [], analysisResults: [] },
    exports: [], tasks: [],
    cache: {
      rootPath: '', thumbnailsPath: '', waveformPath: '', proxyPath: '', transcriptPath: '', aiResultsPath: '',
      processFilesPath: '', maxSizeGB: 20, cleanupPolicy: 'keep_7_days_after_export', files: [],
    },
    integrations: { dependencyChecks: [], detectedVersions: {}, lastDependencyCheckAt: undefined },
    createdAt: now, updatedAt: now,
  };
}
