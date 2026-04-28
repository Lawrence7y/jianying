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

export function parseLlmResponse(raw: string, validCommandTypes: string[]): LlmParseResult {
  if (!raw.trim()) return { ok: false, error: 'LLM 返回空内容', raw };

  let json: any;
  const content = raw.trim();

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
