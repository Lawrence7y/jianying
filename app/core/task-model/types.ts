export type TaskType =
  | 'import_media'
  | 'transcribe'
  | 'export_video'
  | 'export_audio'
  | 'export.jianying_draft';

export type TaskStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'failed'
  | 'cancelled'
  | 'interrupted';

export interface ProjectTask {
  id: string;
  type: TaskType;
  status: TaskStatus;
  progress: number;
  message: string;
  error?: string;
  source: 'real' | 'mock' | 'demo';
  retryable: boolean;
  context?: {
    mediaId?: string;
    transcriptId?: string;
    exportJobId?: string;
  };
  createdAt: string;
  updatedAt: string;
  runId: string;
  logs: string[];
  warnings?: string[];
  logFilePath?: string;
  cancelable: boolean;
}
