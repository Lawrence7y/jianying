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
}

const VALID_STATUSES = ['ready', 'needs_clarification', 'unsupported'];

export function parseLlmResponse(raw: string, validCommandTypes: string[]): LlmParseResult {
  if (!raw.trim()) return { ok: false, error: 'LLM 返回空内容' };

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
    if (!json) return { ok: false, error: '无法从 LLM 输出中提取 JSON' };
  }

  if (!json.status || !VALID_STATUSES.includes(json.status)) {
    return { ok: false, error: `无效的 status: "${json.status}"` };
  }

  if (json.status === 'ready') {
    if (!Array.isArray(json.commands)) return { ok: false, error: 'commands 必须是数组' };
    for (let i = 0; i < json.commands.length; i++) {
      const cmd = json.commands[i];
      if (!cmd.type) return { ok: false, error: `命令 ${i} 缺少 type` };
      if (!validCommandTypes.includes(cmd.type)) {
        return { ok: false, error: `命令 ${i} 的 type "${cmd.type}" 不在可用命令列表中` };
      }
    }
  }

  return {
    ok: true,
    data: {
      status: json.status,
      summary: json.summary || '',
      commands: json.commands || [],
      warnings: json.warnings || [],
      risks: json.risks || [],
    },
  };
}
