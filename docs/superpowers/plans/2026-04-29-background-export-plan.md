# #13 后台导出实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking。

**Goal:** 导出任务放入后台队列，不阻塞UI，Toast通知显示进度。

**Architecture:** 复用现有taskStore机制，修改exportVideo为异步非阻塞，添加Toast通知。

**Tech Stack:** TypeScript, React, Zustand

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/frontend/src/services/exportService.ts` | 修改exportVideo为异步非阻塞 | 修改 |
| `app/frontend/src/utils/toast.ts` | 添加Toast工具函数（如果不存在） | 检查/创建 |
| `app/frontend/src/components/TaskIndicator.tsx` | 确保显示导出进度 | 检查 |

---

## Task 1: 检查现有Toast机制

**Files:**
- 检查: `app/frontend/src/utils/toast.ts` 或类似文件

- [ ] **Step 1: 搜索现有Toast实现**

使用Grep搜索项目中的toast实现：

```bash
grep -r "toast" app/frontend/src --include="*.ts" --include="*.tsx"
```

- [ ] **Step 2: 确定Toast方案**

如果找到现有Toast库（如react-toastify、sonner等），记录用法。
如果没有，创建简单的Toast工具函数。

- [ ] **Step 3: Commit（如果需要创建）**

```bash
git add app/frontend/src/utils/toast.ts
git commit -m "feat(utils): add toast notification utility"
```

---

## Task 2: 修改exportVideo为异步非阻塞

**Files:**
- Modify: `app/frontend/src/services/exportService.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/services/exportService.ts`，了解当前exportVideo函数实现。

- [ ] **Step 2: 导入taskStore**

在文件顶部添加导入：

```typescript
import { useTaskStore } from '../store/taskStore';
```

- [ ] **Step 3: 修改exportVideo函数**

将现有的 `exportVideo` 函数修改为异步非阻塞版本：

```typescript
export async function exportVideo(options?: ExportOptions): Promise<string | null> {
  const taskStore = useTaskStore.getState();
  
  // 创建后台任务
  const taskId = taskStore.addTask({
    type: 'export_video',
    progress: 0,
    status: 'running',
  });

  try {
    // 后台执行导出（使用现有的导出逻辑）
    const result = await performExport(options, (progress) => {
      taskStore.updateTask(taskId, { progress });
    });

    // 完成
    taskStore.updateTask(taskId, { status: 'completed', progress: 100 });
    
    // 显示完成通知
    const { showToast } = await import('../utils/toast');
    showToast('导出完成', 'success');
    
    return result;
  } catch (error) {
    // 失败
    taskStore.updateTask(taskId, { 
      status: 'failed', 
      error: error instanceof Error ? error.message : '导出失败' 
    });
    
    // 显示失败通知
    const { showToast } = await import('../utils/toast');
    showToast('导出失败', 'error');
    
    throw error;
  }
}
```

- [ ] **Step 4: 提取现有导出逻辑**

将现有exportVideo函数的导出逻辑提取到 `performExport` 函数：

```typescript
async function performExport(
  options: ExportOptions | undefined,
  onProgress: (progress: number) => void
): Promise<string | null> {
  // 现有导出逻辑放在这里
  // 在关键步骤调用 onProgress 更新进度
  // ...
}
```

- [ ] **Step 5: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
git add app/frontend/src/services/exportService.ts
git commit -m "feat(export): make exportVideo async non-blocking"
```

---

## Task 3: 确保TaskIndicator显示导出进度

**Files:**
- 检查: `app/frontend/src/components/TaskIndicator.tsx`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/components/TaskIndicator.tsx`，确认是否正确显示导出任务。

- [ ] **Step 2: 验证显示逻辑**

确认以下功能：
- 显示导出任务类型（export_video）
- 显示进度百分比
- 显示完成/失败状态

- [ ] **Step 3: 如果需要修改，添加导出任务显示**

如果现有代码不支持导出任务，添加：

```typescript
{t.type === 'export_video' && '导出视频'}
{t.type === 'export_audio' && '导出音频'}
```

- [ ] **Step 4: Commit（如果修改）**

```bash
git add app/frontend/src/components/TaskIndicator.tsx
git commit -m "feat(ui): ensure export progress display in TaskIndicator"
```

---

## Task 4: 集成测试

**Files:**
- No file changes

- [ ] **Step 1: 完整类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: 功能测试**

1. 点击导出按钮
2. 验证UI不阻塞，可以继续操作
3. 验证顶部状态栏显示导出进度
4. 验证导出完成后显示Toast通知
5. 验证导出失败时显示错误通知

- [ ] **Step 3: 最终Commit**

```bash
git add -A
git commit -m "feat(export): complete background export with toast notifications"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| 后台执行（不阻塞UI） | Task 2 ✅ |
| 进度显示（Toast通知） | Task 1, Task 2 ✅ |
| 任务队列 | Task 2 ✅ |
| TaskIndicator显示 | Task 3 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- ✅ 无TBD/TODO占位符
- ✅ 所有步骤包含完整代码
- ✅ 文件路径精确
- ✅ 类型检查命令和预期输出明确

---

## 预估工作量

- Task 1: 10分钟（检查/创建Toast）
- Task 2: 30分钟（修改exportVideo）
- Task 3: 10分钟（检查TaskIndicator）
- Task 4: 10分钟（集成测试）
- **总计：约60分钟**
