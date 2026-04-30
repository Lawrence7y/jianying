# AIEdit Agent Test Interface 实施文档

> 目标：为 AIEdit 增加一个给 AI Agent 调用的测试、诊断与调优接口，使 AI 能够以结构化方式创建测试项目、操作核心流程、读取状态快照、执行 dry-run、分析日志并输出修复建议。

---

## 0. 文档定位

本文档是一份 **可执行开发说明**，可直接交给 Cursor / Claude Code / Codex / 其他 AI 编程 Agent 执行。

本功能不是普通用户功能，而是一个开发者能力：

```txt
AIEdit Agent Test Interface
```

中文名称：

```txt
AI 调试控制接口 / AI 自动化测试接口 / AI 评测与调优接口
```

核心原则：

> AI 不应该只通过截图“看见界面”，而应该能读取状态、调用动作、验证结果、输出报告。

---

## 1. 背景与可行性判断

AIEdit 当前架构已经适合增加这个能力：

- Electron + TypeScript + Vite
- 主进程与渲染进程通过 IPC 通信
- 已存在 backend service / IPC handler / frontend store 结构
- 已存在 mock transcription / task system / diagnostics / dependency checks / FFmpeg export plan
- 未来还要支持 Jianying draft dry-run / compatibility checker

因此，新增一个 AI 可调用的测试控制层是可行的。

推荐架构：

```txt
AI / Cursor / Claude Code / Codex
        ↓
MCP Server / Local Dev Control API
        ↓
AIEdit Agent Test Interface
        ↓
Electron IPC / Backend Services / Stores / Exporters
        ↓
Project / Timeline / Transcript / Export / Diagnostics
```

---

## 2. 功能边界

### 2.1 本阶段要做

V0.1 只做开发者测试接口，不做公开插件系统。

必须支持：

| 能力 | 说明 |
|---|---|
| 创建测试项目 | 创建隔离的 demo/test project |
| 重置测试环境 | 清空测试 workspace，不影响用户真实项目 |
| 导入测试素材 | 从白名单测试素材目录导入 |
| mock 转写 | 生成稳定、可复现的词级字幕 |
| 选择词语 | 通过 wordId 选择片段 |
| 编译时间线 | 将选中的词语映射为 timeline clips |
| FFmpeg dry-run | 只生成 export plan，不执行真实导出 |
| Jianying dry-run | 只生成中间模型/兼容性报告，不写入真实剪映目录 |
| 读取诊断快照 | 返回 project/media/transcript/timeline/tasks/logs/dependencies |
| 生成测试报告 | 基于状态快照和断言输出结构化报告 |

---

### 2.2 本阶段不做

暂不实现：

| 不做内容 | 原因 |
|---|---|
| 公开插件 API | 当前阶段过早 |
| 让 AI 直接修改源代码 | 安全风险高 |
| 让 AI 任意访问文件系统 | 容易破坏用户数据 |
| 真实写入剪映草稿目录 | V0.1 只允许 dry-run |
| 真实执行复杂 FFmpeg 导出 | V0.1 默认 dry-run |
| 基于截图的完整自动操作 | 不稳定，只作为未来补充 |
| 外网远程调用接口 | 只允许 localhost / stdio / dev mode |

---

## 3. 设计目标

### 3.1 稳定性

AI 调用接口必须比 UI 自动化更稳定。

不要让 AI 通过“看截图 + 点按钮”的方式完成核心测试。

核心流程应通过结构化 API 完成：

```txt
create demo project
→ mock transcribe
→ select words
→ compile timeline
→ export dry-run
→ diagnostics snapshot
→ assertions
```

---

### 3.2 可复现

所有 AI 测试都必须可复现：

- mock 数据固定
- 测试素材固定
- projectId / runId 可追踪
- 日志可导出
- 每次测试结果可比较

---

### 3.3 可观测

接口必须让 AI 能读取足够状态，而不是只得到 `success`。

每个命令返回：

```ts
type AiTestResult = {
  ok: boolean;
  command: string;
  runId: string;
  data?: unknown;
  warnings?: string[];
  errors?: string[];
  snapshot?: AiDiagnosticsSnapshot;
};
```

---

### 3.4 安全隔离

AI 测试接口默认关闭，只允许开发模式开启。

```env
AI_TEST_API_ENABLED=false
AI_TEST_API_TOKEN=local-dev-token
AI_TEST_WORKSPACE=%APPDATA%/@aiedit/test-workspace
```

约束：

- 只能访问 test workspace
- 只能读取测试素材白名单目录
- 默认只允许 dry-run
- 不允许删除用户真实项目
- 不允许执行任意 shell 命令
- 不允许写入真实剪映草稿目录，除非后续显式开启受控模式

---

## 4. 推荐目录结构

在现有项目中新增：

```txt
app/
  backend/
    ai-test/
      aiTestTypes.ts
      aiTestRouter.ts
      aiTestService.ts
      aiTestAssertions.ts
      aiTestReport.ts
      testProjectFactory.ts
      testAssetRegistry.ts
      testWorkspace.ts

  electron/
    ipc/
      aiTestIpc.ts

  mcp/
    aieditMcpServer.ts
    tools/
      createDemoProjectTool.ts
      resetWorkspaceTool.ts
      runMockTranscribeTool.ts
      selectWordsTool.ts
      compileTimelineTool.ts
      exportFfmpegDryRunTool.ts
      exportJianyingDryRunTool.ts
      getDiagnosticsTool.ts
      runRegressionTool.ts

  docs/
    ai-test-api.md
    ai-test-workflows.md

  tests/
    agent/
      basic-closed-loop.test.ts
      export-dry-run.test.ts
      jianying-dry-run.test.ts
      dependency-missing.test.ts
```

如果当前项目没有 `mcp/` 目录，也可以先放在：

```txt
app/backend/mcp/
```

---

## 5. 核心类型定义

创建文件：

```txt
app/backend/ai-test/aiTestTypes.ts
```

内容参考：

```ts
export type AiTestCommand =
  | {
      type: "test.reset";
      payload?: {
        keepLogs?: boolean;
      };
    }
  | {
      type: "project.createDemo";
      payload: {
        preset: "basic" | "subtitle-heavy" | "multi-clip" | "empty" | "dependency-missing";
      };
    }
  | {
      type: "media.importTestAsset";
      payload: {
        assetKey: string;
      };
    }
  | {
      type: "transcribe.runMock";
      payload: {
        mediaId: string;
      };
    }
  | {
      type: "selection.selectWords";
      payload: {
        wordIds: string[];
        mode?: "replace" | "append";
      };
    }
  | {
      type: "timeline.compileFromSelection";
      payload?: {
        primaryTrackId?: string;
      };
    }
  | {
      type: "export.ffmpegDryRun";
      payload: {
        preset: "720p" | "1080p" | "source";
        encoder?: "auto" | "h264" | "h265" | "copy";
      };
    }
  | {
      type: "export.jianyingDryRun";
      payload?: {
        targetVersion?: "5.9";
      };
    }
  | {
      type: "env.checkDependencies";
      payload?: {
        simulateMissing?: Array<"ffmpeg" | "python" | "whisper" | "h264" | "h265">;
      };
    }
  | {
      type: "diagnostics.snapshot";
      payload?: {
        includeLogs?: boolean;
        includeProject?: boolean;
        includeTimeline?: boolean;
        includeTranscripts?: boolean;
        includeTasks?: boolean;
      };
    }
  | {
      type: "test.runRegression";
      payload: {
        suite: "basic" | "export" | "jianying" | "dependencies" | "all";
      };
    };

export type AiTestResult<T = unknown> = {
  ok: boolean;
  command: AiTestCommand["type"];
  runId: string;
  timestamp: string;
  data?: T;
  warnings: string[];
  errors: string[];
  snapshot?: AiDiagnosticsSnapshot;
};

export type AiDiagnosticsSnapshot = {
  app?: {
    version?: string;
    mode?: "development" | "production" | "test";
    platform?: string;
  };
  project?: unknown;
  media?: unknown[];
  transcripts?: unknown[];
  selection?: unknown;
  timeline?: unknown;
  tasks?: unknown[];
  dependencyChecks?: unknown[];
  exportPlans?: unknown[];
  logs?: string[];
};

export type AiTestAssertionResult = {
  name: string;
  ok: boolean;
  message?: string;
  expected?: unknown;
  actual?: unknown;
};

export type AiTestReport = {
  ok: boolean;
  runId: string;
  suite: string;
  startedAt: string;
  finishedAt: string;
  assertions: AiTestAssertionResult[];
  warnings: string[];
  errors: string[];
  snapshot?: AiDiagnosticsSnapshot;
};
```

---

## 6. 测试 workspace 设计

创建：

```txt
app/backend/ai-test/testWorkspace.ts
```

职责：

- 获取测试 workspace 路径
- 初始化目录
- 清理目录
- 生成 runId
- 阻止访问 workspace 外的路径

伪代码：

```ts
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

export function createRunId(): string {
  return `run_${Date.now()}_${crypto.randomBytes(4).toString("hex")}`;
}

export function getAiTestWorkspace(): string {
  return (
    process.env.AI_TEST_WORKSPACE ||
    path.join(os.homedir(), "AppData", "Roaming", "@aiedit", "test-workspace")
  );
}

export async function ensureAiTestWorkspace(): Promise<string> {
  const dir = getAiTestWorkspace();
  await fs.mkdir(dir, { recursive: true });
  return dir;
}

export function assertInsideWorkspace(targetPath: string): void {
  const workspace = path.resolve(getAiTestWorkspace());
  const resolved = path.resolve(targetPath);

  if (!resolved.startsWith(workspace)) {
    throw new Error(`Blocked path outside AI test workspace: ${resolved}`);
  }
}

export async function resetAiTestWorkspace(options?: { keepLogs?: boolean }): Promise<void> {
  const workspace = await ensureAiTestWorkspace();

  if (!options?.keepLogs) {
    await fs.rm(workspace, { recursive: true, force: true });
    await fs.mkdir(workspace, { recursive: true });
    return;
  }

  const entries = await fs.readdir(workspace);
  for (const entry of entries) {
    if (entry === "logs") continue;
    await fs.rm(path.join(workspace, entry), { recursive: true, force: true });
  }
}
```

注意：如果项目需要跨平台，不能硬编码 Windows `%APPDATA%`，应复用项目已有 app data resolver。

---

## 7. 测试素材注册表

创建：

```txt
app/backend/ai-test/testAssetRegistry.ts
```

用途：

- AI 只能导入注册过的测试素材
- 不允许 AI 传任意文件路径导入真实用户数据

示例：

```ts
export type TestAsset = {
  key: string;
  name: string;
  kind: "video" | "audio";
  path: string;
  durationMs?: number;
  description?: string;
};

const TEST_ASSETS: Record<string, TestAsset> = {
  "demo-short-video": {
    key: "demo-short-video",
    name: "Demo Short Video",
    kind: "video",
    path: "assets/test/demo-short.mp4",
    durationMs: 12000,
    description: "Short deterministic test video for basic workflow.",
  },
  "demo-subtitle-heavy": {
    key: "demo-subtitle-heavy",
    name: "Demo Subtitle Heavy Video",
    kind: "video",
    path: "assets/test/demo-subtitle-heavy.mp4",
    durationMs: 30000,
    description: "Video used to test word-level transcript selection.",
  },
};

export function listTestAssets(): TestAsset[] {
  return Object.values(TEST_ASSETS);
}

export function getTestAsset(assetKey: string): TestAsset {
  const asset = TEST_ASSETS[assetKey];
  if (!asset) {
    throw new Error(`Unknown test asset: ${assetKey}`);
  }
  return asset;
}
```

---

## 8. Demo Project Factory

创建：

```txt
app/backend/ai-test/testProjectFactory.ts
```

职责：

- 生成稳定测试项目
- 支持不同 preset
- 标记 `isTestProject: true`
- 所有路径写入 test workspace

示例接口：

```ts
export type DemoProjectPreset =
  | "basic"
  | "subtitle-heavy"
  | "multi-clip"
  | "empty"
  | "dependency-missing";

export async function createDemoProject(preset: DemoProjectPreset) {
  switch (preset) {
    case "basic":
      return createBasicDemoProject();
    case "subtitle-heavy":
      return createSubtitleHeavyDemoProject();
    case "multi-clip":
      return createMultiClipDemoProject();
    case "empty":
      return createEmptyDemoProject();
    case "dependency-missing":
      return createDependencyMissingDemoProject();
    default:
      throw new Error(`Unsupported demo project preset: ${preset}`);
  }
}
```

基础项目结构建议：

```ts
type AiEditTestProject = {
  schemaVersion: string;
  isTestProject: true;
  projectId: string;
  name: string;
  createdAt: string;
  media: unknown[];
  transcripts: unknown[];
  timeline: unknown;
  settings: unknown;
};
```

---

## 9. AiTestService

创建：

```txt
app/backend/ai-test/aiTestService.ts
```

这是核心调度层。

职责：

- 接收 `AiTestCommand`
- 调用现有 service / store / exporter
- 捕获错误
- 返回结构化结果
- 自动附带 runId / timestamp / warnings / errors

示例：

```ts
import { createRunId } from "./testWorkspace";
import type { AiTestCommand, AiTestResult } from "./aiTestTypes";

export class AiTestService {
  async execute(command: AiTestCommand): Promise<AiTestResult> {
    const runId = createRunId();

    try {
      switch (command.type) {
        case "test.reset":
          return await this.reset(command, runId);

        case "project.createDemo":
          return await this.createDemoProject(command, runId);

        case "media.importTestAsset":
          return await this.importTestAsset(command, runId);

        case "transcribe.runMock":
          return await this.runMockTranscribe(command, runId);

        case "selection.selectWords":
          return await this.selectWords(command, runId);

        case "timeline.compileFromSelection":
          return await this.compileTimelineFromSelection(command, runId);

        case "export.ffmpegDryRun":
          return await this.exportFfmpegDryRun(command, runId);

        case "export.jianyingDryRun":
          return await this.exportJianyingDryRun(command, runId);

        case "env.checkDependencies":
          return await this.checkDependencies(command, runId);

        case "diagnostics.snapshot":
          return await this.getDiagnosticsSnapshot(command, runId);

        case "test.runRegression":
          return await this.runRegression(command, runId);

        default:
          return this.fail(command.type, runId, [`Unknown command: ${(command as any).type}`]);
      }
    } catch (error) {
      return this.fail(command.type, runId, [error instanceof Error ? error.message : String(error)]);
    }
  }

  private success<T>(
    command: AiTestCommand["type"],
    runId: string,
    data?: T,
    warnings: string[] = []
  ): AiTestResult<T> {
    return {
      ok: true,
      command,
      runId,
      timestamp: new Date().toISOString(),
      data,
      warnings,
      errors: [],
    };
  }

  private fail(
    command: AiTestCommand["type"],
    runId: string,
    errors: string[],
    warnings: string[] = []
  ): AiTestResult {
    return {
      ok: false,
      command,
      runId,
      timestamp: new Date().toISOString(),
      warnings,
      errors,
    };
  }
}
```

需要把 `private reset/createDemoProject/...` 补齐，并对接现有服务。

---

## 10. AiTestRouter

创建：

```txt
app/backend/ai-test/aiTestRouter.ts
```

如果当前项目已有 HTTP-like backend route，可以加：

```txt
POST /api/ai-test/execute
GET  /api/ai-test/snapshot
POST /api/ai-test/regression
```

示例：

```ts
import type { AiTestCommand } from "./aiTestTypes";
import { AiTestService } from "./aiTestService";

const service = new AiTestService();

export async function executeAiTestCommand(command: AiTestCommand) {
  assertAiTestEnabled();
  return service.execute(command);
}

function assertAiTestEnabled() {
  if (process.env.AI_TEST_API_ENABLED !== "true") {
    throw new Error("AI Test API is disabled. Set AI_TEST_API_ENABLED=true in development mode.");
  }
}
```

---

## 11. Electron IPC 接入

创建：

```txt
app/electron/ipc/aiTestIpc.ts
```

示例：

```ts
import { ipcMain } from "electron";
import { executeAiTestCommand } from "../../backend/ai-test/aiTestRouter";
import type { AiTestCommand } from "../../backend/ai-test/aiTestTypes";

export function registerAiTestIpc() {
  ipcMain.handle("ai-test:execute", async (_event, command: AiTestCommand) => {
    return executeAiTestCommand(command);
  });

  ipcMain.handle("ai-test:snapshot", async () => {
    return executeAiTestCommand({
      type: "diagnostics.snapshot",
      payload: {
        includeLogs: true,
        includeProject: true,
        includeTimeline: true,
        includeTranscripts: true,
        includeTasks: true,
      },
    });
  });
}
```

然后在 Electron main 注册：

```ts
registerAiTestIpc();
```

注意：

- 只在 dev/test 模式注册
- production 默认禁用
- 即使注册，也必须检查 `AI_TEST_API_ENABLED`

---

## 12. Diagnostics Snapshot

必须实现一个统一快照接口。

建议返回：

```json
{
  "app": {
    "version": "0.3.1",
    "mode": "development",
    "platform": "win32"
  },
  "project": {},
  "media": [],
  "transcripts": [],
  "selection": {},
  "timeline": {},
  "tasks": [],
  "dependencyChecks": [],
  "exportPlans": [],
  "logs": []
}
```

实现要求：

- 日志最多返回最近 200 行
- 每行最多 500 字符
- 对路径、token、请求地址做脱敏
- 不返回完整用户隐私内容
- test project 可以返回完整结构
- real project 只能返回摘要，除非明确 dev 模式且用户授权

---

## 13. 断言系统

创建：

```txt
app/backend/ai-test/aiTestAssertions.ts
```

基础断言：

```ts
export function assertNoErrors(logs: string[]) {
  const errorLines = logs.filter((line) => /\berror\b/i.test(line));
  return {
    name: "logs.noErrors",
    ok: errorLines.length === 0,
    actual: errorLines,
    message: errorLines.length ? "Found error lines in logs." : "No error lines found.",
  };
}

export function assertTimelineHasClips(timeline: any) {
  const clips = timeline?.tracks?.flatMap((track: any) => track.clips ?? []) ?? [];
  return {
    name: "timeline.hasClips",
    ok: clips.length > 0,
    actual: clips.length,
    message: clips.length > 0 ? "Timeline has clips." : "Timeline has no clips.",
  };
}

export function assertNoNegativeDuration(timeline: any) {
  const clips = timeline?.tracks?.flatMap((track: any) => track.clips ?? []) ?? [];
  const invalid = clips.filter((clip: any) => Number(clip.durationMs ?? clip.duration ?? 0) <= 0);
  return {
    name: "timeline.noNegativeDuration",
    ok: invalid.length === 0,
    actual: invalid,
    message: invalid.length ? "Found clips with non-positive duration." : "All clips have positive duration.",
  };
}

export function assertExportPlanGenerated(plan: any) {
  return {
    name: "export.planGenerated",
    ok: Boolean(plan),
    actual: plan ? "present" : "missing",
    message: plan ? "Export plan generated." : "Export plan missing.",
  };
}
```

---

## 14. 回归测试套件

创建：

```txt
app/backend/ai-test/aiTestReport.ts
```

核心 suite：

### 14.1 basic suite

流程：

```txt
test.reset
project.createDemo(basic)
media.importTestAsset(demo-short-video)
transcribe.runMock(mediaId)
selection.selectWords([前 3-8 个 wordId])
timeline.compileFromSelection
export.ffmpegDryRun(1080p, auto)
diagnostics.snapshot
assertions
```

验收：

- project 创建成功
- media 存在
- transcript 有 word-level timing
- selected words 存在
- timeline clips > 0
- clips duration > 0
- FFmpeg export plan 存在
- logs 无 error

---

### 14.2 jianying suite

流程：

```txt
test.reset
project.createDemo(subtitle-heavy)
timeline.compileFromSelection
export.jianyingDryRun(targetVersion=5.9)
diagnostics.snapshot
assertions
```

验收：

- 不写入真实剪映草稿目录
- 生成 JianyingDraftModel
- compatibility checker 返回
- errors 可以阻断导出
- warnings 不阻断 dry-run
- 时间单位统一为微秒
- 字幕 material 和 segment 可追踪

---

### 14.3 dependency suite

流程：

```txt
env.checkDependencies(simulateMissing=["ffmpeg"])
export.ffmpegDryRun
diagnostics.snapshot
assertions
```

验收：

- 缺失 ffmpeg 能被检测
- export gating 正常阻断
- 错误信息清楚
- 日志中有结构化 warning/error
- 如果配置 ignore，能继续到 dry-run 阶段

---

## 15. MCP Server 适配

建议新增一个 MCP Server，让 Cursor / Claude Code / Codex 类工具可以直接调用 AIEdit。

目录：

```txt
app/mcp/aieditMcpServer.ts
```

工具列表：

```txt
aiedit_reset_workspace
aiedit_create_demo_project
aiedit_import_test_asset
aiedit_run_mock_transcribe
aiedit_select_words
aiedit_compile_timeline
aiedit_export_ffmpeg_dry_run
aiedit_export_jianying_dry_run
aiedit_check_dependencies
aiedit_get_diagnostics
aiedit_run_regression
```

每个 tool 内部只调用：

```ts
executeAiTestCommand(command)
```

不要让 MCP tool 直接绕过 `AiTestService`。

---

## 16. MCP Tool 参数草案

### 16.1 aiedit_create_demo_project

```json
{
  "preset": "basic"
}
```

返回：

```json
{
  "ok": true,
  "projectId": "test_project_xxx",
  "projectPath": "...",
  "warnings": [],
  "errors": []
}
```

---

### 16.2 aiedit_run_regression

```json
{
  "suite": "all"
}
```

返回：

```json
{
  "ok": true,
  "suite": "all",
  "assertions": [
    {
      "name": "timeline.hasClips",
      "ok": true
    }
  ],
  "warnings": [],
  "errors": []
}
```

---

### 16.3 aiedit_get_diagnostics

```json
{
  "includeLogs": true,
  "includeProject": true,
  "includeTimeline": true,
  "includeTranscripts": true,
  "includeTasks": true
}
```

返回：

```json
{
  "ok": true,
  "snapshot": {
    "project": {},
    "timeline": {},
    "logs": []
  }
}
```

---

## 17. 安全规则

必须实现以下规则：

### 17.1 默认关闭

```ts
if (process.env.AI_TEST_API_ENABLED !== "true") {
  throw new Error("AI Test API is disabled.");
}
```

---

### 17.2 路径白名单

禁止：

```txt
C:\Users\xxx\Videos
C:\Users\xxx\Desktop
真实剪映草稿目录
用户真实项目目录
```

允许：

```txt
%APPDATA%\@aiedit\test-workspace
项目内 assets/test
```

---

### 17.3 命令白名单

AI 只能调用 `AiTestCommand` 中声明的动作。

禁止：

- 任意 shell
- 任意文件删除
- 任意文件写入
- 任意网络请求
- 修改用户真实设置
- 修改真实剪映草稿

---

### 17.4 日志脱敏

必须脱敏：

- API Key
- Authorization header
- token
- 绝对路径中的用户名
- 远程 whisper endpoint query
- 用户真实项目路径

示例：

```ts
export function redactLogLine(line: string): string {
  return line
    .replace(/Authorization:\s*Bearer\s+[A-Za-z0-9._-]+/gi, "Authorization: Bearer [REDACTED]")
    .replace(/api[_-]?key=([^&\s]+)/gi, "api_key=[REDACTED]")
    .replace(/C:\\Users\\[^\\]+/gi, "C:\\Users\\[USER]");
}
```

---

## 18. Playwright UI 回归补充

结构化 API 是主测试方式，Playwright 只测关键 UI 流程。

建议新增：

```txt
tests/e2e/
  app-launch.spec.ts
  export-center.spec.ts
  settings-dependencies.spec.ts
```

UI 测试只覆盖：

- 应用能启动
- 设置页能打开
- 依赖检测按钮存在
- 导出中心能打开
- dry-run 任务能显示
- 错误边界没有触发

要求：

- 给关键 DOM 加 `data-testid`
- 不依赖中文按钮文本
- 不依赖截图像素级比较

示例：

```tsx
<button data-testid="export-center-button">导出</button>
<button data-testid="settings-button">设置</button>
<div data-testid="timeline-root" />
<div data-testid="task-panel" />
```

---

## 19. 开发步骤

### 阶段 1：基础接口

任务：

- [ ] 新建 `app/backend/ai-test/aiTestTypes.ts`
- [ ] 新建 `testWorkspace.ts`
- [ ] 新建 `testAssetRegistry.ts`
- [ ] 新建 `testProjectFactory.ts`
- [ ] 新建 `aiTestService.ts`
- [ ] 新建 `aiTestRouter.ts`
- [ ] 新建 `electron/ipc/aiTestIpc.ts`
- [ ] 在 Electron main 中注册 IPC

验收：

- [ ] `AI_TEST_API_ENABLED=false` 时调用失败
- [ ] `AI_TEST_API_ENABLED=true` 时可以执行 `test.reset`
- [ ] 可以创建 demo project
- [ ] 可以读取 diagnostics snapshot

---

### 阶段 2：核心闭环

任务：

- [ ] 接入 mock transcribe
- [ ] 接入 selection
- [ ] 接入 timeline compile
- [ ] 接入 FFmpeg dry-run
- [ ] 实现基础 assertions
- [ ] 实现 basic regression suite

验收：

- [ ] `test.runRegression({ suite: "basic" })` 通过
- [ ] 输出结构化 report
- [ ] logs 无未脱敏敏感内容
- [ ] 不写入真实用户项目

---

### 阶段 3：剪映 dry-run

任务：

- [ ] 接入 JianyingDraftModel compiler
- [ ] 接入 compatibility checker
- [ ] 接入 writer dry-run
- [ ] 实现 jianying suite

验收：

- [ ] `test.runRegression({ suite: "jianying" })` 输出 compatibility report
- [ ] 不覆盖已有草稿
- [ ] 不写入真实剪映目录
- [ ] unsupported clip types 能产生 blocking error

---

### 阶段 4：MCP Server

任务：

- [ ] 新建 `app/mcp/aieditMcpServer.ts`
- [ ] 包装 10 个 MCP tools
- [ ] 每个 tool 调用 `AiTestService`
- [ ] 编写 `docs/ai-test-api.md`
- [ ] 编写 Cursor / Claude Code 使用说明

验收：

- [ ] AI Agent 可以调用 `aiedit_run_regression`
- [ ] AI Agent 可以读取 diagnostics
- [ ] AI Agent 可以基于 report 输出修复建议

---

### 阶段 5：UI 回归

任务：

- [ ] 给关键组件增加 `data-testid`
- [ ] 新增 Playwright Electron 启动测试
- [ ] 新增 ExportCenter 测试
- [ ] 新增 Settings dependency 测试

验收：

- [ ] 应用启动测试通过
- [ ] 导出中心可打开
- [ ] 设置页可打开
- [ ] 错误边界未触发

---

## 20. 验收标准总表

| 项目 | 标准 |
|---|---|
| 安全 | 默认关闭，dev mode 才可开启 |
| 路径 | 不能访问 test workspace 之外路径 |
| 稳定 | basic regression 连续运行 3 次结果一致 |
| 可观测 | diagnostics snapshot 包含核心状态 |
| dry-run | 不真实导出，不写真实剪映目录 |
| 日志 | 返回最近 200 行，敏感信息脱敏 |
| 断言 | 至少支持 timeline/export/logs/dependencies |
| MCP | AI 可调用核心测试工具 |
| 文档 | 有 API 文档和工作流示例 |

---

## 21. 给 AI 编程 Agent 的执行 Prompt

将下面这段直接发给 Cursor / Claude Code / Codex。

```txt
你正在开发一个 Electron + TypeScript + Vite 的 Windows AI 剪辑软件 AIEdit。

目标：为项目增加 AIEdit Agent Test Interface，让 AI Agent 能通过结构化接口进行测试、诊断和调优。

请严格按以下要求执行：

1. 新增 backend/ai-test 模块
   - aiTestTypes.ts
   - testWorkspace.ts
   - testAssetRegistry.ts
   - testProjectFactory.ts
   - aiTestService.ts
   - aiTestRouter.ts
   - aiTestAssertions.ts
   - aiTestReport.ts

2. 新增 Electron IPC
   - electron/ipc/aiTestIpc.ts
   - 注册 ai-test:execute 和 ai-test:snapshot
   - 只允许 dev/test 模式启用
   - 必须检查 AI_TEST_API_ENABLED=true

3. 实现核心命令
   - test.reset
   - project.createDemo
   - media.importTestAsset
   - transcribe.runMock
   - selection.selectWords
   - timeline.compileFromSelection
   - export.ffmpegDryRun
   - export.jianyingDryRun
   - env.checkDependencies
   - diagnostics.snapshot
   - test.runRegression

4. 安全限制
   - 默认关闭
   - 只允许访问 AI_TEST_WORKSPACE
   - 不允许任意 shell
   - 不允许真实写入剪映草稿目录
   - 不允许删除用户真实项目
   - 日志必须脱敏

5. 实现 basic regression
   流程：
   - reset workspace
   - create demo project
   - import demo test asset
   - run mock transcribe
   - select several words
   - compile timeline
   - ffmpeg dry-run
   - diagnostics snapshot
   - run assertions

6. 实现 jianying dry-run regression
   - 创建字幕密集 demo project
   - 编译 timeline
   - 生成 JianyingDraftModel
   - 执行 compatibility check
   - writer 只允许 dry-run
   - 不写入真实剪映目录

7. 代码要求
   - TypeScript 类型完整
   - 不引入大型依赖
   - 尽量复用项目已有 service/store/exporter
   - 不破坏已有 build
   - 所有新增文件需要有清晰职责边界
   - 错误返回结构化 errors，不要只 throw 到顶层

8. 验收
   - npm run typecheck / tsc --noEmit 通过
   - npm run build 通过
   - AI_TEST_API_ENABLED=false 时接口拒绝调用
   - AI_TEST_API_ENABLED=true 时 basic regression 可以通过
   - diagnostics.snapshot 能返回 project/media/transcripts/timeline/tasks/dependencyChecks/logs
   - 日志不泄露 token、API key、用户真实路径

请先检查项目现有目录结构和已有服务命名，再实现，不要凭空假设路径。
如果发现现有模块名称与本文档不同，请复用现有模块，只保持功能目标一致。
最终输出：
- 修改文件列表
- 核心接口说明
- 运行方式
- 验收结果
- 未完成项与风险
```

---

## 22. 给 AI 运行测试的 Prompt

当接口实现后，可以把下面这段发给 AI Agent：

```txt
请使用 AIEdit Agent Test Interface 对当前项目执行一次完整回归测试。

要求：
1. 调用 aiedit_run_regression，suite=all。
2. 如果失败，调用 aiedit_get_diagnostics，includeLogs=true，includeProject=true，includeTimeline=true，includeTranscripts=true，includeTasks=true。
3. 分析失败原因，按以下格式输出：
   - 失败的 suite
   - 失败的 assertion
   - 关键日志
   - 可能原因
   - 建议修复文件
   - 最小修复方案
4. 不要直接修改代码，先输出修复计划。
5. 如果所有测试通过，输出：
   - 通过的 suite
   - 关键断言
   - export dry-run 摘要
   - Jianying dry-run 摘要
   - 仍需人工验证的项目
```

---

## 23. 给 AI 调优剪辑结果的 Prompt

```txt
请使用 AIEdit Agent Test Interface 对当前 AI 剪辑效果进行调优分析。

目标：
检查“词语选择 → 时间线生成 → 导出计划”的结果是否合理。

步骤：
1. 创建 subtitle-heavy demo project。
2. 执行 mock transcribe。
3. 选择第 3 到第 12 个词。
4. 编译 timeline。
5. 执行 ffmpeg dry-run。
6. 读取 diagnostics snapshot。
7. 检查：
   - selected words 是否全部映射到 clips
   - clip sourceIn/sourceOut 是否与 word timing 对齐
   - clip duration 是否为正
   - clips 是否存在重叠
   - timeline gaps 是否符合预期
   - export plan 是否使用合理编码参数
8. 输出调优建议：
   - 时间线生成规则
   - 字幕切分规则
   - selection 到 clip 的映射规则
   - export preset 默认值
```

---

## 24. 风险与注意事项

### 24.1 最大风险：接口越权

必须避免 AI 操作真实用户项目。

解决：

- test workspace 隔离
- path guard
- dry-run first
- dev mode only

---

### 24.2 第二风险：接口与真实 UI 脱节

如果只测 backend，不测 UI，可能出现 UI 状态不同步。

解决：

- API 测核心逻辑
- Playwright 测关键 UI
- diagnostics 同时包含 store 状态和 backend 状态

---

### 24.3 第三风险：AI 误判测试结果

AI 可能根据日志做错误推断。

解决：

- 增加 assertions
- 返回结构化 errors/warnings
- 不只返回自然语言日志
- 每个 suite 有明确 pass/fail

---

## 25. 最终建议

优先级建议：

```txt
P1
```

原因：

- 不是用户 MVP 第一优先级
- 但能显著提高 AI 辅助开发效率
- 对后续剪映导出、AI 指令调优、自动回归测试很有价值

推荐最小落地顺序：

```txt
diagnostics.snapshot
→ test.reset
→ project.createDemo
→ mock transcribe
→ timeline.compile
→ ffmpeg dry-run
→ basic regression
→ jianying dry-run
→ MCP tools
→ Playwright UI regression
```

最终形态：

```txt
内部测试 API + MCP 适配层 + Playwright UI 回归 + 结构化日志/快照
```
