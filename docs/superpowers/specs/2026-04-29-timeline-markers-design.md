# #12 时间线标记系统设计文档

> **目标:** 在时间线上添加标记点，支持快速定位和导出保留。

## 背景

用户需要在时间线上添加标记点，用于标记高光、转场、重点等位置。标记应该：
- 显示在ruler区域（时间线上方）
- 支持点击添加/删除
- 随项目保存/加载

## 设计目标

1. **简单标记**：支持一种通用标记（黄色菱形）
2. **ruler区域显示**：标记显示在时间线上方的ruler区域
3. **点击操作**：点击ruler添加标记，点击标记删除
4. **持久化**：标记随项目保存/加载

## 数据结构

### TimelineMarker接口

```typescript
interface TimelineMarker {
  id: string;           // 唯一标识
  time: number;         // 标记时间点（秒）
  color: string;        // 标记颜色（默认黄色 '#eab308'）
}
```

### Timeline接口扩展

在 `Timeline` 接口中添加 `markers` 字段：

```typescript
interface Timeline {
  // 现有字段...
  markers: TimelineMarker[];  // 时间线标记
}
```

## UI设计

### 标记样式

- **形状**：菱形（◇）
- **颜色**：黄色（#eab308）
- **大小**：12x12像素
- **位置**：ruler区域底部，对齐时间点

### 交互效果

- **鼠标悬停**：显示时间提示（如 "1:23"）
- **鼠标点击**：删除标记
- **光标样式**：悬停时显示pointer

### 渲染位置

在ruler区域的底部渲染标记，不遮挡时间刻度。

## 操作逻辑

### 添加标记

1. 用户点击ruler区域（非标记位置）
2. 计算点击位置对应的时间点
3. 创建新标记，添加到timeline.markers
4. 标记按时间排序

### 删除标记

1. 用户点击已有标记
2. 从timeline.markers中移除该标记
3. 更新UI

### 标记持久化

- **保存**：markers随timeline一起保存到项目文件
- **加载**：从项目文件中读取markers
- **默认值**：新项目markers为空数组

## 文件改动

| 文件 | 改动内容 |
|------|---------|
| `app/core/timeline-model/types.ts` | 添加TimelineMarker接口，扩展Timeline接口 |
| `app/frontend/src/components/TimelinePanel.tsx` | ruler区域渲染标记，点击事件处理 |
| `app/frontend/src/store/timelineStore.ts` | 添加addMarker/removeMarker方法 |

## 不在范围

- 标记分类（高光/转场/重点）
- 标记导出到剪映/MP4
- 标记快捷键
- 标记列表面板

## 测试策略

1. **单元测试**：addMarker/removeMarker方法
2. **集成测试**：标记渲染、点击交互
3. **持久化测试**：保存/加载项目后标记保留
