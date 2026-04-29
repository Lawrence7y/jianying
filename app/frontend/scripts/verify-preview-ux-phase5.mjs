import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '../../..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const aiSettings = read('app/frontend/src/components/settings/AiSettingsPage.tsx');
const integrationSettings = read('app/frontend/src/components/settings/IntegrationSettingsPage.tsx');
const exportCenter = read('app/frontend/src/components/ExportCenter.tsx');
const firstLaunchWizard = read('app/frontend/src/components/FirstLaunchWizard.tsx');
const aiChatPanel = read('app/frontend/src/components/AIChatPanel.tsx');
const shortcutSettings = read('app/frontend/src/components/settings/ShortcutSettingsPage.tsx');
const appCss = read('app/frontend/src/App.css');
const electronMain = read('app/frontend/electron/main.ts');
const backendStarter = read('app/frontend/electron/backendStarter.ts');
const packageJson = JSON.parse(read('app/frontend/package.json'));

assert.equal(
  packageJson.scripts['verify:preview-ux-phase5'],
  'node scripts/verify-preview-ux-phase5.mjs',
  'package.json should expose verify:preview-ux-phase5',
);

assert.ok(
  fs.existsSync(path.join(root, 'app/frontend/src/components/settings/ApiKeyDialog.tsx')),
  'ApiKeyDialog component should exist',
);

assert.ok(!integrationSettings.includes('prompt('), 'IntegrationSettingsPage should not use browser prompt for API key');
assert.ok(!firstLaunchWizard.includes('prompt('), 'FirstLaunchWizard should not use browser prompt for API key');
assert.ok(!aiSettings.includes('apiKeyInput'), 'AiSettingsPage should not keep persistent inline apiKeyInput state');
assert.ok(!aiSettings.includes('s.llm.apiKey'), 'AiSettingsPage should not derive key status from redacted apiKey');
assert.ok(
  aiSettings.includes('s.llm.hasApiKey') || aiSettings.includes('getApiKeyStatus'),
  'AiSettingsPage should derive key status from hasApiKey or getApiKeyStatus',
);
assert.ok(aiSettings.includes('ApiKeyDialog'), 'AiSettingsPage should use ApiKeyDialog');
assert.ok(integrationSettings.includes('ApiKeyDialog'), 'IntegrationSettingsPage should use ApiKeyDialog');
assert.ok(firstLaunchWizard.includes('ApiKeyDialog'), 'FirstLaunchWizard should use ApiKeyDialog');
assert.ok(aiSettings.includes('AI 只生成操作计划'), 'AI settings should explain plan-only safety');
assert.ok(!aiSettings.includes('<option value="never">'), 'AI settings should not expose a never-confirm option');
assert.ok(aiSettings.includes('预览偏好') || aiSettings.includes('后续版本逐步接入'), 'AiSettingsPage should clarify preview-only preferences');

assert.ok(exportCenter.includes('导出没有完成'), 'ExportCenter should explain failed export state');
assert.ok(exportCenter.includes('复制错误信息'), 'ExportCenter should expose copy error action');
assert.ok(exportCenter.includes('导出诊断包'), 'ExportCenter should expose diagnostic export action');
assert.ok(exportCenter.includes('集成设置'), 'ExportCenter should link failed users to Integration settings');
assert.ok(!exportCenter.includes("exportTarget !== 'batch'"), 'ExportCenter should keep the primary action available for batch export');

assert.ok(!aiChatPanel.includes('integration.llmModel'), 'AIChatPanel should not display stale integration-side llm model');
assert.ok(
  integrationSettings.includes('syncLlmSettings') || integrationSettings.includes('buildLlmPayload'),
  'IntegrationSettingsPage should sync llm settings into the runtime llm config',
);
assert.ok(
  firstLaunchWizard.includes('syncLlmSettings') || firstLaunchWizard.includes('buildLlmPayload'),
  'FirstLaunchWizard should sync llm settings into the runtime llm config',
);
assert.ok(!shortcutSettings.includes('>已绑定<'), 'ShortcutSettingsPage should not mark every shortcut as already bound');
assert.ok(
  shortcutSettings.includes('已接入') && shortcutSettings.includes('未接入'),
  'ShortcutSettingsPage should distinguish implemented shortcuts from pending ones',
);

assert.ok(appCss.includes('@media (max-width: 1280px)'), 'App.css should include medium workspace breakpoint');
assert.ok(appCss.includes('@media (max-width: 900px)'), 'App.css should include small workspace breakpoint');
assert.ok(appCss.includes('.api-key-dialog'), 'App.css should style API key dialog');
assert.ok(electronMain.includes('readStartupPythonPath'), 'Electron main process should resolve Python path before starting backend');
assert.ok(
  electronMain.includes('startBackend(readStartupPythonPath())'),
  'Electron main process should start backend in the current runtime mode using the resolved Python path',
);
assert.ok(!electronMain.includes('if (app.isPackaged)'), 'Electron main process should not skip backend startup in dev mode');
assert.ok(
  backendStarter.includes("path.join(__dirname, '..', '..', 'backend', 'main.py')"),
  'backendStarter should point dev mode at app/backend/main.py instead of the repo root',
);

console.log('PASS preview ux phase5');
