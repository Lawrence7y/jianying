import type { IpcMain } from 'electron';
import { AiTestService } from './aiTestService';
import type { AiTestCommand } from './aiTestTypes';

const service = new AiTestService();

export function isAiTestEnabled(): boolean {
  return process.env.AI_TEST_API_ENABLED === 'true';
}

export function assertAiTestEnabled(): void {
  if (process.env.AI_TEST_API_ENABLED !== 'true') {
    throw new Error('AI Test API is disabled. Set AI_TEST_API_ENABLED=true in development mode.');
  }
}

export async function executeAiTestCommand(command: AiTestCommand) {
  assertAiTestEnabled();
  return service.execute(command);
}

export async function getAiTestSnapshot() {
  assertAiTestEnabled();
  return service.execute({
    type: 'diagnostics.snapshot',
    payload: {
      includeLogs: true,
      includeProject: true,
      includeTimeline: true,
      includeTranscripts: true,
      includeTasks: true,
    },
  });
}

export function registerAiTestIpcHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('ai-test:execute', async (_event, command: AiTestCommand) => {
    return executeAiTestCommand(command);
  });

  ipcMain.handle('ai-test:snapshot', async () => {
    return getAiTestSnapshot();
  });
}
