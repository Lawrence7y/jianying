# #13 后台导出设计文档

> **目标:** 导出任务放入后台队列，不阻塞UI，Toast通知显示进度。

## 背景

当前导出逻辑是同步阻塞的：
- `exportVideo` 函数执行期间，UI无法交互
- 用户必须等待导出完成才能继续操作
- 没有进度反馈

需要改为后台异步执行，让用户可以继续其他操作。

## 设计目标

1. **后台执行**：导出任务放入后台队列，不阻塞UI
2. **进度显示**：Toast通知显示导出进度
3. **用户操作**：导出期间用户可以继续其他操作

## 当前架构

### 现有组件

- `taskStore.ts`：任务队列机制，支持添加/更新/删除任务
- `TaskIndicator.tsx`：显示任务进度（顶部状态栏）
- `exportService.ts`：导出逻辑（当前是同步阻塞）
- `ExportCenter.tsx`：导出UI（当前会阻塞交互）

### 现有任务类型

```typescript
interface Task {
  id: string;
  type: 'transcribe' | 'export_video' | 'export_audio' | 'import';
  progress: number;
  status: 'running' | 'completed' | 'failed';
  error?: string;
}
```

## 设计方案

### 核心思路

复用现有 `taskStore` 机制，将导出任务添加到后台队列，使用现有Toast通知显示进度。

### 修改1：exportService.ts

将 `exportVideo` 函数改为异步非阻塞：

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
    // 后台执行导出
    const result = await performExport(options, (progress) => {
      taskStore.updateTask(taskId, { progress });
    });

    // 完成
    taskStore.updateTask(taskId, { status: 'completed', progress: 100 });
    
    // 显示完成通知
    showToast('导出完成', 'success');
    
    return result;
  } catch (error) {
    // 失败
    taskStore.updateTask(taskId, { 
      status: 'failed', 
      error: error instanceof Error ? error.message : '导出失败' 
    });
    
    // 显示失败通知
    showToast('导出失败', 'error');
    
    throw error;
  }
}
```

### 修改2：TaskIndicator.tsx

确保 `TaskIndicator` 组件正确显示导出任务进度。

现有代码已经支持，只需确认：
- 显示导出任务类型
- 显示进度百分比
- 显示完成/失败状态

### Toast通知

使用现有的Toast机制（如果存在），或添加简单的Toast组件：

```typescript
function showToast(message: string, type: 'success' | 'error' | 'info') {
  // 使用现有的toast库或自定义实现
  toast[type](message);
}
```

## 文件改动

| 文件 | 改动内容 |
|------|---------|
| `app/frontend/src/services/exportService.ts` | 修改exportVideo为异步非阻塞，添加任务队列 |
| `app/frontend/src/components/TaskIndicator.tsx` | 确保显示导出进度（可能无需修改） |
| `app/frontend/src/utils/toast.ts` | 添加简单的Toast工具函数（如果不存在） |

## 不在范围

- 多任务并行导出
- 导出任务暂停/恢复/取消
- 导出队列管理UI
- 导出进度详细面板

## 测试策略

1. **单元测试**：exportVideo函数异步执行
2. **集成测试**：任务队列、进度更新、Toast通知
3. **用户体验测试**：导出期间可以继续其他操作

## 回滚方案

如果出现问题：
1. 恢复exportVideo为同步阻塞版本
2. 移除任务队列逻辑
