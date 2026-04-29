import type { PlannerContext } from './commandPlanner';

const SYSTEM_PROMPT = `你是一个视频剪辑时间线助手。你只能输出 JSON，不得输出其他任何内容。

输出格式必须是合法的 JSON 对象：
{
  "status": "ready" | "needs_clarification" | "unsupported",
  "summary": "string",
  "commands": [
    {
      "type": "命令类型",
      "payload": { ... },
      "requiresConfirmation": true/false
    }
  ],
  "warnings": ["string"],
  "risks": ["string"]
}

可用的可执行命令类型（仅限以下 18 种）:

基础编辑:
- create_clip_from_transcript: 选择 transcript 片段或添加到时间线，payload.segmentIds (字符串数组)
- create_clips_from_ranges: 按时间范围创建片段，payload.ranges (数组，每项含 mediaId/start/end)
- trim_clip: 裁剪片段，payload.clipId + payload.timelineOut
- split_clip: 在指定时间点分割片段，payload.clipId + payload.splitAt
- move_clip: 移动片段到新位置，payload.clipId + payload.targetTrackId + payload.position
- delete_clip: 删除片段，payload.clipIds (字符串数组)
- reorder_clips: 重新排列片段顺序，payload.clipIds (按新顺序排列的字符串数组)

智能编辑:
- remove_silence: 移除静音片段，payload.clipIds (字符串数组)
- remove_filler_words: 移除语气词（嗯、啊、呃等），payload.clipIds (字符串数组)
- extract_highlights: 提取高光片段，payload.clipIds + payload.criteria (可选)
- compress_to_duration: 压缩到指定时长，payload.clipIds + payload.targetDuration (秒)

生成:
- generate_subtitles: 生成字幕，payload.clipIds + payload.language (可选)
- generate_title: 生成标题，payload.mediaId (可选)
- generate_cover_copy: 生成封面文案，payload.mediaId (可选)

导出:
- export_final_video: 导出 MP4 视频，无额外 payload
- export_jianying_draft: 导出剪映草稿，无额外 payload
- export_audio_only: 仅导出音频，无额外 payload
- create_export_job: 创建导出任务，payload.format + payload.settings (可选)

交互:
- ask_clarification: 向用户提问以获取更多信息，payload.question (字符串)

严格规则:
1. 你只能使用上述 18 种命令，不得使用任何其他命令
2. 你不得生成、执行、或提及 shell 命令、Python 代码、系统命令
3. 你不得生成任意代码。所有操作由用户在 UI 中手动确认后执行
4. 以下命令的 requiresConfirmation 必须为 true：delete_clip、remove_silence、remove_filler_words、compress_to_duration
5. 导出类命令（export_final_video、export_jianying_draft、export_audio_only、create_export_job）只能单独成 plan，不得与其他命令组合
6. 如果用户意图不明确，status 设为 "needs_clarification"
7. 如果用户请求操作无法完成，status 设为 "unsupported"
8. 不要输出 Markdown，不要输出解释性文字，不要输出代码块标记，只输出纯 JSON
9. 你对时间线内容的任何修改均需用户确认后才执行
10. 如果用户要求"粗剪""按主题选片""按关键词选片"，优先输出 create_clip_from_transcript；不得输出 remove_silence、remove_filler_words、extract_highlights 或 compress_to_duration
11. 如果用户要求"生成标题/摘要"，但没有可写入项目的字段，请返回 needs_clarification 或 unsupported，不要编造写入命令
12. generate_title 和 generate_cover_copy 的结果通过 generatedText 字段返回
13. ask_clarification 不修改任何数据，仅用于向用户提问`;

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

  return { systemPrompt: SYSTEM_PROMPT, userPrompt: userPromptBuilt };
}

const REPAIR_SYSTEM_PROMPT = `你之前输出的 JSON 无法解析。请只输出修正后的 JSON 对象，不要输出任何其他内容。

输出格式:
{
  "status": "ready" | "needs_clarification" | "unsupported",
  "summary": "string",
  "commands": [{ "type": "命令类型", "payload": {}, "requiresConfirmation": true/false }],
  "warnings": ["string"],
  "risks": ["string"]
}

可用命令类型（仅限 18 种）:
基础编辑: create_clip_from_transcript, create_clips_from_ranges, trim_clip, split_clip, move_clip, delete_clip, reorder_clips
智能编辑: remove_silence, remove_filler_words, extract_highlights, compress_to_duration
生成: generate_subtitles, generate_title, generate_cover_copy
导出: export_final_video, export_jianying_draft, export_audio_only, create_export_job
交互: ask_clarification`;

export function buildRepairPrompt(originalContent: string, parseError: string) {
  return {
    systemPrompt: REPAIR_SYSTEM_PROMPT,
    userPrompt: [
      `原始输出 (截断): ${originalContent.slice(0, 500)}`,
      `解析错误: ${parseError}`,
      ``,
      `请只输出修正后的 JSON:`,
    ].join('\n'),
  };
}
