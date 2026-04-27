export type { DependencyCheckResult, DependencyStatus } from './dependencyTypes';

export {
  type AieditProjectFile,
  type ProjectMeta,
  type MediaType,
  type MediaAsset,
  type MediaCacheRef,
  type TranscriptDocument,
  type TranscriptSegment,
  type TranscriptWord,
  type ProjectSettingsSnapshot,
  type AiProjectState,
  type AiConversation,
  type AiMessage,
  type AiCommandRecord,
  type AiAnalysisResult,
  type CacheState,
  type CacheFileRef,
  type ExportRecord,
  type ExportTarget,
  type ExportSettingsSnapshot,
  type ExportError,
  type IntegrationSnapshot,
  SCHEMA_VERSION,
} from './projectTypes';

export { validateProject } from './projectValidator';
export type { ProjectValidationResult } from './projectValidator';

export { createProject, openProject, saveProjectFile, autosaveProjectFile } from './projectStore';
export type { CreateProjectOptions, OpenProjectOptions, OpenProjectResult, FsAdapter } from './projectStore';

export { migrateProject } from './projectMigration';
export type { Migration } from './projectMigration';

export type { ProjectTask, TaskType, TaskStatus } from '../task-model/types';
