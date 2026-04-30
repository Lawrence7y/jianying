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

const aiStoreSource = fs.readFileSync(path.resolve(__dirname, '../src/store/aiCommandStore.ts'), 'utf8');
const saveSnapshotCalls = aiStoreSource.match(/\bsaveSnapshot\(/g) ?? [];
assert.equal(saveSnapshotCalls.length, 1, 'AI command undo should keep only the pre-execution snapshot');
assert.ok(
  !aiStoreSource.includes('after snapshot saved for undo'),
  'AI command success path must not overwrite the undo snapshot with the after timeline',
);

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
  media: [
    { id: 'media_a', name: 'dance_a.mp4', type: 'video', duration: 8 },
    { id: 'media_b', name: 'dance_b.mp4', type: 'video', duration: 6 },
  ],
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

const batchTranscribePlan = parseUserPrompt('批量转写', plannerContext);
assert.equal(batchTranscribePlan.status, 'needs_clarification');
assert.match(
  batchTranscribePlan.clarificationMessage ?? '',
  /文本区|批量转写按钮|暂不支持直接发起/i,
  'batch transcribe command should guide the user instead of emitting a broken execution plan',
);

const textPlan = parseUserPrompt('生成标题和摘要', plannerContext);
assert.equal(textPlan.status, 'ready');
assert.equal(textPlan.commands.length, 0);
assert.equal(textPlan.requiresConfirmation, false);
assert.ok(textPlan.generatedText?.titles.length >= 1);
assert.ok(textPlan.generatedText?.summary.length >= 8);

const douyinDancePrompt = '\u5E2E\u6211\u628A\u8FD9\u51E0\u4E2A\u7D20\u6750\u526A\u8F91\u4E3A\u6296\u97F3\u98CE\u683C\u7684\u821E\u8E48\u89C6\u9891';
const douyinDancePlan = parseUserPrompt(douyinDancePrompt, plannerContext);
assert.equal(douyinDancePlan.status, 'ready');
assert.equal(douyinDancePlan.commands.length, 1);
assert.equal(douyinDancePlan.commands[0].type, 'create_clips_from_ranges');
assert.equal(douyinDancePlan.commands[0].payload.appendToTimeline, true);
assert.equal(douyinDancePlan.commands[0].payload.targetTrackId, 'track_video_main');
assert.deepEqual(
  douyinDancePlan.commands[0].payload.ranges.map((range) => range.mediaId),
  ['media_a', 'media_b'],
  'douyin-style media assembly should stage each imported video asset',
);
assert.match(
  douyinDancePlan.warnings.join('\n'),
  /BGM/i,
  'style assembly fallback should disclose that beat sync and transitions still need manual polish',
);

const addAllMediaPrompt = '\u628A\u5BFC\u5165\u7684\u7D20\u6750\u5168\u90E8\u653E\u5230\u65F6\u95F4\u7EBF';
const addAllMediaPlan = parseUserPrompt(addAllMediaPrompt, plannerContext);
assert.equal(addAllMediaPlan.status, 'ready');
assert.equal(addAllMediaPlan.commands.length, 1);
assert.equal(addAllMediaPlan.commands[0].type, 'create_clips_from_ranges');
assert.deepEqual(
  addAllMediaPlan.commands[0].payload.ranges.map((range) => range.mediaId),
  ['media_a', 'media_b'],
  'plain "put imported media on the timeline" command should stage video assets directly',
);
assert.equal(
  addAllMediaPlan.commands[0].payload.transcriptSegmentIds,
  undefined,
  'media assembly prompts must not emit transcript-based clip commands with empty segment ids',
);

const dragMaterialsPrompt = '\u5E2E\u6211\u628A\u8FD9\u51E0\u4E2A\u7D20\u6750\u62D6\u5230\u8F68\u9053\u4E0A';
const dragMaterialsPlan = parseUserPrompt(dragMaterialsPrompt, plannerContext);
assert.equal(dragMaterialsPlan.status, 'ready');
assert.equal(dragMaterialsPlan.commands.length, 1);
assert.equal(dragMaterialsPlan.commands[0].type, 'create_clips_from_ranges');
assert.deepEqual(
  dragMaterialsPlan.commands[0].payload.ranges.map((range) => range.mediaId),
  ['media_a', 'media_b'],
  'plain "drag these materials to the track" command should stage imported video assets',
);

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
