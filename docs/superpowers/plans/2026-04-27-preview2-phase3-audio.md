# Preview 2 Phase 3 Audio Basics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add basic audio/BGM timeline usability with clip volume/mute and honest export behavior.

**Architecture:** Reuse existing `MediaClip`, `track_audio_main`, `track_bgm`, `volume`, and `disabled` fields. Add patch-based audio update operation, UI entry points for audio assets, a compact selected-audio inspector, and volume-aware export planning without introducing a full mixer architecture.

**Tech Stack:** TypeScript, React 18, Zustand, existing timeline model, existing frontend export service, Python backend FFmpeg service.

---

## File Structure

- Modify `app/core/timeline-model/types.ts`: add `UpdateAudioClipInput`.
- Modify `app/core/timeline-model/operations.ts`: add `updateAudioClip()`.
- Modify `app/core/timeline-model/index.ts`: export audio update operation/type.
- Modify `app/frontend/src/components/MediaPanel.tsx`: add audio/BGM timeline actions for audio assets.
- Modify `app/frontend/src/components/TimelinePanel.tsx`: add compact audio clip inspector.
- Modify `app/frontend/src/services/exportService.ts`: export `compilePlan`, include `volume`, skip muted/disabled audio, and avoid audio-only clips driving video multi-media detection.
- Modify `app/backend/services/ffmpeg_service.py`: apply `volume` filter for audio-only intermediates.
- Modify `app/frontend/package.json`: add `verify:audio-phase3`.
- Create `app/frontend/scripts/verify-audio-phase3.mjs`: regression harness for audio operations and export planning.
- Create `docs/qa/v1.0.0-preview.2-phase3-audio.md`: QA record.

---

### Task 1: Add Audio Regression Harness

**Files:**
- Create: `app/frontend/scripts/verify-audio-phase3.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Create failing verification script**

Create `app/frontend/scripts/verify-audio-phase3.mjs`:

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-audio-phase3-'));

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
const exportService = await bundle(
  path.resolve(__dirname, '../src/services/exportService.ts'),
  'export-service.mjs',
);

const { createDefaultTimeline, createClip, updateAudioClip } = timelineModel;
const { compilePlan } = exportService;

assert.equal(typeof updateAudioClip, 'function', 'updateAudioClip should be exported');
assert.equal(typeof compilePlan, 'function', 'compilePlan should be exported for regression coverage');

const media = [
  { id: 'video_a', type: 'video', name: 'video.mp4', path: 'D:/media/video.mp4', originalPath: 'D:/media/video.mp4', fingerprint: 'v', duration: 8, channels: 2, sizeBytes: 100 },
  { id: 'audio_a', type: 'audio', name: 'voice.wav', path: 'D:/media/voice.wav', originalPath: 'D:/media/voice.wav', fingerprint: 'a', duration: 6, channels: 2, sizeBytes: 50 },
  { id: 'bgm_a', type: 'audio', name: 'bgm.mp3', path: 'D:/media/bgm.mp3', originalPath: 'D:/media/bgm.mp3', fingerprint: 'b', duration: 10, channels: 2, sizeBytes: 60 },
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
assert.equal(mutedPlan.segments.length, 1, 'muted BGM track should be skipped for audio-only export');
assert.equal(mutedPlan.segments[0].mediaPath, 'D:/media/voice.wav');
assert.equal(mutedPlan.segments[0].volume, 0.35);

assert.throws(
  () => updateAudioClip(timeline, { clipId: editedAudio.id, volume: -0.1 }),
  /Audio volume must be between 0 and 2/,
);

console.log('PASS audio phase3');
```

- [ ] **Step 2: Add npm script**

In `app/frontend/package.json`, add:

```json
"verify:audio-phase3": "node scripts/verify-audio-phase3.mjs"
```

- [ ] **Step 3: Run and confirm RED**

Run:

```bash
cd app/frontend
npm run verify:audio-phase3
```

Expected: fails because `updateAudioClip` and/or exported `compilePlan` do not exist yet.

---

### Task 2: Add Patch-Based Audio Clip Update Operation

**Files:**
- Modify: `app/core/timeline-model/types.ts`
- Modify: `app/core/timeline-model/operations.ts`
- Modify: `app/core/timeline-model/index.ts`

- [ ] **Step 1: Add input type**

Add to `app/core/timeline-model/types.ts` near other operation inputs:

```ts
export interface UpdateAudioClipInput {
  clipId: string;
  volume?: number;
  disabled?: boolean;
}
```

- [ ] **Step 2: Implement operation**

Add to `app/core/timeline-model/operations.ts` after `updateSubtitleClip()`:

```ts
export function updateAudioClip(
  timeline: Timeline,
  input: UpdateAudioClipInput,
): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  if (found.clip.type !== 'audio') {
    throw new Error(`Clip ${input.clipId} is not an audio clip`);
  }

  if (input.volume !== undefined) {
    if (input.volume < 0 || input.volume > 2) {
      throw new Error('Audio volume must be between 0 and 2');
    }
    found.clip.volume = input.volume;
  }
  if (input.disabled !== undefined) found.clip.disabled = input.disabled;

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `Update audio ${input.clipId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}
```

- [ ] **Step 3: Export type and operation**

Update `app/core/timeline-model/index.ts` to export `UpdateAudioClipInput` and `updateAudioClip`.

- [ ] **Step 4: Run audio verification**

Run:

```bash
cd app/frontend
npm run verify:audio-phase3
```

Expected: still fails because `compilePlan` is not exported/volume-aware yet.

---

### Task 3: Make Export Planning Volume/Mute Aware

**Files:**
- Modify: `app/frontend/src/services/exportService.ts`

- [ ] **Step 1: Add volume to export segment type**

Update `FFmpegExportSegment`:

```ts
interface FFmpegExportSegment {
  mediaPath: string; sourceIn: number; sourceOut: number;
  timelineIn: number; timelineOut: number;
  hasAudio?: boolean;
  volume?: number;
}
```

- [ ] **Step 2: Export compilePlan**

Change:

```ts
function compilePlan(...)
```

to:

```ts
export function compilePlan(...)
```

- [ ] **Step 3: Skip muted tracks and disabled clips**

At the start of the track loop:

```ts
    if (track.muted) continue;
```

At the start of the clip loop:

```ts
      if (clip.disabled) continue;
```

- [ ] **Step 4: Include volume**

Add `volume: mc.volume ?? 1` to `seg`.

- [ ] **Step 5: Avoid audio clips forcing video multi-media mode**

Replace the current `getTimelineMediaClips()` multi-media input for video export with a helper that counts only clips on visual tracks:

```ts
function getTimelineVisualMediaClips(timeline: Timeline): MediaClip[] {
  const clips: MediaClip[] = [];
  for (const track of timeline.tracks) {
    if (track.type !== 'video' && track.type !== 'image') continue;
    if (track.muted) continue;
    for (const clip of track.clips) {
      if (clip.type !== 'subtitle' && !clip.disabled) clips.push(clip as MediaClip);
    }
  }
  return clips;
}
```

Use it for `multiMedia` and `uniqueCount` in video export.

- [ ] **Step 6: Run audio verification**

Run:

```bash
cd app/frontend
npm run verify:audio-phase3
```

Expected: `PASS audio phase3`.

---

### Task 4: Add Audio Media Timeline Actions

**Files:**
- Modify: `app/frontend/src/components/MediaPanel.tsx`

- [ ] **Step 1: Import createClip**

Add:

```ts
import { createClip } from '@core/timeline-model';
```

- [ ] **Step 2: Add helper**

Inside `MediaPanel`, add:

```ts
  const handleAddAudioToTimeline = async (asset: MediaAsset, trackId: 'track_audio_main' | 'track_bgm') => {
    const store = useProjectStore.getState();
    const tl = store.getTimeline();
    if (!tl) return;
    const targetTrack = tl.tracks.find((track) => track.id === trackId);
    if (!targetTrack) return;
    const timelineIn = Math.max(0, ...targetTrack.clips.map((clip) => clip.timelineOut));
    const duration = Math.max(0.1, asset.duration ?? 10);
    const result = createClip(tl, {
      trackId,
      mediaId: asset.id,
      type: 'audio',
      sourceIn: 0,
      sourceOut: duration,
      timelineIn,
    });
    result.clip.volume = 1;
    result.patch.after = result.timeline;
    store.applyPatch(result.patch);
    await store.saveProject();
  };
```

- [ ] **Step 3: Render buttons for audio assets**

Inside each media card info block, render for `m.type === 'audio'`:

```tsx
                {m.type === 'audio' && !m.missing && (
                  <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                    <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={(event) => {
                      event.stopPropagation();
                      handleAddAudioToTimeline(m, 'track_audio_main');
                    }}>加到音频轨</button>
                    <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={(event) => {
                      event.stopPropagation();
                      handleAddAudioToTimeline(m, 'track_bgm');
                    }}>加到 BGM</button>
                  </div>
                )}
```

- [ ] **Step 4: Run renderer TypeScript**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0.

---

### Task 5: Add Compact Audio Inspector

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Import updateAudioClip**

Update timeline-model imports to include `updateAudioClip`.

- [ ] **Step 2: Derive selected audio clip**

Near the selected subtitle derivation:

```ts
  const selectedAudioClip = React.useMemo(() => {
    if (!timeline || !selectedClipId) return null;
    const clip = timeline.tracks.flatMap((track) => track.clips).find((c) => c.id === selectedClipId);
    return clip?.type === 'audio' ? (clip as MediaClip) : null;
  }, [timeline, selectedClipId]);
  const [audioVolumeDraft, setAudioVolumeDraft] = useState(1);
  const [audioMutedDraft, setAudioMutedDraft] = useState(false);

  useEffect(() => {
    setAudioVolumeDraft(selectedAudioClip?.volume ?? 1);
    setAudioMutedDraft(selectedAudioClip?.disabled ?? false);
  }, [selectedAudioClip?.id, selectedAudioClip?.volume, selectedAudioClip?.disabled]);
```

- [ ] **Step 3: Add save handler**

```ts
  const handleSaveAudio = useCallback(() => {
    if (!selectedAudioClip) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    try {
      const result = updateAudioClip(tl, {
        clipId: selectedAudioClip.id,
        volume: audioVolumeDraft,
        disabled: audioMutedDraft,
      });
      applyTimelinePatch(result.patch);
    } catch (e) {
      console.error('Audio update failed', e);
    }
  }, [selectedAudioClip, audioVolumeDraft, audioMutedDraft, applyTimelinePatch]);
```

- [ ] **Step 4: Render inspector**

Below the subtitle inspector block, render:

```tsx
        {selectedAudioClip && (
          <div style={{ padding: 8, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong style={{ fontSize: 12 }}>音频编辑</strong>
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                {selectedAudioClip.timelineIn.toFixed(2)}s - {selectedAudioClip.timelineOut.toFixed(2)}s
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                音量 {Math.round(audioVolumeDraft * 100)}%
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={audioVolumeDraft}
                  onChange={(event) => setAudioVolumeDraft(Number(event.target.value))}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={audioMutedDraft}
                  onChange={(event) => setAudioMutedDraft(event.target.checked)}
                />
                静音
              </label>
              <button
                className="btn btn-primary"
                onClick={handleSaveAudio}
                disabled={audioVolumeDraft === (selectedAudioClip.volume ?? 1) && audioMutedDraft === (selectedAudioClip.disabled ?? false)}
              >
                保存音频
              </button>
            </div>
          </div>
        )}
```

- [ ] **Step 5: Run renderer TypeScript**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0.

---

### Task 6: Apply Audio-Only Volume in Backend

**Files:**
- Modify: `app/backend/services/ffmpeg_service.py`

- [ ] **Step 1: Add volume parsing**

Inside the segment loop, after `duration`:

```py
                volume = float(seg.get("volume", 1.0))
                volume = max(0.0, min(2.0, volume))
```

- [ ] **Step 2: Apply volume filter for audio-only real audio**

In the `is_audio_only` branch where `has_audio and _has_audio_stream(...)`, add:

```py
                            "-af", f"volume={volume}",
```

before `"-vn"`.

- [ ] **Step 3: Keep silent fallback unchanged**

Do not apply volume to `anullsrc`; silent fallback is already silent and stable.

- [ ] **Step 4: Add source assertion to verification script**

Extend `app/frontend/scripts/verify-audio-phase3.mjs` to read `../../backend/services/ffmpeg_service.py` and assert it contains `volume=`. This keeps backend behavior covered without requiring FFmpeg in CI.

- [ ] **Step 5: Run audio verification**

Run:

```bash
cd app/frontend
npm run verify:audio-phase3
```

Expected: `PASS audio phase3`.

---

### Task 7: QA and Full Verification

**Files:**
- Create: `docs/qa/v1.0.0-preview.2-phase3-audio.md`
- Modify: `task_plan.md`
- Modify: `progress.md`

- [ ] **Step 1: Create QA document**

Create `docs/qa/v1.0.0-preview.2-phase3-audio.md`:

```md
# AIEdit v1.0.0-preview.2 Phase 3 Audio QA

## Scope

- Add imported audio assets to audio/BGM tracks.
- Edit selected audio clip volume and mute state.
- Preserve audio clip edits through undo/redo and project save/reload.
- Pass volume/mute semantics into export planning.
- Apply volume for audio-only export intermediates.

## Automated Verification

| Check | Command | Result |
| --- | --- | --- |
| Audio regression | `npm run verify:audio-phase3` | pending |
| Core declarations | `npx tsc -b ../core` | pending |
| Renderer TypeScript | `npx tsc --noEmit` | pending |
| Electron TypeScript | `npx tsc -p electron/tsconfig.json --noEmit` | pending |
| Vite build | `npx vite build` | pending |

## Manual Smoke Checklist

| Scenario | Status | Notes |
| --- | --- | --- |
| Import MP3/WAV | pending | Should appear as audio asset |
| Add audio asset to audio track | pending | Should append audio clip |
| Add audio asset to BGM track | pending | Should append BGM clip |
| Edit audio clip volume | pending | Should save patch |
| Mute audio clip | pending | Should save patch |
| Undo audio edit | pending | Should restore previous state |
| MP3/WAV export | pending | Should honor muted/volume plan |
| MP4 export note/behavior | pending | Must not overpromise BGM mixing |

## Residual Risks

- MP4/MOV audio-track mixing may remain limited if backend concat export cannot be safely extended in this phase.
- No waveform preview or audio keyframes.
- Jianying export volume mapping is not guaranteed unless explicitly supported by the model.
```

- [ ] **Step 2: Run final verification**

Run:

```bash
cd app/frontend
npm run verify:audio-phase3
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

Expected: all exit 0; Vite may show existing warnings.

- [ ] **Step 3: Update QA and planning files**

Record pass/fail results in QA, `progress.md`, and `task_plan.md`.

- [ ] **Step 4: Final response**

Summarize implemented audio scope, verification results, and MP4 audio mixing limitation if it remains.
