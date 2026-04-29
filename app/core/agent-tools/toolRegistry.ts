import type { Tool, ToolSchema, ToolResult, ToolCall, ToolContext, BatchResult } from './types';

export class ToolRegistry {
  private tools: Map<string, Tool> = new Map();

  register(tool: Tool): void {
    if (this.tools.has(tool.name)) {
      console.warn(`[ToolRegistry] Tool "${tool.name}" already registered, overwriting`);
    }
    this.tools.set(tool.name, tool);
  }

  get(name: string): Tool | undefined {
    return this.tools.get(name);
  }

  has(name: string): boolean {
    return this.tools.has(name);
  }

  list(): Tool[] {
    return Array.from(this.tools.values());
  }

  getSchemas(): ToolSchema[] {
    return this.list().map((t) => ({
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    }));
  }

  getNames(): string[] {
    return Array.from(this.tools.keys());
  }

  getByCategory(category: string): Tool[] {
    return this.list().filter((t) => t.category === category);
  }
}

// Singleton instance
export const toolRegistry = new ToolRegistry();
