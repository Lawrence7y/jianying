# Preview 2 Phase 4 AI Rough-Cut Enhancement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make AI Command more useful for rough-cut planning while keeping every timeline mutation behind PlanDiff, confirmation, validation, rollback, and undo.

**Architecture:** Extend the existing command-system with small rule-based rough-cut helpers and optional non-mutating plan metadata. Convert executor callbacks from positional arguments to a named callback object to remove callback-shift risk, then route rough-cut timeline creation through the existing `SelectedSegment[] -> addClipsFromSegments()` path instead of direct timeline mutation.

**Tech Stack:** TypeScript, React 18, Zustand, existing `@core/command-system`, existing timeline/project models, Node verification scripts with esbuild.

---

## File Structure

- Modify `app/core/command-system/commandTypes.ts`: add optional rough-cut and generated-text plan metadata.
- Modify `app/core/command-system/commandPlanner.ts`: add keyword/topic/filler/title-summary rule-based planning helpers.
- Modify `app/core/command-system/commandValidator.ts`: keep legacy empty `mediaId` safe while validating real media IDs and transcript segment IDs.
- Modify `app/core/command-system/commandExecutor.ts`: replace positional callback parameters with a named callback object and support `onAddSegmentsToTimeline`.
- Modify `app/core/command-system/llmPromptBuilder.ts`: document rough-cut intent while keeping the LLM executable command allowlist narrow.
- Modify `app/core/command-system/llmPlannerProvider.ts`: keep `VALID_COMMAND_TYPES` unchanged and document the safety boundary.
- Modify `app/frontend/src/store/aiCommandStore.ts`: adapt executor construction to named callbacks, add cross-media timeline creation, and keep title/summary plans non-mutating.
- Modify `app/frontend/src/components/AIChatPanel.tsx`: update quick commands and capability/limitation copy.
- Modify `app/frontend/src/components/AiPlanPreview.tsx`: show rough-cut criteria, candidate warnings, generated title/summary text, and undo reassurance.
- Modify `app/frontend/package.json`: add `verify:ai-phase4`.
- Create `app/frontend/scripts/verify-ai-phase4.mjs`: regression harness for planner, validator, executor callback wiring, and cross-media rough-cut safety.
- Create `docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md`: QA record.

---

### Task 1: Add AI Phase 4 Regression Harness

**Files:**
- Create: `app/frontend/scripts/verify-ai-phase4.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Write the failing verification script**

Create `app/frontend/scripts/verify-ai-phase4.mjs`:

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-ai-phase4-'));

async function bundle(entryPoint, outfileName) {
  const outfile = path.join(tempDir, outfileName);
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const commandSystem = await bundle(
  path.resolve(__dirname, '../../core/command-system/index.ts'),
  'command-system.mjs',
);
const timelineModel = await bundle(
  path.resolve(__dirname, '../../core/timeline-model/index.ts'),
  'timeline-model.mjs',
);

const { parseUserPrompt, validateCommand, createCommandExecutor } = commandSystem;
const { createDefaultTimeline } = timelineModel;

const transcripts = [
  {
    id: 'tr_a',
    mediaId: 'media_a',
    language: 'zh',
    model: 'mock',
    status: 'done',
    createdAt: '2026-04-27T00:00:00.000Z',
    updatedAt: '2026-04-27T00:00:00.000Z',
    segments: [
      { id: 'seg_a_intro', start: 0, end: 2, text: '大家好，今天先介绍安装流程' },
      { id: 'seg_a_price', start: 2, end: 4, text: '这个方案的价格是每月一百元' },
      { id: 'seg_a_filler', start: 4, end: 5, text: '嗯，然后，就是这个地方我们看一下' },
    ],
  },
  {
    id: 'tr_b',
    mediaId: 'media_b',
    language: 'zh',
    model: 'mock',
    status: 'done',
    createdAt: '2026-04-27T00:00:00.000Z',
    updatedAt: '2026-04-27T00:00:00.000Z',
    segments: [
      { id: 'seg_b_steps', start: 0, end: 3, text: '第一步打开软件，第二步导入素材' },
      { id: 'seg_b_summary', start: 3, end: 6, text: '最后总结一下，这个流程适合新手' },
    ],
  },
];

const plannerContext = {
  projectOpened: true,
  timeline: createDefaultTimeline('ai_phase4', 30, 1080, 1920),
  transcripts: transcripts.map((doc) => doc.segments),
  selectedTranscriptIds: [],
  selectedClipIds: [],
  hasMedia: true,
  hasSkillExport: true,
  projectName: 'AI Phase 4 Test',
  mediaCount: 2,
  transcriptCount: 2,
  activeMediaId: 'media_a',
  selectedSegments: [],
  crossMediaCount: 0,
};

const keywordPlan = parseUserPrompt('根据关键词"价格"生成粗剪', plannerContext);
assert.equal(keywordPlan.status, 'ready');
assert.equal(keywordPlan.commands.length, 1);
assert.equal(keywordPlan.commands[0].type, 'create_clip_from_transcript');
assert.equal(keywordPlan.commands[0].payload.appendToTimeline, true);
assert.deepEqual(keywordPlan.commands[0].payload.transcriptSegmentIds, ['seg_a_price']);
assert.equal(keywordPlan.roughCut?.criteria, 'keyword');
assert.equal(keywordPlan.roughCut?.willChangeTimeline, true);

const topicPlan = parseUserPrompt('把教程相关内容生成粗剪', plannerContext);
assert.equal(topicPlan.status, 'ready');
assert.equal(topicPlan.commands[0].type, 'create_clip_from_transcript');
assert.deepEqual(topicPlan.commands[0].payload.transcriptSegmentIds, ['seg_a_intro', 'seg_b_steps']);
assert.equal(topicPlan.roughCut?.criteria, 'topic');

const fillerPlan = parseUserPrompt('选择废话候选', plannerContext);
assert.equal(fillerPlan.status, 'ready');
assert.equal(fillerPlan.commands[0].type, 'create_clip_from_transcript');
assert.equal(fillerPlan.commands[0].payload.appendToTimeline, false);
assert.deepEqual(fillerPlan.commands[0].payload.transcriptSegmentIds, ['seg_a_filler']);
assert.match(fillerPlan.warnings.join('\n'), /候选/);

const textPlan = parseUserPrompt('生成标题和摘要', plannerContext);
assert.equal(textPlan.status, 'ready');
assert.equal(textPlan.commands.length, 0);
assert.equal(textPlan.requiresConfirmation, false);
assert.ok(textPlan.generatedText?.titles.length >= 1);
assert.ok(textPlan.generatedText?.summary.length >= 8);

const commandContext = {
  projectId: 'proj_ai_phase4',
  timeline: plannerContext.timeline,
  media: [
    { id: 'media_a', type: 'video', name: 'a.mp4', path: 'D:/a.mp4', originalPath: 'D:/a.mp4', fingerprint: 'a', duration: 10, sizeBytes: 1, importedAt: '2026-04-27T00:00:00.000Z' },
    { id: 'media_b', type: 'video', name: 'b.mp4', path: 'D:/b.mp4', originalPath: 'D:/b.mp4', fingerprint: 'b', duration: 10, sizeBytes: 1, importedAt: '2026-04-27T00:00:00.000Z' },
  ],
  transcripts,
  settings: {},
};

const invalidCommand = {
  id: 'cmd_bad_segment',
  type: 'create_clip_from_transcript',
  payload: {
    mediaId: '',
    transcriptSegmentIds: ['seg_missing'],
    targetTrackId: 'track_video_main',
    appendToTimeline: false,
  },
  requiresConfirmation: true,
  createdAt: '2026-04-27T00:00:00.000Z',
};
const invalidResult = validateCommand(invalidCommand, commandContext);
assert.equal(invalidResult.valid, false);
assert.match(invalidResult.errors.join('\n'), /Transcript segment not found: seg_missing/);

let selectedIds = [];
let addedSegments = [];
let exportVideoCalls = 0;
let splitCalls = 0;
const executor = createCommandExecutor({
  onSelectTranscript: (ids) => { selectedIds = ids; },
  onAddSegmentsToTimeline: (segments) => { addedSegments = segments; },
  onSplitClip: () => { splitCalls += 1; },
  onExportVideo: () => { exportVideoCalls += 1; },
});

const fillerResult = await executor.execute(fillerPlan.commands[0], commandContext);
assert.equal(fillerResult.status, 'success');
assert.deepEqual(selectedIds, ['seg_a_filler']);
assert.equal(addedSegments.length, 0, 'filler candidate selection must not add timeline clips');

const roughCutResult = await executor.execute(keywordPlan.commands[0], commandContext);
assert.equal(roughCutResult.status, 'success');
assert.equal(addedSegments.length, 1, 'rough-cut append should use SelectedSegment[] callback');
assert.deepEqual(addedSegments.map((segment) => segment.mediaId), ['media_a']);
assert.deepEqual(addedSegments.map((segment) => segment.segmentId), ['seg_a_price']);

await executor.execute({
  id: 'cmd_export',
  type: 'export_final_video',
  payload: { format: 'mp4', resolution: '1080p', fps: 30, codec: 'h264', outputPath: '', openFolderAfterExport: true },
  requiresConfirmation: true,
  createdAt: '2026-04-27T00:00:00.000Z',
}, commandContext);
assert.equal(exportVideoCalls, 1, 'export callback should not be shifted into split/move callback slots');
assert.equal(splitCalls, 0, 'export command must not call split callback');

console.log('PASS ai phase4');
```

- [ ] **Step 2: Add npm script**

In `app/frontend/package.json`, add this script after `verify:audio-phase3`:

```json
"verify:ai-phase4": "node scripts/verify-ai-phase4.mjs"
```

Keep the surrounding JSON comma placement valid.

- [ ] **Step 3: Run and confirm RED**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
```

Expected: FAIL because `AiCommandPlan.roughCut`, `AiCommandPlan.generatedText`, topic rough-cut parsing, filler candidate parsing, named executor callbacks, and transcript segment validation do not exist yet.

---

### Task 2: Add Safe Plan Metadata Types

**Files:**
- Modify: `app/core/command-system/commandTypes.ts`

- [ ] **Step 1: Add metadata interfaces**

In `app/core/command-system/commandTypes.ts`, add these interfaces before `export interface AiCommandPlan`:

```ts
export interface RoughCutPlanMetadata {
  criteria: 'keyword' | 'topic' | 'filler_candidate';
  query: string;
  matchedSegmentIds: string[];
  matchedMediaCount: number;
  willChangeTimeline: boolean;
}

export interface GeneratedTextSuggestions {
  titles: string[];
  summary: string;
}
```

- [ ] **Step 2: Extend `AiCommandPlan`**

Update `AiCommandPlan`:

```ts
export interface AiCommandPlan {
  id: string;
  status: AiCommandPlanStatus;
  userPrompt: string;
  summary: string;
  commands: AiCommandEnvelope[];
  clarificationMessage?: string;
  warnings: string[];
  risks: string[];
  requiresConfirmation: boolean;
  requiresDoubleConfirm?: boolean;
  roughCut?: RoughCutPlanMetadata;
  generatedText?: GeneratedTextSuggestions;
  createdAt: string;
}
```

- [ ] **Step 3: Run targeted type check**

Run:

```bash
cd app/frontend
npx tsc -b ../core
```

Expected: PASS. Optional plan metadata should not break existing callers.

---

### Task 3: Implement Rule-Based Rough-Cut Planning

**Files:**
- Modify: `app/core/command-system/commandPlanner.ts`

- [ ] **Step 1: Add rough-cut helper functions**

In `app/core/command-system/commandPlanner.ts`, add these helpers after `nextCommandId()`:

```ts
type PlannerSegment = TranscriptSegment & {
  transcriptIndex: number;
  segmentIndex: number;
};

const TOPIC_KEYWORDS: Record<string, string[]> = {
  intro: ['开头', '大家好', '介绍', '今天', '欢迎', '安装'],
  summary: ['总结', '最后', '结论', '回顾', '总之'],
  price: ['价格', '费用', '成本', '多少钱', '报价', '元'],
  tutorial: ['步骤', '第一步', '第二步', '教程', '安装', '打开', '导入'],
  problem: ['问题', '痛点', '困难', '失败', '报错', '不能'],
  highlight: ['重点', '亮点', '关键', '核心', '推荐', '最好'],
};

const TOPIC_ALIASES: Record<string, string> = {
  开头: 'intro',
  intro: 'intro',
  结论: 'summary',
  总结: 'summary',
  价格: 'price',
  cost: 'price',
  教程: 'tutorial',
  tutorial: 'tutorial',
  问题: 'problem',
  亮点: 'highlight',
  highlight: 'highlight',
};

const FILLER_WORDS = ['嗯', '啊', '呃', '然后', '就是', '那个', '这个', '其实'];

function flattenSegments(ctx: PlannerContext): PlannerSegment[] {
  return ctx.transcripts.flatMap((segments, transcriptIndex) =>
    segments.map((segment, segmentIndex) => ({ ...segment, transcriptIndex, segmentIndex })),
  );
}

function quotedText(prompt: string): string | null {
  const match = prompt.match(/[“"「『](.+?)[”"」』]/) || prompt.match(/关键词\s*[:：]?\s*(\S+)/);
  return match?.[1]?.trim() || null;
}

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

function inferTopic(prompt: string): [string, string[]] | null {
  for (const [alias, topic] of Object.entries(TOPIC_ALIASES)) {
    if (prompt.includes(alias)) return [topic, TOPIC_KEYWORDS[topic]];
  }
  return null;
}

function selectedSourceCount(matches: PlannerSegment[]): number {
  return new Set(matches.map((segment) => segment.transcriptIndex)).size;
}

function createRoughCutPlan(
  prompt: string,
  criteria: 'keyword' | 'topic' | 'filler_candidate',
  query: string,
  matches: PlannerSegment[],
  appendToTimeline: boolean,
  warnings: string[],
): AiCommandPlan {
  const ids = matches.map((segment) => segment.id);
  const commandSummary = appendToTimeline
    ? `生成 ${ids.length} 个候选片段的粗剪时间线`
    : `选择 ${ids.length} 个候选文本片段`;
  const plan = readyPlan(prompt, commandSummary, [{
    id: nextCommandId(),
    type: 'create_clip_from_transcript',
    payload: {
      mediaId: '',
      transcriptSegmentIds: ids,
      targetTrackId: 'track_video_main',
      subtitleTrackId: appendToTimeline ? 'track_subtitle_main' : undefined,
      appendToTimeline,
      paddingBefore: 0.2,
      paddingAfter: 0.25,
    },
    reason: `${criteria === 'filler_candidate' ? '选择废话候选' : '生成粗剪候选'}: ${query}`,
    requiresConfirmation: appendToTimeline,
    createdAt: new Date().toISOString(),
  }], warnings);
  return {
    ...plan,
    requiresConfirmation: appendToTimeline,
    roughCut: {
      criteria,
      query,
      matchedSegmentIds: ids,
      matchedMediaCount: selectedSourceCount(matches),
      willChangeTimeline: appendToTimeline,
    },
  };
}
```

- [ ] **Step 2: Add rough-cut parsing before older keyword rules**

At the start of `parseUserPrompt()` after `const lower = ...`, add:

```ts
  const allPlannerSegments = flattenSegments(ctx);
  const asksRoughCut = lower.includes('粗剪') || lower.includes('生成时间线') || lower.includes('做成时间线');

  if ((lower.includes('关键词') || lower.includes('包含')) && asksRoughCut) {
    const keyword = quotedText(prompt);
    if (!ctx.hasMedia) return clarification('请先导入视频素材。');
    if (allPlannerSegments.length === 0) return clarification('请先转写素材，再按关键词生成粗剪。');
    if (!keyword) return clarification('请写清楚关键词，例如：根据关键词"价格"生成粗剪。');
    const matches = allPlannerSegments.filter((segment) => segment.text.includes(keyword));
    if (matches.length === 0) return clarification(`没有找到包含"${keyword}"的片段，请换一个关键词。`);
    const plan = createRoughCutPlan(prompt, 'keyword', keyword, matches, true, []);
    addTrace(plan.id, 'planner', `phase4 keyword rough cut "${keyword}", ${matches.length} segments`);
    return plan;
  }

  const topicEntry = asksRoughCut ? inferTopic(prompt) : null;
  if (topicEntry) {
    if (!ctx.hasMedia) return clarification('请先导入视频素材。');
    if (allPlannerSegments.length === 0) return clarification('请先转写素材，再按主题生成粗剪。');
    const [topic, keywords] = topicEntry;
    const matches = allPlannerSegments.filter((segment) => includesAny(segment.text, keywords));
    if (matches.length === 0) return clarification(`没有找到"${topic}"相关片段，请尝试更具体的关键词。`);
    const plan = createRoughCutPlan(prompt, 'topic', topic, matches, true, []);
    addTrace(plan.id, 'planner', `phase4 topic rough cut "${topic}", ${matches.length} segments`);
    return plan;
  }

  if (lower.includes('废话') || lower.includes('口头禅') || lower.includes('停顿候选')) {
    if (!ctx.hasMedia) return clarification('请先导入视频素材。');
    if (allPlannerSegments.length === 0) return clarification('请先转写素材，再选择废话候选。');
    const matches = allPlannerSegments.filter((segment) => includesAny(segment.text, FILLER_WORDS));
    if (matches.length === 0) return clarification('没有找到明显废话候选。你可以手动选择需要删除的句子。');
    const plan = createRoughCutPlan(
      prompt,
      'filler_candidate',
      FILLER_WORDS.join(' / '),
      matches,
      false,
      ['这些只是文本规则识别出的候选片段，不会自动删除。请预览后再决定是否加入时间线或手动删除。'],
    );
    addTrace(plan.id, 'planner', `phase4 filler candidates, ${matches.length} segments`);
    return plan;
  }
```

- [ ] **Step 3: Add title/summary non-mutating plan**

Still inside `parseUserPrompt()`, before the fallback block, add:

```ts
  if (lower.includes('生成标题') || lower.includes('生成摘要') || lower.includes('标题和摘要')) {
    if (allPlannerSegments.length === 0) return clarification('请先转写素材或生成粗剪后，再生成标题/摘要建议。');
    const previewText = allPlannerSegments.slice(0, 6).map((segment) => segment.text).join(' ');
    const firstTopic = allPlannerSegments.find((segment) => segment.text.length >= 6)?.text.slice(0, 16) || ctx.projectName || '视频';
    const summary = previewText.length > 80 ? `${previewText.slice(0, 80)}...` : previewText;
    const plan: AiCommandPlan = {
      id: nextPlanId(),
      status: 'ready',
      userPrompt: prompt,
      summary: '生成标题和摘要建议',
      commands: [],
      warnings: ['标题和摘要只会显示为建议，不会写入项目文件。'],
      risks: [],
      requiresConfirmation: false,
      generatedText: {
        titles: [
          `${firstTopic}：快速看懂核心流程`,
          `新手也能完成的${ctx.projectName || '视频'}剪辑思路`,
          `3 分钟梳理：${firstTopic}`,
        ],
        summary,
      },
      createdAt: new Date().toISOString(),
    };
    addTrace(plan.id, 'planner', 'phase4 generated title and summary suggestions');
    return plan;
  }
```

- [ ] **Step 4: Run targeted test**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
```

Expected: still FAIL until validator and executor tasks are complete, but planner assertions should now pass.

---

### Task 4: Harden Validator for Transcript Segment IDs and Empty Media IDs

**Files:**
- Modify: `app/core/command-system/commandValidator.ts`

- [ ] **Step 1: Allow legacy empty mediaId only as "derive from transcript"**

Replace the media ID validation block:

```ts
  if (typeof payload.mediaId === 'string') {
    const mediaExists = context.media.some((m) => m.id === payload.mediaId);
    if (!mediaExists) errors.push(`Media not found: ${payload.mediaId}`);
  }
```

with:

```ts
  if (typeof payload.mediaId === 'string' && payload.mediaId.length > 0) {
    const mediaExists = context.media.some((m) => m.id === payload.mediaId);
    if (!mediaExists) errors.push(`Media not found: ${payload.mediaId}`);
  }
```

- [ ] **Step 2: Add transcript segment ID validation**

After the existing transcript document validation block, add:

```ts
  if (Array.isArray(payload.transcriptSegmentIds)) {
    const allSegmentIds = new Set(
      context.transcripts.flatMap((transcript) => transcript.segments.map((segment) => segment.id)),
    );
    for (const segmentId of payload.transcriptSegmentIds as string[]) {
      if (!allSegmentIds.has(segmentId)) {
        errors.push(`Transcript segment not found: ${segmentId}`);
      }
    }
  }
```

- [ ] **Step 3: Run AI verification**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
```

Expected: still FAIL until executor named callbacks and cross-media add are complete.

---

### Task 5: Replace Positional Executor Callbacks With Named Callbacks

**Files:**
- Modify: `app/core/command-system/commandExecutor.ts`

- [ ] **Step 1: Add callback interface**

In `commandExecutor.ts`, add this interface before `export interface AiCommandExecutor`:

```ts
import type { SelectedSegment } from '../project-model/projectTypes';
```

Then add:

```ts
export interface AiCommandExecutorCallbacks {
  onSelectTranscript?: (ids: string[]) => void;
  onAddClipFromTranscript?: (mediaId: string, sourceIn: number, sourceOut: number, timelineIn: number, text: string, ids: string[]) => void;
  onAddSegmentsToTimeline?: (segments: SelectedSegment[]) => void;
  onDeleteClip?: (clipIds: string[]) => void;
  onTrimClip?: (clipId: string, timelineOut: number) => void;
  onSplitClip?: (clipId: string, time: number) => void;
  onMoveClip?: (clipId: string, timelineIn: number) => void;
  onReorderClips?: (trackId: string, clipIds: string[]) => void;
  onExportVideo?: () => void | Promise<void>;
  onExportAudio?: () => void | Promise<void>;
  onExportJianying?: () => void | Promise<void>;
}
```

- [ ] **Step 2: Change factory signature**

Replace the full positional `createCommandExecutor(...)` signature with:

```ts
export function createCommandExecutor(
  callbacks: AiCommandExecutorCallbacks = {},
): AiCommandExecutor {
```

Inside the function body, destructure:

```ts
  const {
    onSelectTranscript,
    onAddClipFromTranscript,
    onAddSegmentsToTimeline,
    onDeleteClip,
    onTrimClip,
    onSplitClip,
    onMoveClip,
    onReorderClips,
    onExportVideo,
    onExportAudio,
    onExportJianying,
  } = callbacks;
```

- [ ] **Step 3: Add segment resolution helper**

Inside `createCommandExecutor()` before `return {`, add:

```ts
  function resolveSelectedSegments(ids: string[], context: CommandContext): SelectedSegment[] {
    const selected: SelectedSegment[] = [];
    for (const transcript of context.transcripts) {
      for (const segment of transcript.segments) {
        if (ids.includes(segment.id)) {
          selected.push({
            mediaId: transcript.mediaId,
            transcriptId: transcript.id,
            segmentId: segment.id,
            text: segment.text,
            start: segment.start,
            end: segment.end,
            orderIndex: selected.length,
          });
        }
      }
    }
    return selected;
  }
```

- [ ] **Step 4: Route append plans through the multi-segment callback**

In the `create_clip_from_transcript` execution case, replace:

```ts
          onSelectTranscript?.(ids);
          const mediaId = (payload.mediaId as string) || '';
          if (payload.appendToTimeline && mediaId && onAddClipFromTranscript) {
```

with:

```ts
          onSelectTranscript?.(ids);
          const mediaId = (payload.mediaId as string) || '';
          if (payload.appendToTimeline && onAddSegmentsToTimeline) {
            const segments = resolveSelectedSegments(ids, context);
            if (segments.length > 0) onAddSegmentsToTimeline(segments);
          } else if (payload.appendToTimeline && mediaId && onAddClipFromTranscript) {
```

Keep the existing single-media fallback block after the `else if`.

- [ ] **Step 5: Await export callbacks**

In export cases, replace:

```ts
          onExportVideo?.();
```

with:

```ts
          await onExportVideo?.();
```

Replace:

```ts
          onExportAudio?.();
```

with:

```ts
          await onExportAudio?.();
```

The Jianying case already awaits the callback.

- [ ] **Step 6: Run AI verification**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
```

Expected: PASS `PASS ai phase4`.

---

### Task 6: Wire Named Executor Callbacks in AI Store

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`

- [ ] **Step 1: Import multi-segment timeline helper and selected segment type**

Update imports:

```ts
import { deleteClip, trimClip, addClipsFromSegments } from '@core/timeline-model';
import type { TimelinePatch } from '@core/timeline-model';
import type { SelectedSegment } from '@core/project-model/projectTypes';
```

- [ ] **Step 2: Add early success path for generated text**

In `confirmPlan()`, after:

```ts
if (!currentPlan || currentPlan.status !== 'ready') return;
```

add:

```ts
if (currentPlan.commands.length === 0 && currentPlan.generatedText) {
  addTrace(currentPlan.id, 'executor', 'generated text suggestions shown without project mutation');
  set({ mode: 'done', lastError: null });
  return;
}
```

- [ ] **Step 3: Replace positional executor construction**

Replace the `createCommandExecutor(...)` call with:

```ts
    const executor = createCommandExecutor({
      onSelectTranscript: (ids) => {
        useUIStore.getState().setSelectedTranscriptIds(ids);
      },
      onAddSegmentsToTimeline: (segments: SelectedSegment[]) => {
        const tl = ps.getTimeline();
        if (!tl || segments.length === 0) return;
        useUIStore.getState().setSelectedSegments(segments);
        const before = JSON.parse(JSON.stringify(tl));
        const result = addClipsFromSegments(tl, segments, 'track_video_main', {
          order: 'selection',
          mergeGapSec: 0.5,
          createSubtitleClips: true,
        });
        const patch: TimelinePatch = {
          id: `patch_ai_${Date.now().toString(36)}`,
          description: `AI rough cut added ${result.addedClipCount} clips`,
          before,
          after: result.timeline,
          createdAt: new Date().toISOString(),
        };
        ps.applyPatch(patch);
      },
      onAddClipFromTranscript: (mediaId, sourceIn, sourceOut, timelineIn, text, ids) => {
        useTimelineStore.getState().addClipFromTranscript(mediaId, 'track_video_main', sourceIn, sourceOut, timelineIn, text, ids);
      },
      onDeleteClip: (clipIds) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = deleteClip(tl, { clipIds });
        ps.applyPatch(result.patch);
      },
      onTrimClip: (clipId, timelineOut) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = trimClip(tl, { clipId, timelineOut, mode: 'right' });
        ps.applyPatch(result.patch);
      },
      onExportVideo: async () => {
        const { exportVideo } = await import('../services/exportService');
        await exportVideo({ format: 'mp4' });
      },
      onExportJianying: async () => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const report = checkJianyingCompatibility(pf);
        if (!report.ok) throw new Error(`导出剪映草稿兼容性检查失败: ${report.errors.join('; ')}`);
        const compileResult = compileJianyingDraft({
          project: pf,
          includeSubtitles: true,
          targetVersion: 'jianying-windows-5.9',
        });
        const settings = useSettingsStore.getState();
        const skillRoot = settings.integration.cliSkillPath || 'E:\\AiProject\\skills\\jianying';
        const pythonPath = settings.integration.pythonEnvPath || settings.pythonPath || 'python';
        const script = generateJyProjectScript({
          model: compileResult.model,
          skillRoot,
          pythonPath,
          width: pf.project.width || 1920,
          height: pf.project.height || 1080,
        });
        const api = window.electronAPI as any;
        if (!api) throw new Error('electronAPI not available');
        const result = await api.jianyingExport({
          script,
          pythonPath,
          draftName: compileResult.model.name || 'aiedit_draft',
        });
        if (!result.success) throw new Error(result.stderr || result.error || 'Jianying export failed');
      },
    });
```

Keep any existing callbacks not shown here only if they already have a tested implementation. Do not pass positional arguments.

- [ ] **Step 4: Run type check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: PASS.

---

### Task 7: Improve LLM Rough-Cut Prompt Without Expanding Authority

**Files:**
- Modify: `app/core/command-system/llmPromptBuilder.ts`
- Modify: `app/core/command-system/llmPlannerProvider.ts`

- [ ] **Step 1: Update system prompt capability wording**

In `llmPromptBuilder.ts`, keep the executable command list the same, but replace:

```ts
可用的命令类型（仅限以下 6 种）:
```

with:

```ts
可用的可执行命令类型（仅限以下 6 种；粗剪也必须用这些安全命令表达）:
```

Then add these strict rules after rule 9:

```ts
10. 如果用户要求“粗剪”“按主题选片”“按关键词选片”，优先输出 create_clip_from_transcript；不得输出 remove_silence、remove_filler_words、extract_highlights 或 compress_to_duration
11. 如果用户要求“生成标题/摘要”，但没有可写入项目的字段，请返回 needs_clarification 或 unsupported，不要编造写入命令
```

- [ ] **Step 2: Add explicit allowlist comment**

In `llmPlannerProvider.ts`, add this comment immediately above `const VALID_COMMAND_TYPES`:

```ts
// Phase 4 safety boundary: rough-cut LLM output is still limited to these executable
// plan commands. High-risk smart-edit command types stay unavailable to the LLM.
```

- [ ] **Step 3: Run AI verification**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
```

Expected: PASS.

---

### Task 8: Improve AI Plan Preview and Chat Copy

**Files:**
- Modify: `app/frontend/src/components/AIChatPanel.tsx`
- Modify: `app/frontend/src/components/AiPlanPreview.tsx`

- [ ] **Step 1: Update AI quick commands and capability copy**

In `AIChatPanel.tsx`, replace the arrays with:

```ts
const QUICK_COMMANDS = [
  '根据关键词"价格"生成粗剪',
  '把教程相关内容生成粗剪',
  '选择废话候选',
  '生成标题和摘要',
  '添加选中文本到时间线',
  '导出 MP4',
  '导出剪映草稿',
];

const CAPABILITIES = ['文本选择', 'AI 粗剪计划', '时间线编辑', '导出 MP4', '剪映草稿'];
const LIMITATIONS = ['自动高光评分', '滤镜', '转场', '复杂多轨合成'];
```

- [ ] **Step 2: Extend PlanDiff type**

In `AiPlanPreview.tsx`, update `PlanDiff` and initialization:

```ts
interface PlanDiff {
  addedClips: number;
  removedClips: number;
  modifiedClips: number;
  selectedSegments: number;
  exportTargets: string[];
  details: string[];
  willChangeTimeline: boolean;
}
```

```ts
const diff: PlanDiff = {
  addedClips: 0,
  removedClips: 0,
  modifiedClips: 0,
  selectedSegments: 0,
  exportTargets: [],
  details: [],
  willChangeTimeline: false,
};
```

Inside the `create_clip_from_transcript` case, add:

```ts
if (cmd.payload.appendToTimeline) diff.willChangeTimeline = true;
```

- [ ] **Step 3: Render rough-cut metadata and generated text**

In the `plan.status === 'ready'` render block, after warning rendering and before high-risk rendering, add:

```tsx
{plan.roughCut && (
  <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', fontSize: 12, lineHeight: 1.6 }}>
    <p style={{ fontWeight: 600, marginBottom: 4 }}>AI 粗剪候选</p>
    <p>规则：{plan.roughCut.criteria === 'keyword' ? '关键词' : plan.roughCut.criteria === 'topic' ? '主题' : '废话候选'}</p>
    <p>条件：{plan.roughCut.query}</p>
    <p>命中：{plan.roughCut.matchedSegmentIds.length} 个文本片段，覆盖 {plan.roughCut.matchedMediaCount} 个素材/转写来源</p>
    <p>{plan.roughCut.willChangeTimeline ? '确认后会添加到时间线，可撤销。' : '仅选择候选文本，不会直接修改时间线。'}</p>
  </div>
)}
{plan.generatedText && (
  <div style={{ marginTop: 8, padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, lineHeight: 1.6 }}>
    <p style={{ fontWeight: 600, marginBottom: 4 }}>标题/摘要建议</p>
    {plan.generatedText.titles.map((title, index) => (
      <div key={index}>标题 {index + 1}：{title}</div>
    ))}
    <p style={{ marginTop: 6 }}>摘要：{plan.generatedText.summary}</p>
    <p style={{ marginTop: 4, color: '#64748b' }}>这些建议不会写入项目文件。</p>
  </div>
)}
```

- [ ] **Step 4: Run renderer type check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: PASS.

---

### Task 9: Add Phase 4 QA Record

**Files:**
- Create: `docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md`

- [ ] **Step 1: Create QA note**

Create `docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md`:

```md
# AIEdit v1.0.0-preview.2 Phase 4 AI Rough-Cut QA

## Scope

- Keyword-based rough-cut planning.
- Topic-based rough-cut planning.
- Filler-word candidate selection.
- Title/summary suggestions.
- PlanDiff/confirmation/validator/undo safety boundary.

## Verification Commands

| Command | Result |
|---------|--------|
| `npm run verify:ai-phase4` | pending |
| `npm run verify:audio-phase3` | pending |
| `npm run verify:subtitles-phase2` | pending |
| `npm run verify:timeline-operations` | pending |
| `npm run verify:timeline-edit-math` | pending |
| `npx tsc -b ../core` | pending |
| `npx tsc --noEmit` | pending |
| `npx tsc -p electron/tsconfig.json --noEmit` | pending |
| `npx vite build` | pending |

## Safety Notes

- LLM remains plan-only.
- High-risk smart-edit command types remain unavailable to the LLM allowlist.
- Filler-word detection selects candidates only and does not delete automatically.
- Title/summary suggestions do not mutate the project file.
- Demo/mock media real export restrictions are unchanged.
```

- [ ] **Step 2: Update results after final verification**

After Task 10 commands pass, replace each `pending` result with `pass`.

---

### Task 10: Final Verification and Commit

**Files:**
- Modify: `docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md`
- Modify: `task_plan.md`
- Modify: `progress.md`

- [ ] **Step 1: Run full regression set**

Run:

```bash
cd app/frontend
npm run verify:ai-phase4
npm run verify:audio-phase3
npm run verify:subtitles-phase2
npm run verify:timeline-operations
npm run verify:timeline-edit-math
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

Expected:

- All verify scripts print `PASS ...`.
- TypeScript commands exit `0`.
- Vite build exits `0`.
- Existing Vite warnings may remain if they match the known CJS Node API and `exportService.ts` mixed import warnings.

- [ ] **Step 2: Update QA record**

In `docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md`, replace every `pending` result with `pass` for commands that passed. If a command fails, leave it as `failed` and record the exact error in `task_plan.md`.

- [ ] **Step 3: Update planning files**

Update `task_plan.md`:

```md
## Current Phase
Complete
```

Mark Phase 4 and Phase 5 checklist items complete.

Append to `progress.md`:

```md
### Phase 4 Implementation and Verification
- **Status:** complete
- Actions taken:
  - Added AI rough-cut regression coverage.
  - Implemented safe keyword/topic/filler candidate planning.
  - Added generated title/summary suggestions without project mutation.
  - Hardened transcript segment validation.
  - Replaced positional AI executor callbacks with named callbacks.
  - Updated AI chat and plan preview copy.
  - Ran final verification commands.
```

- [ ] **Step 4: Commit in focused groups**

Use focused commits:

```bash
git add app/frontend/scripts/verify-ai-phase4.mjs app/frontend/package.json
git commit -m "test: add ai rough cut verification"

git add app/core/command-system
git commit -m "feat: add safe ai rough cut planning"

git add app/frontend/src/components/AIChatPanel.tsx app/frontend/src/components/AiPlanPreview.tsx app/frontend/src/store/aiCommandStore.ts
git commit -m "feat: improve ai rough cut preview"

git add docs/qa/v1.0.0-preview.2-phase4-ai-rough-cut.md task_plan.md progress.md
git commit -m "docs: record phase4 ai rough cut qa"
```

If the worktree contains unrelated dirty files from prior phases, only stage the exact paths shown above.
