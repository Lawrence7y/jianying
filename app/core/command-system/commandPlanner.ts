import type { AiCommandEnvelope, AiCommandPlan, AiCommandPlanStatus } from './commandTypes';
import type { Timeline, MediaClip } from '../timeline-model/types';
import type { TranscriptSegment, SelectedSegment } from '../project-model/projectTypes';
import type { VisualSummary } from '../visual-summarizer';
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
  media?: Array<{ id: string; name: string; type: string; duration?: number }>;
  // V0.9: visual summaries for vision-capable LLMs
  visualSummaries?: VisualSummary[];
}

function nextPlanId(): string { return `plan_${Date.now().toString(36)}`; }
function nextCommandId(): string { return `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }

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

const STYLE_KEYWORDS: Record<string, string[]> = {
  douyin: ['抖音', '卡点', '节奏感', '短平快', '爆款'],
  cinematic: ['电影感', '大片', '慢镜头', '大气', '质感'],
  vlog: ['vlog', '日常', '生活', '轻松', '温馨'],
  tutorial: ['教程', '教学', '步骤', '讲解', '干货'],
  funny: ['搞笑', '沙雕', '鬼畜', '魔性', '整活'],
};

const ACTION_KEYWORDS: Record<string, string[]> = {
  highlight: ['高光', '精彩', '亮点', '最好看的', '精华'],
  remove_filler: ['去掉', '删除', '剪掉', '废话', '停顿', '空白'],
  compress: ['压缩', '缩短', '精简', '太长了', '冗长'],
  reorder: ['重排', '调整顺序', '先', '后', '顺序'],
  add_subtitles: ['加字幕', '加标题', '加文字'],
  generate_title: ['起标题', '取名字', '标题'],
};

const STYLE_ACTION_HINTS: Record<string, { summary: string; warnings: string[] }> = {
  douyin: {
    summary: '提取精彩片段，压缩到15-60秒，快节奏剪辑',
    warnings: ['当前只会生成基础串接草案，不会自动卡点或配BGM；如需更强节奏感，请补充音乐或时长要求。'],
  },
  cinematic: {
    summary: '筛选有电影质感的片段，建议添加慢镜头和调色',
    warnings: ['自动慢镜头和调色为建议项，需手动在剪辑软件中应用。'],
  },
  vlog: {
    summary: '选取日常温馨片段，轻松节奏排列',
    warnings: ['当前仅按文本语义筛选，不会自动配乐或加转场。'],
  },
  tutorial: {
    summary: '去除废话和停顿，保留核心教学步骤，建议加字幕',
    warnings: ['填充词检测基于文本规则，可能误判，请预览后确认。'],
  },
  funny: {
    summary: '提取搞笑/魔性片段，快节奏拼接',
    warnings: ['搞笑片段筛选基于关键词，效果取决于素材内容质量。'],
  },
};

const FILLER_WORDS = ['嗯', '啊', '呃', '然后', '就是', '那个', '这个', '其实'];
const STRONG_FILLER_STARTERS = ['嗯', '啊', '呃', '然后', '就是', '那个'];

const BEAT_SYNC_KEYWORDS = ['卡点', '踩点', '对齐节拍', '节奏剪辑', '一键卡点'];
const BGM_KEYWORDS = ['配乐', '配BGM', '加背景音乐', '背景音乐'];
const TRANSITION_KEYWORDS = ['加转场', '转场效果', '过渡效果'];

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

function isShortVideoStylePrompt(lower: string): boolean {
  const mentionsEditing = lower.includes('\u526A\u8F91') || lower.includes('\u505A\u6210') || lower.includes('\u751F\u6210');
  const mentionsStyle = lower.includes('\u6296\u97F3') || lower.includes('\u77ED\u89C6\u9891') || lower.includes('\u821E\u8E48\u89C6\u9891') || lower.includes('\u5361\u70B9');
  return mentionsEditing && mentionsStyle;
}

function createShortVideoAssemblyPlan(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const mediaItems = (ctx.media ?? []).filter((item) => item.type === 'video');
  if (!ctx.hasMedia || mediaItems.length === 0) {
    return clarification('请先导入可用的视频素材，再生成短视频草案。');
  }

  const ranges = mediaItems.map((item) => ({
    mediaId: item.id,
    sourceIn: 0,
    sourceOut: Math.max(1.5, Math.min(item.duration ?? 4, 4)),
  }));

  const plan = readyPlan(prompt, `先按短视频节奏拼接 ${ranges.length} 个素材片段，生成抖音风格舞蹈视频草案`, [{
    id: nextCommandId(),
    type: 'create_clips_from_ranges',
    payload: {
      mediaId: '',
      ranges,
      targetTrackId: 'track_video_main',
      appendToTimeline: true,
    },
    reason: '先顺序拼接每个素材的开头片段，生成可继续细调的短视频草案',
    requiresConfirmation: true,
    createdAt: new Date().toISOString(),
  }], ['当前只会生成基础串接草案，不会自动卡点、配 BGM 或添加转场；如需更强风格化效果，请再补充节奏、时长或音乐要求。']);
  addTrace(plan.id, 'planner', `short-video style assembly, ${ranges.length} media ranges`);
  return plan;
}

export function parseUserPrompt(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const lower = prompt.toLowerCase().trim();

  if (isShortVideoStylePrompt(lower)) {
    return createShortVideoAssemblyPlan(prompt, ctx);
  }

  // Media-assembly prompts: put all imported media onto timeline
  if ((lower.includes('素材') && lower.includes('放到时间线')) || lower.includes('拖到轨道')) {
    const mediaItems = (ctx.media ?? []).filter((item) => item.type === 'video');
    if (!ctx.hasMedia || mediaItems.length === 0) return clarification('请先导入可用的视频素材。');
    const ranges = mediaItems.map((item) => ({
      mediaId: item.id,
      sourceIn: 0,
      sourceOut: Math.max(1.5, Math.min(item.duration ?? 4, 4)),
    }));
    const plan = readyPlan(prompt, `将 ${ranges.length} 个素材片段添加到时间线`, [{
      id: nextCommandId(),
      type: 'create_clips_from_ranges',
      payload: { mediaId: '', ranges, targetTrackId: 'track_video_main', appendToTimeline: true },
      reason: `将 ${ranges.length} 个素材片段添加到时间线`,
      requiresConfirmation: true,
      createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `media assembly: ${ranges.length} media ranges`);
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
  const selectMatch = lower.match(/选择包含[「「](.+?)[」」]的句子/) ||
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
  if (lower.includes('导出 mp4') || lower.includes('导出视频') || lower.includes('导出成片') || lower.includes('生成视频') || lower.includes('做视频')) {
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

  // Auto transition
  if (includesAny(lower, TRANSITION_KEYWORDS)) {
    if (!ctx.timeline) return clarification('时间线为空，无法添加转场。');
    const allClipIds = ctx.timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.id));
    if (allClipIds.length < 2) return clarification('至少需要2个片段才能添加转场。');
    const plan = readyPlan(prompt, '为片段之间添加转场效果', [{
      id: nextCommandId(),
      type: 'auto_transition',
      payload: {
        clipIds: allClipIds,
        transitionType: 'auto',
        duration: 0.5,
      },
      reason: '自动添加转场效果',
      requiresConfirmation: true,
      createdAt: new Date().toISOString(),
    }], ['自动选择的转场效果可能需要手动调整。']);
    addTrace(plan.id, 'planner', `auto transition: ${allClipIds.length} clips`);
    return plan;
  }

  // Style-based planning (抖音风格, 电影感, vlog, etc.)
  const detectedStyle = Object.entries(STYLE_KEYWORDS).find(([, keywords]) => includesAny(lower, keywords));
  if (detectedStyle) {
    const [styleId] = detectedStyle;
    const hints = STYLE_ACTION_HINTS[styleId] ?? STYLE_ACTION_HINTS.douyin;
    const mediaItems = (ctx.media ?? []).filter((item) => item.type === 'video');
    if (!ctx.hasMedia || mediaItems.length === 0) {
      return clarification('请先导入可用的视频素材，再按风格生成剪辑方案。');
    }
    const ranges = mediaItems.map((item) => ({
      mediaId: item.id,
      sourceIn: 0,
      sourceOut: Math.max(1.5, Math.min(item.duration ?? 4, 4)),
    }));
    const plan = readyPlan(prompt, hints.summary, [{
      id: nextCommandId(),
      type: 'create_clips_from_ranges',
      payload: {
        mediaId: '',
        ranges,
        targetTrackId: 'track_video_main',
        appendToTimeline: true,
      },
      reason: `风格剪辑: ${styleId}`,
      requiresConfirmation: true,
      createdAt: new Date().toISOString(),
    }], hints.warnings);
    addTrace(plan.id, 'planner', `style-based plan: ${styleId}, ${ranges.length} media ranges`);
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
        const matches = allPlannerSegments.filter((segment) => includesAny(segment.text, TOPIC_KEYWORDS.highlight) || segment.text.length >= 15);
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
      case 'generate_title': {
        if (allPlannerSegments.length === 0) return clarification('请先转写素材或生成粗剪后，再生成标题建议。');
        const previewText = allPlannerSegments.slice(0, 6).map((segment) => segment.text).join(' ');
        const firstTopic = allPlannerSegments.find((segment) => segment.text.length >= 6)?.text.slice(0, 16) || ctx.projectName || '视频';
        const summaryText = previewText.length > 80 ? `${previewText.slice(0, 80)}...` : previewText;
        const plan: AiCommandPlan = {
          id: nextPlanId(), status: 'ready', userPrompt: prompt, summary: '生成标题建议',
          commands: [], warnings: ['标题建议仅供参考，不会写入项目文件。'], risks: [],
          requiresConfirmation: false,
          generatedText: {
            titles: [`${firstTopic}：快速看懂核心流程`, `新手也能完成的${ctx.projectName || '视频'}剪辑思路`, `3 分钟梳理：${firstTopic}`],
            summary: summaryText,
          },
          createdAt: new Date().toISOString(),
        };
        addTrace(plan.id, 'planner', `action generate_title`);
        return plan;
      }
    }
  }

  // fallback
  const plan: AiCommandPlan = {
    id: nextPlanId(), status: 'unsupported', userPrompt: prompt, summary: '', commands: [],
    clarificationMessage: '暂不支持该指令。支持的指令：选择包含XX的句子、添加到时间线/生成片段、删除第N个片段、清空时间线、剪成N秒、导出MP4/视频、导出剪映草稿/生成剪映草稿。建议切换到 LLM 模式以支持更自然的语言。',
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
