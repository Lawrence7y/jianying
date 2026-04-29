# 子项目C: 设置生效 设计文档

> **目标:** 将所有stored_only设置连接到实际行为，让用户配置真正影响程序运行。

## 决策记录

| 决策 | 选择 |
|------|------|
| 范围 | 全部stored_only设置都生效 |

## 第一部分：导出设置生效

### 当前stored_only的导出设置

| 设置 | settingsStore字段 | 生效位置 |
|------|------------------|---------|
| 帧率 | `export.frameRate` | FFmpeg `-r` 参数 |
| 视频码率 | `export.videoBitrate` | FFmpeg `-b:v` 参数 |
| 导出后打开文件夹 | `export.openFolderAfterExport` | 导出完成回调 |
| 覆盖同名文件 | `export.overwritePolicy` | 导出前文件检查 |
| 剪映草稿附加导出 | `export.attachJianyingDraft` | 视频导出后触发 |
| 导出目录 | `export.defaultOutputPath` | 默认outputPath |

### 实现方式

**exportService.ts 改动：**
```typescript
// compilePlan() 中读取设置
const settings = useSettingsStore.getState();
plan.fps = settings.export.frameRate || 30;
plan.bitrate = settings.export.videoBitrate || undefined;
plan.outputPath = plan.outputPath || settings.export.defaultOutputPath;
```

**ExportCenter.tsx 改动：**
```typescript
// 导出完成后
if (settings.export.openFolderAfterExport) {
  await window.electronAPI.shellOpenPath(outputDir);
}

// 附加剪映导出
if (settings.export.attachJianyingDraft) {
  await handleJianyingSkillExport();
}

// 覆盖策略
if (settings.export.overwritePolicy === 'reject' && fileExists) {
  outputPath = addSuffix(outputPath, '_1');
}
```

## 第二部分：AI设置生效

### 当前stored_only的AI设置

| 设置 | settingsStore字段 | 生效位置 |
|------|------------------|---------|
| 默认模型 | `ai.defaultModel` | LLM请求的model参数 |
| 自动粗剪 | `ai.autoRoughCut` | 媒体导入后自动触发 |
| 高光敏感度 | `ai.highlightSensitivity` | extract_highlights评分阈值 |
| 语气词移除级别 | `ai.fillerRemoval` | remove_filler_words的aggressiveness |
| 上下文记忆 | `ai.contextMemory` | 多轮对话的窗口大小 |
| 确认模式 | `ai.confirmationMode` | 计划确认流程 |

### 实现方式

**aiCommandStore.ts 改动：**
```typescript
// parseAndPlan 中读取上下文窗口
const settings = useSettingsStore.getState();
const contextWindowSize = settings.ai.contextMemory || 5;
const recentMessages = messages.slice(-contextWindowSize * 2);

// confirmPlan 中读取确认模式
const mode = settings.ai.confirmationMode;
if (mode === 'auto' && !currentPlan.requiresDoubleConfirm) {
  // 自动执行，跳过确认
  await executePlan();
} else if (mode === 'double') {
  // 所有命令都需要二次确认
  set({ requiresDoubleConfirm: true });
}
```

**llmPlannerProvider.ts 改动：**
```typescript
// 使用设置中的模型
const settings = useSettingsStore.getState();
const model = settings.ai.defaultModel || 'gpt-4o';
```

## 第三部分：集成路径设置生效

### 当前stored_only的集成设置

| 设置 | settingsStore字段 | 生效位置 |
|------|------------------|---------|
| FFmpeg路径 | `integration.ffmpegPath` | FFmpeg命令执行 |
| 剪映路径 | `integration.jianyingPath` | 自动打开JianYing |
| Python路径 | `integration.pythonEnvPath` | Python脚本执行 |
| LLM Base URL | `integration.llmBaseUrl` | LLM API请求 |
| LLM Model | `integration.llmModel` | LLM请求model参数 |
| 导出目录 | `integration.exportPath` | 默认导出位置 |

### 实现方式

**main.ts 改动：**
```typescript
// FFmpeg路径：从settings读取而非硬编码
const settings = readSettings();
const ffmpegPath = settings.integration.ffmpegPath || 'ffmpeg';

// JianYing路径
const jianyingPath = settings.integration.jianyingPath || defaultJianyingPath;

// Python路径
const pythonPath = settings.integration.pythonEnvPath || 'python';

// LLM配置
const baseUrl = settings.integration.llmBaseUrl || 'https://api.openai.com/v1';
const model = settings.integration.llmModel || 'gpt-4o';
```

**ffmpeg_service.py 改动：**
```python
def run_ffmpeg(ffmpeg_path: str, args: list):
    """使用配置的FFmpeg路径执行命令"""
    cmd = [ffmpeg_path] + args
    ...
```

## 需要修改的文件

| 文件 | 改动内容 |
|------|---------|
| `app/frontend/src/services/exportService.ts` | 读取frameRate, bitrate, outputPath |
| `app/frontend/src/components/ExportCenter.tsx` | 读取openFolder, overwritePolicy, attachJianying |
| `app/frontend/src/store/aiCommandStore.ts` | 读取contextMemory, confirmationMode |
| `app/core/command-system/llmPlannerProvider.ts` | 读取defaultModel |
| `app/frontend/electron/main.ts` | 读取ffmpegPath, jianyingPath, pythonPath, llmBaseUrl, llmModel |
| `app/backend/services/ffmpeg_service.py` | 接受ffmpegPath参数 |
| `app/frontend/src/store/settingsStore.ts` | 新增getter方法 |

## 不在范围内

- 设置UI实时预览效果
- 设置导入/导出
- 设置重置为默认值
- 设置变更历史
