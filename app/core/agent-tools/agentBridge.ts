import { toolRegistry } from './toolRegistry';
import { securityMiddleware } from './securityMiddleware';
import type { Tool, ToolCall, ToolResult, ToolContext, BatchResult, ConfirmationMode } from './types';

export class AgentBridge {
  private context: ToolContext;
  private confirmationMode: ConfirmationMode = 'manual';

  constructor(context: ToolContext) {
    this.context = context;
  }

  setConfirmationMode(mode: ConfirmationMode): void {
    this.confirmationMode = mode;
  }

  async execute(call: ToolCall): Promise<ToolResult> {
    const tool = toolRegistry.get(call.tool);

    if (!tool) {
      return {
        success: false,
        error: `Tool "${call.tool}" not found. Available tools: ${toolRegistry.getNames().join(', ')}`,
        tool: call.tool,
      };
    }

    // Rate limiting
    const rateLimit = securityMiddleware.rateLimit(call.tool);
    if (!rateLimit.allowed) {
      return {
        success: false,
        error: `Rate limit exceeded for "${call.tool}". Retry after ${rateLimit.retryAfter}s`,
        tool: call.tool,
      };
    }

    // Permission check
    const permission = securityMiddleware.checkPermission(tool, this.confirmationMode);
    if (!permission.allowed) {
      return {
        success: false,
        error: permission.reason,
        tool: call.tool,
      };
    }

    // Validate required parameters
    const missingParams = Object.entries(tool.parameters)
      .filter(([_, param]) => param.required && !(call.parameters && call.parameters[_]))
      .map(([name]) => name);

    if (missingParams.length > 0) {
      return {
        success: false,
        error: `Missing required parameters: ${missingParams.join(', ')}`,
        tool: call.tool,
      };
    }

    // Execute
    try {
      const result = await tool.handler(call.parameters || {}, this.context);
      securityMiddleware.log(call, result, this.confirmationMode === 'auto');
      return result;
    } catch (e: any) {
      const errorResult: ToolResult = {
        success: false,
        error: e.message || String(e),
        tool: call.tool,
      };
      securityMiddleware.log(call, errorResult, false);
      return errorResult;
    }
  }

  async executeBatch(calls: ToolCall[]): Promise<BatchResult> {
    const results: ToolResult[] = [];

    for (const call of calls) {
      const result = await this.execute(call);
      results.push(result);

      // Stop on first failure if it's dangerous
      if (!result.success) {
        const tool = toolRegistry.get(call.tool);
        if (tool?.category === 'dangerous') {
          break;
        }
      }
    }

    return {
      results,
      allSuccess: results.every((r) => r.success),
      failedCount: results.filter((r) => !r.success).length,
    };
  }

  getAvailableTools(): string[] {
    return toolRegistry.getNames();
  }

  getToolSchemas() {
    return toolRegistry.getSchemas();
  }
}

export function createAgentBridge(context: ToolContext): AgentBridge {
  return new AgentBridge(context);
}
