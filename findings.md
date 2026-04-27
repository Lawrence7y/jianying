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
