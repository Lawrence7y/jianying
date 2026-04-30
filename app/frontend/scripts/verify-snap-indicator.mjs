import { readFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const storePath = resolve(__dirname, '../src/store/timelineStore.ts');
const panelPath = resolve(__dirname, '../src/components/TimelinePanel.tsx');

let passed = 0;
let failed = 0;

function check(label, condition) {
  if (condition) {
    console.log(`  PASS: ${label}`);
    passed++;
  } else {
    console.log(`  FAIL: ${label}`);
    failed++;
  }
}

console.log('Verifying snap indicator implementation...\n');

// --- Store checks ---
console.log('timelineStore.ts:');
const storeSrc = readFileSync(storePath, 'utf-8');

check('SnapType export exists', /export\s+type\s+SnapType\s*=/.test(storeSrc));
check('snapIndicator state exists', /snapIndicator\s*:/.test(storeSrc));
check('setSnapIndicator action exists', /setSnapIndicator\s*:/.test(storeSrc));
check('clearSnapIndicator action exists', /clearSnapIndicator\s*:/.test(storeSrc));
check('snapIndicator has visible field', /snapIndicator.*visible\s*:\s*boolean/.test(storeSrc));
check('snapIndicator has position field', /snapIndicator.*position\s*:\s*number/.test(storeSrc));
check('snapIndicator has type field', /snapIndicator.*type\s*:/.test(storeSrc));
check('snap types include clip-edge', /clip-edge/.test(storeSrc));
check('snap types include playhead', /playhead/.test(storeSrc));
check('snap types include marker', /marker/.test(storeSrc));

// --- Panel checks ---
console.log('\nTimelinePanel.tsx:');
const panelSrc = readFileSync(panelPath, 'utf-8');

check('Imports SnapType from store', /import.*SnapType.*from.*timelineStore/.test(panelSrc));
check('Subscribes to snapIndicator state', /snapIndicator\s*=\s*useTimelineStore/.test(panelSrc));
check('snapTimeWithType function exists', /function\s+snapTimeWithType/.test(panelSrc));
check('collectSnapCandidatesWithType function exists', /function\s+collectSnapCandidatesWithType/.test(panelSrc));
check('Snap indicator drawn when visible', /snapIndicator\.visible/.test(panelSrc));
check('Snap line uses dashed style', /setLineDash/.test(panelSrc));
check('Color map includes clip-edge', /clip-edge.*#3b82f6/.test(panelSrc));
check('Color map includes playhead', /playhead.*#22c55e/.test(panelSrc));
check('Color map includes marker', /marker.*#eab308/.test(panelSrc));
check('clearSnapIndicator called on mouse up', /handleMouseUp[\s\S]*clearSnapIndicator/.test(panelSrc));
check('clearSnapIndicator called on mouse leave', /handleMouseLeave[\s\S]*clearSnapIndicator/.test(panelSrc));
check('setSnapIndicator called during drag', /setSnapIndicator/.test(panelSrc));
check('snapIndicator in draw dependency array', /snapIndicator,\s*\n\s*\]\s*\)/.test(panelSrc.replace(/\r\n/g, '\n')));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
