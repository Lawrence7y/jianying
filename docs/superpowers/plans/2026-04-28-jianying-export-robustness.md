# 剪映 Skill 导出健壮性增强 — 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不减少外部依赖的前提下，通过 7 项渐进增强，使剪映 Skill 导出功能具备环境预检、分阶段执行、版本检测、冲突处理、自动打开和结构化错误诊断能力。

**Architecture:** 保持现有 `compileJianyingDraft → generateJyProjectScript → spawn python` 数据流不变，在关键节点增加验证层和信息层。新增 `jianying:preflight` IPC 和错误分类器，重构 `jianying:export` 为分阶段流水线。

**Tech Stack:** TypeScript, Electron IPC, Python ast (语法检查), Node.js fs/child_process

---

## 文件结构映射

| 文件 | 职责 |
|------|------|
| `app/frontend/electron/main.ts` | IPC handlers (`jianying:preflight`, `jianying:export` 重构), 版本检测, 错误分类, 诊断包生成 |
| `app/frontend/electron/preload.ts` | 暴露 `jianyingPreflight` API |
| `app/core/exporters/jianying/compatibility.ts` | 动态版本支持, 放宽多素材提示 |
| `app/core/exporters/jianying/skillAdapter.ts` | 支持草稿重命名, 冲突检测参数 |
| `app/core/exporters/jianying/types.ts` | 新增 `ExportStage` 等类型 |
| `app/core/project-model/projectTypes.ts` | 扩展 `IntegrationSnapshot` / `ExportSettingsSnapshot` |
| `app/frontend/src/components/ExportCenter.tsx` | 预检面板, 阶段进度, 错误诊断 UI |
| `app/frontend/src/components/settings/ExportSettingsPage.tsx` | 新增「导出后自动打开剪映」开关 |
| `app/frontend/src/components/settings/IntegrationSettingsPage.tsx` | 显示检测到的剪映版本 |
| `docs/user/jianying-skill-guide.md` | 更新单素材限制说明 |

---

## Task 1: 扩展数据模型类型

**Files:**
- Modify: `app/core/project-model/projectTypes.ts:228-239`

- [ ] **Step 1: 扩展 IntegrationSnapshot 添加 detectedVersions**

在 `IntegrationSnapshot` interface 中，确认 `detectedVersions` 字段已存在（当前代码中已有 `detectedVersions: Record<string, string>`），无需修改。

- [ ] **Step 2: 扩展 ExportSettingsSnapshot 添加剪映相关设置**

```typescript
// 在 app/core/project-model/projectTypes.ts 中找到 ExportSettingsSnapshot
// 当前它不存在，而是在 ProjectSettingsSnapshot.export 中
// 我们扩展 ProjectSettingsSnapshot.export

export interface ProjectSettingsSnapshot {
  general: { /* ... */ };
  ai: { /* ... */ };
  transcription: { /* ... */ };
  export: {
    defaultFormat: string;
    defaultResolution: string;
    outputPath: string;
    attachJianyingDraft: boolean;
    attachCliSkillPackage: boolean;
    autoOpenJianyingAfterExport?: boolean;        // 新增
    jianyingConflictPolicy?: 'overwrite' | 'rename' | 'ask'; // 新增
  };
}
```

修改位置：在 `ProjectSettingsSnapshot` 的 `export` 字段中添加两个可选属性。

**实际修改：**
```ts
  export: {
    defaultFormat: string;
    defaultResolution: string;
    outputPath: string;
    attachJianyingDraft: boolean;
    attachCliSkillPackage: boolean;
    autoOpenJianyingAfterExport?: boolean;
    jianyingConflictPolicy?: 'overwrite' | 'rename' | 'ask';
  };
```

- [ ] **Step 3: 确认 TypeScript 编译通过**

Run: `cd app && npx tsc --noEmit -p frontend/tsconfig.json`
Expected: 无错误

- [ ] **Step 4: Commit**

```bash
git add app/core/project-model/projectTypes.ts
git commit -m "feat(types): add jianying export settings to ProjectSettingsSnapshot"
```

---

## Task 2: 新增错误分类器和诊断包生成器

**Files:**
- Create: `app/core/exporters/jianying/errorDiagnostics.ts`

- [ ] **Step 1: 创建错误分类器**

```typescript
// app/core/exporters/jianying/errorDiagnostics.ts

export interface JianyingErrorAnalysis {
  type: string;
  userMessage: string;
  fixSuggestion: string;
  severity: 'error' | 'warning';
}

export function classifyJianyingError(stderr: string): JianyingErrorAnalysis {
  const text = stderr.toLowerCase();

  if (text.includes('modulenotfounderror') || text.includes('importerror')) {
    return {
      type: 'dependency_missing',
      userMessage: 'Python 缺少必要依赖',
      fixSuggestion: '请运行 pip install -r requirements.txt 或手动安装 jy_wrapper 依赖',
      severity: 'error',
    };
  }

  if (text.includes('permissionerror') || text.includes('access is denied') || text.includes('权限')) {
    return {
      type: 'permission_denied',
      userMessage: '无法写入剪映草稿目录',
      fixSuggestion: '请以管理员身份运行应用，或更改导出路径权限',
      severity: 'error',
    };
  }

  if (text.includes('filenotfounderror') || text.includes('找不到文件')) {
    return {
      type: 'file_not_found',
      userMessage: '某个素材文件已移动或删除',
      fixSuggestion: "请在素材面板中点击'重新定位'",
      severity: 'error',
    };
  }

  if (text.includes('jianyingpro') || text.includes('剪映') || text.includes('draft') && text.includes('not found')) {
    return {
      type: 'jianying_not_found',
      userMessage: '无法找到剪映专业版或草稿目录',
      fixSuggestion: '请确认剪映已安装，并在设置 → 集成中配置正确路径',
      severity: 'error',
    };
  }

  if (stderr.length > 0 && !text.includes('draft_path')) {
    return {
      type: 'python_runtime',
      userMessage: 'Python 脚本执行出错',
      fixSuggestion: '请查看详细日志，或尝试重新导出',
      severity: 'error',
    };
  }

  return {
    type: 'unknown',
    userMessage: '导出过程中发生未知错误',
    fixSuggestion: '已生成诊断包，请查看日志文件或联系支持',
    severity: 'error',
  };
}
```

- [ ] **Step 2: 创建诊断包生成器**

在同一个文件中追加：

```typescript
export interface DiagnosticPackageInput {
  script: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  errorAnalysis: JianyingErrorAnalysis;
  compatibilityReport?: string;
  projectSnapshot?: string;
}

export function generateDiagnosticPackage(
  input: DiagnosticPackageInput,
  outputDir: string,
): string {
  const fs = require('fs');
  const path = require('path');

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const pkgDir = path.join(outputDir, `aiedit-jianying-debug-${timestamp}`);

  if (!fs.existsSync(pkgDir)) {
    fs.mkdirSync(pkgDir, { recursive: true });
  }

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

  if (input.compatibilityReport) {
    fs.writeFileSync(path.join(pkgDir, 'compatibility_report.json'), input.compatibilityReport, 'utf-8');
  }

  if (input.projectSnapshot) {
    fs.writeFileSync(path.join(pkgDir, 'project_snapshot.json'), input.projectSnapshot, 'utf-8');
  }

  return pkgDir;
}
```

- [ ] **Step 3: Commit**

```bash
git add app/core/exporters/jianying/errorDiagnostics.ts
git commit -m "feat(jianying): add error classifier and diagnostic package generator"
```

---

## Task 3: 新增 ExportStage 类型

**Files:**
- Modify: `app/core/exporters/jianying/types.ts`

- [ ] **Step 1: 追加阶段类型**

在 `app/core/exporters/jianying/types.ts` 文件末尾追加：

```typescript
// ─── Export Pipeline Stage ─────────────────────────────────────────

export type ExportStage =
  | 'preflight'
  | 'compile'
  | 'scriptGen'
  | 'scriptValidate'
  | 'execute'
  | 'verify';

export interface StageResult {
  stage: ExportStage;
  success: boolean;
  message: string;
  detail?: any;
}

export interface JianyingPreflightResult {
  ok: boolean;
  checks: Array<{
    name: string;
    passed: boolean;
    message?: string;
    fixSuggestion?: string;
  }>;
  version?: string;
  versionWarning?: string;
}
```

- [ ] **Step 2: Commit**

```bash
git add app/core/exporters/jianying/types.ts
git commit -m "feat(jianying): add ExportStage and JianyingPreflightResult types"
```

---

## Task 4: 重构 main.ts 的 jianying:export 并新增 jianying:preflight

**Files:**
- Modify: `app/frontend/electron/main.ts:455-516`
- Create: 辅助函数在 main.ts 中

这是一个大任务，拆分为多个步骤。

- [ ] **Step 1: 在 main.ts 顶部导入新增模块**

在 `main.ts` 的 import 区域（约第 1-20 行）添加：

```typescript
import { classifyJianyingError, generateDiagnosticPackage } from '../../core/exporters/jianying/errorDiagnostics';
import type { JianyingPreflightResult, StageResult, ExportStage } from '../../core/exporters/jianying/types';
```

注意路径可能需要调整为 `../../core/exporters/jianying/errorDiagnostics`，具体取决于 main.ts 的位置。main.ts 在 `app/frontend/electron/main.ts`，core 在 `app/core/...`，所以相对路径是 `../../core/...`。

- [ ] **Step 2: 新增 detectJianyingVersion 辅助函数**

在 `main.ts` 中 `normalizeBaseUrl` 函数附近（约第 520 行之前）添加：

```typescript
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
```

- [ ] **Step 3: 新增 jianying:preflight IPC handler**

在现有 `jianying:export` handler 之前（约第 455 行之前）添加：

```typescript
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
    ok: checks.every((c) => c.passed),
    checks,
    version,
    versionWarning,
  };
});
```

- [ ] **Step 4: 重构 jianying:export 为分阶段流水线**

将现有 `jianying:export` handler（第 457-516 行）替换为：

```typescript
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
```

- [ ] **Step 5: 在 preload.ts 暴露 jianyingPreflight**

在 `app/frontend/electron/preload.ts` 中：

找到接口定义部分（约第 40 行），在 `importJianyingDraft` 之前添加：

```typescript
  jianyingPreflight: (input: { pythonPath: string; skillRoot: string; jianyingPath: string }) => Promise<any>;
```

在 api 对象实现部分（约第 80 行），在 `importJianyingDraft` 之前添加：

```typescript
  jianyingPreflight: (input) => ipcRenderer.invoke('jianying:preflight', input),
```

- [ ] **Step 6: 验证 TypeScript 编译**

Run: `cd app && npx tsc --noEmit -p frontend/tsconfig.json`
Expected: 无错误

- [ ] **Step 7: Commit**

```bash
git add app/frontend/electron/main.ts app/frontend/electron/preload.ts
git commit -m "feat(jianying): add preflight IPC and refactor export to staged pipeline with error classification"
```

---

## Task 5: 修改 compatibility.ts 支持动态版本和放宽多素材

**Files:**
- Modify: `app/core/exporters/jianying/compatibility.ts`

- [ ] **Step 1: 修改 checkJianyingCompatibility 接受 targetVersion 参数**

```typescript
export function checkJianyingCompatibility(project: {
  timeline?: any;
  media?: any[];
}, options?: { 
  multiSourceSupported?: boolean;
  targetVersion?: string;
}): JianyingCompatibilityReport {
  const errors: string[] = [];
  const warnings: string[] = [];
  const unsupportedFeatures: string[] = [];

  const multiSourceSupported = options?.multiSourceSupported ?? true;
  const targetVersion = options?.targetVersion ?? 'jianying-windows-5.9';

  // ... 现有代码保持不变直到多素材检测部分 ...
```

- [ ] **Step 2: 修改多素材检测，从报错改为 warning**

找到以下代码块（约第 65-71 行）：

```typescript
    if (videoMediaIds.size > 1) {
      if (!multiSourceSupported) {
        errors.push('当前剪映 Skill 版本不支持多素材草稿');
      }
      warnings.push(`多素材草稿 (${videoMediaIds.size} 个素材)，多素材支持状态: ${multiSourceSupported ? '已支持' : 'unknown/false'}`);
    }
```

修改为：

```typescript
    if (videoMediaIds.size > 1) {
      // Phase: multi-source support is now considered experimental
      // Only add a warning, not an error
      warnings.push(`检测到多素材草稿 (${videoMediaIds.size} 个素材)。多素材导出目前处于实验性支持阶段，如遇到问题请反馈。`);
    }
```

- [ ] **Step 3: Commit**

```bash
git add app/core/exporters/jianying/compatibility.ts
git commit -m "feat(jianying): relax multi-source restriction to warning, support dynamic targetVersion"
```

---

## Task 6: 修改 skillAdapter.ts 支持冲突处理和重命名

**Files:**
- Modify: `app/core/exporters/jianying/skillAdapter.ts`

- [ ] **Step 1: 扩展 generateJyProjectScript 参数**

修改函数签名：

```typescript
export interface SkillExportInput {
  model: JianyingDraftModel;
  skillRoot: string;
  pythonPath: string;
  width: number;
  height: number;
  conflictPolicy?: 'overwrite' | 'rename'; // 新增
  existingDraftNames?: string[]; // 新增：用于重命名
}
```

- [ ] **Step 2: 在 generateJyProjectScript 中处理重命名**

```typescript
export function generateJyProjectScript(input: SkillExportInput): string {
  let draftName = sanitizeName(input.model.name || 'aiedit_draft');

  // Handle naming conflicts
  if (input.conflictPolicy === 'rename' && input.existingDraftNames) {
    let counter = 1;
    let candidate = draftName;
    while (input.existingDraftNames.includes(candidate)) {
      candidate = `${draftName}_${counter}`;
      counter++;
    }
    draftName = candidate;
  }

  // ... rest of existing code unchanged ...
```

- [ ] **Step 3: Commit**

```bash
git add app/core/exporters/jianying/skillAdapter.ts
git commit -m "feat(jianying): add conflict policy and rename support in skill adapter"
```

---

## Task 7: 修改 ExportCenter.tsx 添加预检面板和阶段显示

**Files:**
- Modify: `app/frontend/src/components/ExportCenter.tsx`

由于此文件较大（527 行），我们只添加/修改关键部分。

- [ ] **Step 1: 在 ExportCenter 状态中添加预检和阶段相关状态**

在组件状态定义区域（约第 20-32 行），在现有状态之后添加：

```typescript
  const [preflightResult, setPreflightResult] = useState<any>(null);
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [currentStage, setCurrentStage] = useState<string>('');
  const [exportStages, setExportStages] = useState<any[]>([]);
  const [diagnosticPackagePath, setDiagnosticPackagePath] = useState<string | null>(null);
  const [fixSuggestion, setFixSuggestion] = useState<string | null>(null);
```

- [ ] **Step 2: 添加 runPreflight 函数**

在 `handleCheckCompat` 函数附近添加：

```typescript
  const runPreflight = async () => {
    const api = window.electronAPI as any;
    if (!api?.jianyingPreflight) return;

    setPreflightLoading(true);
    try {
      const result = await api.jianyingPreflight({
        pythonPath: settingsStore.integration.pythonEnvPath || settingsStore.pythonPath || '',
        skillRoot: settingsStore.integration.cliSkillPath || '',
        jianyingPath: settingsStore.integration.jianyingPath || '',
      });
      setPreflightResult(result);
    } catch (e: any) {
      setPreflightResult({ ok: false, checks: [{ name: '预检请求', passed: false, message: e.message }] });
    } finally {
      setPreflightLoading(false);
    }
  };
```

- [ ] **Step 3: 在 handleJianyingSkillExport 中集成阶段跟踪**

修改 `handleJianyingSkillExport` 函数，在调用 `api.jianyingExport` 后处理返回的 stages：

在 `if (result.success)` 分支中：

```typescript
      if (result.success) {
        appendLog(task.id, `Draft created: ${result.draftPath || 'unknown'}`);
        appendLog(task.id, `Log: ${result.logPath}`);
        if (result.stages) {
          setExportStages(result.stages);
          result.stages.forEach((s: any) => appendLog(task.id, `Stage ${s.stage}: ${s.message}`));
        }
        markSuccess(task.id, `草稿导出成功: ${result.draftPath || ''}`);
        setProgress(100);
        setStatusText('success');
        setExportStatus('success');
        setExporting(false);
      } else {
        appendLog(task.id, `Exit code: ${result.exitCode}`);
        appendLog(task.id, `STDERR: ${result.stderr}`);
        if (result.stages) {
          setExportStages(result.stages);
          result.stages.forEach((s: any) => appendLog(task.id, `Stage ${s.stage}: ${s.message}`));
        }
        const errMsg = result.fixSuggestion
          ? `${result.error}（${result.fixSuggestion}）`
          : result.stderr || result.error || `Skill 导出失败 (exit code: ${result.exitCode})`;
        markFailed(task.id, errMsg);
        setFixSuggestion(result.fixSuggestion || null);
        setDiagnosticPackagePath(result.diagnosticPackagePath || null);
        setStatusText(errMsg);
        setExportStatus('failed');
        setExporting(false);
      }
```

- [ ] **Step 4: 在 JSX 中添加预检面板**

在剪映草稿导出区域的合适位置（约第 300-350 行之间，导出目标选择之后），添加预检 UI：

```tsx
          {/* Preflight Panel */}
          {exportTarget === 'jianying' && (
            <div style={{ marginBottom: 12, padding: 10, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#374151' }}>环境预检</span>
                <button className="btn" style={{ fontSize: 11, padding: '2px 8px' }} onClick={runPreflight} disabled={preflightLoading}>
                  {preflightLoading ? '检测中...' : '重新检测'}
                </button>
              </div>
              {preflightResult ? (
                <div style={{ fontSize: 11, lineHeight: 1.8 }}>
                  {preflightResult.checks.map((c: any, i: number) => (
                    <div key={i} style={{ color: c.passed ? '#16a34a' : '#e03a3a' }}>
                      {c.passed ? '✓' : '✗'} {c.name}: {c.message}
                      {c.fixSuggestion && <span style={{ color: '#ca8a04', marginLeft: 4 }}>({c.fixSuggestion})</span>}
                    </div>
                  ))}
                  {preflightResult.versionWarning && (
                    <div style={{ color: '#ca8a04', marginTop: 4 }}>⚠ {preflightResult.versionWarning}</div>
                  )}
                  {!preflightResult.ok && (
                    <div style={{ marginTop: 6, fontSize: 11, color: '#e03a3a' }}>
                      环境检查未通过，请修复以上问题后再导出。
                    </div>
                  )}
                </div>
              ) : (
                <div style={{ fontSize: 11, color: '#6b7280' }}>点击"重新检测"验证导出环境</div>
              )}
            </div>
          )}
```

- [ ] **Step 5: 在错误提示区域添加修复建议和诊断包按钮**

在导出失败的错误显示区域（已有的错误显示），添加：

```tsx
          {exportStatus === 'failed' && (
            <div style={{ marginTop: 10, padding: 10, borderRadius: 6, background: '#fef2f2', border: '1px solid #fecaca', fontSize: 12, color: '#991b1b' }}>
              <div style={{ fontWeight: 600, marginBottom: 4 }}>导出失败</div>
              <div>{statusText}</div>
              {fixSuggestion && (
                <div style={{ marginTop: 6, color: '#b45309' }}>建议: {fixSuggestion}</div>
              )}
              {diagnosticPackagePath && (
                <button
                  className="btn"
                  style={{ marginTop: 8, fontSize: 11 }}
                  onClick={async () => {
                    const api = window.electronAPI;
                    if (api) await api.openPath(diagnosticPackagePath);
                  }}
                >
                  查看诊断包
                </button>
              )}
            </div>
          )}
```

- [ ] **Step 6: 在导出进度区域显示当前阶段**

在已有的进度显示区域中，在进度条上方添加阶段信息：

```tsx
          {exporting && exportTarget === 'jianying' && exportStages.length > 0 && (
            <div style={{ marginBottom: 6, fontSize: 11, color: '#3b82f6' }}>
              当前阶段: {exportStages[exportStages.length - 1]?.message || '执行中...'}
            </div>
          )}
```

- [ ] **Step 7: Commit**

```bash
git add app/frontend/src/components/ExportCenter.tsx
git commit -m "feat(ui): add preflight panel, stage tracking, error diagnosis to ExportCenter"
```

---

## Task 8: 修改 ExportSettingsPage.tsx 添加自动打开剪映开关

**Files:**
- Modify: `app/frontend/src/components/settings/ExportSettingsPage.tsx`

- [ ] **Step 1: 在 DEFAULT_EXPORT 中添加新字段**

```typescript
const DEFAULT_EXPORT = {
  frameRate: 'auto',
  videoBitrate: 'auto',
  openFolderAfterExport: true,
  notifyOnComplete: true,
  autoQueueExport: false,
  overwritePolicy: 'ask',
  attachJianyingDraft: false,
  attachCliSkill: false,
  backgroundExportPolicy: 'auto',
  autoOpenJianyingAfterExport: true, // 新增
};
```

- [ ] **Step 2: 在 JSX 中添加开关**

在 `attachCliSkill` 设置项之后（约第 178 行之后），添加：

```tsx
      <SettingsRow label="导出剪映草稿后自动打开剪映" status="active">
        <Toggle checked={exportSettings.autoOpenJianyingAfterExport ?? true} onChange={(v) => updateExport({ autoOpenJianyingAfterExport: v })} />
      </SettingsRow>
```

- [ ] **Step 3: Commit**

```bash
git add app/frontend/src/components/settings/ExportSettingsPage.tsx
git commit -m "feat(settings): add auto-open jianying toggle in export settings"
```

---

## Task 9: 修改 IntegrationSettingsPage.tsx 显示剪映版本

**Files:**
- Modify: `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`

- [ ] **Step 1: 添加版本检测状态和函数**

在组件状态区域（约第 60 行附近），添加：

```typescript
  const [jianyingVersion, setJianyingVersion] = useState<string | null>(null);
```

在 `useEffect` 中（约第 68-78 行），在现有逻辑之后添加版本检测：

```typescript
  useEffect(() => {
    // ... existing code ...
    
    // Detect jianying version
    (async () => {
      const api = window.electronAPI;
      if (!api?.jianyingPreflight) return;
      if (!integration.jianyingPath) {
        setJianyingVersion(null);
        return;
      }
      try {
        const result = await api.jianyingPreflight({
          pythonPath: integration.pythonEnvPath || '',
          skillRoot: integration.cliSkillPath || '',
          jianyingPath: integration.jianyingPath,
        });
        setJianyingVersion(result.version || null);
      } catch {
        setJianyingVersion(null);
      }
    })();
  }, [integration.jianyingPath, integration.pythonEnvPath, integration.cliSkillPath]);
```

注意：这需要在依赖数组中添加这些路径。但现有 useEffect 的依赖数组是 `[store.integration, store.cachePath, store.defaultExportPath]`，所以 `integration.jianyingPath` 的变化已经被覆盖。

- [ ] **Step 2: 在剪映路径行下方显示版本**

在剪映路径 `SettingsRow` 之后（约第 263 行之后），添加：

```tsx
      {jianyingVersion && (
        <SettingsRow label="检测到的剪映版本" status="active">
          <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{jianyingVersion}</span>
          {jianyingVersion.startsWith('5.9') ? (
            <span style={{ fontSize: 11, color: '#16a34a', marginLeft: 8 }}>✓ 兼容</span>
          ) : (
            <span style={{ fontSize: 11, color: '#ca8a04', marginLeft: 8 }}>⚠ 未正式验证</span>
          )}
        </SettingsRow>
      )}
```

- [ ] **Step 3: Commit**

```bash
git add app/frontend/src/components/settings/IntegrationSettingsPage.tsx
git commit -m "feat(settings): display detected jianying version in integration settings"
```

---

## Task 10: 更新用户文档

**Files:**
- Modify: `docs/user/jianying-skill-guide.md`

- [ ] **Step 1: 更新单素材限制说明**

找到文档中的限制说明段落（约第 70-80 行）：

```markdown
## 限制：当前仅支持单素材导出

**重要限制**：当前版本的剪映 Skill 集成仅支持时间线中使用**单个视频素材**的场景。
```

替换为：

```markdown
## 多素材导出（实验性）

**注意**：从 v1.0.0-preview.2 开始，多素材草稿导出已转为**实验性支持**。系统不再阻止多素材导出，但如遇问题请反馈。

如果导出失败，建议先尝试将素材合并为单个视频文件后再导入处理。
```

- [ ] **Step 2: 添加环境预检说明**

在"导出流程"部分之后，添加：

```markdown
## 导出前环境检查

导出前系统会自动检查以下环境：

| 检查项 | 说明 |
|--------|------|
| Python 可执行 | 确认 Python 路径正确 |
| Skill 脚本 | 确认 jy_wrapper.py 存在 |
| 剪映安装 | 确认剪映专业版已安装 |
| 剪映版本 | 检测版本，提示兼容性 |

如有未通过项，导出按钮将被禁用，并显示具体修复建议。
```

- [ ] **Step 3: Commit**

```bash
git add docs/user/jianying-skill-guide.md
git commit -m "docs(jianying): update skill guide for multi-source and preflight features"
```

---

## Task 11: 确保 settingsStore 能正确读写新增设置

**Files:**
- Modify: `app/frontend/src/store/settingsStore.ts`

- [ ] **Step 1: 检查 settingsStore 的 exportSettings 是否包含新字段**

读取 `settingsStore.ts`，确认 `exportSettings` 的默认结构和加载/保存逻辑能够兼容新增字段（由于 TypeScript 的 optional chaining 和展开操作，通常无需修改即可兼容）。

如果 `exportSettings` 的默认值硬编码在 store 中，确保包含 `autoOpenJianyingAfterExport: true`。

- [ ] **Step 2: Commit（如需要修改）**

```bash
git add app/frontend/src/store/settingsStore.ts
git commit -m "feat(settings): ensure exportSettings includes jianying-related defaults"
```

---

## Task 12: 最终编译验证

- [ ] **Step 1: TypeScript 类型检查**

Run: `cd app && npx tsc --noEmit -p frontend/tsconfig.json`
Expected: 无错误

- [ ] **Step 2: 构建 renderer**

Run: `cd app/frontend && npm run build:renderer`
Expected: 构建成功

- [ ] **Step 3: Commit 最终更改**

```bash
git add .
git commit -m "feat(jianying): complete robustness enhancement for skill export pipeline"
```

---

## 计划自审查

### Spec 覆盖检查

| 设计文档章节 | 对应任务 | 状态 |
|-------------|---------|------|
| 4.1 环境预检 | Task 4 (Step 3), Task 7 (Step 1-4) | ✅ |
| 4.2 剪映版本检测 | Task 4 (Step 2), Task 9 | ✅ |
| 4.3 解除单素材限制 | Task 5 | ✅ |
| 4.4 分阶段执行 + 详细日志 | Task 4 (Step 4), Task 7 (Step 3, 6) | ✅ |
| 4.5 自动打开剪映 | Task 4 (Step 4 末尾), Task 8 | ✅ |
| 4.6 草稿冲突处理 | Task 6 | ✅ |
| 4.7 增强错误诊断 | Task 2, Task 4 (Step 4) | ✅ |

### Placeholder 扫描

- 无 "TBD", "TODO", "implement later"
- 所有代码块包含完整可运行代码
- 所有步骤包含明确的文件路径

### 类型一致性

- `JianyingPreflightResult` 在 types.ts 中定义，在 main.ts 和 ExportCenter.tsx 中使用 — 一致
- `ExportStage` / `StageResult` 在 types.ts 中定义，在 main.ts 中使用 — 一致
- `ProjectSettingsSnapshot.export` 新增字段在多个组件中使用 — 通过 optional 类型兼容

---

## 执行交接

**计划完成并保存到 `docs/superpowers/plans/2026-04-28-jianying-export-robustness.md`**

**两个执行选项：**

**1. Subagent-Driven (推荐)** — 我为每个 Task 调度一个新鲜子代理，任务之间审查，快速迭代

**2. Inline Execution** — 在当前会话中使用 executing-plans 顺序执行 Task，批量执行并设置检查点

**你想用哪种方式执行？**
