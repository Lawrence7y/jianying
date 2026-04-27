# AIEdit v1.0.0-preview.2 Phase 3 Audio Basics Design

## Goal

Make AIEdit's existing audio tracks usable in the preview workflow without building a full multi-track DAW or rewriting the FFmpeg exporter. Users should be able to add audio assets to the timeline, choose whether they belong on the voice/audio track or BGM track, adjust clip volume, mute clips, and get predictable export behavior.

## Non-goals

- No waveform editor.
- No audio keyframes, fades, ducking, EQ, effects, noise reduction, or beat detection.
- No multi-track mixer UI.
- No rewrite of the timeline model, project file, preview engine, or FFmpeg exporter.
- No change to demo/mock media real-export guards.

## Existing Architecture

The project already has the data pieces needed for a small Phase 3:

- `MediaAsset.type` supports `audio`.
- Import UI detects `mp3`, `wav`, `aac`, `flac`, and `ogg`.
- Timeline has `track_audio_main` and `track_bgm`.
- `MediaClip.volume?: number` already exists.
- `Track.muted` already exists.
- The demo project already contains an audio clip on `track_audio_main`.
- `exportService.compilePlan()` already separates `audioSegments`.

The main gaps are:

- Users cannot add an imported audio asset to audio/BGM tracks from the UI.
- Users cannot edit clip volume or mute state.
- Export planning does not include `volume`, does not filter muted tracks/clips, and backend MP4/MOV export currently ignores `audioSegments`.

## Recommended Approach

Use existing timeline concepts and add the smallest missing operations:

```text
Audio MediaAsset
→ addAudioClipToTimeline(track_audio_main | track_bgm)
→ MediaClip(type='audio', volume=1, disabled=false)
→ updateAudioClip(volume | disabled)
→ exportService includes volume/mute-aware audioSegments
→ backend applies volume for audio-only export first
```

This keeps Phase 3 useful and honest while avoiding a full exporter rewrite. MP3/WAV audio-only export should apply volume/mute first because that path already uses `segments = audioSegments`. MP4/MOV can expose audio-track support only after the backend can safely mix `audioSegments`; if that cannot be completed narrowly, the UI must clearly say BGM/audio-track mixing into MP4 is limited in this preview.

## Alternatives Considered

### Option A: Conservative audio track usability (approved)

Add audio clips to the existing audio/BGM tracks, add clip volume/mute editing, and pass volume/mute into export planning. Implement a minimal backend volume application for audio-only export, then evaluate whether MP4 mixing can be safely added without rewriting concat export.

This is the best preview.2 scope because it improves actual user workflow while keeping risk bounded.

### Option B: UI only, no export changes

This is fast but misleading. Users would see volume controls but exported files would not reflect them, so this is not acceptable unless UI clearly labels controls as draft-only.

### Option C: Full multi-track audio mixer

This is too large. It would require waveform rendering, mixing graph design, FFmpeg filter-complex rewrite, preview audio sync, and more QA than preview.2 should absorb.

## Data Model

No schema migration is required.

Audio clips use existing `MediaClip` fields:

```ts
{
  type: 'audio',
  trackId: 'track_audio_main' | 'track_bgm',
  mediaId: string,
  sourceIn: number,
  sourceOut: number,
  timelineIn: number,
  timelineOut: number,
  speed: 1,
  volume: number,
  disabled?: boolean
}
```

Volume is a linear gain:

- `0` means silent.
- `1` means 100%.
- UI may allow up to `2` for 200%, but default is `1`.
- `disabled: true` is clip mute.
- `track.muted: true` mutes all clips on that track.

## UI Behavior

### MediaPanel

Audio media cards should expose small actions:

- Add to audio track.
- Add to BGM track.

Each action appends the full audio asset to the end of that track. If the asset duration is unknown, use a conservative 10-second placeholder and keep the action safe.

### TimelinePanel

When a selected clip is an audio clip or BGM clip:

- Show a compact audio inspector.
- Show track type, clip time range, volume slider, mute checkbox, and save button.
- Save edits through a `TimelinePatch`.
- Undo/redo must restore previous volume/mute.

This should reuse the Phase 1 selection and patch flow, not create a new inspector architecture.

## Export Behavior

### Frontend plan

`exportService.compilePlan()` should:

- Skip muted tracks.
- Skip disabled clips.
- Include `volume` on export segments.
- Keep video segments separate from audio/BGM segments.
- Avoid counting pure audio/BGM clips as video multi-media complexity.

### Backend audio-only export

For MP3/WAV export, backend should apply segment volume while creating intermediate audio clips. Muted/disabled clips should already be filtered out by the frontend plan.

### Backend MP4/MOV export

MP4/MOV mixing should be treated as a narrow stretch inside Phase 3. If implemented, it should only support a simple case: concat video as today, then mix `audioSegments` into the final output with FFmpeg filters. If this risks destabilizing existing export, keep MP4 behavior unchanged and show a clear limitation message.

## Jianying Export Behavior

Jianying compile already maps audio tracks to audio segments. Phase 3 may preserve this path without adding volume mapping unless it is already supported by the model. If volume is not represented in Jianying draft model, do not fake it; document as a limitation.

## Safety and Compatibility

- Existing video/audio export must not regress.
- Demo/mock media guards remain unchanged.
- Project files remain schema-compatible.
- AI command planner/executor is not expanded in this phase.
- No new large dependencies are added.

## Test Plan

Add a lightweight Node verification script:

```bash
cd app/frontend
npm run verify:audio-phase3
```

It should verify:

- Audio clip creation appends to `track_audio_main`.
- BGM clip creation appends to `track_bgm`.
- Audio clip volume/mute edit returns a patch and does not mutate unrelated clips.
- Export plan skips muted tracks/disabled clips and includes `volume`.
- Audio-only plan contains audio/BGM segments in timeline order.

Final validation:

```bash
cd app/frontend
npm run verify:audio-phase3
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

## Acceptance Criteria

- Imported audio media can be added to audio or BGM track.
- Audio/BGM clips can be selected and have volume/mute edited.
- Volume/mute edits are undoable.
- Project save/reload preserves audio clip volume/mute.
- MP3/WAV export plan applies volume/mute semantics.
- MP4 export either safely mixes audio tracks or clearly states the preview limitation.
- No architecture rewrite or large dependency is introduced.
