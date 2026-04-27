import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(__dirname, '../src/components/timeline/timelineEditMath.ts');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-timeline-edit-math-'));
const outfile = path.join(tempDir, 'timeline-edit-math.mjs');

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

const {
  clampLeftTrimTimelineIn,
  clampRightTrimTimelineOut,
  sourceInForLeftTrim,
  sourceOutForRightTrim,
} = await import(pathToFileURL(outfile).href);

const bounds = {
  startTimelineIn: 5,
  startTimelineOut: 11,
  startSourceIn: 2,
  startSourceOut: 8,
  speed: 1,
  minTimeline: 0,
};

assert.equal(clampLeftTrimTimelineIn(-100, bounds), 3, 'left trim must not extend before available source');
assert.equal(sourceInForLeftTrim(3, bounds), 0, 'left trim sourceIn should reach 0 at maximum extension');
assert.equal(clampLeftTrimTimelineIn(10.95, bounds), 10.9, 'left trim must preserve minimum duration');
assert.equal(sourceInForLeftTrim(6, bounds), 3, 'left trim sourceIn should move with timelineIn');

assert.equal(clampRightTrimTimelineOut(100, bounds), 11, 'right trim must not extend beyond current source without media duration');
assert.equal(clampRightTrimTimelineOut(5, bounds), 5.1, 'right trim must preserve minimum duration');
assert.equal(sourceOutForRightTrim(10, bounds), 7, 'right trim sourceOut should move with timelineOut');

console.log('timeline edit math checks passed');
