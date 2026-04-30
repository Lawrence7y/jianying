# Findings & Decisions

## Requirements
- Review AIEdit v1.0.0-preview.1 as senior code reviewer, product usability advisor, and QA reviewer.
- Inspect required docs and core code paths.
- Identify code, UX, security, and documentation risks with P0/P1/P2/P3 priority.
- Fix only obvious, narrow, high-value issues; do not add large features or rewrite architecture.
- Verify with frontend TypeScript, Electron TypeScript, and Vite build.

## Research Findings
- Phase 5 Preview UX context: `AiSettingsPage` currently stores LLM configuration and uses a page-inline `type="password"` API key input. This avoids plain text display, but the approved Phase 5 goal asks for a password popup/modal so API key editing is more deliberate and less visually persistent.
- `IntegrationSettingsPage` currently uses `prompt('请输入新的 API Key:')` for API key changes. This is a low-polish browser prompt and should be replaced by the same small password dialog pattern if Phase 5 proceeds.
- `ExportCenter` already sets `exportStatus='failed'` and keeps `statusText`, and it shows a failed-state block later in the component. Phase 5 should improve the recovery copy and make "复制日志 / 导出诊断包 / 去集成设置" more discoverable rather than rewriting export logic.
- `AiSettingsPage` still shows controls like "自动粗剪" and "高光识别灵敏度" as stored settings, which can overpromise after Phase 4 intentionally implemented safe rough-cut planning rather than automatic highlight scoring. Phase 5 should clarify this copy or mark it as preview-only/non-automatic.
- `MainWorkspace` uses a fixed 4-column grid (`240px 1fr 280px 280px`) and timeline height (`200px`). This is usable on desktop but likely cramped on smaller windows. Phase 5 can add CSS breakpoints without changing the React layout.
- Phase 4 AI rough-cut context: existing AI command system already has planner/provider separation, PlanPreview confirmation UI, executor-side validation, snapshot rollback, and rule-based fallback.
- `commandTypes.ts` already defines rough-cut-shaped command types such as `remove_filler_words`, `extract_highlights`, `generate_title`, and `generate_cover_copy`, but `commandExecutor.ts` only implements a narrower set. Phase 4 should avoid silently enabling unsupported command types unless validator, preview, executor, and undo coverage are added together.
- `llmPromptBuilder.ts` intentionally limits LLM output to six command types. This is a useful safety boundary; Phase 4 should either keep LLM output on existing safe commands or explicitly update prompt/schema/validator together.
- `AIChatPanel.tsx` currently labels `自动剪辑` as unsupported. Phase 4 can update this only after rough-cut plan generation is safely implemented behind confirmation.
- `AiPlanPreview.tsx` summarizes create/delete/trim/export plans, but does not yet explain "rough cut" intent, keyword/topic criteria, filler-word candidates, or generated title text. Any Phase 4 plan should improve preview clarity before execution.
- `aiCommandStore.ts` constructs the executor callbacks positionally. The Phase 4 design must include a regression check around AI export/edit callback wiring because positional callback mistakes can make plans look valid while executing the wrong callback.
- Existing rule-based keyword selection uses transcript segment text and returns `create_clip_from_transcript` plans. This is the safest base for Phase 4 rough-cut: improve segment selection and timeline creation through existing command types rather than adding direct timeline mutation.
- Phase 3 audio context: `MediaAsset` already supports `type: 'audio'`, `sampleRate`, and `channels`; import UI recognizes `mp3`, `wav`, `aac`, `flac`, and `ogg` as audio.
- Timeline model already has `track_audio_main`, `track_bgm`, `Track.muted`, and optional `MediaClip.volume`, but current UI does not expose adding audio assets to audio/BGM tracks or editing volume/mute.
- Demo project already contains an audio clip on `track_audio_main`, so audio clips are project-file compatible today.
- `exportService.compilePlan()` already collects `audioSegments` from audio and BGM tracks, but the segment shape currently lacks `volume` and track mute filtering. It also includes audio tracks in multi-media counting because `getTimelineMediaClips()` includes all non-subtitle clips.
- Backend `app/backend/services/ffmpeg_service.py` uses `plan.segments` as the only export input. For MP4/MOV it does not currently mix `plan.audioSegments` into video output; for MP3/WAV the frontend sets `segments` to audio segments so audio-only export can work.
- Existing backend FFmpeg path is concat-oriented, not timeline mix-oriented. Making BGM/voiceover audible in MP4 requires a careful, narrow backend enhancement; otherwise UI would imply behavior that export does not provide.
- Existing `app/exporters/ffmpeg-exporter/*` compiler code also separates `audioSegments` but does not include `volume` or muted-track semantics.
- Phase 2 subtitle context: `SubtitleClip` already exists in `app/core/timeline-model/types.ts` with `text`, `transcriptSegmentIds`, and optional `style`; default tracks already include `track_subtitle_main`.
- Current `createClip()` can create subtitle clips, but subtitle duration is set through a confusing `sourceOut` fallback (`timelineOut = input.sourceOut`). This works as a hack for `timelineStore.addClipFromTranscript()`, but it is easy to misuse and should be wrapped or clarified rather than broad-rewriting the model.
- `timelineStore.addClipFromTranscript()` already creates a video clip and a subtitle clip from transcript text. Subtitle text is stored on the timeline clip, which supports the requirement that edits do not mutate the original transcript.
- Current TextPanel selection flow uses `addClipsFromSegments()` from `app/core/timeline-model/multiMediaOperations.ts`, not `timelineStore.addClipFromTranscript()`. Phase 2 transcript-to-subtitle behavior should therefore be implemented/verified in the multi-segment path.
- `TimelinePanel` already renders subtitle clips on canvas and shows subtitle text in clip labels/tooltips, but it has no UI for editing subtitle text. Existing split/trim only applies to media clips; move/delete work for any clip through timeline operations.
- `ExportCenter` already has `includeSubtitles` state for Jianying/debug exports. Video/audio FFmpeg export UI does not expose subtitle inclusion; `exportService` currently skips subtitle clips for real media export.
- `addClipsFromSegments()` exposes `createSubtitleClips?: boolean` but ignores it and returns only `MediaClip[]`; this is the likely core Phase 2 bug/implementation gap.
- `validateTimeline()` already checks empty subtitle text and same-track overlap, so generated subtitle clips must avoid overlap when merged/added.
- FFmpeg `exportService` explicitly skips subtitle clips. For preview.2, the safest export behavior is UI copy that clearly says MP4 subtitle burn-in is not yet supported, while Jianying/debug export can include timeline subtitle clips.
- `compileJianyingDraft()` maps subtitle clips to text materials/segments when `includeSubtitles` is true, and `generateJyProjectScript()` emits `project.add_text_simple(...)`. This means subtitle edits stored on timeline clips can flow to Jianying without direct `draft_content.json` writes.
- AI command schema includes `generate_subtitles`, but executor does not implement it and `IMPLEMENTED_TYPES` excludes it. Phase 2 should not silently enable AI subtitle generation unless it stays inside PlanDiff/Confirm/Undo and validator coverage; safer to keep it backlog for this phase.
- `rg.exe` is still blocked with `Access denied` in this environment, so source search should use PowerShell `Select-String` fallback.
- Documentation states Lite package does not bundle Python, FFmpeg, Whisper models, Jianying, or LLM API key; this is clearly covered in README and release notes.
- `docs/user/export-guide.md` documents MP4/MP3/WAV and剪映草稿 flows, but says export completion opens the output folder while quick-start says "文件夹"; this should be checked against UI/code.
- `docs/user/jianying-skill-guide.md` has a potential mismatch: it says exporting a剪映草稿 creates a `.aiedit-jianying-debug` debug package, while the product description says real Skill/JyProject export creates a real剪映 5.9 draft and debug package is a separate fallback/export mode.
- `docs/qa/v0.9-release-candidate-checklist.md` still says version should be `0.9.0`, which conflicts with the current `1.0.0-preview.1` package and release notes.
- `docs/qa/v1.0.0-preview.1-smoke-test.md` records 8 first-run/manual checks as not run; these are important residual preview risks, especially no-dependency degraded startup and portable exe double-click startup.
- Chinese docs read correctly as UTF-8; default Windows PowerShell output can mojibake if not using `-Encoding UTF8`, but this is likely a console display issue rather than file corruption.
- Confirmed diagnostic exporter root cause: API/secret keys were sanitized by key name, but local paths inside settings, dependency-check messages, task logs, command traces, and copied logs were not consistently sanitized. Added a small recursive text/path sanitization fix and verified with a one-off failing-then-passing Node test.
- Integration settings UI stores `pythonEnvPath`, but dependency checks and Jianying Skill export mostly read the top-level `pythonPath`; this can make a user-selected Python executable appear saved while detection/export still uses `python`.
- ExportCenter catches FFmpeg export errors but does not set `exportStatus='failed'` or surface the error text, so the existing "复制日志" UI is unlikely to appear after a failed video/audio export.
- FirstLaunchWizard selected cache directory is not persisted when continuing; `firstLaunchVersion` is still saved as `0.3.1`, which is stale metadata for v1.0 preview.
- LLM connection test IPC returns `success`, but IntegrationSettingsPage and FirstLaunchWizard checked `ok`, causing successful LLM connectivity to display as failure.
- New projects persisted `appVersion: '0.3.1'`, and FirstLaunchWizard persisted `firstLaunchVersion: '0.3.1'`; both are stale for v1.0.0-preview.1.
- Export failure handling did not set `exportStatus='failed'`, so the existing "复制日志" recovery UI could remain hidden after FFmpeg export failures.
- AI Command Jianying export had a separate hardcoded Skill root and Python path from ExportCenter; this made settings-page path configuration ineffective for the AI quick command path.

## Technical Decisions
| Decision | Rationale |
|----------|-----------|
| Keep review evidence in this file | The task spans many files and decisions; persistent notes prevent losing context |

## Issues Encountered
| Issue | Resolution |
|-------|------------|
| Initial diagnostic redaction test passed unexpectedly | Corrected assertion to check JSON-escaped Windows paths, then reproduced the leak |
| `rg.exe` failed with Access denied in this environment | Used PowerShell `Get-ChildItem` + `Select-String` fallback for code search |
| `rg.exe` failed again during Phase 2 context discovery | Continue using PowerShell `Get-ChildItem` + `Select-String` fallback |

## Resources
- README.md
- docs/release-notes/v1.0.0-preview.1.md
- docs/user/quick-start.md
- docs/user/dependency-setup.md
- docs/user/export-guide.md
- docs/user/jianying-skill-guide.md
- docs/user/troubleshooting.md
- docs/qa/v1.0.0-preview.1-smoke-test.md
- docs/qa/v0.9-release-candidate-checklist.md

## Visual/Browser Findings
- Not applicable so far.

## Post-review Fix Findings
- AI Command undo fix: success path now leaves the pre-execution snapshot in place; failure rollback still clears it after rollback, and manual undo clears it after use.
- MP4/MOV audio fix: backend now keeps the concat-oriented video export path, then only when `audioSegments` exist runs a second FFmpeg pass with `filter_complex`, `atrim`, `volume`, `adelay`, and `amix` to mix added audio/BGM at timeline positions.
- API key status fix: AI settings no longer derives stored-key state from the redacted `apiKey` field; it reads `hasApiKey` returned by Electron main.
- Global time ordering fix: `order='time'` now sorts all selected segments globally by start/end/media/segment instead of sorting inside media groups only.

## Five Phase Regression Review Findings
- Fresh full regression verification passed for Phase 1-5 scripts, core build, renderer/electron TypeScript, and Vite build.
- P1: AI Command success path saves the before snapshot at `aiCommandStore.ts:120`, but then overwrites it with the after timeline at `aiCommandStore.ts:232`; `undoLast()` restores the stored snapshot, so the AI panel's "撤销最近一次操作" can restore the already-mutated timeline instead of rolling back.
- P1: Phase 3 audio track/BGM export is only compiled into `plan.audioSegments`; backend MP4/MOV export in `ffmpeg_service.py` iterates only `plan.segments` and never reads `audioSegments`, so added audio/BGM tracks are not actually mixed into MP4 output.
- P2: AI settings status uses `s.llm.apiKey` after `settings:load` intentionally masks that value to an empty string. This preserves security but makes the AI settings page show "未设置" even when an API key exists.
- P2: `addClipsFromSegments(order: 'time')` sorts within each media group but preserves media group insertion order, so "按时序" is not a true global chronological order across materials.

## 2026-04-28 Current Review Findings
- Existing review artifacts indicate the product target is AIEdit `v1.0.0-preview.1`, an Electron-based AI editing workbench with FFmpeg export and Jianying draft export.
- This session is review-only. Prior QA notes are useful leads, but final conclusions should separate historically reported issues from issues re-confirmed in current source or runtime checks.
- Planning files already exist in repo root, so this session continues the existing file-based review trail instead of creating a new one.
- Current verification status: `verify:timeline-phase1`, `verify:timeline-operations`, `verify:timeline-edit-math`, `verify:subtitles-phase2`, `verify:audio-phase3`, `verify:ai-phase4`, `verify:preview-sequential-playback`, `build:renderer`, and `build:electron` all pass; `verify:preview-ux-phase5` fails because `ExportCenter.tsx` does not include the expected failed-export recovery copy/actions.
- `ExportCenter` still exposes a "批量导出" target, but the footer hides the primary start button when `exportTarget === 'batch'`, making the feature effectively unreachable from the UI.
- `FirstLaunchWizard` still uses `prompt()` for API key collection, while settings pages already use `ApiKeyDialog`; this is a live UX inconsistency and weaker-than-current interaction path.
- AI settings such as `autoRoughCut`, `highlightSensitivity`, `summaryLength`, `fillerRemoval`, and related toggles are referenced in the settings page and settings store, but current code search did not find them driving planner/executor behavior elsewhere.
- Integration settings fields for proxy/network config exist in the settings UI and store, but current code search only shows them in storage and dependency-check plumbing, not in the real LLM/export request paths.
- LLM configuration currently has split sources of truth: `AiSettingsPage` saves top-level `settings.llm`, while `IntegrationSettingsPage`, `FirstLaunchWizard`, and `AIChatPanel` still read/write/display `integration.llmBaseUrl` / `integration.llmModel`. Electron main request handlers use top-level `settings.llm`, so the wizard/integration-side values can mislead users without affecting real LLM calls.
- Repair outcome: added a shared `llmSettings` helper so wizard, integration settings, AI settings, and runtime `settings.llm` stay synchronized instead of drifting across multiple storage paths.
- Repair outcome: replaced the wizard `prompt()` API-key flow with the existing modal dialog pattern and aligned LLM settings before test/save/finish actions.
- Repair outcome: restored batch export reachability by keeping the primary export action visible and expanded failed-export recovery with copy-error, export-diagnostics, and go-to-settings actions.
- Repair outcome: changed AI "batch transcribe" from a broken executable plan into a clarification response that directs the user to the real batch-transcribe entry point.
- Repair outcome: marked shortcut rows by real implementation coverage and clarified that several AI preference toggles are preview-only stored preferences today.
- Repair verification: `verify:preview-ux-phase5`, `verify:ai-phase4`, `build:renderer`, and `build:electron` all pass in this repair session.
- Additional runtime finding: after enabling backend startup in dev mode, the backend still failed because `backendStarter.ts` pointed to `D:\360Downloads\jianying\backend\main.py`; the real dev path in this checkout is `D:\360Downloads\jianying\app\backend\main.py`.
- Additional repair outcome: dev-mode Electron now resolves the saved Python path before startup, starts the backend in both packaged and dev runs, and the backend starter now points to `app/backend/main.py`.
- Additional runtime verification: after restart, `http://127.0.0.1:8910/health` returned `{\"status\":\"ok\",\"version\":\"0.3.1\"}` and the Electron window launched successfully.
- LLM-mode media visibility is limited to text context assembled in the renderer: imported media contributes `id/name/type/duration`, transcript context contributes counts plus only the first few transcript snippets, and timeline contributes clip counts/duration.
- The LLM request body itself only sends `systemPrompt` and a text `userPrompt` string to `/chat/completions`; no raw video, no keyframes, no audio bytes, and no local file paths are uploaded to the model in the current code path.
- Product/implementation decision finding: current text-only context is not enough to guarantee strong handling of colloquial, visual-heavy prompts such as dance style, shot rhythm, pose, costume, or scene mood.
- Provider constraint finding: official OpenAI Chat Completions docs support text plus image inputs, but official MiniMax OpenAI-compatible chat docs state that image/audio inputs are not currently supported on that endpoint. Any "AI sees uploaded video" feature therefore needs either a vision-capable provider path or a separate frame-understanding stage before the text planner.
- Shortcut settings overstate coverage: the settings page lists many commands as "已绑定", but `AppShell.tsx` only handles a subset (`split`, `delete`, `export`, `settings`, `undo`, `redo`, plus hardcoded space/arrow behavior).
- AI rule planner's "批量转写" path currently emits a `create_clip_from_transcript` command with empty `transcriptSegmentIds`, which the executor rejects as "无选中文本片段"; this makes that AI instruction path non-functional.
- Design decision: the approved direction is a multi-provider visual-input architecture with a separate visual summarizer layer, OpenAI vision as the first provider implementation, and the existing text planner retained as the downstream safe command planner.
- Design boundary: V1 should sample keyframes locally, generate structured visual summaries, inject them into `PlannerContext.visualSummaries`, cache by media fingerprint/provider/model, and fall back to the current text-only path whenever visual summarization is unavailable or fails.

## 2026-04-29 OpenSpec Install Findings
- Official README quick start requires Node.js `20.19.0+`, then installs with `npm install -g @fission-ai/openspec@latest`.
- `docs/supported-tools.md` confirms Codex is supported. `openspec init --tools codex` installs project skills under `.codex/skills/openspec-*` and global prompt files under `$CODEX_HOME/prompts` or `~/.codex/prompts`.
- Local environment already has Node `v24.14.1`, npm `11.11.0`, and `@fission-ai/openspec@1.3.1`; `npm view @fission-ai/openspec version` also returns `1.3.1`, so the global package is already current.
- This repo already contains an `openspec/` directory with `changes/`, `changes/archive/`, and `specs/`, but it does not currently have a project `.codex/` directory and the global Codex prompts directory does not yet exist.
- Installation goal for this session is therefore not a fresh npm install, but completing the missing Codex integration for the current repo.
- Running `openspec init --tools codex --profile core` completed successfully and generated 4 project skills plus 4 global Codex prompt files.
- Verified generated files exist at `.codex/skills/openspec-{propose,explore,apply-change,archive-change}/SKILL.md` and `C:\Users\26707\.codex\prompts\opsx-{propose,explore,apply,archive}.md`.
- `openspec config list` still reports global profile `custom` with the same four workflows (`propose`, `explore`, `apply`, `archive`). The init command succeeded with that effective workflow set; no further config change was required for installation.

## 2026-04-29 AI Agent Test Interface Findings
- Required always-on `execution-memory-engine-skills` could not be loaded because no matching skill appears in the current skill list and no local `SKILL.md` match was found under `.codex`, `.agents`, or the repo. This is a workflow gap to report, not an implementation blocker for the code task.
- The uploaded implementation document asks for an internal AIEdit Agent Test Interface: dev/test-only, disabled by default through `AI_TEST_API_ENABLED`, isolated to `AI_TEST_WORKSPACE`, structured `AiTestCommand`/`AiTestResult`, diagnostics snapshots, FFmpeg/Jianying dry-runs, assertions, and basic/jianying/dependency regression suites.
- Current repository already has an AI agent tool layer under `app/core/agent-tools` with a registry, bridge, security middleware, and many MCP-style tools. Recent untracked/modified files add scene/style/template/timeline-marker tools.
- Current Electron `main.ts` also starts an AI Debug HTTP server on `127.0.0.1:8911` with `POST /ai-debug` and `GET /ai-debug/status`. It forwards arbitrary `tool` calls to the renderer via `ai-debug:execute` and waits for `ai-debug:result`.
- The existing debug HTTP server is not aligned with the uploaded document: it starts unconditionally, has no `AI_TEST_API_ENABLED` gate, no token check, no structured regression commands, no isolated test workspace, and relies on renderer state/tool handlers instead of a backend test service.
- The safest modification path is to keep the existing `agent-tools` registry for UI-facing tool execution, but replace or wrap the ad-hoc `8911 /ai-debug` server with a document-shaped `ai-test` service/router layer that handles test reset, demo project, diagnostics, dry-run, and regression deterministically.
- Repair outcome: added `app/frontend/electron/ai-test/*` as the gated test-interface layer because Electron's local `tsconfig` compiles only the `electron` folder. This preserves the uploaded document's functional boundary while staying inside the current build graph.
- Repair outcome: removed the unconditional `/ai-debug` relay and renderer-side `ai-debug:execute` listener. New entry points are `ai-test:execute`, `ai-test:snapshot`, and localhost routes `/ai-test/execute`, `/ai-test/snapshot`, `/ai-test/regression`, `/ai-test/status`.
- Repair outcome: implemented isolated workspace reset, deterministic demo project creation, whitelisted mock asset import, mock word-level transcription, word selection, timeline compilation, FFmpeg dry-run, Jianying dry-run model generation, dependency simulation, diagnostics snapshots, and basic/jianying/dependencies regression suites.
- Verification outcome: new RED/GREEN check `npm.cmd run verify:ai-test-interface` failed before implementation on missing modules, then passed after implementation. `AI_TEST_API_ENABLED=false` smoke rejected calls, `AI_TEST_API_ENABLED=true` basic/all regression smoke calls passed, `build:electron`, `build:renderer`, `verify:ai-phase4`, `verify:preview-ux-phase5`, and `npx.cmd tsc -p electron/tsconfig.json --noEmit` passed.
- Batch checklist outcome: added and ran `test.runFeatureChecklist` through `executeAiTestCommand` with `AI_TEST_API_ENABLED=true`. Result: 15/17 pass, 2 fail.
- Batch checklist failures: `template.apply` is defined/registered/category-correct but still contains `TODO: 实际应用到项目配置`, so it does not mutate project state; `style.transfer` is defined/registered/category-correct but still contains `TODO: 实际应用风格到当前项目`, so it only analyzes/prepares and does not apply style changes.
- Batch checklist warnings: feature 7 风格模仿剪辑 has backend/frontend analysis wiring, but actual apply behavior is still TODO. UI-visible behaviors such as thumbnail rendering, console listener warnings, ruler clicks, export Toast display, and modal interactions still need manual or browser-level verification because the AI test interface verifies source/tool wiring rather than pixels or real clicks.
- Repair outcome for failed checklist items: `template.apply` now writes template width/height/fps/name/export defaults into the current project, updates the timeline dimensions/fps, records a `template_apply` AI analysis result, selects the template, and marks the project dirty. `style.transfer` now writes a `style_transfer` AI analysis result and applies style-transfer metadata to non-subtitle clips; the Style Transfer dialog's Apply button now performs the same project-state mutation.
- Post-repair checklist outcome: `test.runFeatureChecklist` through `executeAiTestCommand` with `AI_TEST_API_ENABLED=true` returned `17 passed, 0 failed, 0 warnings`.

## 2026-04-30 Startup Mode Findings
- Runtime root cause: setting `NODE_ENV=development` made Electron load `http://localhost:5173`, but the project's `npm run dev` path is a build-then-Electron launch and does not start Vite. This produced a white Electron shell with menus but no renderer content.
- Repair decision: keep `NODE_ENV=development/test` useful for backend/test-interface behavior, but stop using it as the sole signal for renderer hot mode. Renderer hot mode now requires `--dev`, `VITE_DEV_SERVER_URL`, or `ELECTRON_RENDERER_URL`.
- Repair outcome: normal `npm run dev` delegates to `start:built`, `dev:electron` explicitly passes `--dev`, and Electron falls back to the built renderer when a requested dev server fails to load.
- Runtime verification: with `NODE_ENV=development` and no Vite dev server, Electron loaded the built welcome page, backend health returned ok on `127.0.0.1:8910`, and the AI test status endpoint returned enabled on `127.0.0.1:8911`.
