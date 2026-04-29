# 子项目C: 设置生效 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将所有stored_only设置连接到实际行为，让用户配置真正影响程序运行。

**Architecture:** 在各消费点读取settingsStore中的设置值，替换硬编码默认值。导出设置在exportService和ExportCenter中读取；AI设置在aiCommandStore和llmPlannerProvider中读取；集成路径在main.ts中读取。

**Tech Stack:** TypeScript, Zustand, Electron IPC

---

### Task 1: 导出设置生效

**Files:**
- Modify: `app/frontend/src/services/exportService.ts`
- Modify: `app/frontend/src/components/ExportCenter.tsx`

- [ ] **Step 1: 在exportService中读取帧率和码率设置**

在 `exportService.ts` 的 `compilePlan` 函数中，找到设置fps和bitrate的位置，替换为：

```typescript
import { useSettingsStore } from '../store/settingsStore';

// 在compilePlan函数内部
const settings = useSettingsStore.getState();
const fps = settings.export.frameRate || 30;
const bitrate = settings.export.videoBitrate || undefined;
const defaultOutputPath = settings.export.defaultOutputPath || '';
```

将这些值应用到导出计划中。

- [ ] **Step 2: 在ExportCenter中读取导出后操作设置**

在 `ExportCenter.tsx` 的导出完成回调中：

```typescript
const settings = useSettingsStore.getState();

// 导出完成后打开文件夹
if (settings.export.openFolderAfterExport && outputPath) {
  const dir = outputPath.substring(0, outputPath.lastIndexOf('/'));
  await window.electronAPI.openPath(dir);
}

// 附加剪映草稿导出
if (settings.export.attachJianyingDraft) {
  await handleJianyingSkillExport();
}
```

- [ ] **Step 3: 覆盖策略**

在导出前检查文件是否存在：

```typescript
if (settings.export.overwritePolicy === 'reject') {
  const exists = await window.electronAPI.exists(outputPath);
  if (exists) {
    // 自动重命名
    const ext = outputPath.substring(outputPath.lastIndexOf('.'));
    const base = outputPath.substring(0, outputPath.lastIndexOf('.'));
    outputPath = `${base}_${Date.now()}${ext}`;
  }
}
```

- [ ] **Step 4: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 2: AI设置生效

**Files:**
- Modify: `app/frontend/src/store/aiCommandStore.ts`
- Modify: `app/core/command-system/llmPlannerProvider.ts`

- [ ] **Step 1: 在parseAndPlan中读取contextMemory设置**

在 `aiCommandStore.ts` 的 `parseAndPlan` 方法中：

```typescript
const settings = useSettingsStore.getState();
const contextWindowSize = settings.ai.contextMemory || 5;
const recentMessages = updatedMessages.slice(-(contextWindowSize * 2)).map(m => ({
  role: m.role, content: m.content,
}));
```

- [ ] **Step 2: 在confirmPlan中读取confirmationMode设置**

在 `confirmPlan` 方法开头：

```typescript
const settings = useSettingsStore.getState();
const confirmMode = settings.ai.confirmationMode || 'manual';

// auto模式：非高风险命令直接执行
if (confirmMode === 'auto' && !currentPlan.requiresDoubleConfirm) {
  // 跳过确认，直接执行
  set({ mode: 'executing' });
  // ... 执行逻辑
  return;
}
```

- [ ] **Step 3: 在llmPlannerProvider中读取defaultModel设置**

在 `llmPlannerProvider.ts` 的 `plan` 方法中：

```typescript
import { useSettingsStore } from '../../frontend/src/store/settingsStore';

// 在plan方法内部
const settings = useSettingsStore.getState();
const model = settings.ai.defaultModel || 'gpt-4o';
```

注意：这个import路径可能需要调整，因为llmPlannerProvider在core目录下。更好的做法是通过IPC传递model参数。

- [ ] **Step 4: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 3: 集成路径设置生效

**Files:**
- Modify: `app/frontend/electron/main.ts`

- [ ] **Step 1: 在main.ts中读取集成路径设置**

在 `llm:plan` handler中，已经从settings.json读取了LLM配置。确保其他handler也读取设置：

```typescript
// 在jianying:export handler中
const settingsPath = path.join(app.getPath('userData'), 'config', 'settings.json');
let settings: any = {};
try { settings = JSON.parse(fs.readFileSync(settingsPath, 'utf-8')); } catch {}

const pythonPath = settings.integration?.pythonEnvPath || 'python';
const ffmpegPath = settings.integration?.ffmpegPath || 'ffmpeg';
const jianyingPath = settings.integration?.jianyingPath || defaultJianyingPath;
```

- [ ] **Step 2: 在jianying:preflight中使用设置的路径**

在 `jianying:preflight` handler中，使用设置的路径而非硬编码：

```typescript
const pythonPath = settings.integration?.pythonEnvPath || 'python';
const skillRoot = settings.integration?.cliSkillPath || '';
```

- [ ] **Step 3: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 4: 验证所有设置生效

- [ ] **Step 1: 修改帧率设置并导出**

1. 打开设置 → 导出
2. 将帧率改为24
3. 导出一个视频
4. 验证：导出的视频帧率为24

- [ ] **Step 2: 修改AI确认模式并测试**

1. 打开设置 → AI
2. 将确认模式改为"自动"
3. 发送一个简单指令
4. 验证：跳过确认直接执行

- [ ] **Step 3: 提交**

```bash
git add -A
git commit -m "feat(settings): activate stored_only settings to affect runtime behavior

- Export settings (frameRate, bitrate, overwritePolicy) now used in export pipeline
- AI settings (contextMemory, confirmationMode, defaultModel) now affect planning
- Integration paths (ffmpeg, python, jianying) used in main process handlers
- Open folder after export and attach jianying draft options functional"
```
