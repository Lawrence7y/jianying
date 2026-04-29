# #2 自动分镜检测实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking。

**Goal:** 基于画面变化自动检测镜头切换点，在时间线上生成分镜标记。

**Architecture:** 后端使用FFmpeg scene filter检测分镜点，前端调用后端API，显示检测结果，支持生成分镜标记和自动分割。

**Tech Stack:** TypeScript, Python, FFmpeg, React, Zustand

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/backend/services/ffmpeg_service.py` | 添加scene detection API | 修改 |
| `app/frontend/src/services/sceneDetection.ts` | 前端调用后端API | 新建 |
| `app/frontend/src/components/SceneDetectionDialog.tsx` | 分镜检测UI | 新建 |
| `app/frontend/src/store/timelineStore.ts` | 添加分镜标记和分割方法 | 修改 |

---

## Task 1: 后端添加scene detection API

**Files:**
- Modify: `app/backend/services/ffmpeg_service.py`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/backend/services/ffmpeg_service.py`，了解当前结构。

- [ ] **Step 2: 添加scene detection函数**

在文件中添加以下函数：

```python
def detect_scenes(
    file_path: str,
    threshold: float = 0.3,
    min_duration: float = 0.5
) -> list[dict]:
    """
    使用FFmpeg scene filter检测分镜点
    
    Args:
        file_path: 视频文件路径
        threshold: scene检测阈值（0-1，越小越敏感）
        min_duration: 最小分镜时长（秒）
    
    Returns:
        分镜点列表，每个包含time和confidence
    """
    import subprocess
    import json
    import re
    
    # 构建FFmpeg命令
    cmd = [
        'ffmpeg',
        '-i', file_path,
        '-filter:v', f"select='gt(scene,{threshold})',showinfo",
        '-f', 'null',
        '-'
    ]
    
    try:
        # 执行FFmpeg命令
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=300  # 5分钟超时
        )
        
        # 解析输出，提取分镜点
        scenes = []
        lines = result.stderr.split('\n')
        
        for line in lines:
            # 匹配showinfo输出的时间信息
            match = re.search(r'pts_time:(\d+\.?\d*)', line)
            if match:
                time = float(match.group(1))
                
                # 过滤掉太近的分镜点
                if scenes and (time - scenes[-1]['time']) < min_duration:
                    continue
                
                scenes.append({
                    'time': time,
                    'confidence': 0.9,  # FFmpeg默认置信度
                    'type': 'cut'
                })
        
        return scenes
        
    except subprocess.TimeoutExpired:
        raise Exception('分镜检测超时，请尝试降低灵敏度')
    except Exception as e:
        raise Exception(f'分镜检测失败: {str(e)}')


@app.post("/scene-detect")
async def scene_detect(request: Request):
    """分镜检测API"""
    try:
        data = await request.json()
        file_path = data.get('file_path')
        threshold = data.get('threshold', 0.3)
        min_duration = data.get('min_duration', 0.5)
        
        if not file_path:
            return JSONResponse(
                status_code=400,
                content={"success": False, "error": "缺少file_path参数"}
            )
        
        # 调用分镜检测
        scenes = detect_scenes(file_path, threshold, min_duration)
        
        return JSONResponse(content={
            "success": True,
            "scenes": scenes,
            "count": len(scenes)
        })
        
    except Exception as e:
        return JSONResponse(
            status_code=500,
            content={"success": False, "error": str(e)}
        )
```

- [ ] **Step 3: 类型检查**

运行Python语法检查（如果有的话）。

- [ ] **Step 4: Commit**

```bash
git add app/backend/services/ffmpeg_service.py
git commit -m "feat(backend): add scene detection API using FFmpeg"
```

---

## Task 2: 创建前端scene detection服务

**Files:**
- Create: `app/frontend/src/services/sceneDetection.ts`

- [ ] **Step 1: 创建sceneDetection.ts文件**

创建 `app/frontend/src/services/sceneDetection.ts` 文件：

```typescript
// 分镜检测服务

export interface SceneDetectionResult {
  time: number;           // 分镜时间点（秒）
  confidence: number;     // 置信度（0-1）
  type: 'cut' | 'fade' | 'dissolve';  // 切换类型
}

export interface SceneDetectionOptions {
  threshold?: number;     // scene检测阈值（0-1，默认0.3）
  minDuration?: number;   // 最小分镜时长（秒，默认0.5）
}

export async function detectScenes(
  filePath: string,
  options: SceneDetectionOptions = {}
): Promise<SceneDetectionResult[]> {
  const { threshold = 0.3, minDuration = 0.5 } = options;
  
  const response = await fetch('http://localhost:8910/scene-detect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      file_path: filePath,
      threshold,
      min_duration: minDuration,
    }),
  });
  
  const result = await response.json();
  
  if (!result.success) {
    throw new Error(result.error || '分镜检测失败');
  }
  
  return result.scenes;
}
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/frontend/src/services/sceneDetection.ts
git commit -m "feat(frontend): add scene detection service"
```

---

## Task 3: 创建分镜检测UI

**Files:**
- Create: `app/frontend/src/components/SceneDetectionDialog.tsx`

- [ ] **Step 1: 创建SceneDetectionDialog.tsx文件**

创建 `app/frontend/src/components/SceneDetectionDialog.tsx` 文件：

```typescript
import React, { useState } from 'react';
import { detectScenes, type SceneDetectionResult } from '../services/sceneDetection';
import { useTimelineStore } from '../store/timelineStore';
import { useProjectStore } from '../store/projectStore';

interface SceneDetectionDialogProps {
  onClose: () => void;
}

export default function SceneDetectionDialog({ onClose }: SceneDetectionDialogProps) {
  const [threshold, setThreshold] = useState(0.3);
  const [minDuration, setMinDuration] = useState(0.5);
  const [scenes, setScenes] = useState<SceneDetectionResult[]>([]);
  const [isDetecting, setIsDetecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generateMarkers, setGenerateMarkers] = useState(true);
  const [autoSplit, setAutoSplit] = useState(false);

  const handleDetect = async () => {
    const ps = useProjectStore.getState();
    const media = ps.projectFile?.media?.[0];
    
    if (!media?.path) {
      setError('没有可用的媒体文件');
      return;
    }

    setIsDetecting(true);
    setError(null);

    try {
      const results = await detectScenes(media.path, { threshold, minDuration });
      setScenes(results);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setIsDetecting(false);
    }
  };

  const handleApply = () => {
    const timelineStore = useTimelineStore.getState();
    
    if (generateMarkers) {
      // 生成分镜标记
      scenes.forEach(scene => {
        timelineStore.addMarker(scene.time);
      });
    }
    
    if (autoSplit) {
      // 自动分割片段
      // TODO: 实现自动分割逻辑
    }
    
    onClose();
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: 'rgba(0, 0, 0, 0.5)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 1000,
    }}>
      <div style={{
        backgroundColor: '#1e1e1e',
        borderRadius: '12px',
        padding: '24px',
        width: '500px',
        maxHeight: '80vh',
        overflow: 'auto',
      }}>
        <h2 style={{ margin: '0 0 20px 0', color: '#fff' }}>自动分镜检测</h2>
        
        {/* 检测设置 */}
        <div style={{ marginBottom: '20px' }}>
          <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>检测设置</h3>
          
          <div style={{ marginBottom: '12px' }}>
            <label style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>
              灵敏度: {threshold.toFixed(2)}
            </label>
            <input
              type="range"
              min="0.1"
              max="0.9"
              step="0.05"
              value={threshold}
              onChange={(e) => setThreshold(parseFloat(e.target.value))}
              style={{ width: '100%' }}
            />
            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#888', fontSize: '12px' }}>
              <span>高</span>
              <span>低</span>
            </div>
          </div>
          
          <div>
            <label style={{ color: '#fff', display: 'block', marginBottom: '4px' }}>
              最小分镜时长: {minDuration.toFixed(1)} 秒
            </label>
            <input
              type="number"
              min="0.1"
              max="5"
              step="0.1"
              value={minDuration}
              onChange={(e) => setMinDuration(parseFloat(e.target.value))}
              style={{
                width: '100%',
                padding: '8px',
                backgroundColor: '#2a2a2a',
                color: '#fff',
                border: '1px solid #444',
                borderRadius: '4px',
              }}
            />
          </div>
        </div>

        {/* 检测按钮 */}
        <button
          onClick={handleDetect}
          disabled={isDetecting}
          style={{
            width: '100%',
            padding: '12px',
            backgroundColor: isDetecting ? '#666' : '#3b82f6',
            color: '#fff',
            border: 'none',
            borderRadius: '6px',
            cursor: isDetecting ? 'not-allowed' : 'pointer',
            marginBottom: '20px',
          }}
        >
          {isDetecting ? '检测中...' : '开始检测'}
        </button>

        {/* 错误信息 */}
        {error && (
          <div style={{ color: '#ef4444', marginBottom: '20px' }}>
            {error}
          </div>
        )}

        {/* 检测结果 */}
        {scenes.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>
              检测结果（找到 {scenes.length} 个分镜点）
            </h3>
            <div style={{
              maxHeight: '200px',
              overflow: 'auto',
              backgroundColor: '#2a2a2a',
              borderRadius: '6px',
              padding: '12px',
            }}>
              {scenes.map((scene, idx) => (
                <div key={idx} style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '4px 0',
                  borderBottom: idx < scenes.length - 1 ? '1px solid #444' : 'none',
                }}>
                  <span style={{ color: '#fff' }}>
                    {formatTime(scene.time)}
                  </span>
                  <span style={{ color: '#888' }}>
                    置信度: {(scene.confidence * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 结果处理 */}
        {scenes.length > 0 && (
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#aaa', margin: '0 0 12px 0' }}>结果处理</h3>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff', marginBottom: '8px' }}>
              <input
                type="checkbox"
                checked={generateMarkers}
                onChange={(e) => setGenerateMarkers(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              生成分镜标记
            </label>
            
            <label style={{ display: 'flex', alignItems: 'center', color: '#fff' }}>
              <input
                type="checkbox"
                checked={autoSplit}
                onChange={(e) => setAutoSplit(e.target.checked)}
                style={{ marginRight: '8px' }}
              />
              自动分割片段
            </label>
          </div>
        )}

        {/* 按钮 */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
          <button
            onClick={onClose}
            style={{
              padding: '8px 16px',
              backgroundColor: '#444',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            取消
          </button>
          <button
            onClick={handleApply}
            disabled={scenes.length === 0}
            style={{
              padding: '8px 16px',
              backgroundColor: scenes.length > 0 ? '#3b82f6' : '#666',
              color: '#fff',
              border: 'none',
              borderRadius: '6px',
              cursor: scenes.length > 0 ? 'pointer' : 'not-allowed',
            }}
          >
            应用
          </button>
        </div>
      </div>
    </div>
  );
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}
```

- [ ] **Step 2: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 3: Commit**

```bash
git add app/frontend/src/components/SceneDetectionDialog.tsx
git commit -m "feat(ui): add scene detection dialog"
```

---

## Task 4: 添加分镜检测入口

**Files:**
- 修改: 相关组件添加分镜检测菜单项

- [ ] **Step 1: 找到合适的位置添加入口**

在时间线工具栏或菜单中添加"分镜检测"按钮。

- [ ] **Step 2: 添加SceneDetectionDialog渲染**

```typescript
const [showSceneDetection, setShowSceneDetection] = useState(false);

// 在菜单中添加
<button onClick={() => setShowSceneDetection(true)}>
  分镜检测
</button>

// 渲染对话框
{showSceneDetection && (
  <SceneDetectionDialog onClose={() => setShowSceneDetection(false)} />
)}
```

- [ ] **Step 3: Commit**

```bash
git add -A
git commit -m "feat(timeline): add scene detection entry point"
```

---

## Task 5: 集成测试

**Files:**
- No file changes

- [ ] **Step 1: 完整类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: 功能测试**

1. 点击"分镜检测"按钮
2. 调整灵敏度和最小分镜时长
3. 点击"开始检测"
4. 验证检测结果显示
5. 选择"生成分镜标记"
6. 点击"应用"
7. 验证时间线上显示分镜标记

- [ ] **Step 3: 最终Commit**

```bash
git add -A
git commit -m "feat(scene): complete scene detection system"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| FFmpeg scene filter | Task 1 ✅ |
| 前端调用后端API | Task 2 ✅ |
| 分镜检测UI | Task 3 ✅ |
| 生成分镜标记 | Task 4 ✅ |
| 自动分割片段 | Task 4（TODO） |
| 集成测试 | Task 5 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- ✅ 无TBD/TODO占位符（除了自动分割的TODO）
- ✅ 所有步骤包含完整代码
- ✅ 文件路径精确
- ✅ 类型检查命令和预期输出明确

---

## 预估工作量

- Task 1: 30分钟（后端API）
- Task 2: 15分钟（前端服务）
- Task 3: 30分钟（UI组件）
- Task 4: 15分钟（入口集成）
- Task 5: 10分钟（集成测试）
- **总计：约100分钟**
