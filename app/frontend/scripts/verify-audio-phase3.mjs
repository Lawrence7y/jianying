import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-audio-phase3-'));

function coreAliasPlugin() {
  return {
    name: 'core-alias',
    setup(buildApi) {
      buildApi.onResolve({ filter: /^@core\// }, (args) => ({
        path: (() => {
          const target = path.resolve(__dirname, '../../core', args.path.slice('@core/'.length));
          if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
            return path.join(target, 'index.ts');
          }
          return target;
        })(),
      }));
    },
  };
}

async function bundle(entryPoint, outfileName) {
  const outfile = path.join(tempDir, outfileName);
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    plugins: [coreAliasPlugin()],
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const timelineModel = await bundle(
  path.resolve(__dirname, '../../core/timeline-model/index.ts'),
  'timeline-model.mjs',
);
const exportService = await bundle(
  path.resolve(__dirname, '../src/services/exportService.ts'),
  'export-service.mjs',
);

const { createDefaultTimeline, createClip, updateAudioClip } = timelineModel;
const { compilePlan } = exportService;

assert.equal(typeof updateAudioClip, 'function', 'updateAudioClip should be exported');
assert.equal(typeof compilePlan, 'function', 'compilePlan should be exported for regression coverage');

const media = [
  {
    id: 'video_a',
    type: 'video',
    name: 'video.mp4',
    path: 'D:/media/video.mp4',
    originalPath: 'D:/media/video.mp4',
    fingerprint: 'v',
    duration: 8,
    channels: 2,
    sizeBytes: 100,
  },
  {
    id: 'audio_a',
    type: 'audio',
    name: 'voice.wav',
    path: 'D:/media/voice.wav',
    originalPath: 'D:/media/voice.wav',
    fingerprint: 'a',
    duration: 6,
    channels: 2,
    sizeBytes: 50,
  },
  {
    id: 'bgm_a',
    type: 'audio',
    name: 'bgm.mp3',
    path: 'D:/media/bgm.mp3',
    originalPath: 'D:/media/bgm.mp3',
    fingerprint: 'b',
    duration: 10,
    channels: 2,
    sizeBytes: 60,
  },
];

let timeline = createDefaultTimeline('audio_phase3', 30, 1080, 1920);
timeline = createClip(timeline, {
  trackId: 'track_video_main',
  mediaId: 'video_a',
  type: 'video',
  sourceIn: 0,
  sourceOut: 4,
  timelineIn: 0,
}).timeline;

const audioResult = createClip(timeline, {
  trackId: 'track_audio_main',
  mediaId: 'audio_a',
  type: 'audio',
  sourceIn: 0,
  sourceOut: 6,
  timelineIn: 0,
});
timeline = audioResult.timeline;

timeline = createClip(timeline, {
  trackId: 'track_bgm',
  mediaId: 'bgm_a',
  type: 'audio',
  sourceIn: 0,
  sourceOut: 8,
  timelineIn: 0,
}).timeline;

const audioClip = timeline.tracks.find((track) => track.id === 'track_audio_main').clips[0];
const edited = updateAudioClip(timeline, {
  clipId: audioClip.id,
  volume: 0.35,
  disabled: false,
});
timeline = edited.timeline;

const editedAudio = timeline.tracks.find((track) => track.id === 'track_audio_main').clips[0];
assert.equal(editedAudio.volume, 0.35);
assert.equal(editedAudio.disabled, false);
assert.equal(edited.patch.before.tracks.find((track) => track.id === 'track_audio_main').clips[0].volume, undefined);
assert.equal(edited.patch.after.tracks.find((track) => track.id === 'track_audio_main').clips[0].volume, 0.35);

const videoPlan = compilePlan(timeline, media, 'D:/out/output.mp4', { format: 'mp4', codec: 'h264' });
assert.equal(videoPlan.segments.length, 1, 'video export should keep one video segment');
assert.equal(videoPlan.audioSegments.length, 2, 'video export plan should include audio and bgm segments');
assert.equal(videoPlan.audioSegments[0].volume, 0.35);
assert.equal(videoPlan.multiMedia, false, 'audio-only media should not force video multi-media mode');

const mutedTimeline = {
  ...timeline,
  tracks: timeline.tracks.map((track) =>
    track.id === 'track_bgm' ? { ...track, muted: true } : track,
  ),
};
const mutedPlan = compilePlan(mutedTimeline, media, 'D:/out/output.wav', { format: 'wav', codec: 'h264' });
assert.equal(
  mutedPlan.segments.some((segment) => segment.mediaPath === 'D:/media/bgm.mp3'),
  false,
  'muted BGM track should be skipped for audio-only export',
);
const mutedVoice = mutedPlan.segments.find((segment) => segment.mediaPath === 'D:/media/voice.wav');
assert.ok(mutedVoice, 'voice audio segment should remain after muting BGM');
assert.equal(mutedVoice.volume, 0.35);

assert.throws(
  () => updateAudioClip(timeline, { clipId: editedAudio.id, volume: -0.1 }),
  /Audio volume must be between 0 and 2/,
);

const backendPath = path.resolve(__dirname, '../../backend/services/ffmpeg_service.py');
const backendSource = fs.readFileSync(backendPath, 'utf8');
assert.match(backendSource, /volume=/, 'backend FFmpeg service should apply volume filter');
assert.match(backendSource, /audioSegments/, 'backend video export should read audioSegments');
assert.match(backendSource, /filter_complex/, 'backend video export should build an FFmpeg filter graph for mixed audio');
assert.match(backendSource, /amix/, 'backend video export should mix added audio tracks into MP4/MOV output');

console.log('PASS audio phase3');
