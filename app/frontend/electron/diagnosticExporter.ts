import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import type { DependencyCheckResult } from './dependencyChecker';

export interface DiagnosticExportContext {
  appVersion: string;
  platform: string;
  windowSize: { width: number; height: number };
  settings: Record<string, unknown>;
  dependencyChecks: DependencyCheckResult[];
  recentTasks: any[];
  commandTrace: any[];
  mainLogPath: string;
  rendererLogPath: string;
  backendLogPath: string;
}

const SETTINGS_SECRET_KEYS = [
  'apikey', 'api_key', 'key', 'secret', 'token', 'password', 'authorization', 'bearer',
];

const TELEMETRY_SECRET_KEYS = [
  'apikey', 'api_key', 'secret', 'token', 'password', 'authorization', 'bearer',
];

function redactApiKey(key: string): string {
  if (!key || key.length < 8) return '***REDACTED***';
  return `${key.slice(0, 3)}...${key.slice(-4)}`;
}

function redactLocalPaths(text: string): string {
  return text
    .replace(/[A-Za-z]:[\\/][^\r\n\t"<>|)]+/g, '[REDACTED_PATH]')
    .replace(/(^|[\s("'=])((?:\/Users|\/home|\/tmp|\/var\/folders)\/[^\r\n\t"')]+)/g, '$1[REDACTED_PATH]');
}

function sanitizeText(text: string): string {
  return redactLocalPaths(text)
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-...REDACTED')
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]+=*/gi, 'Bearer ***REDACTED***');
}

function shouldMaskPathValue(key: string): boolean {
  const lowerKey = key.toLowerCase();
  return (
    lowerKey.endsWith('path') ||
    lowerKey.endsWith('dir') ||
    lowerKey.endsWith('directory') ||
    lowerKey.endsWith('file') ||
    lowerKey.includes('filepath') ||
    lowerKey.includes('filename')
  );
}

function sanitizeJsonKeys(data: any, keysToMask: string[]): any {
  if (typeof data === 'string') return sanitizeText(data);
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map((item: any) => sanitizeJsonKeys(item, keysToMask));
  const result: any = { ...data };
  for (const key of Object.keys(result)) {
    const lowerKey = key.toLowerCase();
    if (keysToMask.includes(lowerKey)) {
      const val = result[key];
      result[key] = typeof val === 'string' ? redactApiKey(val) : '***REDACTED***';
    } else if (shouldMaskPathValue(key) && typeof result[key] === 'string') {
      result[key] = '[REDACTED_PATH]';
    } else if (typeof result[key] === 'string') {
      result[key] = sanitizeText(result[key]);
    } else if (typeof result[key] === 'object' && result[key] !== null) {
      result[key] = sanitizeJsonKeys(result[key], keysToMask);
    }
  }
  return result;
}

function formatTimestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function copySanitizedTextIfExists(src: string, dest: string): void {
  if (!src) return;
  try {
    if (fs.existsSync(src)) {
      const content = fs.readFileSync(src, 'utf-8');
      fs.writeFileSync(dest, sanitizeText(content), 'utf-8');
    }
  } catch {
    // silently ignore copy errors
  }
}

export async function exportDiagnosticReport(
  parentDir: string,
  context: DiagnosticExportContext
): Promise<string> {
  const folderName = `diagnostic-report-${formatTimestamp()}`;
  const reportDir = path.join(parentDir, folderName);
  fs.mkdirSync(reportDir, { recursive: true });

  try {
    // 1. app-info.txt
    const appInfo = [
      `App Version: ${context.appVersion}`,
      `Platform: ${context.platform}`,
      `Window Size: ${context.windowSize.width}x${context.windowSize.height}`,
      `Generated: ${new Date().toISOString()}`,
      '',
    ].join('\n');
    fs.writeFileSync(path.join(reportDir, 'app-info.txt'), appInfo, 'utf-8');

    // 2. settings-redacted.json
    const safeSettings = sanitizeJsonKeys(context.settings, SETTINGS_SECRET_KEYS);
    fs.writeFileSync(
      path.join(reportDir, 'settings-redacted.json'),
      JSON.stringify(safeSettings, null, 2),
      'utf-8'
    );

    // 3. dependency-checks.json
    const safeDependencyChecks = sanitizeJsonKeys(context.dependencyChecks, TELEMETRY_SECRET_KEYS);
    fs.writeFileSync(
      path.join(reportDir, 'dependency-checks.json'),
      JSON.stringify(safeDependencyChecks, null, 2),
      'utf-8'
    );

    // 4. recent-tasks.json (last 50, no video/transcript/project content)
    const recentTasks = (context.recentTasks || []).slice(-50);
    const safeTasks = recentTasks.map((t: any) => {
      const safe = { ...t };
      delete safe.fullTranscript;
      delete safe.videoContent;
      delete safe.projectContent;
      delete safe.transcript;
      if (safe.segments && Array.isArray(safe.segments)) {
        safe.segmentCount = safe.segments.length;
        delete safe.segments;
      }
      if (safe.messages && Array.isArray(safe.messages)) {
        safe.messageCount = safe.messages.length;
        delete safe.messages;
      }
      return sanitizeJsonKeys(safe, TELEMETRY_SECRET_KEYS);
    });
    fs.writeFileSync(
      path.join(reportDir, 'recent-tasks.json'),
      JSON.stringify(safeTasks, null, 2),
      'utf-8'
    );

    // 5. command-trace.json (last 20)
    const commandTrace = (context.commandTrace || []).slice(-20);
    const safeTraces = commandTrace.map((t: any) => {
      const safe = { ...t };
      delete safe.fullTranscript;
      delete safe.videoContent;
      delete safe.projectContent;
      delete safe.transcript;
      return sanitizeJsonKeys(safe, TELEMETRY_SECRET_KEYS);
    });
    fs.writeFileSync(
      path.join(reportDir, 'command-trace.json'),
      JSON.stringify(safeTraces, null, 2),
      'utf-8'
    );

    // 6-8. Log files
    copySanitizedTextIfExists(context.mainLogPath, path.join(reportDir, 'main.log'));
    copySanitizedTextIfExists(context.rendererLogPath, path.join(reportDir, 'renderer.log'));
    copySanitizedTextIfExists(context.backendLogPath, path.join(reportDir, 'backend.log'));
  } catch (err) {
    // file operation failed (disk full, permissions, etc.); still return the (partial) folder
  }

  return reportDir;
}
