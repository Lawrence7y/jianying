import { create } from 'zustand';
import type { ProjectTask, TaskType, TaskStatus } from '@core/task-model';
import { useProjectStore } from './projectStore';

interface TaskStoreState {
  tasks: Record<string, ProjectTask>;

  createTask(type: TaskType, context?: ProjectTask['context']): ProjectTask;
  updateProgress(id: string, progress: number, message?: string): void;
  markRunning(id: string): void;
  markSuccess(id: string, message?: string): void;
  markFailed(id: string, error: string): void;
  markCancelled(id: string): void;
  getTask(id: string): ProjectTask | undefined;
  getRunningTasks(): ProjectTask[];
  getAllTasks(): ProjectTask[];
  retryTask(id: string): void;
  reloadFromProject(): void;
  cancelTask(id: string): void;
  appendLog(id: string, line: string): void;
  generateRunId(): string;
}

export const useTaskStore = create<TaskStoreState>((set, get) => ({
  tasks: {},

  createTask(type: TaskType, context?: ProjectTask['context']): ProjectTask {
    const task: ProjectTask = {
      id: `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      status: 'queued',
      progress: 0,
      message: '',
      source: 'real',
      retryable: false,
      runId: '',
      logs: [],
      cancelable: false,
      context,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    set((s) => ({ tasks: { ...s.tasks, [task.id]: task } }));
    useProjectStore.getState().upsertTask(task);
    useProjectStore.getState().markTaskDirty();
    return task;
  },

  updateProgress(id: string, progress: number, message?: string) {
    set((s) => {
      const existing = s.tasks[id];
      if (!existing) return s;
      const updated = { ...existing, progress, message: message ?? existing.message, updatedAt: new Date().toISOString() };
      return { tasks: { ...s.tasks, [id]: updated } };
    });
  },

  markRunning(id: string) {
    const task = get().tasks[id];
    if (!task) return;
    const runId = get().generateRunId();
    const updated = { ...task, status: 'running' as TaskStatus, runId, cancelable: true, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
  },

  markSuccess(id: string, message?: string) {
    const task = get().tasks[id];
    if (!task) return;
    const updated = { ...task, status: 'success' as TaskStatus, progress: 100, message: message ?? task.message, retryable: false, cancelable: false, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
    useProjectStore.getState().markTaskDirty();
  },

  markFailed(id: string, error: string) {
    const task = get().tasks[id];
    if (!task) return;
    const updated = { ...task, status: 'failed' as TaskStatus, error, retryable: true, cancelable: false, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
    useProjectStore.getState().markTaskDirty();
  },

  markCancelled(id: string) {
    const task = get().tasks[id];
    if (!task) return;
    const updated = { ...task, status: 'cancelled' as TaskStatus, retryable: false, cancelable: false, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
    useProjectStore.getState().markTaskDirty();
  },

  getTask(id: string) {
    return get().tasks[id];
  },

  getRunningTasks() {
    return Object.values(get().tasks).filter((t) => t.status === 'running' || t.status === 'queued');
  },

  getAllTasks() {
    return Object.values(get().tasks).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  },

  retryTask(id: string) {
    const task = get().tasks[id];
    if (!task || !task.retryable) return;
    const updated = { ...task, status: 'queued' as TaskStatus, progress: 0, error: undefined, runId: '', logs: [], warnings: undefined, retryable: false, cancelable: false, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
    useProjectStore.getState().markTaskDirty();
  },

  cancelTask(id: string) {
    const task = get().tasks[id];
    if (!task || !task.cancelable) return;
    const updated = { ...task, status: 'cancelled' as TaskStatus, cancelable: false, updatedAt: new Date().toISOString() };
    set((s) => ({ tasks: { ...s.tasks, [id]: updated } }));
    useProjectStore.getState().upsertTask(updated);
    useProjectStore.getState().markTaskDirty();
  },

  appendLog(id: string, line: string) {
    set((s) => {
      const existing = s.tasks[id];
      if (!existing) return s;
      const truncated = line.slice(0, 500);
      let logs = [...(existing.logs || []), truncated];
      if (logs.length > 200) {
        logs = logs.slice(logs.length - 200);
      }
      const updated = { ...existing, logs };
      return { tasks: { ...s.tasks, [id]: updated } };
    });
  },

  generateRunId() {
    return `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  },

  reloadFromProject() {
    const pf = useProjectStore.getState().projectFile;
    if (!pf?.tasks) return;
    const tasksMap: Record<string, ProjectTask> = {};
    for (const t of pf.tasks) {
      tasksMap[t.id] = t;
    }
    set({ tasks: tasksMap });
  },
}));
