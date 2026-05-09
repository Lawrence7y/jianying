import type { AiCommandEnvelope, AiCommandPlan, AiCommandPlanStatus } from './commandTypes';
import type { Timeline, MediaClip } from '../timeline-model/types';
import type { TranscriptSegment, SelectedSegment } from '../project-model/projectTypes';
import type { VisualSummary } from '../visual-summarizer';
import type { CandidateSegment } from '../visual-summarizer/candidateTypes';
import { addTrace } from './commandTrace';

export interface CommandPlannerProvider {
  id: string;
  name: string;
  plan(input: CommandPlannerInput): Promise<AiCommandPlan>;
  planStream?(input: any): Promise<AiCommandPlan>;
}

export interface CommandPlannerInput {
  userPrompt: string;
  context: PlannerContext;
}

export interface PlannerContext {
  projectOpened: boolean;
  timeline: Timeline | null;
  transcripts: TranscriptSegment[][];
  selectedTranscriptIds: string[];
  selectedClipIds: string[];
  hasMedia: boolean;
  hasSkillExport: boolean;
  projectName: string;
  // V0.7: multi-media context
  mediaCount?: number;
  transcriptCount?: number;
  activeMediaId?: string | null;
  selectedSegments?: SelectedSegment[];
  crossMediaCount?: number;
  // V0.8: media list for LLM clip creation
  media?: Array<{
    id: string;
    name: string;
    type: string;
    duration?: number;
    path?: string;
    fingerprint?: string;
    width?: number;
    height?: number;
    fps?: number;
  }>;
  // V0.9: visual summaries for vision-capable LLMs
  visualSummaries?: VisualSummary[];
  candidateSegments?: CandidateSegment[];
  // V1.0: retrieved execution memory injected before the user prompt
  executionMemoryBrief?: string;
  retrievedMemoryIds?: string[];
}

function nextPlanId(): string { return `plan_${Date.now().toString(36)}`; }
function nextCommandId(): string { return `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }

type PlannerSegment = TranscriptSegment & {
  transcriptIndex: number;
  segmentIndex: number;
};

const ACTION_KEYWORDS: Record<string, string[]> = {
  highlight: ['高光', '精彩', '亮点', '最好看的', '精华'],
  remove_filler: ['去掉', '剪掉', '停顿', '空白'],
  compress: ['压缩', '缩短', '精简', '太长了', '冗长'],
  reorder: ['重排', '调整顺序', '先', '后', '顺序'],
  add_subtitles: ['加字幕', '加标题', '加文字'],
};

const FILLER_WORDS = ['嗯', '啊', '呃', '然后', '就是', '那个', '这个', '其实'];
const STRONG_FILLER_STARTERS = ['嗯', '啊', '呃', '然后', '就是', '那个'];

const BEAT_SYNC_KEYWORDS = ['卡点', '踩点', '对齐节拍', '节奏剪辑', '一键卡点'];
const BGM_KEYWORDS = ['配乐', '配BGM', '加背景音乐', '背景音乐'];
const TRANSITION_KEYWORDS = ['加转场', '转场效果', '过渡效果'];
const SCENE_DETAIL_PRESETS = {
  coarse: { threshold: 0.40, minDuration: 0.45 },
  medium: { threshold: 0.34, minDuration: 0.28 },
  fine: { threshold: 0.27, minDuration: 0.18 },
} as const;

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

function isFillerCandidate(text: string): boolean {
  const trimmed = text.trim();
  const hitCount = FILLER_WORDS.filter((word) => trimmed.includes(word)).length;
  return hitCount >= 2 || STRONG_FILLER_STARTERS.some((word) => trimmed.startsWith(word));
}

function selectedSourceCount(matches: PlannerSegment[]): number {
  return new Set(matches.map((segment) => segment.transcriptIndex)).size;
}

function createRoughCutPlan(
  prompt: string,
  criteria: 'keyword' | 'filler_candidate',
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

function getTimelineAssemblyMediaItems(ctx: PlannerContext) {
  return (ctx.media ?? []).filter((item) => item.type !== 'subtitle');
}

function getTimelineAssemblyRange(item: NonNullable<PlannerContext['media']>[number]) {
  const fallbackDuration = item.type === 'audio' ? 10 : item.type === 'image' ? 5 : 4;
  const duration = typeof item.duration === 'number' && item.duration > 0
    ? item.duration
    : fallbackDuration;
  return {
    mediaId: item.id,
    sourceIn: 0,
    sourceOut: duration,
  };
}

export function isMaterialAssemblyPrompt(prompt: string): boolean {
  const lower = prompt.toLowerCase().trim();
  const mentionsMedia = lower.includes('素材') || lower.includes('素材区') || lower.includes('导入');
  const mentionsTimeline = lower.includes('时间线') || lower.includes('轨道');
  const mentionsPlacement = lower.includes('拖') || lower.includes('放') || lower.includes('加到') || lower.includes('拖到轨道');
  return mentionsMedia && mentionsTimeline && mentionsPlacement;
}

export function isMaterialDraftPrompt(prompt: string): boolean {
  const lower = prompt.toLowerCase().trim();
  const mentionsMedia = lower.includes('素材') || lower.includes('导入');
  const mentionsDraft = lower.includes('草稿') || lower.includes('草案') || lower.includes('初稿');
  const mentionsPreview = lower.includes('预览') || lower.includes('可预览');
  const mentionsGenerate = lower.includes('生成') || lower.includes('做一个') || lower.includes('做成') || lower.includes('整理');
  return mentionsMedia && mentionsGenerate && (mentionsDraft || mentionsPreview);
}

export function createMaterialAssemblyPlan(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const mediaItems = getTimelineAssemblyMediaItems(ctx);
  if (!ctx.hasMedia || mediaItems.length === 0) {
    return clarification('请先导入可用素材。');
  }

  const ranges = mediaItems.map(getTimelineAssemblyRange);
  const audioCount = mediaItems.filter((item) => item.type === 'audio').length;
  const visualCount = mediaItems.length - audioCount;
  const warnings = audioCount > 0 ? ['音频素材会随同时间线组装一起加入，并自动落到音频轨道。'] : [];
  const summaryParts = [
    `将 ${ranges.length} 个素材添加到时间线`,
    visualCount > 0 ? `${visualCount} 个视频/图片` : '',
    audioCount > 0 ? `${audioCount} 个音频` : '',
  ].filter(Boolean);
  const plan = readyPlan(prompt, summaryParts.join('，'), [{
    id: nextCommandId(),
    type: 'create_clips_from_ranges',
    payload: {
      mediaId: '',
      ranges,
      targetTrackId: 'track_video_main',
      appendToTimeline: true,
    },
    reason: `按素材区顺序将 ${ranges.length} 个素材完整放入时间线`,
    requiresConfirmation: true,
    createdAt: new Date().toISOString(),
  }], warnings);
  addTrace(plan.id, 'planner', `material assembly: ${ranges.length} media ranges, audio=${audioCount}`);
  return plan;
}

export function createMaterialDraftPlan(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const visualMediaItems = (ctx.media ?? []).filter((item) => !['audio', 'music', 'bgm', 'subtitle'].includes(item.type));
  const audioMediaItems = (ctx.media ?? []).filter((item) => ['audio', 'music', 'bgm'].includes(item.type));
  if (!ctx.hasMedia || visualMediaItems.length === 0) {
    if (audioMediaItems.length > 0) {
      return clarification('当前只检测到音频素材，暂不支持直接生成可预览草稿。请先导入视频或图片素材。');
    }
    return clarification('请先导入可用素材，再生成草稿。');
  }

  const ranges = visualMediaItems.map(getTimelineAssemblyRange);
  const warnings = [
    '当前会先生成基础预览草稿，方便你直接预览和继续细调。',
  ];
  if (audioMediaItems.length > 0) {
    warnings.push('检测到音频素材。基础草稿默认先拼接可预览的画面素材；如需自动配乐或卡点，请补充”加BGM”。');
  }
  const plan = readyPlan(prompt, `根据 ${ranges.length} 个画面素材生成基础预览草稿`, [{
    id: nextCommandId(),
    type: 'create_clips_from_ranges',
    payload: {
      mediaId: '',
      ranges,
      targetTrackId: 'track_video_main',
      appendToTimeline: true,
    },
    reason: `根据导入素材生成可预览草稿`,
    requiresConfirmation: true,
    createdAt: new Date().toISOString(),
  }], warnings);
  addTrace(plan.id, 'planner', `material draft: visual=${ranges.length}, audio=${audioMediaItems.length}`);
  return plan;
}

function isSceneClipPrompt(lower: string): boolean {
  const mentionsScene = lower.includes('分镜') || lower.includes('镜头');
  const asksCut = lower.includes('切') || lower.includes('拆') || lower.includes('生成');
  return mentionsScene && asksCut;
}

function inferSceneDetailLevel(lower: string): keyof typeof SCENE_DETAIL_PRESETS {
  if (lower.includes('精细') || lower.includes('细镜头') || lower.includes('细分镜')) return 'fine';
  if (lower.includes('粗镜头') || lower.includes('粗分镜') || lower.includes('粗略')) return 'coarse';
  return 'medium';
}

function createSceneClipPlan(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const lower = prompt.toLowerCase().trim();
  const videoItems = (ctx.media ?? []).filter((item) => item.type === 'video');
  if (!ctx.hasMedia || videoItems.length === 0) return clarification('请先导入可用的视频素材。');

  const targetsAllMedia = lower.includes('所有') || lower.includes('全部') || lower.includes('全素材');
  const activeVideo = videoItems.find((item) => item.id === ctx.activeMediaId);
  const selectedMediaIds = targetsAllMedia
    ? videoItems.map((item) => item.id)
    : activeVideo
      ? [activeVideo.id]
      : videoItems.length === 1
        ? [videoItems[0].id]
        : [];

  if (selectedMediaIds.length === 0) {
    return clarification('请先在素材面板中点击一个视频素材，或说明“所有素材”。');
  }

  const detailLevel = inferSceneDetailLevel(lower);
  const preset = SCENE_DETAIL_PRESETS[detailLevel];
  const plan = readyPlan(prompt, `按${detailLevel === 'fine' ? '精细' : detailLevel === 'coarse' ? '粗' : '中等'}分镜切分 ${selectedMediaIds.length} 个素材`, [{
    id: nextCommandId(),
    type: 'create_scene_clips',
    payload: {
      mediaIds: selectedMediaIds,
      targetTrackId: 'track_video_main',
      appendToTimeline: true,
      detailLevel,
      threshold: preset.threshold,
      minDuration: preset.minDuration,
    },
    reason: `按${detailLevel}分镜检测结果生成时间线片段`,
    requiresConfirmation: true,
    createdAt: new Date().toISOString(),
  }], ['分镜检测基于画面变化阈值，生成后建议预览并微调切点。']);
  addTrace(plan.id, 'planner', `scene clips: detail=${detailLevel}, media=${selectedMediaIds.join(',')}`);
  return plan;
}

export function parseUserPrompt(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const lower = prompt.toLowerCase().trim();

  if (isMaterialDraftPrompt(prompt)) {
    return createMaterialDraftPlan(prompt, ctx);
  }

  if (isMaterialAssemblyPrompt(prompt)) {
    return createMaterialAssemblyPlan(prompt, ctx);
  }

  if (isSceneClipPrompt(lower)) {
    return createSceneClipPlan(prompt, ctx);
  }

  // Remove silence / cut breaths
  if (lower.includes('沉默') || lower.includes('气口') || (lower.includes('停顿') && lower.includes('去掉') && !lower.includes('废话'))) {
    if (!ctx.timeline) return clarification('时间线为空，无法检测沉默片段。');
    const allClipIds = ctx.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.id));
    if (allClipIds.length === 0) return clarification('时间线上没有片段。');
    const plan = readyPlan(prompt, '检测并移除时间线中的沉默片段', [{
      id: nextCommandId(),
      type: 'remove_silence',
      payload: {
        clipIds: allClipIds,
        thresholdDb: -40,
        minSilenceDuration: 0.3,
        paddingBefore: 0.05,
        paddingAfter: 0.05,
      },
      reason: '移除沉默和停顿片段',
      requiresConfirmation: true,
      createdAt: new Date().toISOString(),
    }], ['沉默检测基于音频阈值，可能需要调整参数。']);
    addTrace(plan.id, 'planner', `remove silence: ${allClipIds.length} clips`);
    return plan;
  }

  const allPlannerSegments = flattenSegments(ctx);
  const asksRoughCut = lower.includes('粗剪') || lower.includes('生成时间线') || lower.includes('做成时间线') || lower.includes('自动剪辑') || lower.includes('帮我剪辑') || lower.includes('做一个视频');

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

  if (lower.includes('废话') || lower.includes('口头禅') || lower.includes('停顿候选')) {
    if (!ctx.hasMedia) return clarification('请先导入视频素材。');
    if (allPlannerSegments.length === 0) return clarification('请先转写素材，再选择废话候选。');
    const matches = allPlannerSegments.filter((segment) => isFillerCandidate(segment.text));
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

  // "选择包含 X 的句子"
  const selectMatch = lower.match(/选择包含[「](.+?)[」]的句子/) ||
                      lower.match(/选择包含"(.+?)"的句子/) ||
                      lower.match(/选择包含(.+?)的句子/);
  if (selectMatch) {
    const keyword = selectMatch[1].trim();
    if (!ctx.hasMedia) return clarification(`请先导入视频素材。`);
    if (ctx.transcripts.length === 0) return clarification(`请先对视频进行转写。`);
    const allSegments = ctx.transcripts.flat();
    const matches = allSegments.filter((s) => s.text.includes(keyword));
    if (matches.length === 0) return clarification(`未找到包含"${keyword}"的句子。`);
    const ids = matches.map((s) => s.id);
    const plan = readyPlan(prompt, `选择 ${matches.length} 个包含"${keyword}"的句子`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: ids, targetTrackId: 'track_video_main', appendToTimeline: false },
      reason: `选择包含"${keyword}"的句子 (${matches.length} 条)`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], ['需要手动点击"添加到时间线"将选中文本生成片段']);
    addTrace(plan.id, 'planner', `规则匹配: select_by_keyword "${keyword}", 找到 ${matches.length} 条`);
    return plan;
  }

  // V0.7: addAllSelected — "把所有素材里选中的文本加入时间线"
  if (lower.includes('把所有素材里选中的文本加入时间线')) {
    const segs = ctx.selectedSegments;
    if (!segs || segs.length === 0) return clarification(`请先在文本区选中要添加的句子。`);
    const ids = segs.map(s => s.segmentId);
    const plan = readyPlan(prompt, `将跨素材 ${ids.length} 个选中片段添加到时间线`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: ids, targetTrackId: 'track_video_main', subtitleTrackId: 'track_subtitle_main', appendToTimeline: true, paddingBefore: 0.2, paddingAfter: 0.25 },
      reason: `将跨素材 ${ids.length} 个选中文本加入时间线`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: addAllSelected, ${ids.length} 个片段`);
    return plan;
  }

  // "添加到时间线"
  if (lower.includes('添加到时间线') || lower.includes('加入时间线') || lower.includes('生成片段') || lower.includes('做成片段') || lower.includes('添加片段')) {
    if (ctx.selectedTranscriptIds.length === 0) return clarification(`请先在文本区选中要添加的句子。`);
    const plan = readyPlan(prompt, `将 ${ctx.selectedTranscriptIds.length} 个选中片段添加到时间线`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: ctx.selectedTranscriptIds, targetTrackId: 'track_video_main', subtitleTrackId: 'track_subtitle_main', appendToTimeline: true, paddingBefore: 0.2, paddingAfter: 0.25 },
      reason: `将 ${ctx.selectedTranscriptIds.length} 个选中文本加入时间线`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `规则匹配: add_to_timeline, ${ctx.selectedTranscriptIds.length} 个片段`);
    return plan;
  }

  // "删除第 N 个片段"
  const deleteMatch = lower.match(/删除第\s*(\d+)\s*个片段/);
  if (deleteMatch) {
    const n = parseInt(deleteMatch[1]);
    const videoTrack = ctx.timeline?.tracks.find((t: any) => t.type === 'video');
    if (!videoTrack || videoTrack.clips.length === 0) return clarification(`时间线上没有可删除的片段。`);
    const sorted = [...videoTrack.clips].sort((a: any, b: any) => a.timelineIn - b.timelineIn);
    if (n < 1 || n > sorted.length) return clarification(`请指定 1-${sorted.length} 之间的序号。`);
    const plan = readyPlan(prompt, `删除时间线上第 ${n} 个片段`, [{
      id: nextCommandId(), type: 'delete_clip', payload: { clipIds: [sorted[n - 1].id] },
      reason: `删除片段 ${sorted[n - 1].id} (第 ${n} 个)`,
      requiresConfirmation: true, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `规则匹配: delete_clip, 第 ${n} 个片段`);
    return plan;
  }

  // "清空时间线"
  if (lower.includes('清空时间线') || lower.includes('删除所有片段') || lower.includes('清除时间线')) {
    const allClipIds = ctx.timeline ? ctx.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.id)) : [];
    if (allClipIds.length === 0) return clarification(`时间线已经是空的。`);
    const plan = readyPlan(prompt, `清空时间线上的 ${allClipIds.length} 个片段`, [{
      id: nextCommandId(), type: 'delete_clip', payload: { clipIds: allClipIds },
      reason: `清空时间线 (${allClipIds.length} 个片段)`,
      requiresConfirmation: true, createdAt: new Date().toISOString(),
    }], ['此操作不可恢复（除非使用撤销）'], true);
    addTrace(plan.id, 'planner', `规则匹配: clear_timeline, ${allClipIds.length} 个片段`);
    return plan;
  }

  // "剪成 N 秒"
  const trimMatch = lower.match(/剪成\s*(\d+)\s*秒/);
  if (trimMatch) {
    if (ctx.selectedClipIds.length === 0) return clarification(`请先在时间线上选中一个片段。`);
    const targetDuration = parseFloat(trimMatch[1]);
    const clip = ctx.timeline?.tracks.flatMap((t: any) => t.clips).find((c: any) => c.id === ctx.selectedClipIds[0]);
    const plan = readyPlan(prompt, `将选中片段裁剪为 ${targetDuration} 秒`, [{
      id: nextCommandId(), type: 'trim_clip',
      payload: { clipId: ctx.selectedClipIds[0], timelineOut: (clip?.timelineIn ?? 0) + targetDuration, mode: 'right' },
      reason: `裁剪片段为 ${targetDuration} 秒`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `规则匹配: trim_clip, ${targetDuration} 秒`);
    return plan;
  }

  // "导出 MP4"
  if (lower.includes('导出 mp4') || lower.includes('导出mp4') || lower.includes('导出视频') || lower.includes('导出成片') || lower.includes('生成视频') || lower.includes('做视频')) {
    if (!ctx.timeline || ctx.timeline.tracks.flatMap((t: any) => t.clips).length === 0) return clarification(`时间线为空，无法导出。`);
    const plan = readyPlan(prompt, '导出 MP4 成片', [{
      id: nextCommandId(), type: 'export_final_video',
      payload: { format: 'mp4', resolution: '1080p', fps: 30, codec: 'h264', outputPath: '', openFolderAfterExport: true },
      reason: '导出 MP4 1080p 成片',
      requiresConfirmation: true, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `规则匹配: export_final_video`);
    return plan;
  }

  // "导出剪映草稿"
  if (lower.includes('导出剪映草稿') || lower.includes('导出草稿') || lower.includes('生成剪映草稿')) {
    if (!ctx.timeline || ctx.timeline.tracks.flatMap((t: any) => t.clips).length === 0) return clarification(`时间线为空，无法导出。`);
    if (!ctx.hasSkillExport) return clarification(`剪映 Skill 未配置或不可用。`);
    const plan = readyPlan(prompt, '导出剪映草稿', [{
      id: nextCommandId(), type: 'export_jianying_draft',
      payload: { outputPath: '', openInJianying: false, compatibleVersion: '5.9', includeSubtitles: true, includeAudio: true },
      reason: '导出剪映 Windows 5.9 草稿',
      requiresConfirmation: true, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `规则匹配: export_jianying_draft`);
    return plan;
  }

  // V0.7: selectKeywordAll — "选择所有素材中包含X的句子"
  const selectKwAll = lower.match(/选择所有素材中包含[「「"](.+?)[」」"]的句子/) ||
                      lower.match(/选择所有素材中包含"(.+?)"的句子/) ||
                      lower.match(/选择所有素材中包含(.+?)的句子/);
  if (selectKwAll) {
    const keyword = selectKwAll[1].trim();
    if (!ctx.hasMedia) return clarification(`请先导入视频素材。`);
    if (ctx.transcripts.length === 0) return clarification(`请先对视频进行转写。`);
    const allSegments = ctx.transcripts.flat();
    const matches = allSegments.filter((s) => s.text.includes(keyword));
    if (matches.length === 0) return clarification(`在所有素材中未找到包含"${keyword}"的句子。`);
    const ids = matches.map((s) => s.id);
    const plan = readyPlan(prompt, `跨素材选择 ${matches.length} 个包含"${keyword}"的句子`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: ids, targetTrackId: 'track_video_main', appendToTimeline: false },
      reason: `跨素材选择包含"${keyword}"的句子 (${matches.length} 条)`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], ['需要手动点击"添加到时间线"将选中文本生成片段']);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: selectKeywordAll "${keyword}", 找到 ${matches.length} 条`);
    return plan;
  }

  // V0.7: selectKeywordCurrent — "只选择当前素材中包含X的句子"
  const selectKwCur = lower.match(/只选择当前素材中包含[「「"](.+?)[」」"]的句子/) ||
                       lower.match(/只选择当前素材中包含"(.+?)"的句子/) ||
                       lower.match(/只选择当前素材中包含(.+?)的句子/);
  if (selectKwCur) {
    const keyword = selectKwCur[1].trim();
    if (!ctx.hasMedia) return clarification(`请先导入视频素材。`);
    if (!ctx.activeMediaId) return clarification(`请先在素材面板中点击一个视频素材。`);
    const allSegments = ctx.transcripts.flat();
    const matches = allSegments.filter((s: any) => s.text.includes(keyword));
    if (matches.length === 0) return clarification(`当前素材中未找到包含"${keyword}"的句子。`);
    const ids = matches.map((s: any) => s.id);
    const plan = readyPlan(prompt, `当前素材中选择 ${matches.length} 个包含"${keyword}"的句子`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: ctx.activeMediaId, transcriptSegmentIds: ids, targetTrackId: 'track_video_main', appendToTimeline: false },
      reason: `当前素材选择包含"${keyword}"的句子 (${matches.length} 条)`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], ['需要手动点击"添加到时间线"将选中文本生成片段']);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: selectKeywordCurrent "${keyword}", 找到 ${matches.length} 条`);
    return plan;
  }

  // V0.7: selectAllFromCurrent — "选择当前素材所有句子"
  if (lower.includes('选择当前素材所有句子')) {
    if (!ctx.hasMedia) return clarification(`请先导入视频素材。`);
    if (!ctx.activeMediaId) return clarification(`请先在素材面板中点击一个视频素材。`);
    const allSegments = ctx.transcripts.flat();
    if (allSegments.length === 0) return clarification(`当前素材没有转写内容。`);
    const ids = allSegments.map((s: any) => s.id);
    const plan = readyPlan(prompt, `选择当前素材所有 ${ids.length} 个句子`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: ctx.activeMediaId, transcriptSegmentIds: ids, targetTrackId: 'track_video_main', appendToTimeline: false },
      reason: `选择当前素材所有句子 (${ids.length} 条)`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: selectAllFromCurrent, ${ids.length} 条`);
    return plan;
  }

  // V0.7: orderByMedia / orderByTime — sorting commands
  if (lower.includes('按素材顺序生成时间线') || lower.includes('按文本出现顺序生成时间线')) {
    const segs = ctx.selectedSegments;
    if (!segs || segs.length === 0) return clarification(`请先在 TextPanel 中选择文本片段`);
    const order = lower.includes('按素材顺序生成时间线') ? 'media' : 'time';
    const ids = segs.map(s => s.segmentId);
    const plan = readyPlan(prompt, `按${order === 'media' ? '素材' : '文本出现'}顺序将 ${ids.length} 个片段添加到时间线`, [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: ids, targetTrackId: 'track_video_main', subtitleTrackId: 'track_subtitle_main', appendToTimeline: true, paddingBefore: 0.2, paddingAfter: 0.25, sortOrder: order },
      reason: `按${order === 'media' ? '素材' : '时间'}顺序添加 ${ids.length} 个片段`,
      requiresConfirmation: false, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: orderBy${order === 'media' ? 'Media' : 'Time'}, ${ids.length} 个片段`);
    return plan;
  }

  // V0.7: batchTranscribe — "批量转写"
  if (lower.includes('批量转写')) {
    if (!ctx.hasMedia) return clarification(`请先导入视频素材。`);
    if (ctx.mediaCount !== undefined && ctx.mediaCount <= 1) return clarification(`只有 1 个视频素材，无需批量转写，可直接对单个素材转写。`);
    const plan = clarification('当前版本暂不支持通过 AI 指令直接发起批量转写，请在文本区点击“批量转写”按钮执行。');
    addTrace(plan.id, 'planner', 'v0.7 规则匹配: batchTranscribe redirected to manual dialog');
    return plan;
  }


  // Beat sync / one-click sync
  if (includesAny(lower, BEAT_SYNC_KEYWORDS) || includesAny(lower, BGM_KEYWORDS)) {
    const isOneClick = lower.includes('一键');
    const hasTransition = includesAny(lower, TRANSITION_KEYWORDS);
    const mediaItems = (ctx.media ?? []).filter((item) => item.type === 'video');
    if (!ctx.hasMedia || mediaItems.length === 0) return clarification('请先导入视频素材。');
    const bgmMedia = (ctx.media ?? []).find((item) => item.type === 'audio' || item.type === 'music');
    if (!bgmMedia) return clarification('请先导入BGM音频素材。');

    if (isOneClick || hasTransition) {
      const plan = readyPlan(prompt, `一键卡点+转场: 自动检测节拍并对齐${hasTransition ? '，添加转场效果' : ''}`, [{
        id: nextCommandId(),
        type: 'one_click_sync',
        payload: {
          mediaId: mediaItems[0].id,
          bgmMediaId: bgmMedia.id,
          targetTrackId: 'track_video_main',
          transitionType: hasTransition ? 'auto' : undefined,
          syncMode: 'beat',
        },
        reason: '一键卡点对齐BGM节拍',
        requiresConfirmation: true,
        createdAt: new Date().toISOString(),
      }], ['节拍检测基于音频能量分析，可能需要手动微调。']);
      addTrace(plan.id, 'planner', `beat sync: one_click_sync, bgm=${bgmMedia.id}`);
      return plan;
    }

    const plan = readyPlan(prompt, '检测BGM节拍并对齐视频片段', [{
      id: nextCommandId(),
      type: 'beat_sync',
      payload: {
        mediaId: mediaItems[0].id,
        bgmMediaId: bgmMedia.id,
        targetTrackId: 'track_video_main',
        sensitivity: 'medium',
        snapToBeat: true,
      },
      reason: '卡点对齐BGM节拍',
      requiresConfirmation: true,
      createdAt: new Date().toISOString(),
    }], ['节拍检测基于音频能量分析，可能需要手动微调。']);
    addTrace(plan.id, 'planner', `beat sync: detect+align, bgm=${bgmMedia.id}`);
    return plan;
  }


  // Action-based planning (高光, 精华, 去掉废话, 压缩, etc.)
  const detectedAction = Object.entries(ACTION_KEYWORDS).find(([, keywords]) => includesAny(lower, keywords));
  if (detectedAction) {
    const [actionId] = detectedAction;
    switch (actionId) {
      case 'highlight': {
        if (!ctx.hasMedia) return clarification('请先导入视频素材。');
        if (allPlannerSegments.length === 0) return clarification('请先转写素材，再提取高光片段。');
        const highlightKeywords = ['重点', '亮点', '关键', '核心', '推荐', '最好', '精彩', '高光'];
        const matches = allPlannerSegments.filter((segment) => includesAny(segment.text, highlightKeywords) || segment.text.length >= 20);
        if (matches.length === 0) return clarification('没有找到明显的高光片段，你可以手动选择需要的句子。');
        const plan = createRoughCutPlan(prompt, 'keyword', '高光', matches, true, ['高光提取基于关键词和句长，可能不完全准确，请预览后确认。']);
        addTrace(plan.id, 'planner', `action highlight, ${matches.length} segments`);
        return plan;
      }
      case 'remove_filler': {
        if (!ctx.hasMedia) return clarification('请先导入视频素材。');
        if (allPlannerSegments.length === 0) return clarification('请先转写素材，再筛选废话候选。');
        const matches = allPlannerSegments.filter((segment) => isFillerCandidate(segment.text));
        if (matches.length === 0) return clarification('没有找到明显废话候选。你可以手动选择需要删除的句子。');
        const plan = createRoughCutPlan(prompt, 'filler_candidate', FILLER_WORDS.join(' / '), matches, false, ['这些只是文本规则识别出的候选片段，不会自动删除。请预览后再决定是否加入时间线或手动删除。']);
        addTrace(plan.id, 'planner', `action remove_filler, ${matches.length} segments`);
        return plan;
      }
      case 'compress': {
        if (!ctx.hasMedia) return clarification('请先导入视频素材。');
        if (allPlannerSegments.length === 0) return clarification('请先转写素材，再进行压缩。');
        const keyword = quotedText(prompt) || '重点';
        const matches = allPlannerSegments.filter((segment) => includesAny(segment.text, ['重点', '亮点', '关键', '核心', '推荐', '最好']) || segment.text.length >= 15);
        if (matches.length === 0) return clarification('没有找到可压缩的核心内容。');
        const plan = createRoughCutPlan(prompt, 'keyword', keyword, matches, true, ['压缩模式仅保留较长或关键句子，可能遗漏细节。']);
        addTrace(plan.id, 'planner', `action compress, ${matches.length} segments`);
        return plan;
      }
      case 'reorder': {
        if (!ctx.selectedSegments || ctx.selectedSegments.length === 0) return clarification('请先在文本区选中要重排的片段。');
        const ids = ctx.selectedSegments.map(s => s.segmentId);
        const plan = readyPlan(prompt, `重排 ${ids.length} 个片段的顺序`, [{
          id: nextCommandId(), type: 'create_clip_from_transcript',
          payload: { mediaId: '', transcriptSegmentIds: ids, targetTrackId: 'track_video_main', appendToTimeline: true, sortOrder: 'time' },
          reason: `重排 ${ids.length} 个片段`,
          requiresConfirmation: true, createdAt: new Date().toISOString(),
        }], ['当前按文本出现顺序重排，如需自定义顺序请手动调整。']);
        addTrace(plan.id, 'planner', `action reorder, ${ids.length} segments`);
        return plan;
      }
      case 'add_subtitles': {
        if (!ctx.hasMedia) return clarification('请先导入视频素材。');
        if (allPlannerSegments.length === 0) return clarification('请先转写素材，再添加字幕。');
        const plan = readyPlan(prompt, '为转写文本生成字幕轨道', [{
          id: nextCommandId(), type: 'create_clip_from_transcript',
          payload: { mediaId: '', transcriptSegmentIds: allPlannerSegments.map(s => s.id), targetTrackId: 'track_subtitle_main', appendToTimeline: true },
          reason: '根据转写文本生成字幕',
          requiresConfirmation: true, createdAt: new Date().toISOString(),
        }], ['字幕基于转写文本自动生成，可能需要手动校对。']);
        addTrace(plan.id, 'planner', `action add_subtitles, ${allPlannerSegments.length} segments`);
        return plan;
      }
    }
  }

  // fallback
  const plan: AiCommandPlan = {
    id: nextPlanId(), status: 'unsupported', userPrompt: prompt, summary: '', commands: [],
    clarificationMessage: '暂不支持该指令。支持的指令：按分镜切素材、卡点/加BGM、去掉沉默和停顿/去废话、删除第N个片段、清空时间线、剪成N秒、导出MP4/视频、导出剪映草稿。建议切换到 LLM 模式以支持更自然的语言。',
    warnings: [], risks: [], requiresConfirmation: false, createdAt: new Date().toISOString(),
  };
  addTrace(plan.id, 'planner', `无法匹配任何规则: "${prompt}"`);
  return plan;
}

function readyPlan(prompt: string, summary: string, commands: AiCommandEnvelope[], warnings: string[], doubleConfirm = false): AiCommandPlan {
  const sorted = [...commands].sort((a, b) => {
    const aIsExport = a.type === 'export_final_video' || a.type === 'export_jianying_draft';
    const bIsExport = b.type === 'export_final_video' || b.type === 'export_jianying_draft';
    return aIsExport === bIsExport ? 0 : aIsExport ? 1 : -1;
  });
  return { id: nextPlanId(), status: 'ready', userPrompt: prompt, summary, commands: sorted, warnings, risks: [], requiresConfirmation: true, requiresDoubleConfirm: doubleConfirm, createdAt: new Date().toISOString() };
}

function clarification(message: string): AiCommandPlan {
  return { id: nextPlanId(), status: 'needs_clarification', userPrompt: '', summary: '', commands: [], clarificationMessage: message, warnings: [], risks: [], requiresConfirmation: false, createdAt: new Date().toISOString() };
}

export const ruleBasedPlanner: CommandPlannerProvider = {
  id: 'rule-based',
  name: 'Rule-Based Planner',
  async plan(input: CommandPlannerInput): Promise<AiCommandPlan> {
    return parseUserPrompt(input.userPrompt, input.context);
  },
};
