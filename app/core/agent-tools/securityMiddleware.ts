import type { Tool, ToolCall, ToolResult, ToolContext, ConfirmationMode, AuditLogEntry } from './types';

const MAX_CALLS_PER_MINUTE = 30;
const callCounts: Map<string, { count: number; resetAt: number }> = new Map();

export class SecurityMiddleware {
  private auditLog: AuditLogEntry[] = [];
  private maxLogSize = 1000;

  checkPermission(tool: Tool, mode: ConfirmationMode): { allowed: boolean; reason?: string } {
    // Auto mode: safe tools allowed, normal/dangerous need confirmation
    if (mode === 'auto') {
      if (tool.category === 'safe') {
        return { allowed: true };
      }
      return {
        allowed: false,
        reason: `Tool "${tool.name}" (${tool.category}) requires user confirmation in auto mode`,
      };
    }

    // Manual mode: all tools allowed (confirmation handled by UI)
    if (mode === 'manual') {
      return { allowed: true };
    }

    // Double mode: dangerous tools need extra confirmation
    if (mode === 'double' && tool.category === 'dangerous') {
      return {
        allowed: false,
        reason: `Tool "${tool.name}" is dangerous and requires double confirmation`,
      };
    }

    return { allowed: true };
  }

  rateLimit(toolName: string): { allowed: boolean; retryAfter?: number } {
    const now = Date.now();
    const entry = callCounts.get(toolName);

    if (!entry || now > entry.resetAt) {
      callCounts.set(toolName, { count: 1, resetAt: now + 60000 });
      return { allowed: true };
    }

    if (entry.count >= MAX_CALLS_PER_MINUTE) {
      return {
        allowed: false,
        retryAfter: Math.ceil((entry.resetAt - now) / 1000),
      };
    }

    entry.count++;
    return { allowed: true };
  }

  log(call: ToolCall, result: ToolResult, userConfirmed: boolean = false): void {
    this.auditLog.push({
      timestamp: new Date().toISOString(),
      tool: call.tool,
      parameters: call.parameters,
      result,
      userConfirmed,
    });

    // Keep log size bounded
    if (this.auditLog.length > this.maxLogSize) {
      this.auditLog = this.auditLog.slice(-this.maxLogSize);
    }
  }

  getAuditLog(): AuditLogEntry[] {
    return [...this.auditLog];
  }

  clearAuditLog(): void {
    this.auditLog = [];
  }

  requireDoubleConfirm(tool: Tool): boolean {
    return tool.category === 'dangerous';
  }
}

export const securityMiddleware = new SecurityMiddleware();
