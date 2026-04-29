# 多 Provider 通用视觉输入架构设计

日期: 2026-04-28

## 背景

当前 AI 指令链路分为两段：

- 规划上下文由 `app/frontend/src/store/aiCommandStore.ts` 组装。
- LLM prompt 由 `app/core/command-system/llmPromptBuilder.ts` 构建，并通过 Electron `llm:plan` 发送到兼容 OpenAI 的 `/chat/completions` 接口。

现状里，LLM 看到的只是一段文本上下文：

- 素材信息：`id / name / type / duration`
- 转写信息：总片段数、前几段文本预览、当前选中片段预览
- 时间线信息：clip 数量和总时长

当前链路不会把视频帧、原始音频、局部截图、关键画面或本地文件路径直接发送给模型。这样可以保持实现简单，但对“抖音风格”“舞蹈视频”“镜头节奏”“服装氛围”“场景感”这类强视觉意图的口语化指令，理解上限明显不足。

用户已确认：

- 现有文本模式不能作为视觉语义的充分替代。
- 需要增加“AI 看到上传视频素材”的能力。
- 架构目标不是只适配单一厂商，而是做成多 provider 可扩展的通用视觉输入架构。

## 目标

1. 让 AI 在 LLM 模式下真正获得上传视频素材的视觉语义，而不再只依赖素材名和时长。
2. 保持当前安全边界：视觉能力只增强“理解和规划”，不绕过现有的命令 schema、计划预览、用户确认和执行器。
3. 设计成多 provider 可扩展架构，第一版先接入 OpenAI vision，但不把产品绑死在 OpenAI 的消息格式上。
4. 在视觉能力失败、未配置或 provider 不支持时，自动退回现有文本规划链路，不阻塞已有功能。
5. 把视觉理解结果并入 `PlannerContext`，让现有 planner 与规则兜底都能继续复用。

## 非目标

本次不实现以下能力：

- 整段视频逐帧理解或视频流级时序推理
- 自动卡点、BGM 自动匹配、节拍检测、镜头评分器
- 直接让 planner 输出新命令类型或绕过现有执行器
- 所有 provider 首版同时接通视觉直连
- 把原始视频文件完整上传到模型侧

## 现状约束

### 已有能力

- Python backend 已有 `get_media_info()` 和 `extract_thumbnail()`，见 `app/backend/services/media_info_service.py`。
- backend 已暴露 `/api/media/thumbnail`，前端已有 `getThumbnail()` 调用封装，见 `app/frontend/src/services/backendClient.ts`。
- 当前全局运行时 LLM 配置已收敛到 `settings.llm`，并通过 `app/frontend/src/utils/llmSettings.ts` 做同步。
- Electron 主进程已承担 LLM 网络调用和 API Key 隔离。

### 当前缺口

- 没有多帧抽取接口，只有单缩略图接口。
- `PlannerContext.media` 目前只够做文本提示，不足以支撑视觉摘要请求。
- `llmPromptBuilder.ts` 没有视觉摘要段落。
- `preload.ts` / `main.ts` 没有“视觉摘要”专用 IPC。
- 没有视觉结果缓存层，重复输入会重复请求模型。

### Provider 现实边界

- OpenAI chat/vision 路径支持图像输入。
- 当前项目里已接的兼容 OpenAI provider 并不都支持图像输入；例如已有用户配置过的 MiniMax 兼容 chat 路径就不支持 image/audio 输入。

结论：不能把“直接把关键帧塞进同一个 planner provider”当作唯一实现。内部必须先做一层 provider 无关的视觉理解抽象。

## 方案决策

采用“关键帧视觉摘要层 + 现有 planner”的通用架构。

核心思路：

1. 本地先从每个视频素材抽取有限数量的关键帧。
2. 通过独立的视觉 provider 生成结构化视觉摘要。
3. 把视觉摘要写入 `PlannerContext.visualSummaries`。
4. 现有 `llmPromptBuilder` 继续只产出文本 prompt，但文本里会携带结构化视觉摘要。
5. 现有文本 planner、规则 planner、计划预览、执行器、撤销链路保持不变。

这样做的原因：

- 对外是“AI 看到了素材”。
- 对内不把规划链路绑死在某一个厂商的图像消息格式上。
- 即使未来切换到不支持图像输入的文本 provider，只要视觉摘要 provider 可用，规划链路依然成立。
- 即使未来新增支持直接多模态 planner 的 provider，也可以复用同一套关键帧与视觉摘要抽象。

## 架构总览

```mermaid
flowchart TD
  A["用户在 AI 面板输入口语化指令"] --> B["aiCommandStore.buildContext"]
  B --> C["挑选待分析视频素材"]
  C --> D["Electron visual:summarize IPC"]
  D --> E["backend /api/media/keyframes 抽帧"]
  E --> F["VisualSummaryProvider 生成结构化摘要"]
  F --> G["visualSummaries 写回 PlannerContext"]
  G --> H["llmPromptBuilder 拼接文本 prompt"]
  H --> I["Electron llm:plan"]
  I --> J["文本 LLM 生成安全命令计划"]
  J --> K["AiPlanPreview"]
  K --> L["用户确认后 commandExecutor 执行"]
```

## 详细设计

### 1. 数据模型

#### PlannerContext 扩展

在 `app/core/command-system/commandPlanner.ts` 扩展 `PlannerContext`：

- `media` 从仅有 `id/name/type/duration` 扩展为内部可用的最小素材描述：
  - `id`
  - `name`
  - `type`
  - `duration`
  - `path`
  - `fingerprint`
  - `width`
  - `height`
  - `fps`
- 新增 `visualSummaries?: VisualMediaSummary[]`

约束：

- `path` 只用于本地抽帧与 IPC 内部流转，不得进入最终 prompt 文本。
- prompt builder 只读取视觉摘要，不读取本地路径。

#### 新增视觉摘要类型

建议新增共享类型文件，例如：

- `app/core/command-system/visualTypes.ts`

建议结构：

```ts
export interface VisualMediaSummary {
  mediaId: string;
  mediaName: string;
  provider: string;
  model: string;
  summaryVersion: string;
  generatedAt: string;
  frameCount: number;
  sampledTimestamps: number[];
  sceneSummary: string;
  peopleSummary?: string;
  motionSummary?: string;
  styleSummary?: string;
  tags: string[];
  risks: string[];
}
```

第一版不追求高度结构化标签树，重点是让 planner 能可靠消费：

- 有什么人/主体
- 画面大致场景
- 动作和运动强度
- 适合什么短视频风格
- 有哪些不确定性

### 2. 关键帧抽取层

#### 后端接口

在 `app/backend/main.py` 增加新接口：

- `POST /api/media/keyframes`

建议请求结构：

```json
{
  "path": "D:/.../video.mp4",
  "timestamps": [0.8, 2.4, 4.1],
  "width": 512,
  "height": 288
}
```

建议响应结构：

```json
{
  "frames": [
    {
      "timestamp": 0.8,
      "mimeType": "image/jpeg",
      "base64": "..."
    }
  ]
}
```

实现方式：

- 复用 `media_info_service.py` 现有 `extract_thumbnail()` 思路。
- 新增 `extract_keyframes()`，按时间点批量抽帧。
- V1 直接返回 base64 JPEG，避免再引入临时文件服务。

#### 抽帧策略

V1 使用稳定、便宜、可解释的启发式采样：

- `duration <= 6s`：2 帧
- `6s < duration <= 20s`：4 帧
- `duration > 20s`：6 帧

默认采样比例：

- 10%
- 30%
- 50%
- 70%
- 85%
- 95%

约束：

- 总帧数有全局上限，默认不超过 24 帧/次规划。
- 当素材很多时，优先级为：
  - 当前激活素材
  - 当前选中文本关联素材
  - 其余视频素材按导入顺序补齐

### 3. 视觉 provider 抽象层

新增一个与文本 planner 分离的视觉能力接口，例如：

```ts
export interface VisualSummaryProvider {
  id: string;
  name: string;
  summarize(input: VisualSummaryInput): Promise<VisualMediaSummary[]>;
}
```

建议输入结构：

```ts
export interface VisualSummaryInput {
  userPrompt: string;
  media: Array<{
    id: string;
    name: string;
    duration?: number;
    frames: Array<{
      timestamp: number;
      mimeType: string;
      base64: string;
    }>;
  }>;
}
```

V1 实现顺序：

1. `openai-vision` provider
2. 其他支持图像输入的兼容 provider 后续接入

设计原则：

- provider 适配层负责把统一的 `frames[]` 转换成各家的消息格式。
- provider 适配层负责把返回结果规整为 `VisualMediaSummary[]`。
- 上层 planner 和 prompt builder 不知道 OpenAI 的 `image_url`、`input_image`、data URL 等细节。

### 4. 配置模型

运行时配置继续以 `settings.llm` 为唯一权威来源，不再把视觉配置塞回 `integration.*`。

建议在 `RuntimeLlmSettings` 上扩展：

- `visionEnabled: boolean`
- `visionProvider?: string`
- `visionBaseUrl?: string`
- `visionModel?: string`
- `visionMaxFramesPerMedia?: number`
- `visionFrameWidth?: number`
- `visionFrameHeight?: number`

默认策略：

- `visionEnabled = false`
- 如果开启视觉但未单独指定 `visionProvider / visionBaseUrl / visionModel`，默认跟随当前 `settings.llm.provider / baseUrl / model`
- API Key 继续复用当前 `settings.llm.apiKey`

这样做的原因：

- 大多数用户只想“把当前模型切到能看图的模型”。
- 但架构仍允许后续把“文本规划 provider”和“视觉摘要 provider”拆开。

### 5. Electron IPC 设计

新增新的主进程入口，而不是把视觉摘要逻辑塞进现有 `llm:plan`：

- `visual:summarize`

建议 preload 暴露：

```ts
summarizeMediaVision: (input: {
  userPrompt: string;
  media: Array<{
    id: string;
    name: string;
    path: string;
    duration?: number;
    fingerprint: string;
    width?: number;
    height?: number;
    fps?: number;
  }>;
}) => Promise<{
  summaries: VisualMediaSummary[];
  warnings: string[];
  usedCache: boolean;
}>
```

职责分配：

- renderer：
  - 组织 `PlannerContext`
  - 调用视觉摘要 IPC
  - 把视觉摘要写回 `PlannerContext`
  - 再调用现有 `planWithLLM`
- main：
  - 读取视觉/LLM 配置
  - 调 backend 抽帧接口
  - 调具体视觉 provider
  - 做缓存和错误降级

这样可以继续把 API Key 和外部网络调用保留在主进程。

### 6. Prompt 拼装

`app/core/command-system/llmPromptBuilder.ts` 新增“视觉摘要”段落。

示意：

```text
视觉摘要:
- media_01 | 舞者单人全身，室内镜前自拍，动作强度高，竖屏适配好，黑白运动装
- media_02 | 双人舞段，背景灯光闪烁，镜头晃动明显，节奏感强但构图不稳定
```

原则：

- 只发送摘要文本，不发送本地路径。
- 视觉摘要是辅助约束，不替代现有转写与时间线信息。
- prompt 中要明确提醒模型：
  - 视觉摘要来自关键帧采样，不代表全片逐帧理解
  - 当用户要求卡点/BGM/转场等超出当前执行能力的效果时，只能产出基础草案或说明限制

### 7. 缓存策略

V1 必须有缓存，否则同一素材每次输入 AI 指令都会重复烧钱。

建议缓存目录：

- 项目级：`project.cache.aiResultsPath/vision/`

建议缓存 key：

- `mediaFingerprint`
- `provider`
- `model`
- `frameTimestamps`
- `summaryVersion`

说明：

- 用户 prompt 不进入缓存 key。视觉摘要应描述素材本身，而不是每次请求语境。
- prompt 相关差异留给下游 planner 消费同一份视觉摘要。
- 如果素材文件 fingerprint 变化，缓存自动失效。

### 8. 失败与回退

#### 触发视觉摘要的前提

只有同时满足以下条件才启用：

- 当前是 LLM 模式
- 项目里存在视频素材
- `visionEnabled = true`
- 当前 provider 或指定视觉 provider 可用
- API Key 存在

#### 失败处理

以下场景不应阻塞 AI 规划：

- 抽帧失败
- backend 不可用
- 视觉 provider 请求失败
- provider 返回非结构化结果
- provider 明确不支持图像输入

降级行为：

- 记录 trace
- 给 AI 面板返回 warning
- 自动回退到纯文本 `PlannerContext`
- 继续走现有 `llm:plan` 或规则模式 fallback

### 9. UI / 交互

V1 不做大改版，只做必要提示：

- AI 面板在 LLM 模式下增加“视觉理解已开启/未开启”状态提示。
- 规划过程中增加一个短暂状态：`正在理解素材画面`
- 当本次计划使用了视觉摘要时，在计划卡片或 warnings 中显示：
  - `已参考素材关键帧`
- 当视觉理解失败并回退到文本模式时，显示：
  - `本次未能读取素材画面，已退回文本规划`

### 10. 安全与隐私

必须坚持以下边界：

- 默认只上传抽取后的关键帧，不上传完整视频文件。
- 本地素材绝对路径不得进入最终 prompt。
- API Key 继续只保留在设置和主进程。
- 视觉摘要缓存只保存摘要 JSON，不默认保存原始 base64 图像。
- 诊断导出不应默认打包关键帧图像，避免素材外泄。

## 实现边界

建议第一轮实现集中在以下文件或相邻新文件：

- `app/backend/main.py`
- `app/backend/services/media_info_service.py`
- `app/frontend/electron/preload.ts`
- `app/frontend/electron/main.ts`
- `app/frontend/src/store/aiCommandStore.ts`
- `app/core/command-system/commandPlanner.ts`
- `app/core/command-system/llmPromptBuilder.ts`
- 新增 `app/core/command-system/visualTypes.ts`
- 新增 `app/frontend/scripts/verify-ai-phase4.mjs` 的视觉回归
- 必要时新增一个主进程侧视觉 provider 适配文件

明确不改：

- `commandExecutor` 命令模型
- 现有计划预览确认机制
- 时间线模型和导出架构

## 测试设计

先写 RED，再实现。

### 自动验证

1. backend 抽帧接口验证
   - 请求多时间点时能返回多帧
   - 非视频或路径错误时返回稳定错误
2. 视觉配置门禁验证
   - 未开启视觉时不触发 `visual:summarize`
   - 无 API Key / provider 不支持时自动回退
3. prompt 内容验证
   - `visualSummaries` 被正确拼入 `llmPromptBuilder`
   - prompt 中不包含本地文件路径
4. 规划链路验证
   - 有视觉摘要时，LLM 输入包含视觉段落
   - 视觉摘要失败时仍会继续文本规划
5. 回归验证
   - `verify:ai-phase4`
   - `verify:preview-ux-phase5`
   - `build:renderer`
   - `build:electron`

### 手工验收

建议用真实用例验证：

1. 导入 2-4 个舞蹈视频素材
2. 切换到支持视觉输入的模型
3. 输入：`帮我把这几个素材剪辑为抖音风格的舞蹈视频`
4. 预期：
   - 不再只给出泛化文本回应
   - 计划摘要能体现对画面主体、运动强度、场景风格的理解
   - 仍然只生成当前系统支持的安全命令计划

## 分阶段落地建议

### V1

- 新增多帧抽取接口
- 新增 `visual:summarize` IPC
- 先接 OpenAI vision provider
- 视觉摘要写入 `PlannerContext`
- prompt 融合视觉摘要
- 完整回退和缓存

### V2

- 增加第二个视觉 provider 适配器
- 优化抽帧策略，减少冗余帧
- 支持 UI 显示“本次引用了哪些素材摘要”

### V3

- 评估是否允许“直接多模态 planner”作为可选路径
- 评估是否引入本地场景检测或动作标签抽取

## 自查结论

- 该方案满足“多 provider 通用视觉输入架构”的用户要求，但第一版不会为了追求炫技而把规划链路绑死在某一家模型接口上。
- 该方案最大化复用当前仓库已有的 backend、Electron API Key 隔离和 planner/preview/executor 安全边界。
- 该方案明确了失败回退、缓存、配置落点和测试边界，已经适合进入实现计划阶段。
