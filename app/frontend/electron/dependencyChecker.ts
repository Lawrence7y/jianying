import * as fs from 'fs';
import * as path from 'path';
import { spawnSync } from 'child_process';
import { net } from 'electron';

// ─── Types ─────────────────────────────────────────────────────────────

export interface DependencyFixHint {
  title: string;
  reason: string;
  steps: string[];
  action?: 'select_path' | 'open_url' | 'run_check' | 'copy_command';
}

export interface DependencyCheckResult {
  key: string;
  name: string;
  status: 'ok' | 'warn' | 'error';
  message: string;
  details?: string;
  fix?: DependencyFixHint;
  checkedAt: string;
}

// ─── Result builders ───────────────────────────────────────────────────

function ok(key: string, name: string, message: string, details?: string): DependencyCheckResult {
  return { key, name, status: 'ok', message, details, checkedAt: new Date().toISOString() };
}

function warn(key: string, name: string, message: string, fix?: DependencyFixHint, details?: string): DependencyCheckResult {
  return { key, name, status: 'warn', message, details, fix, checkedAt: new Date().toISOString() };
}

function error_(key: string, name: string, message: string, fix?: DependencyFixHint, details?: string): DependencyCheckResult {
  return { key, name, status: 'error', message, details, fix, checkedAt: new Date().toISOString() };
}

// ─── Internal helpers ──────────────────────────────────────────────────

function isWritable(dirPath: string): { ok: boolean; error?: string } {
  if (!fs.existsSync(dirPath)) {
    return { ok: false, error: '目录不存在' };
  }
  const testFile = path.join(dirPath, '.aiedit_write_test');
  try {
    fs.writeFileSync(testFile, 'test', 'utf-8');
    fs.unlinkSync(testFile);
    return { ok: true };
  } catch (e: any) {
    return { ok: false, error: e.message };
  }
}

function lookupPath(cmd: string): string | undefined {
  const which = process.platform === 'win32'
    ? spawnSync('where', [cmd], { timeout: 5000, encoding: 'utf-8' })
    : spawnSync('which', [cmd], { timeout: 5000, encoding: 'utf-8' });
  if (which.status === 0 && which.stdout.trim()) {
    return which.stdout.trim().split('\n')[0].trim();
  }
  return undefined;
}

function runFfmpeg(ffmpegPath: string): { ok: boolean; version?: string; error?: string } {
  const r = spawnSync(ffmpegPath, ['-version'], { timeout: 10000, encoding: 'utf-8' });
  if (r.error) {
    const err = r.error as any;
    return { ok: false, error: err.code === 'ENOENT' ? '未找到' : err.message };
  }
  if (r.status !== 0) {
    return { ok: false, error: (r.stderr || '').slice(0, 200) };
  }
  const firstLine = (r.stdout || '').split('\n')[0] || '';
  const match = firstLine.match(/ffmpeg version (\S+)/i);
  return { ok: true, version: match ? match[1] : undefined };
}

function runPythonVersion(pythonPath: string): { ok: boolean; version?: string; error?: string } {
  const r = spawnSync(pythonPath, ['--version'], { timeout: 10000, encoding: 'utf-8' });
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const match = out.match(/Python (\d+\.\d+\.\d+)/i);
  if (match) return { ok: true, version: match[1] };
  if (r.error) {
    const err = r.error as any;
    return { ok: false, error: err.code === 'ENOENT' ? '未找到' : err.message };
  }
  return { ok: false, error: out.slice(0, 200) || '未知错误' };
}

function runPythonImport(pythonPath: string, mod: string): boolean {
  const r = spawnSync(pythonPath, ['-c', `import ${mod}`], { timeout: 15000, encoding: 'utf-8' });
  return r.status === 0;
}

// ─── 10 Check Functions ────────────────────────────────────────────────

export async function checkFFmpeg(ffmpegPath: string): Promise<DependencyCheckResult> {
  const effectivePath = ffmpegPath || lookupPath('ffmpeg') || 'ffmpeg';
  const r = runFfmpeg(effectivePath);
  if (r.ok) {
    return ok('ffmpeg', 'FFmpeg', `FFmpeg 可用 (${effectivePath})`, r.version ? `版本: ${r.version}` : undefined);
  }
  if (ffmpegPath && ffmpegPath !== 'ffmpeg') {
    const fallback = runFfmpeg('ffmpeg');
    if (fallback.ok) {
      return ok('ffmpeg', 'FFmpeg', `FFmpeg 可用 (PATH 中的 ffmpeg)`, fallback.version ? `版本: ${fallback.version}` : undefined);
    }
  }
  return error_('ffmpeg', 'FFmpeg', `FFmpeg 不可用: ${r.error || '未找到'}`, {
    title: '安装 FFmpeg',
    reason: 'FFmpeg 是音视频处理的核心依赖',
    steps: [
      '下载 FFmpeg: https://ffmpeg.org/download.html',
      '将 ffmpeg.exe 所在目录添加到 PATH 环境变量',
      '或在设置中指定 ffmpeg.exe 的完整路径',
    ],
    action: 'open_url',
  });
}

export async function checkPython(pythonPath: string): Promise<DependencyCheckResult> {
  const candidates = pythonPath
    ? [pythonPath]
    : (process.platform === 'win32' ? ['py', 'python', 'python3'] : ['python3', 'python']);
  for (const cmd of candidates) {
    const args = process.platform === 'win32' && cmd === 'py' ? ['-3', '--version'] : ['--version'];
    const r = spawnSync(cmd, args, { timeout: 10000, encoding: 'utf-8' });
    const out = ((r.stdout || '') + (r.stderr || '')).trim();
    const match = out.match(/Python (\d+\.\d+\.\d+)/i);
    if (match) {
      return ok('python', 'Python 环境', `Python 可用 (${cmd})`, `版本: ${match[1]}`);
    }
  }
  const tried = candidates.join(', ');
  return error_('python', 'Python 环境', `Python 不可用，尝试了: ${tried}`, {
    title: '安装 Python',
    reason: 'Python 用于运行后端服务及 AI 模型',
    steps: [
      '下载 Python: https://www.python.org/downloads/',
      '安装时勾选 "Add Python to PATH"',
      '或在设置中指定 python.exe 的完整路径',
    ],
    action: 'open_url',
  });
}

export async function checkBackend(backendDir: string, pythonPath: string): Promise<DependencyCheckResult> {
  if (!backendDir) {
    return warn('backend', '后端服务', '未配置后端目录', {
      title: '配置后端目录',
      reason: '需要后端服务目录才能运行',
      steps: ['在设置中指定后端代码所在的目录路径'],
      action: 'select_path',
    });
  }
  if (!fs.existsSync(backendDir)) {
    return error_('backend', '后端服务', `目录不存在: ${backendDir}`, {
      title: '检查后端路径',
      reason: '指定的后端目录不存在',
      steps: ['确认后端代码已克隆到本地', '在设置中指定正确的后端目录路径'],
      action: 'select_path',
    });
  }
  const mainPy = path.join(backendDir, 'main.py');
  if (!fs.existsSync(mainPy)) {
    return error_('backend', '后端服务', `main.py 不存在: ${mainPy}`, {
      title: '检查后端代码',
      reason: '后端代码中缺少 main.py',
      steps: ['确认后端代码已正确克隆', '检查目录结构是否正确'],
      action: 'select_path',
    });
  }
  let depsOk = true;
  for (const mod of ['fastapi', 'uvicorn']) {
    if (!runPythonImport(pythonPath, mod)) {
      depsOk = false;
      break;
    }
  }
  if (!depsOk) {
    return warn('backend', '后端服务', '部分 Python 依赖未安装 (fastapi, uvicorn)', {
      title: '安装后端依赖',
      reason: '后端服务需要 fastapi 和 uvicorn',
      steps: [`运行: "${pythonPath}" -m pip install fastapi uvicorn`],
      action: 'copy_command',
    }, `main.py 已找到: ${mainPy}`);
  }
  return ok('backend', '后端服务', '后端目录正常', `main.py: ${mainPy}`);
}

export async function checkFasterWhisper(pythonPath: string): Promise<DependencyCheckResult> {
  const installed = runPythonImport(pythonPath, 'faster_whisper');
  if (installed) {
    return ok('faster_whisper', 'faster-whisper', 'faster-whisper 已安装');
  }
  return error_('faster_whisper', 'faster-whisper', 'faster-whisper 未安装', {
    title: '安装 faster-whisper',
    reason: 'faster-whisper 用于本地语音识别',
    steps: [`运行: "${pythonPath}" -m pip install faster-whisper`],
    action: 'copy_command',
  });
}

export async function checkWhisperHttp(whisperUrl: string): Promise<DependencyCheckResult> {
  if (!whisperUrl) {
    return warn('whisper_http', 'Whisper HTTP 服务', '未配置 Whisper 服务地址', {
      title: '配置 Whisper 服务',
      reason: '未设置 Whisper HTTP 服务地址',
      steps: ['在设置中输入 Whisper 服务的 URL', '默认地址: http://127.0.0.1:8000'],
    });
  }
  return new Promise((resolve) => {
    const req = net.request({ url: `${whisperUrl.replace(/\/$/, '')}/health`, method: 'GET' });
    const timeout = setTimeout(() => {
      req.abort();
      resolve(warn('whisper_http', 'Whisper HTTP 服务', `连接超时 (${whisperUrl})`, {
        title: '检查 Whisper 服务连接',
        reason: 'Whisper 服务连接超时',
        steps: ['确认服务已启动', '检查网络连接', '在设置中确认 URL 正确'],
      }));
    }, 10000);
    req.on('response', (res) => {
      clearTimeout(timeout);
      if (res.statusCode === 200) {
        resolve(ok('whisper_http', 'Whisper HTTP 服务', `服务正常 (${whisperUrl})`));
      } else {
        resolve(warn('whisper_http', 'Whisper HTTP 服务', `服务返回状态码 ${res.statusCode}`, {
          title: '检查 Whisper 服务',
          reason: 'Whisper 服务响应异常',
          steps: ['检查服务日志', `确认 ${whisperUrl}/health 可访问`],
        }));
      }
    });
    req.on('error', (e: any) => {
      clearTimeout(timeout);
      resolve(warn('whisper_http', 'Whisper HTTP 服务', `无法连接: ${e.message}`, {
        title: '启动 Whisper 服务',
        reason: '无法连接 Whisper HTTP 服务',
        steps: ['确认 Whisper 服务已启动', `检查地址是否正确: ${whisperUrl}`],
      }));
    });
    req.end();
  });
}

export async function checkJianying(jianyingPath: string): Promise<DependencyCheckResult> {
  if (!jianyingPath) {
    return warn('jianying', '剪映专业版', '未配置剪映路径', {
      title: '配置剪映路径',
      reason: '需要剪映专业版进行草稿导出',
      steps: ['在设置中指定 JianyingPro.exe 的完整路径', '通常位于: C:\\Program Files\\JianyingPro\\JianyingPro.exe'],
      action: 'select_path',
    });
  }
  if (!fs.existsSync(jianyingPath)) {
    return error_('jianying', '剪映专业版', `文件不存在: ${jianyingPath}`, {
      title: '检查剪映路径',
      reason: '指定的剪映可执行文件不存在',
      steps: ['确认剪映专业版已安装', '检查路径是否正确', '重新在设置中选择正确的路径'],
      action: 'select_path',
    });
  }
  return ok('jianying', '剪映专业版', '已找到');
}

export async function checkSkill(cliSkillPath: string, pythonPath: string): Promise<DependencyCheckResult> {
  if (!cliSkillPath) {
    return warn('skill', 'CLI 技能', '未配置技能路径', {
      title: '配置 CLI 技能路径',
      reason: '需要技能脚本路径进行自动化操作',
      steps: ['在设置中指定 CLI 技能的目录路径'],
      action: 'select_path',
    });
  }
  if (!fs.existsSync(cliSkillPath)) {
    return error_('skill', 'CLI 技能', `路径不存在: ${cliSkillPath}`, {
      title: '检查技能路径',
      reason: '指定的 CLI 技能路径不存在',
      steps: ['确认技能目录已克隆到本地', '检查路径是否正确'],
      action: 'select_path',
    });
  }
  let entries: string[];
  try {
    entries = fs.readdirSync(cliSkillPath);
  } catch (e: any) {
    return error_('skill', 'CLI 技能', `无法读取目录: ${e.message}`, {
      title: '检查技能目录权限',
      reason: '无法读取 CLI 技能目录',
      steps: ['确认目录可读', `路径: ${cliSkillPath}`],
    });
  }
  const pyFiles = entries.filter(f => f.endsWith('.py'));
  if (pyFiles.length === 0) {
    return warn('skill', 'CLI 技能', '目录中未找到 Python 脚本');
  }
  const firstScript = path.join(cliSkillPath, pyFiles[0]);
  const r = spawnSync(pythonPath, [firstScript, '--help'], { timeout: 15000, encoding: 'utf-8' });
  if (r.error || r.status !== 0) {
    return warn('skill', 'CLI 技能', `脚本执行测试失败: ${((r.stderr || r.stdout || '')).slice(0, 150)}`, {
      title: '检查技能脚本',
      reason: 'CLI 技能脚本无法正常执行',
      steps: ['确认 Python 环境正确', `确认 ${firstScript} 依赖已安装`],
    });
  }
  return ok('skill', 'CLI 技能', '技能目录正常');
}

export async function checkCacheDir(cachePath: string): Promise<DependencyCheckResult> {
  if (!cachePath) {
    return warn('cache_dir', '缓存目录', '未配置缓存目录', {
      title: '配置缓存目录',
      reason: '缓存目录用于存储临时文件',
      steps: ['在设置中指定缓存目录路径'],
      action: 'select_path',
    });
  }
  const w = isWritable(cachePath);
  if (w.ok) return ok('cache_dir', '缓存目录', `可写 (${cachePath})`);
  return error_('cache_dir', '缓存目录', `不可写: ${w.error}`, {
    title: '检查缓存目录',
    reason: '缓存目录不可用会影响程序运行',
    steps: [`确保目录存在且有写入权限: ${cachePath}`, '或在设置中更换缓存目录'],
    action: 'select_path',
  });
}

export async function checkExportDir(exportPath: string): Promise<DependencyCheckResult> {
  if (!exportPath) {
    return warn('export_dir', '导出目录', '未配置导出目录', {
      title: '配置导出目录',
      reason: '导出目录用于保存导出的文件',
      steps: ['在设置中指定导出目录路径'],
      action: 'select_path',
    });
  }
  const w = isWritable(exportPath);
  if (w.ok) return ok('export_dir', '导出目录', `可写 (${exportPath})`);
  return error_('export_dir', '导出目录', `不可写: ${w.error}`, {
    title: '检查导出目录',
    reason: '导出目录不可用将无法保存导出文件',
    steps: [`确保目录存在且有写入权限: ${exportPath}`, '或在设置中更换导出目录'],
    action: 'select_path',
  });
}

export async function checkLLMNetwork(llmBaseUrl: string): Promise<DependencyCheckResult> {
  if (!llmBaseUrl) {
    return warn('llm_network', 'LLM 网络连接', '未配置 LLM API 地址', {
      title: '配置 LLM API',
      reason: '需要 LLM API 地址进行智能规划',
      steps: ['在设置中输入 LLM API 的 Base URL', '例如: https://api.openai.com/v1'],
    });
  }
  try {
    const baseUrl = llmBaseUrl.replace(/\/+$/, '');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const response = await fetch(`${baseUrl}/models`, { signal: controller.signal });
    clearTimeout(timeout);
    if (response.ok) {
      return ok('llm_network', 'LLM 网络连接', `可访问 (${baseUrl})`);
    }
    return warn('llm_network', 'LLM 网络连接', `返回状态码 ${response.status}`, {
      title: '检查 LLM API 地址',
      reason: 'LLM API 返回了异常状态',
      steps: ['检查 API 地址是否正确', '确认 API Key 是否有效'],
    });
  } catch (e: any) {
    const msg = e.name === 'AbortError' ? '连接超时' : e.message;
    return warn('llm_network', 'LLM 网络连接', `无法连接: ${msg}`, {
      title: '检查网络连接',
      reason: '无法连接 LLM API 服务',
      steps: ['检查 API 地址是否正确', '确认网络连接正常', '如使用代理，请在系统设置中配置'],
    });
  }
}

// ─── Entry Points ──────────────────────────────────────────────────────

export async function checkAll(settings: {
  ffmpegPath: string; pythonPath: string; backendDir: string;
  whisperServiceUrl: string; jianyingPath: string; cliSkillPath: string;
  cachePath: string; exportPath: string; llmBaseUrl: string;
}): Promise<DependencyCheckResult[]> {
  return Promise.all([
    checkFFmpeg(settings.ffmpegPath),
    checkPython(settings.pythonPath),
    checkBackend(settings.backendDir, settings.pythonPath),
    checkFasterWhisper(settings.pythonPath),
    checkWhisperHttp(settings.whisperServiceUrl),
    checkJianying(settings.jianyingPath),
    checkSkill(settings.cliSkillPath, settings.pythonPath),
    checkCacheDir(settings.cachePath),
    checkExportDir(settings.exportPath),
    checkLLMNetwork(settings.llmBaseUrl),
  ]);
}

export async function checkOne(key: string, settings: Record<string, string>): Promise<DependencyCheckResult> {
  const s = (k: string) => settings[k] || '';
  switch (key) {
    case 'ffmpeg': return checkFFmpeg(s('ffmpegPath'));
    case 'python': return checkPython(s('pythonPath'));
    case 'backend': return checkBackend(s('backendDir'), s('pythonPath'));
    case 'faster_whisper': return checkFasterWhisper(s('pythonPath'));
    case 'whisper_http': return checkWhisperHttp(s('whisperServiceUrl'));
    case 'jianying': return checkJianying(s('jianyingPath'));
    case 'skill': return checkSkill(s('cliSkillPath'), s('pythonPath'));
    case 'cache_dir': return checkCacheDir(s('cachePath'));
    case 'export_dir': return checkExportDir(s('exportPath'));
    case 'llm_network': return checkLLMNetwork(s('llmBaseUrl'));
    default: return error_(key, key, `未知检查项: ${key}`);
  }
}

// ─── Backward-compat: keep runAllChecks so old IPC handler can call it ──

export async function runAllChecks(inputs: {
  ffmpegPath?: string; pythonPath?: string; whisperServiceUrl?: string;
  cachePath?: string; exportPath?: string;
}): Promise<DependencyCheckResult[]> {
  return checkAll({
    ffmpegPath: inputs.ffmpegPath || '',
    pythonPath: inputs.pythonPath || '',
    backendDir: '',
    whisperServiceUrl: inputs.whisperServiceUrl || 'http://127.0.0.1:8000',
    jianyingPath: '',
    cliSkillPath: '',
    cachePath: inputs.cachePath || '',
    exportPath: inputs.exportPath || '',
    llmBaseUrl: '',
  });
}
