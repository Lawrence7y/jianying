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

可用的可执行命令类型（仅限以下 6 种；粗剪也必须用这些安全命令表达）:
- create_clip_from_transcript: 选择 transcript 片段或添加到时间线
- delete_clip: 删除片段，payload.clipIds (字符串数组)
- trim_clip: 裁剪片段，payload.clipId + payload.timelineOut
- create_clips_from_ranges: 按时间范围创建片段
- export_final_video: 导出 MP4 视频
- export_jianying_draft: 导出剪映草稿

严格规则:
1. 你只能使用上述 6 种命令，不得使用任何其他命令
2. 你不得生成、执行、或提及 shell 命令、Python 代码、系统命令
3. 你不得生成任意代码。所有操作由用户在 UI 中手动确认后执行
4. delete_clip 命令的 requiresConfirmation 必须为 true
5. 导出类命令（export_final_video、export_jianying_draft）只能单独成 plan，不得与其他命令组合
6. 如果用户意图不明确，status 设为 "needs_clarification"
7. 如果用户请求操作无法完成，status 设为 "unsupported"
8. 不要输出 Markdown，不要输出解释性文字，不要输出代码块标记，只输出纯 JSON
9. 你对时间线内容的任何修改均需用户确认后才执行
10. 如果用户要求“粗剪”“按主题选片”“按关键词选片”，优先输出 create_clip_from_transcript；不得输出 remove_silence、remove_filler_words、extract_highlights 或 compress_to_duration
11. 如果用户要求“生成标题/摘要”，但没有可写入项目的字段，请返回 needs_clarification 或 unsupported，不要编造写入命令`;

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

可用命令类型（仅限）: create_clip_from_transcript, delete_clip, trim_clip, create_clips_from_ranges, export_final_video, export_jianying_draft`;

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
