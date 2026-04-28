# Task Plan: 产品定位重构 — 剪映 Skill AI 剪辑工作台

## 目标

将项目从"通用视频剪辑工作台"重构为"基于剪映 Skill 的 AI 剪辑草稿生成器"。

## 阶段

### Phase 1: AI ChatPanel 升级为主入口 ✅
- [x] 3 列剪映风格布局（媒体 220px | 预览 1fr | AI助手 320px）
- [x] AIChatPanel 对话历史、快速指令、LLM 状态指示
- [x] AI助手面板常驻右侧，时刻可交互
- [x] 计划预览卡片（plan_ready时显示摘要/警告/二次确认）
- **Status:** complete

### Phase 2: 多 LLM 配置 ✅
- [x] LLMConfig 接口（id/name/baseUrl/model/active）
- [x] settingsStore 扩展支持 llmConfigs 列表
- [x] IntegrationSettingsPage 表单支持多配置
- [x] AIChatPanel 顶部切换规则/LLM模式
- **Status:** complete

### Phase 3: 剪映草稿导入 ✅
- [x] `jianying:importDraft` IPC handler
- [x] 解析草稿目录中的 JSON 文件
- [x] 转换素材为 MediaAsset，时间线片段为 Clip
- [x] 欢迎页"打开剪映草稿"按钮
- [x] 时间单位转换（us → 秒）
- **Status:** complete

### Phase 4: 预览优先工作区
- [ ] PreviewPanel 始终可见，尺寸可调
- [ ] 时间线编辑时预览实时跟随
- **Status:** pending

### Phase 5: 导出简化
- [ ] ExportCenter 默认目标改为剪映草稿
- [ ] FFmpeg MP4 列为次级选项
- **Status:** pending

## 已完成
| 阶段 | 提交 | 说明 |
|------|------|------|
| 1+2 | `0d0dd70` | 布局重构 + AI升级 + 多LLM |
| 3 | `17ea4db` | 剪映草稿导入 |
