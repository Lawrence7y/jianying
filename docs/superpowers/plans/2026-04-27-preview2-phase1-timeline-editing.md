# Preview 2 Phase 1 Timeline Editing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the v1.0.0-preview.2 Phase 1 timeline editing improvements: drag move, edge trim, split, delete, undo/redo, zoom controls, and basic snapping without rewriting the timeline model.

**Architecture:** Keep the existing timeline data model and patch-based undo/redo flow. Reuse `@core/timeline-model` operations (`moveClip`, `trimClip`, `splitClip`, `deleteClip`) and wire them through focused UI helpers in `TimelinePanel.tsx` plus small store additions. Avoid changing Project File shape except where existing fields already support the operation.

**Tech Stack:** Electron + React 18 + Zustand + TypeScript + existing Canvas timeline renderer + existing FFmpeg export backend.

---

## Scope

### In Scope
- Single selected clip operations: move, trim-left, trim-right, split at playhead, delete.
- Undo/redo for all above operations through existing `ProjectStore.applyPatch`, `undoAction`, and `redoAction`.
- Basic snap candidates: 0s, playhead, visible clip starts, visible clip ends.
- Timeline zoom buttons/slider plus existing wheel zoom.
- Regression checks for media identity and source/timeline values after operations.

### Out of Scope
- Multi-select batch editing.
- Ripple edit.
- J/L cut.
- Slip/slide edit.
- Complex transition editing.
- Subtitle text editing.
- Audio volume/mute.
- Rewriting `Timeline`, `Project File`, or FFmpeg exporter.

---

## File Structure

### Modify
- `app/frontend/src/components/TimelinePanel.tsx`
  - Owns hit-testing, interaction state, canvas drawing, timeline toolbar buttons, and calls timeline operations.
- `app/frontend/src/store/timelineStore.ts`
  - Owns UI-only state: selected clip id, zoom, seek request. Add bounded zoom helpers only if needed.
- `app/frontend/src/store/projectStore.ts`
  - Existing undo/redo already available. Only touch if UI needs explicit dirty/selected state sync after undo/redo.
- `app/frontend/src/App.css`
  - Add small classes for timeline toolbar, selected clip outline, trim cursor, and snap marker if inline styles become too noisy.
- `docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md`
  - Record manual verification and build results.

### Optional Create
- `app/frontend/src/components/timeline/timelineGeometry.ts`
  - Pure helper functions for canvas geometry and hit testing if `TimelinePanel.tsx` becomes too large.
- `app/frontend/src/components/timeline/timelineSnap.ts`
  - Pure helper functions for snap candidate calculation if snapping logic needs reuse.

Do not create these optional files unless `TimelinePanel.tsx` becomes hard to reason about. If created, keep them pure and free of React/Zustand dependencies.

---

## Existing Facts To Preserve

- `moveClip()` preserves `mediaId`, `sourceIn`, and `sourceOut`.
- `trimClip()` already accepts `mode: 'left' | 'right' | 'both'`.
- `splitClip()` already calculates split source time from `sourceIn`, `timelineIn`, and `speed`.
- `deleteClip()` accepts `clipIds: string[]`.
- `ProjectStore.applyPatch()` pushes undo patches.
- `ProjectStore.undoAction()` and `redoAction()` already exist.
- `TimelineStore.setZoom()` already clamps zoom between 10 and 500.

---

## Task 1: Add Phase 1 Regression Harness

**Files:**
- Create: `app/frontend/scripts/verify-timeline-phase1.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Create a failing regression script**

Create `app/frontend/scripts/verify-timeline-phase1.mjs` with this content:

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const operationsPath = path.resolve(__dirname, '../../core/timeline-model/operations.ts');
const timelinePanelPath = path.resolve(__dirname, '../src/components/TimelinePanel.tsx');

const operations = fs.readFileSync(operationsPath, 'utf8');
const timelinePanel = fs.readFileSync(timelinePanelPath, 'utf8');

assert.match(operations, /export function moveClip/, 'timeline model must expose moveClip');
assert.match(operations, /export function trimClip/, 'timeline model must expose trimClip');
assert.match(operations, /export function splitClip/, 'timeline model must expose splitClip');
assert.match(operations, /export function deleteClip/, 'timeline model must expose deleteClip');

assert.match(timelinePanel, /trimClip/, 'TimelinePanel should import and use trimClip');
assert.match(timelinePanel, /splitClip/, 'TimelinePanel should import and use splitClip');
assert.match(timelinePanel, /deleteClip/, 'TimelinePanel should import and use deleteClip');
assert.match(timelinePanel, /undoAction/, 'TimelinePanel should expose undoAction');
assert.match(timelinePanel, /redoAction/, 'TimelinePanel should expose redoAction');
assert.match(timelinePanel, /selectedClipId/, 'TimelinePanel should use selectedClipId');
assert.match(timelinePanel, /trim-left|trim-right|mode: 'left'|mode: "left"/, 'TimelinePanel should support trim-left and trim-right modes');
assert.match(timelinePanel, /snap/i, 'TimelinePanel should include snap handling');

console.log('timeline phase1 regression checks passed');
```

- [ ] **Step 2: Add npm script**

Modify `app/frontend/package.json` scripts:

```json
"verify:timeline-phase1": "node scripts/verify-timeline-phase1.mjs"
```

Keep existing scripts unchanged.

- [ ] **Step 3: Run test and verify it fails**

Run:

```powershell
cd app/frontend
npm run verify:timeline-phase1
```

Expected before implementation: fail because `TimelinePanel.tsx` does not yet use `trimClip`, `splitClip`, `deleteClip`, `undoAction`, and `redoAction`.

- [ ] **Step 4: Commit test harness**

```powershell
git add app/frontend/package.json app/frontend/scripts/verify-timeline-phase1.mjs
git commit -m "test: add timeline phase1 regression harness"
```

---

## Task 2: Normalize Timeline Hit Testing

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Add local interaction types**

Near existing `DragState`, replace it with:

```ts
type TimelineInteractionMode = 'move' | 'trim-left' | 'trim-right';

interface InteractionState {
  mode: TimelineInteractionMode;
  clipId: string;
  trackId: string;
  startMouseX: number;
  startTimelineIn: number;
  startTimelineOut: number;
  startSourceIn?: number;
  startSourceOut?: number;
  currentTimelineIn: number;
  currentTimelineOut: number;
  duration: number;
}

interface TimelineHit {
  clip: Clip;
  trackId: string;
  edge: 'left' | 'right' | 'body';
}
```

- [ ] **Step 2: Update state names**

Replace:

```ts
const [drag, setDrag] = useState<DragState | null>(null);
```

with:

```ts
const [interaction, setInteraction] = useState<InteractionState | null>(null);
```

Then update drawing dependencies from `drag` to `interaction`.

- [ ] **Step 3: Update hit testing to detect clip edges**

Replace `findClipAtMouse` return type with `TimelineHit | null`.

Use this logic inside the clip hit:

```ts
const edgePx = Math.min(8, Math.max(4, cw / 4));
const edge =
  mouseX <= cx + edgePx ? 'left' :
  mouseX >= cx + cw - edgePx ? 'right' :
  'body';
return { clip, trackId: track.id, edge };
```

- [ ] **Step 4: Run type check**

Run:

```powershell
cd app/frontend
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 5: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "refactor: normalize timeline clip hit testing"
```

---

## Task 3: Implement Clip Selection And Delete

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Import delete operation**

Change import:

```ts
import { clipAtTime, moveClip } from '@core/timeline-model';
```

to:

```ts
import { clipAtTime, deleteClip, moveClip } from '@core/timeline-model';
```

- [ ] **Step 2: Read selected clip state**

Near existing timeline store hooks add:

```ts
const selectedClipId = useTimelineStore((s) => s.selectedClipId);
const setSelectedClip = useTimelineStore((s) => s.setSelectedClip);
```

- [ ] **Step 3: Select clip on mouse down**

Inside `handleMouseDown`, when `hit` exists, add:

```ts
setSelectedClip(hit.clip.id);
```

If no hit exists, add:

```ts
setSelectedClip(null);
```

- [ ] **Step 4: Draw selected clip outline**

Inside clip draw loop after `ctx.strokeRect(...)`, add:

```ts
if (clip.id === selectedClipId) {
  ctx.save();
  ctx.strokeStyle = '#00d5ff';
  ctx.lineWidth = 2;
  ctx.setLineDash([3, 2]);
  ctx.strokeRect(cx - 1, y + 3, cw + 2, th - 6);
  ctx.restore();
}
```

- [ ] **Step 5: Add delete handler**

Add a handler in `TimelinePanel`:

```ts
const handleDeleteSelected = useCallback(() => {
  const clipId = useTimelineStore.getState().selectedClipId;
  if (!clipId) return;
  const tl = useProjectStore.getState().getTimeline();
  if (!tl) return;
  try {
    const result = deleteClip(tl, { clipIds: [clipId] });
    useProjectStore.getState().applyPatch(result.patch);
    useProjectStore.getState().saveProject();
    useTimelineStore.getState().setSelectedClip(null);
  } catch (e) {
    console.error('Delete clip failed', e);
  }
}, []);
```

- [ ] **Step 6: Add keyboard delete**

Add effect:

```ts
useEffect(() => {
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Delete' && event.key !== 'Backspace') return;
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    event.preventDefault();
    handleDeleteSelected();
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}, [handleDeleteSelected]);
```

- [ ] **Step 7: Add toolbar button**

In the timeline panel header, add a small toolbar button:

```tsx
<button className="btn" onClick={handleDeleteSelected} disabled={!selectedClipId}>删除</button>
```

- [ ] **Step 8: Run regression and type check**

Run:

```powershell
cd app/frontend
npm run verify:timeline-phase1
npx tsc --noEmit
```

Expected: regression still fails until trim/split/undo/redo are implemented; TypeScript must pass.

- [ ] **Step 9: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: add timeline clip selection and delete"
```

---

## Task 4: Implement Drag Move With Basic Snapping

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Add snap helper**

Inside `TimelinePanel.tsx`, before component:

```ts
function snapTime(value: number, candidates: number[], threshold = 0.3): number {
  for (const candidate of candidates) {
    if (Math.abs(value - candidate) <= threshold) return candidate;
  }
  return value;
}

function collectSnapCandidates(timeline: any, excludeClipId: string | null, playhead: number): number[] {
  const candidates = new Set<number>([0, playhead]);
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.id === excludeClipId) continue;
      candidates.add(clip.timelineIn);
      candidates.add(clip.timelineOut);
    }
  }
  return Array.from(candidates).sort((a, b) => a - b);
}
```

- [ ] **Step 2: Start move interaction only from clip body**

In `handleMouseDown`, when `hit.edge === 'body'`, set:

```ts
setInteraction({
  mode: 'move',
  clipId: hit.clip.id,
  trackId: hit.trackId,
  startMouseX: e.clientX,
  startTimelineIn: hit.clip.timelineIn,
  startTimelineOut: hit.clip.timelineOut,
  currentTimelineIn: hit.clip.timelineIn,
  currentTimelineOut: hit.clip.timelineOut,
  duration: hit.clip.timelineOut - hit.clip.timelineIn,
});
```

- [ ] **Step 3: Update move preview on mouse move**

In `handleMouseMove`, when `interaction?.mode === 'move'`:

```ts
const deltaX = e.clientX - interaction.startMouseX;
const deltaTime = deltaX / zoom;
let newIn = Math.max(0, interaction.startTimelineIn + deltaTime);
if (snapEnabled) {
  newIn = snapTime(newIn, collectSnapCandidates(tl, interaction.clipId, playhead));
}
setInteraction({
  ...interaction,
  currentTimelineIn: newIn,
  currentTimelineOut: newIn + interaction.duration,
});
return;
```

- [ ] **Step 4: Commit move on mouse up**

In `handleMouseUp`, when `interaction.mode === 'move'`, call:

```ts
const result = moveClip(tl, {
  clipId: interaction.clipId,
  timelineIn: interaction.currentTimelineIn,
});
useProjectStore.getState().applyPatch(result.patch);
useProjectStore.getState().saveProject();
```

- [ ] **Step 5: Draw ghost from interaction state**

Replace old ghost drawing with:

```ts
if (interaction) {
  const ghostX = LABEL_WIDTH + interaction.currentTimelineIn * zoom;
  const ghostW = (interaction.currentTimelineOut - interaction.currentTimelineIn) * zoom;
  // existing dashed ghost drawing can be reused here
}
```

- [ ] **Step 6: Run type check**

```powershell
cd app/frontend
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: improve timeline drag move snapping"
```

---

## Task 5: Implement Left And Right Edge Trim

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Import trim operation**

Change import to include:

```ts
import { clipAtTime, deleteClip, moveClip, trimClip } from '@core/timeline-model';
```

- [ ] **Step 2: Start trim interaction**

In `handleMouseDown`, when hit edge is `left` or `right`, only allow trim for media clips:

```ts
if (hit.edge !== 'body' && 'sourceIn' in hit.clip && 'sourceOut' in hit.clip) {
  const mediaClip = hit.clip as MediaClip;
  setInteraction({
    mode: hit.edge === 'left' ? 'trim-left' : 'trim-right',
    clipId: hit.clip.id,
    trackId: hit.trackId,
    startMouseX: e.clientX,
    startTimelineIn: hit.clip.timelineIn,
    startTimelineOut: hit.clip.timelineOut,
    startSourceIn: mediaClip.sourceIn,
    startSourceOut: mediaClip.sourceOut,
    currentTimelineIn: hit.clip.timelineIn,
    currentTimelineOut: hit.clip.timelineOut,
    duration: hit.clip.timelineOut - hit.clip.timelineIn,
  });
  if (canvasRef.current) canvasRef.current.style.cursor = hit.edge === 'left' ? 'w-resize' : 'e-resize';
  return;
}
```

- [ ] **Step 3: Update trim preview**

In `handleMouseMove`, before move handling:

```ts
if (interaction?.mode === 'trim-left' || interaction?.mode === 'trim-right') {
  const deltaTime = (e.clientX - interaction.startMouseX) / zoom;
  const minDuration = 0.1;
  if (interaction.mode === 'trim-left') {
    let newIn = Math.max(0, interaction.startTimelineIn + deltaTime);
    newIn = Math.min(newIn, interaction.startTimelineOut - minDuration);
    if (snapEnabled) newIn = snapTime(newIn, collectSnapCandidates(tl, interaction.clipId, playhead));
    newIn = Math.min(newIn, interaction.startTimelineOut - minDuration);
    setInteraction({ ...interaction, currentTimelineIn: newIn });
  } else {
    let newOut = Math.max(interaction.startTimelineIn + minDuration, interaction.startTimelineOut + deltaTime);
    if (snapEnabled) newOut = snapTime(newOut, collectSnapCandidates(tl, interaction.clipId, playhead));
    newOut = Math.max(newOut, interaction.startTimelineIn + minDuration);
    setInteraction({ ...interaction, currentTimelineOut: newOut });
  }
  return;
}
```

- [ ] **Step 4: Commit trim on mouse up**

For `trim-left`:

```ts
const delta = interaction.currentTimelineIn - interaction.startTimelineIn;
const result = trimClip(tl, {
  clipId: interaction.clipId,
  mode: 'left',
  timelineIn: interaction.currentTimelineIn,
  sourceIn: Math.max(0, (interaction.startSourceIn ?? 0) + delta),
});
```

For `trim-right`:

```ts
const delta = interaction.currentTimelineOut - interaction.startTimelineOut;
const result = trimClip(tl, {
  clipId: interaction.clipId,
  mode: 'right',
  timelineOut: interaction.currentTimelineOut,
  sourceOut: Math.max((interaction.startSourceIn ?? 0) + 0.1, (interaction.startSourceOut ?? 0) + delta),
});
```

After either result:

```ts
useProjectStore.getState().applyPatch(result.patch);
useProjectStore.getState().saveProject();
```

- [ ] **Step 5: Update cursor hover**

When `findClipAtMouse` returns edge:

```ts
canvasRef.current.style.cursor =
  hit.edge === 'left' ? 'w-resize' :
  hit.edge === 'right' ? 'e-resize' :
  'grab';
```

- [ ] **Step 6: Run tests**

```powershell
cd app/frontend
npm run verify:timeline-phase1
npx tsc --noEmit
```

Expected: regression still fails until split/undo/redo are implemented; TypeScript passes.

- [ ] **Step 7: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: add timeline edge trimming"
```

---

## Task 6: Implement Split At Playhead

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: Import split operation**

Change import to:

```ts
import { clipAtTime, deleteClip, moveClip, splitClip, trimClip } from '@core/timeline-model';
```

- [ ] **Step 2: Add split handler**

Add:

```ts
const handleSplitSelected = useCallback(() => {
  const clipId = useTimelineStore.getState().selectedClipId;
  if (!clipId) return;
  const tl = useProjectStore.getState().getTimeline();
  if (!tl) return;
  try {
    const result = splitClip(tl, { clipId, time: useTimelineStore.getState().playhead });
    useProjectStore.getState().applyPatch(result.patch);
    useProjectStore.getState().saveProject();
  } catch (e) {
    console.error('Split clip failed', e);
  }
}, []);
```

- [ ] **Step 3: Add split toolbar button**

Add:

```tsx
<button className="btn" onClick={handleSplitSelected} disabled={!selectedClipId}>分割</button>
```

- [ ] **Step 4: Add keyboard shortcut**

Inside keyboard effect:

```ts
if ((event.key === 's' || event.key === 'S') && !event.ctrlKey && !event.metaKey) {
  event.preventDefault();
  handleSplitSelected();
  return;
}
```

Do not interfere with input fields.

- [ ] **Step 5: Run tests**

```powershell
cd app/frontend
npm run verify:timeline-phase1
npx tsc --noEmit
```

Expected: regression still fails until undo/redo are exposed; TypeScript passes.

- [ ] **Step 6: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: add timeline split at playhead"
```

---

## Task 7: Expose Undo And Redo In Timeline UI

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`
- Optional Modify: `app/frontend/src/store/projectStore.ts`

- [ ] **Step 1: Read undo state and actions**

In `TimelinePanel`:

```ts
const undoRedo = useProjectStore((s) => s.undoRedo);
const undoAction = useProjectStore((s) => s.undoAction);
const redoAction = useProjectStore((s) => s.redoAction);
const canUndoTimeline = (undoRedo?.undoStack.length ?? 0) > 0;
const canRedoTimeline = (undoRedo?.redoStack.length ?? 0) > 0;
```

- [ ] **Step 2: Add toolbar buttons**

Add:

```tsx
<button className="btn" onClick={undoAction} disabled={!canUndoTimeline}>撤销</button>
<button className="btn" onClick={redoAction} disabled={!canRedoTimeline}>重做</button>
```

- [ ] **Step 3: Add keyboard shortcuts**

Inside existing keyboard effect:

```ts
if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
  event.preventDefault();
  if (event.shiftKey) useProjectStore.getState().redoAction();
  else useProjectStore.getState().undoAction();
  return;
}
if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
  event.preventDefault();
  useProjectStore.getState().redoAction();
  return;
}
```

- [ ] **Step 4: Clear invalid selection after undo/redo**

After undo/redo keyboard calls, check if the selected clip still exists:

```ts
const selected = useTimelineStore.getState().selectedClipId;
const tlAfter = useProjectStore.getState().getTimeline();
const stillExists = !!tlAfter?.tracks.some((track) => track.clips.some((clip) => clip.id === selected));
if (!stillExists) useTimelineStore.getState().setSelectedClip(null);
```

- [ ] **Step 5: Run regression**

```powershell
cd app/frontend
npm run verify:timeline-phase1
```

Expected: pass with `timeline phase1 regression checks passed`.

- [ ] **Step 6: Run type check**

```powershell
cd app/frontend
npx tsc --noEmit
```

Expected: 0 errors.

- [ ] **Step 7: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: expose timeline undo redo controls"
```

---

## Task 8: Add Timeline Zoom Controls

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`
- Optional Modify: `app/frontend/src/App.css`

- [ ] **Step 1: Add zoom handlers**

Add:

```ts
const handleZoomOut = useCallback(() => setZoom(zoom - 10), [setZoom, zoom]);
const handleZoomIn = useCallback(() => setZoom(zoom + 10), [setZoom, zoom]);
const handleZoomReset = useCallback(() => setZoom(50), [setZoom]);
```

- [ ] **Step 2: Add toolbar controls**

Add:

```tsx
<button className="btn" onClick={handleZoomOut}>-</button>
<input
  className="input"
  type="range"
  min={10}
  max={500}
  step={10}
  value={zoom}
  onChange={(e) => setZoom(Number(e.target.value))}
  style={{ width: 120 }}
/>
<button className="btn" onClick={handleZoomIn}>+</button>
<button className="btn" onClick={handleZoomReset}>重置</button>
```

- [ ] **Step 3: Verify wheel zoom still works**

Manual check:
- Open a project with clips.
- Hold configured modifier from Settings → Timeline.
- Scroll on timeline.
- Confirm zoom changes but clip `timelineIn/sourceIn/sourceOut` do not change.

- [ ] **Step 4: Run checks**

```powershell
cd app/frontend
npm run verify:timeline-phase1
npx tsc --noEmit
```

Expected: both pass.

- [ ] **Step 5: Commit**

```powershell
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat: add timeline zoom controls"
```

---

## Task 9: Add Manual QA Record

**Files:**
- Create: `docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md`

- [ ] **Step 1: Create QA record**

Create:

```md
# V1.0.0-preview.2 Phase 1 Timeline Editing QA

**Scope**: drag move, edge trim, split, delete, undo/redo, zoom, basic snap.

## Automated Checks

| Check | Result | Notes |
|---|---|---|
| `npm run verify:timeline-phase1` | Pending | |
| `npx tsc --noEmit` | Pending | |
| `npx vite build` | Pending | |

## Manual Checks

| Scenario | Expected | Result |
|---|---|---|
| Single video clip drag move | `timelineIn/timelineOut` change, `sourceIn/sourceOut/mediaId` unchanged | Pending |
| Multi-material clip drag move | moved clip keeps original `mediaId` | Pending |
| Left trim | `timelineIn` and `sourceIn` move together | Pending |
| Right trim | `timelineOut` and `sourceOut` move together | Pending |
| Split at playhead | two clips preserve `mediaId`, source ranges are contiguous | Pending |
| Delete selected clip | clip removed and project marked dirty | Pending |
| Undo after delete | deleted clip returns | Pending |
| Redo after undo | clip removed again | Pending |
| Zoom controls | timeline scale changes only visually | Pending |
| FFmpeg MP4 export | exported file playable | Pending |

## Known Limitations

- Multi-select editing is not part of Phase 1.
- Ripple edit is not part of Phase 1.
- Subtitle text editing is not part of Phase 1.
```

- [ ] **Step 2: Commit**

```powershell
git add docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md
git commit -m "docs: add preview2 phase1 timeline QA checklist"
```

---

## Task 10: Final Verification

**Files:**
- Modify: `docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md`

- [ ] **Step 1: Run regression harness**

```powershell
cd app/frontend
npm run verify:timeline-phase1
```

Expected:

```text
timeline phase1 regression checks passed
```

- [ ] **Step 2: Run renderer TypeScript**

```powershell
cd app/frontend
npx tsc --noEmit
```

Expected: exit 0, no TypeScript errors.

- [ ] **Step 3: Run production build**

```powershell
cd app/frontend
npx vite build
```

Expected: build success. Existing Vite dynamic import warning is acceptable if unchanged.

- [ ] **Step 4: Manual smoke test**

Manual test in app:
- Open demo project or import one real video.
- Add at least two clips to timeline.
- Move first clip to a new position.
- Trim left edge and right edge.
- Split at playhead.
- Delete selected clip.
- Undo each operation.
- Redo one operation.
- Zoom in/out.
- Export MP4 with FFmpeg.

- [ ] **Step 5: Update QA record results**

Update `docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md` automated and manual result tables from `Pending` to actual result.

- [ ] **Step 6: Commit final verification record**

```powershell
git add docs/qa/v1.0.0-preview.2-phase1-timeline-editing.md
git commit -m "docs: record preview2 phase1 timeline verification"
```

---

## Self-Review

### Spec Coverage
- Clip drag move: Task 4.
- Clip left/right trim: Task 5.
- Clip split: Task 6.
- Clip delete: Task 3.
- Undo/redo: Task 7.
- Timeline zoom: Task 8.
- Basic snap: Task 4 and Task 5.
- Validation commands: Task 10.
- FFmpeg export non-regression: Task 10 manual smoke test.

### Scope Check
- This plan covers only Phase 1. Subtitle editing, audio capability, AI rough cut, and preview polish are intentionally deferred to separate plans.

### Risk Notes
- `TimelinePanel.tsx` is already large. If implementation becomes hard to keep clear, create `timelineGeometry.ts` and `timelineSnap.ts` during Task 2 or Task 4.
- Existing `splitClip()` assumes media clips. If selected clip is subtitle, UI should catch and show console warning or disabled button rather than changing core model in Phase 1.
- Existing project save is async but not awaited in several UI paths. Keep current pattern unless a real race appears during testing.

