// Frontend integration for Agent Tools
// Bridges core agent-tools with Zustand stores

import { createAgentBridge, registerAllTools, toolRegistry } from '@core/agent-tools';
import type { ToolContext, ToolResult, ToolCall } from '@core/agent-tools';
import { useProjectStore } from '../store/projectStore';
import { useSettingsStore } from '../store/settingsStore';

export { createAgentBridge, registerAllTools, toolRegistry };
export type { ToolContext, ToolResult, ToolCall };

/**
 * Build ToolContext from current Zustand stores
 */
export function buildToolContext(): ToolContext {
  const ps = useProjectStore.getState();
  const settings = useSettingsStore.getState();

  return {
    projectId: ps.projectFile?.project?.id ?? '',
    projectFile: ps.projectFile,
    timeline: ps.getTimeline(),
    media: ps.projectFile?.media ?? [],
    transcripts: ps.projectFile?.transcripts ?? [],
    settings: settings,
  };
}

/**
 * Create an Agent Bridge with current context
 */
export function createAgentBridgeWithContext() {
  const context = buildToolContext();
  return createAgentBridge(context);
}

/**
 * Get all tool schemas for LLM system prompt
 */
export function getToolSchemasForLLM(): string {
  const schemas = toolRegistry.getSchemas();

  let prompt = '你可以调用以下工具来操作视频剪辑软件：\n\n';

  for (const schema of schemas) {
    prompt += `### ${schema.name}\n`;
    prompt += `${schema.description}\n`;
    if (Object.keys(schema.parameters).length > 0) {
      prompt += '参数:\n';
      for (const [name, param] of Object.entries(schema.parameters)) {
        const p = param as { type: string; description: string; required?: boolean };
        const req = p.required ? ' (必填)' : ' (可选)';
        prompt += `  - ${name}: ${p.type}${req} - ${p.description}\n`;
      }
    }
    prompt += '\n';
  }

  prompt += '\n当你需要执行操作时，输出JSON格式的Tool Call:\n';
  prompt += '{\n';
  prompt += '  "tool": "tool.name",\n';
  prompt += '  "parameters": { ... }\n';
  prompt += '}\n';

  return prompt;
}

// Initialize tools on module load
registerAllTools();
