# Task Plan: AIEdit v1.0.0-preview.2 Phase 5 Preview UX Fixes

## Goal
Improve final preview usability without adding large features or weakening existing safety boundaries.

## Current Phase
Post-review finding fixes in progress

## Phases

### Phase 1: Resume Context
- [x] Load Superpowers workflow instructions
- [x] Run planning-with-files session catchup
- [x] Read current planning/progress context
- [x] Inspect Phase 5 target files
- **Status:** complete

### Phase 2: Phase 5 UX Discovery
- [x] Inspect AI settings API key entry
- [x] Inspect Integration Settings diagnostic/help/API key areas
- [x] Inspect ExportCenter failure state and recovery UI
- [x] Inspect workspace layout CSS for small-window constraints
- **Status:** complete

### Phase 3: Design Proposal
- [x] Present conservative Phase 5 approaches
- [x] Recommend the smallest preview-safe approach
- [x] Get user approval before implementation
- **Status:** complete

### Phase 4: Written Spec and Implementation Plan
- [x] Save approved design to `docs/superpowers/specs/2026-04-27-preview2-phase5-preview-ux-design.md`
- [x] Self-review spec for ambiguity and scope creep
- [x] Save implementation plan to `docs/superpowers/plans/2026-04-27-preview2-phase5-preview-ux.md`
- **Status:** complete

### Phase 5: Implementation and Verification
- [x] Implement only approved Phase 5 UX scope
- [x] Add lightweight regression checks before or alongside implementation
- [x] Run required validation commands
- [x] Update QA/docs/release notes where needed
- **Status:** complete

## Key Constraints
| Constraint | Reason |
|------------|--------|
| No new large features | Phase 5 is preview usability polish |
| API key must remain main-process only | Existing security requirement |
| No LLM direct execution | Existing AI safety model |
| No demo/mock media real export | Existing preview safety guarantee |
| No architecture rewrite | User explicitly prohibited scope expansion |

## Findings
| Finding | Impact | Candidate Fix |
|---------|--------|---------------|
| `AiSettingsPage` uses inline password input for API key | Safer than plain text, but still invites paste/echo in a crowded settings page | Replace with masked status + modal/prompt-style password dialog |
| `IntegrationSettingsPage` uses `prompt()` for API key | Browser prompt UX is rough and less clear about secrecy | Use the same lightweight password dialog pattern |
| `ExportCenter` has failed state but recovery actions are relatively low-emphasis | External users may not know to copy logs/export diagnostics after failure | Add clearer failed-state guidance and diagnostic/settings shortcuts |
| AI settings expose placeholder-ish controls like auto rough cut/highlight sensitivity | Preview.2 only supports conservative rough-cut planning, not automatic high-light scoring | Clarify labels/status as preview preferences or move copy away from implying auto execution |
| Workspace fixed 4-column grid can crowd small windows | Preview usability issue on laptops/small windows | Add CSS breakpoints to stack/resize panels without redesigning layout |

## Errors Encountered
| Error | Attempt | Resolution |
|-------|---------|------------|

## Follow-up Review: Five Phase Regression Check

### Scope
- [ ] Verify Phase 1 timeline editing did not regress timeline math, undo/redo, export input compilation, or project compatibility.
- [ ] Verify Phase 2 subtitle clips do not mutate transcripts and do not overpromise MP4 subtitle burn-in.
- [ ] Verify Phase 3 audio editing/export paths remain backward-compatible with video/audio-only exports.
- [ ] Verify Phase 4 AI rough-cut remains PlanDiff/Confirm/Undo-only and does not bypass validator.
- [ ] Verify Phase 5 UX/security polish does not leak API keys or break settings/export flows.
- [ ] Record findings and validation evidence.

### Status
complete

## Post-review Finding Fixes

### Scope
- [x] Fix AI Command undo so success keeps the pre-execution snapshot for rollback.
- [x] Fix MP4/MOV export so compiled `audioSegments` are mixed into video output.
- [x] Fix AI settings API key status to use redacted `hasApiKey` state.
- [x] Fix `order='time'` multi-media segment add order to be globally chronological.
- [x] Add RED regression assertions before production changes.
- [x] Run focused and full validation after fixes.

### Status
complete
