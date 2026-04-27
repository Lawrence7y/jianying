# Preview 2 Phase 5 Preview UX Fixes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Improve external-preview usability around API key handling, export failure recovery, AI safety copy, small-window layout, and user documentation without adding large features.

**Architecture:** Keep existing settings, export, diagnostics, and workspace architecture. Add one small reusable API key dialog, source-level UX regression coverage, focused UI copy/actions, CSS breakpoints, and documentation/QA updates.

**Tech Stack:** TypeScript, React 18, Zustand, existing Electron IPC surface, existing CSS, Node verification scripts with source assertions.

---

## File Structure

- Create `app/frontend/src/components/settings/ApiKeyDialog.tsx`: small reusable password dialog for API key entry.
- Modify `app/frontend/src/components/settings/AiSettingsPage.tsx`: replace inline API key entry with masked status and dialog.
- Modify `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`: replace `prompt()` API key flow with dialog.
- Modify `app/frontend/src/components/ExportCenter.tsx`: add clearer failed-state recovery block with copy, diagnostics, and Integration settings shortcut.
- Modify `app/frontend/src/App.css`: add focused modal/dialog and small-window workspace breakpoints.
- Modify `app/frontend/package.json`: add `verify:preview-ux-phase5`.
- Create `app/frontend/scripts/verify-preview-ux-phase5.mjs`: source-level regression checks.
- Modify `docs/user/troubleshooting.md`: add Phase 5 troubleshooting guidance.
- Modify `docs/user/quick-start.md`: reinforce first-launch one-click detection and diagnostic feedback guidance.
- Modify `docs/release-notes/v1.0.0-preview.1.md`: add preview.2/Phase 5 UX note if no preview.2 release note exists.
- Create `docs/qa/v1.0.0-preview.2-phase5-preview-ux.md`: QA record.
- Modify `task_plan.md` and `progress.md`: mark Phase 5 completion during final verification.

---

### Task 1: Add Preview UX Regression Harness

**Files:**
- Create: `app/frontend/scripts/verify-preview-ux-phase5.mjs`
- Modify: `app/frontend/package.json`

- [ ] **Step 1: Write the failing verification script**

Create `app/frontend/scripts/verify-preview-ux-phase5.mjs`:

```js
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('.', import.meta.url).pathname, '../../..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

const aiSettings = read('app/frontend/src/components/settings/AiSettingsPage.tsx');
const integrationSettings = read('app/frontend/src/components/settings/IntegrationSettingsPage.tsx');
const exportCenter = read('app/frontend/src/components/ExportCenter.tsx');
const appCss = read('app/frontend/src/App.css');
const packageJson = JSON.parse(read('app/frontend/package.json'));

assert.ok(
  packageJson.scripts['verify:preview-ux-phase5'] === 'node scripts/verify-preview-ux-phase5.mjs',
  'package.json should expose verify:preview-ux-phase5',
);

assert.ok(
  fs.existsSync(path.join(root, 'app/frontend/src/components/settings/ApiKeyDialog.tsx')),
  'ApiKeyDialog component should exist',
);

assert.ok(!integrationSettings.includes('prompt('), 'IntegrationSettingsPage should not use browser prompt for API key');
assert.ok(!aiSettings.includes('apiKeyInput'), 'AiSettingsPage should not keep persistent inline apiKeyInput state');
assert.ok(aiSettings.includes('ApiKeyDialog'), 'AiSettingsPage should use ApiKeyDialog');
assert.ok(integrationSettings.includes('ApiKeyDialog'), 'IntegrationSettingsPage should use ApiKeyDialog');
assert.ok(aiSettings.includes('AI 只生成操作计划'), 'AI settings should explain plan-only safety');
assert.ok(!aiSettings.includes('<option value="never">从不确认</option>'), 'AI settings should not expose active never-confirm option');

assert.ok(exportCenter.includes('导出没有完成'), 'ExportCenter should explain failed export state');
assert.ok(exportCenter.includes('复制错误信息'), 'ExportCenter should expose copy error action');
assert.ok(exportCenter.includes('导出诊断包'), 'ExportCenter should expose diagnostic export action');
assert.ok(exportCenter.includes('集成设置'), 'ExportCenter should link failed users to Integration settings');

assert.ok(appCss.includes('@media (max-width: 1280px)'), 'App.css should include medium workspace breakpoint');
assert.ok(appCss.includes('@media (max-width: 900px)'), 'App.css should include small workspace breakpoint');
assert.ok(appCss.includes('.api-key-dialog'), 'App.css should style API key dialog');

console.log('PASS preview ux phase5');
```

- [ ] **Step 2: Add npm script**

In `app/frontend/package.json`, add after `verify:ai-phase4`:

```json
"verify:preview-ux-phase5": "node scripts/verify-preview-ux-phase5.mjs"
```

Keep JSON comma placement valid.

- [ ] **Step 3: Run and confirm RED**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
```

Expected: FAIL because `ApiKeyDialog.tsx` does not exist, Integration settings still uses `prompt()`, AI settings still has inline `apiKeyInput`, and CSS breakpoints/dialog styles are missing.

---

### Task 2: Add Reusable API Key Dialog

**Files:**
- Create: `app/frontend/src/components/settings/ApiKeyDialog.tsx`
- Modify: `app/frontend/src/App.css`

- [ ] **Step 1: Create dialog component**

Create `app/frontend/src/components/settings/ApiKeyDialog.tsx`:

```tsx
import React from 'react';

interface ApiKeyDialogProps {
  open: boolean;
  title: string;
  maskedKey?: string;
  saving?: boolean;
  onCancel: () => void;
  onSave: (apiKey: string) => Promise<void> | void;
}

export default function ApiKeyDialog({
  open,
  title,
  maskedKey,
  saving = false,
  onCancel,
  onSave,
}: ApiKeyDialogProps) {
  const [apiKey, setApiKey] = React.useState('');

  React.useEffect(() => {
    if (!open) setApiKey('');
  }, [open]);

  if (!open) return null;

  const handleCancel = () => {
    setApiKey('');
    onCancel();
  };

  const handleSave = async () => {
    const trimmed = apiKey.trim();
    if (!trimmed) return;
    await onSave(trimmed);
    setApiKey('');
  };

  return (
    <div className="modal-overlay api-key-dialog-overlay" onClick={handleCancel}>
      <div className="modal api-key-dialog" onClick={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>{title}</h2>
        </div>
        <div className="modal-body">
          <p className="api-key-dialog-note">
            API Key 仅通过 Electron main process 保存；不会写入项目文件、诊断包或反馈内容。
          </p>
          {maskedKey && (
            <p className="api-key-dialog-current">当前状态：{maskedKey}</p>
          )}
          <input
            className="input"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="粘贴新的 API Key"
            autoFocus
          />
          <p className="api-key-dialog-warning">不要在截图、日志或反馈表中填写 API Key。</p>
        </div>
        <div className="modal-footer">
          <button className="btn" onClick={handleCancel} disabled={saving}>取消</button>
          <button className="btn btn-primary" onClick={handleSave} disabled={saving || !apiKey.trim()}>
            {saving ? '保存中...' : '保存 API Key'}
          </button>
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Add dialog styles**

Append to `app/frontend/src/App.css` near other modal styles:

```css
.api-key-dialog {
  width: min(440px, calc(100vw - 32px));
}

.api-key-dialog-note,
.api-key-dialog-current,
.api-key-dialog-warning {
  font-size: 12px;
  line-height: 1.6;
  color: var(--color-text-secondary);
  margin-bottom: 10px;
}

.api-key-dialog-warning {
  color: var(--color-primary);
}
```

- [ ] **Step 3: Run targeted type check**

Run:

```bash
cd app/frontend
npx tsc --noEmit
```

Expected: PASS.

---

### Task 3: Replace API Key Entry in AI and Integration Settings

**Files:**
- Modify: `app/frontend/src/components/settings/AiSettingsPage.tsx`
- Modify: `app/frontend/src/components/settings/IntegrationSettingsPage.tsx`

- [ ] **Step 1: Update AI settings imports and state**

In `AiSettingsPage.tsx`, add:

```ts
import ApiKeyDialog from './ApiKeyDialog';
```

Replace:

```ts
const [apiKeyInput, setApiKeyInput] = useState('');
```

with:

```ts
const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
const [apiKeySaving, setApiKeySaving] = useState(false);
```

- [ ] **Step 2: Add AI settings save helper**

In `AiSettingsPage.tsx`, add this function before `handleSave`:

```ts
const saveApiKey = async (newKey: string) => {
  const api = window.electronAPI;
  if (!api) return;
  setApiKeySaving(true);
  try {
    await api.saveApiKey(newKey);
    setHasStoredKey(true);
    setApiKeyDialogOpen(false);
  } finally {
    setApiKeySaving(false);
  }
};
```

- [ ] **Step 3: Remove inline API key persistence from save/test paths**

In `handleSave()`, remove the `apiKeyInput` branches. The `llmPayload` should preserve the existing stored key but not read a page-level key input:

```ts
const existing = (await api.loadSettings()) as any;
const llmPayload: any = { ...llm };
if (existing.llm?.apiKey) {
  llmPayload.apiKey = existing.llm.apiKey;
}
await api.saveSettings({ ...existing, llm: llmPayload });
```

In `handleCancel()` and `handleReset()`, remove `setApiKeyInput('')`.

In `handleTestConnection()`, remove the `apiKeyInput` branches and keep existing stored key:

```ts
const existing = (await api.loadSettings()) as any;
const llmPayload: any = { ...llm };
if (existing.llm?.apiKey) {
  llmPayload.apiKey = existing.llm.apiKey;
}
await api.saveSettings({ ...existing, llm: llmPayload });
```

- [ ] **Step 4: Replace AI settings API Key row**

Replace the current `SettingsRow label="API Key"` input with:

```tsx
<SettingsRow label="API Key" status="active">
  <span style={{ fontSize: 13, color: 'var(--color-text-secondary)', fontFamily: 'monospace' }}>
    {hasStoredKey ? '已设置（仅显示状态）' : '(未设置)'}
  </span>
  <button className="btn" onClick={() => setApiKeyDialogOpen(true)} style={{ marginLeft: 8 }}>
    {hasStoredKey ? '修改 API Key' : '设置 API Key'}
  </button>
</SettingsRow>
```

Add this before `</SettingsPageLayout>`:

```tsx
<ApiKeyDialog
  open={apiKeyDialogOpen}
  title="设置 LLM API Key"
  maskedKey={hasStoredKey ? '已设置' : '未设置'}
  saving={apiKeySaving}
  onCancel={() => setApiKeyDialogOpen(false)}
  onSave={saveApiKey}
/>
```

- [ ] **Step 5: Add AI safety note and safer confirmation option**

In `AiSettingsPage.tsx`, replace:

```tsx
<option value="never">从不确认</option>
```

with:

```tsx
<option value="always">始终确认</option>
```

Then add a short note near the Planner mode row:

```tsx
<div style={{ fontSize: 12, color: 'var(--color-text-secondary)', lineHeight: 1.6, margin: '4px 0 12px' }}>
  AI 只生成操作计划；所有时间线修改仍需确认。规则模式不需要 API Key，LLM 模式需要 API Key。
</div>
```

If duplicate `always` options appear, keep only one `always` option and one `smart` option.

- [ ] **Step 6: Update Integration settings state/imports**

In `IntegrationSettingsPage.tsx`, add:

```ts
import ApiKeyDialog from './ApiKeyDialog';
```

Add state near `apiKeyStatus`:

```ts
const [apiKeyDialogOpen, setApiKeyDialogOpen] = useState(false);
const [apiKeySaving, setApiKeySaving] = useState(false);
```

- [ ] **Step 7: Replace Integration browser prompt flow**

Replace `handleApiKeyChange` with:

```ts
const handleApiKeySave = async (newKey: string) => {
  const api = window.electronAPI;
  if (!api) return;
  setApiKeySaving(true);
  try {
    await api.saveApiKey(newKey);
    const status = await api.getApiKeyStatus();
    setApiKeyStatus(status);
    setApiKeyDialogOpen(false);
  } finally {
    setApiKeySaving(false);
  }
};
```

Replace the API Key row button handler:

```tsx
<button className="btn" onClick={() => setApiKeyDialogOpen(true)} style={{ marginLeft: 8 }}>
  {apiKeyStatus.hasApiKey ? '修改' : '设置'}
</button>
```

Add this before `</SettingsPageLayout>`:

```tsx
<ApiKeyDialog
  open={apiKeyDialogOpen}
  title="设置 LLM API Key"
  maskedKey={apiKeyStatus.hasApiKey ? apiKeyStatus.apiKeyMasked : '未设置'}
  saving={apiKeySaving}
  onCancel={() => setApiKeyDialogOpen(false)}
  onSave={handleApiKeySave}
/>
```

- [ ] **Step 8: Run RED/GREEN verification**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
npx tsc --noEmit
```

Expected: `verify:preview-ux-phase5` may still fail on export/CSS checks until later tasks; TypeScript should PASS.

---

### Task 4: Improve Export Failure Recovery UI

**Files:**
- Modify: `app/frontend/src/components/ExportCenter.tsx`

- [ ] **Step 1: Add helper functions inside component**

Add these functions before `progressContent`:

```ts
const getLatestExportTask = () => {
  const tasks = useTaskStore.getState().getAllTasks();
  return [...tasks].reverse().find((t) => t.type === 'export_video' || t.type === 'export_audio' || t.type === 'export.jianying_draft');
};

const buildExportErrorText = () => {
  const lastExport = getLatestExportTask();
  return [
    'AIEdit 导出失败',
    `状态: ${exportStatus}`,
    `错误: ${statusText || lastExport?.error || '未知错误'}`,
    lastExport ? `任务: ${lastExport.id}` : '任务: 未记录',
    '日志:',
    ...((lastExport?.logs ?? []).slice(-30)),
  ].join('\n');
};

const handleCopyExportError = async () => {
  await navigator.clipboard.writeText(buildExportErrorText()).catch(() => {});
};

const handleExportDiagnosticFromFailure = async () => {
  const api = window.electronAPI;
  if (!api?.exportDiagnosticLog) return;
  const snapshot = {
    appVersion: await window.electronAPI?.getAppVersion() ?? '1.0.0-preview.1',
    settingsSnapshot: useSettingsStore.getState().integration,
    dependencyChecks: useSettingsStore.getState().integration.dependencyChecks,
    recentExportError: buildExportErrorText(),
  };
  const result = await api.exportDiagnosticLog(snapshot);
  if (result) await api.openPath(result);
};

const handleOpenIntegrationSettings = () => {
  useUIStore.getState().setSettingsTab('integration');
  useUIStore.getState().setCurrentView('settings');
};
```

- [ ] **Step 2: Replace failed-state block**

Replace the current `exportStatus === 'failed'` block in `progressContent` with:

```tsx
{exportStatus === 'failed' && (
  <div style={{ marginTop: 10, padding: 12, border: '1px solid #fecaca', borderRadius: 8, background: '#fef2f2', color: '#7f1d1d', fontSize: 12, lineHeight: 1.6 }}>
    <p style={{ fontWeight: 700, marginBottom: 4 }}>导出没有完成</p>
    <p>可能原因：FFmpeg/Python/剪映路径未配置、素材路径失效、编码器不可用，或输出目录不可写。</p>
    <p>建议：先复制错误信息，再到“设置 → 集成”执行一键检测；如果要反馈问题，请导出诊断包，不要填写 API Key。</p>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
      <button className="btn" onClick={handleCopyExportError}>复制错误信息</button>
      <button className="btn" onClick={handleExportDiagnosticFromFailure}>导出诊断包</button>
      <button className="btn" onClick={handleOpenIntegrationSettings}>打开集成设置</button>
    </div>
  </div>
)}
```

- [ ] **Step 3: Run verification**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
npx tsc --noEmit
```

Expected: `verify:preview-ux-phase5` may still fail on CSS/doc checks until later tasks; TypeScript should PASS.

---

### Task 5: Add Small-Window Workspace CSS

**Files:**
- Modify: `app/frontend/src/App.css`

- [ ] **Step 1: Append medium and small breakpoints**

Append near workspace styles:

```css
@media (max-width: 1280px) {
  .workspace-panels {
    grid-template-columns: minmax(180px, 0.75fr) minmax(260px, 1.2fr) minmax(220px, 1fr);
    grid-template-rows: minmax(240px, 1fr) minmax(220px, 0.9fr);
  }

  .workspace-panel-col:nth-child(4) {
    grid-column: 1 / -1;
  }

  .workspace-timeline {
    height: 180px;
  }
}

@media (max-width: 900px) {
  body {
    overflow: auto;
  }

  .workspace {
    min-height: 100vh;
    overflow: auto;
  }

  .workspace-panels {
    display: flex;
    flex-direction: column;
    padding: 8px;
    overflow: visible;
  }

  .workspace-panel-col {
    min-height: 260px;
  }

  .workspace-timeline {
    height: 220px;
    padding: 0 8px 8px;
  }
}
```

- [ ] **Step 2: Run verification**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
npx tsc --noEmit
```

Expected: UX verification should PASS if Tasks 2-5 are complete. TypeScript should PASS.

---

### Task 6: Update User Docs and Release Notes

**Files:**
- Modify: `docs/user/troubleshooting.md`
- Modify: `docs/user/quick-start.md`
- Modify: `docs/release-notes/v1.0.0-preview.1.md`

- [ ] **Step 1: Add troubleshooting guidance**

Append to `docs/user/troubleshooting.md`:

```md
## Preview.2 反馈与导出失败建议

- Lite 包不内嵌 FFmpeg / Python / Whisper 模型 / 剪映 / LLM API Key。
- 首次启动后请先进入 `设置 → 集成 → 一键检测全部`，根据检测结果配置外置依赖路径。
- 导出失败时，请在导出中心点击 `复制错误信息`，再点击 `导出诊断包`。
- 反馈问题时请附上诊断包和复现步骤，不要在反馈、截图或日志中填写 API Key。
- 如果 LLM 模式不可用，可以先切回规则模式；规则模式下关键词粗剪、主题粗剪、废话候选选择仍可使用。
```

- [ ] **Step 2: Add quick-start note**

In `docs/user/quick-start.md`, add a short note near first-run/setup steps:

```md
> Preview.2 提醒：首次启动后建议先打开 `设置 → 集成 → 一键检测全部`。Lite 包不内嵌 FFmpeg、Python、Whisper 模型、剪映或 LLM API Key；如需反馈问题，请导出诊断包，不要填写 API Key。
```

- [ ] **Step 3: Add release note section**

Append to `docs/release-notes/v1.0.0-preview.1.md`:

```md
## Preview.2 UX polish

- API Key 改为更明确的密码弹窗编辑，设置页仅显示 masked/状态信息。
- 导出失败时提供复制错误信息、导出诊断包和打开集成设置入口。
- AI 设置文案对齐安全模型：AI 只生成计划，时间线修改仍需确认。
- 小窗口工作台布局增加 CSS fallback，减少四栏拥挤。
- 用户文档补充 Lite 包依赖说明、诊断包反馈建议和不要填写 API Key 的提醒。
```

- [ ] **Step 4: Run source verification**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
```

Expected: PASS.

---

### Task 7: Add Phase 5 QA Record

**Files:**
- Create: `docs/qa/v1.0.0-preview.2-phase5-preview-ux.md`

- [ ] **Step 1: Create QA record**

Create `docs/qa/v1.0.0-preview.2-phase5-preview-ux.md`:

```md
# AIEdit v1.0.0-preview.2 Phase 5 Preview UX QA

## Scope

- API Key password dialog UX.
- Export failure recovery copy/actions.
- AI settings safety copy.
- Small-window workspace CSS fallback.
- User docs/release notes alignment.

## Verification Commands

| Command | Result |
|---------|--------|
| `npm run verify:preview-ux-phase5` | not run yet |
| `npm run verify:ai-phase4` | not run yet |
| `npm run verify:audio-phase3` | not run yet |
| `npm run verify:subtitles-phase2` | not run yet |
| `npm run verify:timeline-phase1` | not run yet |
| `npm run verify:timeline-operations` | not run yet |
| `npm run verify:timeline-edit-math` | not run yet |
| `npx tsc -b ../core` | not run yet |
| `npx tsc --noEmit` | not run yet |
| `npx tsc -p electron/tsconfig.json --noEmit` | not run yet |
| `npx vite build` | not run yet |

## Safety Notes

- API Key remains stored through Electron IPC and is not written to project files.
- Export failure recovery reuses existing diagnostics; no exporter rewrite.
- AI settings continue to preserve PlanDiff/confirmation/undo expectations.
- Demo/mock media real export restrictions are unchanged.
```

- [ ] **Step 2: Update results after final verification**

After Task 8 commands pass, replace `not run yet` with `pass` for each passing command.

---

### Task 8: Final Verification and Planning Updates

**Files:**
- Modify: `docs/qa/v1.0.0-preview.2-phase5-preview-ux.md`
- Modify: `task_plan.md`
- Modify: `progress.md`

- [ ] **Step 1: Run full regression set**

Run:

```bash
cd app/frontend
npm run verify:preview-ux-phase5
npm run verify:ai-phase4
npm run verify:audio-phase3
npm run verify:subtitles-phase2
npm run verify:timeline-phase1
npm run verify:timeline-operations
npm run verify:timeline-edit-math
npx tsc -b ../core
npx tsc --noEmit
npx tsc -p electron/tsconfig.json --noEmit
npx vite build
```

Expected:

- All verify scripts print `PASS ...` or existing success wording.
- TypeScript commands exit `0`.
- Vite build exits `0`.
- Existing Vite warnings may remain if they match the known CJS Node API and `exportService.ts` mixed import warnings.

- [ ] **Step 2: Update QA record**

In `docs/qa/v1.0.0-preview.2-phase5-preview-ux.md`, replace each `not run yet` result with `pass` for commands that passed.

- [ ] **Step 3: Update planning files**

Update `task_plan.md`:

```md
## Current Phase
Complete
```

Mark Phase 4 and Phase 5 checklist items complete.

Append to `progress.md`:

```md
### Phase 5 Implementation and Verification
- **Status:** complete
- Actions taken:
  - Added preview UX regression coverage.
  - Added reusable API Key password dialog.
  - Replaced browser prompt and inline API key entry flows.
  - Improved export failure recovery actions.
  - Clarified AI settings safety copy.
  - Added small-window workspace CSS breakpoints.
  - Updated user docs, release notes, and QA record.
  - Ran final verification commands.
```

- [ ] **Step 4: Commit in focused groups**

Use focused commits only if the current worktree state allows clean staging:

```bash
git add app/frontend/scripts/verify-preview-ux-phase5.mjs app/frontend/package.json
git commit -m "test: add preview ux verification"

git add app/frontend/src/components/settings/ApiKeyDialog.tsx app/frontend/src/components/settings/AiSettingsPage.tsx app/frontend/src/components/settings/IntegrationSettingsPage.tsx app/frontend/src/components/ExportCenter.tsx app/frontend/src/App.css
git commit -m "feat: polish preview ux flows"

git add docs/user/troubleshooting.md docs/user/quick-start.md docs/release-notes/v1.0.0-preview.1.md docs/qa/v1.0.0-preview.2-phase5-preview-ux.md task_plan.md progress.md
git commit -m "docs: record phase5 preview ux qa"
```

If the worktree contains unrelated dirty files from prior phases, only stage the exact paths shown above.
