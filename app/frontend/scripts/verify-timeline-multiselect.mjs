import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const entryPoint = path.resolve(__dirname, '../../core/timeline-model/index.ts');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-multiselect-'));
const outfile = path.join(tempDir, 'timeline-model.mjs');

await build({
  entryPoints: [entryPoint],
  outfile,
  bundle: true,
  platform: 'node',
  format: 'esm',
  logLevel: 'silent',
});

const mod = await import(pathToFileURL(outfile).href);
const { createDefaultTimeline, createClip, batchMoveClips } = mod;

let passed = 0;
let failed = 0;

function check(condition, name) {
  if (condition) {
    console.log(`  PASS: ${name}`);
    passed++;
  } else {
    console.error(`  FAIL: ${name}`);
    failed++;
  }
}

// Test 1: batchMoveClips moves multiple clips by delta
console.log('Test 1: batchMoveClips moves multiple clips by delta');
{
  const tl = createDefaultTimeline('p1', 30, 1920, 1080);
  const r1 = createClip(tl, { trackId: 'track_video_main', type: 'video', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 0 });
  const r2 = createClip(r1.timeline, { trackId: 'track_video_main', type: 'video', mediaId: 'm2', sourceIn: 0, sourceOut: 3, timelineIn: 6 });
  const tl2 = r2.timeline;

  const clip1 = tl2.tracks[0].clips[0];
  const clip2 = tl2.tracks[0].clips[1];
  check(clip1.timelineIn === 0, 'clip1 starts at 0');
  check(clip2.timelineIn === 6, 'clip2 starts at 6');

  const result = batchMoveClips(tl2, { clipIds: [clip1.id, clip2.id], delta: 2 });
  const moved1 = result.timeline.tracks[0].clips.find(c => c.id === clip1.id);
  const moved2 = result.timeline.tracks[0].clips.find(c => c.id === clip2.id);
  check(moved1.timelineIn === 2, `clip1 moved to 2 (got ${moved1.timelineIn})`);
  check(moved1.timelineOut === 7, `clip1 out at 7 (got ${moved1.timelineOut})`);
  check(moved2.timelineIn === 8, `clip2 moved to 8 (got ${moved2.timelineIn})`);
  check(moved2.timelineOut === 11, `clip2 out at 11 (got ${moved2.timelineOut})`);
  check(result.patch.description.includes('批量移动'), 'patch description mentions batch move');
}

// Test 2: batchMoveClips respects locked tracks
console.log('Test 2: batchMoveClips respects locked tracks');
{
  const tl = createDefaultTimeline('p2', 30, 1920, 1080);
  const r1 = createClip(tl, { trackId: 'track_video_main', type: 'video', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 0 });
  const tl2 = r1.timeline;
  tl2.tracks[0].locked = true;

  try {
    batchMoveClips(tl2, { clipIds: [tl2.tracks[0].clips[0].id], delta: 1 });
    console.error('  FAIL: locked track should throw');
    failed++;
  } catch (e) {
    check(e.message.includes('locked'), `locked track throws: ${e.message}`);
  }
}

// Test 3: batchMoveClips handles empty selection
console.log('Test 3: batchMoveClips handles empty selection');
{
  const tl = createDefaultTimeline('p3', 30, 1920, 1080);
  const r = createClip(tl, { trackId: 'track_video_main', type: 'video', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 0 });

  try {
    batchMoveClips(r.timeline, { clipIds: [], delta: 1 });
    console.error('  FAIL: empty selection should throw');
    failed++;
  } catch (e) {
    check(e.message.includes('No matching clips'), `empty selection throws: ${e.message}`);
  }
}

// Test 4: batchMoveClips clamps to 0 (no negative timelineIn)
console.log('Test 4: batchMoveClips clamps timelineIn to 0');
{
  const tl = createDefaultTimeline('p4', 30, 1920, 1080);
  const r1 = createClip(tl, { trackId: 'track_video_main', type: 'video', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 2 });
  const tl2 = r1.timeline;
  const clip = tl2.tracks[0].clips[0];

  const result = batchMoveClips(tl2, { clipIds: [clip.id], delta: -10 });
  const moved = result.timeline.tracks[0].clips.find(c => c.id === clip.id);
  check(moved.timelineIn === 0, `clamped to 0 (got ${moved.timelineIn})`);
  check(moved.timelineOut === 5, `duration preserved (got ${moved.timelineOut})`);
}

// Test 5: batchMoveClips moves clips across different tracks
console.log('Test 5: batchMoveClips moves clips across different tracks');
{
  const tl = createDefaultTimeline('p5', 30, 1920, 1080);
  const r1 = createClip(tl, { trackId: 'track_video_main', type: 'video', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 0 });
  const r2 = createClip(r1.timeline, { trackId: 'track_audio_main', type: 'audio', mediaId: 'm2', sourceIn: 0, sourceOut: 3, timelineIn: 0 });
  const tl2 = r2.timeline;

  const videoClip = tl2.tracks.find(t => t.id === 'track_video_main').clips[0];
  const audioClip = tl2.tracks.find(t => t.id === 'track_audio_main').clips[0];
  check(videoClip.timelineIn === 0, 'videoClip starts at 0');
  check(audioClip.timelineIn === 0, 'audioClip starts at 0');

  const result = batchMoveClips(tl2, { clipIds: [videoClip.id, audioClip.id], delta: 3 });
  const movedV = result.timeline.tracks.find(t => t.id === 'track_video_main').clips.find(c => c.id === videoClip.id);
  const movedA = result.timeline.tracks.find(t => t.id === 'track_audio_main').clips.find(c => c.id === audioClip.id);
  check(movedV.timelineIn === 3, `videoClip moved to 3 (got ${movedV.timelineIn})`);
  check(movedA.timelineIn === 3, `audioClip moved to 3 (got ${movedA.timelineIn})`);
  check(result.patch.description.includes('2'), 'patch description mentions 2 clips');
}

// Cleanup
fs.rmSync(tempDir, { recursive: true, force: true });

// Summary
console.log(`\nResults: ${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
