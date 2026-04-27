export type { CommandPreview } from './commandTypes';

import type { CommandPreview, CommandContext, AiCommandEnvelope } from './commandTypes';

export function generateCommandPreview(command: AiCommandEnvelope, context: CommandContext): CommandPreview {
  const affectedClipIds: string[] = [];
  const affectedTrackIds: string[] = [];
  const warnings: string[] = [];

  const payload = command.payload as Record<string, unknown>;

  // 提取受影响的 clip 和 track
  if (typeof payload.clipId === 'string') affectedClipIds.push(payload.clipId);
  if (Array.isArray(payload.clipIds)) affectedClipIds.push(...(payload.clipIds as string[]));
  if (typeof payload.targetTrackId === 'string') affectedTrackIds.push(payload.targetTrackId);

  // 高风险命令添加警告
  const highRiskTypes = [
    'delete_clip',
    'compress_to_duration',
    'export_final_video',
    'export_jianying_draft',
    'create_export_job',
  ];
  if (highRiskTypes.includes(command.type)) {
    warnings.push('此操作不可自动撤销，建议手动确认');
  }

  return {
    commandId: command.id,
    summary: command.reason ?? `执行 ${command.type}`,
    affectedClipIds,
    affectedTrackIds,
    warnings,
  };
}
