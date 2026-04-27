# AIEdit v1.0.0-preview.2 Phase 4 AI Rough-Cut Enhancement Design

## Goal

Make AI Command feel more useful for first-pass editing while preserving the current preview safety model:

- AI produces a plan only.
- The user must review PlanDiff and confirm before project changes.
- Executor validates every command before execution.
- Timeline mutations are rollback-safe and undoable.
- Rule-based planning remains usable without an API key.

This phase improves rough-cut assistance; it does not implement a full automatic highlight algorithm, semantic editing engine, or Jianying-style smart template system.

## Approved Approach

Use the conservative approach: represent AI rough-cut actions as safer existing plan commands wherever possible, especially `create_clip_from_transcript`.

The AI can help decide which transcript segments should be selected and optionally added to the timeline, but the actual edit still flows through:

```text
planner
→ AiCommandPlan
→ AiPlanPreview / PlanDiff
→ user confirmation
→ commandExecutor.validate()
→ commandExecutor.execute()
→ snapshot rollback / undo
```

## In Scope

### 1. Keyword-Based Segment Selection

Support natural commands such as:

- `选择包含"产品"的句子`
- `把所有素材里提到价格的片段做成粗剪`
- `选择当前素材中包含安装的片段`

Behavior:

- Match transcript segment text.
- Preserve `mediaId` through `SelectedSegment[]` where available.
- Return a `create_clip_from_transcript` plan.
- If the command asks to generate a rough cut, set `appendToTimeline: true`.
- If the command only asks to select, keep `appendToTimeline: false`.

### 2. Topic-Based Segment Selection

Support a small rule-based topic dictionary for common preview usage:

- `开头 / intro`
- `结论 / 总结`
- `价格 / cost`
- `教程 / steps`
- `问题 / pain point`
- `亮点 / highlight`

Behavior:

- Rule-based planner maps each topic to a small keyword set.
- LLM planner may produce the same safe `create_clip_from_transcript` command, but it must not invent executable command types.
- If no matches are found, return `needs_clarification` with a clear repair suggestion.

### 3. Rough-Cut Timeline Generation

Support commands such as:

- `根据关键词"安装"生成粗剪`
- `把价格相关内容生成一个粗剪时间线`
- `按素材顺序生成粗剪`

Behavior:

- Planner selects candidate transcript segment IDs.
- Plan preview explains the selection criteria, number of segments, and whether clips will be added to timeline.
- Executor uses the existing transcript-to-timeline path.
- Subtitle generation follows the existing Phase 2 path when `subtitleTrackId` is present.
- Undo restores the previous timeline snapshot.

### 4. Filler-Word / Pause Candidate Selection

Support conservative candidate detection for text-level filler words:

- `删除废话候选`
- `找出嗯、啊、然后这类废话`
- `选择停顿/废话片段`

Behavior:

- Phase 4 should not directly delete filler segments.
- Planner returns a plan that selects candidate transcript segments.
- If the user asks to delete directly, the plan must require confirmation and should prefer selection first unless exact clip IDs already exist.
- The UI copy should call these "候选" rather than guaranteed removals.

### 5. Title and Summary Suggestions

Support low-risk text generation:

- `生成标题`
- `给这个粗剪生成摘要`

Behavior:

- Suggestions are displayed in AI panel or PlanPreview as generated text.
- They are not written into project file unless a later explicit field exists.
- No timeline mutation is performed.
- No undo snapshot is required for pure text suggestions.

### 6. Plan Preview Clarity

Improve `AiPlanPreview` so rough-cut plans are understandable before confirmation:

- Show selection criteria.
- Show segment count.
- Show whether the timeline will be changed.
- Show warnings for filler-word candidates.
- Show generated title/summary text if present.

## Out of Scope

- No automatic highlight scoring algorithm.
- No audio-based silence detection in this phase.
- No direct deletion of transcript or media files.
- No project-file schema rewrite.
- No timeline-model rewrite.
- No new large dependency.
- No LLM direct execution.
- No expanded shell, Python, or filesystem authority for LLM output.
- No real MP4 export behavior changes.
- No demo/mock media real export bypass.

## Command System Design

### Planner

The rule-based planner should become more useful without becoming more powerful:

- Add helper functions for extracting quoted keywords and topic phrases.
- Add a topic dictionary and a segment scoring/filtering helper.
- Keep output command types narrow.
- Prefer `needs_clarification` over risky guesses.

### LLM Planner

The LLM prompt may be updated to describe rough-cut intent, but the output allowlist should remain narrow.

Allowed executable command types for this phase:

- `create_clip_from_transcript`
- `delete_clip`
- `trim_clip`
- `create_clips_from_ranges`
- `export_final_video`
- `export_jianying_draft`

For title/summary suggestions, prefer a non-mutating plan/status path rather than introducing executable write commands.

### Validator

Validator must continue to reject:

- Unknown command types.
- Missing tracks.
- Missing clips.
- Missing media references.
- Invalid transcript references where transcript IDs are used.

For transcript-segment-based commands, add or verify segment ID validation so a model cannot reference nonexistent segment IDs.

### Executor

Executor must continue to call `validateCommand()` before executing each command.

For this phase:

- Do not implement high-risk `remove_filler_words`, `remove_silence`, `extract_highlights`, or `compress_to_duration` as mutating commands.
- Do not let generated title/summary execute as a timeline edit.
- Add a regression check for callback wiring so export/edit callbacks do not shift positionally.

## UI Design

### AI Chat Panel

Update quick commands to make supported rough-cut behavior discoverable:

- `按关键词生成粗剪`
- `选择废话候选`
- `生成标题和摘要`

Update capability copy:

- Current support: text selection, rough-cut plan generation, timeline edits, export planning.
- Limitations: automatic highlight scoring, effects, transitions, complex multi-track composition.

### Plan Preview

Plan preview should answer:

- What did AI select?
- Why did it select these segments?
- Will it change the timeline?
- How many clips/segments are affected?
- Can the operation be undone?

This is a usability change, not a new confirmation bypass.

## Data Flow

```text
User prompt
→ ruleBasedPlanner or llmPlannerProvider
→ AiCommandPlan with safe command types
→ AiPlanPreview computes rough-cut-aware diff
→ User confirms
→ aiCommandStore saves before snapshot
→ commandExecutor validates command
→ executor applies existing timeline selection/add-clip callbacks
→ success saves undo snapshot
→ failure rolls back before snapshot
```

## Error Handling

- No media: ask user to import media.
- No transcript: ask user to transcribe or load demo transcript.
- No matching keyword/topic: explain the exact criteria and suggest a different keyword.
- LLM failure: fall back to rule-based planner with visible explanation.
- Invalid plan: reject in validator and do not mutate project.
- Execution failure: rollback to before snapshot and show which command failed.

## Testing Plan

Add lightweight regression scripts before or alongside implementation:

- Rule-based keyword rough-cut produces `create_clip_from_transcript`.
- Rule-based topic rough-cut selects expected transcript segments.
- Filler-word command selects candidates and does not delete automatically.
- Title/summary suggestion does not mutate timeline.
- Validator rejects nonexistent transcript segment IDs.
- Executor still calls validator before execution.
- AI command callback wiring maps split/move/export callbacks correctly.

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

## Acceptance Criteria

- No API key required for rule-based rough-cut commands.
- LLM mode remains plan-only and confirm-before-execute.
- Rough-cut timeline generation can be undone.
- Filler-word handling is candidate-based unless the user explicitly confirms a safe existing delete operation.
- Demo/mock media export restrictions remain unchanged.
- Existing Phase 1, Phase 2, and Phase 3 verification scripts still pass.
