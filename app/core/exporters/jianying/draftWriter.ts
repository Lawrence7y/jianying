import type { DraftWriteInput, JianyingCompatibilityReport } from './types';

export interface DebugPackage {
  modelJson: string;
  compatibilityReportJson: string;
  writePlanJson: string;
  taskLog: string;
}

export function generateDebugPackage(
  input: DraftWriteInput,
  compatibilityReport: JianyingCompatibilityReport,
): DebugPackage {
  const hasTemplate = !!input.template;

  const writePlan = {
    draftName: input.draftName,
    outputDir: input.outputDir,
    isDebugPackage: !hasTemplate,
    hasTemplate,
    materialMode: 'reference',
    dryRun: input.dryRun,
    includeSubtitles: input.includeSubtitles,
    files: hasTemplate && input.template
      ? input.template.candidateFiles.map((f: string) => ({ path: f, note: 'Generated from template' }))
      : [
          { path: 'aiedit_jianying_model.json', note: 'Debug package — JianyingDraftModel serialized' },
          { path: 'compatibility_report.json', note: 'Debug package — compatibility report' },
          { path: 'write_plan.json', note: 'Debug package — export file plan' },
          { path: 'task_log.txt', note: 'Debug package — task log' },
        ],
    materials: input.model.materials.length,
    tracks: input.model.tracks.length,
    totalSegments: input.model.tracks.reduce((s: number, t: any) => s + t.segments.length, 0),
  };

  const taskLog = [
    '=== Jianying Draft Export Log ===',
    `Draft: ${input.draftName}`,
    `Output: ${!hasTemplate ? `${input.outputDir}/${input.draftName}.aiedit-jianying-debug/` : `${input.outputDir}/${input.draftName}/`}`,
    `Mode: ${hasTemplate ? 'REAL_DRAFT' : 'DEBUG_PACKAGE'}`,
    `Dry Run: ${input.dryRun}`,
    `Subtitles: ${input.includeSubtitles}`,
    `Materials: ${input.model.materials.length}`,
    `Tracks: ${input.model.tracks.length}`,
    `Compatibility: ${compatibilityReport.ok ? 'PASS' : 'FAIL'}`,
    ...(compatibilityReport.errors.length ? compatibilityReport.errors.map((e: string) => `ERROR: ${e}`) : []),
    ...(compatibilityReport.warnings.length ? compatibilityReport.warnings.map((w: string) => `WARN: ${w}`) : []),
    `Generated at: ${new Date().toISOString()}`,
  ].join('\n');

  return {
    modelJson: JSON.stringify(input.model, null, 2),
    compatibilityReportJson: JSON.stringify(compatibilityReport, null, 2),
    writePlanJson: JSON.stringify(writePlan, null, 2),
    taskLog,
  };
}

export function planWrite(
  input: DraftWriteInput,
  compatibilityReport: JianyingCompatibilityReport,
): { ok: boolean; outputDir: string; isDebugPackage: boolean; filesWritten: string[]; errors: string[] } {
  const hasTemplate = !!input.template;
  const baseDir = hasTemplate
    ? `${input.outputDir}/${input.draftName}/`
    : `${input.outputDir}/${input.draftName}.aiedit-jianying-debug/`;

  const filesWritten = hasTemplate
    ? input.template!.candidateFiles.map((f: string) => `${baseDir}${f}`)
    : [
        `${baseDir}aiedit_jianying_model.json`,
        `${baseDir}compatibility_report.json`,
        `${baseDir}write_plan.json`,
        `${baseDir}task_log.txt`,
      ];

  return { ok: true, outputDir: baseDir, isDebugPackage: !hasTemplate, filesWritten, errors: [] };
}
