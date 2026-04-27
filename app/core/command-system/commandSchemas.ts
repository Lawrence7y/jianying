import type { AiCommandEnvelope, AiCommandType } from './commandTypes';

type PayloadSchema = Record<string, ValidationRule>;

interface ValidationRule {
  type: 'string' | 'number' | 'boolean' | 'array' | 'object';
  required?: boolean;
  min?: number;
  max?: number;
  enum?: string[];
  arrayOf?: 'string' | 'number';
}

const payloadSchemas: Record<AiCommandType, PayloadSchema> = {
  create_clip_from_transcript: {
    mediaId: { type: 'string', required: true },
    transcriptSegmentIds: { type: 'array', arrayOf: 'string', required: true },
    targetTrackId: { type: 'string', required: true },
    subtitleTrackId: { type: 'string' },
    appendToTimeline: { type: 'boolean', required: true },
    paddingBefore: { type: 'number' },
    paddingAfter: { type: 'number' },
  },
  create_clips_from_ranges: {
    mediaId: { type: 'string', required: true },
    ranges: { type: 'array', required: true },
    targetTrackId: { type: 'string', required: true },
    appendToTimeline: { type: 'boolean', required: true },
  },
  trim_clip: {
    clipId: { type: 'string', required: true },
    sourceIn: { type: 'number' },
    sourceOut: { type: 'number' },
    timelineIn: { type: 'number' },
    timelineOut: { type: 'number' },
    mode: { type: 'string', required: true, enum: ['left', 'right', 'both'] },
  },
  split_clip: {
    clipId: { type: 'string', required: true },
    time: { type: 'number', required: true },
  },
  move_clip: {
    clipId: { type: 'string', required: true },
    targetTrackId: { type: 'string' },
    timelineIn: { type: 'number', required: true },
    ripple: { type: 'boolean' },
    snap: { type: 'boolean' },
  },
  delete_clip: {
    clipIds: { type: 'array', arrayOf: 'string', required: true },
    ripple: { type: 'boolean' },
  },
  reorder_clips: {
    trackId: { type: 'string', required: true },
    clipIds: { type: 'array', arrayOf: 'string', required: true },
  },
  remove_silence: {
    mediaIds: { type: 'array', arrayOf: 'string' },
    thresholdDb: { type: 'number' },
    minSilenceDuration: { type: 'number' },
    paddingBefore: { type: 'number' },
    paddingAfter: { type: 'number' },
    applyToTimeline: { type: 'boolean', required: true },
  },
  remove_filler_words: {
    transcriptDocumentIds: { type: 'array', arrayOf: 'string', required: true },
    fillerWords: { type: 'array', arrayOf: 'string', required: true },
    aggressiveness: { type: 'string', required: true, enum: ['low', 'medium', 'high'] },
    applyToTimeline: { type: 'boolean', required: true },
  },
  extract_highlights: {
    mediaIds: { type: 'array', arrayOf: 'string', required: true },
    targetDuration: { type: 'number' },
    maxSegments: { type: 'number' },
    criteria: { type: 'array', arrayOf: 'string', required: true },
    createMarkers: { type: 'boolean', required: true },
    createTimeline: { type: 'boolean', required: true },
  },
  compress_to_duration: {
    targetDuration: { type: 'number', required: true },
    strategy: { type: 'string', required: true, enum: ['remove_silence', 'remove_redundancy', 'keep_highlights', 'balanced'] },
    preserveRequiredClips: { type: 'array', arrayOf: 'string' },
  },
  generate_subtitles: {
    transcriptDocumentId: { type: 'string', required: true },
    targetTrackId: { type: 'string', required: true },
    maxLines: { type: 'number', required: true },
    maxCharsPerLine: { type: 'number', required: true },
    styleId: { type: 'string' },
  },
  generate_title: {
    timelineId: { type: 'string', required: true },
    count: { type: 'number', required: true },
    style: { type: 'string', required: true, enum: ['direct', 'curiosity', 'dramatic', 'knowledge', 'social'] },
  },
  generate_cover_copy: {
    timelineId: { type: 'string', required: true },
    count: { type: 'number', required: true },
    maxChars: { type: 'number', required: true },
  },
  export_final_video: {
    presetId: { type: 'string' },
    format: { type: 'string', required: true, enum: ['mp4', 'mov'] },
    resolution: { type: 'string', required: true, enum: ['1080p', '720p', 'custom'] },
    width: { type: 'number' },
    height: { type: 'number' },
    fps: { type: 'number', required: true },
    codec: { type: 'string', required: true, enum: ['h264', 'h265'] },
    bitrate: { type: 'string' },
    outputPath: { type: 'string', required: true },
    openFolderAfterExport: { type: 'boolean', required: true },
  },
  export_jianying_draft: {
    outputPath: { type: 'string', required: true },
    openInJianying: { type: 'boolean', required: true },
    compatibleVersion: { type: 'string', required: true },
    includeSubtitles: { type: 'boolean', required: true },
    includeAudio: { type: 'boolean', required: true },
  },
  export_audio_only: {
    outputPath: { type: 'string', required: true },
    format: { type: 'string', required: true, enum: ['mp3', 'wav'] },
    bitrate: { type: 'string' },
    openFolderAfterExport: { type: 'boolean', required: true },
  },
  create_export_job: {
    targets: { type: 'array', arrayOf: 'string', required: true },
    presetId: { type: 'string' },
    outputRoot: { type: 'string', required: true },
    addToQueue: { type: 'boolean', required: true },
  },
  ask_clarification: {
    question: { type: 'string', required: true },
    options: { type: 'array', arrayOf: 'string' },
  },
};

export function validatePayloadSchema(command: AiCommandEnvelope): string[] {
  const schema = payloadSchemas[command.type];
  if (!schema) {
    return [`Unknown command type: ${command.type}`];
  }

  const errors: string[] = [];
  const payload = command.payload as Record<string, unknown>;

  for (const [key, rule] of Object.entries(schema)) {
    const value = payload[key];

    if (rule.required && (value === undefined || value === null)) {
      errors.push(`payload.${key} is required for ${command.type}`);
      continue;
    }

    if (value === undefined || value === null) continue;

    switch (rule.type) {
      case 'string':
        if (typeof value !== 'string') errors.push(`payload.${key} must be a string`);
        if (rule.enum && !rule.enum.includes(value as string))
          errors.push(`payload.${key} must be one of: ${rule.enum.join(', ')}`);
        break;
      case 'number':
        if (typeof value !== 'number') errors.push(`payload.${key} must be a number`);
        break;
      case 'boolean':
        if (typeof value !== 'boolean') errors.push(`payload.${key} must be a boolean`);
        break;
      case 'array':
        if (!Array.isArray(value)) {
          errors.push(`payload.${key} must be an array`);
        } else if (rule.arrayOf === 'string' && value.some((v) => typeof v !== 'string')) {
          errors.push(`payload.${key} must be an array of strings`);
        }
        break;
    }
  }

  return errors;
}
