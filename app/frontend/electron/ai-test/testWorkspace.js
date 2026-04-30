"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRunId = createRunId;
exports.getAiTestWorkspace = getAiTestWorkspace;
exports.ensureAiTestWorkspace = ensureAiTestWorkspace;
exports.assertInsideWorkspace = assertInsideWorkspace;
exports.resetAiTestWorkspace = resetAiTestWorkspace;
exports.writeWorkspaceJson = writeWorkspaceJson;
exports.redactLogLine = redactLogLine;
const promises_1 = __importDefault(require("node:fs/promises"));
const node_path_1 = __importDefault(require("node:path"));
const node_os_1 = __importDefault(require("node:os"));
const node_crypto_1 = __importDefault(require("node:crypto"));
function createRunId() {
    return `run_${Date.now()}_${node_crypto_1.default.randomBytes(4).toString('hex')}`;
}
function getAiTestWorkspace() {
    if (process.env.AI_TEST_WORKSPACE?.trim()) {
        return process.env.AI_TEST_WORKSPACE.trim();
    }
    const appData = process.env.APPDATA || node_path_1.default.join(node_os_1.default.homedir(), 'AppData', 'Roaming');
    return node_path_1.default.join(appData, '@aiedit', 'test-workspace');
}
async function ensureAiTestWorkspace() {
    const workspace = node_path_1.default.resolve(getAiTestWorkspace());
    assertSafeWorkspaceRoot(workspace);
    await promises_1.default.mkdir(workspace, { recursive: true });
    return workspace;
}
function assertInsideWorkspace(targetPath) {
    const workspace = node_path_1.default.resolve(getAiTestWorkspace());
    const resolved = node_path_1.default.resolve(targetPath);
    const relative = node_path_1.default.relative(workspace, resolved);
    if (relative === '' || (!relative.startsWith('..') && !node_path_1.default.isAbsolute(relative))) {
        return;
    }
    throw new Error(`Blocked path outside AI test workspace: ${redactLogLine(resolved)}`);
}
async function resetAiTestWorkspace(options) {
    const workspace = await ensureAiTestWorkspace();
    if (!options?.keepLogs) {
        await promises_1.default.rm(workspace, { recursive: true, force: true });
        await promises_1.default.mkdir(workspace, { recursive: true });
        return;
    }
    const entries = await promises_1.default.readdir(workspace, { withFileTypes: true });
    for (const entry of entries) {
        if (entry.name === 'logs')
            continue;
        const target = node_path_1.default.join(workspace, entry.name);
        assertInsideWorkspace(target);
        await promises_1.default.rm(target, { recursive: true, force: true });
    }
}
async function writeWorkspaceJson(relativePath, value) {
    const workspace = await ensureAiTestWorkspace();
    const target = node_path_1.default.join(workspace, relativePath);
    assertInsideWorkspace(target);
    await promises_1.default.mkdir(node_path_1.default.dirname(target), { recursive: true });
    await promises_1.default.writeFile(target, JSON.stringify(value, null, 2), 'utf8');
    return target;
}
function redactLogLine(line) {
    const home = escapeRegExp(node_os_1.default.homedir());
    return String(line)
        .replace(/Authorization:\s*Bearer\s+[A-Za-z0-9._-]+/gi, 'Authorization: Bearer [REDACTED]')
        .replace(/api[_-]?key["'=:\s]+[^&\s",}]+/gi, 'api_key=[REDACTED]')
        .replace(/token["'=:\s]+[^&\s",}]+/gi, 'token=[REDACTED]')
        .replace(new RegExp(home, 'gi'), node_path_1.default.join(node_path_1.default.parse(node_os_1.default.homedir()).root, 'Users', '[USER]'))
        .replace(/C:\\Users\\[^\\\s]+/gi, 'C:\\Users\\[USER]');
}
function assertSafeWorkspaceRoot(workspace) {
    const parsed = node_path_1.default.parse(workspace);
    const normalizedHome = node_path_1.default.resolve(node_os_1.default.homedir());
    if (workspace === parsed.root || workspace === normalizedHome) {
        throw new Error(`Unsafe AI test workspace path: ${redactLogLine(workspace)}`);
    }
    if (!workspace.toLowerCase().includes(`${node_path_1.default.sep}@aiedit${node_path_1.default.sep}`.toLowerCase())
        && !workspace.toLowerCase().includes(`${node_path_1.default.sep}aiedit${node_path_1.default.sep}`.toLowerCase())
        && !workspace.toLowerCase().endsWith(`${node_path_1.default.sep}test-workspace`.toLowerCase())) {
        throw new Error(`AI test workspace must be an isolated test directory: ${redactLogLine(workspace)}`);
    }
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
