# Project 文件格式设计文档

> 核心原则：项目文件保存可恢复的编辑状态；缓存和过程文件可以重新生成；剪映草稿和成片视频只是导出结果，不能作为唯一真相源。

---

## 1. 项目文件目标

项目文件需要保存：

```text
项目元信息
素材引用
转写结果
内部 Timeline Model
AI 对话和命令历史
导出任务与导出记录
设置快照
缓存和过程文件索引
```

项目文件不保存大体积二进制文件，例如视频本体、缩略图图片、波形图、FFmpeg 临时片段。

---

## 2. 推荐目录结构

```text
Project_001/
├─ project.aiedit.json
├─ media/
│  └─ media-index.json
├─ cache/
│  ├─ thumbnails/
│  ├─ waveform/
│  ├─ proxy/
│  ├─ transcript/
│  ├─ ai-results/
│  └─ process-files/
├─ exports/
│  ├─ final-video/
│  ├─ audio/
│  ├─ subtitles/
│  └─ jianying-draft/
└─ logs/
```

| 路径 | 用途 |
|---|---|
| project.aiedit.json | 项目主文件 |
| media/media-index.json | 素材索引 |
| cache/thumbnails | 时间线缩略图 |
| cache/waveform | 音频波形缓存 |
| cache/proxy | 代理视频 |
| cache/transcript | 转写中间结果 |
| cache/ai-results | AI 分析结果 |
| cache/process-files | 过程文件 |
| exports/final-video | 成片导出 |
| exports/audio | 音频导出 |
| exports/subtitles | 字幕导出 |
| exports/jianying-draft | 剪映草稿导出 |
| logs | 运行日志、导出日志、失败记录 |

---

## 3. 顶层结构

```ts
export interface AieditProjectFile {
  schemaVersion: string;
  appVersion: string;
  project: ProjectMeta;
  settingsSnapshot: ProjectSettingsSnapshot;
  media: MediaAsset[];
  transcripts: TranscriptDocument[];
  timeline: Timeline;
  ai: AiProjectState;
  exports: ExportRecord[];
  cache: CacheState;
  integrations: IntegrationSnapshot;
  createdAt: string;
  updatedAt: string;
}
```

---

## 4. ProjectMeta

```ts
export interface ProjectMeta {
  id: string;
  name: string;
  description?: string;
  rootPath: string;
  projectFilePath: string;
  width: number;
  height: number;
  fps: number;
  defaultLanguage: string;
  thumbnail?: string;
  createdAt: string;
  updatedAt: string;
  lastOpenedAt?: string;
}
```

---

## 5. MediaAsset

```ts
export type MediaType = 'video' | 'audio' | 'image' | 'subtitle';

export interface MediaAsset {
  id: string;
  type: MediaType;
  name: string;
  path: string;
  relativePath?: string;
  fingerprint: string;
  duration?: number;
  width?: number;
  height?: number;
  fps?: number;
  sampleRate?: number;
  channels?: number;
  format?: string;
  codec?: string;
  sizeBytes: number;
  importedAt: string;
  lastCheckedAt?: string;
  missing?: boolean;
  cache?: MediaCacheRef;
  metadata?: Record<string, unknown>;
}
```

`fingerprint` 用于识别素材是否移动或替换，第一版可使用：

```text
sha256(filePath + size + mtime)
```

---

## 6. 转写结果

```ts
export interface TranscriptDocument {
  id: string;
  mediaId: string;
  language: string;
  model: string;
  status: 'pending' | 'processing' | 'done' | 'failed';
  segments: TranscriptSegment[];
  sourceAudioPath?: string;
  processFileRefs?: string[];
  createdAt: string;
  updatedAt: string;
}

export interface TranscriptSegment {
  id: string;
  start: number;
  end: number;
  text: string;
  speakerId?: string;
  words?: TranscriptWord[];
}

export interface TranscriptWord {
  id: string;
  start: number;
  end: number;
  text: string;
  confidence?: number;
}
```

---

## 7. 设置快照

项目文件保存打开项目时使用的设置快照，避免全局设置变化导致旧项目不可复现。

```ts
export interface ProjectSettingsSnapshot {
  general: {
    autoSave: boolean;
    cachePath: string;
    processFilesEnabled: boolean;
    processFilesPathMode: 'follow_project_cache' | 'custom';
    processFilesPath: string;
  };
  ai: {
    providerId: string;
    modelName: string;
    baseUrl?: string;
    useLocalModel: boolean;
  };
  transcription: {
    languageMode: 'auto' | 'specific';
    language?: string;
    wordTimestamp: boolean;
    sentenceTimestamp: boolean;
    glossaryPath?: string;
    model: string;
  };
  export: {
    defaultFormat: string;
    defaultResolution: string;
    outputPath: string;
    attachJianyingDraft: boolean;
    attachCliSkillPackage: boolean;
  };
}
```

注意：API Key 不建议保存到项目文件中，应使用系统安全存储或本地加密配置。

---

## 8. AI 状态

```ts
export interface AiProjectState {
  conversations: AiConversation[];
  commandHistory: AiCommandRecord[];
  analysisResults: AiAnalysisResult[];
}

export interface AiConversation {
  id: string;
  title: string;
  messages: AiMessage[];
  createdAt: string;
  updatedAt: string;
}

export interface AiMessage {
  id: string;
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  commandIds?: string[];
  createdAt: string;
}

export interface AiCommandRecord {
  id: string;
  conversationId?: string;
  command: unknown;
  status: 'proposed' | 'confirmed' | 'executed' | 'rejected' | 'failed';
  patchId?: string;
  reason?: string;
  createdAt: string;
  executedAt?: string;
}
```

---

## 9. CacheState

```ts
export interface CacheState {
  rootPath: string;
  thumbnailsPath: string;
  waveformPath: string;
  proxyPath: string;
  transcriptPath: string;
  aiResultsPath: string;
  processFilesPath: string;
  maxSizeGB: number;
  cleanupPolicy: 'keep_7_days_after_export' | 'keep_30_days' | 'manual' | 'on_project_close';
  lastCleanupAt?: string;
  files: CacheFileRef[];
}

export interface CacheFileRef {
  id: string;
  type: 'thumbnail' | 'waveform' | 'proxy' | 'transcript' | 'ai_result' | 'process_file';
  path: string;
  sizeBytes: number;
  relatedMediaId?: string;
  relatedTaskId?: string;
  createdAt: string;
}
```

---

## 10. 过程文件设计

过程文件包括：

```text
音频提取中间文件
转写输入音频
转写原始 JSON
AI 分析原始响应
FFmpeg 裁剪临时片段
导出 concat list
剪映草稿编译中间 JSON
失败任务日志
```

必须存放在：

```text
cache/process-files/
```

默认路径：

```text
D:/Projects/Cache/Project_01/ProcessFiles
```

命名规则：

```text
{taskType}_{taskId}_{timestamp}.{ext}
```

示例：

```text
transcribe_audio_task_abc123_20260425.wav
ffmpeg_clip_task_def456_001.mp4
jianying_draft_task_xyz789_draft_content.json
```

---

## 11. 导出记录

```ts
export type ExportTarget =
  | 'final_video'
  | 'jianying_draft'
  | 'audio_only'
  | 'subtitle_only'
  | 'cli_skill_package'
  | 'batch';

export interface ExportRecord {
  id: string;
  target: ExportTarget;
  status: 'queued' | 'running' | 'success' | 'failed' | 'cancelled';
  outputPath: string;
  settings: ExportSettingsSnapshot;
  timelineVersion: number;
  startedAt?: string;
  finishedAt?: string;
  error?: ExportError;
  logs?: string[];
}
```

---

## 12. 集成快照

```ts
export interface IntegrationSnapshot {
  ffmpegPath?: string;
  jianyingPath?: string;
  pythonPath?: string;
  cliSkillPath?: string;
  whisperServiceUrl?: string;
  detectedVersions: {
    ffmpeg?: string;
    jianying?: string;
    python?: string;
    cliSkill?: string;
  };
  lastEnvironmentCheckAt?: string;
}
```

---

## 13. 保存策略

```text
serialize project
↓
write project.aiedit.json.tmp
↓
fsync
↓
rename to project.aiedit.json
↓
update updatedAt
```

建议同时生成：

```text
project.autosave.aiedit.json
project.aiedit.v1.0.0.backup.json
```

---

## 14. 版本迁移

```ts
export interface Migration {
  from: string;
  to: string;
  migrate(input: unknown): unknown;
}
```

打开项目时：

```text
读取 schemaVersion
↓
执行迁移
↓
备份旧项目文件
↓
保存新项目文件
```

---

## 15. 最小 JSON 示例

```json
{
  "schemaVersion": "1.0.0",
  "appVersion": "0.1.0",
  "project": {
    "id": "project_001",
    "name": "旅行短视频",
    "rootPath": "D:/Projects/TravelShort",
    "projectFilePath": "D:/Projects/TravelShort/project.aiedit.json",
    "width": 1080,
    "height": 1920,
    "fps": 30,
    "defaultLanguage": "zh-CN",
    "createdAt": "2026-04-25T00:00:00.000Z",
    "updatedAt": "2026-04-25T00:00:00.000Z"
  },
  "media": [],
  "transcripts": [],
  "timeline": {
    "id": "timeline_001",
    "name": "主时间线",
    "version": 1,
    "fps": 30,
    "width": 1080,
    "height": 1920,
    "duration": 0,
    "tracks": [],
    "markers": [],
    "playhead": 0,
    "selection": { "clipIds": [], "trackIds": [] },
    "createdAt": "2026-04-25T00:00:00.000Z",
    "updatedAt": "2026-04-25T00:00:00.000Z"
  },
  "ai": {
    "conversations": [],
    "commandHistory": [],
    "analysisResults": []
  },
  "exports": [],
  "cache": {
    "rootPath": "D:/Projects/Cache/Project_001",
    "processFilesPath": "D:/Projects/Cache/Project_001/process-files",
    "maxSizeGB": 20,
    "cleanupPolicy": "keep_7_days_after_export",
    "files": []
  },
  "integrations": {
    "detectedVersions": {}
  },
  "createdAt": "2026-04-25T00:00:00.000Z",
  "updatedAt": "2026-04-25T00:00:00.000Z"
}
```

---

## 16. 给 AI 编码工具的提示词

```text
你正在实现一个 AI 视频剪辑工作台的项目文件系统。
要求：
1. 使用 TypeScript 定义 AieditProjectFile、ProjectMeta、MediaAsset、TranscriptDocument、CacheState、ExportRecord、IntegrationSnapshot 类型。
2. 项目主文件为 project.aiedit.json，必须可序列化和反序列化。
3. 项目目录必须包含 media、cache、exports、logs 目录。
4. 过程文件必须放在 cache/process-files 中，并支持自动清理策略。
5. API Key 不要直接保存到项目文件，使用安全存储或加密配置引用。
6. 实现 createProject、openProject、saveProject、autosaveProject、validateProject、migrateProject。
7. 保存项目时使用临时文件 + rename 的原子保存策略。
8. 支持 schemaVersion 迁移。
输出代码时拆分为 projectTypes.ts、projectStore.ts、projectValidator.ts、projectMigration.ts、cacheManager.ts。
```
