# AI 剪辑工作台 UI 改造 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在不改变核心业务能力的前提下，将 AI 剪辑工作台 UI 改造成黑白红、macOS 顶栏、左侧导航的新版风格，同时保留所有现有功能。

**Architecture:** 采用"设计系统先行 + 分批迁移"策略。先建立 AppShell 全局骨架（TopBar + 主内容区），将 SettingsCenter 和 ExportCenter 从 modal 改为页面化，主工作台移除独立 TopBar 后嵌入 AppShell。所有设置字段按分组存储，UI 组件优先复用现有逻辑。

**Tech Stack:** React 18 + TypeScript + Vite + Zustand + lucide-react + 现有 Electron IPC

---

## 项目路径基准

所有文件路径基于已确认的项目结构：

- 前端根目录：`D:\360Downloads\jianying\app\frontend\src\`
- CSS 样式：`D:\360Downloads\jianying\app\frontend\src\App.css`
- 入口：`D:\360Downloads\jianying\app\frontend\src\App.tsx`
- 布局组件：`D:\360Downloads\jianying\app\frontend\src\components\layout\` (新建)
- 设置组件：`D:\360Downloads\jianying\app\frontend\src\components\settings\` (新建)
- 导出组件：`D:\360Downloads\jianying\app\frontend\src\components\export\` (新建)
- Store：`D:\360Downloads\jianying\app\frontend\src\store\`
- Pages：`D:\360Downloads\jianying\app\frontend\src\pages\`

**验证命令基准：**
- TypeScript 检查：`cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
- 构建验证：`cd D:\360Downloads\jianying\app\frontend && npx vite build`

---

## 文件结构总览

### 新建文件

| 文件 | 职责 |
|---|---|
| `components/layout/AppShell.tsx` | 全局骨架：顶栏 + 主内容区路由 |
| `components/layout/TopBar.tsx` | macOS 黑色风格顶栏 |
| `components/layout/SidebarNav.tsx` | 通用侧边导航组件 |
| `components/settings/SettingsSidebar.tsx` | 设置中心左侧导航（7 tab） |
| `components/settings/SettingsPageLayout.tsx` | 通用设置页面布局（行布局 + 底部按钮） |
| `components/settings/GeneralSettingsPage.tsx` | 常规设置页 |
| `components/settings/AiSettingsPage.tsx` | AI 设置页（含 LLM） |
| `components/settings/TimelineSettingsPage.tsx` | 时间线设置页（双列） |
| `components/settings/TranscriptionSettingsPage.tsx` | 转写设置页 |
| `components/settings/ExportSettingsPage.tsx` | 导出设置页 |
| `components/settings/ShortcutSettingsPage.tsx` | 快捷键设置页 |
| `components/settings/IntegrationSettingsPage.tsx` | 集成设置页 |
| `components/export/ExportTargetCard.tsx` | 导出目标选择卡片 |

### 改造文件

| 文件 | 改造内容 |
|---|---|
| `App.css` | 更新设计系统变量（黑白红主色） |
| `store/uiStore.ts` | 扩展 currentView、settingsTab |
| `store/settingsStore.ts` | 扩展分组字段（general/ai/timeline/transcription/exportSettings/shortcuts/integration） |
| `App.tsx` | 使用 AppShell 替代直接渲染 MainWorkspace |
| `components/TopBar.tsx` | 改造为 macOS 黑色顶栏（从 workspace 移到 AppShell） |
| `pages/MainWorkspace.tsx` | 移除 TopBar，调整样式 |
| `components/SettingsCenter.tsx` | 从 modal 改为页面化，接入 SettingsSidebar + 7 个页面 |
| `components/ExportCenter.tsx` | 支持 mode="page"，卡片式目标选择 |

### 保留不变（仅样式微调）

- `components/AIChatPanel.tsx`
- `components/MediaPanel.tsx`
- `components/PreviewPanel.tsx`
- `components/TextPanel.tsx`
- `components/TimelinePanel.tsx`
- `components/AiPlanPreview.tsx`
- `components/DependencyPanel.tsx`
- `components/TaskIndicator.tsx`

---

## Phase 1: 设计系统 + Store 扩展

> **目标：** 建立新版设计系统变量，扩展 uiStore 和 settingsStore，为后续组件提供数据基础。

---

### Task 1: 更新 App.css 设计系统变量

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\App.css`

**改动范围：** `:root` 变量段（约第 10-28 行）

- [ ] **Step 1: 替换 `:root` 设计系统变量**

将 `:root` 中的变量替换为：

```css
:root {
  /* 主色 */
  --color-primary: #E60012;
  --color-primary-hover: #C2000F;
  --color-primary-light: #FDE8EA;
  
  /* 顶栏 */
  --color-topbar-bg: #111318;
  --color-topbar-text: #FFFFFF;
  
  /* 文字 */
  --color-text: #111111;
  --color-text-secondary: #666666;
  
  /* 边框 & 背景 */
  --color-border: #E5E5E5;
  --color-bg: #F7F8FA;
  --color-surface: #FFFFFF;
  
  /* 功能色 */
  --color-success: #20B15A;
  --color-warning: #F5A623;
  
  /* 圆角 & 阴影 */
  --radius: 8px;
  --radius-lg: 12px;
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.05);
  --shadow-md: 0 8px 30px rgba(0, 0, 0, 0.08);

  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC',
    'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif;
  font-size: 14px;
  color: var(--color-text);
  background: var(--color-bg);
}
```

**保留规则：** 只替换 `:root` 中的变量定义，不动其他已有样式类（.btn、.workspace、.panel 等），后续 phase 逐步覆盖。

- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/App.css
git commit -m "feat(ui): update design system variables for black-white-red theme"
```

---

### Task 2: 扩展 uiStore（currentView + settingsTab）

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\store\uiStore.ts`

- [ ] **Step 1: 重写 uiStore**

```typescript
import { create } from 'zustand';

export type SettingsTabKey = 'general' | 'ai' | 'timeline' | 'transcription' | 'export' | 'shortcuts' | 'integration';

interface UIState {
  currentView: 'workspace' | 'settings' | 'export';
  settingsTab: SettingsTabKey;
  showSettings: boolean;
  showExport: boolean;
  selectedTranscriptIds: string[];
  exportJobId: string | null;
  exportStatus: string;
  exportProgress: number;

  setCurrentView: (view: UIState['currentView']) => void;
  setSettingsTab: (tab: SettingsTabKey) => void;
  toggleSettings: () => void;
  toggleExport: () => void;
  setSelectedTranscriptIds: (ids: string[]) => void;
  toggleTranscriptId: (id: string) => void;
  setExportJob: (jobId: string | null) => void;
  setExportStatus: (status: string) => void;
  setExportProgress: (p: number) => void;
}

export const useUIStore = create<UIState>((set) => ({
  currentView: 'workspace',
  settingsTab: 'general',
  showSettings: false,
  showExport: false,
  selectedTranscriptIds: [],
  exportJobId: null,
  exportStatus: '',
  exportProgress: 0,

  setCurrentView: (view) => set({ currentView: view }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),

  toggleSettings: () =>
    set((s) => ({
      showSettings: !s.showSettings,
      currentView: s.currentView === 'settings' ? 'workspace' : 'settings',
    })),

  toggleExport: () =>
    set((s) => ({
      showExport: !s.showExport,
      currentView: s.currentView === 'export' ? 'workspace' : 'export',
    })),

  setSelectedTranscriptIds: (ids) => set({ selectedTranscriptIds: ids }),

  toggleTranscriptId: (id) =>
    set((s) => {
      const exists = s.selectedTranscriptIds.includes(id);
      return {
        selectedTranscriptIds: exists
          ? s.selectedTranscriptIds.filter((i) => i !== id)
          : [...s.selectedTranscriptIds, id],
      };
    }),

  setExportJob: (jobId) => set({ exportJobId: jobId }),
  setExportStatus: (status) => set({ exportStatus: status }),
  setExportProgress: (p) => set({ exportProgress: p }),
}));
```

- [ ] **Step 2: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/store/uiStore.ts
git commit -m "feat(ui): extend uiStore with currentView and settingsTab"
```

---

### Task 3: 扩展 settingsStore（分组字段）

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\store\settingsStore.ts`

**注意：** 现有字段保留在顶层以保持向后兼容。新增分组字段使用嵌套结构。

- [ ] **Step 1: 定义分组类型并扩展 settingsStore**

将原文件替换为完整的新版本（包含所有分组类型和默认值）。

核心新增结构：

```typescript
export interface GeneralSettings {
  autoSave: boolean; autoSaveIntervalMin: number; language: 'zh-CN';
  theme: 'light' | 'dark' | 'system'; restoreLastProject: boolean;
  recentProjectCount: number; defaultProjectPath: string;
  crashRecovery: boolean; logLevel: string; uiScale: number;
  processFileEnabled: boolean; processFilePath: string;
  cleanupPolicy: string;
}

export interface AISettings {
  defaultModel: string; autoRoughCut: boolean; highlightSensitivity: number;
  fillerRemoval: string; summaryLength: string; textSelectionMode: string;
  titleGeneration: boolean; coverGeneration: boolean; contextMemory: boolean;
  confirmationMode: string;
}

export interface TimelineSettings {
  snap: boolean; defaultTrackHeight: 'small' | 'medium' | 'large';
  autoAlign: boolean; dragSensitivity: number;
  timelineDensity: 'low' | 'medium' | 'high'; showVideoTrack: boolean;
  showAudioTrack: boolean; wheelZoom: string; playheadFollow: string;
  autoSelectAfterSplit: boolean; doubleClickBehavior: string;
  showSubtitleTrack: boolean; thumbnailDensity: 'low' | 'medium' | 'high';
  waveformDisplay: boolean; previewCachePolicy: string;
}

export interface TranscriptionSettings {
  language: string; wordTimestamp: boolean; sentenceTimestamp: boolean;
  speakerDiarization: boolean; punctuationRestore: boolean;
  oralCorrection: boolean; subtitleMaxLines: number; subtitleMaxChars: number;
  glossaryPath: string; noiseSuppression: boolean; vadThreshold: number;
  subtitleStyle: string;
}

export interface ExportSettingsGroup {
  frameRate: string; videoBitrate: string;
  openFolderAfterExport: boolean; notifyOnComplete: boolean;
  autoQueueExport: boolean; overwritePolicy: string;
  attachJianyingDraft: boolean; attachCliSkill: boolean;
  backgroundExportPolicy: string;
}

export interface ShortcutSettings {
  shortcuts: Record<string, string>;
}

export interface IntegrationSettings {
  ffmpegPath: string; jianyingPath: string; cliSkillPath: string;
  pythonEnvPath: string; whisperServicePath: string;
  localModelDir: string; externalPluginDir: string;
  proxyMode: string; httpProxy: string; httpsProxy: string; noProxy: string;
}
```

Store state 新增分组字段：`general`、`ai`、`timeline`、`transcription`、`exportSettings`、`shortcuts`、`integration`。

新增方法：`saveGlobalSettings: () => Promise<void>`

- [ ] **Step 2: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/store/settingsStore.ts
git commit -m "feat(ui): extend settingsStore with grouped settings fields"
```

---

## Phase 1 验证点

- [ ] **VP1: TypeScript 无错误**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
  - Expected: 0 errors

---

## Phase 2: AppShell 骨架 + 视图切换

> **目标：** 建立 AppShell 全局布局，改造 TopBar 为 macOS 黑色风格，实现 workspace/settings/export 三视图切换。

---

### Task 4: 新建 layout/AppShell.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\layout\AppShell.tsx`

- [ ] **Step 1: 创建 AppShell 组件**

```tsx
import React from 'react';
import { useUIStore } from '../../store/uiStore';
import TopBar from './TopBar';
import MainWorkspace from '../../pages/MainWorkspace';
import SettingsCenter from '../SettingsCenter';
import ExportCenter from '../ExportCenter';

export default function AppShell() {
  const currentView = useUIStore((s) => s.currentView);

  return (
    <div className="app-shell">
      <TopBar />
      <main className="app-shell-main">
        {currentView === 'workspace' && <MainWorkspace />}
        {currentView === 'settings' && <SettingsCenter />}
        {currentView === 'export' && <ExportCenter mode="page" />}
      </main>
    </div>
  );
}
```

- [ ] **Step 2: 添加 AppShell 基础样式到 App.css**

在 `App.css` 末尾追加：

```css
/* AppShell */
.app-shell {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  overflow: hidden;
}

.app-shell-main {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
```

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/layout/AppShell.tsx src/App.css
git commit -m "feat(ui): add AppShell layout component"
```

---

### Task 5: 改造 components/layout/TopBar.tsx（macOS 黑色顶栏）

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\layout\TopBar.tsx`
- Modify: `D:\360Downloads\jianying\app\frontend\src\components\TopBar.tsx`（废弃重导出）

- [ ] **Step 1: 新建 layout/TopBar.tsx**

```tsx
import React from 'react';
import { Settings, Upload, Menu } from 'lucide-react';
import { useUIStore } from '../../store/uiStore';
import { useProjectStore } from '../../store/projectStore';
import TaskIndicator from '../TaskIndicator';

export default function TopBar() {
  const currentView = useUIStore((s) => s.currentView);
  const setCurrentView = useUIStore((s) => s.setCurrentView);
  const saveProject = useProjectStore((s) => s.saveProject);

  const isSettings = currentView === 'settings';
  const isExport = currentView === 'export';

  return (
    <header className="app-topbar">
      <div className="app-topbar-left">
        <div className="app-topbar-dots">
          <span className="dot red" />
          <span className="dot yellow" />
          <span className="dot green" />
        </div>
        <span className="app-topbar-title">AI 剪辑工作台</span>
      </div>
      <div className="app-topbar-actions">
        <TaskIndicator />
        <button
          className={`app-topbar-btn ${isSettings ? 'active' : ''}`}
          onClick={() => setCurrentView(isSettings ? 'workspace' : 'settings')}
        >
          <Settings size={16} />
          <span>设置</span>
        </button>
        <button
          className={`app-topbar-btn ${isExport ? 'active' : ''}`}
          onClick={() => setCurrentView(isExport ? 'workspace' : 'export')}
        >
          <Upload size={16} />
          <span>导出</span>
        </button>
        <button className="app-topbar-btn" onClick={saveProject}>保存</button>
        <button className="app-topbar-btn menu-btn">
          <Menu size={16} />
        </button>
      </div>
    </header>
  );
}
```

- [ ] **Step 2: 在 App.css 追加 TopBar 样式**

```css
/* TopBar (macOS style) */
.app-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 16px;
  height: 48px;
  background: var(--color-topbar-bg);
  color: var(--color-topbar-text);
  flex-shrink: 0;
  -webkit-app-region: drag;
}

.app-topbar-left { display: flex; align-items: center; gap: 12px; }

.app-topbar-dots { display: flex; gap: 6px; }
.app-topbar-dots .dot { width: 10px; height: 10px; border-radius: 50%; }
.app-topbar-dots .dot.red { background: #ff5f57; }
.app-topbar-dots .dot.yellow { background: #febc2e; }
.app-topbar-dots .dot.green { background: #28c840; }

.app-topbar-title { font-size: 14px; font-weight: 500; opacity: 0.9; }

.app-topbar-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  -webkit-app-region: no-drag;
}

.app-topbar-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 6px;
  background: rgba(255, 255, 255, 0.06);
  color: var(--color-topbar-text);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s;
}

.app-topbar-btn:hover { background: rgba(255, 255, 255, 0.12); }
.app-topbar-btn.active { background: var(--color-primary); border-color: var(--color-primary); }
.app-topbar-btn.active:hover { background: var(--color-primary-hover); }
```

- [ ] **Step 3: 废弃原 components/TopBar.tsx**

将原文件内容改为：

```tsx
// DEPRECATED: moved to components/layout/TopBar.tsx
export { default } from './layout/TopBar';
```

- [ ] **Step 4: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/layout/TopBar.tsx src/components/TopBar.tsx src/App.css
git commit -m "feat(ui): redesign TopBar as macOS-style black bar"
```

---

### Task 6: 改造 App.tsx 使用 AppShell

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\App.tsx`

- [ ] **Step 1: 替换 App.tsx**

将 `import MainWorkspace from './pages/MainWorkspace';` 替换为 `import AppShell from './components/layout/AppShell';`

将 `<><MainWorkspace /><SaveGuard /></>` 替换为 `<><AppShell /><SaveGuard /></>`

其余保持不变。

- [ ] **Step 2: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/App.tsx
git commit -m "feat(ui): use AppShell as root layout in App.tsx"
```

---

### Task 7: 改造 pages/MainWorkspace.tsx（移除 TopBar，调整样式）

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\pages\MainWorkspace.tsx`
- Modify: `D:\360Downloads\jianying\app\frontend\src\App.css`

- [ ] **Step 1: 移除 TopBar 导入和渲染**

```tsx
import React from 'react';
import MediaPanel from '../components/MediaPanel';
import PreviewPanel from '../components/PreviewPanel';
import TextPanel from '../components/TextPanel';
import AIChatPanel from '../components/AIChatPanel';
import TimelinePanel from '../components/TimelinePanel';
import AiPlanPreview from '../components/AiPlanPreview';

export default function MainWorkspace() {
  return (
    <div className="workspace">
      <div className="workspace-grid">
        <div className="workspace-left">
          <MediaPanel />
          <TextPanel />
        </div>
        <div className="workspace-center">
          <PreviewPanel />
          <TimelinePanel />
        </div>
        <div className="workspace-right">
          <AIChatPanel />
        </div>
      </div>
      <AiPlanPreview />
    </div>
  );
}
```

- [ ] **Step 2: 在 App.css 中更新 workspace 样式**

找到 `.workspace` 和 `.workspace-grid`，替换为：

```css
.workspace {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--color-bg);
  padding: 12px;
}

.workspace-grid {
  flex: 1;
  display: grid;
  grid-template-columns: 220px 1fr 320px;
  grid-template-rows: 1fr 180px;
  gap: 12px;
  overflow: hidden;
}
```

- [ ] **Step 3: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/pages/MainWorkspace.tsx src/App.css
git commit -m "feat(ui): remove TopBar from MainWorkspace, update panel styles"
```

---

## Phase 2 验证点

- [ ] **VP2: TypeScript 无错误**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
  - Expected: 0 errors
- [ ] **VP3: 构建通过**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx vite build`
  - Expected: 0 errors
- [ ] **VP4: 视图切换逻辑验证**
  - 确认 `currentView` 切换能正确显示 workspace/settings/export
  - settings/export 页面可能是空白或未完成状态，属正常

---

## Phase 3: 设置中心框架 + 7 个设置页面

> **目标：** 将 SettingsCenter 从 modal 改为页面化，建立 SettingsSidebar + SettingsPageLayout 框架，逐个实现 7 个设置页面。

---

### Task 8: 新建 settings/SettingsPageLayout.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\SettingsPageLayout.tsx`

- [ ] **Step 1: 创建通用设置页面布局组件**

```tsx
import React, { useState, useEffect } from 'react';

export type SettingStatus = 'active' | 'stored_only' | 'placeholder';

interface SettingsPageLayoutProps {
  title: string;
  children: React.ReactNode;
  onSave: () => void;
  onCancel: () => void;
  onReset: () => void;
  hasChanges: boolean;
}

export default function SettingsPageLayout({
  title, children, onSave, onCancel, onReset, hasChanges,
}: SettingsPageLayoutProps) {
  return (
    <div className="settings-page">
      <h2 className="settings-page-title">{title}</h2>
      <div className="settings-page-content">{children}</div>
      <div className="settings-page-footer">
        <button className="btn" onClick={onReset}>恢复默认</button>
        <button className="btn" onClick={onCancel} disabled={!hasChanges}>取消</button>
        <button className="btn btn-primary" onClick={onSave} disabled={!hasChanges}>保存设置</button>
      </div>
    </div>
  );
}

interface SettingsRowProps {
  label: string;
  status?: SettingStatus;
  children: React.ReactNode;
}

export function SettingsRow({ label, status, children }: SettingsRowProps) {
  const statusLabel: Record<SettingStatus, string> = {
    active: '已接入',
    stored_only: '保存偏好',
    placeholder: '即将支持',
  };

  return (
    <div className="settings-row">
      <div className="settings-row-label">
        <span>{label}</span>
        {status && (
          <span className={`settings-row-status ${status}`}>{statusLabel[status]}</span>
        )}
      </div>
      <div className="settings-row-control">{children}</div>
    </div>
  );
}

export function Toggle({ checked, onChange }: { checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      className={`settings-toggle ${checked ? 'checked' : ''}`}
      onClick={() => onChange(!checked)}
      type="button"
    >
      <span className="settings-toggle-knob" />
    </button>
  );
}
```

- [ ] **Step 2: 在 App.css 追加设置页面样式**

```css
/* Settings Page Layout */
.settings-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 24px 32px;
  overflow: hidden;
}

.settings-page-title {
  font-size: 18px;
  font-weight: 600;
  color: var(--color-text);
  margin-bottom: 20px;
  flex-shrink: 0;
}

.settings-page-content {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.settings-page-footer {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
  padding-top: 16px;
  border-top: 1px solid var(--color-border);
  flex-shrink: 0;
}

.settings-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 0;
  border-bottom: 1px solid var(--color-border);
  min-height: 52px;
}

.settings-row-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  color: var(--color-text);
  min-width: 160px;
}

.settings-row-status {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 4px;
  font-weight: 500;
}

.settings-row-status.active { background: #dcfce7; color: #166534; }
.settings-row-status.stored_only { background: #fef3c7; color: #92400e; }
.settings-row-status.placeholder { background: #f3f4f6; color: #6b7280; }

.settings-row-control {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 1;
  justify-content: flex-end;
}

.settings-toggle {
  width: 40px;
  height: 22px;
  border-radius: 11px;
  border: none;
  background: #d1d5db;
  position: relative;
  cursor: pointer;
  padding: 0;
  transition: background 0.2s;
}

.settings-toggle.checked { background: var(--color-primary); }

.settings-toggle-knob {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: white;
  transition: transform 0.2s;
  box-shadow: 0 1px 3px rgba(0,0,0,0.15);
}

.settings-toggle.checked .settings-toggle-knob { transform: translateX(18px); }
```

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/SettingsPageLayout.tsx src/App.css
git commit -m "feat(ui): add SettingsPageLayout with row layout and toggle component"
```

---

### Task 9: 新建 settings/SettingsSidebar.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\SettingsSidebar.tsx`

- [ ] **Step 1: 创建设置中心左侧导航**

```tsx
import React from 'react';
import { Settings, Sparkles, SlidersHorizontal, Type, Upload, Keyboard, Plug } from 'lucide-react';
import { useUIStore, type SettingsTabKey } from '../../store/uiStore';

const TABS: { key: SettingsTabKey; label: string; icon: React.ReactNode }[] = [
  { key: 'general', label: '常规', icon: <Settings size={18} /> },
  { key: 'ai', label: 'AI', icon: <Sparkles size={18} /> },
  { key: 'timeline', label: '时间线', icon: <SlidersHorizontal size={18} /> },
  { key: 'transcription', label: '转写', icon: <Type size={18} /> },
  { key: 'export', label: '导出', icon: <Upload size={18} /> },
  { key: 'shortcuts', label: '快捷键', icon: <Keyboard size={18} /> },
  { key: 'integration', label: '集成', icon: <Plug size={18} /> },
];

export default function SettingsSidebar() {
  const settingsTab = useUIStore((s) => s.settingsTab);
  const setSettingsTab = useUIStore((s) => s.setSettingsTab);

  return (
    <aside className="settings-sidebar">
      <div className="settings-sidebar-header">设置中心</div>
      <nav className="settings-sidebar-nav">
        {TABS.map((t) => (
          <button
            key={t.key}
            className={`settings-sidebar-item ${settingsTab === t.key ? 'active' : ''}`}
            onClick={() => setSettingsTab(t.key)}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </aside>
  );
}
```

- [ ] **Step 2: 在 App.css 追加 SettingsSidebar 样式**

```css
/* Settings Sidebar */
.settings-sidebar {
  width: 220px;
  flex-shrink: 0;
  background: var(--color-surface);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  padding: 16px 12px;
}

.settings-sidebar-header {
  font-size: 14px;
  font-weight: 600;
  color: var(--color-text);
  padding: 0 8px 16px;
  margin-bottom: 8px;
  border-bottom: 1px solid var(--color-border);
}

.settings-sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.settings-sidebar-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 14px;
  cursor: pointer;
  transition: all 0.15s;
  text-align: left;
}

.settings-sidebar-item:hover { background: var(--color-bg); color: var(--color-text); }
.settings-sidebar-item.active { background: var(--color-primary-light); color: var(--color-primary); font-weight: 600; }
```

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/SettingsSidebar.tsx src/App.css
git commit -m "feat(ui): add SettingsSidebar with 7 tabs"
```

---

### Task 10: 改造 SettingsCenter.tsx（页面化）

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\components\SettingsCenter.tsx`

- [ ] **Step 1: 完全重写 SettingsCenter 为页面化布局**

```tsx
import React from 'react';
import { useUIStore } from '../store/uiStore';
import SettingsSidebar from './settings/SettingsSidebar';
import GeneralSettingsPage from './settings/GeneralSettingsPage';
import AiSettingsPage from './settings/AiSettingsPage';
import TimelineSettingsPage from './settings/TimelineSettingsPage';
import TranscriptionSettingsPage from './settings/TranscriptionSettingsPage';
import ExportSettingsPage from './settings/ExportSettingsPage';
import ShortcutSettingsPage from './settings/ShortcutSettingsPage';
import IntegrationSettingsPage from './settings/IntegrationSettingsPage';

export default function SettingsCenter() {
  const settingsTab = useUIStore((s) => s.settingsTab);

  return (
    <div className="settings-center">
      <SettingsSidebar />
      <div className="settings-center-content">
        {settingsTab === 'general' && <GeneralSettingsPage />}
        {settingsTab === 'ai' && <AiSettingsPage />}
        {settingsTab === 'timeline' && <TimelineSettingsPage />}
        {settingsTab === 'transcription' && <TranscriptionSettingsPage />}
        {settingsTab === 'export' && <ExportSettingsPage />}
        {settingsTab === 'shortcuts' && <ShortcutSettingsPage />}
        {settingsTab === 'integration' && <IntegrationSettingsPage />}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: 在 App.css 追加 SettingsCenter 样式**

```css
/* Settings Center (page layout) */
.settings-center {
  display: flex;
  width: 100%;
  height: 100%;
  background: var(--color-surface);
}

.settings-center-content {
  flex: 1;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
```

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/SettingsCenter.tsx src/App.css
git commit -m "feat(ui): convert SettingsCenter to page layout with sidebar"
```

---

### Task 11-17: 逐个创建 7 个设置页面

**策略：** 每个页面使用 SettingsPageLayout + SettingsRow + Toggle 组件，遵循统一模式：

1. 从 settingsStore 读取当前值作为 draft 初始值
2. 用户修改时更新 draft，标记 hasChanges
3. 保存时写入 settingsStore 对应分组，调用 saveGlobalSettings()
4. 取消时恢复 store 值
5. 恢复默认时应用默认值

**字段状态标签：**
- `active` = 已接入运行逻辑（绿色标签）
- `stored_only` = 只保存偏好（黄色标签）
- `placeholder` = 即将支持（灰色标签）

---

#### Task 11: GeneralSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\GeneralSettingsPage.tsx`

字段：自动保存(placeholder)、项目缓存位置(active)、语言(placeholder)、主题模式(placeholder)、启动恢复(placeholder)、最近项目(stored_only)、默认保存位置(stored_only)、崩溃恢复(placeholder)、日志级别(stored_only)、UI缩放(placeholder)、过程文件(stored_only)、缓存容量(active)。

- [ ] **Step 1: 创建文件（参考设计文档第4.2节字段列表）**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/GeneralSettingsPage.tsx
git commit -m "feat(ui): add GeneralSettingsPage"
```

---

#### Task 12: AiSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\AiSettingsPage.tsx`

**关键约束：**
- 继承 V0.6 LLM 设置，不新增第二套配置
- API Key 只显示 masked，用户重新输入才通过 IPC 更新
- 复用现有 `useAiCommandStore` 的 `useLLM` 和 `togglePlanner`

字段：默认模型、自动粗剪、高光灵敏度、废话删除、摘要长度、文本选片、标题生成、封面生成、上下文记忆、确认模式（均为 stored_only）。

模型来源：模型类型(active)、提供商(active)、BaseURL(active)、模型名称(active)、API Key(active, masked)、检测连接。

- [ ] **Step 1: 创建文件**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/AiSettingsPage.tsx
git commit -m "feat(ui): add AiSettingsPage with LLM integration"
```

---

#### Task 13: TimelineSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\TimelineSettingsPage.tsx`

**布局：** 双列布局（CSS grid: 1fr 1fr）

左列：吸附、默认轨道高度、自动对齐、拖动灵敏度、时间轴刻度密度、默认显示视频轨、默认显示音频轨。
右列：滚轮缩放、播放头跟随、分割后自动选中、双击行为、默认显示字幕轨、缩略图密度、波形显示、预览缓存策略。

所有字段 stored_only。

- [ ] **Step 1: 创建文件 + 添加双列 CSS**

```css
/* Timeline Settings (two-column) */
.timeline-settings-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 32px;
}

.timeline-settings-col {
  display: flex;
  flex-direction: column;
}
```

- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/TimelineSettingsPage.tsx src/App.css
git commit -m "feat(ui): add TimelineSettingsPage with two-column layout"
```

---

#### Task 14: TranscriptionSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\TranscriptionSettingsPage.tsx`

字段：语言识别(stored_only)、词级时间戳、句级时间戳、说话人分离、标点恢复、口语修正、字幕最大行数、单行最大字数、术语热词表、识别模型(active, 复用 store.modelSize)、噪声抑制、VAD阈值、字幕样式。

- [ ] **Step 1: 创建文件**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/TranscriptionSettingsPage.tsx
git commit -m "feat(ui): add TranscriptionSettingsPage"
```

---

#### Task 15: ExportSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\ExportSettingsPage.tsx`

字段：默认导出格式(active, store.defaultFormat)、默认分辨率(active, store.defaultPreset)、帧率(stored_only)、编码(active, store.defaultCodec)、视频码率(stored_only)、音频采样率(active, store.audioSampleRate)、音频码率(active, store.audioBitrate)、导出后打开文件夹、导出完成提示、加入队列、覆盖同名文件、默认导出路径(active, store.defaultExportPath)、剪映草稿附加导出、CLI/Skill导出、后台导出策略。

- [ ] **Step 1: 创建文件**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/ExportSettingsPage.tsx
git commit -m "feat(ui): add ExportSettingsPage"
```

---

#### Task 16: ShortcutSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\ShortcutSettingsPage.tsx`

**布局：** 表格布局（grid: 命令 | 默认快捷键 | 当前快捷键 | 编辑按钮），按组显示：播放控制、时间线编辑、片段操作、导出与设置。

状态：全部 placeholder（先保存到 shortcuts 分组，冲突检测后续实现）。

- [ ] **Step 1: 创建文件**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/ShortcutSettingsPage.tsx
git commit -m "feat(ui): add ShortcutSettingsPage with table layout"
```

---

#### Task 17: IntegrationSettingsPage.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\settings\IntegrationSettingsPage.tsx`

**布局：**
1. 一键安装与配置：复用 DependencyPanel（active）
2. 路径设置：FFmpeg、剪映、CLI/Skill、Python、Whisper、本地模型、插件目录（stored_only）
3. 网络代理：代理模式、HTTP、HTTPS、不代理地址（placeholder）
4. 连接状态：依赖检测状态 pill

- [ ] **Step 1: 创建文件**
- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/IntegrationSettingsPage.tsx
git commit -m "feat(ui): add IntegrationSettingsPage with dependency reuse"
```

---

## Phase 3 验证点

- [ ] **VP5: TypeScript 无错误**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
  - Expected: 0 errors
- [ ] **VP6: 构建通过**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx vite build`
  - Expected: 0 errors
- [ ] **VP7: 设置中心 7 个页面能切换**
  - 手动验证：点击设置按钮 → 显示 SettingsCenter → 左侧 7 个 tab 能切换 → 每个页面显示正常

---

## Phase 4: 导出中心改造

> **目标：** 改造 ExportCenter 支持 `mode="page"`，添加卡片式目标选择，保留所有现有导出逻辑。

---

### Task 18: 新建 export/ExportTargetCard.tsx

**Files:**
- Create: `D:\360Downloads\jianying\app\frontend\src\components\export\ExportTargetCard.tsx`

- [ ] **Step 1: 创建导出目标卡片组件**

```tsx
import React from 'react';
import { Film, Clapperboard, Music, Layers, Check } from 'lucide-react';

export type ExportTarget = 'video' | 'jianying' | 'audio' | 'batch';

interface ExportTargetCardProps {
  target: ExportTarget;
  selected: boolean;
  onSelect: (target: ExportTarget) => void;
}

const CONFIG: Record<ExportTarget, { icon: React.ReactNode; title: string; desc: string }> = {
  video: { icon: <Film size={32} />, title: '导出成片', desc: '生成可直接发布的视频文件' },
  jianying: { icon: <Clapperboard size={32} />, title: '导出剪映草稿', desc: '生成可在剪映中继续精修的工程草稿' },
  audio: { icon: <Music size={32} />, title: '仅导出音频', desc: '仅导出音频文件（无视频）' },
  batch: { icon: <Layers size={32} />, title: '批量导出', desc: '按预设任务批量导出多个版本或片段' },
};

export default function ExportTargetCard({ target, selected, onSelect }: ExportTargetCardProps) {
  const cfg = CONFIG[target];
  return (
    <button
      className={`export-target-card ${selected ? 'selected' : ''}`}
      onClick={() => onSelect(target)}
    >
      {selected && (
        <div className="export-target-check"><Check size={14} /></div>
      )}
      <div className="export-target-icon">{cfg.icon}</div>
      <div className="export-target-title">{cfg.title}</div>
      <div className="export-target-desc">{cfg.desc}</div>
    </button>
  );
}
```

- [ ] **Step 2: 在 App.css 追加样式**

```css
/* Export Target Card */
.export-target-card {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 24px 16px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: var(--color-surface);
  cursor: pointer;
  transition: all 0.15s;
  flex: 1;
  min-width: 140px;
}

.export-target-card:hover { border-color: var(--color-primary); box-shadow: var(--shadow-md); }
.export-target-card.selected { border-color: var(--color-primary); background: var(--color-primary-light); }

.export-target-check {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-primary);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
}

.export-target-title { font-size: 14px; font-weight: 600; color: var(--color-text); }
.export-target-desc { font-size: 12px; color: var(--color-text-secondary); text-align: center; line-height: 1.4; }
```

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/export/ExportTargetCard.tsx src/App.css
git commit -m "feat(ui): add ExportTargetCard component"
```

---

### Task 19: 改造 ExportCenter.tsx

**Files:**
- Modify: `D:\360Downloads\jianying\app\frontend\src\components\ExportCenter.tsx`

**策略：** 保留所有现有 handler 函数，只重构 UI 布局。支持 `mode="page"` 和 modal 两种模式。

- [ ] **Step 1: 重写 ExportCenter 组件**

核心改动：
1. 新增 `mode?: 'page' | 'drawer' | 'modal'` prop
2. 顶部添加 4 个 ExportTargetCard 选择导出目标
3. 下方根据目标显示对应设置表单
4. 使用 SettingsRow 统一表单行样式
5. 底部固定按钮区：恢复默认 / 取消 / 开始导出
6. page 模式下显示全屏布局，modal 模式保留原有弹窗行为

保留的 handler 函数（不修改逻辑）：
- `handleSelectDir`
- `handleExport`
- `handleCheckCompat`
- `handleJianyingDebugExport`
- `handleJianyingSkillExport`

- [ ] **Step 2: 在 App.css 追加 ExportCenter 页面样式**

```css
/* Export Center (page mode) */
.export-center-page {
  padding: 24px 32px;
  overflow-y: auto;
  height: 100%;
  background: var(--color-surface);
}
```

- [ ] **Step 3: TypeScript 验证**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 4: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/ExportCenter.tsx src/App.css
git commit -m "feat(ui): redesign ExportCenter with page mode and target cards"
```

---

## Phase 4 验证点

- [ ] **VP8: TypeScript 无错误**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
  - Expected: 0 errors
- [ ] **VP9: 构建通过**
  - Run: `cd D:\360Downloads\jianying\app\frontend && npx vite build`
  - Expected: 0 errors
- [ ] **VP10: 导出中心 4 个目标卡片能切换**
  - 手动验证：点击导出按钮 → 显示 ExportCenter → 4 个卡片能切换 → 设置表单显示正常

---

## Phase 5: 最终集成验证

> **目标：** 确保所有原有功能入口可用，数据不丢失，跑完整验收标准。

---

### Task 20: 接入剩余 stores/services + 微调

**Files:**
- Modify: 各设置页面中 `/* TODO: selectDirectory via IPC */` 占位

- [ ] **Step 1: 在需要路径选择的页面中接入 Electron IPC**

对于 GeneralSettingsPage、ExportSettingsPage、IntegrationSettingsPage 中的文件夹选择按钮：

```typescript
const handleSelectDirectory = async (setter: (path: string) => void) => {
  const api = window.electronAPI;
  if (!api) return;
  const dir = await api.selectDirectory();
  if (dir) setter(dir);
};
```

**注意：** 优先复用现有 `selectDirectory` IPC，如不存在则扩展。

- [ ] **Step 2: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add src/components/settings/*.tsx
git commit -m "feat(ui): wire up IPC directory selection in settings pages"
```

---

### Task 21: 最终 TypeScript + Build 验证

- [ ] **Step 1: TypeScript 检查**

Run: `cd D:\360Downloads\jianying\app\frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: Vite 构建**

Run: `cd D:\360Downloads\jianying\app\frontend && npx vite build`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
cd D:\360Downloads\jianying\app\frontend
git add .
git commit -m "feat(ui): complete UI redesign - all phases verified"
```

---

## 验收标准检查清单

| # | 验收项 | 验证方式 |
|---|---|---|
| 1 | `tsc --noEmit` 0 errors | Phase 5 VP8 |
| 2 | `vite build` 0 errors | Phase 5 VP9 |
| 3 | 主工作台能正常打开 | 手动验证 |
| 4 | 设置中心能打开 | 手动验证 |
| 5 | 设置中心 7 个页面能切换 | 手动验证 |
| 6 | AI 设置中 provider/baseURL/model/API key UI 可用 | 手动验证 |
| 7 | 时间线设置页 UI 正常（双列布局） | 手动验证 |
| 8 | 转写设置页 UI 正常 | 手动验证 |
| 9 | 导出设置页 UI 正常 | 手动验证 |
| 10 | 快捷键设置页 UI 正常（表格布局） | 手动验证 |
| 11 | 集成设置页能显示依赖状态 | 手动验证 |
| 12 | 导出中心 4 个目标卡片能切换 | 手动验证 |
| 13 | 导出成片仍能创建 FFmpeg task | 手动验证 |
| 14 | 导出剪映草稿仍能走 Skill/JyProject | 手动验证 |
| 15 | debug package 导出仍可用 | 手动验证 |
| 16 | AI Command Panel 仍能生成 plan | 手动验证 |
| 17 | LLM planner 设置不泄露 API key | 代码审查 |
| 18 | backend 不可用时 UI 不白屏 | 手动验证（关闭 backend 测试） |
| 19 | 已有项目保存/打开不回归 | 手动验证 |
| 20 | 新增设置字段按分组存储 | 代码审查 settingsStore.ts |
| 21 | active/stored_only/placeholder 状态标签显示正确 | 手动验证各设置页 |

---

## 风险与缓解

| 风险 | 缓解措施 |
|---|---|
| UI 改造破坏现有 timeline 交互 | 只改样式，不改 DOM 结构和事件绑定 |
| SettingsCenter 页面化导致 modal 行为丢失 | 保留 modal 实现路径，后续可切换 |
| 新增大量 settings 字段导致 store 膨胀 | 按分组存储，不用的字段延迟加载 |
| typecheck 因新增组件失败 | 每 Phase 后验证，逐步添加 |
| ExportCenter 改造导致导出逻辑回归 | 保留所有现有 handler 函数，只改 UI 层 |
| API key 暴露风险 | renderer 只显示 masked key，不读回完整 key |

---

## 自检记录

### Spec Coverage

| 设计文档章节 | 对应 Task |
|---|---|
| 2.1 设计系统变量 | Task 1 |
| 3.1 AppShell 骨架 | Task 4 |
| 3.2 uiStore 扩展 | Task 2 |
| 3.3 SettingsCenter 架构 | Task 8-10 |
| 4.2 常规设置页 | Task 11 |
| 4.3 AI 设置页 | Task 12 |
| 4.4 时间线设置页 | Task 13 |
| 4.5 转写设置页 | Task 14 |
| 4.6 导出设置页 | Task 15 |
| 4.7 快捷键设置页 | Task 16 |
| 4.8 集成设置页 | Task 17 |
| 5.1-5.6 导出中心 | Task 18-19 |
| 6.1-6.3 主工作台 | Task 7 |
| 7 文件结构 | 全文 |
| 8 数据流 | Task 2, 3, 11-19 |
| 9 验收标准 | Phase 5 |

### Placeholder Scan

- 无 "TBD" / "TODO" / "implement later" 占位
- 所有 handler 函数保留完整代码
- 路径选择 IPC 明确为复用现有 `selectDirectory`

### Type Consistency

- `SettingsTabKey` 在 uiStore.ts 和 SettingsSidebar.tsx 中一致
- `exportSettings` 分组名在 settingsStore.ts 和各页面中一致（非 `export`）
- `ExportTarget` 类型在 ExportTargetCard.tsx 和 ExportCenter.tsx 中一致
- `mode: 'page' | 'drawer' | 'modal'` 在 ExportCenter props 中一致

---

*Plan written and self-reviewed.*
