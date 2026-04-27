import { spawn, ChildProcess } from 'child_process';
import * as path from 'path';
import * as fs from 'fs';
import { app } from 'electron';
import { logMain } from './logger';

let backendProcess: ChildProcess | null = null;

export function startBackend(pythonPath?: string): { status: string; pid?: number; message: string } {
  const candidates: string[] = [];

  const devPath = path.join(__dirname, '..', '..', '..', 'backend', 'main.py');
  candidates.push(devPath);

  const portablePath = path.join(path.dirname(process.execPath), 'backend', 'main.py');
  candidates.push(portablePath);

  const backendPath = candidates.find((p) => {
    try { return fs.existsSync(p); } catch { return false; }
  });

  if (!backendPath) {
    logMain(`Backend not found. Tried: ${candidates.join(', ')}`);
    return { status: 'degraded', message: 'Backend main.py not found. Mock mode active.' };
  }

  const python = pythonPath || 'python';
  try {
    backendProcess = spawn(python, [backendPath], {
      stdio: 'pipe', detached: false,
    });
    backendProcess.stdout?.on('data', (d: Buffer) => logMain(`[backend] ${d.toString().trim()}`));
    backendProcess.stderr?.on('data', (d: Buffer) => logMain(`[backend:err] ${d.toString().trim()}`));
    backendProcess.on('exit', (code: number | null) => logMain(`Backend exited with code ${code}`));

    logMain(`Backend spawned: ${python} ${backendPath} (PID ${backendProcess.pid})`);
    return { status: 'started', pid: backendProcess.pid || undefined, message: 'Backend starting...' };
  } catch (e: any) {
    logMain(`Backend spawn failed: ${e.message}`);
    return { status: 'degraded', message: `Cannot start backend: ${e.message}` };
  }
}

export function stopBackend(): void {
  if (backendProcess) {
    backendProcess.kill();
    backendProcess = null;
    logMain('Backend stopped');
  }
}
