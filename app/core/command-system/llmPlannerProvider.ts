import type { CommandPlannerProvider, CommandPlannerInput } from './commandPlanner';
import type { AiCommandPlan } from './commandTypes';
import { buildLlmPrompt, buildRepairPrompt } from './llmPromptBuilder';
import { parseLlmResponse } from './llmPlanParser';
import { addTrace } from './commandTrace';
import type { LlmParseResult } from './llmPlanParser';
import { COMMAND_RISK_MAP } from './commandTypes';

export interface LlmStreamInput extends CommandPlannerInput {
  messages?: Array<{ role: string; content: string }>;
  onChunk?: (delta: string) => void;
}

// Phase 4 safety boundary: rough-cut LLM output is still limited to these executable
// plan commands. High-risk smart-edit command types stay unavailable to the LLM.
const VALID_COMMAND_TYPES = [
  'create_clip_from_transcript', 'create_clips_from_ranges',
  'trim_clip', 'split_clip', 'move_clip', 'delete_clip', 'reorder_clips',
  'remove_silence', 'remove_filler_words', 'extract_highlights', 'compress_to_duration',
  'generate_subtitles', 'generate_title', 'generate_cover_copy',
  'export_final_video', 'export_jianying_draft', 'export_audio_only', 'create_export_job',
  'ask_clarification',
];

const HIGH_RISK_COMMANDS: string[] = Object.keys(COMMAND_RISK_MAP).filter(
  (k) => COMMAND_RISK_MAP[k as keyof typeof COMMAND_RISK_MAP] === 'high'
);

function nextPlanId(): string { return `plan_${Date.now().toString(36)}`; }

function wrapIntoPlan(data: any, userPrompt: string): AiCommandPlan {
  const commands = data.commands || [];
  const hasHighRisk = commands.some((cmd: any) => HIGH_RISK_COMMANDS.includes(cmd.type));
  const status = data.status || 'unsupported';
  let clarificationMessage = data.clarificationMessage;
  if (status === 'unsupported' && !clarificationMessage) {
    clarificationMessage = 'AI 无法处理该指令。支持的指令包括：选择文本片段、添加到时间线、删除片段、裁剪、导出视频/剪映草稿等。建议切换到规则模式或使用更具体的描述。';
  }
  if (status === 'needs_clarification' && !clarificationMessage) {
    clarificationMessage = 'AI 需要更多信息才能理解您的意图，请补充描述。';
  }
  return {
    id: nextPlanId(), status, userPrompt,
    summary: data.summary || '', commands,
    warnings: data.warnings || [], risks: data.risks || [],
    requiresConfirmation: true,
    requiresDoubleConfirm: hasHighRisk,
    clarificationMessage,
    createdAt: new Date().toISOString(),
  };
}

export const llmPlannerProvider: CommandPlannerProvider = {
  id: 'llm-openai-compatible',
  name: 'LLM Planner (OpenAI Compatible)',
  async plan(input: CommandPlannerInput): Promise<AiCommandPlan> {
    const startTime = Date.now();
    addTrace('llm', 'planner', `LLM planner start`);

    const { systemPrompt, userPrompt } = buildLlmPrompt(input.userPrompt, input.context);

    // Call via Electron IPC
    let result: { success: boolean; content?: string; statusCode?: number; error?: string };
    try {
      result = await (window as any).electronAPI.planWithLLM({ userPrompt, systemPrompt, plannerContext: input.context });
    } catch (e: any) {
      addTrace('llm', 'planner', `IPC failed: ${e.message}`);
      throw e;
    }

    const elapsed = Date.now() - startTime;
    addTrace('llm', 'planner', `LLM done in ${elapsed}ms`);

    if (!result.success) {
      if (result.statusCode === 401 || result.statusCode === 403) {
        throw new Error(`API Key 无效 (${result.statusCode})`);
      }
      throw new Error(`LLM 错误: ${result.error?.slice(0, 100)}`);
    }

    const parseResult = parseLlmResponse(result.content || '', VALID_COMMAND_TYPES);

    let finalData: any;
    if (!parseResult.ok) {
      addTrace('llm', 'planner', `Parse failed: ${parseResult.error}, repairing`);
      addTrace('llm', 'planner', `Raw LLM output (first 300 chars): ${(result.content || '').slice(0, 300)}`);
      const repair = buildRepairPrompt(result.content || '', parseResult.error || '');
      // repair uses the same IPC but with repair prompt
      let repairResult: { success: boolean; content?: string; statusCode?: number; error?: string };
      try {
        repairResult = await (window as any).electronAPI.planWithLLM({
          userPrompt: repair.userPrompt,
          systemPrompt: repair.systemPrompt,
          plannerContext: { projectOpened: false, projectName: '', hasMedia: false, timeline: null, transcripts: [], selectedTranscriptIds: [], selectedClipIds: [], hasSkillExport: false },
        });
      } catch (e: any) {
        addTrace('llm', 'planner', `Repair IPC failed: ${e.message}`);
        throw new Error(`LLM 输出解析失败，修复请求也失败: ${e.message}`);
      }
      if (!repairResult.success) {
        addTrace('llm', 'planner', `Repair LLM failed: ${repairResult.error}`);
        throw new Error(`修复失败: ${repairResult.error || '未知错误'}`);
      }
      if (!repairResult.content) throw new Error('修复失败: LLM 返回空内容');
      const repaired = parseLlmResponse(repairResult.content, VALID_COMMAND_TYPES);
      if (!repaired.ok || !repaired.data) {
        addTrace('llm', 'planner', `Repair parse failed: ${repaired.error}, raw: ${(repairResult.content || '').slice(0, 200)}`);
        throw new Error(`修复后仍无法解析: ${repaired.error || '未知错误'}`);
      }
      finalData = repaired.data;
    } else {
      finalData = parseResult.data!;
    }

    return wrapIntoPlan(finalData, input.userPrompt);
  },
  async planStream(input: LlmStreamInput): Promise<AiCommandPlan> {
    const startTime = Date.now();
    addTrace('llm', 'planner', 'LLM stream planner start');

    const { systemPrompt, userPrompt } = buildLlmPrompt(input.userPrompt, input.context);

    const api = (window as any).electronAPI;
    if (input.onChunk) {
      api.onLlmChunk((data: { delta: string }) => {
        input.onChunk!(data.delta);
      });
    }

    let result: { success: boolean; content?: string; statusCode?: number; error?: string };
    try {
      result = await api.planWithLLMStream({
        userPrompt,
        systemPrompt,
        plannerContext: input.context,
        messages: input.messages,
      });
    } catch (e: any) {
      addTrace('llm', 'planner', `Stream IPC failed: ${e.message}`);
      throw e;
    } finally {
      api.removeLlmListeners();
    }

    const elapsed = Date.now() - startTime;
    addTrace('llm', 'planner', `LLM stream done in ${elapsed}ms`);

    if (!result.success) {
      if (result.error === 'cancelled') {
        throw new Error('用户取消');
      }
      if (result.statusCode === 401 || result.statusCode === 403) {
        throw new Error(`API Key 无效 (${result.statusCode})`);
      }
      throw new Error(`LLM 错误: ${result.error?.slice(0, 100)}`);
    }

    const parseResult = parseLlmResponse(result.content || '', VALID_COMMAND_TYPES);

    let finalData: any;
    if (!parseResult.ok) {
      addTrace('llm', 'planner', `Parse failed: ${parseResult.error}, repairing`);
      const repair = buildRepairPrompt(result.content || '', parseResult.error || '');
      let repairResult: { success: boolean; content?: string; statusCode?: number; error?: string };
      try {
        repairResult = await api.planWithLLM({
          userPrompt: repair.userPrompt,
          systemPrompt: repair.systemPrompt,
          plannerContext: { projectOpened: false, projectName: '', hasMedia: false, timeline: null, transcripts: [], selectedTranscriptIds: [], selectedClipIds: [], hasSkillExport: false },
        });
      } catch (e: any) {
        throw new Error(`LLM 输出解析失败，修复请求也失败: ${e.message}`);
      }
      if (!repairResult.success) throw new Error(`修复失败: ${repairResult.error || '未知错误'}`);
      if (!repairResult.content) throw new Error('修复失败: LLM 返回空内容');
      const repaired = parseLlmResponse(repairResult.content, VALID_COMMAND_TYPES);
      if (!repaired.ok || !repaired.data) throw new Error(`修复后仍无法解析: ${repaired.error || '未知错误'}`);
      finalData = repaired.data;
    } else {
      finalData = parseResult.data!;
    }

    return wrapIntoPlan(finalData, input.userPrompt);
  },
};
