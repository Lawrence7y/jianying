import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-subtitles-phase2-'));

async function bundle(entryPoint, outfileName) {
  const outfile = path.join(tempDir, outfileName);
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const timelineModel = await bundle(
  path.resolve(__dirname, '../../core/timeline-model/index.ts'),
  'timeline-model.mjs',
);
const jianyingCompiler = await bundle(
  path.resolve(__dirname, '../../core/exporters/jianying/draftCompiler.ts'),
  'draft-compiler.mjs',
);

const {
  addClipsFromSegments,
  createDefaultTimeline,
  updateSubtitleClip,
} = timelineModel;
const { compileJianyingDraft } = jianyingCompiler;

assert.equal(typeof updateSubtitleClip, 'function', 'updateSubtitleClip should be exported');

const timeline = createDefaultTimeline('sub_phase2', 30, 1080, 1920);
const segments = [
  {
    mediaId: 'media_a',
    transcriptId: 'transcript_a',
    segmentId: 'seg_a_1',
    text: '第一句字幕',
    start: 1,
    end: 3,
  },
  {
    mediaId: 'media_a',
    transcriptId: 'transcript_a',
    segmentId: 'seg_a_2',
    text: '第二句字幕',
    start: 3.2,
    end: 5,
  },
];

const added = addClipsFromSegments(timeline, segments, 'track_video_main', {
  order: 'time',
  mergeGapSec: 0.1,
  createSubtitleClips: true,
});

const videoTrack = added.timeline.tracks.find((track) => track.id === 'track_video_main');
const subtitleTrack = added.timeline.tracks.find((track) => track.id === 'track_subtitle_main');

assert.equal(videoTrack.clips.length, 2, 'expected two video clips');
assert.equal(subtitleTrack.clips.length, 2, 'expected two subtitle clips');
assert.equal(added.addedClipCount, 2, 'video count should stay compatible');
assert.equal(added.addedSubtitleClipCount, 2, 'subtitle count should be reported');

for (let i = 0; i < videoTrack.clips.length; i += 1) {
  const videoClip = videoTrack.clips[i];
  const subtitleClip = subtitleTrack.clips[i];
  assert.equal(subtitleClip.type, 'subtitle');
  assert.equal(subtitleClip.timelineIn, videoClip.timelineIn);
  assert.equal(subtitleClip.timelineOut, videoClip.timelineOut);
  assert.deepEqual(subtitleClip.transcriptSegmentIds, [segments[i].segmentId]);
  assert.equal(subtitleClip.text, segments[i].text);
}

const originalTranscriptText = segments[0].text;
const editResult = updateSubtitleClip(added.timeline, {
  clipId: subtitleTrack.clips[0].id,
  text: '修改后的字幕',
});
const editedSubtitle = editResult.timeline.tracks
  .find((track) => track.id === 'track_subtitle_main')
  .clips.find((clip) => clip.id === subtitleTrack.clips[0].id);

assert.equal(editedSubtitle.text, '修改后的字幕');
assert.equal(segments[0].text, originalTranscriptText, 'source transcript-like data must not mutate');
assert.equal(
  editResult.patch.before.tracks.find((track) => track.id === 'track_subtitle_main').clips[0].text,
  '第一句字幕',
);
assert.equal(
  editResult.patch.after.tracks.find((track) => track.id === 'track_subtitle_main').clips[0].text,
  '修改后的字幕',
);

assert.throws(
  () => updateSubtitleClip(editResult.timeline, { clipId: editedSubtitle.id, text: '   ' }),
  /Subtitle text cannot be empty/,
);

const project = {
  appVersion: '1.0.0-preview.2',
  project: { id: 'proj_sub_phase2', name: 'subtitle-test', width: 1080, height: 1920 },
  media: [
    {
      id: 'media_a',
      name: 'demo.mp4',
      type: 'video',
      path: 'D:/media/demo.mp4',
      duration: 10,
      channels: 2,
    },
  ],
  timeline: editResult.timeline,
};

const compiled = compileJianyingDraft({
  project,
  includeSubtitles: true,
  targetVersion: 'jianying-windows-5.9',
});

const textSegments = compiled.model.tracks
  .filter((track) => track.type === 'text')
  .flatMap((track) => track.segments);
assert.equal(textSegments.length, 2, 'Jianying model should include subtitle text segments');
assert.equal(textSegments[0].text, '修改后的字幕');

const globalOrderTimeline = createDefaultTimeline('global_order_phase2', 30, 1080, 1920);
const globalOrderResult = addClipsFromSegments(globalOrderTimeline, [
  {
    mediaId: 'media_b',
    transcriptId: 'transcript_b',
    segmentId: 'seg_b_late',
    text: 'late segment',
    start: 8,
    end: 9,
  },
  {
    mediaId: 'media_a',
    transcriptId: 'transcript_a',
    segmentId: 'seg_a_early',
    text: 'early segment',
    start: 1,
    end: 2,
  },
], 'track_video_main', {
  order: 'time',
  mergeGapSec: 0.1,
  createSubtitleClips: true,
});
const globalOrderVideoTrack = globalOrderResult.timeline.tracks.find((track) => track.id === 'track_video_main');
assert.deepEqual(
  globalOrderVideoTrack.clips.map((clip) => clip.metadata?.segmentIds?.[0]),
  ['seg_a_early', 'seg_b_late'],
  'order=time should sort selected segments globally across media',
);

console.log('PASS subtitles phase2');
