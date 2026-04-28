import assert from 'node:assert/strict';

import { findNextVideoClip } from '../../core/timeline-model/previewMapper.ts';

const timeline = {
  id: 'timeline_test',
  name: 'Test Timeline',
  version: 1,
  fps: 30,
  width: 1920,
  height: 1080,
  duration: 10,
  markers: [],
  playhead: 0,
  selection: { clipIds: [], trackIds: [] },
  createdAt: '2026-04-28T00:00:00.000Z',
  updatedAt: '2026-04-28T00:00:00.000Z',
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
          id: 'clip_1',
          type: 'video',
          trackId: 'track_video_main',
          mediaId: 'media_1',
          timelineIn: 0,
          timelineOut: 5,
          sourceIn: 0,
          sourceOut: 5,
          speed: 1,
        },
        {
          id: 'clip_2',
          type: 'video',
          trackId: 'track_video_main',
          mediaId: 'media_2',
          timelineIn: 5,
          timelineOut: 9,
          sourceIn: 1,
          sourceOut: 5,
          speed: 1,
        },
      ],
    },
  ],
};

const nextClip = findNextVideoClip(timeline, 5);
const noNextClip = findNextVideoClip(timeline, 9);

assert.ok(nextClip, 'should find the next clip when clips are contiguous');
assert.equal(nextClip?.id, 'clip_2');
assert.equal(noNextClip, null, 'should return null when there is no next clip');

console.log('PASS preview sequential playback');
