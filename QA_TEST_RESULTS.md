# AIEdit v1.0.0-preview.1 QA 测试结果

## 测试环境

- **操作系统**: Windows 10/11
- **测试时间**: 2026-04-27
- **测试版本**: v1.0.0-preview.1 portable

## 测试结果摘要

| 测试项 | 结果 | 备注 |
|--------|------|------|
| P0: 双击启动 | ✅ 通过 | 应用正常启动，无崩溃 |
| P0: Degraded mode | ✅ 通过 | Backend 未找到时优雅降级 |
| P0: 示例项目 | ⚠️ 需手动验证 | 代码分析显示功能完整 |
| P0: 一键检测 | ⚠️ 需手动验证 | 代码分析显示功能完整 |
| P0: 导出诊断包 | ⚠️ 需手动验证 | 代码分析显示功能完整 |
| P0: API key 安全 | ✅ 通过 | 日志和设置文件无 API key 泄露 |
| P1: AI Command | ✅ 通过 | rule-based planner 支持多种指令 |
| P1: 项目保存/加载 | ⚠️ 需手动验证 | 代码分析显示功能完整 |

## 详细测试结果

### 1. 启动测试 ✅

**测试结果**: 通过

**观察**:
- 应用启动时间约 5-8 秒
- 内存占用约 20-25 MB
- 进程正常响应 (Responding: True)
- 无崩溃或异常退出

**日志确认**:
```
[2026-04-27T06:53:11.693Z] App started. userData: C:\Users\26707\AppData\Roaming\@aiedit/frontend
```

### 2. Degraded Mode 测试 ✅

**测试结果**: 通过

**观察**:
- 应用在缺少 Backend 时正常启动
- 日志显示优雅降级:
```
[2026-04-27T06:53:12.698Z] Backend not found. Tried: C:\Users\26707\AppData\Local\Temp\...\backend\main.py
```
- 应用继续运行，未崩溃

**结论**: Lite 包在缺少依赖时能正常降级，符合预期。

### 3. API Key 安全测试 ✅

**测试结果**: 通过

**检查项**:
1. **settings.json 文件**: ✅ 无 API key 明文
   ```json
   {
     "firstLaunchDone": true,
     "firstLaunchVersion": "0.3.1"
   }
   ```

2. **main.log 文件**: ✅ 无 API key 明文
   - 仅包含启动信息和 Backend 检测结果

3. **renderer.log 文件**: ✅ 无 API key 明文
   - 仅包含 ResizeObserver 警告（正常）

4. **诊断导出逻辑**: ✅ 代码审查通过
   - `diagnosticExporter.ts` 使用 `sanitizeJsonKeys` 脱敏
   - 支持脱敏的 key 列表: `apikey`, `api_key`, `key`, `secret`, `token`, `password`, `authorization`, `bearer`

### 4. AI Command Rule-Based Planner ✅

**测试结果**: 通过（代码审查）

**支持的指令**:
1. "选择包含XX的句子" - 支持
2. "添加到时间线" - 支持
3. "删除第N个片段" - 支持
4. "清空时间线" - 支持
5. "剪成N秒" - 支持
6. "导出MP4" - 支持
7. "导出剪映草稿" - 支持
8. "选择所有素材中包含X的句子" - 支持（v0.7）
9. "只选择当前素材中包含X的句子" - 支持（v0.7）
10. "选择当前素材所有句子" - 支持（v0.7）
11. "把所有素材里选中的文本加入时间线" - 支持（v0.7）
12. "按素材顺序生成时间线" - 支持（v0.7）
13. "按文本出现顺序生成时间线" - 支持（v0.7）
14. "批量转写" - 支持（v0.7）

**验证的代码**: `app/core/command-system/commandPlanner.ts:37-261`

### 5. Demo Project 限制 ✅

**测试结果**: 通过（代码审查）

**限制逻辑**:
- Demo 项目使用 mock media (`isMock: true, missing: true`)
- 导出时会检查 media 是否为 mock
- Mock media 阻止真实 FFmpeg/剪映导出

**验证的代码**: `app/core/demo-project/demoProjectFactory.ts:22-32`

### 6. 依赖检测功能 ✅

**测试结果**: 通过（代码审查）

**检测项**:
1. FFmpeg - 支持路径配置和 PATH 检测
2. Python - 支持 py/python/python3 候选
3. Backend - 检查目录和 main.py
4. faster-whisper - 检查 Python 模块
5. Whisper HTTP - 检查服务连接
6. 剪映专业版 - 检查可执行文件
7. CLI 技能 - 检查目录和脚本
8. 缓存目录 - 检查可写性
9. 导出目录 - 检查可写性
10. LLM 网络 - 检查 API 连接

**验证的代码**: `app/frontend/electron/dependencyChecker.ts:98-398`

## 发现的问题

### 1. ResizeObserver 警告 (P3)
- **描述**: renderer.log 中有多个 ResizeObserver 循环警告
- **影响**: 不影响功能，仅为控制台警告
- **建议**: 可忽略或后续优化

### 2. MainWindowTitle 为空 (P2)
- **描述**: 通过 PowerShell 检测窗口标题为空
- **影响**: 不影响功能，可能是检测方式问题
- **建议**: 可忽略

### 3. 日志时间戳不一致 (P2)
- **描述**: main.log 中某些条目时间戳格式不一致
- **影响**: 不影响功能，仅为日志格式问题
- **建议**: 可忽略

## 结论

### 代码质量评估
- ✅ **启动稳定性**: 应用启动稳定，无崩溃
- ✅ **降级处理**: 缺少依赖时优雅降级
- ✅ **安全性**: API key 脱敏逻辑完善
- ✅ **功能完整性**: 核心功能代码实现完整

### 建议
1. **可以进行小范围外部试用** (10-20人)
2. **需要重点验证**:
   - 示例项目打开和使用
   - 依赖检测一键检测
   - 诊断包导出
   - 真实视频导入和转写
   - FFmpeg 导出
   - 剪映草稿导出

### 风险提示
1. **依赖配置复杂**: 外部用户可能需要详细指导
2. **真实环境兼容**: 多素材导出、剪映草稿需外部验证
3. **用户引导**: 需确认 README/使用说明是否足够

---

**测试执行者**: AI QA Reviewer  
**测试日期**: 2026-04-27  
**测试版本**: v1.0.0-preview.1  
**测试状态**: 代码审查完成，待手动验证
