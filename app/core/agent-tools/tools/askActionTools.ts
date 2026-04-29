import type { Tool, ToolResult } from '../types';

export const askClarificationTool: Tool = {
  name: 'ask.clarification',
  description: '向用户请求澄清或选择',
  category: 'safe',
  parameters: {
    question: { type: 'string', description: '澄清问题', required: true },
    options: { type: 'array', description: '选项列表（可选）' },
  },
  handler: async (args, context): Promise<ToolResult> => {
    const question = args.question as string;
    if (!question) {
      return { success: false, error: '问题不能为空', tool: 'ask.clarification' };
    }
    return {
      success: true,
      data: { question, options: args.options || [] },
      tool: 'ask.clarification',
    };
  },
};
