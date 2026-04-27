import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const operationsPath = path.resolve(__dirname, '../../core/timeline-model/operations.ts');
const timelinePanelPath = path.resolve(__dirname, '../src/components/TimelinePanel.tsx');

const operations = fs.readFileSync(operationsPath, 'utf8');
const timelinePanel = fs.readFileSync(timelinePanelPath, 'utf8');

assert.match(operations, /export function moveClip/, 'timeline model must expose moveClip');
assert.match(operations, /export function trimClip/, 'timeline model must expose trimClip');
assert.match(operations, /export function splitClip/, 'timeline model must expose splitClip');
assert.match(operations, /export function deleteClip/, 'timeline model must expose deleteClip');

assert.match(timelinePanel, /trimClip/, 'TimelinePanel should import and use trimClip');
assert.match(timelinePanel, /splitClip/, 'TimelinePanel should import and use splitClip');
assert.match(timelinePanel, /deleteClip/, 'TimelinePanel should import and use deleteClip');
assert.match(timelinePanel, /undoAction/, 'TimelinePanel should expose undoAction');
assert.match(timelinePanel, /redoAction/, 'TimelinePanel should expose redoAction');
assert.match(timelinePanel, /selectedClipId/, 'TimelinePanel should use selectedClipId');
assert.match(timelinePanel, /trim-left|trim-right|mode: 'left'|mode: "left"/, 'TimelinePanel should support trim-left and trim-right modes');
assert.match(timelinePanel, /snap/i, 'TimelinePanel should include snap handling');

console.log('timeline phase1 regression checks passed');
