# AI Agent Tool Interface (MCP风格) 设计文档

> **目标:** 建立标准化的AI工具调用接口，使LLM能够安全、可控地操作应用程序。

## 架构

```
AI Agent (LLM)
  │ 自然语言理解 + Tool Call决策
  ▼
Agent Bridge API (agentBridge.ts)
  │ 解析Tool Call + 权限校验 + 限流 + 审计
  ▼
Tool Registry (toolRegistry.ts)
  ├─ Timeline Tools
  ├─ Media Tools
  ├─ Export Tools
  ├─ Project Tools
  ├─ Vision Tools (V2)
  └─ Audio Tools (V2)
  ▼
Application Core (existing stores/models)
```

## 核心概念

### Tool定义

```typescript
interface Tool {
  name: string;
  description: string;
  parameters: JSONSchema;
  category: 'safe' | 'normal' | 'dangerous';
  handler: (args: any, context: ToolContext) => Promise<ToolResult>;
}

interface ToolResult {
  success: boolean;
  data?: any;
  error?: string;
}

interface ToolContext {
  projectFile: AieditProjectFile | null;
  timeline: Timeline | null;
  settings: AISettings;
}
```

### 权限分级

| 级别 | 说明 | 示例 | 默认策略 |
|------|------|------|---------|
| `safe` | 只读操作，无副作用 | 获取时间线、查询素材信息 | 自动执行 |
| `normal` | 修改数据但可撤销 | 添加片段、调整顺序 | 用户确认 |
| `dangerous` | 破坏性操作或不可逆 | 删除素材、覆盖导出 | 二次确认 |

### 与现有命令系统的关系

**映射关系：**
- 现有的18个 `AiCommandType` → Tool Registry中的Tool
- 新增**信息获取类Tool**（safe级别）
- `llmPlannerProvider` → Agent Bridge的调用方
- `commandExecutor` → Tool Registry的底层实现

**迁移路径：**
1. V0: 创建Tool Registry，将现有命令包装为Tool
2. V1: LLM直接输出Tool Call JSON，替代现有的plan格式
3. V2: 支持多轮Tool Call（AI可以获取信息后再次决策）

## Tool清单 (V1)

### Timeline Tools (时间线操作)

| Tool | 级别 | 说明 | 对应现有命令 |
|------|------|------|------------|
| `timeline.getClips` | safe | 获取时间线所有片段 | 新增 |
| `timeline.getTracks` | safe | 获取轨道列表 | 新增 |
| `timeline.addClip` | normal | 添加片段到时间线 | create_clip_from_transcript |
| `timeline.deleteClips` | dangerous | 删除片段 | delete_clip |
| `timeline.trimClip` | normal | 裁剪片段 | trim_clip |
| `timeline.moveClip` | normal | 移动片段 | move_clip |
| `timeline.splitClip` | normal | 分割片段 | split_clip |
| `timeline.reorderClips` | normal | 重排片段 | reorder_clips |

### Media Tools (素材操作)

| Tool | 级别 | 说明 | 对应现有命令 |
|------|------|------|------------|
| `media.getList` | safe | 获取素材列表 | 新增 |
| `media.getInfo` | safe | 获取单个素材信息 | 新增 |
| `media.import` | normal | 导入素材 | 新增 |
| `media.remove` | dangerous | 删除素材 | 新增 |
| `media.transcribe` | normal | 转写素材 | generate_subtitles |

### Export Tools (导出操作)

| Tool | 级别 | 说明 | 对应现有命令 |
|------|------|------|------------|
| `export.jianyingDraft` | dangerous | 导出剪映草稿 | export_jianying_draft |
| `export.video` | dangerous | 导出MP4/MOV | export_final_video |
| `export.audio` | dangerous | 导出音频 | export_audio_only |

### Project Tools (项目操作)

| Tool | 级别 | 说明 |
|------|------|------|
| `project.getStatus` | safe | 获取项目状态 |
| `project.create` | normal | 创建新项目 |
| `project.save` | normal | 保存项目 |

### Smart Edit Tools (智能编辑)

| Tool | 级别 | 说明 | 对应现有命令 |
|------|------|------|------------|
| `smart.removeSilence` | normal | 移除静音段 | remove_silence |
| `smart.removeFillers` | normal | 移除语气词 | remove_filler_words |
| `smart.extractHighlights` | normal | 提取高光片段 | extract_highlights |
| `smart.compressDuration` | normal | 压缩时长 | compress_to_duration |

### Generate Tools (内容生成)

| Tool | 级别 | 说明 | 对应现有命令 |
|------|------|------|------------|
| `generate.title` | safe | 生成标题 | generate_title |
| `generate.coverCopy` | safe | 生成封面文案 | generate_cover_copy |
| `generate.subtitles` | normal | 生成字幕 | generate_subtitles |

## Agent Bridge API

### 接口定义

```typescript
class AgentBridge {
  // 注册Tool
  registerTool(tool: Tool): void;
  
  // 执行Tool Call
  async execute(toolCall: ToolCall): Promise<ToolResult>;
  
  // 批量执行（带确认流）
  async executeBatch(toolCalls: ToolCall[]): Promise<BatchResult>;
  
  // 获取所有可用Tool的schema（用于构建LLM system prompt）
  getToolSchemas(): ToolSchema[];
}
```

### LLM集成

**新的System Prompt格式：**

```
你是一个视频剪辑AI助手。你可以调用以下工具来操作剪辑软件：

可用工具：
1. timeline.getClips - 获取时间线片段列表
2. timeline.addClip - 添加片段
3. export.jianyingDraft - 导出剪映草稿
...

当你需要执行操作时，输出JSON格式的Tool Call：
{
  "tool": "timeline.addClip",
  "parameters": { ... }
}

你可以进行多轮Tool Call：先获取信息，分析后再执行操作。
```

### 安全中间层

```typescript
class SecurityMiddleware {
  // 权限检查
  checkPermission(tool: Tool, userConfirmation: ConfirmationMode): boolean;
  
  // 限流（防止AI在1秒内调用超过N次）
  rateLimit(toolName: string): boolean;
  
  // 审计日志
  log(toolCall: ToolCall, result: ToolResult): void;
  
  // 敏感操作二次确认
  requireDoubleConfirm(tool: Tool): boolean;
}
```

## 实现计划

### V0 (当前会话)
1. 创建Tool Registry核心框架
2. 将现有18个命令包装为Tool
3. 创建Agent Bridge API
4. 安全中间层基础实现
5. 与现有命令系统集成（向后兼容）

### V1 (后续会话)
1. LLM直接输出Tool Call格式
2. 多轮Tool Call支持
3. 信息获取类Tool实现
4. 更完善的安全策略

### V2 (长期)
1. Vision Tools（视频分析）
2. Audio Tools（音频分析）
3. 插件系统支持第三方Tool

## 不在V0范围
- 多轮对话状态机（保持现有单轮plan模式）
- Vision/Audio分析（需要额外模型）
- 插件系统（架构预留接口）
- 外部API调用（保持现有LLM调用方式）
