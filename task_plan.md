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
| A+B+C+D | multiple | AI对话增强 + 命令扩展 + 设置生效 + 预览增强 |

---

## New Phases: 2026-04-29 AI Agent Interface

### Phase 0: AI Agent Tool Interface (MCP风格) 🔄
- [ ] V0: Tool Registry核心框架
- [ ] V0: Agent Bridge API + 安全中间层
- [ ] V0: 现有18命令包装为Tool
- [ ] V0: 信息获取类Tool (safe级别)
- [ ] V0: 与现有命令系统集成（向后兼容）
- **Status:** in_progress

### Phase 1: 体验增强
- [ ] 12: 时间线标记系统
- [x] 13: 后台导出（不阻塞UI）
- [ ] 14: 项目模板系统
- **Status:** pending

### Phase 2: AI核心
- [ ] 1: 风格模仿剪辑
- [ ] 2: 自动分镜检测
- **Status:** pending

### Phase 3: 智能增强
- [ ] 3: BGM节拍对齐
- [ ] 4: 多平台版本生成
- [ ] 6: 智能封面帧
- [ ] 7: 批量水印/片头片尾
- **Status:** pending

### Phase 4: 创意工具
- [ ] 5: AI配音与音色克隆
- [ ] 8: 智能调色LUT
- [ ] 9: 语音控制剪辑
- **Status:** pending

## Session 2026-04-28: 项目评审

### Review Scope
- [completed] 从人机交互、功能完整性、测试可通过性、功能可实现性四个维度复核当前项目状态
- [completed] 交叉核对现有 QA 文档与源码实现，确认哪些问题仍然存在
- [completed] 运行可用的校验/测试命令，区分“代码可推断”和“实际已验证”

## Session 2026-04-28: 评审问题修复

### Fix Scope
- [in_progress] 先补 RED 验证，覆盖导出失败恢复、批量导出入口、首次向导 API Key、LLM 配置同步、AI 批量转写、快捷键状态与 AI 设置文案
- [pending] 逐项实现最小修复，优先处理当前可直接复现/验证的问题
- [pending] 重新运行相关 verify/build 命令，确认修复生效且无回归

## Session 2026-04-28: ��ģ̬�زĿɼ������

### Design Scope
- [completed] ȷ�ϵ�ǰ LLM ��·ֻ�ܿ����ı������ģ�����ֱ�ӿ����ϴ���Ƶ�ز�
- [completed] ��ȷ��ƷĿ�꣺�ڲ��ܱ�֤���ﻯ�Ӿ���������ʱ�����ϡ�AI �����زġ�������
- [completed] ���û�����ܹ����򣺶� provider ͨ���Ӿ�����ܹ��������ǵ� provider �ػ�
- [in_progress] �����ʽ����ĵ�����ȷ��֡���Ӿ�ժҪ�����á����桢���˺Ͳ��Ա߽�
- [pending] �ȴ��û�ȷ������ĵ����ٽ���ʵ�ּƻ��� TDD ���

## Session 2026-04-29: AI Agent Test Interface Revision

### Scope
- [completed] Read `AIEdit_Agent_Test_Interface_Implementation.md` and compare it with the existing AI debug interface.
- [completed] Add a RED/GREEN verification script for the expected gated AI test interface.
- [completed] Replace the unconditional `/ai-debug` relay with gated `ai-test` IPC and localhost routes.
- [completed] Implement isolated test workspace, demo project, mock transcript, selection, timeline compile, dry-run export, diagnostics, and regression suites.
- [completed] Verify disabled gate, enabled regression smoke, renderer build, Electron typecheck, and adjacent AI/preview regression scripts.
- [completed] Add and run `test.runFeatureChecklist` for the user's P0/P1/P2/AI-agent tool checklist.
- [completed] Record batch result: 15 passed, 2 failed (`template.apply`, `style.transfer` still TODO/no actual project mutation).
- [completed] Repair failed checklist items and rerun batch test: 17 passed, 0 failed, 0 warnings.
