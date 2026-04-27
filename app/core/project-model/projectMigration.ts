import type { ProjectTask } from '../task-model/types';

export interface Migration {
  from: string;
  to: string;
  migrate(data: Record<string, unknown>): Record<string, unknown>;
}

export const migrations: Migration[] = [
  {
    from: '1.0.0',
    to: '1.1.0',
    migrate(data: Record<string, unknown>): Record<string, unknown> {
      const media = (data.media as any[]) ?? [];
      for (const m of media) {
        if (!m.originalPath && m.path) {
          m.originalPath = m.path;
        }
        if (!m.fileHash) {
          m.fileHash = '';
        }
      }

      if (!data.tasks) {
        (data as any).tasks = [];
      } else {
        const tasks = (data as any).tasks as ProjectTask[];
        for (const task of tasks) {
          if (task.status === 'running' || task.status === 'queued' || (task as any).status === 'cancelling') {
            task.status = 'interrupted';
            task.retryable = true;
            task.updatedAt = new Date().toISOString();
          }
          if (!task.source) {
            task.source = 'real';
          }
        }
      }

      (data as any).schemaVersion = '1.1.0';
      return data;
    },
  },
];

export function migrateProject(data: Record<string, unknown>): Record<string, unknown> {
  let version = (data.schemaVersion as string) || '1.0.0';
  let current = data;

  for (const migration of migrations) {
    if (version === migration.from) {
      current = migration.migrate(current);
      version = migration.to;
    }
  }

  if (!data.schemaVersion) {
    current = migrations[0].migrate(current);
  }

  return current;
}
