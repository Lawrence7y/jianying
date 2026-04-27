import type { AiCommandEnvelope, AiCommandPlan, AiCommandPlanStatus } from './commandTypes';
import type { Timeline, MediaClip } from '../timeline-model/types';
import type { TranscriptSegment, SelectedSegment } from '../project-model/projectTypes';
import { addTrace } from './commandTrace';

export interface CommandPlannerProvider {
  id: string;
  name: string;
  plan(input: CommandPlannerInput): Promise<AiCommandPlan>;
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
}

function nextPlanId(): string { return `plan_${Date.now().toString(36)}`; }
function nextCommandId(): string { return `cmd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`; }

export function parseUserPrompt(prompt: string, ctx: PlannerContext): AiCommandPlan {
  const lower = prompt.toLowerCase().trim();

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
  if (lower.includes('添加到时间线') || lower.includes('加入时间线') || lower.includes('生成片段')) {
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
  if (lower.includes('导出 mp4') || lower.includes('导出视频') || lower.includes('导出成片')) {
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
  if (lower.includes('导出剪映草稿') || lower.includes('导出草稿')) {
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
    const plan = readyPlan(prompt, '批量转写所有视频素材', [{
      id: nextCommandId(), type: 'create_clip_from_transcript',
      payload: { mediaId: '', transcriptSegmentIds: [], targetTrackId: '', appendToTimeline: false },
      reason: '发起批量转写任务',
      requiresConfirmation: true, createdAt: new Date().toISOString(),
    }], []);
    addTrace(plan.id, 'planner', `v0.7 规则匹配: batchTranscribe`);
    return plan;
  }

  // fallback
  const plan: AiCommandPlan = {
    id: nextPlanId(), status: 'unsupported', userPrompt: prompt, summary: '', commands: [],
    clarificationMessage: '暂不支持该指令。支持的指令：选择包含XX的句子、添加到时间线、删除第N个片段、清空时间线、剪成N秒、导出MP4、导出剪映草稿。',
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
