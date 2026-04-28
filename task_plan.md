# Task Plan: 产品定位重构 — 剪映 Skill AI 剪辑工作台

## 目标

将项目从"通用视频剪辑工作台"重构为"基于剪映 Skill 的 AI 剪辑草稿生成器"：

1. **AI 是核心入口** — AI ChatPanel 成为主交互界面
2. **多 LLM 支持** — 用户可配置多个大模型（名称+URL+Key+Model），随时切换
3. **剪映草稿导入** — 支持打开已有剪映草稿目录，解析为内部时间线
4. **预览优先** — 操作不脱离预览区
5. **导出到剪映** — 默认导出目标为剪映草稿，FFmpeg 为辅

## 阶段

### Phase 1: AI ChatPanel 升级为主入口 ✅
- [x] 阅读现有 AIChatPanel, AiPlanPreview, aiCommandStore 代码
- [ ] AIChatPanel 占满左侧面板区，显示更大历史记录和输入框
- [ ] 快速指令按钮精简（与剪映导出/素材处理相关）
- [ ] 规则模式支持"选中素材 → 生成草稿"的关键词指令
- [ ] 状态在 PlanPreview / 执行中 / 完成状态之间清晰切换
- **Status:** pending

### Phase 2: 多 LLM 配置
- [ ] settingsStore 扩展支持 LLM 配置列表
- [ ] 多 LLM 设置页面（名称/Base URL/API Key/Model 四元组）
- [ ] AI ChatPanel 顶部显示当前 LLM，点击可切换
- [ ] 切换后立即生效，不影响已有对话
- **Status:** pending

### Phase 3: 剪映草稿导入
- [ ] 新增 `jianying:importDraft` IPC handler
- [ ] 解析剪映 `draft_content.json`（解密或读取 JSON）
- [ ] 转换素材引用为内部 MediaAsset
- [ ] 还原时间线片段 position/duration/source
- [ ] 导入后可在时间线预览和修改
- **Status:** pending

### Phase 4: 预览优先工作区
- [ ] PreviewPanel 始终可见，尺寸可调
- [ ] 时间线编辑时预览实时跟随
- [ ] 播放头与预览双向同步
- **Status:** pending

### Phase 5: 导出简化
- [ ] ExportCenter 默认目标改为剪映草稿
- [ ] "导出"按钮主操作：导出剪映草稿
- [ ] FFmpeg MP4 列为次级选项（调试/快速预览用）
- [ ] 导出完成后提示"在剪映中查看"
- **Status:** pending

## 约束
| 约束 | 原因 |
|------|------|
| 不重写架构 | 用户明确要求 |
| 不直接写加密 draft_content.json | 已有 Skill/JyProject 路线 |
| API key 仅 Electron main | 安全底线 |
| demo/mock 不能真实导出 | 已有 compatibility check |

## Findings
| 发现 | 影响 | 方案 |
|------|------|------|
