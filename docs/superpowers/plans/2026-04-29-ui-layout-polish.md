# UI Layout Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve the selected UI layout areas without changing editor business logic or AI test command behavior.

**Architecture:** Use static verification first, then make scoped React/CSS changes. Keep the main workspace, dialogs, timeline, and AI test HTTP interface as existing modules with clearer layout classes and reusable visual patterns.

**Tech Stack:** React 18, TypeScript, Electron main HTTP server, CSS in `App.css`, Node static verification scripts.

---

### Task 1: Static UI Layout Verification

**Files:**
- Create: `app/frontend/scripts/verify-ui-layout-polish.mjs`
- Modify: `app/frontend/package.json`

- [ ] Add a verification script that checks for the new layout structure:
  - workspace uses named columns and responsive constraints
  - preview footer is sticky/fixed inside the player shell
  - timeline has a dedicated marker lane
  - template, scene, and style dialogs use a shared workflow dialog layout
  - AI test HTTP server exposes a test bench HTML page
  - shared empty/loading/error state classes exist

- [ ] Run `npm.cmd run verify:ui-layout-polish` and confirm it fails before implementation.

### Task 2: AI Test Bench HTML

**Files:**
- Modify: `app/frontend/electron/ai-test/aiTestHttpServer.ts`

- [ ] Add `GET /ai-test` and `GET /ai-test/` routes that return a compact localhost-only HTML test bench.
- [ ] Layout the HTML as top summary strip plus three columns: tool list, command composer, result/log panel.
- [ ] Keep all existing JSON routes and `AI_TEST_API_ENABLED` gating unchanged.

### Task 3: Workspace And Preview Layout

**Files:**
- Modify: `app/frontend/src/pages/MainWorkspace.tsx`
- Modify: `app/frontend/src/components/PreviewPanel.tsx`
- Modify: `app/frontend/src/App.css`

- [ ] Name the workspace columns for media/text, preview, and AI.
- [ ] Make the preview column dominant with `minmax()` constraints.
- [ ] Keep the preview controls pinned inside the player shell.
- [ ] Reduce visual nesting by flattening panel shadows and using tighter panel radii.

### Task 4: Timeline Marker Lane

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`
- Modify: `app/frontend/src/App.css`

- [ ] Split timeline ruler height into marker lane plus ruler lane.
- [ ] Draw a visible marker lane label and marker line.
- [ ] Keep marker click behavior unchanged: click ruler lane to add, click diamond to remove.
- [ ] Add CSS classes for marker overlays and the empty timeline state.

### Task 5: Workflow Dialog Layout

**Files:**
- Modify: `app/frontend/src/components/TemplateSelector.tsx`
- Modify: `app/frontend/src/components/SceneDetectionDialog.tsx`
- Modify: `app/frontend/src/components/StyleTransferDialog.tsx`
- Modify: `app/frontend/src/App.css`

- [ ] Replace heavy inline dark-card modal styling with the existing modal surface plus `workflow-dialog` classes.
- [ ] Use the same two-column pattern: left configuration/actions, right result/summary.
- [ ] Use shared state blocks for empty, loading, and error states.

### Task 6: Verification

**Files:**
- No new production files unless required by the previous tasks.

- [ ] Run `npm.cmd run verify:ui-layout-polish`.
- [ ] Run `npm.cmd run verify:ai-test-interface`.
- [ ] Run `npm.cmd run build:renderer`.
- [ ] Run `npm.cmd run build:electron`.
- [ ] Run the AI test feature checklist through the existing command path with `AI_TEST_API_ENABLED=true`.
