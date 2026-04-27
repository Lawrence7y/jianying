import type { CommandPlannerProvider, CommandPlannerInput } from './commandPlanner';
import type { AiCommandPlan } from './commandTypes';
import { buildLlmPrompt, buildRepairPrompt } from './llmPromptBuilder';
import { parseLlmResponse } from './llmPlanParser';
import { addTrace } from './commandTrace';
import type { LlmParseResult } from './llmPlanParser';
import { COMMAND_RISK_MAP } from './commandTypes';

// Phase 4 safety boundary: rough-cut LLM output is still limited to these executable
// plan commands. High-risk smart-edit command types stay unavailable to the LLM.
const VALID_COMMAND_TYPES = [
  'create_clip_from_transcript', 'delete_clip', 'trim_clip',
  'export_final_video', 'export_jianying_draft', 'create_clips_from_ranges',
];

const HIGH_RISK_COMMANDS: string[] = Object.keys(COMMAND_RISK_MAP).filter(
  (k) => COMMAND_RISK_MAP[k as keyof typeof COMMAND_RISK_MAP] === 'high'
);

function nextPlanId(): string { return `plan_${Date.now().toString(36)}`; }

function wrapIntoPlan(data: any, userPrompt: string): AiCommandPlan {
  const commands = data.commands || [];
  const hasHighRisk = commands.some((cmd: any) => HIGH_RISK_COMMANDS.includes(cmd.type));
  return {
    id: nextPlanId(), status: data.status, userPrompt,
    summary: data.summary, commands,
    warnings: data.warnings, risks: data.risks,
    requiresConfirmation: true,
    requiresDoubleConfirm: hasHighRisk,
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
      result = await (window as any).electronAPI.planWithLLM({ userPrompt, plannerContext: input.context });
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
      const repair = buildRepairPrompt(result.content || '', parseResult.error || '');
      // repair uses the same IPC but with repair prompt
      let repairResult: { success: boolean; content?: string };
      try {
        repairResult = await (window as any).electronAPI.planWithLLM({
          userPrompt: repair.userPrompt,
          plannerContext: { projectOpened: false, projectName: '', hasMedia: false, timeline: null, transcripts: [], selectedTranscriptIds: [], selectedClipIds: [], hasSkillExport: false },
        });
      } catch {
        throw new Error('LLM 输出解析失败，修复也失败');
      }
      if (!repairResult.success || !repairResult.content) throw new Error('修复失败');
      const repaired = parseLlmResponse(repairResult.content, VALID_COMMAND_TYPES);
      if (!repaired.ok || !repaired.data) throw new Error('修复后仍无法解析');
      finalData = repaired.data;
    } else {
      finalData = parseResult.data!;
    }

    return wrapIntoPlan(finalData, input.userPrompt);
  },
};
