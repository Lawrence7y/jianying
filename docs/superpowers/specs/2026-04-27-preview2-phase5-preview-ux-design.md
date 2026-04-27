# AIEdit v1.0.0-preview.2 Phase 5 Preview UX Fixes Design

## Goal

Make the current preview build easier and safer for external users to try, without adding major editing features or changing the core architecture.

Phase 5 focuses on:

- clearer API key handling,
- better export-failure recovery,
- less misleading AI settings copy,
- small-window layout resilience,
- documentation and feedback-template alignment.

This phase is a final usability pass, not a feature expansion.

## Approved Approach

Use the conservative approach: small UI and copy improvements with lightweight regression checks.

Do not rewrite panels, settings storage, export pipelines, diagnostic exporter, project files, or AI command execution. Where possible, reuse existing Electron IPC, settings store, task logs, diagnostic export, and CSS layout structure.

## In Scope

### 1. API Key Password Dialog

Replace persistent page-level API key editing with a deliberate password dialog pattern.

Behavior:

- AI settings and Integration settings show masked API key status only.
- Editing opens a small modal/dialog with `type="password"`.
- The dialog explains that the key is stored by Electron main process settings and is not written to project files.
- Save calls the existing `electronAPI.saveApiKey()` or existing settings IPC path.
- Cancel clears local input state.
- No API key is placed into Zustand project state, project file, diagnostics, or renderer-visible global state.

This is a UX hardening step. It does not introduce a new credential manager.

### 2. Export Failure Recovery

Improve the existing failed export state so external users know what happened and what to do next.

Behavior:

- Failure copy should explain:
  - what happened: export did not complete,
  - why it might happen: missing dependency/path/media/encoder,
  - how to recover: copy error, open Integration settings, export diagnostic package.
- Keep the existing export logic and task store.
- Add only small UI affordances around existing state:
  - copy error/log text,
  - export diagnostic package shortcut if Electron API is available,
  - go to Integration settings shortcut.

Do not rewrite FFmpeg exporter or task logging.

### 3. AI Settings Copy Alignment

The UI should not imply preview.2 has fully automatic highlight scoring or unconfirmed auto edits.

Behavior:

- Rename or annotate controls that sound automatic:
  - "自动粗剪" becomes "粗剪计划辅助" or similar.
  - "高光识别灵敏度" becomes clearly preview-only or disabled/placeholder copy.
  - "AI 结果确认模式" should not offer "从不确认" as a normal safe option unless it is clearly disabled/unavailable.
- Add a short safety note:
  - AI only generates plans.
  - Timeline edits require confirmation.
  - No API key is needed for rule-based rough-cut commands.

Do not remove the rule-based planner fallback.

### 4. Small-Window Workspace Resilience

Improve layout at smaller desktop window sizes using CSS only.

Behavior:

- Preserve existing React layout and panel order.
- Add CSS breakpoints so the 4-panel grid becomes less cramped:
  - medium width: reduce fixed columns and allow text/AI panels to wrap or stack,
  - small width: panels stack into a scrollable workspace area while timeline remains reachable.
- Keep desktop layout unchanged for normal wide screens.

Do not redesign the workspace or introduce a new responsive framework.

### 5. Documentation and Feedback Alignment

Update docs to match preview.2 behavior and Phase 5 UX copy.

Targets:

- `docs/user/troubleshooting.md`
- `docs/user/quick-start.md` if needed
- `docs/release-notes/v1.0.0-preview.1.md` or a preview.2 note if one exists
- feedback template if present
- Phase 5 QA record

Docs should clearly state:

- Lite package does not bundle FFmpeg/Python/Whisper/Jianying/API key.
- First launch should go to Settings -> Integration -> one-click detection.
- Export problems should be reported with diagnostic package.
- Users should not include API keys in feedback.

## Out of Scope

- No new editor features.
- No automatic installer.
- No cloud account.
- No plugin marketplace.
- No Project File rewrite.
- No Timeline Model rewrite.
- No FFmpeg exporter rewrite.
- No new diagnostic package architecture.
- No LLM direct execution.
- No bypassing validator/PlanDiff/user confirmation.
- No allowing demo/mock media real export.

## Component Design

### API Key Dialog

Implement a small reusable component only if it keeps code smaller and clearer. Otherwise, local component state in AI/Integration settings is acceptable.

Minimum dialog fields:

- title,
- password input,
- optional masked current key text,
- save button,
- cancel button,
- short safety note.

Dialog state must clear the entered key after save/cancel.

### Export Failure Block

Keep it inside `ExportCenter` near the existing failed status block.

Recommended actions:

- "复制错误信息"
- "导出诊断包"
- "打开集成设置"

If a supporting Electron API is unavailable, disable or hide that action rather than throwing.

### AI Settings Safety Copy

Make preview limitations visible near the LLM/planner controls:

- Rule mode works without API key.
- LLM mode requires API key.
- All timeline changes require confirmation.

Do not suggest automatic high-light deletion or automatic execution.

### Responsive CSS

Add focused `@media` rules in `App.css`:

- At medium widths, reduce fixed column pressure.
- At small widths, allow workspace scrolling and stack panels.

This is a CSS-only resilience patch.

## Data and Security

- API key input remains transient React local state.
- API key persistence continues through Electron IPC.
- Renderer may display only `hasApiKey` and masked status.
- Diagnostic package redaction behavior remains unchanged.
- No project-file schema changes.

## Testing Plan

Add lightweight source-level or behavior regression checks:

- API key UI no longer uses browser `prompt()`.
- API key visible fields are password inputs and/or masked status.
- AI settings does not expose "从不确认" as an active normal option.
- Export failure block contains recovery actions/copy.
- CSS contains small-window workspace breakpoint.

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
npm run verify:ai-phase4
npm run verify:audio-phase3
npm run verify:subtitles-phase2
npm run verify:timeline-phase1
npm run verify:timeline-operations
npm run verify:timeline-edit-math
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

## Acceptance Criteria

- API key editing is more deliberate and less exposed in the settings UI.
- Export failures provide clear next actions.
- AI settings copy matches the safe plan-confirm-undo model.
- Workspace is less cramped on small desktop windows.
- Docs tell external users how to configure dependencies and report issues safely.
- All existing Phase 1-4 verification remains green.
