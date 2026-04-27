# AIEdit v1.0.0-preview.2 Phase 2 Subtitles Design

## Goal

Make subtitles visibly useful in the existing preview workflow without building a full Jianying-style subtitle system. Users should be able to generate subtitle clips from transcript selections, edit subtitle text on the timeline, save and reload those edits, and understand exactly which export paths include subtitles.

## Non-goals

- No subtitle templates, animated captions, karaoke effects, or style marketplace.
- No rewrite of the project file, timeline model, FFmpeg exporter, or Jianying Skill/JyProject integration.
- No direct writes to Jianying `draft_content.json`.
- No AI command executor shortcut that bypasses PlanDiff, confirmation, validation, or undo.
- No promise that FFmpeg MP4 export burns subtitles into the rendered video in this phase.

## Existing Architecture

The core timeline already has `SubtitleClip`, `SubtitleStyleRef`, and `track_subtitle_main`. `TimelinePanel` already draws subtitle clips and can move/delete them through existing timeline operations. Jianying export already maps subtitle clips to text segments when `includeSubtitles` is enabled.

The main gap is the active text-selection path. `TextPanel` uses `addClipsFromSegments()` from `app/core/timeline-model/multiMediaOperations.ts`; that function already exposes `createSubtitleClips?: boolean`, but currently ignores it and only creates video clips. This is the smallest safe implementation seam.

## Recommended Approach

Use the existing timeline as the subtitle source of truth. When selected transcript segments are added to the timeline, create matching subtitle clips on `track_subtitle_main` if `createSubtitleClips` is true. The subtitle clip text is copied from the transcript at creation time, then becomes independently editable on the timeline. Editing a subtitle clip must not mutate `projectFile.transcripts`.

This keeps the data flow simple:

```text
TranscriptDocument.segments
→ SelectedSegment[]
→ addClipsFromSegments(..., createSubtitleClips: true)
→ Timeline video clips + subtitle clips
→ Project save/reload preserves timeline clips
→ Jianying/debug export may include subtitle clips
```

## Alternatives Considered

### Option A: Generate subtitle clips inside `addClipsFromSegments()` (recommended)

This touches the existing multi-material add path and keeps transcript-to-timeline behavior in one core function. It is easy to regression test with plain Node scripts and keeps TextPanel thin.

Trade-off: the function grows slightly because it returns both media and subtitle clips. This is acceptable because both clips are created from the same transcript templates.

### Option B: Generate subtitles only in `TextPanel`

This avoids changing core timeline helpers, but duplicates grouping, merging, timing, and ordering logic in React UI code. It is more likely to drift from multi-material behavior.

### Option C: Implement AI `generate_subtitles`

This would make AI feel more prominent, but it expands validator/executor scope and risks violating the safety rule if rushed. Keep it as backlog unless implemented through PlanDiff + Confirm + Undo in a separate phase.

## Data Model

No project schema change is required.

Generated subtitle clips use the existing shape:

```ts
{
  id: string,
  type: 'subtitle',
  trackId: 'track_subtitle_main',
  timelineIn: number,
  timelineOut: number,
  text: string,
  transcriptSegmentIds: string[]
}
```

Subtitle timing should match the generated video clip timeline range, not the original transcript source range. This makes subtitles stay aligned with the rough-cut timeline even when clips are appended sequentially from multiple source videos.

## UI Behavior

`TextPanel` should add subtitle clips by default when users add selected transcript segments to the timeline. The button behavior remains familiar; the result becomes more useful because a subtitle track appears with text aligned to each generated clip.

`TimelinePanel` should expose a small editor when a selected clip is a subtitle clip:

- Show the selected subtitle text in a textarea or compact inspector.
- Save changes via a `TimelinePatch`, so undo/redo works.
- Trim leading/trailing whitespace for validation, but do not rewrite transcript text.
- Disable save for empty subtitle text or show a clear inline warning.

This is intentionally not a full inspector panel. It is a preview-quality editing affordance that lets users correct transcript wording before Jianying export.

## Export Behavior

Jianying real/debug export should continue to use `includeSubtitles`. Because the compiler and Skill adapter already map subtitle clips, edited timeline subtitle text should flow to Jianying exports.

FFmpeg video/audio export currently skips subtitle clips. The export UI should not imply MP4 subtitle burn-in is available. For preview.2, show a clear note near video export settings when timeline subtitle clips exist:

```text
字幕已在时间线中，可随剪映草稿/Debug 包导出；当前 MP4 导出暂不烧录字幕。
```

This is better than adding an unstable FFmpeg subtitle burn-in pipeline in this phase.

## Validation and Safety

- `validateTimeline()` already rejects empty subtitle text and same-track overlap. Generated subtitle clips must avoid overlap by sharing the same sequential timeline placement as their paired video clips.
- Demo/mock media export guards must remain unchanged.
- AI command execution must not change in this phase except where existing transcript-to-timeline callbacks naturally create subtitle clips.
- Project save/reload should need no migration because subtitle clips already serialize inside `timeline.tracks[].clips`.

## Test Plan

Add a lightweight Node verification script in `app/frontend/scripts/verify-subtitles-phase2.mjs` that imports built core timeline helpers and verifies:

- `addClipsFromSegments()` creates both video and subtitle clips when `createSubtitleClips: true`.
- Subtitle clips preserve `text` and `transcriptSegmentIds`.
- Subtitle timeline ranges match the paired video clips.
- Editing a subtitle clip through the new core operation or patch helper changes timeline clip text without mutating transcript-like source data.
- Jianying compiler includes edited subtitle text when `includeSubtitles: true`.

Run:

```bash
cd app/frontend
npm run verify:subtitles-phase2
npx tsc --noEmit
npx vite build
```

If Electron files are untouched, Electron TypeScript is optional for this phase, but running it before delivery is still recommended:

```bash
npx tsc -p electron/tsconfig.json --noEmit
```

## Acceptance Criteria

- Adding selected transcript segments creates timeline video clips and matching subtitle clips.
- Subtitle clip text is editable from the UI.
- Undo/redo works for subtitle text edits.
- Project save/reload preserves edited subtitle clips.
- Original transcript text remains unchanged after subtitle edits.
- Jianying/debug export can include edited subtitle text.
- MP4 export UI clearly states subtitles are not burned into MP4 in preview.2.
- No large dependencies or architecture rewrites are introduced.
