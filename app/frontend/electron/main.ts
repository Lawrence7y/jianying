import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { logMain } from './logger';
import { startBackend, stopBackend } from './backendStarter';
import { exportDiagnosticReport } from './diagnosticExporter';
import type { DiagnosticExportContext } from './diagnosticExporter';
import { registerAiTestIpcHandlers } from './ai-test/aiTestRouter';
import { startAiTestHttpServer, stopAiTestHttpServer } from './ai-test/aiTestHttpServer';
// ─── Inline Jianying Error Diagnostics (was in core/exporters/jianying/errorDiagnostics.ts) ──

interface JianyingErrorAnalysis {
  type: string;
  userMessage: string;
  fixSuggestion: string;
  severity: 'error' | 'warning';
}

function classifyJianyingError(stderr: string): JianyingErrorAnalysis {
  const text = stderr.toLowerCase();
  if (text.includes('modulenotfounderror') || text.includes('importerror')) {
    return { type: 'dependency_missing', userMessage: 'Python 缺少必要依赖', fixSuggestion: '请运行 pip install -r requirements.txt 或手动安装 jy_wrapper 依赖', severity: 'error' };
  }
  if (text.includes('permissionerror') || text.includes('access is denied') || text.includes('权限')) {
    return { type: 'permission_denied', userMessage: '无法写入剪映草稿目录', fixSuggestion: '请以管理员身份运行应用，或更改导出路径权限', severity: 'error' };
  }
  if (text.includes('filenotfounderror') || text.includes('找不到文件')) {
    return { type: 'file_not_found', userMessage: '某个素材文件已移动或删除', fixSuggestion: "请在素材面板中点击'重新定位'", severity: 'error' };
  }
  if (text.includes('jianyingpro') || text.includes('剪映') || (text.includes('draft') && text.includes('not found'))) {
    return { type: 'jianying_not_found', userMessage: '无法找到剪映专业版或草稿目录', fixSuggestion: '请确认剪映已安装，并在设置 → 集成中配置正确路径', severity: 'error' };
  }
  if (stderr.length > 0 && !text.includes('draft_path')) {
    return { type: 'python_runtime', userMessage: 'Python 脚本执行出错', fixSuggestion: '请查看详细日志，或尝试重新导出', severity: 'error' };
  }
  return { type: 'unknown', userMessage: '导出过程中发生未知错误', fixSuggestion: '已生成诊断包，请查看日志文件或联系支持', severity: 'error' };
}

interface DiagnosticPackageInput {
  script: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  errorAnalysis: JianyingErrorAnalysis;
  compatibilityReport?: string;
  projectSnapshot?: string;
}

function generateDiagnosticPackage(input: DiagnosticPackageInput, outputDir: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const pkgDir = path.join(outputDir, `aiedit-jianying-debug-${timestamp}`);
  if (!fs.existsSync(pkgDir)) fs.mkdirSync(pkgDir, { recursive: true });
  fs.writeFileSync(path.join(pkgDir, 'generated_script.py'), input.script, 'utf-8');
  fs.writeFileSync(path.join(pkgDir, 'execution_log.txt'), [
    `Exit Code: ${input.exitCode ?? 'null'}`,
    `--- STDOUT ---`,
    input.stdout || '(empty)',
    `--- STDERR ---`,
    input.stderr || '(empty)',
  ].join('\n'), 'utf-8');
  fs.writeFileSync(path.join(pkgDir, 'error_analysis.txt'), [
    `Error Type: ${input.errorAnalysis.type}`,
    `User Message: ${input.errorAnalysis.userMessage}`,
    `Fix Suggestion: ${input.errorAnalysis.fixSuggestion}`,
    `Severity: ${input.errorAnalysis.severity}`,
  ].join('\n'), 'utf-8');
  if (input.compatibilityReport) fs.writeFileSync(path.join(pkgDir, 'compatibility_report.json'), input.compatibilityReport, 'utf-8');
  if (input.projectSnapshot) fs.writeFileSync(path.join(pkgDir, 'project_snapshot.json'), input.projectSnapshot, 'utf-8');
  return pkgDir;
}

// ─── Export Pipeline Types ──────────────────────────────────────────

interface JianyingPreflightResult {
  ok: boolean;
  checks: Array<{ name: string; passed: boolean; message?: string; fixSuggestion?: string }>;
  version?: string;
  versionWarning?: string;
}
type ExportStage = 'preflight' | 'compile' | 'scriptGen' | 'scriptValidate' | 'execute' | 'verify';
interface StageResult {
  stage: ExportStage;
  success: boolean;
  message: string;
  detail?: any;
}

let mainWindow: BrowserWindow | null = null;
let projectDirty = false;

function isDevelopmentLikeMode(): boolean {
  return process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test' || process.argv.includes('--dev');
}

function getRendererDevServerUrl(): string | null {
  if (process.env.VITE_DEV_SERVER_URL) return process.env.VITE_DEV_SERVER_URL;
  if (process.env.ELECTRON_RENDERER_URL) return process.env.ELECTRON_RENDERER_URL;
  if (process.argv.includes('--dev')) return 'http://localhost:5173';
  return null;
}

function getBuiltRendererPath(): string {
  return path.join(__dirname, '..', 'dist', 'index.html');
}

function loadBuiltRenderer(window: BrowserWindow): void {
  const builtRendererPath = getBuiltRendererPath();
  logMain(`Renderer: loading built renderer ${builtRendererPath}`);
  window.loadFile(builtRendererPath).catch((error) => {
    logMain(`Renderer: failed to load built renderer: ${error instanceof Error ? error.message : String(error)}`);
  });
}

function loadRenderer(window: BrowserWindow): void {
  const devServerUrl = getRendererDevServerUrl();
  if (!devServerUrl) {
    loadBuiltRenderer(window);
    return;
  }

  let fallbackStarted = false;
  const fallbackToBuiltRenderer = (reason: string) => {
    if (fallbackStarted) return;
    fallbackStarted = true;
    logMain(`Renderer: dev server unavailable (${reason}); loading built renderer`);
    loadBuiltRenderer(window);
  };

  window.webContents.once('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (validatedURL === devServerUrl || validatedURL.startsWith(devServerUrl)) {
      fallbackToBuiltRenderer(`${errorCode} ${errorDescription}`);
    }
  });

  logMain(`Renderer: loading dev server ${devServerUrl}`);
  window.loadURL(devServerUrl).catch((error) => {
    fallbackToBuiltRenderer(error instanceof Error ? error.message : String(error));
  });

  if (process.argv.includes('--dev') || process.env.OPEN_DEVTOOLS === 'true') {
    window.webContents.openDevTools();
  }
}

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
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self' http://127.0.0.1:* http://localhost:* file:; media-src 'self' file:; img-src 'self' data: file: blob:;"
        ],
      },
    });
  });

  loadRenderer(mainWindow);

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

function readStartupPythonPath(): string | undefined {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  if (!fs.existsSync(settingsPath)) return undefined;
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf-8'));
    const candidates = [
      raw?.pythonPath,
      raw?.integration?.pythonEnvPath,
    ];
    const pythonPath = candidates.find((value) => typeof value === 'string' && value.trim().length > 0);
    return typeof pythonPath === 'string' ? pythonPath.trim() : undefined;
  } catch (error: any) {
    logMain(`Failed to read startup Python path: ${error?.message || 'unknown error'}`);
    return undefined;
  }
}

app.whenReady().then(() => {
  createWindow();
  registerAiTestIpcHandlers(ipcMain);
  // Init user data directories
  const userData = app.getPath('userData');
  ['config', 'logs', 'cache', 'projects'].forEach((d) => {
    const p = path.join(userData, d);
    if (!fs.existsSync(p)) fs.mkdirSync(p, { recursive: true });
  });
  logMain(`App started. userData: ${userData}`);

  // Async backend start (don't block window)
  setTimeout(() => {
    const result = startBackend(readStartupPythonPath());
    mainWindow?.webContents.send('backend:status', result);
  }, 1000);

  // ─── AI Agent Test Interface ───────────────────────────────────
  if (isDevelopmentLikeMode()) {
    startAiTestHttpServer({ logger: logMain });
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

// ─── Jianying Preflight ─────────────────────────────────────────────

ipcMain.handle('jianying:preflight', async (_event, input: {
  pythonPath: string;
  skillRoot: string;
  jianyingPath: string;
}): Promise<JianyingPreflightResult> => {
  const fs = require('fs');
  const path = require('path');
  const { spawnSync } = require('child_process');

  const checks: JianyingPreflightResult['checks'] = [];

  // Check 1: Python executable
  const pythonExists = fs.existsSync(input.pythonPath) ||
    spawnSync('where', ['python'], { encoding: 'utf-8', timeout: 5000 }).status === 0;
  checks.push({
    name: 'Python 可执行',
    passed: pythonExists,
    message: pythonExists ? `找到 Python: ${input.pythonPath}` : `未找到 Python: ${input.pythonPath}`,
    fixSuggestion: pythonExists ? undefined : '请在设置 → 集成中配置正确的 Python 路径',
  });

  // Check 2: jy_wrapper module
  const jyWrapperPath = path.join(input.skillRoot, 'scripts', 'jy_wrapper.py');
  const jyWrapperExists = fs.existsSync(jyWrapperPath);
  checks.push({
    name: 'jy_wrapper 模块',
    passed: jyWrapperExists,
    message: jyWrapperExists ? `找到: ${jyWrapperPath}` : `未找到: ${jyWrapperPath}`,
    fixSuggestion: jyWrapperExists ? undefined : '请检查 CLI/Skill 路径是否正确',
  });

  // Check 3: Jianying installation
  const jianyingExePath = path.join(input.jianyingPath, 'JianyingPro.exe');
  const jianyingExists = fs.existsSync(jianyingExePath);
  checks.push({
    name: '剪映安装',
    passed: jianyingExists,
    message: jianyingExists ? `找到: ${jianyingExePath}` : `未找到: ${jianyingExePath}`,
    fixSuggestion: jianyingExists ? undefined : '请确认剪映已安装，并配置正确路径',
  });

  // Check 4: Version detection
  let version: string | undefined;
  let versionWarning: string | undefined;
  if (jianyingExists) {
    const detected = detectJianyingVersion(input.jianyingPath);
    version = detected.version || undefined;
    if (version) {
      const majorMinor = version.split('.').slice(0, 2).join('.');
      if (majorMinor !== '5.9') {
        versionWarning = `检测到剪映 ${version}，当前正式支持 5.9（可尝试导出，但可能不兼容）`;
      }
    } else {
      versionWarning = '无法检测剪映版本，将使用 5.9 兼容模式';
    }
  }

  return {
    ok: checks.every((c: { passed: boolean }) => c.passed),
    checks,
    version,
    versionWarning,
  };
});

// ─── Jianying Skill Export (Pipeline) ───────────────────────────────

ipcMain.handle('jianying:export', async (_event, input: {
  script: string;
  pythonPath: string;
  draftName: string;
  jianyingPath?: string;
  conflictPolicy?: 'overwrite' | 'rename' | 'ask';
  autoOpenJianying?: boolean;
}) => {
  const tmpDir = os.tmpdir();
  const timestamp = Date.now();
  const safeName = (input.draftName || 'draft').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  const scriptPath = path.join(tmpDir, `aiedit_jianying_draft_${safeName}_${timestamp}.py`);
  const logPath = path.join(tmpDir, `aiedit_jianying_draft_${safeName}_${timestamp}.log`);

  const stages: StageResult[] = [];

  function addStage(stage: ExportStage, success: boolean, message: string, detail?: any) {
    stages.push({ stage, success, message, detail });
    logMain(`[jianying:export] Stage ${stage}: ${success ? 'success' : 'failed'} — ${message}`);
  }

  // ─── Stage: scriptGen ─────────────────────────────────────────────
  try {
    fs.writeFileSync(scriptPath, input.script, 'utf-8');
    addStage('scriptGen', true, `脚本已写入: ${scriptPath}`);
  } catch (e: any) {
    addStage('scriptGen', false, `写入脚本失败: ${e.message}`);
    return { success: false, stages, error: e.message, scriptPath, logPath };
  }

  // ─── Stage: scriptValidate ────────────────────────────────────────
  try {
    const { spawnSync } = require('child_process');
    const validateResult = spawnSync(
      input.pythonPath || 'python',
      ['-m', 'py_compile', scriptPath],
      { encoding: 'utf-8', timeout: 10000 }
    );
    if (validateResult.status !== 0) {
      addStage('scriptValidate', false, `脚本语法错误: ${validateResult.stderr?.slice(0, 200) || '未知'}`);
      return { success: false, stages, error: '生成的脚本存在语法错误', scriptPath, logPath };
    }
    addStage('scriptValidate', true, '脚本语法检查通过');
  } catch (e: any) {
    addStage('scriptValidate', false, `语法检查失败: ${e.message}`);
    // Continue anyway — py_compile may not be available
  }

  // ─── Stage: execute ───────────────────────────────────────────────
  let stdout = '';
  let stderr = '';
  let exitCode: number | null = null;

  try {
    const { spawnSync } = require('child_process');
    const result = spawnSync(
      input.pythonPath || 'python',
      [scriptPath],
      { timeout: 120000, encoding: 'utf-8', maxBuffer: 10 * 1024 * 1024 }
    );

    stdout = (result.stdout || '').trim();
    stderr = (result.stderr || '').trim();
    exitCode = result.status;

    const logContent = [
      `Script: ${scriptPath}`,
      `Python: ${input.pythonPath || 'python'}`,
      `ExitCode: ${exitCode}`,
      `--- STDOUT ---`,
      stdout || '(empty)',
      `--- STDERR ---`,
      stderr || '(empty)',
    ].join('\n');
    fs.writeFileSync(logPath, logContent, 'utf-8');

    if (exitCode !== 0) {
      const errorAnalysis = classifyJianyingError(stderr || stdout);
      addStage('execute', false, errorAnalysis.userMessage, { errorAnalysis, stderr, stdout });

      // Generate diagnostic package
      let diagnosticPackagePath: string | undefined;
      try {
        diagnosticPackagePath = generateDiagnosticPackage({
          script: input.script,
          stdout,
          stderr,
          exitCode,
          errorAnalysis,
        }, tmpDir);
      } catch (diagErr: any) {
        logMain(`[jianying:export] Diagnostic package generation failed: ${diagErr.message}`);
      }

      return {
        success: false,
        stages,
        error: errorAnalysis.userMessage,
        fixSuggestion: errorAnalysis.fixSuggestion,
        scriptPath,
        logPath,
        diagnosticPackagePath,
        exitCode,
        stdout,
        stderr,
      };
    }

    addStage('execute', true, 'Python 脚本执行成功');
  } catch (e: any) {
    addStage('execute', false, `执行异常: ${e.message}`);
    return { success: false, stages, error: e.message, scriptPath, logPath };
  }

  // ─── Stage: verify ────────────────────────────────────────────────
  let draftPath: string | undefined;
  const draftMatch = stdout.match(/DRAFT_PATH:(.+)/);
  if (draftMatch) {
    draftPath = draftMatch[1].trim();
    if (fs.existsSync(draftPath)) {
      addStage('verify', true, `草稿已生成: ${draftPath}`);
    } else {
      addStage('verify', false, `草稿路径返回但文件不存在: ${draftPath}`);
    }
  } else {
    addStage('verify', false, '脚本未返回 DRAFT_PATH，草稿可能未生成');
  }

  // ─── Auto open Jianying ───────────────────────────────────────────
  if (input.autoOpenJianying && input.jianyingPath && draftPath) {
    try {
      const { shell } = require('electron');
      const jianyingExe = path.join(input.jianyingPath, 'JianyingPro.exe');
      if (fs.existsSync(jianyingExe)) {
        shell.openPath(jianyingExe);
        logMain(`[jianying:export] Auto-opened JianyingPro`);
      }
    } catch (openErr: any) {
      logMain(`[jianying:export] Auto-open failed: ${openErr.message}`);
    }
  }

  return {
    success: true,
    draftPath,
    scriptPath,
    logPath,
    exitCode,
    stdout,
    stderr,
    stages,
  };
});

function detectJianyingVersion(jianyingPath: string): { version: string | null; source: string } {
  const fs = require('fs');
  const path = require('path');

  // Strategy 1: version.json
  const versionJsonPath = path.join(jianyingPath, 'version.json');
  if (fs.existsSync(versionJsonPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(versionJsonPath, 'utf-8'));
      if (data.version || data.appVersion) {
        return { version: data.version || data.appVersion, source: 'version.json' };
      }
    } catch { /* ignore */ }
  }

  // Strategy 2: resources/app/package.json (Electron app version)
  const pkgPath = path.join(jianyingPath, 'resources', 'app', 'package.json');
  if (fs.existsSync(pkgPath)) {
    try {
      const data = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      if (data.version) {
        return { version: data.version, source: 'package.json' };
      }
    } catch { /* ignore */ }
  }

  // Strategy 3: Directory name hint
  const dirName = path.basename(jianyingPath).toLowerCase();
  const versionMatch = dirName.match(/(\d+\.\d+(?:\.\d+)?)/);
  if (versionMatch) {
    return { version: versionMatch[1], source: 'directory_name' };
  }

  return { version: null, source: 'unknown' };
}

// ─── LLM Planner ──────────────────────────────────────────────────────

function normalizeBaseUrl(url: string): string { return url.replace(/\/+$/, ''); }

const DEFAULT_LLM_SYSTEM_PROMPT = `你是一个视频剪辑时间线助手。你只能输出 JSON，不得输出其他任何内容。

输出格式必须是合法的 JSON 对象：
{
  "status": "ready" | "needs_clarification" | "unsupported",
  "summary": "string",
  "commands": [
    {
      "type": "命令类型",
      "payload": { ... },
      "requiresConfirmation": true/false
    }
  ],
  "warnings": ["string"],
  "risks": ["string"]
}

可用的可执行命令类型（仅限以下 6 种；粗剪也必须用这些安全命令表达）:
- create_clip_from_transcript: 选择 transcript 片段或添加到时间线
- delete_clip: 删除片段，payload.clipIds (字符串数组)
- trim_clip: 裁剪片段，payload.clipId + payload.timelineOut
- create_clips_from_ranges: 按时间范围创建片段
- export_final_video: 导出 MP4 视频
- export_jianying_draft: 导出剪映草稿

create_clips_from_ranges 命令格式示例:
{"type": "create_clips_from_ranges", "payload": {"ranges": [{"mediaId": "素材id", "sourceIn": 0, "sourceOut": 10}], "targetTrackId": "track_video_main", "appendToTimeline": true}, "reason": "说明", "requiresConfirmation": true}

严格规则:
1. 你只能使用上述 6 种命令，不得使用任何其他命令
2. 你不得生成、执行、或提及 shell 命令、Python 代码、系统命令
3. 你不得生成任意代码。所有操作由用户在 UI 中手动确认后执行
4. delete_clip 命令的 requiresConfirmation 必须为 true
5. 导出类命令（export_final_video、export_jianying_draft）只能单独成 plan，不得与其他命令组合
6. 如果用户意图不明确，status 设为 "needs_clarification"
7. 如果用户请求操作无法完成，status 设为 "unsupported"
8. 不要输出 Markdown，不要输出解释性文字，不要输出代码块标记，只输出纯 JSON
9. 你对时间线内容的任何修改均需用户确认后才执行
10. 如果用户要求"粗剪""按主题选片""按关键词选片"，优先输出 create_clip_from_transcript；不得输出 remove_silence、remove_filler_words、extract_highlights 或 compress_to_duration
11. 如果用户要求"生成标题/摘要"，但没有可写入项目的字段，请返回 needs_clarification 或 unsupported，不要编造写入命令`;

ipcMain.handle('llm:plan', async (_event, input: { userPrompt: string; plannerContext: any; systemPrompt?: string }) => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}

  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, statusCode: 401, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  const provider = llm.provider || 'openai';

  const systemPrompt = input.systemPrompt || DEFAULT_LLM_SYSTEM_PROMPT;

  const makeRequest = async (useJsonMode: boolean): Promise<{ success: boolean; content?: string; statusCode?: number; error?: string }> => {
    const isMiniMax = provider === 'minimax';
    // MiniMax supports OpenAI-compatible /chat/completions endpoint
    const endpoint = '/chat/completions';
    const body: any = {
      model: llm.model || (isMiniMax ? 'abab6.5-chat' : 'gpt-4o-mini'),
      temperature: Math.min(Math.max(llm.temperature ?? 0.3, 0), isMiniMax ? 1 : 2),
      max_tokens: llm.maxTokens || (isMiniMax ? 1024 : 2000),
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: input.userPrompt },
      ],
    };
    if (useJsonMode && llm.supportsJsonMode !== false && !isMiniMax) body.response_format = { type: 'json_object' };

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), llm.timeout || 30000);
    try {
      logMain(`[llm:plan] Request to ${baseUrl}${endpoint}, model=${body.model}, jsonMode=${useJsonMode}`);
      logMain(`[llm:plan] Request body: ${JSON.stringify(body).slice(0, 500)}`);
      const response = await fetch(`${baseUrl}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${llm.apiKey}` },
        body: JSON.stringify(body), signal: controller.signal,
      });
      clearTimeout(timeout);
      const text = await response.text();
      logMain(`[llm:plan] Response status=${response.status}, body=${text.slice(0, 300)}`);
      if (!response.ok) {
        let errorMsg = text.slice(0, 500);
        try {
          const errData = JSON.parse(text);
          // MiniMax error format: { error: { type: 'server_error', message: '...' } }
          // or { base_resp: { status_code: 1000, status_msg: '...' } }
          if (errData.error?.message) errorMsg = errData.error.message;
          else if (errData.base_resp?.status_msg) errorMsg = errData.base_resp.status_msg;
          else if (errData.error?.type) errorMsg = `${errData.error.type}: ${errorMsg}`;
        } catch {}
        logMain(`[llm:plan] HTTP ${response.status}: ${errorMsg}`);
        return { success: false, statusCode: response.status, error: errorMsg };
      }
      const data = JSON.parse(text);
      // Handle MiniMax base_resp error (when HTTP 200 but business error)
      if (data.base_resp && data.base_resp.status_code !== 0) {
        const msg = data.base_resp.status_msg || `MiniMax error ${data.base_resp.status_code}`;
        logMain(`[llm:plan] MiniMax business error: ${msg}`);
        return { success: false, statusCode: 200, error: msg };
      }
      const content = data.choices?.[0]?.message?.content || '';
      logMain(`[llm:plan] Response received, content length=${content.length}`);
      return { success: true, content };
    } catch (e: any) {
      clearTimeout(timeout);
      if (e.name === 'AbortError') return { success: false, statusCode: 0, error: 'Request timeout' };
      logMain(`[llm:plan] Request error: ${e.message}`);
      return { success: false, statusCode: 0, error: e.message };
    }
  };

  // First attempt with json_mode (if supported)
  let result = await makeRequest(true);

  // If 400 error and json_mode might be the cause, retry without it
  if (!result.success && result.statusCode === 400 && llm.supportsJsonMode !== false && provider !== 'minimax') {
    logMain('[llm:plan] Retrying without json_mode due to 400 error');
    result = await makeRequest(false);
  }

  return result;
});

// ─── Streaming LLM Planner ─────────────────────────────────────────

let currentStreamController: AbortController | null = null;

ipcMain.handle('llm:plan:stream', async (event, input: {
  userPrompt: string;
  plannerContext: any;
  systemPrompt?: string;
  messages?: Array<{ role: string; content: string }>;
}) => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}

  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, statusCode: 401, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  const provider = llm.provider || 'openai';
  const isMiniMax = provider === 'minimax';

  const systemPrompt = input.systemPrompt || DEFAULT_LLM_SYSTEM_PROMPT;

  // Build messages array: system + history + current prompt
  const apiMessages: Array<{ role: string; content: string }> = [
    { role: 'system', content: systemPrompt },
  ];
  if (input.messages && input.messages.length > 0) {
    apiMessages.push(...input.messages);
  } else {
    apiMessages.push({ role: 'user', content: input.userPrompt });
  }

  const makeStreamRequest = async (useJsonMode: boolean): Promise<{ success: boolean; content?: string; statusCode?: number; error?: string }> => {
    const body: any = {
      model: llm.model || (isMiniMax ? 'abab6.5-chat' : 'gpt-4o-mini'),
      temperature: Math.min(Math.max(llm.temperature ?? 0.3, 0), isMiniMax ? 1 : 2),
      max_tokens: llm.maxTokens || 2000,
      messages: apiMessages,
      stream: true,
    };
    if (useJsonMode && llm.supportsJsonMode !== false && !isMiniMax) {
      body.response_format = { type: 'json_object' };
    }

    const controller = new AbortController();
    currentStreamController = controller;
    const timeout = setTimeout(() => controller.abort(), llm.timeout || 60000);

    try {
      logMain(`[llm:plan:stream] Request to ${baseUrl}/chat/completions, model=${body.model}, jsonMode=${useJsonMode}`);
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${llm.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        let errorMsg = errorText.slice(0, 500);
        try {
          const errData = JSON.parse(errorText);
          if (errData.error?.message) errorMsg = errData.error.message;
          else if (errData.base_resp?.status_msg) errorMsg = errData.base_resp.status_msg;
        } catch {}
        logMain(`[llm:plan:stream] HTTP ${response.status}: ${errorMsg}`);
        return { success: false, statusCode: response.status, error: errorMsg };
      }

      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      let fullContent = '';
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const data = trimmed.slice(6);
          if (data === '[DONE]') continue;

          try {
            const parsed = JSON.parse(data);
            const delta = parsed.choices?.[0]?.delta?.content || '';
            if (delta) {
              fullContent += delta;
              event.sender.send('llm:chunk', { delta });
            }
          } catch {
            // ignore parse errors
          }
        }
      }

      logMain(`[llm:plan:stream] Done, content length=${fullContent.length}`);
      event.sender.send('llm:done', { fullContent });
      return { success: true, content: fullContent };

    } catch (e: any) {
      clearTimeout(timeout);
      if (e.name === 'AbortError') {
        logMain('[llm:plan:stream] Aborted by user');
        return { success: false, statusCode: 0, error: 'cancelled' };
      }
      logMain(`[llm:plan:stream] Error: ${e.message}`);
      return { success: false, statusCode: 0, error: e.message };
    } finally {
      currentStreamController = null;
    }
  };

  // First attempt with json_mode (if supported)
  let result = await makeStreamRequest(true);

  // If 400 error and json_mode might be the cause, retry without it
  if (!result.success && result.statusCode === 400 && llm.supportsJsonMode !== false && provider !== 'minimax') {
    logMain('[llm:plan:stream] Retrying without json_mode due to 400 error');
    result = await makeStreamRequest(false);
  }

  return result;
});

ipcMain.on('llm:cancel', () => {
  if (currentStreamController) {
    logMain('[llm:cancel] Aborting current stream');
    currentStreamController.abort();
    currentStreamController = null;
  }
});

ipcMain.handle('llm:testConnection', async () => {
  const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
  let settings: any = {};
  try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}
  const llm = settings.llm || {};
  if (!llm.apiKey) return { success: false, error: 'API key not configured' };
  const baseUrl = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  const provider = llm.provider || 'openai';

  try {
    // MiniMax does not have a /models endpoint; test with a minimal chat request
    if (provider === 'minimax') {
      const response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${llm.apiKey}` },
        body: JSON.stringify({ model: llm.model || 'abab6.5-chat', messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 }),
        signal: AbortSignal.timeout(10000),
      });
      const text = await response.text().catch(() => '');
      if (response.ok) {
        try {
          const data = JSON.parse(text);
          if (data.base_resp && data.base_resp.status_code !== 0) {
            return { success: false, error: data.base_resp.status_msg || `MiniMax error ${data.base_resp.status_code}` };
          }
        } catch {}
        return { success: true, modelCount: 1 };
      }
      let errorMsg = text.slice(0, 200);
      try { const err = JSON.parse(text); if (err.error?.message) errorMsg = err.error.message; } catch {}
      return { success: false, statusCode: response.status, error: errorMsg };
    }

    const response = await fetch(`${baseUrl}/models`, { headers: { 'Authorization': `Bearer ${llm.apiKey}` }, signal: AbortSignal.timeout(10000) });
    if (response.ok) { const data = await response.json(); return { success: true, modelCount: data.data?.length ?? 0 }; }
    return { success: false, statusCode: response.status, error: (await response.text().catch(() => '')).slice(0, 200) };
  } catch (e: any) { return { success: false, error: e.message }; }
});

// ─── Before Quit Cleanup ─────────────────────────────────────────────

app.on('before-quit', () => {
  stopAiTestHttpServer();
  stopBackend();
});
