export type CommandTraceStage = 'planner' | 'validator' | 'approval' | 'executor' | 'rollback' | 'history';

export interface CommandTraceEntry {
  id: string;
  planId: string;
  stage: CommandTraceStage;
  message: string;
  data?: unknown;
  createdAt: string;
}

const MAX_TRACES = 50;
let traceBuffer: CommandTraceEntry[] = [];

export function addTrace(planId: string, stage: CommandTraceStage, message: string, data?: unknown): void {
  const entry: CommandTraceEntry = {
    id: `trace_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`,
    planId, stage, message, data, createdAt: new Date().toISOString(),
  };
  traceBuffer.push(entry);
  if (traceBuffer.length > MAX_TRACES) {
    traceBuffer = traceBuffer.slice(traceBuffer.length - MAX_TRACES);
  }
}

export function getTraces(count = 20): CommandTraceEntry[] {
  return traceBuffer.slice(-count);
}

export function clearTraces(): void {
  traceBuffer = [];
}
