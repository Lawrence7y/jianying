# 剩余任务清单

> **项目:** AIEdit — 剪映 Skill AI 剪辑工作台
> **最后更新:** 2026-04-29
> **已完成:** Phase 0-3 (AI Agent Tool Interface 全部完成)

---

## 一、AI Agent Tool Interface ✅ 全部完成

### ✅ Phase 0: 核心框架
- Tool Registry + Agent Bridge + SecurityMiddleware 核心框架
- 14个 safe 级别信息工具（timeline.getClips, media.getList等）

### ✅ Phase 1: 命令包装
- 18个操作工具包装（timeline/export/smart/generate/ask）
- aiCommandStore 集成 Agent Bridge（Action Injection模式）
- Feature Flag 执行路径（默认关闭，向后兼容）

### ✅ Phase 2: LLM Tool Call 格式
- System Prompt 改造为"思考+Tool Call"格式
- 解析器支持新格式（【TOOL_CALL】标记）+ 旧格式fallback
- Agent循环逻辑（执行→反馈→继续）
- UI展示思考过程和Tool Call卡片

### ✅ Phase 3: 错误恢复
- 重试次数追踪（基于tool+parameters组合）
- 反馈消息增强（显示重试选项）
- UI展示重试信息（黄色标识）
- 最多2次重试限制

---

## AI接口状态总结

### ✅ 已完成的AI接口

| 接口类型 | 数量 | 说明 |
|---------|------|------|
| **信息获取工具** | 14个 | safe级别，自动执行 |
| **操作工具** | 17个 | normal/dangerous级别，需确认 |
| **澄清工具** | 1个 | safe级别，向用户提问 |
| **总计** | **32个** | 全部就绪 |

### ✅ AI调用能力

| 能力 | 状态 | 说明 |
|------|------|------|
| **单轮Tool Call** | ✅ | LLM输出思考+Tool Call |
| **多轮Agent循环** | ✅ | 执行→反馈→继续 |
| **错误恢复** | ✅ | LLM决策重试策略 |
| **权限控制** | ✅ | safe/normal/dangerous三级 |
| **UI展示** | ✅ | 思考过程、Tool Call卡片、执行历史 |

### ✅ 外部AI调用接口

外部AI可以通过以下方式调用：

1. **HTTP API**（后端）：`http://localhost:8910/` + 各端点
2. **IPC接口**（Electron）：`window.electronAPI.llmPlanStream()`
3. **Tool Call格式**：`{"tool":"timeline.addClip","parameters":{...}}`

---

## 二、未完成任务清单

---

## 二、产品定位重构（历史任务）

### ⏳ Phase 4: 预览优先工作区
- [ ] PreviewPanel 始终可见，尺寸可调
- [ ] 时间线编辑时预览实时跟随（当前需手动点击播放）

### ⏳ Phase 5: 导出简化
- [ ] ExportCenter 默认目标改为剪映草稿
- [ ] FFmpeg MP4 列为次级选项

---

## 三、体验增强

- [ ] **#12 时间线标记系统**
  - 在时间线上添加标记点（高光、转场、重点等）
  - 支持标记分类和颜色
  - 导出时保留标记信息

- [ ] **#13 后台导出（不阻塞UI）**
  - 导出任务放入后台队列
  - UI 显示导出进度条
  - 支持同时排队多个导出任务
  - 导出完成后系统通知

- [ ] **#14 项目模板系统**
  - 预设项目模板（抖音/YouTube/小红书等比例和轨道配置）
  - 新建项目时选择模板
  - 模板包含默认字幕样式、BGM轨道、导出预设

---

## 四、AI 核心能力

- [ ] **#1 风格模仿剪辑**
  - 上传参考视频，AI 分析其剪辑节奏、转场风格
  - 将分析结果应用到当前项目
  - 支持保存/复用风格预设

- [ ] **#2 自动分镜检测**
  - 基于画面变化自动检测镜头切换点
  - 在时间线上生成分镜标记
  - 支持按分镜快速剪辑

---

## 五、智能增强

- [ ] **#3 BGM 节拍对齐**
  - 自动检测 BGM 节拍点
  - 片段切换自动对齐节拍
  - 可视化节拍波形

- [ ] **#4 多平台版本生成**
  - 一键生成抖音(9:16)、小红书(3:4)、YouTube(16:9)多个版本
  - 自动裁剪/缩放画面到目标比例
  - 不同平台可配置不同字幕样式

- [ ] **#6 智能封面帧**
  - 自动从视频中提取最佳封面候选
  - 基于画面清晰度、人物检测、构图评分
  - 支持封面添加标题文字

- [ ] **#7 批量水印/片头片尾**
  - 批量添加水印（图片/文字）
  - 统一添加片头片尾
  - 支持水印位置、透明度、时长配置

---

## 六、创意工具

- [ ] **#5 AI 配音与音色克隆**
  - 文字转语音（多音色选择）
  - 上传短音频克隆音色
  - 支持语速、语调调节

- [ ] **#8 智能调色 LUT**
  - 一键应用 LUT 滤镜
  - AI 根据内容推荐调色风格
  - 支持导入自定义 LUT 文件

- [ ] **#9 语音控制剪辑**
  - 语音指令识别（"删除第三段"、"添加转场"等）
  - 与 AI ChatPanel 集成
  - 支持离线语音识别

---

## 七、Bug 修复与优化

### 高优先级
- [ ] **验证 LLM-mode 剪映导出**
  - 已修复：commandSchemas 字段严格性、llmPlanParser 类型规范化、commandValidator null-safety
  - 需要用户在 LLM 模式下测试"导出剪映草稿"是否成功

- [ ] **CSP blob URL 阻塞**
  - 现象：`Refused to load blob:<URL>` 警告
  - 影响：媒体面板缩略图无法显示
  - 解决：放宽 CSP 策略或改用 data URL

- [ ] **MaxListenersExceededWarning**
  - 现象：Electron 中 11 个 save-before-close 监听器泄漏
  - 影响：内存泄漏，长期运行后性能下降
  - 解决：在窗口关闭时移除监听器，或使用 EventEmitter 的 `setMaxListeners`

### 中优先级
- [ ] **多模态素材可见性**
  - 已出设计 spec：`docs/superpowers/specs/2026-04-28-multimodal-media-visibility-design.md`
  - 方案：本地关键帧提取 + provider-agnostic 视觉摘要层
  - 状态：等待用户确认实施计划

---

## 八、技术债务

- [ ] **aiCommandStore.ts 体积过大**
  - 当前 600+ 行，包含 store 定义、callbacks、context builder
  - 建议：拆分为 `aiCommandStore.ts`（状态） + `aiCommandActions.ts`（操作） + `aiCommandContext.ts`（上下文构建）

- [ ] **commandExecutor 与 Agent Bridge 并存**
  - Phase 1 采用双路径策略（legacy executor + Agent Bridge）
  - 长期：当 Agent Bridge 验证稳定后，完全替换 commandExecutor

- [ ] **ToolActions 类型断言**
  - 当前使用 `as unknown as ToolActions` 强制转换
  - 长期：统一 `AiCommandExecutorCallbacks` 和 `ToolActions` 的签名

---

## 下一步建议

根据优先级排序：

1. **立即验证** LLM-mode 剪映导出是否已修复（高优先级bug）
2. **Phase 2** LLM 输出 Tool Call 格式（AI Agent 核心升级）
3. **Bug 修复** CSP blob URL 和 MaxListenersExceededWarning
4. **#12 时间线标记系统**（高频用户需求）
5. **#13 后台导出**（体验提升明显）
6. **多模态素材可见性**（取决于用户是否确认实施）

---

## 附录：已完成里程碑

| 日期 | 里程碑 | 说明 |
|------|--------|------|
| 2026-04-27 | Phase 1+2 | 布局重构 + AI升级 + 多LLM |
| 2026-04-27 | Phase 3 | 剪映草稿导入 |
| 2026-04-28 | 评审修复 | 导出恢复、批量导出、LLM配置同步等 |
| 2026-04-29 | A: AI对话增强 | 多轮记忆、流式SSE、对话气泡 |
| 2026-04-29 | B: 命令扩展 | 18命令类型、8个新实现、静音检测API |
| 2026-04-29 | C: 设置生效 | 导出参数、AI记忆、集成路径 |
| 2026-04-29 | D: 预览增强 | 字幕叠加、波形、速度控制 |
| 2026-04-29 | Phase 0+1 | Agent Tool框架 + 18命令包装 |
