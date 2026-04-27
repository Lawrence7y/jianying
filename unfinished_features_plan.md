# AIEdit 未完成功能实现计划

> 基于 v1.0.0-preview.1 全面代码扫描，共识别 **23 项** 未完成/待完善功能。

---

## Phase 1: 核心功能补齐（阻断级）

| # | 功能 | 状态 | 文件影响 | 验收标准 |
|---|------|------|----------|----------|
| 1 | **批量导出** | 🟡 计划中 | ExportCenter.tsx, exportService.ts | 可依次导出多个时间线到不同格式 |
| 2 | **AI Command Executor 核心命令** | 🟡 计划中 | commandExecutor.ts | split_clip / move_clip / create_clips_from_ranges / reorder_clips 可执行 |
| 3 | **export_audio_only** | 🟡 计划中 | commandSchemas.ts, commandExecutor.ts, exportService.ts | AI 指令可触发纯音频导出 |
| 4 | **快捷键设置实际绑定** | 🟡 计划中 | ShortcutSettingsPage.tsx, AppShell.tsx | settings.json 中快捷键修改后全局生效 |
| 5 | **Mock 转写降级提示优化** | 🟡 计划中 | backendClient.ts, TextPanel.tsx | 首次使用明确提示「演示数据」，提供切换指引 |

## Phase 2: 设置中心真正生效（体验级）

| # | 功能 | 当前状态 | 期望 |
|---|------|----------|------|
| 6 | 常规设置 — stored_only → active | 仅保存不生效 | 自动保存/恢复项目/UI 缩放等实际生效 |
| 7 | AI 设置 — stored_only → active | 仅保存不生效 | 自动粗剪/高光识别/摘要长度等被 planner 读取 |
| 8 | 时间线设置 — stored_only → active | 仅保存不生效 | 吸附/轨道高度/滚轮缩放/缩略图密度等生效 |
| 9 | 转写设置 — stored_only → active | 仅保存不生效 | 词级时间戳/说话人分离/标点恢复等传入 Whisper |
| 10 | 导出设置 — stored_only → active | 仅保存不生效 | 帧率/码率/覆盖策略等传入 FFmpeg |
| 11 | 集成设置 — 网络代理 | placeholder | fetch / httpx 请求实际走代理配置 |

## Phase 3: 工程与性能优化

| # | 功能 | 说明 |
|---|------|------|
| 12 | 缩略图磁盘缓存 | 利用 project.cache.thumbnailsPath，避免每次重启重新生成 |
| 13 | 后台 Workers 架构 | 填充 backend/workers/，支持导出/转写后台队列 |
| 14 | 批量转写 AI 指令映射 | commandPlanner.ts 中 "批量转写" 应调用批量服务而非空 clip |

## Phase 4: 暂不实现（文档明确标记）

- 自动安装 FFmpeg/Python/剪映
- 云端账号系统
- 插件市场
- 多轨复杂编辑
- 自动高光算法
- 多轮 Agent 自主执行

---

## 当前进度

| Phase | 完成 | 总计 | 进度 |
|-------|------|------|------|
| Phase 1 | 0 | 5 | 0% |
| Phase 2 | 0 | 6 | 0% |
| Phase 3 | 0 | 3 | 0% |
| **合计** | **0** | **14** | **0%** |

> Phase 4 为战略放弃项，不计入进度。
