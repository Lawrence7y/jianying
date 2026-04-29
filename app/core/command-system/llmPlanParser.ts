export interface LlmParseResult {
  ok: boolean;
  data?: {
    status: string;
    summary: string;
    commands: any[];
    warnings: string[];
    risks: string[];
  };
  error?: string;
  raw?: string;
  filteredCommands?: number;
}

const VALID_STATUSES = ['ready', 'needs_clarification', 'unsupported'];

const TOOL_TO_COMMAND_MAP: Record<string, string> = {
  'timeline.addClip': 'create_clip_from_transcript',
  'timeline.addClipsFromRanges': 'create_clips_from_ranges',
  'timeline.trimClip': 'trim_clip',
  'timeline.splitClip': 'split_clip',
  'timeline.moveClip': 'move_clip',
  'timeline.reorderClips': 'reorder_clips',
  'timeline.deleteClips': 'delete_clip',
  'export.jianyingDraft': 'export_jianying_draft',
  'export.video': 'export_final_video',
  'export.audio': 'export_audio_only',
  'export.createJob': 'create_export_job',
  'smart.removeSilence': 'remove_silence',
  'smart.removeFillerWords': 'remove_filler_words',
  'smart.extractHighlights': 'extract_highlights',
  'smart.compressDuration': 'compress_to_duration',
  'generate.subtitles': 'generate_subtitles',
  'generate.title': 'generate_title',
  'generate.coverCopy': 'generate_cover_copy',
  'ask.clarification': 'ask_clarification',
};

const DANGEROUS_TOOLS = new Set([
  'timeline.deleteClips',
  'export.jianyingDraft',
  'export.video',
  'export.audio',
  'export.createJob',
  'smart.removeSilence',
  'smart.removeFillerWords',
]);

function parseToolCallFormat(content: string): {
  thought: string;
  toolCall: { tool: string; parameters: Record<string, any> } | null;
  isComplete: boolean;
} | null {
  if (content.includes('【COMPLETE】')) {
    const thought = content.replace('【COMPLETE】', '').trim();
    return { thought, toolCall: null, isComplete: true };
  }

  const toolCallMatch = content.match(/【TOOL_CALL】\s*\n({.*})/s);
  if (!toolCallMatch) return null;

  const thought = content.split('【TOOL_CALL】')[0].trim();

  try {
    const toolCallJson = JSON.parse(toolCallMatch[1]);
    if (!toolCallJson.tool || typeof toolCallJson.tool !== 'string') {
      return null;
    }
    return {
      thought,
      toolCall: {
        tool: toolCallJson.tool,
        parameters: toolCallJson.parameters || {},
      },
      isComplete: false,
    };
  } catch {
    return null;
  }
}

function convertToolCallToPlan(
  thought: string,
  toolCall: { tool: string; parameters: Record<string, any> }
): any {
  const commandType = TOOL_TO_COMMAND_MAP[toolCall.tool];
  if (!commandType) {
    throw new Error(`Unknown tool: ${toolCall.tool}`);
  }

  const isDangerous = DANGEROUS_TOOLS.has(toolCall.tool);

  return {
    status: 'ready',
    summary: thought,
    commands: [
      {
        type: commandType,
        payload: toolCall.parameters,
        requiresConfirmation: isDangerous,
      },
    ],
    warnings: [],
    risks: [],
    toolCall: toolCall,
  };
}

export function parseLlmResponse(raw: string, validCommandTypes: string[]): LlmParseResult {
  if (!raw.trim()) return { ok: false, error: 'LLM 返回空内容', raw };

  let json: any;
  const content = raw.trim();

  // 0. Try new format (thinking text + 【TOOL_CALL】marker + JSON)
  const toolCallResult = parseToolCallFormat(content);
  if (toolCallResult) {
    if (toolCallResult.isComplete) {
      return {
        ok: true,
        data: {
          status: 'complete',
          summary: toolCallResult.thought,
          commands: [],
          warnings: [],
          risks: [],
        },
      };
    }
    if (toolCallResult.toolCall) {
      try {
        const plan = convertToolCallToPlan(toolCallResult.thought, toolCallResult.toolCall);
        return { ok: true, data: plan };
      } catch (e: any) {
        return { ok: false, error: e.message };
      }
    }
  }

  // 1. Direct parse
  try { json = JSON.parse(content); } catch {
    // 2. Extract ```json ... ``` block
    const blockMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (blockMatch) {
      try { json = JSON.parse(blockMatch[1].trim()); } catch {}
    }
    // 3. Extract first { to last }
    if (!json) {
      const firstBrace = content.indexOf('{');
      const lastBrace = content.lastIndexOf('}');
      if (firstBrace >= 0 && lastBrace > firstBrace) {
        try { json = JSON.parse(content.slice(firstBrace, lastBrace + 1)); } catch {}
      }
    }
    // 4. Try extracting JSON from explanatory text (find first valid JSON object)
    if (!json) {
      const jsonRegex = /\{[\s\S]*?\}/g;
      let match;
      while ((match = jsonRegex.exec(content)) !== null) {
        try {
          const candidate = JSON.parse(match[0]);
          if (candidate && typeof candidate === 'object') {
            json = candidate;
            break;
          }
        } catch { /* continue */ }
      }
    }
    if (!json) return { ok: false, error: '无法从 LLM 输出中提取 JSON', raw: content.slice(0, 500) };
  }

  // Handle LLM returning a bare command array instead of wrapped object
  if (Array.isArray(json)) {
    json = { status: 'ready', summary: '', commands: json, warnings: [], risks: [] };
  }

  // Handle nested JSON string (some LLMs wrap JSON in a string field)
  if (typeof json === 'object' && json.content && typeof json.content === 'string') {
    try {
      const nested = JSON.parse(json.content);
      if (typeof nested === 'object') json = nested;
    } catch { /* ignore */ }
  }

  if (!json.status || !VALID_STATUSES.includes(json.status)) {
    return { ok: false, error: `无效的 status: "${json.status}"`, raw: content.slice(0, 500) };
  }

  let filteredCount = 0;
  if (json.status === 'ready') {
    if (!Array.isArray(json.commands)) {
      // Some LLMs may return null or omit commands; treat as empty array
      json.commands = [];
    }
    // Filter out commands with invalid types instead of failing entirely
    const originalLength = json.commands.length;
    json.commands = json.commands.filter((cmd: any, i: number) => {
      if (!cmd || typeof cmd !== 'object') return false;
      if (!cmd.type) {
        // Try to infer type from payload structure
        if (cmd.payload?.transcriptSegmentIds) cmd.type = 'create_clip_from_transcript';
        else if (cmd.payload?.clipIds) cmd.type = 'delete_clip';
        else if (cmd.payload?.clipId && cmd.payload?.timelineOut !== undefined) cmd.type = 'trim_clip';
        else if (cmd.payload?.ranges) cmd.type = 'create_clips_from_ranges';
        else if (cmd.payload?.format || cmd.payload?.outputPath) {
          cmd.type = cmd.payload?.compatibleVersion ? 'export_jianying_draft' : 'export_final_video';
        }
        else return false;
      }
      if (!validCommandTypes.includes(cmd.type)) return false;
      return true;
    });
    filteredCount = originalLength - json.commands.length;

    // Normalize payload types (LLM may output strings instead of booleans/numbers)
    for (const cmd of json.commands) {
      if (cmd.payload && typeof cmd.payload === 'object') {
        for (const [key, value] of Object.entries(cmd.payload)) {
          if (value === 'true') cmd.payload[key] = true;
          else if (value === 'false') cmd.payload[key] = false;
          else if (typeof value === 'string' && !isNaN(Number(value)) && value !== '') {
            cmd.payload[key] = Number(value);
          }
        }
      }
    }
  }

  return {
    ok: true,
    data: {
      status: json.status,
      summary: json.summary || '',
      commands: json.commands || [],
      warnings: [...(json.warnings || []), ...(filteredCount > 0 ? [`已过滤 ${filteredCount} 条不支持的命令`] : [])],
      risks: json.risks || [],
    },
    filteredCommands: filteredCount,
  };
}
