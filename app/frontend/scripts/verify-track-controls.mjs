import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ─── 1. Check store source has toggle actions ────────────────────────

const storeSource = fs.readFileSync(
  path.resolve(__dirname, '../src/store/timelineStore.ts'),
  'utf-8',
);

assert.ok(storeSource.includes('toggleTrackLocked'), 'timelineStore must export toggleTrackLocked');
assert.ok(storeSource.includes('toggleTrackHidden'), 'timelineStore must export toggleTrackHidden');
assert.ok(storeSource.includes('toggleTrackMuted'), 'timelineStore must export toggleTrackMuted');
console.log('✓ toggleTrackLocked/toggleTrackHidden/toggleTrackMuted exist in timelineStore');

// ─── 2. Check TimelinePanel has track control rendering ──────────────

const panelSource = fs.readFileSync(
  path.resolve(__dirname, '../src/components/TimelinePanel.tsx'),
  'utf-8',
);

assert.ok(panelSource.includes('toggleTrackLocked'), 'TimelinePanel must call toggleTrackLocked');
assert.ok(panelSource.includes('toggleTrackHidden'), 'TimelinePanel must call toggleTrackHidden');
assert.ok(panelSource.includes('toggleTrackMuted'), 'TimelinePanel must call toggleTrackMuted');
console.log('✓ TimelinePanel uses track toggle actions');

// ─── 3. Check operations have locked-track protection ────────────────

const opsSource = fs.readFileSync(
  path.resolve(__dirname, '../../core/timeline-model/operations.ts'),
  'utf-8',
);

assert.ok(opsSource.includes('assertTrackNotLocked'), 'operations.ts must define assertTrackNotLocked');
console.log('✓ assertTrackNotLocked helper exists');

const entryPoint = path.resolve(__dirname, '../../core/timeline-model/index.ts');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-track-controls-'));
const outfile = path.join(tempDir, 'timeline-model.mjs');

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

const { createClip, moveClip, trimClip, splitClip, deleteClip, batchMoveClips } = await import(pathToFileURL(outfile).href);

function makeTimeline(locked = true) {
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
        locked,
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

const lockedTl = makeTimeline(true);

assert.throws(
  () => createClip(lockedTl, { trackId: 'track_video_main', type: 'video', sourceIn: 0, sourceOut: 1, timelineIn: 0 }),
  /locked/,
  'createClip must reject on locked track',
);

assert.throws(
  () => moveClip(lockedTl, { clipId: 'clip_a', timelineIn: 1 }),
  /locked/,
  'moveClip must reject on locked track',
);

assert.throws(
  () => trimClip(lockedTl, { clipId: 'clip_a', mode: 'right', timelineOut: 10, sourceOut: 7 }),
  /locked/,
  'trimClip must reject on locked track',
);

assert.throws(
  () => splitClip(lockedTl, { clipId: 'clip_a', time: 8 }),
  /locked/,
  'splitClip must reject on locked track',
);

assert.throws(
  () => deleteClip(lockedTl, { clipIds: ['clip_a'] }),
  /locked/,
  'deleteClip must reject on locked track',
);

assert.throws(
  () => batchMoveClips(lockedTl, { clipIds: ['clip_a'], delta: 1 }),
  /locked/,
  'batchMoveClips must reject on locked track',
);

console.log('✓ All operations correctly reject locked tracks');

const unlockedTl = makeTimeline(false);
const moved = moveClip(unlockedTl, { clipId: 'clip_a', timelineIn: 1 });
assert.equal(moved.timeline.tracks[0].clips[0].timelineIn, 1, 'moveClip succeeds on unlocked track');
console.log('✓ Operations succeed on unlocked tracks');

// Cleanup
fs.rmSync(tempDir, { recursive: true, force: true });

console.log('\nAll track control verifications passed!');
