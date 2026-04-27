# Preview 2 Phase 2 Subtitles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add conservative subtitle clip generation and editing to AIEdit preview.2 while preserving existing timeline, project, FFmpeg, Jianying, and AI safety boundaries.

**Architecture:** Use the existing `SubtitleClip` model and `track_subtitle_main`. Generate subtitle clips in the core multi-segment timeline helper, edit subtitle text through a patch-based timeline operation, and keep FFmpeg export behavior honest with a clear unsupported-note for MP4 burn-in.

**Tech Stack:** TypeScript, React 18, Zustand, Electron/Vite, existing core timeline model, existing Jianying draft compiler.

---

## File Structure

- Modify `app/core/timeline-model/types.ts`: add `UpdateSubtitleClipInput`.
- Modify `app/core/timeline-model/operations.ts`: add `updateSubtitleClip()` patch operation.
- Modify `app/core/timeline-model/index.ts`: export the new type and operation.
- Modify `app/core/timeline-model/multiMediaOperations.ts`: honor `createSubtitleClips` and return subtitle count.
- Modify `app/frontend/src/components/TextPanel.tsx`: pass `createSubtitleClips: true` and show subtitle-aware add description.
- Modify `app/frontend/src/components/TimelinePanel.tsx`: add compact selected-subtitle editor that saves via `TimelinePatch`.
- Modify `app/frontend/src/components/ExportCenter.tsx`: show MP4 subtitle burn-in limitation note when subtitle clips exist.
- Modify `app/frontend/package.json`: add `verify:subtitles-phase2`.
- Create `app/frontend/scripts/verify-subtitles-phase2.mjs`: regression harness for subtitle generation/edit/Jianying compile.
- Create `docs/qa/v1.0.0-preview.2-phase2-subtitles.md`: QA record and residual risks.

---

### Task 1: Add Subtitle Regression Harness

**Files:**
- Create: `app/frontend/scripts/verify-subtitles-phase2.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Write failing verification script**

Create `app/frontend/scripts/verify-subtitles-phase2.mjs`:

```js
import assert from 'node:assert/strict';
import {
  addClipsFromSegments,
  createDefaultTimeline,
  updateSubtitleClip,
} from '../../core/timeline-model/index.ts';
import { compileJianyingDraft } from '../../core/exporters/jianying/draftCompiler.ts';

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
assert.equal(editResult.patch.before.tracks.find((track) => track.id === 'track_subtitle_main').clips[0].text, '第一句字幕');
assert.equal(editResult.patch.after.tracks.find((track) => track.id === 'track_subtitle_main').clips[0].text, '修改后的字幕');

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

console.log('PASS subtitles phase2');
```

- [ ] **Step 2: Add npm script**

In `app/frontend/package.json`, add:

```json
"verify:subtitles-phase2": "node scripts/verify-subtitles-phase2.mjs"
```

- [ ] **Step 3: Run script and confirm RED**

Run:

```bash
cd app/frontend
npm run verify:subtitles-phase2
```

Expected: fails because `updateSubtitleClip` is not exported and/or `createSubtitleClips` is not honored.

---

### Task 2: Add Core Subtitle Update Operation

**Files:**
- Modify: `app/core/timeline-model/types.ts`
- Modify: `app/core/timeline-model/operations.ts`
- Modify: `app/core/timeline-model/index.ts`

- [ ] **Step 1: Add operation input type**

Add to `app/core/timeline-model/types.ts` after `DeleteClipInput`:

```ts
export interface UpdateSubtitleClipInput {
  clipId: string;
  text: string;
  style?: SubtitleStyleRef;
}
```

- [ ] **Step 2: Import type in operations**

Update imports in `app/core/timeline-model/operations.ts`:

```ts
  DeleteClipInput,
  UpdateSubtitleClipInput,
  TimelinePatch,
```

- [ ] **Step 3: Implement patch-based subtitle edit**

Add to `app/core/timeline-model/operations.ts` after `deleteClip()`:

```ts
export function updateSubtitleClip(
  timeline: Timeline,
  input: UpdateSubtitleClipInput,
): { timeline: Timeline; patch: TimelinePatch } {
  const before = cloneTimeline(timeline);
  const timeline2 = cloneTimeline(timeline);

  const found = findClip(timeline2, input.clipId);
  if (!found) throw new Error(`Clip not found: ${input.clipId}`);
  if (found.clip.type !== 'subtitle') {
    throw new Error(`Clip ${input.clipId} is not a subtitle clip`);
  }

  const text = input.text.trim();
  if (!text) throw new Error('Subtitle text cannot be empty');

  found.clip.text = text;
  if (input.style) found.clip.style = { ...(found.clip.style ?? {}), ...input.style };

  timeline2.version += 1;
  timeline2.updatedAt = new Date().toISOString();

  const patch: TimelinePatch = {
    id: nextPatchId(),
    description: `编辑字幕 ${input.clipId}`,
    before,
    after: cloneTimeline(timeline2),
    createdAt: new Date().toISOString(),
  };

  return { timeline: timeline2, patch };
}
```

- [ ] **Step 4: Export type and operation**

In `app/core/timeline-model/index.ts`, export `UpdateSubtitleClipInput` and `updateSubtitleClip`:

```ts
  UpdateSubtitleClipInput,
```

```ts
export { createClip, trimClip, splitClip, moveClip, deleteClip, updateSubtitleClip, reorderClips } from './operations';
```

- [ ] **Step 5: Run verification and confirm remaining RED**

Run:

```bash
cd app/frontend
npm run verify:subtitles-phase2
```

Expected: still fails because subtitle clips are not generated by `addClipsFromSegments()`.

---

### Task 3: Generate Subtitle Clips From Selected Segments

**Files:**
- Modify: `app/core/timeline-model/multiMediaOperations.ts`

- [ ] **Step 1: Update imports and result type**

Change imports:

```ts
import type { Timeline, MediaClip, SubtitleClip } from './types';
```

Add a result interface:

```ts
export interface AddClipsFromSegmentsResult {
  timeline: Timeline;
  addedClipCount: number;
  addedSubtitleClipCount: number;
}
```

Change the function return type:

```ts
): AddClipsFromSegmentsResult {
```

For early returns, return:

```ts
return { timeline, addedClipCount: 0, addedSubtitleClipCount: 0 };
```

- [ ] **Step 2: Refactor clip creation to keep paired timing**

Replace the existing `newClips` creation block with:

```ts
  const subtitleTrack = timeline.tracks.find(t => t.id === 'track_subtitle_main');
  const createSubtitles = options.createSubtitleClips === true && !!subtitleTrack;
  const newSubtitleClips: SubtitleClip[] = [];

  const newClips: MediaClip[] = templates.map((tmpl, i) => {
    const duration = tmpl.sourceOut - tmpl.sourceIn + 0.45;
    const timelineIn = cursor;
    const timelineOut = cursor + duration;
    const clipIdSuffix = `${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`;
    const clip: MediaClip = {
      id: `clip_${clipIdSuffix}`,
      type: 'video',
      trackId: targetTrackId,
      mediaId: tmpl.mediaId,
      sourceIn: Math.max(0, tmpl.sourceIn - 0.2),
      sourceOut: Math.min(tmpl.sourceOut + 0.25, 999999),
      timelineIn,
      timelineOut,
      speed: 1,
      name: tmpl.text.slice(0, 30),
      metadata: { segmentIds: tmpl.segmentIds },
    };

    if (createSubtitles) {
      newSubtitleClips.push({
        id: `sub_${clipIdSuffix}`,
        type: 'subtitle',
        trackId: 'track_subtitle_main',
        timelineIn,
        timelineOut,
        text: tmpl.text.trim(),
        transcriptSegmentIds: tmpl.segmentIds,
      });
    }

    cursor = clip.timelineOut;
    return clip;
  });
```

- [ ] **Step 3: Append subtitles to subtitle track**

Replace the `tracks` mapping in the return value with:

```ts
      tracks: timeline.tracks.map(t => {
        if (t.id === targetTrackId) return { ...t, clips: [...t.clips, ...newClips] };
        if (createSubtitles && t.id === 'track_subtitle_main') {
          return { ...t, clips: [...t.clips, ...newSubtitleClips] };
        }
        return t;
      }),
```

Add result count:

```ts
    addedSubtitleClipCount: newSubtitleClips.length,
```

- [ ] **Step 4: Run subtitle verification**

Run:

```bash
cd app/frontend
npm run verify:subtitles-phase2
```

Expected: `PASS subtitles phase2`.

---

### Task 4: Wire TextPanel to Generate Subtitles

**Files:**
- Modify: `app/frontend/src/components/TextPanel.tsx`

- [ ] **Step 1: Enable subtitle clip creation**

In `handleAddToTimeline`, change:

```ts
    const result = addClipsFromSegments(tl, segs, 'track_video_main', {
      order,
      mergeGapSec: 0.5,
    });
```

to:

```ts
    const result = addClipsFromSegments(tl, segs, 'track_video_main', {
      order,
      mergeGapSec: 0.5,
      createSubtitleClips: true,
    });
```

- [ ] **Step 2: Improve patch description**

Change the patch description to include subtitle count:

```ts
      description: `添加 ${result.addedClipCount} 个片段 / ${result.addedSubtitleClipCount ?? 0} 条字幕 (${order})`,
```

- [ ] **Step 3: Run TypeScript check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0.

---

### Task 5: Add Compact Subtitle Editor to TimelinePanel

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Import operation and type**

Update imports:

```ts
import { clipAtTime, deleteClip, moveClip, splitClip, trimClip, updateSubtitleClip } from '@core/timeline-model';
import type { Clip, MediaClip, SubtitleClip, Timeline, TimelinePatch } from '@core/timeline-model';
```

- [ ] **Step 2: Derive selected subtitle clip**

Inside `TimelinePanel`, after `totalClips`:

```ts
  const selectedSubtitleClip = React.useMemo(() => {
    if (!timeline || !selectedClipId) return null;
    const clip = timeline.tracks.flatMap((track) => track.clips).find((c) => c.id === selectedClipId);
    return clip?.type === 'subtitle' ? (clip as SubtitleClip) : null;
  }, [timeline, selectedClipId]);
  const [subtitleDraft, setSubtitleDraft] = useState('');

  useEffect(() => {
    setSubtitleDraft(selectedSubtitleClip?.text ?? '');
  }, [selectedSubtitleClip?.id, selectedSubtitleClip?.text]);
```

- [ ] **Step 3: Add save handler**

Add before render:

```ts
  const handleSaveSubtitle = useCallback(() => {
    if (!selectedSubtitleClip) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    try {
      const result = updateSubtitleClip(tl, {
        clipId: selectedSubtitleClip.id,
        text: subtitleDraft,
      });
      applyTimelinePatch(result.patch);
    } catch (e) {
      console.error('Subtitle update failed', e);
    }
  }, [selectedSubtitleClip, subtitleDraft, applyTimelinePatch]);
```

- [ ] **Step 4: Render compact editor above canvas**

Inside `panel-body`, before the empty-state conditional, add:

```tsx
        {selectedSubtitleClip && (
          <div style={{ padding: 8, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong style={{ fontSize: 12 }}>字幕编辑</strong>
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                {selectedSubtitleClip.timelineIn.toFixed(2)}s - {selectedSubtitleClip.timelineOut.toFixed(2)}s
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <textarea
                className="input"
                value={subtitleDraft}
                onChange={(event) => setSubtitleDraft(event.target.value)}
                rows={2}
                style={{ flex: 1, resize: 'vertical' }}
                placeholder="输入字幕文本"
              />
              <button
                className="btn btn-primary"
                onClick={handleSaveSubtitle}
                disabled={!subtitleDraft.trim() || subtitleDraft.trim() === selectedSubtitleClip.text}
              >
                保存字幕
              </button>
            </div>
            {!subtitleDraft.trim() && (
              <div style={{ marginTop: 4, fontSize: 11, color: '#e03a3a' }}>字幕不能为空</div>
            )}
          </div>
        )}
```

- [ ] **Step 5: Run TypeScript check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0.

---

### Task 6: Add Honest MP4 Subtitle Export Note

**Files:**
- Modify: `app/frontend/src/components/ExportCenter.tsx`

- [ ] **Step 1: Detect subtitle clips**

After `videoClips`:

```ts
  const subtitleClips = timeline?.tracks?.find((t) => t.type === 'subtitle')?.clips ?? [];
  const hasSubtitleClips = subtitleClips.length > 0;
```

- [ ] **Step 2: Show note for video export**

In non-Jianying/non-batch settings, after preset row, add:

```tsx
          {!isAudioOnly && hasSubtitleClips && (
            <SettingsRow label="字幕">
              <div style={{ fontSize: 12, color: '#6b7280', lineHeight: 1.5 }}>
                字幕已在时间线中，可随剪映草稿/Debug 包导出；当前 MP4 导出暂不烧录字幕。
              </div>
            </SettingsRow>
          )}
```

- [ ] **Step 3: Run TypeScript check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0.

---

### Task 7: QA Doc and Final Verification

**Files:**
- Create: `docs/qa/v1.0.0-preview.2-phase2-subtitles.md`
- Modify: `progress.md`
- Modify: `task_plan.md`

- [ ] **Step 1: Create QA document**

Create `docs/qa/v1.0.0-preview.2-phase2-subtitles.md`:

```md
# AIEdit v1.0.0-preview.2 Phase 2 Subtitle QA

## Scope

- Generate subtitle clips from transcript selections.
- Edit subtitle clip text on the timeline.
- Preserve original transcript text.
- Preserve subtitle clips through project save/reload.
- Keep FFmpeg MP4 subtitle burn-in explicitly unsupported in this phase.
- Keep Jianying/debug subtitle export mapping intact.

## Automated Verification

| Check | Command | Expected |
| --- | --- | --- |
| Subtitle regression | `npm run verify:subtitles-phase2` | `PASS subtitles phase2` |
| Renderer TypeScript | `npx tsc --noEmit` | 0 errors |
| Electron TypeScript | `npx tsc -p electron/tsconfig.json --noEmit` | 0 errors |
| Vite build | `npx vite build` | success |

## Manual Smoke Checklist

| Scenario | Status | Notes |
| --- | --- | --- |
| Add selected transcript segments to timeline | pending | Should create video + subtitle clips |
| Edit subtitle clip text | pending | Should update timeline clip only |
| Undo subtitle text edit | pending | Should restore previous subtitle text |
| Save and reopen project | pending | Edited subtitle text should persist |
| Jianying debug export with subtitles | pending | Debug model should include edited subtitle text |
| MP4 export UI note | pending | Should state MP4 does not burn subtitles in preview.2 |

## Residual Risks

- MP4 hard-subtitle burn-in is intentionally not implemented.
- Subtitle styling remains basic and may require a later dedicated phase.
- AI `generate_subtitles` command remains backlog unless implemented with PlanDiff + Confirm + Undo.
```

- [ ] **Step 2: Run full verification**

Run:

```bash
cd app/frontend
npm run verify:subtitles-phase2
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

Expected:

```text
PASS subtitles phase2
TypeScript renderer: exit 0
TypeScript Electron: exit 0
Vite build: success
```

- [ ] **Step 3: Update planning files**

Update `task_plan.md` Phase 5 items to checked if implementation and verification pass. Add test results and residual risks to `progress.md`.

- [ ] **Step 4: Final response**

Summarize:

- Subtitle generation implemented.
- Subtitle editor implemented.
- Export behavior clarified.
- Verification command results.
- Known limitation: MP4 subtitle burn-in remains unsupported in preview.2.
