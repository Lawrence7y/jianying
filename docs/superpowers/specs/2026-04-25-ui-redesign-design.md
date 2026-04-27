# AI 剪辑工作台 UI 改造设计文档

> 日期：2026-04-25
> 版本：V0.6-UI-RC
> 状态：待实现

---

## 1. 项目背景与目标

### 1.1 背景

AI 剪辑工作台已完成 V0.1 ~ V0.6 核心功能：

- V0.1：导入、转写、文本选片、基础时间线、预览、FFmpeg 导出
- V0.2：Project File 持久化、真实预览、任务系统
- V0.3：依赖检测、真实转写 3 provider、导出稳定化、素材重定位、设置中心
- V0.3.1：RC 验证、portable 打包、ErrorBoundary、FirstLaunchWizard、诊断日志
- V0.4 / V0.4.1：剪映草稿导出，Skill/JyProject 通道已 GUI 验证
- V0.5 / V0.5.1：AI Command Panel、Plan Diff、Trace、Undo、失败回滚
- V0.6：真实 LLM Planner 接入，OpenAI-compatible，Electron main 代理 API key

### 1.2 本次目标

**在不改变核心业务能力的前提下，重构界面风格与页面布局。**

视觉关键词：黑白红主色、macOS 风格窗口顶栏、左侧垂直导航、大面积白色内容区、卡片式模块、圆角按钮、红色主操作按钮、浅灰分割线、中文界面。

---

## 2. 设计系统

### 2.1 色彩规范

```
主红色：          #E60012  (--color-primary)
主红色悬停：       #C2000F  (--color-primary-hover)
浅红选中背景：     #FDE8EA  (--color-primary-light)
深色顶栏：        #111318  (--color-topbar-bg)
文字主色：        #111111  (--color-text)
文字次色：        #666666  (--color-text-secondary)
边框色：          #E5E5E5  (--color-border)
背景色：          #F7F8FA  (--color-bg)
卡片白：          #FFFFFF  (--color-surface)
成功绿：          #20B15A  (--color-success)
警告橙：          #F5A623  (--color-warning)
```

### 2.2 组件规范

```
圆角：            8px / 12px / 16px
按钮高度：        36px / 40px
输入框高度：      36px
表单行高：        44px - 52px
边框：            1px solid #E5E5E5
阴影：            0 8px 30px rgba(0,0,0,0.08)
顶栏高度：        48px
左侧导航宽度：     220px (设置中心内部) / 200px (主工作台)
```

### 2.3 图标

使用 lucide-react 线性图标，黑色默认，红色选中。

---

## 3. 总体架构

### 3.1 AppShell 骨架（新增）

```
AppShell
├── TopBar (macOS 黑色顶栏)
│   ├── 应用名 "AI 剪辑工作台"
│   ├── [设置] 按钮 → setCurrentView('settings')
│   ├── [导出] 按钮 → setCurrentView('export')
│   └── [菜单] 按钮（占位）
└── MainContent (flex: 1)
    ├── currentView === 'workspace'
    │   └── MainWorkspace (改造后的主工作台)
    ├── currentView === 'settings'
    │   └── SettingsCenter (页面化设置中心)
    └── currentView === 'export'
        └── ExportCenter mode="page" (页面化导出中心)
```

### 3.2 uiStore 扩展

```typescript
interface UIState {
  // 新增
  currentView: 'workspace' | 'settings' | 'export';
  settingsTab: SettingsTabKey;
  
  // 保留（兼容）
  showSettings: boolean;
  showExport: boolean;
  
  // 方法
  setCurrentView: (view: UIState['currentView']) => void;
  setSettingsTab: (tab: SettingsTabKey) => void;
  
  // 兼容封装
  toggleSettings: () => void;  // setCurrentView('settings') / 'workspace'
  toggleExport: () => void;    // setCurrentView('export') / 'workspace'
}
```

### 3.3 SettingsCenter 架构（页面化）

```
SettingsCenter (全屏页面)
├── SettingsSidebar (左侧固定导航 220px)
│   └── 7 个 tab: 常规 / AI / 时间线 / 转写 / 导出 / 快捷键 / 集成
└── SettingsContent (右侧滚动内容区)
    ├── GeneralSettingsPage
    ├── AiSettingsPage
    ├── TimelineSettingsPage
    ├── TranscriptionSettingsPage
    ├── ExportSettingsPage
    ├── ShortcutSettingsPage
    └── IntegrationSettingsPage
```

每个页面底部固定按钮区：
- `[恢复默认]` — 只恢复当前 tab
- `[取消]` — 放弃当前 tab 未保存修改
- `[保存设置]` — 保存当前 tab 到 global settings.json

**统一保存行为**：不要每个页面各自实现保存逻辑，由 `SettingsCenter` 统一协调。

---

## 4. 设置中心详细设计

### 4.1 约束声明

**约束 1：新增设置字段分组存储**

不要把所有字段平铺到 `settingsStore` 顶层，按页面分组：

```typescript
interface SettingsStoreState {
  // 现有字段保留
  provider: TranscriptionProvider;
  whisperServiceUrl: string;
  modelSize: string;
  pythonPath: string;
  cachePath: string;
  cacheMaxSizeGB: number;
  defaultFormat: 'mp4' | 'mov' | 'mp3' | 'wav';
  defaultPreset: '720p' | '1080p' | 'source';
  defaultCodec: 'h264' | 'h265' | 'copy';
  defaultExportPath: string;
  audioBitrate: string;
  audioSampleRate: string;
  dependencyChecks: DependencyCheckResult[];
  lastDependencyCheckAt: string | null;
  
  // 新增分组
  general: GeneralSettings;
  ai: AISettings;
  timeline: TimelineSettings;
  transcription: TranscriptionSettings;
  exportSettings: ExportSettings;  // 注意与现有 defaultFormat 等字段的关系
  shortcuts: ShortcutSettings;
  integration: IntegrationSettings;
}
```

**约束 2：区分 active / stored_only / placeholder**

| 字段 | 状态 | 说明 |
|---|---|---|
| 转写 provider | active | 已接入运行逻辑 |
| 缓存路径 | active | 已接入运行逻辑 |
| AI 自动粗剪 | stored_only | 只保存偏好，UI 显示"保存偏好"标签 |
| 主题模式 | placeholder | 纯占位，UI 显示"即将支持"标签 |

UI 用小标签显示状态，帮助用户理解哪些设置已生效。

**约束 3：AI 设置页继承 V0.6 的 LLM 设置**

- 新的 `AiSettingsPage` 替换现有 `SettingsCenter` [AI] 标签内容
- 不新增第二套 LLM 配置源
- 仍使用 global settings 中的 `llm` 字段
- API key 继续只由 Electron main 处理，不进入 Project File / 诊断日志 / renderer state

**约束 4：集成设置页复用现有 dependencyChecks**

- 不重写 dependencyChecker
- 不要求 backend 可用
- 不破坏 degraded mode
- 一键安装按钮当前只做检测 / 占位 / 打开说明，不实际安装依赖

**约束 5：统一保存行为**

- 恢复默认：只恢复当前 tab
- 取消：放弃当前 tab 未保存修改
- 保存设置：保存当前 tab 到 global settings.json
- 由 `SettingsCenter` 统一协调，不要每个页面各自实现

**约束 6：路径选择统一走 Electron IPC**

- 所有文件夹 / 文件路径选择都通过 main process dialog
- 不在 renderer 里直接处理本地文件系统
- 优先复用现有 `selectDirectory` / `selectFile` 等 IPC，不足时扩展

### 4.2 常规设置页 (GeneralSettingsPage)

行布局，每行左侧 label (160px)，右侧控件。

字段列表：

| 字段 | 控件 | 状态 | store 路径 |
|---|---|---|---|
| 自动保存 | Toggle + select | stored_only | `general.autoSave`, `general.autoSaveIntervalMin` |
| 项目缓存位置 | Input + folder btn | active | `cachePath`（兼容现有） |
| 语言 | Select | placeholder | `general.language` |
| 主题模式 | Segmented control | placeholder | `general.theme` |
| 启动时恢复上次项目 | Toggle | placeholder | `general.restoreLastProject` |
| 最近项目数量 | Select | stored_only | `general.recentProjectCount` |
| 默认项目保存位置 | Input + folder btn | stored_only | `general.defaultProjectPath` |
| 崩溃恢复 | Toggle | placeholder | `general.crashRecovery` |
| 日志级别 | Select | stored_only | `general.logLevel` |
| UI 缩放 | Select | placeholder | `general.uiScale` |
| 启用过程文件生成 | Toggle | stored_only | `general.processFileEnabled` |
| 过程文件保存位置 | Select + Input | stored_only | `general.processFilePath` |
| 自动清理策略 | Select | stored_only | `general.cleanupPolicy` |
| 缓存容量上限 | Select | active | `cacheMaxSizeGB`（兼容现有） |

### 4.3 AI 设置页 (AiSettingsPage)

分两个区块：**AI 功能设置** + **模型来源**。

**AI 功能设置：**

| 字段 | 控件 | 状态 | store 路径 |
|---|---|---|---|
| 默认模型 | Select | stored_only | `ai.defaultModel` |
| 自动粗剪 | Toggle | stored_only | `ai.autoRoughCut` |
| 高光识别灵敏度 | Slider | stored_only | `ai.highlightSensitivity` |
| 废话/停顿删除 | Select | stored_only | `ai.fillerRemoval` |
| 摘要长度偏好 | Select | stored_only | `ai.summaryLength` |
| 文本选片模式 | Select | stored_only | `ai.textSelectionMode` |
| 标题生成 | Toggle | stored_only | `ai.titleGeneration` |
| 封面文案生成 | Toggle | stored_only | `ai.coverGeneration` |
| 多轮对话上下文记忆 | Toggle | stored_only | `ai.contextMemory` |
| AI 结果确认模式 | Select | stored_only | `ai.confirmationMode` |

**模型来源：**

| 字段 | 控件 | 状态 | store 路径 | 备注 |
|---|---|---|---|---|
| 模型类型 | Radio group | active | 复用现有 `useLLM` | 云端模型 / 本地模型 |
| 提供商 | Select | active | 复用现有 `llm.provider` | 与现有 provider 列表对齐 |
| 请求地址/Base URL | Input | active | 复用现有 `llm.baseUrl` | |
| 模型名称 | Input | active | 复用现有 `llm.model` | |
| API Key | Password Input | active | 仅通过 IPC 更新 main 侧 settings | **renderer 只显示 `hasApiKey` / masked key；用户重新输入时才通过 IPC 更新 main 侧 settings；不允许把完整 API key 读回 renderer 表单** |
| 检测连接 | Button | active | 现有 `testLLMConnection` | |

### 4.4 时间线设置页 (TimelineSettingsPage)

**双列布局**，左列 8 项，右列 8 项。

所有字段状态：`stored_only`（先保存偏好，不破坏现有 timeline store）。

### 4.5 转写设置页 (TranscriptionSettingsPage)

单列表，与现有转写 provider 设置兼容。

关键字段：

| 字段 | 控件 | 状态 | store 路径 | 备注 |
|---|---|---|---|---|
| 识别模型 | Select | active | `modelSize`（兼容现有） | 与 provider 联动 |
| 语言识别 | Select + 按钮组 | stored_only | `transcription.language` | |
| 词级时间戳 | Toggle | stored_only | `transcription.wordTimestamp` | |
| 句级时间戳 | Toggle | stored_only | `transcription.sentenceTimestamp` | |
| 说话人分离 | Toggle | stored_only | `transcription.speakerDiarization` | |
| 标点恢复 | Toggle | stored_only | `transcription.punctuationRestore` | |
| 口语修正 | Toggle | stored_only | `transcription.oralCorrection` | |
| 字幕最大行数 | Select | stored_only | `transcription.subtitleMaxLines` | |
| 单行最大字数 | Select | stored_only | `transcription.subtitleMaxChars` | |
| 术语热词表 | Input + folder btn | stored_only | `transcription.glossaryPath` | |
| 噪声抑制 | Toggle | stored_only | `transcription.noiseSuppression` | |
| VAD 静音阈值 | Slider | stored_only | `transcription.vadThreshold` | |
| 自动生成字幕样式 | Radio group | stored_only | `transcription.subtitleStyle` | |

**兼容性**：保留现有 mock / local-faster-whisper / remote-whisper-api 三 provider，设置页仅保存偏好。

### 4.6 导出设置页 (ExportSettingsPage)

与现有 `ExportCenter` / `exportService` / `settingsStore` 对齐。

| 字段 | 控件 | 状态 | store 路径 | 备注 |
|---|---|---|---|---|
| 默认导出格式 | Select | active | `defaultFormat`（兼容现有） | |
| 默认分辨率 | Select | active | `defaultPreset`（兼容现有） | |
| 帧率 | Select | stored_only | `export.frameRate` | |
| 编码 | Select | active | `defaultCodec`（兼容现有） | |
| 视频码率 | Select | stored_only | `export.videoBitrate` | |
| 音频采样率 | Select | active | `audioSampleRate`（兼容现有） | |
| 音频码率 | Select | active | `audioBitrate`（兼容现有） | |
| 导出后打开文件夹 | Toggle | stored_only | `export.openFolderAfterExport` | |
| 导出完成提示 | Toggle | stored_only | `export.notifyOnComplete` | |
| 加入队列默认开启 | Toggle | stored_only | `export.autoQueueExport` | |
| 覆盖同名文件 | Select | stored_only | `export.overwritePolicy` | |
| 默认导出路径 | Input + folder btn | active | `defaultExportPath`（兼容现有） | |
| 剪映草稿附加导出 | Toggle | stored_only | `export.attachJianyingDraft` | |
| CLI/Skill 工程包导出 | Toggle | stored_only | `export.attachCliSkill` | |
| 后台导出策略 | Select | stored_only | `export.backgroundExportPolicy` | |

### 4.7 快捷键设置页 (ShortcutSettingsPage)

表格布局，分组显示。

状态：全部 `placeholder`（先保存到 `shortcuts` 分组，冲突检测后续实现）。

### 4.8 集成设置页 (IntegrationSettingsPage)

分三个区块：

1. **一键安装与配置**：依赖状态表格（复用 `dependencyChecks`）
2. **路径设置**：FFmpeg / 剪映 / CLI / Python / Whisper / 模型目录 / 插件目录
3. **网络代理设置**：代理模式 / HTTP / HTTPS / 不代理地址
4. **连接状态**：状态 pill 行

状态：
- 依赖检测表格：`active`（复用现有）
- 路径设置：`stored_only`（保存到 `integration` 分组）
- 代理设置：`placeholder`
- 一键安装按钮：`placeholder`（只做检测/说明，不实际安装）

---

## 5. 导出中心设计

### 5.1 架构

```typescript
interface ExportCenterProps {
  mode: 'page' | 'drawer' | 'modal';  // 当前实现 'page'，后续可扩展
}
```

### 5.2 页面结构

顶部目标卡片（4 选 1）：
- 导出成片（MP4/MOV）— 默认选中
- 导出剪映草稿
- 仅导出音频（MP3/WAV）
- 批量导出

选中卡片：红色边框 + 右上角红色 check。

### 5.3 导出成片设置

与现有 `ExportCenter` 逻辑对齐，字段同导出设置页。

### 5.4 同步附加输出

- 剪映草稿导出：Toggle
- CLI/Skill 导出：Toggle

### 5.5 底部按钮

`[恢复默认]` `[取消]` `[开始导出]`

### 5.6 兼容性

- 继续调用现有 `exportService`
- 保留 MP4 / MP3 / WAV
- 保留 Skill/JyProject
- 保留 debug package
- 不能让 UI 重构导致导出逻辑回归

---

## 6. 主工作台布局调整

### 6.1 当前结构

```
MainWorkspace
├── TopBar (移除，由 AppShell 提供)
├── workspace-grid
│   ├── workspace-left (MediaPanel + TextPanel)
│   ├── workspace-center (PreviewPanel + TimelinePanel)
│   └── workspace-right (AIChatPanel)
├── SettingsCenter (移除，由 AppShell 路由)
├── ExportCenter (移除，由 AppShell 路由)
└── AiPlanPreview
```

### 6.2 调整后结构

```
MainWorkspace (嵌入 AppShell 主内容区)
├── workspace-grid
│   ├── workspace-left (MediaPanel + TextPanel)
│   ├── workspace-center (PreviewPanel + TimelinePanel)
│   └── workspace-right (AIChatPanel)
└── AiPlanPreview
```

### 6.3 样式调整

- 背景色改为 `#F7F8FA`
- Panel 背景改为 `#FFFFFF`
- Panel 阴影改为 `0 8px 30px rgba(0,0,0,0.08)`
- 边框改为 `1px solid #E5E5E5`
- 圆角统一为 `8px` 或 `12px`
- 保留现有数据绑定和交互逻辑

---

## 7. 文件结构

```
frontend/src/
├── components/
│   ├── layout/
│   │   ├── AppShell.tsx          # 新增：全局骨架
│   │   ├── TopBar.tsx            # 改造：macOS 黑色顶栏
│   │   └── SidebarNav.tsx        # 新增：通用侧边导航组件
│   ├── settings/
│   │   ├── SettingsCenter.tsx    # 改造：页面化设置中心
│   │   ├── SettingsSidebar.tsx   # 新增：设置中心左侧导航
│   │   ├── SettingsPageLayout.tsx # 新增：通用设置页面布局（行布局+底部按钮）
│   │   ├── GeneralSettingsPage.tsx
│   │   ├── AiSettingsPage.tsx
│   │   ├── TimelineSettingsPage.tsx
│   │   ├── TranscriptionSettingsPage.tsx
│   │   ├── ExportSettingsPage.tsx
│   │   ├── ShortcutSettingsPage.tsx
│   │   └── IntegrationSettingsPage.tsx
│   ├── export/
│   │   ├── ExportCenter.tsx      # 改造：支持 mode="page"
│   │   └── ExportTargetCard.tsx  # 新增：导出目标卡片
│   ├── AIChatPanel.tsx           # 保留逻辑，微调样式
│   ├── MediaPanel.tsx            # 保留逻辑，微调样式
│   ├── PreviewPanel.tsx          # 保留逻辑，微调样式
│   ├── TextPanel.tsx             # 保留逻辑，微调样式
│   ├── TimelinePanel.tsx         # 保留逻辑，微调样式
│   ├── AiPlanPreview.tsx         # 保留
│   ├── DependencyPanel.tsx       # 保留，被 IntegrationSettingsPage 引用
│   └── ... (其他保留)
├── pages/
│   └── MainWorkspace.tsx         # 改造：先确认真实路径，原地改造，移除 TopBar，调整样式
├── store/
│   ├── uiStore.ts                # 扩展：currentView, settingsTab 等
│   └── settingsStore.ts          # 扩展：新增分组字段
├── App.tsx                       # 改造：使用 AppShell
└── App.css                       # 改造：更新设计系统变量
```

---

## 8. 数据流

### 8.1 设置加载流程

```
App 启动
  → electronAPI.loadSettings()
  → 填充 settingsStore（保留现有字段 + 新增分组字段）
  → SettingsCenter 读取 settingsStore 渲染
  → 用户修改 → 暂存到组件 local state
  → 点击"保存设置" → settingsStore.saveGlobalSettings() / electronAPI.saveSettings()
```

### 8.2 视图切换流程

```
用户点击顶栏 [设置] 按钮
  → uiStore.setCurrentView('settings')
  → AppShell 渲染 SettingsCenter
  → 用户点击"取消"或顶栏返回
  → uiStore.setCurrentView('workspace')
  → AppShell 渲染 MainWorkspace
```

### 8.3 API Key 安全流程（不变）

```
AiSettingsPage 输入 API Key
  → 仅保存在 global settings（通过 IPC）
  → 不进入 projectFile
  → 不写入诊断日志
  → renderer state 不持久化 API key
  → LLM 请求通过 Electron main 代理
```

---

## 9. 验收标准

必须满足：

1. `tsc --noEmit` 0 errors
2. `vite build` 0 errors
3. 主工作台能正常打开
4. 设置中心能打开（7 个页面能切换）
5. AI 设置中 provider/baseURL/model/API key UI 可用
6. 时间线设置页 UI 正常（双列布局）
7. 转写设置页 UI 正常
8. 导出设置页 UI 正常
9. 快捷键设置页 UI 正常（表格布局）
10. 集成设置页能显示依赖状态（复用现有 dependencyChecks）
11. 导出中心 4 个目标卡片能切换
12. 导出成片仍能创建 FFmpeg task
13. 导出剪映草稿仍能走 Skill/JyProject
14. debug package 导出仍可用
15. AI Command Panel 仍能生成 plan
16. LLM planner 设置不泄露 API key
17. backend 不可用时 UI 不白屏
18. 已有项目保存/打开不回归
19. 新增设置字段按分组存储（general/ai/timeline/transcription/export/shortcuts/integration）
20. active/stored_only/placeholder 状态标签显示正确

---

## 10. 实施顺序

```
1. 更新 App.css 设计系统变量
2. 扩展 uiStore（currentView, settingsTab, 兼容 toggle 方法）
3. 扩展 settingsStore（新增分组字段）
4. 新建 layout/AppShell.tsx + layout/TopBar.tsx
5. 改造 App.tsx 使用 AppShell
6. 确认 MainWorkspace.tsx 真实路径后原地改造（移除 TopBar，调整样式）
7. 新建 settings/SettingsPageLayout.tsx（通用行布局）
8. 新建 settings/SettingsSidebar.tsx
9. 改造 SettingsCenter.tsx（页面化）
10. 逐个实现 7 个设置页面 UI
11. 新建 export/ExportTargetCard.tsx
12. 改造 ExportCenter.tsx（mode="page" + 卡片式）
13. 接入现有 stores / services / dependencyChecker
14. 确保所有原功能入口仍可用
15. 跑 typecheck 和 build
16. 手动验证验收标准
```

---

## 11. 风险与缓解

| 风险 | 缓解措施 |
|---|---|
| UI 改造破坏现有 timeline 交互 | 只改样式，不改 DOM 结构和事件绑定 |
| SettingsCenter 页面化导致 modal 行为丢失 | 保留 modal 实现路径，后续可切换 |
| 新增大量 settings 字段导致 store 膨胀 | 按分组存储，不用的字段延迟加载 |
| typecheck 因新增组件失败 | 逐步添加，每步验证 |
| ExportCenter 改造导致导出逻辑回归 | 保留所有现有 handler 函数，只改 UI 层 |
| API key 暴露风险 | 严格遵守约束 3，不修改现有安全流程 |

---

*文档结束*
