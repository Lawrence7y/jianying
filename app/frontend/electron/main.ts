import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { logMain } from './logger';
import { startBackend, stopBackend } from './backendStarter';
import { exportDiagnosticReport } from './diagnosticExporter';
import type { DiagnosticExportContext } from './diagnosticExporter';

let mainWindow: BrowserWindow | null = null;
let projectDirty = false;

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 680,
    title: 'AI 剪辑工作台',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  // Override CSP BEFORE loading any page (must be registered before loadURL)
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* http://localhost:* file:; media-src 'self' file:; img-src 'self' data: file:;"
        ],
      },
    });
  });

  if (process.env.NODE_ENV === 'development' || process.argv.includes('--dev')) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }

  mainWindow.on('close', (e) => {
    if (projectDirty) {
      e.preventDefault();
      mainWindow?.webContents.send('project:requestSaveBeforeClose');
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(() => {
  createWindow();
  // Init user data directories
  const userData = app.getPath('userData');
  ['config', 'logs', 'cache', 'projects'].forEach((d) => {
    const p = path.join(userData, d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  });
  logMain(`App started. userData: ${userData}`);

  // Async backend start (don't block window)
  if (app.isPackaged) {
    setTimeout(() => {
      const result = startBackend();
      mainWindow?.webContents.send('backend:status', result);
    }, 1000);
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

// ─── IPC Handlers ───────────────────────────────────────────────────

ipcMain.handle('dialog:openProject', async () => {
  const result = await dialog.showOpenDialog({
    title: '打开项目',
    filters: [{ name: 'AI Edit 项目文件', extensions: ['aiedit.json'] }],
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  const filePath = result.filePaths[0];
  const content = fs.readFileSync(filePath, 'utf-8');
  return { filePath, content };
});

ipcMain.handle('dialog:createProject', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择项目保存目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('project:readFile', async (_event, filePath: string) => {
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath, 'utf-8');
});

ipcMain.handle('project:writeFile', async (_event, filePath: string, content: string) => {
  const tmpPath = filePath + '.tmp';
  fs.writeFileSync(tmpPath, content, 'utf-8');
  fs.renameSync(tmpPath, filePath);
  return true;
});

ipcMain.handle('project:mkdir', async (_event, dirPath: string) => {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
  return true;
});

ipcMain.handle('project:exists', async (_event, filePath: string) => {
  return fs.existsSync(filePath);
});

// ─── Native media info via ffprobe ────────────────────────────────────

ipcMain.handle('media:getInfo', async (_event, filePath: string) => {
  if (!fs.existsSync(filePath)) return null;
  try {
    const result = require('child_process').spawnSync('ffprobe', [
      '-v', 'quiet', '-print_format', 'json',
      '-show_format', '-show_streams', filePath,
    ], { timeout: 30000, encoding: 'utf-8' });
    if (result.status !== 0 || !result.stdout) return null;
    const data = JSON.parse(result.stdout);
    const fmt = data.format || {};
    const streams = data.streams || [];
    const videoStream = streams.find((s: any) => s.codec_type === 'video');
    const audioStream = streams.find((s: any) => s.codec_type === 'audio');
    let fps: number | null = null;
    if (videoStream?.r_frame_rate) {
      const [num, den] = videoStream.r_frame_rate.split('/');
      if (den && +den > 0) fps = Math.round(+num / +den * 100) / 100;
    }
    return {
      duration: parseFloat(fmt.duration) || null,
      width: videoStream?.width || null,
      height: videoStream?.height || null,
      fps,
      sampleRate: audioStream?.sample_rate || null,
      channels: audioStream?.channels || null,
      format: path.extname(filePath).replace('.', ''),
      codec: videoStream?.codec_name || null,
      sizeBytes: fs.statSync(filePath).size,
    };
  } catch {
    return null;
  }
});

// ─── Jianying Draft Import ─────────────────────────────────────────

ipcMain.handle('jianying:importDraft', async () => {
  const result = await dialog.showOpenDialog({
    title: '打开剪映草稿目录',
    properties: ['openDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const draftDir = result.filePaths[0];
  try {
    // Try to find and parse draft_content.json
    const candidateFiles = [
      path.join(draftDir, 'draft_content.json'),
      path.join(draftDir, 'draft_info.json'),
    ];
    let draftData: any = null;
    for (const f of candidateFiles) {
      if (fs.existsSync(f)) {
        const raw = fs.readFileSync(f, 'utf-8');
        try { draftData = JSON.parse(raw); break; } catch { /* continue */ }
      }
    }
    if (!draftData) {
      // Try reading any .json files in the directory
      const jsonFiles = fs.readdirSync(draftDir).filter(f => f.endsWith('.json'));
      for (const f of jsonFiles) {
        try {
          const raw = fs.readFileSync(path.join(draftDir, f), 'utf-8');
          draftData = JSON.parse(raw);
          break;
        } catch { /* continue */ }
      }
    }
    if (!draftData) return { error: '未找到可解析的草稿文件', draftDir };

    return { draftDir, draftData };
  } catch (e: any) {
    return { error: e.message, draftDir };
  }
});

ipcMain.handle('dialog:importMedia', async () => {
  const result = await dialog.showOpenDialog({
    title: '导入素材',
    filters: [
      { name: '视频文件', extensions: ['mp4', 'mov', 'avi', 'mkv', 'webm'] },
      { name: '音频文件', extensions: ['mp3', 'wav', 'aac', 'flac', 'ogg'] },
      { name: '图片文件', extensions: ['jpg', 'jpeg', 'png', 'bmp', 'webp'] },
      { name: '所有文件', extensions: ['*'] },
    ],
    properties: ['openFile', 'multiSelections'],
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  return result.filePaths.map((filePath) => ({
    filePath,
    name: path.basename(filePath),
    size: fs.statSync(filePath).size,
  }));
});

ipcMain.handle('shell:openPath', async (_event, dirPath: string) => {
  const { shell } = require('electron');
  await shell.openPath(dirPath);
  return true;
});

ipcMain.handle('os:tmpdir', async () => {
  return os.tmpdir();
});

// ─── Dirty Guard ──────────────────────────────────────────────────────

ipcMain.handle('project:setDirty', async (_event, dirty: boolean) => {
  projectDirty = dirty;
  if (mainWindow) {
    mainWindow.setDocumentEdited(dirty);
  }
});

// ─── Save As / Directory ──────────────────────────────────────────────

ipcMain.handle('dialog:saveAsProject', async () => {
  const result = await dialog.showSaveDialog({
    title: '另存为项目',
    filters: [{ name: 'AI Edit 项目文件', extensions: ['aiedit.json'] }],
  });
  if (result.canceled || !result.filePath) return null;
  return result.filePath;
});

ipcMain.handle('dialog:selectDirectory', async () => {
  const result = await dialog.showOpenDialog({
    title: '选择目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:selectFilePath', async (_event, filters: { name: string; extensions: string[] }[]) => {
  const result = await dialog.showOpenDialog({
    title: '选择文件',
    filters,
    properties: ['openFile'],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0];
});

ipcMain.handle('dialog:checkPathExists', async (_event, filePath: string) => {
  return fs.existsSync(filePath);
});

ipcMain.handle('dialog:checkPathWritable', async (_event, dirPath: string) => {
  try {
    fs.accessSync(dirPath, fs.constants.R_OK | fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
});

ipcMain.on('project:forceClose', () => {
  projectDirty = false;
  if (mainWindow) mainWindow.close();
});

// ─── Dependency Check ──────────────────────────────────────────────────

ipcMain.handle('dependency:check', async (_event, inputs: {
  ffmpegPath?: string; pythonPath?: string; whisperServiceUrl?: string;
  cachePath?: string; exportPath?: string;
}) => {
  const { runAllChecks } = require('./dependencyChecker');
  return await runAllChecks(inputs);
});

ipcMain.handle('deps:checkAll', async (_event, settings: {
  ffmpegPath: string; pythonPath: string; backendDir: string;
  whisperServiceUrl: string; jianyingPath: string; cliSkillPath: string;
  cachePath: string; exportPath: string; llmBaseUrl: string;
}) => {
  const { checkAll } = require('./dependencyChecker');
  return await checkAll(settings);
});

ipcMain.handle('deps:checkOne', async (_event, key: string, settings: Record<string, string>) => {
  const { checkOne } = require('./dependencyChecker');
  return await checkOne(key, settings);
});

// ─── Settings ────────────────────────────────────────────────────────

ipcMain.handle('settings:load', async () => {
  const p = path.join(app.getPath('userData'), 'config', 'settings.json');
  if (!fs.existsSync(p)) return { settingsVersion: '1.0' };
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf-8'));
    // Mask LLM API key before sending to renderer
    if (raw.llm && raw.llm.apiKey) {
      const key = raw.llm.apiKey;
      raw.llm = {
        ...raw.llm,
        hasApiKey: true,
        apiKeyMasked: key.length > 8 ? `${key.slice(0, 3)}...${key.slice(-4)}` : '***',
        apiKey: '',  // never send plaintext to renderer
      };
    }
    return raw;
  } catch {
    const backupPath = p.replace('.json', '.corrupt.json');
    try { fs.copyFileSync(p, backupPath); } catch {}
    return { settingsVersion: '1.0' };
  }
});

ipcMain.handle('settings:save', async (_event: any, data: Record<string, unknown>) => {
  const p = path.join(app.getPath('userData'), 'config', 'settings.json');
  // Don't overwrite existing API key with empty value from renderer
  try {
    const existing = JSON.parse(fs.readFileSync(p, 'utf-8'));
    const llm = data.llm as any;
    if (llm && (!llm.apiKey || llm.apiKey === '') && existing.llm?.apiKey) {
      llm.apiKey = existing.llm.apiKey;
    }
  } catch {}
  const tmpPath = p + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
  fs.renameSync(tmpPath, p);
  return true;
});

ipcMain.handle('settings:saveApiKey', async (_event, key: string) => {
  const p = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(p, 'utf-8')); } catch {}
  settings.llm = { ...settings.llm, apiKey: key };
  const tmpPath = p + '.tmp';
  fs.writeFileSync(tmpPath, JSON.stringify(settings, null, 2), 'utf-8');
  fs.renameSync(tmpPath, p);
  return true;
});

ipcMain.handle('settings:getApiKeyStatus', async () => {
  const p = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(p, 'utf-8')); } catch {}
  const key = settings.llm?.apiKey || '';
  return {
    hasApiKey: !!key,
    apiKeyMasked: key.length > 8 ? `${key.slice(0, 3)}...${key.slice(-4)}` : key ? '***' : '',
  };
});

// ─── Help: Open User Guide ──────────────────────────────────────────

ipcMain.handle('help:openUserGuide', async () => {
  const candidates = [
    path.join(__dirname, '..', '..', 'docs', 'user', 'quick-start.md'),
    path.join(__dirname, '..', 'docs', 'user', 'quick-start.md'),
    path.join(app.getAppPath(), 'docs', 'user', 'quick-start.md'),
  ];
  if (process.resourcesPath) {
    candidates.push(path.join(process.resourcesPath, 'docs', 'user', 'quick-start.md'));
  }
  for (const p of candidates) {
    const normalized = path.normalize(p);
    if (fs.existsSync(normalized)) {
      try {
        const { shell } = require('electron');
        await shell.openPath(normalized);
        return { ok: true, path: normalized };
      } catch (e: any) {
        return { ok: false, error: e.message, path: normalized };
      }
    }
  }
  return { ok: false, error: 'File not found', path: '' };
});

ipcMain.handle('app:getVersion', () => {
  return app.getVersion();
});

// ─── Diagnostic ──────────────────────────────────────────────────────

ipcMain.handle('diagnostic:export', async (_event: any, snapshot: any) => {
  const dirResult = await dialog.showOpenDialog({
    title: '选择诊断报告保存目录',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (dirResult.canceled || !dirResult.filePaths?.length) return null;

  const logDir = path.join(app.getPath('userData'), 'logs');
  const context: DiagnosticExportContext = {
    appVersion: snapshot.appVersion || 'unknown',
    platform: `${os.platform()} ${os.release()} ${os.arch}`,
    windowSize: mainWindow
      ? { width: mainWindow.getBounds().width, height: mainWindow.getBounds().height }
      : { width: 0, height: 0 },
    settings: snapshot.settingsSnapshot || {},
    dependencyChecks: snapshot.dependencyChecks || [],
    recentTasks: snapshot.tasks || [],
    commandTrace: snapshot.traces || [],
    mainLogPath: path.join(logDir, 'main.log'),
    rendererLogPath: path.join(logDir, 'renderer.log'),
    backendLogPath: path.join(logDir, 'backend.log'),
  };

  const reportDir = await exportDiagnosticReport(dirResult.filePaths[0], context);
  logMain(`Diagnostic exported to ${reportDir}`);
  return reportDir;
});

// ─── Logger ───────────────────────────────────────────────────────────

ipcMain.handle('logger:renderer', async (_event: any, message: string) => {
  const logRenderer = require('./logger').logRenderer;
  logRenderer(message);
  return true;
});

// ─── Jianying Skill Export ───────────────────────────────────────────

ipcMain.handle('jianying:export', async (_event, input: {
  script: string;
  pythonPath: string;
  draftName: string;
}) => {
  const tmpDir = os.tmpdir();
  const timestamp = Date.now();
  const safeName = (input.draftName || 'draft').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  const scriptPath = path.join(tmpDir, `aiedit_jianying_draft_${safeName}_${timestamp}.py`);
  const logPath = path.join(tmpDir, `aiedit_jianying_draft_${safeName}_${timestamp}.log`);

  try {
    fs.writeFileSync(scriptPath, input.script, 'utf-8');

    const result = require('child_process').spawnSync(
      input.pythonPath || 'python',
      [scriptPath],
      { timeout: 120000, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }
    );

    const stdout = (result.stdout || '').trim();
    const stderr = (result.stderr || '').trim();

    let draftPath: string | undefined;
    const match = stdout.match(/DRAFT_PATH:(.+)/);
    if (match) draftPath = match[1].trim();

    const logContent = [
      `Script: ${scriptPath}`,
      `Python: ${input.pythonPath || 'python'}`,
      `ExitCode: ${result.status}`,
      `DraftPath: ${draftPath || 'N/A'}`,
      `--- STDOUT ---`,
      stdout || '(empty)',
      `--- STDERR ---`,
      stderr || '(empty)',
    ].join('\n');
    fs.writeFileSync(logPath, logContent, 'utf-8');

    return {
      success: result.status === 0,
      draftPath,
      scriptPath,
      logPath,
      exitCode: result.status,
      stdout,
      stderr,
    };
  } catch (e: any) {
    return {
      success: false,
      scriptPath,
      logPath,
      exitCode: null,
      stdout: '',
      stderr: e.message || 'Unknown error',
      error: e.message || 'Unknown error',
    };
  }
});

// ─── LLM Planner ──────────────────────────────────────────────────────

function normalizeBaseUrl(url: string): string { return url.replace(/\/+$/, ''); }

const LLM_SYSTEM_PROMPT = '你是一个视频剪辑时间线助手。你只能输出 JSON，不得输出其他任何内容。可用的命令类型（仅限 6 种）: create_clip_from_transcript, delete_clip, trim_clip, create_clips_from_ranges, export_final_video, export_jianying_draft。规则: 如果用户意图不明确，status 设为 "needs_clarification"。如果无法完成，status 设为 "unsupported"。不要输出 Markdown，只输出纯 JSON。delete_clip 命令 requiresConfirmation 必须为 true。导出类命令只能单独成 plan。不得生成 shell/Python/任意代码。所有修改需用户确认后才执行。';

ipcMain.handle('llm:plan', async (_event, input: { userPrompt: string; plannerContext: any }) => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}

  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, statusCode: 401, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');

  const body: any = {
    model: llm.model || 'gpt-4o-mini', temperature: llm.temperature ?? 0.3, max_tokens: llm.maxTokens || 2000,
    messages: [
      { role: 'system', content: LLM_SYSTEM_PROMPT },
      { role: 'user', content: input.userPrompt },
    ],
  };
  if (llm.supportsJsonMode !== false) body.response_format = { type: 'json_object' };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), llm.timeout || 30000);
  try {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${llm.apiKey}` },
      body: JSON.stringify(body), signal: controller.signal,
    });
    clearTimeout(timeout);
    const text = await response.text();
    if (!response.ok) return { success: false, statusCode: response.status, error: text.slice(0, 200) };
    const data = JSON.parse(text);
    return { success: true, content: data.choices?.[0]?.message?.content || '' };
  } catch (e: any) {
    clearTimeout(timeout);
    if (e.name === 'AbortError') return { success: false, statusCode: 0, error: 'Request timeout' };
    return { success: false, statusCode: 0, error: e.message };
  }
});

ipcMain.handle('llm:testConnection', async () => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}
  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  try {
    const response = await fetch(`${baseUrl}/models`, { headers: { 'Authorization': `Bearer ${llm.apiKey}` }, signal: AbortSignal.timeout(10000) });
    if (response.ok) { const data = await response.json(); return { success: true, modelCount: data.data?.length ?? 0 }; }
    return { success: false, statusCode: response.status, error: (await response.text().catch(() => '')).slice(0, 200) };
  } catch (e: any) { return { success: false, error: e.message }; }
});

// ─── Before Quit Cleanup ─────────────────────────────────────────────

app.on('before-quit', () => {
  stopBackend();
});
