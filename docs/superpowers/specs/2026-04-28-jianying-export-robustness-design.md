# 剪映 Skill 导出健壮性增强设计

> **日期**: 2026-04-28  
> **版本**: v1.0.0-preview.2 增量改进  
> **目标**: 在不减少外部依赖（Python / Skill / 剪映）的前提下，显著增强导出功能的完整性、可用性和错误恢复能力。

---

## 1. 背景与动机

当前剪映 Skill 导出功能存在以下脆弱点：

1. **零预检**：导出前不验证 Python / Skill / 剪映是否可用，用户要等到 Python `spawnSync` 报错才知道环境有问题。
2. **硬编码版本**：`jianying-windows-5.9` 写死在代码中，剪映升级后无感知。
3. **单素材限制（疑似已放宽但体验差）**：`multiSourceSupported` 默认为 `true`，但 UI 和文档仍宣称"仅支持单素材"，用户困惑。
4. **单步执行**：compile → script → execute 全部在一个 `try-catch` 里，失败时难以定位阶段。
5. **静默覆盖**：同名草稿被 `overwrite=True` 直接覆盖，无提示。
6. **错误信息模糊**：Python stderr 直接抛给用户，没有"这是什么错误 + 怎么修复"的映射。
7. **导出后无引导**：成功导出后用户需手动打开剪映。

---

## 2. 设计原则

- **渐进增强**：不改变现有核心数据流（`compileJianyingDraft → generateJyProjectScript → spawn python`），只在关键节点增加验证层和信息层。
- **信息透明**：每个阶段的状态、日志、错误都暴露给用户，不隐藏。
- **降级友好**：遇到非致命问题时提供选项（如版本不匹配警告但不阻止），而非直接失败。
- **最小侵入**：优先复用现有代码结构，新增代码通过新增函数/IPC 实现，不大规模重构。

---

## 3. 总体架构

```text
用户点击"导出剪映草稿"
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 0: Preflight 环境预检               │
│  - Python 可执行？                         │
│  - jy_wrapper 存在？                       │
│  - 剪映安装存在？                          │
│  - 剪映版本检测（与 5.9 对比）              │
│ 失败 → 具体错误 + 修复建议                  │
└──────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 1: Compile 编译草稿                 │
│  - 兼容性检查（放宽单素材限制）              │
│  - 生成 JianyingDraftModel                 │
│ 失败 → 兼容性报告 + 修复建议                │
└──────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 2: Script Gen 生成脚本              │
│  - generateJyProjectScript                 │
│  - 检测同名草稿冲突                        │
│ 失败 → 语法错误 / 冲突提示                  │
└──────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 3: Validate 脚本预检                │
│  - Python ast.parse 验证语法               │
│ 失败 → 脚本生成 bug 提示                    │
└──────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 4: Execute 执行导出                 │
│  - spawnSync 执行 Python 脚本              │
│  - 实时捕获 stdout / stderr                │
│ 失败 → 结构化错误分析 + 修复建议            │
└──────────────────────────────────────────┘
    │
    ▼
┌──────────────────────────────────────────┐
│ Stage 5: Verify 结果验证                  │
│  - 检查草稿目录是否真实生成                  │
│  - 自动打开剪映（如设置开启）                │
│ 失败 → 回滚 + 生成诊断包                    │
└──────────────────────────────────────────┘
```

---

## 4. 七项具体改进

### 4.1 导出前环境预检（Stage 0）

**新增 IPC**: `jianying:preflight`

**检查项**：

| 检查项 | 通过标准 | 失败提示 |
|--------|----------|----------|
| Python 可执行 | `fs.existsSync(pythonPath)` 或 `where python` 成功 | "Python 未找到，请在设置 → 集成中配置正确的 Python 路径" |
| jy_wrapper 模块 | `fs.existsSync(path.join(skillRoot, 'scripts', 'jy_wrapper.py'))` | "剪映 Skill 脚本不存在，请检查 CLI/Skill 路径是否正确" |
| 剪映安装 | `fs.existsSync(path.join(jianyingPath, 'JianyingPro.exe'))` | "剪映专业版未找到，请检查剪映路径" |
| 剪映版本 | 读取版本文件 / exe 属性 | "检测到剪映 X.X，当前正式支持 5.9（可尝试导出，但可能不兼容）" |

**UI 表现**：
- 在导出中心"开始导出"按钮上方显示预检面板
- 每项有 ✓ / ✗ 图标，点击可展开详情
- 预检失败时"开始导出"按钮禁用，并显示"一键修复"链接（跳转到设置）

**涉及文件**：
- `app/frontend/electron/main.ts` — 新增 IPC handler
- `app/frontend/src/components/ExportCenter.tsx` — UI 集成

---

### 4.2 剪映版本检测

**实现**：
1. 在 `main.ts` 中新增 `detectJianyingVersion(jianyingPath): string | null`
   - 尝试读取 `version.json`
   - 回退：读取 `JianyingPro.exe` 文件属性（Windows）
   - 回退：从目录结构推断
2. 版本存储在 `IntegrationSnapshot` 中（`detectedVersions.jianying`）
3. `compatibility.ts` 中 `targetVersion` 优先从设置/检测获取，其次才用硬编码 `5.9`

**行为**：
- 版本匹配 5.9：无提示
- 版本不匹配：显示 warning（黄色），但不阻止导出
- 无法检测：显示 "无法检测剪映版本，将使用 5.9 兼容模式"

**涉及文件**：
- `app/frontend/electron/main.ts` — 版本检测逻辑
- `app/core/exporters/jianying/compatibility.ts` — 使用动态版本
- `app/core/project-model/projectTypes.ts` — IntegrationSnapshot 扩展

---

### 4.3 解除单素材限制

**现状分析**：
- `compatibility.ts` 中 `multiSourceSupported` 默认为 `true`，意味着**代码层面已经支持多素材**
- 但 `docs/user/jianying-skill-guide.md` 和用户界面仍然宣称"仅支持单素材"
- 实际限制可能来自 `skillAdapter.ts` 生成的脚本是否能正确处理多素材

**改进**：
1. **测试验证**：先验证 `jy_wrapper.JyProject.add_media_safe` 是否支持多次调用不同路径
2. **如支持**：
   - 移除所有用户可见的"单素材限制"提示
   - `compatibility.ts` 中 `multiSourceSupported` 保持 `true`，多素材时只提示不报错
3. **如不支持**：
   - 提供智能降级选项："检测到多素材，当前 Skill 可能不支持。选项：A) 尝试导出 B) 用 FFmpeg 合并为单素材后导出（需要 FFmpeg）"

**涉及文件**：
- `app/core/exporters/jianying/compatibility.ts`
- `app/core/exporters/jianying/skillAdapter.ts`
- `docs/user/jianying-skill-guide.md`
- `app/frontend/src/components/ExportCenter.tsx`

---

### 4.4 分阶段执行 + 详细日志

**重构 `jianying:export` IPC handler**：

将现有的大块代码拆分为 `JianyingExportPipeline` 类或函数链：

```ts
type ExportStage = 
  | 'preflight' | 'compile' | 'scriptGen' 
  | 'scriptValidate' | 'execute' | 'verify';

interface StageResult {
  stage: ExportStage;
  success: boolean;
  message: string;
  detail?: any;
}
```

每个阶段：
- 开始前记录 `logMain('[jianying:export] Stage X starting...')`
- 成功后记录 `logMain('[jianying:export] Stage X success')`
- 失败后立即返回，不继续后续阶段

**UI 表现**：
- ExportCenter 导出进度区域显示当前阶段名称
- 例如："正在验证环境... → 正在编译草稿... → 正在生成脚本... → 正在执行导出..."

**涉及文件**：
- `app/frontend/electron/main.ts` — 重构 `jianying:export`
- `app/frontend/src/components/ExportCenter.tsx` — 阶段显示

---

### 4.5 自动打开剪映

**实现**：
1. 导出成功后，如果设置中 `autoOpenJianyingAfterExport` 为 `true`（默认 true）
2. 调用 `shell.openPath(jianyingExePath)` 启动剪映
3. 如可能，尝试定位到具体草稿目录（通过剪映草稿目录的已知结构）

**新增设置项**：
- `settings.export.autoOpenJianyingAfterExport: boolean`（默认 `true`）
- 位置：「设置 → 导出 → 导出后自动打开剪映」

**涉及文件**：
- `app/frontend/electron/main.ts`
- `app/frontend/src/components/settings/ExportSettingsPage.tsx`
- `app/core/project-model/projectTypes.ts`

---

### 4.6 草稿冲突处理

**实现**：
1. 在 `scriptGen` 阶段，检测剪映草稿目录是否已有同名草稿
   - 剪映草稿目录通常为 `%USERPROFILE%/AppData/Local/JianyingPro/User Data/Projects/com.lveditor.draft/`
   - 检测目录名是否与 `draftName` 相同
2. **冲突时提供选项**（通过 IPC 回调或导出前参数）：
   - **覆盖**（`overwrite=True`，默认行为）
   - **自动重命名**（追加 `_1`, `_2` 等，同时更新脚本中的 `JyProject` 名称）
   - **取消**
3. 在导出中心增加"如遇同名草稿"下拉选择（`overwrite` / `rename` / `ask`）

**涉及文件**：
- `app/frontend/electron/main.ts`
- `app/core/exporters/jianying/skillAdapter.ts`
- `app/frontend/src/components/ExportCenter.tsx`

---

### 4.7 增强错误诊断

**错误分类器**：

在 `main.ts` 中新增 `classifyJianyingError(stderr: string): { type: string; userMessage: string; fixSuggestion: string }`

| stderr 关键词 | 错误类型 | 用户提示 | 修复建议 |
|-------------|---------|---------|---------|
| `ModuleNotFoundError` | 依赖缺失 | "Python 缺少必要依赖" | "请运行 `pip install -r requirements.txt` 或手动安装 jy_wrapper 依赖" |
| `PermissionError` / `Access is denied` | 权限不足 | "无法写入剪映草稿目录" | "请以管理员身份运行应用，或更改导出路径权限" |
| `FileNotFoundError` | 素材丢失 | "某个素材文件已移动或删除" | "请在素材面板中点击'重新定位'" |
| `JianyingPro not found` / `剪映` | 剪映未安装 | "无法找到剪映专业版" | "请确认剪映已安装，并在设置 → 集成中配置正确路径" |
| `DRAFT_PATH:` 缺失 | 导出未成功 | "剪映草稿未能成功创建" | "请查看详细日志，或尝试重新导出" |
| 其他 | 未知错误 | "导出过程中发生未知错误" | "已生成诊断包，请查看日志文件或联系支持" |

**一键诊断包**：

导出失败时，自动生成 `%TEMP%/aiedit-jianying-debug-YYYYMMDD-HHMMSS/` 包含：
- `generated_script.py` — 生成的 Python 脚本
- `execution_log.txt` — stdout + stderr 完整输出
- `compatibility_report.json` — 兼容性检查结果
- `project_snapshot.json` — 时间线和素材摘要（脱敏）
- `error_analysis.txt` — 错误分类结果和修复建议

**UI 表现**：
- 导出失败后，错误提示区域显示"查看诊断包"按钮
- 点击打开诊断包所在文件夹

**涉及文件**：
- `app/frontend/electron/main.ts`
- `app/frontend/src/components/ExportCenter.tsx`

---

## 5. 数据模型变更

### 5.1 IntegrationSnapshot 扩展

```ts
export interface IntegrationSnapshot {
  // ... existing fields ...
  detectedVersions: Record<string, string>; // 新增：{ jianying: '5.9.0', ... }
}
```

### 5.2 ExportSettingsSnapshot 扩展

```ts
export interface ExportSettingsSnapshot {
  // ... existing fields ...
  autoOpenJianyingAfterExport?: boolean; // 新增
  jianyingConflictPolicy?: 'overwrite' | 'rename' | 'ask'; // 新增
}
```

---

## 6. 错误处理策略

| 场景 | 处理 | 用户可见 |
|------|------|---------|
| Preflight 失败 | 阻止导出，显示具体缺失项和修复建议 | 是 |
| 版本不匹配 | Warning 提示，允许继续 | 是 |
| 编译失败 | 显示兼容性报告 | 是 |
| 脚本生成失败 | 显示脚本错误位置 | 是 |
| 脚本语法错误 | 内部 bug，记录日志 | 是（简化版） |
| Python 执行失败 | 错误分类 + 修复建议 + 诊断包 | 是 |
| 草稿未生成 | 显示"可能原因"列表 | 是 |
| 成功但无法打开剪映 | 显示成功提示，忽略打开失败 | 是 |

---

## 7. UI/UX 变更

### 7.1 ExportCenter 新增区域

```
┌─────────────────────────────────────────┐
│  剪映草稿导出                             │
├─────────────────────────────────────────┤
│  [环境预检] ○ Python  ✓                 │
│             ○ Skill    ✓                 │
│             ○ 剪映     ✓ (v5.9.0)       │
│             [查看详情]                    │
├─────────────────────────────────────────┤
│  草稿名称: [________]                    │
│  如遇同名: [覆盖 ▼]                      │
│  导出后打开剪映: [✓]                     │
├─────────────────────────────────────────┤
│  [开始导出]                              │
│                                          │
│  当前阶段: 正在编译草稿...                │
│  [████████░░░░░░░░░░] 45%               │
├─────────────────────────────────────────┤
│  ❌ 导出失败                              │
│  原因: Python 缺少必要依赖                │
│  建议: 请运行 pip install ...            │
│  [查看诊断包] [重试]                     │
└─────────────────────────────────────────┘
```

### 7.2 设置页面新增项

- **导出设置**：
  - 「导出后自动打开剪映」开关（默认开）
- **集成设置**：
  - 显示检测到的剪映版本（只读）

---

## 8. 验收标准

| # | 验收项 | 验证方式 |
|---|--------|---------|
| 1 | 未配置 Python 时点击导出，显示具体错误和跳转设置链接 | 手动测试 |
| 2 | 剪映版本检测显示正确版本号 | 手动测试 |
| 3 | 多素材项目导出时不再报"仅支持单素材" | 手动测试 |
| 4 | 导出过程显示阶段名称（验证环境→编译草稿→...） | 手动测试 |
| 5 | 同名草稿导出时提供覆盖/重命名/取消选项 | 手动测试 |
| 6 | 导出失败时显示分类错误信息和修复建议 | 手动测试 |
| 7 | 导出失败时自动生成诊断包 | 手动测试 |
| 8 | 导出成功后自动打开剪映 | 手动测试 |

---

## 9. 风险与回滚

| 风险 | 缓解措施 |
|------|---------|
| 剪映版本检测逻辑在不同安装方式下不可靠 | 增加多层回退（version.json → exe 属性 → 目录结构 → 未知） |
| 多素材导出实际测试失败 | 保留降级选项（合并素材） |
| 自动打开剪映路径错误 | 捕获错误，不阻塞成功状态 |
| 诊断包生成失败 | 捕获错误，至少保留基本日志 |

---

## 10. 相关文件清单

| 文件 | 变更类型 |
|------|---------|
| `app/frontend/electron/main.ts` | 大幅修改 — 重构 `jianying:export`，新增 `jianying:preflight`，新增版本检测、错误分类、诊断包生成 |
| `app/frontend/electron/preload.ts` | 小幅修改 — 暴露 `jianyingPreflight` |
| `app/core/exporters/jianying/compatibility.ts` | 中幅修改 — 动态版本、放宽多素材提示 |
| `app/core/exporters/jianying/skillAdapter.ts` | 中幅修改 — 支持重命名、冲突检测参数 |
| `app/core/exporters/jianying/types.ts` | 小幅修改 — 新增相关类型 |
| `app/core/project-model/projectTypes.ts` | 小幅修改 — 扩展 IntegrationSnapshot / ExportSettingsSnapshot |
| `app/frontend/src/components/ExportCenter.tsx` | 大幅修改 — 预检面板、阶段显示、错误诊断 UI |
| `app/frontend/src/components/settings/ExportSettingsPage.tsx` | 小幅修改 — 新增自动打开剪映开关 |
| `app/frontend/src/components/settings/IntegrationSettingsPage.tsx` | 小幅修改 — 显示检测到的剪映版本 |
| `docs/user/jianying-skill-guide.md` | 小幅修改 — 更新单素材限制说明 |

---

## 11. 实现顺序建议

1. **Phase A — 基础增强**（1-2 天）
   - 4.1 环境预检
   - 4.4 分阶段执行 + 详细日志
   - 4.7 错误分类器（基础版）

2. **Phase B — 体验增强**（1-2 天）
   - 4.2 剪映版本检测
   - 4.5 自动打开剪映
   - 4.6 草稿冲突处理

3. **Phase C — 高级功能**（1-2 天）
   - 4.3 多素材限制验证与解除
   - 4.7 一键诊断包完整版
   - UI  polish 和测试

总计预计 **3-6 天** 完成全部改进。
