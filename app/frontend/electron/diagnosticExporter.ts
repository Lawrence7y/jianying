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

function redactApiKey(key: string): string {
  if (!key || key.length < 8) return '***REDACTED***';
  return `${key.slice(0, 3)}...${key.slice(-4)}`;
}

function sanitizeJsonKeys(data: any, keysToMask: string[]): any {
  if (!data || typeof data !== 'object') return data;
  if (Array.isArray(data)) return data.map((item: any) => sanitizeJsonKeys(item, keysToMask));
  const result: any = { ...data };
  for (const key of Object.keys(result)) {
    const lowerKey = key.toLowerCase();
    if (keysToMask.includes(lowerKey)) {
      const val = result[key];
      result[key] = typeof val === 'string' ? redactApiKey(val) : '***REDACTED***';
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

function copyIfExists(src: string, dest: string): void {
  if (!src) return;
  try {
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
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
    const safeSettings = sanitizeJsonKeys(context.settings, [
      'apikey', 'api_key', 'key', 'secret', 'token', 'password', 'authorization', 'bearer',
    ]);
    fs.writeFileSync(
      path.join(reportDir, 'settings-redacted.json'),
      JSON.stringify(safeSettings, null, 2),
      'utf-8'
    );

    // 3. dependency-checks.json
    fs.writeFileSync(
      path.join(reportDir, 'dependency-checks.json'),
      JSON.stringify(context.dependencyChecks, null, 2),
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
      return safe;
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
      return safe;
    });
    fs.writeFileSync(
      path.join(reportDir, 'command-trace.json'),
      JSON.stringify(safeTraces, null, 2),
      'utf-8'
    );

    // 6-8. Log files
    copyIfExists(context.mainLogPath, path.join(reportDir, 'main.log'));
    copyIfExists(context.rendererLogPath, path.join(reportDir, 'renderer.log'));
    copyIfExists(context.backendLogPath, path.join(reportDir, 'backend.log'));
  } catch (err) {
    // file operation failed (disk full, permissions, etc.); still return the (partial) folder
  }

  return reportDir;
}
