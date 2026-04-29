# #12 时间线标记系统实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking。

**Goal:** 在时间线上添加标记点，支持快速定位和导出保留。

**Architecture:** 在Timeline接口中添加markers字段，在TimelinePanel的ruler区域渲染标记，支持点击添加/删除，随项目持久化。

**Tech Stack:** TypeScript, React, Zustand

---

## 文件结构

| 文件 | 职责 | 操作 |
|------|------|------|
| `app/core/timeline-model/types.ts` | TimelineMarker接口，Timeline接口扩展 | 修改 |
| `app/frontend/src/components/TimelinePanel.tsx` | ruler区域渲染标记，点击事件处理 | 修改 |
| `app/frontend/src/store/timelineStore.ts` | 添加addMarker/removeMarker方法 | 修改 |

---

## Task 1: 添加TimelineMarker接口

**Files:**
- Modify: `app/core/timeline-model/types.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/core/timeline-model/types.ts`，找到Timeline接口定义。

- [ ] **Step 2: 添加TimelineMarker接口**

在文件中添加以下接口：

```typescript
// 时间线标记
export interface TimelineMarker {
  id: string;           // 唯一标识
  time: number;         // 标记时间点（秒）
  color: string;        // 标记颜色（默认黄色 '#eab308'）
}
```

- [ ] **Step 3: 扩展Timeline接口**

在Timeline接口中添加markers字段：

```typescript
export interface Timeline {
  // 现有字段...
  markers: TimelineMarker[];  // 时间线标记
}
```

- [ ] **Step 4: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add app/core/timeline-model/types.ts
git commit -m "feat(timeline): add TimelineMarker interface"
```

---

## Task 2: 添加addMarker/removeMarker方法

**Files:**
- Modify: `app/frontend/src/store/timelineStore.ts`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/store/timelineStore.ts`，了解当前结构。

- [ ] **Step 2: 添加addMarker方法**

在store中添加以下方法：

```typescript
addMarker: (time: number) => {
  const ps = useProjectStore.getState();
  const timeline = ps.getTimeline();
  if (!timeline) return;

  // 检查是否已存在相同时间的标记
  const existingMarker = timeline.markers?.find(m => Math.abs(m.time - time) < 0.1);
  if (existingMarker) return; // 已存在，不重复添加

  const newMarker: TimelineMarker = {
    id: `marker_${Date.now()}`,
    time,
    color: '#eab308', // 黄色
  };

  // 添加到markers数组
  if (!timeline.markers) {
    timeline.markers = [];
  }
  timeline.markers.push(newMarker);
  timeline.markers.sort((a, b) => a.time - b.time); // 按时间排序

  ps.markDirty();
},
```

- [ ] **Step 3: 添加removeMarker方法**

在store中添加以下方法：

```typescript
removeMarker: (markerId: string) => {
  const ps = useProjectStore.getState();
  const timeline = ps.getTimeline();
  if (!timeline || !timeline.markers) return;

  timeline.markers = timeline.markers.filter(m => m.id !== markerId);
  ps.markDirty();
},
```

- [ ] **Step 4: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 5: Commit**

```bash
git add app/frontend/src/store/timelineStore.ts
git commit -m "feat(timeline): add addMarker/removeMarker methods"
```

---

## Task 3: 在ruler区域渲染标记

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: 读取当前文件内容**

读取 `app/frontend/src/components/TimelinePanel.tsx`，找到ruler渲染逻辑。

- [ ] **Step 2: 添加标记渲染函数**

在组件中添加以下函数：

```typescript
// 渲染时间线标记
function renderMarkers(markers: TimelineMarker[], scrollLeft: number, pxPerSec: number) {
  return markers.map(marker => {
    const x = marker.time * pxPerSec - scrollLeft;
    return (
      <div
        key={marker.id}
        style={{
          position: 'absolute',
          left: x - 6,
          top: RULER_HEIGHT - 16,
          width: 12,
          height: 12,
          backgroundColor: marker.color,
          transform: 'rotate(45deg)',
          cursor: 'pointer',
          zIndex: 10,
        }}
        title={`${formatRuler(marker.time)}`}
        onClick={(e) => {
          e.stopPropagation();
          // 删除标记
          const timelineStore = useTimelineStore.getState();
          timelineStore.removeMarker(marker.id);
        }}
      />
    );
  });
}
```

- [ ] **Step 3: 在ruler区域调用渲染函数**

在ruler的JSX中，添加标记渲染：

```typescript
<div style={{ position: 'relative', height: RULER_HEIGHT, backgroundColor: '#1e1e1e' }}>
  {/* 现有ruler刻度渲染... */}
  
  {/* 时间线标记 */}
  {timeline?.markers && renderMarkers(timeline.markers, scrollLeft, pxPerSec)}
</div>
```

- [ ] **Step 4: 添加点击ruler添加标记的逻辑**

在ruler的onClick事件中，添加标记逻辑：

```typescript
onClick={(e) => {
  const rect = e.currentTarget.getBoundingClientRect();
  const x = e.clientX - rect.left + scrollLeft;
  const time = x / pxPerSec;
  
  // 检查点击位置是否已有标记
  const existingMarker = timeline?.markers?.find(m => Math.abs(m.time - time) < 0.1);
  if (!existingMarker) {
    // 添加标记
    const timelineStore = useTimelineStore.getState();
    timelineStore.addMarker(time);
  }
}}
```

- [ ] **Step 5: 类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 6: Commit**

```bash
git add app/frontend/src/components/TimelinePanel.tsx
git commit -m "feat(ui): render markers in ruler area"
```

---

## Task 4: 确保markers随项目持久化

**Files:**
- 检查现有代码，确保markers字段被正确序列化/反序列化

- [ ] **Step 1: 检查项目保存逻辑**

读取 `app/frontend/src/store/projectStore.ts`，确认timeline保存时包含markers字段。

- [ ] **Step 2: 检查项目加载逻辑**

确认项目加载时，markers字段被正确读取。

- [ ] **Step 3: 测试持久化**

1. 添加几个标记
2. 保存项目
3. 重新加载项目
4. 验证标记是否保留

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat(timeline): ensure markers persist with project"
```

---

## Task 5: 集成测试

**Files:**
- No file changes

- [ ] **Step 1: 完整类型检查**

Run: `cd app/frontend && npx tsc --noEmit`
Expected: 0 errors

- [ ] **Step 2: 功能测试**

1. 点击ruler区域添加标记
2. 验证标记显示为黄色菱形
3. 点击标记删除
4. 保存/加载项目验证持久化

- [ ] **Step 3: 最终Commit**

```bash
git add -A
git commit -m "feat(timeline): complete timeline markers system"
```

---

## 自检

### 1. Spec覆盖检查

| Spec要求 | 对应任务 |
|---------|---------|
| TimelineMarker接口 | Task 1 ✅ |
| addMarker/removeMarker方法 | Task 2 ✅ |
| ruler区域渲染标记 | Task 3 ✅ |
| 点击添加/删除 | Task 3 ✅ |
| 标记持久化 | Task 4 ✅ |
| 集成测试 | Task 5 ✅ |

**覆盖完整，无遗漏。**

### 2. Placeholder扫描

- ✅ 无TBD/TODO占位符
- ✅ 所有步骤包含完整代码
- ✅ 文件路径精确
- ✅ 类型检查命令和预期输出明确

---

## 预估工作量

- Task 1: 10分钟（接口定义）
- Task 2: 15分钟（store方法）
- Task 3: 30分钟（UI渲染和交互）
- Task 4: 15分钟（持久化验证）
- Task 5: 10分钟（集成测试）
- **总计：约80分钟**
