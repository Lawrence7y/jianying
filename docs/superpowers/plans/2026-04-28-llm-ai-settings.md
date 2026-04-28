# LLM AI Settings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make LLM planning the primary natural-language AI command path and simplify settings so visible options have real behavior.

**Architecture:** Keep the existing planner/executor boundary: LLM generates only validated `AiCommandPlan` JSON, while preview, confirmation, executor, rollback, and undo remain unchanged. Consolidate LLM configuration under AI Settings, remove duplicate LLM controls from Integration Settings, and hide settings that are only stored without behavior.

**Tech Stack:** Electron IPC, React 18, Zustand, TypeScript, Vite, esbuild-based Node verification scripts.

---

## File Structure

- Modify `app/core/command-system/llmPlannerProvider.ts`: pass `systemPrompt` to Electron, keep LLM parse/repair/fallback semantics.
- Modify `app/core/command-system/llmPromptBuilder.ts`: ensure the system prompt contains all safety instructions and口语化 mapping guidance.
- Modify `app/frontend/electron/preload.ts`: add `systemPrompt?: string` to `planWithLLM` input type.
- Modify `app/frontend/electron/main.ts`: use renderer-supplied system prompt for `llm:plan`, retain a safe fallback prompt.
- Modify `app/frontend/src/store/aiCommandStore.ts`: default AI planner to LLM mode and improve fallback error copy if needed.
- Modify `app/frontend/src/components/settings/AiSettingsPage.tsx`: make it the only LLM configuration page and remove unimplemented AI feature toggles.
- Modify `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`: remove duplicate LLM/proxy/plugin/local-model settings and keep dependency/path tools.
- Modify `app/frontend/src/components/settings/GeneralSettingsPage.tsx`: hide unimplemented placeholders and keep active/stable settings.
- Modify `app/frontend/src/components/settings/TranscriptionSettingsPage.tsx`: keep consumed transcription settings and hide unsupported NLP/audio preprocessing knobs.
- Modify `app/frontend/src/components/settings/ExportSettingsPage.tsx`: keep consumed export controls and hide queue/background/attach options.
- Modify `app/frontend/src/store/settingsStore.ts`: keep backward-compatible stored data, but remove no-longer-rendered fields only when TypeScript usage confirms they are unused.
- Create `app/frontend/scripts/verify-llm-ai-settings.mjs`: TDD verification for LLM prompt IPC and settings UI cleanup.
- Modify `app/frontend/package.json`: add `verify:llm-ai-settings`.

## Task 1: Add Failing Verification Script

**Files:**
- Create: `app/frontend/scripts/verify-llm-ai-settings.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Write the failing verification script**

Create `app/frontend/scripts/verify-llm-ai-settings.mjs` with this content:

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');
const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'aiedit-llm-settings-'));

async function bundle(entryPoint, outfileName) {
  const outfile = path.join(tempDir, outfileName);
  await build({
    entryPoints: [entryPoint],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

const commandSystem = await bundle(
  path.resolve(repoRoot, 'app/core/command-system/index.ts'),
  'command-system.mjs',
);
const timelineModel = await bundle(
  path.resolve(repoRoot, 'app/core/timeline-model/index.ts'),
  'timeline-model.mjs',
);

const { buildLlmPrompt, llmPlannerProvider } = commandSystem;
const { createDefaultTimeline } = timelineModel;

const plannerContext = {
  projectOpened: true,
  timeline: createDefaultTimeline('llm_settings', 30, 1080, 1920),
  transcripts: [[
    { id: 'seg_intro', start: 0, end: 2, text: '大家好，今天介绍安装流程' },
    { id: 'seg_highlight', start: 2, end: 5, text: '这个方案的重点是自动生成剪映草稿' },
  ]],
  selectedTranscriptIds: ['seg_highlight'],
  selectedClipIds: [],
  hasMedia: true,
  hasSkillExport: true,
  projectName: 'LLM Settings Test',
  mediaCount: 1,
  transcriptCount: 1,
  activeMediaId: 'media_a',
  selectedSegments: [{ mediaId: 'media_a', transcriptId: 'tr_a', segmentId: 'seg_highlight' }],
  crossMediaCount: 1,
};

const prompt = buildLlmPrompt('帮我把重点剪出来，弄个能发剪映的草稿', plannerContext);
assert.match(prompt.systemPrompt, /只能输出 JSON/);
assert.match(prompt.systemPrompt, /create_clip_from_transcript/);
assert.match(prompt.systemPrompt, /export_jianying_draft/);
assert.match(prompt.systemPrompt, /不得生成.*shell|shell.*不得生成/);
assert.match(prompt.userPrompt, /用户指令: 帮我把重点剪出来/);
assert.match(prompt.userPrompt, /seg_highlight|重点是自动生成剪映草稿/);

let capturedInput = null;
globalThis.window = {
  electronAPI: {
    planWithLLM: async (input) => {
      capturedInput = input;
      return {
        success: true,
        content: JSON.stringify({
          status: 'ready',
          summary: '选择重点片段',
          commands: [],
          warnings: [],
          risks: [],
        }),
      };
    },
  },
};

const plan = await llmPlannerProvider.plan({
  userPrompt: '帮我把重点剪出来',
  context: plannerContext,
});

assert.equal(plan.status, 'ready');
assert.ok(capturedInput, 'LLM planner should call electronAPI.planWithLLM');
assert.equal(capturedInput.systemPrompt, prompt.systemPrompt, 'systemPrompt must be passed to Electron');
assert.match(capturedInput.userPrompt, /用户指令: 帮我把重点剪出来/);

const aiSettings = fs.readFileSync(
  path.resolve(repoRoot, 'app/frontend/src/components/settings/AiSettingsPage.tsx'),
  'utf8',
);
assert.match(aiSettings, /LLM|Planner 模式|Base URL|API Key|Temperature|Max Tokens|JSON Mode/);
assert.doesNotMatch(aiSettings, /自动粗剪|高光识别灵敏度|封面文案生成|多轮对话上下文记忆/);

const integrationSettings = fs.readFileSync(
  path.resolve(repoRoot, 'app/frontend/src/components/settings/IntegrationSettingsPage.tsx'),
  'utf8',
);
assert.match(integrationSettings, /FFmpeg 路径|CLI\/Skill 路径|Python 环境路径|导出诊断包/);
assert.doesNotMatch(integrationSettings, /LLM Base URL|LLM Model|网络代理设置|本地模型目录|插件目录/);

const generalSettings = fs.readFileSync(
  path.resolve(repoRoot, 'app/frontend/src/components/settings/GeneralSettingsPage.tsx'),
  'utf8',
);
assert.doesNotMatch(generalSettings, /主题模式|UI 缩放|崩溃恢复|过程文件/);

const exportSettings = fs.readFileSync(
  path.resolve(repoRoot, 'app/frontend/src/components/settings/ExportSettingsPage.tsx'),
  'utf8',
);
assert.match(exportSettings, /默认导出格式|默认分辨率|帧率|编码|视频码率|默认导出路径/);
assert.doesNotMatch(exportSettings, /加入队列默认开启|后台导出策略|CLI\/Skill 工程包导出/);

const transcriptionSettings = fs.readFileSync(
  path.resolve(repoRoot, 'app/frontend/src/components/settings/TranscriptionSettingsPage.tsx'),
  'utf8',
);
assert.match(transcriptionSettings, /识别模型|语言识别|词级时间戳|句级时间戳/);
assert.doesNotMatch(transcriptionSettings, /说话人分离|术语热词表|噪声抑制|VAD 静音阈值/);

console.log('PASS llm ai settings');
```

- [ ] **Step 2: Add npm script**

Modify `app/frontend/package.json` scripts to include:

```json
"verify:llm-ai-settings": "node scripts/verify-llm-ai-settings.mjs"
```

Place it next to the existing `verify:*` scripts.

- [ ] **Step 3: Run the new verification and confirm RED**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: FAIL because `capturedInput.systemPrompt` is `undefined` and settings pages still contain hidden/deleted labels.

- [ ] **Step 4: Commit the failing test**

Run:

```powershell
git add app/frontend/scripts/verify-llm-ai-settings.mjs app/frontend/package.json
git commit -m "test: cover llm prompt and settings cleanup"
```

## Task 2: Pass LLM System Prompt Through IPC

**Files:**
- Modify: `app/core/command-system/llmPlannerProvider.ts`
- Modify: `app/frontend/electron/preload.ts`
- Modify: `app/frontend/electron/main.ts`

- [ ] **Step 1: Update preload typing**

In `app/frontend/electron/preload.ts`, change the `planWithLLM` type from:

```ts
planWithLLM: (input: { userPrompt: string; plannerContext: any }) => Promise<any>;
```

to:

```ts
planWithLLM: (input: { systemPrompt?: string; userPrompt: string; plannerContext: any }) => Promise<any>;
```

The implementation line remains:

```ts
planWithLLM: (input: { systemPrompt?: string; userPrompt: string; plannerContext: any }) => ipcRenderer.invoke('llm:plan', input),
```

- [ ] **Step 2: Update LLM planner provider**

In `app/core/command-system/llmPlannerProvider.ts`, replace the IPC call:

```ts
result = await (window as any).electronAPI.planWithLLM({ userPrompt, plannerContext: input.context });
```

with:

```ts
result = await (window as any).electronAPI.planWithLLM({
  systemPrompt,
  userPrompt,
  plannerContext: input.context,
});
```

In the repair branch, replace:

```ts
repairResult = await (window as any).electronAPI.planWithLLM({
  userPrompt: repair.userPrompt,
  plannerContext: { projectOpened: false, projectName: '', hasMedia: false, timeline: null, transcripts: [], selectedTranscriptIds: [], selectedClipIds: [], hasSkillExport: false },
});
```

with:

```ts
repairResult = await (window as any).electronAPI.planWithLLM({
  systemPrompt: repair.systemPrompt,
  userPrompt: repair.userPrompt,
  plannerContext: {
    projectOpened: false,
    projectName: '',
    hasMedia: false,
    timeline: null,
    transcripts: [],
    selectedTranscriptIds: [],
    selectedClipIds: [],
    hasSkillExport: false,
  },
});
```

- [ ] **Step 3: Update Electron llm:plan handler**

In `app/frontend/electron/main.ts`, change the handler signature:

```ts
ipcMain.handle('llm:plan', async (_event, input: { userPrompt: string; plannerContext: any }) => {
```

to:

```ts
ipcMain.handle('llm:plan', async (_event, input: { systemPrompt?: string; userPrompt: string; plannerContext: any }) => {
```

Inside the request body, replace:

```ts
{ role: 'system', content: LLM_SYSTEM_PROMPT },
```

with:

```ts
{ role: 'system', content: input.systemPrompt || LLM_SYSTEM_PROMPT },
```

- [ ] **Step 4: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: Still FAIL, but no longer on `systemPrompt must be passed to Electron`; remaining failures should be settings page labels.

## Task 3: Strengthen LLM Prompt for Natural Language Planning

**Files:**
- Modify: `app/core/command-system/llmPromptBuilder.ts`

- [ ] **Step 1: Add口语化 mapping guidance**

In `app/core/command-system/llmPromptBuilder.ts`, extend `SYSTEM_PROMPT` before the closing backtick with this text:

```ts

口语化意图映射:
- 用户说“挑重点 / 找亮点 / 精华剪一下 / 把重点剪出来”时，优先用 create_clip_from_transcript 表达选片或粗剪计划。
- 用户说“排成时间线 / 做成一版 / 生成剪辑”且已有选中 transcript 时，使用 create_clip_from_transcript，并设置 appendToTimeline=true。
- 用户说“发剪映 / 弄个剪映草稿 / 导到剪映里”时，使用 export_jianying_draft，且该导出计划必须单独出现。
- 用户说“出片 / 导个视频 / 来个 mp4”时，使用 export_final_video，且该导出计划必须单独出现。
- 用户说“删掉这段 / 前面那段不要 / 删除第一个”但缺少可定位 clip 时，返回 needs_clarification，不要猜测删除目标。

输出 payload 要求:
- create_clip_from_transcript.payload 必须包含 mediaId, transcriptSegmentIds, targetTrackId, appendToTimeline。
- delete_clip.payload 必须包含 clipIds。
- trim_clip.payload 必须包含 clipId, timelineOut, mode。
- export_final_video.payload 必须包含 format, resolution, fps, codec, outputPath, openFolderAfterExport。
- export_jianying_draft.payload 必须包含 outputPath, openInJianying, compatibleVersion, includeSubtitles, includeAudio。
```

- [ ] **Step 2: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: Still FAIL only on settings page labels if Task 2 is complete.

## Task 4: Make AI Settings the Single LLM Configuration Surface

**Files:**
- Modify: `app/frontend/src/components/settings/AiSettingsPage.tsx`

- [ ] **Step 1: Remove stored-only AI feature defaults**

Replace the `DEFAULT_AI` object with:

```ts
const DEFAULT_AI = {};
```

Remove these rows from the rendered JSX:

```tsx
<SettingsRow label="默认模型" status="stored_only">...</SettingsRow>
<SettingsRow label="自动粗剪" status="stored_only">...</SettingsRow>
<SettingsRow label="高光识别灵敏度" status="stored_only">...</SettingsRow>
<SettingsRow label="废话/停顿删除" status="stored_only">...</SettingsRow>
<SettingsRow label="摘要长度偏好" status="stored_only">...</SettingsRow>
<SettingsRow label="文本选片模式" status="stored_only">...</SettingsRow>
<SettingsRow label="标题生成" status="stored_only">...</SettingsRow>
<SettingsRow label="封面文案生成" status="stored_only">...</SettingsRow>
<SettingsRow label="多轮对话上下文记忆" status="stored_only">...</SettingsRow>
<SettingsRow label="AI 结果确认模式" status="stored_only">...</SettingsRow>
```

- [ ] **Step 2: Keep LLM controls always visible**

Remove the conditional wrapper:

```tsx
{useLLM && (
  <>
    ...
  </>
)}
```

Keep the rows inside it visible all the time so users can configure LLM before switching modes.

- [ ] **Step 3: Keep planner mode row**

Keep this row:

```tsx
<SettingsRow label="Planner 模式" status="active">
  <select className="input" value={useLLM ? 'llm' : 'rule'} onChange={() => togglePlanner()}>
    <option value="rule">规则模式</option>
    <option value="llm">LLM 模式</option>
  </select>
</SettingsRow>
```

- [ ] **Step 4: Preserve save behavior**

Keep `handleSave()` saving `settings.llm` through Electron:

```ts
const existing = (await api.loadSettings()) as any;
const llmPayload: any = { ...llm };
await api.saveSettings({ ...existing, llm: llmPayload });
```

Keep `store.saveGlobalSettings()` so global settings persist.

- [ ] **Step 5: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: FAIL only on Integration/General/Export/Transcription cleanup if prior tasks are done.

## Task 5: Remove Duplicate LLM and Placeholder Controls from Integration Settings

**Files:**
- Modify: `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`

- [ ] **Step 1: Remove local form fields for unused controls**

From `IntegrationFormState`, remove:

```ts
whisperServicePath: string;
localModelDir: string;
externalPluginDir: string;
proxyMode: string;
httpProxy: string;
httpsProxy: string;
noProxy: string;
llmBaseUrl: string;
llmModel: string;
llmJsonMode: boolean;
llmConfigs: LLMConfig[];
```

Remove `type LLMConfig` from the import:

```ts
import { useSettingsStore, type LLMConfig } from '../../store/settingsStore';
```

becomes:

```ts
import { useSettingsStore } from '../../store/settingsStore';
```

- [ ] **Step 2: Remove defaults for unused controls**

From `DEFAULT_INTEGRATION`, remove:

```ts
whisperServicePath: '',
localModelDir: '',
externalPluginDir: '',
proxyMode: 'system',
httpProxy: '',
httpsProxy: '',
noProxy: '',
llmBaseUrl: '',
llmModel: 'gpt-4o',
llmJsonMode: true,
llmConfigs: [{ id: 'default', name: '默认 (OpenAI)', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', active: true }],
```

- [ ] **Step 3: Remove state and handlers only used by LLM controls**

Remove these state hooks:

```ts
const [apiKeyStatus, setApiKeyStatus] = useState<{ hasApiKey: boolean; apiKeyMasked: string }>({ hasApiKey: false, apiKeyMasked: '' });
const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
const [apiKeySaving, setApiKeySaving] = useState(false);
const [llmTesting, setLlmTesting] = useState(false);
const [llmTestResult, setLlmTestResult] = useState<string | null>(null);
```

Remove `handleApiKeySave()` and `handleTestLLM()`.

Remove the `ApiKeyDialog` import and JSX.

- [ ] **Step 4: Remove unused rendered sections**

Remove the entire sections with headings:

```tsx
网络代理设置
LLM / AI 设置
```

Remove rows with labels:

```tsx
Whisper 服务路径
本地模型目录
插件目录
代理模式
HTTP 代理
HTTPS 代理
不代理地址
LLM Base URL
LLM Model
API Key
JSON Mode
连接测试
```

- [ ] **Step 5: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: FAIL only on General/Export/Transcription cleanup if prior tasks are done.

## Task 6: Hide Unimplemented General, Export, and Transcription Settings

**Files:**
- Modify: `app/frontend/src/components/settings/GeneralSettingsPage.tsx`
- Modify: `app/frontend/src/components/settings/ExportSettingsPage.tsx`
- Modify: `app/frontend/src/components/settings/TranscriptionSettingsPage.tsx`

- [ ] **Step 1: Clean General settings page**

In `GeneralSettingsPage.tsx`, remove rows with labels:

```tsx
语言
主题模式
启动时恢复上次项目
崩溃恢复
UI 缩放
启用过程文件生成
过程文件保存位置
自动清理策略
```

Keep rows:

```tsx
自动保存
项目缓存位置
最近项目数量
默认项目保存位置
日志级别
缓存容量上限
```

- [ ] **Step 2: Clean Export settings page**

In `ExportSettingsPage.tsx`, remove rows with labels:

```tsx
导出完成提示
加入队列默认开启
覆盖同名文件
剪映草稿附加导出
CLI/Skill 工程包导出
后台导出策略
```

Keep rows:

```tsx
默认导出格式
默认分辨率
帧率
编码
视频码率
音频采样率
音频码率
导出后打开文件夹
默认导出路径
```

- [ ] **Step 3: Clean Transcription settings page**

In `TranscriptionSettingsPage.tsx`, remove rows with labels:

```tsx
说话人分离
标点恢复
口语修正
术语热词表
噪声抑制
VAD 静音阈值
自动生成字幕样式
```

Keep rows:

```tsx
识别模型
语言识别
词级时间戳
句级时间戳
字幕最大行数
单行最大字数
```

- [ ] **Step 4: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: PASS `PASS llm ai settings`.

## Task 7: Make LLM the Default Planner and Polish Fallback Copy

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`
- Modify: `app/frontend/src/components/AIChatPanel.tsx`

- [ ] **Step 1: Default AI store to LLM**

In `app/frontend/src/store/aiCommandStore.ts`, change initial state from:

```ts
plannerProvider: ruleBasedPlanner,
useLLM: false,
```

to:

```ts
plannerProvider: llmPlannerProvider,
useLLM: true,
```

- [ ] **Step 2: Improve fallback error copy**

In the LLM catch branch of `parseAndPlan`, replace the `lastError` value with readable copy:

```ts
lastError: `LLM 规划失败，已自动改用离线规则生成计划：${e.message.slice(0, 80)}`,
```

- [ ] **Step 3: Update AIChatPanel visible copy**

In `app/frontend/src/components/AIChatPanel.tsx`, change:

```ts
const CAPABILITIES = ['素材导入', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LIMITATIONS = ['自动高光', '滤镜转场', '多轨合成'];
```

to:

```ts
const CAPABILITIES = ['口语化指令', 'AI 粗剪计划', '添加/删除片段', '导出剪映草稿', '导出 MP4'];
const LIMITATIONS = ['自动滤镜', '自动转场', '多轨智能混剪'];
```

Change the input placeholder from:

```tsx
placeholder="输入指令，让 AI 帮你剪辑..."
```

to:

```tsx
placeholder="可以直接说：帮我挑重点、导到剪映、出个 MP4..."
```

- [ ] **Step 4: Run focused verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: PASS.

## Task 8: Run Full Verification and Commit

**Files:**
- All files modified in Tasks 1-7.

- [ ] **Step 1: Run AI command regression**

Run:

```powershell
npm run verify:ai-phase4
```

Expected: PASS `PASS ai phase4`.

- [ ] **Step 2: Run new LLM settings verification**

Run:

```powershell
npm run verify:llm-ai-settings
```

Expected: PASS `PASS llm ai settings`.

- [ ] **Step 3: Run renderer TypeScript**

Run:

```powershell
npx tsc --noEmit
```

Expected: no TypeScript errors.

- [ ] **Step 4: Run Electron TypeScript**

Run:

```powershell
npm run build:electron
```

Expected: TypeScript build succeeds.

- [ ] **Step 5: Run renderer build**

Run:

```powershell
npm run build:renderer
```

Expected: Vite build succeeds.

- [ ] **Step 6: Review diff**

Run:

```powershell
git diff -- app/core/command-system/llmPlannerProvider.ts app/core/command-system/llmPromptBuilder.ts app/frontend/electron/main.ts app/frontend/electron/preload.ts app/frontend/src/store/aiCommandStore.ts app/frontend/src/components/AIChatPanel.tsx app/frontend/src/components/settings/AiSettingsPage.tsx app/frontend/src/components/settings/IntegrationSettingsPage.tsx app/frontend/src/components/settings/GeneralSettingsPage.tsx app/frontend/src/components/settings/ExportSettingsPage.tsx app/frontend/src/components/settings/TranscriptionSettingsPage.tsx app/frontend/scripts/verify-llm-ai-settings.mjs app/frontend/package.json
```

Expected: changes are limited to LLM prompt path, settings cleanup, verification script, and package script.

- [ ] **Step 7: Commit implementation**

Run:

```powershell
git add app/core/command-system/llmPlannerProvider.ts app/core/command-system/llmPromptBuilder.ts app/frontend/electron/main.ts app/frontend/electron/preload.ts app/frontend/src/store/aiCommandStore.ts app/frontend/src/components/AIChatPanel.tsx app/frontend/src/components/settings/AiSettingsPage.tsx app/frontend/src/components/settings/IntegrationSettingsPage.tsx app/frontend/src/components/settings/GeneralSettingsPage.tsx app/frontend/src/components/settings/ExportSettingsPage.tsx app/frontend/src/components/settings/TranscriptionSettingsPage.tsx app/frontend/scripts/verify-llm-ai-settings.mjs app/frontend/package.json
git commit -m "feat: improve llm planning settings"
```

Expected: commit succeeds. If any listed file contains pre-existing unrelated user changes, inspect with `git diff -- <file>` and stage only the relevant hunks.

## Self-Review

- Spec coverage: Prompt passing, LLM default path, fallback copy, single LLM settings source, settings cleanup, and verification are covered by Tasks 1-8.
- Placeholder scan: This plan contains no TBD/TODO/fill-in placeholders.
- Type consistency: `systemPrompt?: string`, `userPrompt`, and `plannerContext` are used consistently across preload, provider, and Electron.
- Scope check: The plan does not add new command types, rewrite execution, or implement unrelated AI editing features.
