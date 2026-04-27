import type { JianyingDraftAnalysisReport, JianyingDraftTemplate } from './types';

interface RawDraftFile {
  relativePath: string;
  sizeBytes: number;
  content?: string;
}

export function analyzeDraftFiles(
  draftDir: string,
  files: RawDraftFile[],
): JianyingDraftAnalysisReport {
  const jsonFiles = files.filter((f) => f.relativePath.endsWith('.json'));
  const warnings: string[] = [];
  const errors: string[] = [];

  if (jsonFiles.length === 0) {
    return {
      ok: false, draftDir, schemaFingerprint: '', candidateFiles: [], topLevelKeys: {},
      jsonFiles: [], materialsSummary: { videoCount: 0, audioCount: 0, textCount: 0 },
      tracksSummary: { videoTracks: 0, audioTracks: 0, textTracks: 0 },
      fieldHints: { durationFields: [], targetStartFields: [], targetDurationFields: [], sourceStartFields: [], sourceDurationFields: [], textFields: [] },
      warnings, errors: ['No JSON files found in draft directory'],
    };
  }

  const parsed: Array<{ path: string; sizeBytes: number; json: any; topLevelKeys: string[] }> = [];
  for (const f of jsonFiles) {
    try {
      const json = JSON.parse(f.content || '{}');
      parsed.push({ path: f.relativePath, sizeBytes: f.sizeBytes, json, topLevelKeys: Object.keys(json) });
    } catch { warnings.push(`无法解析 JSON: ${f.relativePath}`); }
  }

  const fieldHints = {
    durationFields: [] as string[], targetStartFields: [] as string[], targetDurationFields: [] as string[],
    sourceStartFields: [] as string[], sourceDurationFields: [] as string[], textFields: [] as string[],
  };
  const allKeys = new Set<string>();
  for (const p of parsed) { collectKeysRecursive(p.json, '', allKeys); }

  for (const k of Array.from(allKeys)) {
    const lower = k.toLowerCase();
    if (lower.includes('duration')) fieldHints.durationFields.push(k);
    if (lower.includes('target_timerange_start') || (lower.includes('target') && lower.includes('start'))) fieldHints.targetStartFields.push(k);
    if (lower.includes('target_timerange_duration') || (lower.includes('target') && lower.includes('duration'))) fieldHints.targetDurationFields.push(k);
    if (lower.includes('source_timerange_start') || (lower.includes('source') && lower.includes('start'))) fieldHints.sourceStartFields.push(k);
    if (lower.includes('source_timerange_duration') || (lower.includes('source') && lower.includes('duration'))) fieldHints.sourceDurationFields.push(k);
    if (lower.includes('content') || lower.includes('text')) fieldHints.textFields.push(k);
  }

  let videoCount = 0, audioCount = 0, textCount = 0;
  for (const p of parsed) {
    const mats = findArrayIn(p.json, ['materials', 'material', 'assets', 'medias']);
    for (const m of (mats || [])) {
      const t = ((m as any).type || (m as any).media_type || '').toString().toLowerCase();
      if (t.includes('video')) videoCount++; else if (t.includes('audio')) audioCount++; else if (t.includes('text') || t.includes('subtitle')) textCount++;
    }
  }

  let videoTracks = 0, audioTracks = 0, textTracks = 0;
  for (const p of parsed) {
    const tracks = findArrayIn(p.json, ['tracks', 'track']);
    for (const t of (tracks || [])) {
      const type = ((t as any).type || (t as any).track_type || '').toString().toLowerCase();
      if (type.includes('video')) videoTracks++; else if (type.includes('audio')) audioTracks++; else if (type.includes('text') || type.includes('subtitle')) textTracks++;
    }
  }

  const candidateFiles = jsonFiles.map((f) => f.relativePath).sort();
  const topLevelKeys: Record<string, string> = {};
  for (const p of parsed) { for (const k of p.topLevelKeys) { topLevelKeys[k] = typeof p.json[k]; } }

  const fingerprintInput = candidateFiles.join(',') + '|' + Object.entries(topLevelKeys).map(([k, v]) => `${k}:${v}`).join(',');
  const schemaFingerprint = simpleHash(fingerprintInput);
  const detectedVersion = findVersion(parsed);

  return {
    ok: errors.length === 0, draftDir, detectedVersion, schemaFingerprint,
    candidateFiles, topLevelKeys,
    jsonFiles: parsed.map((p) => ({ path: p.path, sizeBytes: p.sizeBytes, topLevelKeys: p.topLevelKeys })),
    materialsSummary: { videoCount, audioCount, textCount },
    tracksSummary: { videoTracks, audioTracks, textTracks },
    fieldHints, warnings, errors,
  };
}

export function createTemplateFromAnalysis(report: JianyingDraftAnalysisReport, files: RawDraftFile[]): JianyingDraftTemplate {
  const snapshots: Record<string, unknown> = {};
  for (const f of files) {
    if (f.relativePath.endsWith('.json') && f.content) {
      try { snapshots[f.relativePath] = JSON.parse(f.content); } catch {}
    }
  }
  return {
    id: `template_${Date.now().toString(36)}`, sourceDraftDir: report.draftDir,
    version: report.detectedVersion || 'unknown', schemaFingerprint: report.schemaFingerprint,
    candidateFiles: report.candidateFiles, topLevelKeys: report.topLevelKeys,
    jsonSnapshots: snapshots, analysisReport: report, createdAt: new Date().toISOString(),
  };
}

function collectKeysRecursive(obj: unknown, prefix: string, keys: Set<string>) {
  if (obj == null || typeof obj !== 'object') return;
  if (Array.isArray(obj)) { for (const item of obj) collectKeysRecursive(item, prefix + '[]', keys); return; }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const full = prefix ? `${prefix}.${k}` : k;
    keys.add(full);
    if (typeof v === 'object' && v != null && !Array.isArray(v)) collectKeysRecursive(v, full, keys);
  }
}

function findArrayIn(obj: unknown, candidateKeys: string[]): unknown[] | null {
  if (obj == null || typeof obj !== 'object') return null;
  if (Array.isArray(obj) && obj.length > 0 && typeof obj[0] === 'object') return obj;
  const o = obj as Record<string, unknown>;
  for (const key of candidateKeys) { if (Array.isArray(o[key])) return o[key] as unknown[]; }
  for (const [, v] of Object.entries(o)) { if (Array.isArray(v) && v.length > 0 && typeof v[0] === 'object') return v; }
  return null;
}

function findVersion(parsed: Array<{ json: any }>): string | undefined {
  for (const p of parsed) {
    if (p.json.version) return String(p.json.version);
    if (p.json.draft_version) return String(p.json.draft_version);
    if (p.json.app_version) return String(p.json.app_version);
  }
  return undefined;
}

function simpleHash(input: string): string {
  let hash = 0;
  for (let i = 0; i < input.length; i++) { hash = ((hash << 5) - hash) + input.charCodeAt(i); hash |= 0; }
  return Math.abs(hash).toString(16).padStart(8, '0');
}
