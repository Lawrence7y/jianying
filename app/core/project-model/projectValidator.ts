import type { AieditProjectFile } from './projectTypes';
import { SCHEMA_VERSION } from './projectTypes';

export interface ProjectValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function validateProject(data: unknown): ProjectValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!data || typeof data !== 'object') {
    errors.push('项目数据必须是一个对象');
    return { valid: false, errors, warnings };
  }

  const project = data as Record<string, unknown>;

  // schemaVersion
  if (typeof project.schemaVersion !== 'string') {
    errors.push('schemaVersion 字段缺失或格式错误');
  } else if (project.schemaVersion !== SCHEMA_VERSION) {
    warnings.push(`schemaVersion 不匹配: 期望 ${SCHEMA_VERSION}, 实际 ${project.schemaVersion}`);
  }

  // appVersion
  if (typeof project.appVersion !== 'string') {
    errors.push('appVersion 字段缺失');
  }

  // project meta
  if (!project.project || typeof project.project !== 'object') {
    errors.push('project 字段缺失');
  } else {
    const meta = project.project as Record<string, unknown>;
    if (typeof meta.id !== 'string') errors.push('project.id 缺失');
    if (typeof meta.name !== 'string') errors.push('project.name 缺失');
    if (typeof meta.rootPath !== 'string') errors.push('project.rootPath 缺失');
    if (typeof meta.width !== 'number') errors.push('project.width 缺失');
    if (typeof meta.height !== 'number') errors.push('project.height 缺失');
    if (typeof meta.fps !== 'number') errors.push('project.fps 缺失');
  }

  // media
  if (!Array.isArray(project.media)) {
    errors.push('media 必须是一个数组');
  }

  // transcripts
  if (!Array.isArray(project.transcripts)) {
    errors.push('transcripts 必须是一个数组');
  }

  // timeline
  if (!project.timeline || typeof project.timeline !== 'object') {
    errors.push('timeline 字段缺失');
  } else {
    const tl = project.timeline as Record<string, unknown>;
    if (typeof tl.id !== 'string') errors.push('timeline.id 缺失');
    if (!Array.isArray(tl.tracks)) errors.push('timeline.tracks 必须是数组');
  }

  // cache
  if (!project.cache || typeof project.cache !== 'object') {
    errors.push('cache 字段缺失');
  }

  // exports
  if (!Array.isArray(project.exports)) {
    errors.push('exports 必须是一个数组');
  }

  return { valid: errors.length === 0, errors, warnings };
}
