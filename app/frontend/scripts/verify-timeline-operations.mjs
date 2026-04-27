import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(__dirname, '../../core/timeline-model/index.ts');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-timeline-ops-'));
const outfile = path.join(tempDir, 'timeline-model.mjs');

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

const {
  moveClip,
  trimClip,
  splitClip,
  deleteClip,
  validateTimeline,
} = await import(pathToFileURL(outfile).href);

function makeTimeline() {
  const now = new Date().toISOString();
  return {
    id: 'timeline_test',
    name: 'Timeline Test',
    version: 1,
    fps: 30,
    width: 1080,
    height: 1920,
    duration: 11,
    tracks: [
      {
        id: 'track_video_main',
        type: 'video',
        name: 'Video',
        order: 1,
        locked: false,
        muted: false,
        visible: true,
        height: 60,
        clips: [
          {
            id: 'clip_a',
            type: 'video',
            trackId: 'track_video_main',
            mediaId: 'media_a',
            sourceIn: 2,
            sourceOut: 8,
            speed: 1,
            timelineIn: 5,
            timelineOut: 11,
          },
        ],
      },
    ],
    markers: [],
    playhead: 0,
    selection: { clipIds: [], trackIds: [] },
    createdAt: now,
    updatedAt: now,
  };
}

function findClip(timeline, id) {
  return timeline.tracks.flatMap((track) => track.clips).find((clip) => clip.id === id);
}

const base = makeTimeline();

const moved = moveClip(base, { clipId: 'clip_a', timelineIn: 1 }).timeline;
const movedClip = findClip(moved, 'clip_a');
assert.equal(movedClip.mediaId, 'media_a', 'moveClip must preserve mediaId');
assert.equal(movedClip.sourceIn, 2, 'moveClip must preserve sourceIn');
assert.equal(movedClip.sourceOut, 8, 'moveClip must preserve sourceOut');
assert.equal(movedClip.timelineIn, 1, 'moveClip must update timelineIn');
assert.equal(movedClip.timelineOut, 7, 'moveClip must preserve duration');

const trimmed = trimClip(base, {
  clipId: 'clip_a',
  mode: 'right',
  timelineOut: 10,
  sourceOut: 7,
}).timeline;
const trimmedClip = findClip(trimmed, 'clip_a');
assert.equal(trimmedClip.timelineOut, 10, 'right trim must update timelineOut');
assert.equal(trimmedClip.sourceOut, 7, 'right trim must update sourceOut');
assert.equal(validateTimeline(trimmed).valid, true, 'valid trim should keep timeline valid');

assert.throws(
  () => trimClip(base, { clipId: 'clip_a', mode: 'right', timelineOut: 5, sourceOut: 8 }),
  /Invalid trim/,
  'trimClip must reject zero-duration timeline ranges',
);
assert.throws(
  () => trimClip(base, { clipId: 'clip_a', mode: 'right', timelineOut: 10, sourceOut: 2 }),
  /Invalid trim/,
  'trimClip must reject zero-duration source ranges',
);
assert.throws(
  () => trimClip(base, { clipId: 'clip_a', mode: 'left', timelineIn: 11, sourceIn: 2 }),
  /Invalid trim/,
  'trimClip must reject inverted left timeline ranges',
);
assert.throws(
  () => trimClip(base, { clipId: 'clip_a', mode: 'left', timelineIn: 6, sourceIn: 8 }),
  /Invalid trim/,
  'trimClip must reject inverted left source ranges',
);
assert.throws(
  () => trimClip(base, { clipId: 'clip_a', mode: 'left', timelineIn: 0, sourceIn: 0 }),
  /Invalid trim/,
  'trimClip must reject mismatched timeline/source durations',
);

const split = splitClip(base, { clipId: 'clip_a', time: 8 }).timeline;
const splitClips = split.tracks[0].clips.sort((a, b) => a.timelineIn - b.timelineIn);
assert.equal(splitClips.length, 2, 'splitClip must create two clips');
assert.equal(splitClips[0].mediaId, 'media_a', 'split first clip must preserve mediaId');
assert.equal(splitClips[1].mediaId, 'media_a', 'split second clip must preserve mediaId');
assert.equal(splitClips[0].timelineOut, splitClips[1].timelineIn, 'split timeline ranges must be contiguous');
assert.equal(splitClips[0].sourceOut, splitClips[1].sourceIn, 'split source ranges must be contiguous');

const deleted = deleteClip(base, { clipIds: ['clip_a'] }).timeline;
assert.equal(deleted.tracks[0].clips.length, 0, 'deleteClip must remove selected clip');
assert.equal(deleted.duration, 0, 'deleteClip must recalculate duration');

console.log('timeline operation behavior checks passed');
