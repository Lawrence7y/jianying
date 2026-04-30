"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isAiTestEnabled = isAiTestEnabled;
exports.assertAiTestEnabled = assertAiTestEnabled;
exports.executeAiTestCommand = executeAiTestCommand;
exports.getAiTestSnapshot = getAiTestSnapshot;
exports.registerAiTestIpcHandlers = registerAiTestIpcHandlers;
const aiTestService_1 = require("./aiTestService");
const service = new aiTestService_1.AiTestService();
function isAiTestEnabled() {
    return process.env.AI_TEST_API_ENABLED === 'true';
}
function assertAiTestEnabled() {
    if (process.env.AI_TEST_API_ENABLED !== 'true') {
        throw new Error('AI Test API is disabled. Set AI_TEST_API_ENABLED=true in development mode.');
    }
}
async function executeAiTestCommand(command) {
    assertAiTestEnabled();
    return service.execute(command);
}
async function getAiTestSnapshot() {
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
function registerAiTestIpcHandlers(ipcMain) {
    ipcMain.handle('ai-test:execute', async (_event, command) => {
        return executeAiTestCommand(command);
    });
    ipcMain.handle('ai-test:snapshot', async () => {
        return getAiTestSnapshot();
    });
}
