import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(appRoot, relativePath), 'utf8');

const packageJson = JSON.parse(read('package.json'));
const appCss = read('src/App.css');
const mainWorkspace = read('src/pages/MainWorkspace.tsx');
const previewPanel = read('src/components/PreviewPanel.tsx');
const timelinePanel = read('src/components/TimelinePanel.tsx');
const templateSelector = read('src/components/TemplateSelector.tsx');
const sceneDialog = read('src/components/SceneDetectionDialog.tsx');
const styleDialog = read('src/components/StyleTransferDialog.tsx');
const aiTestHttpServer = read('electron/ai-test/aiTestHttpServer.ts');

assert.equal(
  packageJson.scripts['verify:ui-layout-polish'],
  'node scripts/verify-ui-layout-polish.mjs',
  'package.json should expose verify:ui-layout-polish',
);

for (const className of [
  'workspace-panel-col--source',
  'workspace-panel-col--preview',
  'workspace-panel-col--ai',
]) {
  assert.ok(mainWorkspace.includes(className), `MainWorkspace should name ${className}`);
}

assert.ok(
  appCss.includes('grid-template-columns: minmax(200px, 240px) minmax(520px, 1fr) minmax(300px, 360px);'),
  'Workspace grid should give preview a dominant responsive center column',
);
assert.ok(appCss.includes('grid-template-areas:'), 'Workspace grid should use named areas');
assert.ok(appCss.includes('.workspace-panel-col--preview'), 'Workspace CSS should style the preview column');

assert.ok(previewPanel.includes('preview-player-controls'), 'PreviewPanel should expose a stable controls wrapper');
assert.ok(appCss.includes('.preview-player-footer {'), 'Preview footer CSS should exist');
assert.ok(appCss.includes('position: sticky;') && appCss.includes('bottom: 0;'), 'Preview controls should stay pinned at the bottom');

assert.ok(timelinePanel.includes('const MARKER_LANE_HEIGHT'), 'TimelinePanel should split out a marker lane height');
assert.ok(timelinePanel.includes('const TIME_RULER_HEIGHT'), 'TimelinePanel should split out a time ruler height');
assert.ok(timelinePanel.includes('timeline-marker-overlay'), 'Timeline marker overlay should use a class instead of anonymous inline-only layout');
assert.ok(timelinePanel.includes('timeline-empty-state'), 'Timeline empty state should use the shared state styling hook');
assert.ok(appCss.includes('.timeline-marker-overlay'), 'Timeline marker overlay should be styled in CSS');
assert.ok(appCss.includes('.timeline-marker-diamond'), 'Timeline marker diamonds should be styled in CSS');

for (const [name, source] of [
  ['TemplateSelector', templateSelector],
  ['SceneDetectionDialog', sceneDialog],
  ['StyleTransferDialog', styleDialog],
]) {
  assert.ok(source.includes('workflow-dialog'), `${name} should use shared workflow-dialog layout`);
  assert.ok(source.includes('workflow-dialog-grid'), `${name} should use two-column workflow grid`);
}
assert.ok(appCss.includes('.workflow-dialog'), 'App.css should define workflow dialog shell styles');
assert.ok(appCss.includes('.workflow-dialog-grid'), 'App.css should define workflow dialog grid styles');

for (const stateClass of ['ui-state-empty', 'ui-state-loading', 'ui-state-error']) {
  assert.ok(appCss.includes(stateClass), `App.css should define ${stateClass}`);
}
assert.ok(
  templateSelector.includes('ui-state-empty') || sceneDialog.includes('ui-state-empty') || styleDialog.includes('ui-state-empty'),
  'At least one dialog should use the shared empty state class',
);
assert.ok(sceneDialog.includes('ui-state-loading') || styleDialog.includes('ui-state-loading'), 'Dialogs should use the shared loading state class');
assert.ok(sceneDialog.includes('ui-state-error') && styleDialog.includes('ui-state-error'), 'Dialogs should use the shared error state class');

assert.ok(aiTestHttpServer.includes("req.url === '/ai-test'"), 'AI test HTTP server should serve a test bench at /ai-test');
assert.ok(aiTestHttpServer.includes('renderAiTestBenchHtml'), 'AI test HTTP server should render a dedicated test bench HTML page');
assert.ok(aiTestHttpServer.includes('ai-test-bench-shell'), 'AI test bench HTML should include the shell layout');
assert.ok(aiTestHttpServer.includes('ai-test-bench-summary'), 'AI test bench HTML should include a fixed summary strip');
assert.ok(aiTestHttpServer.includes('ai-test-bench-grid'), 'AI test bench HTML should include a three-column grid');

assert.ok(appCss.includes('box-shadow: none;'), 'Panels should avoid stacked card shadows in the polished layout');
assert.ok(appCss.includes('border-radius: 6px;'), 'Panel/layout radius should be compact');

console.log('PASS ui layout polish static verification');
