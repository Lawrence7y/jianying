import * as fs from 'fs';
import * as path from 'path';
import { app } from 'electron';

function getLogDir(): string {
  const dir = path.join(app.getPath('userData'), 'logs');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function logMain(message: string): void {
  const logPath = path.join(getLogDir(), 'main.log');
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(logPath, line, 'utf-8');
}

export function logRenderer(message: string): void {
  const logPath = path.join(getLogDir(), 'renderer.log');
  const line = `[${new Date().toISOString()}] ${message}\n`;
  fs.appendFileSync(logPath, line, 'utf-8');
}
