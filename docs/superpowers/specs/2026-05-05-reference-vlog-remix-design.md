# 参考成片驱动的 Vlog 同题材复刻设计

日期: 2026-05-05

## 背景

当前仓库已经有一条以 `visualSummaries + candidateSegments + create_clips_from_ranges` 为核心的粗剪链路，但它更偏“根据用户指令直接粗剪”，不具备下面这类能力：

- 用户上传 1 个已经剪好的参考成片
- 再上传一批自己的原素材
- AI 先分析参考成片是怎么剪出来的
- 再从用户原素材里复刻出一个相似草稿

这不是当前 `dance rough-cut` 的直接扩展，而是一条新的能力线：`Reference Video -> Reference Blueprint -> Source Matching -> Draft Recreation`。

用户已明确，这条能力的第一子项目不是泛化到所有视频类型，而是先聚焦：

- `vlog / 探店 / 日常记录`
- 参考视频与原素材通常是同题材、同类内容
- 目标不是总时长完全一致，而是优先复刻叙事阶段顺序、节奏和镜头语言

## 目标

1. 支持用户上传 1 个参考成片和一批原素材，对参考成片进行结构化分析。
2. 将参考成片提炼为一份可复用的 `Reference Blueprint`，而不是只保存成一段非结构化描述。
3. 从原素材中建立可匹配候选池，并按阶段、镜头角色、节奏和安全性进行标注。
4. 先给出“参考分析 + 素材匹配 + 复刻缺口”的确认结果，再生成可预览草稿。
5. 第一版同时学习并尽量复刻：
   - 节奏和镜头时长
   - 成片结构
   - 画面类型分布
   - 转场、字幕、变速、BGM 卡点
6. 对无法复刻到位的段落必须明确标注，而不是隐藏失败。
7. 最终草稿仍然落到现有安全命令系统和预览确认链路内，不新增绕过确认的一键成片捷径。

## 非目标

第一版明确不承诺以下能力：

- 跨题材参考迁移
- 任意类型视频同时达到高质量复刻
- 跳过分析确认页直接一键生成最终成片
- 自动复刻参考视频中的原始字幕文本、原音乐素材、原特效资产
- 像素级或逐帧级“几乎一模一样”复刻
- 没有相似素材时仍强行伪造不存在的叙事阶段

## 用户确认的产品边界

### 任务边界

- 参考视频与原素材不是同一批素材，AI 学的是参考成片的剪辑方式。
- 第一优先不是单点模仿，而是同时学习：
  - 节奏和镜头时长
  - 成片结构
  - 画面类型分布
- 当原素材中缺少足够相似的镜头时：
  - AI 仍应尽量生成最接近的草稿
  - 但必须明确标出无法复刻的位置

### 音频与时长边界

- 参考视频的音频/BGM：
  - 能学最好
  - 没有音频也必须能正常工作
- 第一版不强求总时长一致：
  - 优先复刻结构和节奏

### 复刻层级边界

用户要求第一版尽量学习全部关键层级：

- 镜头选择
- 时长节奏
- 叙事结构
- 转场
- 字幕
- 变速
- BGM 卡点

但对参考视频中的 `BGM / 字幕 / 转场素材` 本身，边界是：

- 有就尽量复用
- 没有就以风格化占位和说明代替

### 第一子项目边界

第一子项目锁定为：

- `vlog / 探店 / 日常记录`

其前提和优先级是：

- 参考视频与原素材通常是同题材、同类内容
- 同时支持多个分散素材片段和较长连续素材
- 叙事阶段顺序优先，同时尽量复刻镜头语言和节奏
- 文案/口播/字幕的文字风格尽量模仿，但内容必须基于用户自己的素材重写
- 默认采用“两步确认”：
  - 先看分析与匹配结果
  - 再生成草稿

## 方案选择

采用 `结构优先的参考复刻引擎`，而不是：

- 单纯模仿参考视频的时间轴节奏
- 或只提炼一个抽象“剪辑配方”

原因：

- 用户明确要求“叙事阶段顺序优先”，这要求先理解参考视频的结构，而不是只学镜头时长。
- `vlog / 探店 / 日常记录` 天然存在阶段性叙事，例如：
  - 开场钩子
  - 到店 / 入场
  - 环境镜头
  - 核心体验
  - 总结收尾
- 仅做时长模仿会导致“节奏像，但内容顺序不像”。
- 仅做 recipe 抽象会让“像这条参考视频本身”的感觉明显变弱。

因此第一版应先把参考成片结构化，再用结构去驱动原素材复刻。

## 整体架构

```mermaid
flowchart TD
  A["上传参考成片"] --> B["Reference Blueprint 分析"]
  C["上传原素材"] --> D["Source Candidate Pool 构建"]
  B --> E["Reference Match Planner"]
  D --> E
  E --> F["Gap Reporter"]
  E --> G["分析确认页"]
  F --> G
  G --> H["用户确认"]
  H --> I["草稿规划"]
  I --> J["create_clips_from_ranges + metadata"]
  J --> K["AiPlanPreview / 执行确认"]
```

这条链路与当前 `dance rough-cut` 的关系是：

- 参考复刻功能复用已有的底座：
  - `scene-detect`
  - `keyframes`
  - `visualSummaries`
  - transcript / subtitle / beat detection 能力
- 但新增一个新的中间层：
  - `Reference Blueprint`
  - `Source Candidate Roles`
  - `Match Planner`
  - `Gap Reporter`

## 核心数据模型

### 1. Reference Blueprint

建议新增一组专用类型，例如：

- `app/core/reference-remix/referenceBlueprintTypes.ts`

核心结构：

```ts
export interface ReferenceNarrativeStage {
  id: string;
  label: string;
  order: number;
  startRatio: number;
  endRatio: number;
  durationRatio: number;
  purpose: 'hook' | 'arrival' | 'environment' | 'core_experience' | 'reaction' | 'summary' | 'other';
  required: boolean;
  preferredShotTypes: string[];
  subtitleStyleHints: string[];
  transitionHints: string[];
  speedHints: string[];
  bgmRole?: 'hook' | 'build' | 'highlight' | 'cooldown';
}

export interface ReferenceRhythmProfile {
  averageShotDuration: number;
  shotDurationBuckets: Array<{ label: string; ratio: number }>;
  cutDensityByStage: Record<string, number>;
  speedChangeMoments: Array<{ stageId: string; startRatio: number; endRatio: number; mode: 'slow' | 'fast' }>;
  beatCutMoments: Array<{ stageId: string; startRatio: number; endRatio: number; confidence: number }>;
}

export interface ReferenceStyleProfile {
  shotTypeDistribution: Record<string, number>;
  subtitleTimingPattern: string[];
  transitionPattern: string[];
  bgmDependence: 'none' | 'light' | 'medium' | 'strong';
}

export interface ReferenceBlueprint {
  referenceMediaId: string;
  contentType: 'vlog' | 'shop_visit' | 'daily_record';
  narrativeStages: ReferenceNarrativeStage[];
  rhythm: ReferenceRhythmProfile;
  style: ReferenceStyleProfile;
  overallSummary: string;
}
```

这层只回答一个问题：

`这条参考视频是怎么被剪出来的？`

### 2. Source Candidate Pool

建议在现有候选片段体系上再增加一层描述，而不是继续只做 `dance candidate`：

```ts
export interface SourceCandidateDescriptor {
  candidateId: string;
  roleTags: string[];
  stageFitTags: string[];
  shotTags: string[];
  rhythmTags: string[];
  transcriptFacts: string[];
  visualFacts: string[];
  safetyScore: number;
  reuseConfidence: number;
}
```

这里的关键不只是“安全性高不高”，而是：

- 这段更像开场钩子还是总结段
- 更像人物讲述、环境 B-roll 还是核心展示
- 是否适合快切、慢切、字幕点、转场点

### 3. Match Result And Gap Report

```ts
export interface ReferenceStageMatch {
  stageId: string;
  matchedCandidateIds: string[];
  coverageScore: number;
  reasoning: string[];
}

export interface RecreationGap {
  type: 'stage_missing' | 'shot_mismatch' | 'audio_missing' | 'text_weak' | 'style_partial';
  stageId?: string;
  severity: 'low' | 'medium' | 'high';
  message: string;
  fallbackStrategy: string;
}

export interface ReferenceRecreationReport {
  blueprint: ReferenceBlueprint;
  stageMatches: ReferenceStageMatch[];
  gaps: RecreationGap[];
  overallSimilarityEstimate: {
    structure: number;
    rhythm: number;
    shotLanguage: number;
    packaging: number;
  };
}
```

## 模块拆分

### 1. 参考成片分析模块

建议新增：

- `app/core/reference-remix/referenceBlueprintTypes.ts`
- `app/core/reference-remix/referenceBlueprintBuilder.ts`

职责：

- 读取参考成片的视觉、音频、字幕/转写、分镜信息
- 输出 `ReferenceBlueprint`

### 2. 原素材候选理解模块

复用：

- `candidateSegmentGenerator.ts`
- `scene-detect`
- `visualSummaries`

新增或泛化：

- `app/core/reference-remix/sourceCandidateDescriptorBuilder.ts`

职责：

- 给候选片段增加阶段/镜头/节奏角色标注
- 构建 `Source Candidate Pool`

### 3. 匹配与复刻规划模块

建议新增：

- `app/core/reference-remix/referenceMatchPlanner.ts`
- `app/core/reference-remix/referenceGapReporter.ts`

职责：

- 用参考蓝图去匹配原素材候选池
- 先保证叙事阶段顺序
- 再在每个阶段里寻找最像的镜头与节奏
- 输出匹配结果和复刻缺口

### 4. 草稿生成与现有命令系统衔接模块

第一版不绕开现有安全链路：

- 真实的片段选择和排序继续落成 `create_clips_from_ranges`
- 转场 / 字幕 / 变速 / BGM 如果现有命令能稳定执行，则真实落地
- 否则在计划 metadata 里给出建议或占位说明

### 5. 分析确认 UI

建议新增一个“分析确认页”层，位置早于现在的 `AiPlanPreview`：

- 参考视频结构摘要
- 原素材匹配结果
- 复刻缺口
- 预计复刻程度
- 建议复刻策略

这层是第一版的核心，因为用户选择的是“两步确认更稳”。

## 第一版用户流程

### Step 1: 上传与分析

用户上传：

- 1 个参考成片
- 多个分散素材，或 1-几条较长连续素材

系统分别分析：

- `参考成片分析`
  - 生成 `ReferenceBlueprint`
- `原素材分析`
  - 生成 `Source Candidate Pool`

### Step 2: 分析确认页

系统先不给最终草稿，而是展示：

1. `参考视频结构摘要`
2. `原素材匹配结果`
3. `复刻缺口`
4. `建议复刻策略`

用户确认后，才进入下一步。

### Step 3: 草稿生成

系统生成一版可预览草稿：

- 时间线片段排序
- 每段目标作用
- 建议字幕/转场/变速/BGM 占位
- 哪些段落是高还原
- 哪些段落是近似替代
- 哪些段落存在无法完全复刻的标记

### Step 4: 现有确认与执行

草稿继续接入现有：

- `AiPlanPreview`
- 确认
- 执行
- 撤销

## 第一版能力分层

### 必须真实落地

第一版必须真实完成：

- 上传参考成片和原素材
- 参考成片分析
- 原素材候选理解
- 匹配结果与复刻缺口输出
- 可预览草稿生成
- 草稿中的片段选择和排序真实落到时间线命令系统

### 有能力就真实复刻，没有就降级成占位

以下能力第一版尽量做，但允许降级：

- `转场`
  - 有稳定执行链路时真实生成
  - 否则生成建议 metadata
- `字幕`
  - 样式和时机需要真实分析
  - 文字内容允许先生成“同作用重写文案”建议
- `变速`
  - 第一版允许先标出建议变速段
- `BGM / 卡点`
  - 有音频和节拍条件时尽量复刻
  - 条件不足时明确标注为弱复刻或占位

### 第一版明确不承诺

- 跨题材参考迁移
- 一次自动复刻到“几乎一模一样”
- 无需确认的一键成片
- 自动精准复刻参考视频的原字幕文本、原音乐素材、原特效资产

## 回退策略

### 无音频或节拍信息不足

- 仍然生成视觉和结构驱动的蓝图
- 将 BGM/卡点标记为弱复刻

### 原素材缺少某个叙事阶段

- 允许近似替代
- 如果无法替代，必须生成 `stage_missing` 缺口

### 原素材镜头条件不够

- 可用较弱镜头近似填充
- 但必须生成 `shot_mismatch` 缺口

### 文案信息不足

- 允许只生成字幕风格和位置建议
- 同时标记 `text_weak`

## 验收标准

第一版完成后，应满足以下场景：

1. 用户上传 1 个 `vlog / 探店 / 日常记录` 参考成片和一批同题材原素材。
2. 系统先输出参考结构分析、素材匹配结果和复刻缺口，而不是直接无解释生成草稿。
3. 草稿生成时优先保证叙事阶段顺序正确。
4. 节奏、镜头分布、字幕/转场/BGM/变速尽量靠近参考视频，但不足之处会明确标注。
5. 草稿继续走现有安全预览和确认链路，不绕过校验直接执行。

## 测试设计

### 自动验证

新增一组参考复刻 verify，至少覆盖：

1. `ReferenceBlueprint` 基本结构生成
2. 原素材候选角色标注
3. 按阶段顺序进行匹配
4. 缺失阶段 / 缺失音频 / 镜头不够时正确生成 gap
5. 草稿生成继续落到安全命令系统

### 手工验收

用真实 `vlog / 探店 / 日常记录` 数据验收：

1. 参考结构是否被正确分段
2. 原素材是否能被识别出合适阶段候选
3. 分析确认页是否能解释“为什么这样匹配”
4. 草稿是否优先保住叙事顺序
5. 复刻不到位的地方是否明确标出来

## 自查结论

- 本设计没有把需求误判成“继续扩展舞蹈粗剪”，而是单独定义了一条新的参考复刻能力线。
- 范围已经拆分到第一子项目：`同题材 vlog / 探店 / 日常记录`。
- 第一版优先顺序明确：`叙事阶段顺序 > 节奏和镜头语言 > 包装元素复刻`。
- “复刻不到位的地方必须标出来” 已被提升为一等产品要求，而不是异常路径。
