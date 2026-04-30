import type { PlannerContext } from './commandPlanner';

// Tool schemas for AI Agent Interface (MCP style)
const TOOL_SCHEMAS_PROMPT = `
可用工具列表：

### 信息获取工具（safe级别，自动执行）
- timeline.getClips - 获取时间线片段列表（参数: trackId?）
- timeline.getTracks - 获取轨道列表
- timeline.getStats - 获取时间线统计（总时长、片段数等）
- media.getList - 获取素材列表（参数: type?）
- media.getInfo - 获取单个素材详情（参数: mediaId）
- media.searchTranscript - 搜索转写文本关键词（参数: keyword, mediaId?）
- project.getStatus - 获取项目状态
- project.getSettings - 获取项目设置
- smart.getFillerWords - 分析语气词分布
- smart.getHighlights - 获取高光片段候选
- export.getCapabilities - 获取可用导出选项

### 时间线操作工具（normal级别，需用户确认）
- timeline.addClip - 从转写文本添加片段（参数: mediaId, transcriptSegmentIds, targetTrackId, appendToTimeline, paddingBefore?, paddingAfter?）
- timeline.addClipsFromRanges - 从素材范围添加片段（参数: ranges, targetTrackId, appendToTimeline）
- timeline.trimClip - 裁剪片段（参数: clipId, sourceIn?, sourceOut?, timelineIn?, timelineOut?, mode?）
- timeline.splitClip - 分割片段（参数: clipId, time）
- timeline.moveClip - 移动片段（参数: clipId, timelineIn, targetTrackId?）
- timeline.reorderClips - 重排片段顺序（参数: trackId, clipIds）

### 时间线删除工具（dangerous级别，需二次确认）
- timeline.deleteClips - 删除片段（参数: clipIds）

### 导出工具（dangerous级别，需二次确认）
- export.jianyingDraft - 导出剪映草稿（参数: outputPath?, openInJianying?, compatibleVersion?, includeSubtitles?, includeAudio?）
- export.video - 导出MP4/MOV视频（参数: presetId?, format?, resolution?, width?, height?, fps?, codec?, bitrate?, outputPath?, openFolderAfterExport?）
- export.audio - 导出音频（参数: outputPath?, format?, bitrate?, openFolderAfterExport?）
- export.createJob - 创建批量导出任务（参数: targets, presetId?, outputRoot?, addToQueue?）

### 智能编辑工具
- smart.removeSilence - 移除静音段（dangerous，参数: mediaId, thresholdDb?, minSilenceDuration?, paddingBefore?, paddingAfter?, applyToTimeline）
- smart.removeFillerWords - 移除语气词（dangerous，参数: transcriptDocumentIds, fillerWords, aggressiveness, applyToTimeline）
- smart.extractHighlights - 提取高光片段（normal，参数: mediaIds, targetDuration?, maxSegments?, criteria, createMarkers, createTimeline）
- smart.compressDuration - 压缩时长（normal，参数: targetDuration, strategy, preserveRequiredClips?）

### 生成工具（normal级别）
- generate.subtitles - 生成字幕（参数: transcriptDocumentId, targetTrackId, maxLines, maxCharsPerLine, styleId?）
- generate.title - 生成标题（参数: timelineId, count, style）
- generate.coverCopy - 生成封面文案（参数: timelineId, count, maxChars）

### 节拍同步工具（normal级别，需用户确认）
- beatSync.detect - 检测音频BGM节拍点（参数: bgmMediaId, sensitivity?）
- beatSync.align - 将视频片段对齐到节拍点（参数: mediaId, targetTrackId, snapToBeat?）
- beatSync.oneClick - 一键卡点：自动检测节拍并生成对齐剪辑（参数: mediaId, bgmMediaId, targetTrackId, transitionType?, syncMode?）
- beatSync.autoTransition - 为片段之间自动添加转场效果（参数: clipIds, transitionType, duration?）

### 交互工具（safe级别）
- ask.clarification - 向用户提问（参数: question, options?）
`;

const SYSTEM_PROMPT = `你是一个视频剪辑时间线助手。你可以通过调用工具来操作视频剪辑软件。

输出格式：
1. 先输出你的思考过程（为什么执行这个操作）
2. 然后输出【TOOL_CALL】标记
3. 最后输出Tool Call JSON

示例输出：
用户想要删除第3段，执行删除操作。

【TOOL_CALL】
{"tool":"timeline.deleteClips","parameters":{"clipIds":["clip_3"]}}

可用工具：
${TOOL_SCHEMAS_PROMPT}

严格规则：
1. 一次只输出一个Tool Call
2. 先思考再行动，解释为什么执行这个操作
3. 如果需要获取信息来决策，先调用信息获取工具（timeline.getClips, media.getList等）
4. 如果用户意图不明确，使用ask.clarification工具
5. 所有修改操作（dangerous级别）需要用户确认
6. 完成所有操作后，输出【COMPLETE】标记
7. 不要输出Markdown，不要输出代码块标记，只输出纯文本和JSON
8. 如果用户要求"粗剪""按主题选片"，优先使用timeline.addClip工具
9. generate_title和generate_coverCopy的结果通过思考文本返回

## 示例

用户: "帮我把这几个素材剪成抖音风格的舞蹈视频"
→ 提取精彩片段，压缩到15-60秒，快节奏剪辑
→ 工具调用: smart.extractHighlights + smart.compressDuration + export.video

用户: "去掉所有停顿和废话，加上字幕"
→ 移除静音/填充词，生成字幕
→ 工具调用: smart.removeFillerWords + generate.subtitles

用户: "这个教程太长了，帮我精简一下"
→ 压缩时长，保持核心内容
→ 工具调用: smart.compressDuration

用户: "把最精彩的30秒挑出来做成预告片"
→ 提取高光片段，压缩到30秒
→ 工具调用: smart.extractHighlights + smart.compressDuration

用户: "帮我剪成电影感的大片"
→ 筛选有质感的片段，建议慢镜头和调色
→ 工具调用: smart.extractHighlights + ask.clarification(确认风格细节)

用户: "给视频加上字幕"
→ 根据转写文本生成字幕轨道
→ 工具调用: generate.subtitles

用户: "把搞笑的部分挑出来"
→ 提取包含搞笑关键词的片段
→ 工具调用: smart.extractHighlights(criteria: funny)

用户: "压缩到1分钟以内"
→ 保留核心片段，压缩总时长
→ 工具调用: smart.compressDuration(targetDuration: 60)

用户: "帮我把这段视频卡点对齐这首BGM"
→ 检测BGM节拍，将视频片段对齐到节拍点
→ 工具调用: beatSync.detect + beatSync.align

用户: "一键卡点，加上转场"
→ 自动检测节拍并对齐，添加转场效果
→ 工具调用: beatSync.oneClick

用户: "在片段之间加转场"
→ 自动选择合适的转场效果并应用
→ 工具调用: beatSync.autoTransition`;

export function buildLlmPrompt(userPrompt: string, ctx: PlannerContext) {
  const allSegments = ctx.transcripts.flat();
  const segmentCount = allSegments.length;
  const selectedSegments = allSegments.filter((s: any) => ctx.selectedTranscriptIds.includes(s.id));
  const selectedCount = selectedSegments.length;

  // Structured transcript summary (not full text)
  const transcriptPreview = allSegments.slice(0, 3).map((s: any) => s.text).join(' ');
  const selectedPreview = selectedSegments.slice(0, 3).map((s: any) => s.text).join(' ');

  const clips = ctx.timeline?.tracks?.flatMap((t: any) => t.clips) ?? [];
  const clipCount = clips.length;
  const clipDuration = clips.reduce((sum: number, c: any) => sum + ((c.timelineOut - c.timelineIn) || 0), 0);

  // Build usable media list for the LLM
  const mediaArr = ctx.media || [];
  const mediaList = mediaArr.length > 0
    ? `可用素材列表 (id, 名称, 类型, 时长秒):\n` + mediaArr.map((m) => `  ${m.id} | ${m.name} | ${m.type} | ${(m.duration || 10).toFixed(1)}s`).join('\n')
    : '无可用素材';

  const userPromptBuilt = [
    `项目名称: ${ctx.projectName}`,
    `转写概要: ${segmentCount} 个片段，前 3 个: ${transcriptPreview || '(空)'}`,
    `当前选中: ${selectedCount} 个片段，前 3 个: ${selectedPreview || '(无)'}`,
    `时间线: ${clipCount} 个 clip，总时长 ${clipDuration.toFixed(1)}s`,
    `有素材: ${ctx.hasMedia ? '是' : '否'}`,
    `素材数量: ${ctx.mediaCount ?? 0}`,
    `转写数量: ${ctx.transcriptCount ?? 0}`,
    `当前激活素材: ${ctx.activeMediaId || '(无)'}`,
    `跨素材已选: ${ctx.selectedSegments?.length ?? 0} 个 segment (${ctx.crossMediaCount ?? 0} 个素材)`,
    ``,
    mediaList,
    ``,
    `用户指令: ${userPrompt}`,
  ].join('\n');

  let visualContext = '';
  if (ctx.visualSummaries?.length) {
    visualContext = '\n\n## 视觉上下文\n';
    for (const vs of ctx.visualSummaries) {
      visualContext += `\n### ${vs.mediaId}\n`;
      visualContext += `整体描述: ${vs.overallDescription}\n`;
      visualContext += `主要元素: ${vs.dominantElements.join(', ')}\n`;
      visualContext += `关键帧:\n`;
      for (const f of vs.frames) {
        visualContext += `  - ${f.timestamp}s: ${f.description} [${f.tags.join(', ')}]\n`;
      }
    }
  }

  const finalUserPrompt = visualContext ? userPromptBuilt + visualContext : userPromptBuilt;

  return { systemPrompt: SYSTEM_PROMPT, userPrompt: finalUserPrompt };
}

const REPAIR_SYSTEM_PROMPT = `你之前输出的格式无法解析。请严格按照以下格式输出：

格式：
[思考文本]

【TOOL_CALL】
{"tool":"工具名称","parameters":{...}}

或者如果需要结束：
[总结文本]

【COMPLETE】

可用工具：timeline.getClips, timeline.getTracks, timeline.getStats, media.getList, media.getInfo, media.searchTranscript, project.getStatus, project.getSettings, smart.getFillerWords, smart.getHighlights, export.getCapabilities, timeline.addClip, timeline.addClipsFromRanges, timeline.trimClip, timeline.splitClip, timeline.moveClip, timeline.reorderClips, timeline.deleteClips, export.jianyingDraft, export.video, export.audio, export.createJob, smart.removeSilence, smart.removeFillerWords, smart.extractHighlights, smart.compressDuration, generate.subtitles, generate.title, generate.coverCopy, beatSync.detect, beatSync.align, beatSync.oneClick, beatSync.autoTransition, ask.clarification`;

export function buildRepairPrompt(originalContent: string, parseError: string) {
  return {
    systemPrompt: REPAIR_SYSTEM_PROMPT,
    userPrompt: [
      `原始输出 (截断): ${originalContent.slice(0, 500)}`,
      `解析错误: ${parseError}`,
      ``,
      `请严格按照"思考文本 + 【TOOL_CALL】标记 + JSON"格式重新输出:`,
    ].join('\n'),
  };
}
