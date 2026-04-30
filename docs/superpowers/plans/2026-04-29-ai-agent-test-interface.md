# AI Agent Test Interface Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the ad-hoc AI debug relay with a gated, deterministic AI Agent Test Interface that can reset an isolated workspace, create demo projects, return diagnostics, produce dry-run export data, and run structured regression suites.

**Architecture:** Keep the existing `app/core/agent-tools` registry as the UI-facing tool layer, but move automated testing into focused Electron-side modules under `app/frontend/electron/ai-test` so `build:electron` typechecks the interface. `main.ts` will expose IPC and localhost HTTP endpoints that call one service layer instead of blindly forwarding arbitrary tool calls to the renderer.

**Tech Stack:** Electron main process, TypeScript, Node `fs/path/os/crypto/http`, existing AIEdit project/timeline/export model shapes, existing `compileJianyingDraft` compatibility behavior mirrored as a dry-run summary where direct imports would cross the Electron compiler root.

---

### File Structure

- Create: `app/frontend/electron/ai-test/aiTestTypes.ts` for command/result/report/snapshot types.
- Create: `app/frontend/electron/ai-test/testWorkspace.ts` for run IDs, workspace paths, safe reset, and path guards.
- Create: `app/frontend/electron/ai-test/testProjectFactory.ts` for deterministic demo project presets.
- Create: `app/frontend/electron/ai-test/aiTestAssertions.ts` for reusable timeline/export/log/dependency assertions.
- Create: `app/frontend/electron/ai-test/aiTestService.ts` for command execution and regression suites.
- Create: `app/frontend/electron/ai-test/aiTestRouter.ts` for `AI_TEST_API_ENABLED` gating and service singleton.
- Create: `app/frontend/electron/ai-test/aiTestHttpServer.ts` for localhost API routes.
- Create: `app/frontend/scripts/verify-ai-test-interface.mjs` for RED/GREEN regression checks.
- Modify: `app/frontend/electron/main.ts` to register `ai-test:execute`, `ai-test:snapshot`, and the gated HTTP server.
- Modify: `app/frontend/electron/preload.ts` only if renderer-facing IPC helpers are needed.
- Modify: `app/frontend/package.json` to add `verify:ai-test-interface`.

### Task 1: Failing Verification Script

- [ ] Add `app/frontend/scripts/verify-ai-test-interface.mjs` that statically verifies the new modules exist, the old `startAIDebugServer()` unconditional call is gone, `AI_TEST_API_ENABLED` is enforced, and commands include `diagnostics.snapshot`, `test.reset`, `project.createDemo`, `export.ffmpegDryRun`, `export.jianyingDryRun`, and `test.runRegression`.
- [ ] Run `npm.cmd run verify:ai-test-interface` from `app/frontend`.
- [ ] Expected RED: script fails because the new modules and package script do not exist yet.

### Task 2: Core Types And Workspace Safety

- [ ] Create `aiTestTypes.ts` with `AiTestCommand`, `AiTestResult`, `AiDiagnosticsSnapshot`, `AiTestAssertionResult`, and `AiTestReport`.
- [ ] Create `testWorkspace.ts` with `createRunId`, `getAiTestWorkspace`, `ensureAiTestWorkspace`, `assertInsideWorkspace`, `resetAiTestWorkspace`, and `redactLogLine`.
- [ ] Ensure path guarding resolves both workspace and target path before comparing, and only deletes inside the workspace.
- [ ] Run `npm.cmd run build:electron`; fix type errors before continuing.

### Task 3: Deterministic Test Service

- [ ] Create `testProjectFactory.ts` with `basic`, `subtitle-heavy`, `multi-clip`, `empty`, and `dependency-missing` presets.
- [ ] Create `aiTestAssertions.ts` for `logs.noSensitiveData`, `timeline.hasClips`, `timeline.noNonPositiveDuration`, `export.planGenerated`, and `dependencies.expectedMissing`.
- [ ] Create `aiTestService.ts` that stores isolated in-memory test state and supports all document V0.1 commands.
- [ ] Implement `transcribe.runMock` as deterministic word-level transcript generation from fixed segment text.
- [ ] Implement `timeline.compileFromSelection` by mapping selected word ranges to video and subtitle clips with positive durations.
- [ ] Implement FFmpeg and Jianying dry-runs as structured plans only; they must not execute FFmpeg or write real Jianying draft directories.

### Task 4: Gated Router, IPC, And HTTP

- [ ] Create `aiTestRouter.ts` so every command checks `process.env.AI_TEST_API_ENABLED === "true"` before execution.
- [ ] Create `aiTestHttpServer.ts` with `POST /ai-test/execute`, `GET /ai-test/snapshot`, `POST /ai-test/regression`, and `GET /ai-test/status`.
- [ ] Modify `main.ts` to register `ai-test:execute` and `ai-test:snapshot` IPC handlers and start the HTTP server only when dev/test mode is active.
- [ ] Keep legacy `/ai-debug` disabled unless the same environment gate passes; prefer `/ai-test/*` for new tests.

### Task 5: Green Verification And Builds

- [ ] Run `npm.cmd run verify:ai-test-interface` and confirm it passes.
- [ ] Run `npm.cmd run build:electron`.
- [ ] Run `npm.cmd run build:renderer` to catch frontend import regressions from existing agent-tool changes.
- [ ] If feasible, run a Node-level smoke call with `AI_TEST_API_ENABLED=true` against `executeAiTestCommand({ type: "test.runRegression", payload: { suite: "basic" } })`.

### Self-Review

- Coverage: The plan covers default-off safety, isolated workspace, structured commands/results, diagnostics, FFmpeg dry-run, Jianying dry-run, assertions, regression suite, IPC, and localhost API. It intentionally leaves full MCP server tools and Playwright UI tests as follow-up stages because the current task is to repair/test the existing debug interface.
- Placeholder scan: No task depends on unspecified files; follow-up stages are explicitly out of current scope.
- Type consistency: All command names match the uploaded document.
