import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';

export function createRunId(): string {
  return `run_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
}

export function getAiTestWorkspace(): string {
  if (process.env.AI_TEST_WORKSPACE?.trim()) {
    return process.env.AI_TEST_WORKSPACE.trim();
  }

  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, '@aiedit', 'test-workspace');
}

export async function ensureAiTestWorkspace(): Promise<string> {
  const workspace = path.resolve(getAiTestWorkspace());
  assertSafeWorkspaceRoot(workspace);
  await fs.mkdir(workspace, { recursive: true });
  return workspace;
}

export function assertInsideWorkspace(targetPath: string): void {
  const workspace = path.resolve(getAiTestWorkspace());
  const resolved = path.resolve(targetPath);
  const relative = path.relative(workspace, resolved);

  if (relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))) {
    return;
  }

  throw new Error(`Blocked path outside AI test workspace: ${redactLogLine(resolved)}`);
}

export async function resetAiTestWorkspace(options?: { keepLogs?: boolean }): Promise<void> {
  const workspace = await ensureAiTestWorkspace();

  if (!options?.keepLogs) {
    await fs.rm(workspace, { recursive: true, force: true });
    await fs.mkdir(workspace, { recursive: true });
    return;
  }

  const entries = await fs.readdir(workspace, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'logs') continue;
    const target = path.join(workspace, entry.name);
    assertInsideWorkspace(target);
    await fs.rm(target, { recursive: true, force: true });
  }
}

export async function writeWorkspaceJson(relativePath: string, value: unknown): Promise<string> {
  const workspace = await ensureAiTestWorkspace();
  const target = path.join(workspace, relativePath);
  assertInsideWorkspace(target);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, JSON.stringify(value, null, 2), 'utf8');
  return target;
}

export function redactLogLine(line: string): string {
  const home = escapeRegExp(os.homedir());
  return String(line)
    .replace(/Authorization:\s*Bearer\s+[A-Za-z0-9._-]+/gi, 'Authorization: Bearer [REDACTED]')
    .replace(/api[_-]?key["'=:\s]+[^&\s",}]+/gi, 'api_key=[REDACTED]')
    .replace(/token["'=:\s]+[^&\s",}]+/gi, 'token=[REDACTED]')
    .replace(new RegExp(home, 'gi'), path.join(path.parse(os.homedir()).root, 'Users', '[USER]'))
    .replace(/C:\\Users\\[^\\\s]+/gi, 'C:\\Users\\[USER]');
}

function assertSafeWorkspaceRoot(workspace: string): void {
  const parsed = path.parse(workspace);
  const normalizedHome = path.resolve(os.homedir());

  if (workspace === parsed.root || workspace === normalizedHome) {
    throw new Error(`Unsafe AI test workspace path: ${redactLogLine(workspace)}`);
  }

  if (!workspace.toLowerCase().includes(`${path.sep}@aiedit${path.sep}`.toLowerCase())
    && !workspace.toLowerCase().includes(`${path.sep}aiedit${path.sep}`.toLowerCase())
    && !workspace.toLowerCase().endsWith(`${path.sep}test-workspace`.toLowerCase())) {
    throw new Error(`AI test workspace must be an isolated test directory: ${redactLogLine(workspace)}`);
  }
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
