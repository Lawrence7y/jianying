import type { AiCommandEnvelope } from './commandTypes';
import type { CommandContext } from './commandTypes';
import type { CommandPreview } from './commandTypes';
import { validatePayloadSchema } from './commandSchemas';

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  requiresConfirmation: boolean;
}

export function validateCommand(command: AiCommandEnvelope, context: CommandContext): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. 校验 envelope 必需字段
  if (!command.id) errors.push('envelope.id is required');
  if (!command.type) errors.push('envelope.type is required');
  if (!command.createdAt) errors.push('envelope.createdAt is required');
  if (command.confidence !== undefined && (command.confidence < 0 || command.confidence > 1)) {
    warnings.push('envelope.confidence should be between 0 and 1');
  }

  // 2. 根据 type 校验 payload schema
  const schemaErrors = validatePayloadSchema(command);
  errors.push(...schemaErrors);

  // 3. 检查资源引用是否存在
  const payload = command.payload as Record<string, unknown>;

  // mediaId 引用
  if (typeof payload.mediaId === 'string' && payload.mediaId.length > 0) {
    const mediaExists = context.media.some((m) => m.id === payload.mediaId);
    if (!mediaExists) errors.push(`Media not found: ${payload.mediaId}`);
  }
  if (Array.isArray(payload.mediaIds)) {
    for (const mid of payload.mediaIds as string[]) {
      if (!context.media.some((m) => m.id === mid)) {
        errors.push(`Media not found: ${mid}`);
      }
    }
  }

  // trackId / clipId 引用 (需要 timeline)
  if (context.timeline) {
    const trackIds = new Set(context.timeline.tracks.map((t) => t.id));
    if (typeof payload.targetTrackId === 'string' && !trackIds.has(payload.targetTrackId)) {
      errors.push(`Track not found: ${payload.targetTrackId}`);
    }

    const allClipIds = new Set(context.timeline.tracks.flatMap((t) => t.clips.map((c) => c.id)));
    if (typeof payload.clipId === 'string' && !allClipIds.has(payload.clipId)) {
      errors.push(`Clip not found: ${payload.clipId}`);
    }
    if (Array.isArray(payload.clipIds)) {
      for (const cid of payload.clipIds as string[]) {
        if (!allClipIds.has(cid)) errors.push(`Clip not found: ${cid}`);
      }
    }

    // 4. 时间范围检查 (trim, split)
    if (command.type === 'split_clip' && typeof payload.time === 'number') {
      const clip = context.timeline.tracks.flatMap((t) => t.clips).find((c) => c.id === payload.clipId);
      if (clip && (payload.time <= clip.timelineIn || payload.time >= clip.timelineOut)) {
        errors.push(`Split time ${payload.time} is outside clip bounds`);
      }
    }
  } else if (payload.targetTrackId || payload.clipId || payload.clipIds) {
    errors.push('Timeline is not available');
  }

  // transcript 引用
  if (typeof payload.transcriptDocumentId === 'string') {
    const transcriptExists = context.transcripts.some((t) => t.id === payload.transcriptDocumentId);
    if (!transcriptExists) errors.push(`Transcript not found: ${payload.transcriptDocumentId}`);
  }
  if (Array.isArray(payload.transcriptSegmentIds)) {
    const allSegmentIds = new Set(
      context.transcripts.flatMap((transcript) => transcript.segments.map((segment) => segment.id)),
    );
    for (const segmentId of payload.transcriptSegmentIds as string[]) {
      if (!allSegmentIds.has(segmentId)) {
        errors.push(`Transcript segment not found: ${segmentId}`);
      }
    }
  }

  // 5. 是否需要确认
  const requiresConfirmation = command.requiresConfirmation;

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    requiresConfirmation,
  };
}
