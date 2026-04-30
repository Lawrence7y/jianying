import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const electronRoot = path.join(appRoot, 'electron');
const aiTestRoot = path.join(electronRoot, 'ai-test');

function readRelative(relativePath) {
  const fullPath = path.join(appRoot, relativePath);
  assert.ok(fs.existsSync(fullPath), `Expected file to exist: ${relativePath}`);
  return fs.readFileSync(fullPath, 'utf8');
}

const requiredFiles = [
  'electron/ai-test/aiTestTypes.ts',
  'electron/ai-test/testWorkspace.ts',
  'electron/ai-test/testAssetRegistry.ts',
  'electron/ai-test/testProjectFactory.ts',
  'electron/ai-test/aiTestAssertions.ts',
  'electron/ai-test/aiTestReport.ts',
  'electron/ai-test/aiTestService.ts',
  'electron/ai-test/aiTestRouter.ts',
  'electron/ai-test/aiTestHttpServer.ts',
];

for (const file of requiredFiles) {
  assert.ok(fs.existsSync(path.join(appRoot, file)), `Missing AI test interface module: ${file}`);
}

const mainSource = readRelative('electron/main.ts');
assert.ok(mainSource.includes('registerAiTestIpcHandlers'), 'Electron main should register ai-test IPC handlers');
assert.ok(mainSource.includes('startAiTestHttpServer'), 'Electron main should start the gated ai-test HTTP server');
assert.ok(!mainSource.includes('startAIDebugServer();'), 'Legacy AI debug server must not start unconditionally');
assert.ok(!mainSource.includes("req.url === '/ai-debug'"), 'Legacy /ai-debug relay should be replaced by /ai-test routes');

const routerSource = readRelative('electron/ai-test/aiTestRouter.ts');
assert.ok(routerSource.includes('AI_TEST_API_ENABLED'), 'Router must enforce AI_TEST_API_ENABLED');
assert.match(routerSource, /AI_TEST_API_ENABLED[^=]*={2,3}\s*['"]true['"]|process\.env\.AI_TEST_API_ENABLED !== ['"]true['"]/, 'Router should require AI_TEST_API_ENABLED=true');

const workspaceSource = readRelative('electron/ai-test/testWorkspace.ts');
assert.ok(workspaceSource.includes('AI_TEST_WORKSPACE'), 'Workspace module should honor AI_TEST_WORKSPACE');
assert.ok(workspaceSource.includes('assertInsideWorkspace'), 'Workspace module should expose a path guard');
assert.ok(workspaceSource.includes('fs.rm'), 'Workspace reset should be able to clear the isolated workspace');
assert.ok(workspaceSource.includes('redactLogLine'), 'Workspace module should provide log redaction');
assert.match(workspaceSource, /C:\\\\Users\\\\\[\w+\]|\\[USER\\]|\[REDACTED\]/, 'Redaction should mask user paths or sensitive values');

const serviceSource = readRelative('electron/ai-test/aiTestService.ts');
for (const command of [
  'test.reset',
  'project.createDemo',
  'media.importTestAsset',
  'transcribe.runMock',
  'selection.selectWords',
  'timeline.compileFromSelection',
  'export.ffmpegDryRun',
  'export.jianyingDryRun',
  'env.checkDependencies',
  'diagnostics.snapshot',
  'test.runRegression',
  'test.runFeatureChecklist',
]) {
  assert.ok(serviceSource.includes(command), `AiTestService should implement ${command}`);
}
assert.ok(serviceSource.includes('runBasicRegression'), 'AiTestService should include a basic regression suite');
assert.ok(serviceSource.includes('runJianyingRegression'), 'AiTestService should include a Jianying dry-run suite');
assert.ok(serviceSource.includes('runDependencyRegression'), 'AiTestService should include a dependency suite');
assert.ok(serviceSource.includes('runFeatureChecklist'), 'AiTestService should include the pending feature checklist suite');

const httpSource = readRelative('electron/ai-test/aiTestHttpServer.ts');
for (const route of ['/ai-test/execute', '/ai-test/snapshot', '/ai-test/regression', '/ai-test/status']) {
  assert.ok(httpSource.includes(route), `HTTP server should expose ${route}`);
}
assert.ok(httpSource.includes('127.0.0.1'), 'HTTP server should bind to localhost only');

const typesSource = readRelative('electron/ai-test/aiTestTypes.ts');
for (const typeName of ['AiTestCommand', 'AiTestResult', 'AiDiagnosticsSnapshot', 'AiTestReport']) {
  assert.ok(typesSource.includes(typeName), `Types module should define ${typeName}`);
}

console.log('PASS ai test interface static verification');
