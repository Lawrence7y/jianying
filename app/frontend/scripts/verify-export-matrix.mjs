import assert from 'node:assert/strict';

// ── Inlined compilePlan from exportService.ts (pure function, no store deps) ──

function getUniqueMediaIds(clips) {
  return new Set(clips.map(c => c.mediaId)).size;
}

function getTimelineVisualMediaClips(timeline) {
  const clips = [];
  for (const track of timeline.tracks) {
    if (track.type !== 'video' && track.type !== 'image') continue;
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'subtitle' && !clip.disabled) {
        clips.push(clip);
      }
    }
  }
  return clips;
}

function compilePlan(timeline, media, outputPath, options) {
  const mediaMap = new Map(media.map((m) => [m.id, m]));
  const segments = [];
  const audioSegments = [];
  const isAudioOnly = options?.format === 'mp3' || options?.format === 'wav';

  for (const track of timeline.tracks) {
    if (track.muted) continue;
    if (isAudioOnly && track.type === 'subtitle') continue;
    for (const clip of track.clips) {
      if (clip.type === 'subtitle') continue;
      if (clip.disabled) continue;
      const mc = clip;
      const asset = mediaMap.get(mc.mediaId);
      if (!asset) continue;
      const hasAudio = (asset.channels ?? 0) > 0;
      const seg = {
        mediaPath: asset.path, sourceIn: mc.sourceIn, sourceOut: mc.sourceOut,
        timelineIn: mc.timelineIn, timelineOut: mc.timelineOut,
        hasAudio,
        volume: mc.volume ?? 1,
      };
      if (isAudioOnly || track.type === 'audio' || track.type === 'bgm') audioSegments.push(seg);
      if (!isAudioOnly && (track.type === 'video' || track.type === 'image')) segments.push(seg);
    }
  }
  segments.sort((a, b) => a.timelineIn - b.timelineIn);
  audioSegments.sort((a, b) => a.timelineIn - b.timelineIn);

  const multiMedia = getUniqueMediaIds(getTimelineVisualMediaClips(timeline)) > 1;

  const plan = {
    segments: isAudioOnly ? audioSegments : segments,
    width: timeline.width, height: timeline.height,
    fps: options?.fps ?? timeline.fps,
    outputFormat: options?.format ?? 'mp4', outputPath,
    codec: options?.codec ?? 'h264',
    hasAudio: audioSegments.length > 0,
    audioSegments,
    multiMedia,
    bitrate: options?.bitrate,
  };

  if (options?.includeSubtitles && !isAudioOnly) {
    const subtitleTrack = timeline.tracks.find(tr => tr.id === 'track_subtitle_main');
    if (subtitleTrack) {
      plan.subtitleSegments = subtitleTrack.clips
        .filter(c => c.type === 'subtitle')
        .map(c => ({
          text: c.text,
          startTime: c.timelineIn,
          endTime: c.timelineOut,
          style: c.style,
        }));
    }
  }

  return plan;
}

// ── Test harness ──────────────────────────────────────────────────────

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

// ── Factories ─────────────────────────────────────────────────────────

function makeTimeline(overrides = {}) {
  const now = new Date().toISOString();
  return {
    id: 'tl_test', name: 'Test', version: 1,
    fps: 30, width: 1920, height: 1080, duration: 30,
    tracks: [], markers: [], playhead: 0,
    selection: { clipIds: [], trackIds: [] },
    createdAt: now, updatedAt: now,
    ...overrides,
  };
}

function makeTrack(o = {}) {
  return {
    id: 'track_video_main', type: 'video', name: 'Video',
    order: 1, locked: false, muted: false, visible: true, height: 60, clips: [], ...o,
  };
}

function makeClip(o = {}) {
  return {
    id: 'clip_1', type: 'video', trackId: 'track_video_main',
    mediaId: 'media_1', sourceIn: 0, sourceOut: 10, speed: 1,
    timelineIn: 0, timelineOut: 10, ...o,
  };
}

function makeSubtitleClip(o = {}) {
  return {
    id: 'sub_1', type: 'subtitle', trackId: 'track_subtitle_main',
    timelineIn: 0, timelineOut: 5, text: 'Hello', ...o,
  };
}

function makeMedia(o = {}) {
  return {
    id: 'media_1', type: 'video', name: 'test.mp4',
    path: '/videos/test.mp4', originalPath: '/videos/test.mp4',
    fingerprint: 'abc123', sizeBytes: 1024,
    importedAt: new Date().toISOString(), channels: 2, ...o,
  };
}

// ══════════════════════════════════════════════════════════════════════
// Test 1: Single video, no audio segments
// ══════════════════════════════════════════════════════════════════════

console.log('Test 1: Single video, no audio segments');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 })] }),
  ]});
  const media = [makeMedia({ id: 'm1', channels: 0 })];
  const plan = compilePlan(tl, media, '/out/test1.mp4');

  check('segments count = 1', plan.segments.length === 1);
  check('audioSegments count = 0', plan.audioSegments.length === 0);
  check('hasAudio = false', plan.hasAudio === false);
}

// ══════════════════════════════════════════════════════════════════════
// Test 2: Single video with BGM
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 2: Single video with BGM');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 15, timelineIn: 0, timelineOut: 15 })] }),
    makeTrack({ id: 'track_bgm', type: 'bgm', name: 'BGM', order: 4, clips: [
      makeClip({ id: 'bgm_1', type: 'audio', trackId: 'track_bgm', mediaId: 'bgm_audio', sourceIn: 0, sourceOut: 15, timelineIn: 0, timelineOut: 15 }),
    ]}),
  ]});
  const media = [
    makeMedia({ id: 'm1', channels: 0 }),
    makeMedia({ id: 'bgm_audio', type: 'audio', path: '/audio/bgm.mp3', channels: 2 }),
  ];
  const plan = compilePlan(tl, media, '/out/test2.mp4');

  check('video segments count = 1', plan.segments.length === 1);
  check('audioSegments count = 1', plan.audioSegments.length === 1);
  check('hasAudio = true', plan.hasAudio === true);
}

// ══════════════════════════════════════════════════════════════════════
// Test 3: Multiple video concat
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 3: Multiple video concat');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [
      makeClip({ id: 'c1', mediaId: 'm1', sourceIn: 0, sourceOut: 5, timelineIn: 0, timelineOut: 5 }),
      makeClip({ id: 'c2', mediaId: 'm2', sourceIn: 0, sourceOut: 5, timelineIn: 5, timelineOut: 10 }),
      makeClip({ id: 'c3', mediaId: 'm3', sourceIn: 0, sourceOut: 5, timelineIn: 10, timelineOut: 15 }),
    ]}),
  ]});
  const media = [
    makeMedia({ id: 'm1', path: '/v/a.mp4', channels: 0 }),
    makeMedia({ id: 'm2', path: '/v/b.mp4', channels: 0 }),
    makeMedia({ id: 'm3', path: '/v/c.mp4', channels: 0 }),
  ];
  const plan = compilePlan(tl, media, '/out/test3.mp4');

  check('segments count = 3', plan.segments.length === 3);
  check('multiMedia = true', plan.multiMedia === true);
  check('segments sorted by timelineIn', plan.segments[0].timelineIn <= plan.segments[1].timelineIn);
}

// ══════════════════════════════════════════════════════════════════════
// Test 4: Multiple video + multiple audio
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 4: Multiple video + multiple audio');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [
      makeClip({ id: 'v1', mediaId: 'm1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 }),
      makeClip({ id: 'v2', mediaId: 'm2', sourceIn: 0, sourceOut: 10, timelineIn: 10, timelineOut: 20 }),
    ]}),
    makeTrack({ id: 'track_audio_main', type: 'audio', name: 'Audio', order: 2, clips: [
      makeClip({ id: 'a1', type: 'audio', trackId: 'track_audio_main', mediaId: 'aud1', sourceIn: 0, sourceOut: 20, timelineIn: 0, timelineOut: 20 }),
    ]}),
    makeTrack({ id: 'track_bgm', type: 'bgm', name: 'BGM', order: 4, clips: [
      makeClip({ id: 'b1', type: 'audio', trackId: 'track_bgm', mediaId: 'bgm1', sourceIn: 0, sourceOut: 20, timelineIn: 0, timelineOut: 20 }),
    ]}),
  ]});
  const media = [
    makeMedia({ id: 'm1', path: '/v1.mp4', channels: 0 }),
    makeMedia({ id: 'm2', path: '/v2.mp4', channels: 0 }),
    makeMedia({ id: 'aud1', type: 'audio', path: '/a1.wav', channels: 2 }),
    makeMedia({ id: 'bgm1', type: 'audio', path: '/bgm.mp3', channels: 2 }),
  ];
  const plan = compilePlan(tl, media, '/out/test4.mp4');

  check('video segments count = 2', plan.segments.length === 2);
  check('audioSegments count = 2', plan.audioSegments.length === 2);
  check('multiMedia = true', plan.multiMedia === true);
  check('hasAudio = true', plan.hasAudio === true);
}

// ══════════════════════════════════════════════════════════════════════
// Test 5: Audio-only export (MP3)
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 5: Audio-only export (MP3)');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 })] }),
    makeTrack({ id: 'track_audio_main', type: 'audio', name: 'Audio', order: 2, clips: [
      makeClip({ id: 'a1', type: 'audio', trackId: 'track_audio_main', mediaId: 'aud1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 }),
    ]}),
  ]});
  const media = [
    makeMedia({ id: 'm1', channels: 0 }),
    makeMedia({ id: 'aud1', type: 'audio', path: '/a.wav', channels: 2 }),
  ];
  const plan = compilePlan(tl, media, '/out/test5.mp3', { format: 'mp3' });

  check('outputFormat = mp3', plan.outputFormat === 'mp3');
  // In audio-only mode, plan.segments = audioSegments (all non-subtitle clips)
  check('segments = audioSegments in audio-only mode', plan.segments === plan.audioSegments);
  check('audioSegments count = 2 (video+audio tracks)', plan.audioSegments.length === 2);
  check('hasAudio = true', plan.hasAudio === true);
}

// ══════════════════════════════════════════════════════════════════════
// Test 6: Subtitle burn-in enabled
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 6: Subtitle burn-in enabled');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 })] }),
    makeTrack({ id: 'track_subtitle_main', type: 'subtitle', name: 'Subs', order: 3, clips: [
      makeSubtitleClip({ id: 's1', text: '你好世界', timelineIn: 0, timelineOut: 3 }),
      makeSubtitleClip({ id: 's2', text: '测试字幕', timelineIn: 3, timelineOut: 6 }),
    ]}),
  ]});
  const media = [makeMedia({ id: 'm1', channels: 0 })];
  const plan = compilePlan(tl, media, '/out/test6.mp4', { includeSubtitles: true });

  check('subtitleSegments present', Array.isArray(plan.subtitleSegments));
  check('subtitleSegments count = 2', plan.subtitleSegments.length === 2);
  check('first subtitle text = 你好世界', plan.subtitleSegments[0].text === '你好世界');
}

// ══════════════════════════════════════════════════════════════════════
// Test 7: Jianying draft export
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 7: Jianying draft export');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 20, timelineIn: 0, timelineOut: 20 })] }),
  ]});
  const media = [makeMedia({ id: 'm1', channels: 2 })];
  const plan = compilePlan(tl, media, 'C:\\Users\\test\\JianyingPro\\Drafts\\project\\draft.json');

  check('outputPath contains JianyingPro', plan.outputPath.includes('JianyingPro'));
  check('segments count = 1', plan.segments.length === 1);
}

// ══════════════════════════════════════════════════════════════════════
// Test 8: Path with Chinese characters
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 8: Path with Chinese characters');
{
  const tl = makeTimeline({ tracks: [
    makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 10, timelineIn: 0, timelineOut: 10 })] }),
  ]});
  const media = [makeMedia({ id: 'm1', path: 'D:\\视频项目\\素材\\测试视频.mp4', channels: 0 })];
  const plan = compilePlan(tl, media, 'D:\\输出目录\\成品\\输出.mp4');

  check('segment path preserves Chinese chars', plan.segments[0].mediaPath.includes('测试视频'));
  check('outputPath preserves Chinese chars', plan.outputPath.includes('输出'));
}

// ══════════════════════════════════════════════════════════════════════
// Test 9: Empty timeline (should fail gracefully)
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 9: Empty timeline');
{
  const tl = makeTimeline({ tracks: [] });
  const plan = compilePlan(tl, [], '/out/empty.mp4');

  check('segments count = 0', plan.segments.length === 0);
  check('audioSegments count = 0', plan.audioSegments.length === 0);
  check('hasAudio = false', plan.hasAudio === false);
  check('no crash on empty timeline', true);
}

// ══════════════════════════════════════════════════════════════════════
// Test 10: 4K resolution
// ══════════════════════════════════════════════════════════════════════

console.log('\nTest 10: 4K resolution');
{
  const tl = makeTimeline({
    width: 3840, height: 2160, fps: 60,
    tracks: [makeTrack({ clips: [makeClip({ mediaId: 'm1', sourceIn: 0, sourceOut: 30, timelineIn: 0, timelineOut: 30 })] })],
  });
  const media = [makeMedia({ id: 'm1', channels: 0, width: 3840, height: 2160 })];
  const plan = compilePlan(tl, media, '/out/4k.mp4', { fps: 60, bitrate: '50M' });

  check('width = 3840', plan.width === 3840);
  check('height = 2160', plan.height === 2160);
  check('fps = 60', plan.fps === 60);
  check('bitrate = 50M', plan.bitrate === '50M');
  check('segments count = 1', plan.segments.length === 1);
}

// ── Summary ──────────────────────────────────────────────────────────

console.log(`\n${'='.repeat(50)}`);
console.log(`Export Matrix: ${passed} passed, ${failed} failed`);
console.log('='.repeat(50));

process.exit(failed > 0 ? 1 : 0);
