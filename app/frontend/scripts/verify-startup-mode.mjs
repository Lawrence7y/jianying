import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(appRoot, relativePath), 'utf8');

const packageJson = JSON.parse(read('package.json'));
const mainSource = read('electron/main.ts');

assert.equal(
  packageJson.scripts['verify:startup-mode'],
  'node scripts/verify-startup-mode.mjs',
  'package.json should expose verify:startup-mode',
);
assert.equal(
  packageJson.scripts['start:built'],
  'vite build && electron .',
  'start:built should explicitly build renderer then start Electron from dist',
);
assert.ok(
  packageJson.scripts['dev:electron']?.includes('--dev'),
  'dev:electron should explicitly pass --dev when it expects the Vite dev server',
);

assert.ok(mainSource.includes('function getRendererDevServerUrl'), 'main.ts should centralize renderer dev-server selection');
assert.ok(mainSource.includes('process.env.VITE_DEV_SERVER_URL'), 'main.ts should honor an explicit VITE_DEV_SERVER_URL');
assert.ok(mainSource.includes('function loadBuiltRenderer'), 'main.ts should centralize built renderer loading');
assert.ok(mainSource.includes('function loadRenderer'), 'main.ts should load renderer through a guarded helper');
assert.ok(mainSource.includes('did-fail-load'), 'main.ts should fall back when the dev-server load fails');
assert.ok(mainSource.includes('loading built renderer'), 'main.ts should log dev-server fallback');
assert.ok(
  !mainSource.includes("if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev'))"),
  'NODE_ENV=development should not by itself force localhost:5173 loading',
);
assert.ok(
  mainSource.includes("path.join(__dirname, '..', 'dist', 'index.html')"),
  'main.ts should still load the built dist/index.html for normal starts',
);

console.log('PASS startup mode verification');
