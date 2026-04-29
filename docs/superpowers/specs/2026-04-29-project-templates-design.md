# #14 项目模板系统设计文档

> **目标:** 预设项目模板 + 用户自定义模板，新建项目时自动配置。

## 背景

用户需要快速创建不同类型的项目（抖音/YouTube/小红书等），每个项目有不同的：
- 分辨率和帧率
- 字幕样式
- BGM轨道配置
- 导出预设

手动配置这些参数很繁琐，需要模板系统。

## 设计目标

1. **预设模板**：提供3-5个常用模板（抖音/YouTube/小红书等）
2. **自定义模板**：支持用户保存/加载/删除自定义模板
3. **完整配置**：模板包含项目设置+字幕样式+BGM轨道+导出预设
4. **快速应用**：新建项目时选择模板，自动配置

## 数据结构

### ProjectTemplate接口

```typescript
interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;           // 模板图标（emoji）
  isPreset: boolean;      // 是否预设模板
  config: TemplateConfig;
}
```

### TemplateConfig接口

```typescript
interface TemplateConfig {
  // 项目设置
  project: {
    width: number;
    height: number;
    fps: number;
    name: string;
  };
  // 字幕样式
  subtitleStyle: {
    fontSize: number;
    fontFamily: string;
    color: string;
    backgroundColor: string;
    position: 'top' | 'bottom' | 'center';
  };
  // BGM轨道
  bgmTrack: {
    enabled: boolean;
    defaultVolume: number;
  };
  // 导出预设
  exportPreset: {
    format: 'mp4' | 'mov';
    quality: 'high' | 'medium' | 'low';
    bitrate: string;
  };
}
```

## 预设模板

| 模板ID | 名称 | 分辨率 | 帧率 | 说明 |
|--------|------|--------|------|------|
| douyin | 抖音竖屏 | 1080x1920 | 30fps | 9:16竖屏，适合短视频 |
| youtube | YouTube横屏 | 1920x1080 | 30fps | 16:9横屏，适合长视频 |
| xiaohongshu | 小红书方屏 | 1080x1080 | 30fps | 1:1方屏，适合图文 |
| bilibili | B站横屏 | 1920x1080 | 60fps | 16:9高帧率，适合游戏/动画 |
| general | 通用竖屏 | 720x1280 | 30fps | 9:16低分辨率，适合快速预览 |

## 用户自定义模板

### 操作

- **保存**：将当前项目配置保存为模板
- **加载**：从模板列表中选择自定义模板
- **删除**：删除自定义模板

### 存储位置

- 预设模板：硬编码在 `app/core/templates/presets.ts`
- 自定义模板：存储在 `localStorage` 的 `aiedit_custom_templates` 键

## 模板选择UI

### 对话框布局

```
┌─────────────────────────────────────────────┐
│ 选择项目模板                                 │
├─────────────────────────────────────────────┤
│ 预设模板                                     │
│ ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐ ┌─────┐    │
│ │ 抖音 │ │YouTube│ │小红书│ │ B站 │ │通用 │    │
│ └─────┘ └─────┘ └─────┘ └─────┘ └─────┘    │
├─────────────────────────────────────────────┤
│ 自定义模板                                   │
│ ┌─────┐ ┌─────┐                             │
│ │我的模板1│ │我的模板2│                         │
│ └─────┘ └─────┘                             │
├─────────────────────────────────────────────┤
│                          [取消] [创建项目]   │
└─────────────────────────────────────────────┘
```

### 交互流程

1. 用户点击"新建项目"
2. 显示模板选择对话框
3. 用户选择模板（预设或自定义）
4. 点击"创建项目"
5. 应用模板配置，创建新项目

## 文件改动

| 文件 | 改动内容 |
|------|---------|
| `app/core/templates/types.ts` | 模板类型定义 |
| `app/core/templates/presets.ts` | 预设模板定义 |
| `app/frontend/src/store/templateStore.ts` | 模板状态管理 |
| `app/frontend/src/components/TemplateSelector.tsx` | 模板选择UI |
| `app/frontend/src/components/FirstLaunchWizard.tsx` | 集成模板选择 |

## 不在范围

- 模板导入/导出
- 模板分享（云端）
- 模板编辑器
- 模板预览（实时预览模板效果）

## 测试策略

1. **单元测试**：预设模板加载、自定义模板CRUD
2. **集成测试**：模板选择、项目创建、配置应用
3. **UI测试**：对话框显示、模板选择、创建确认

## 回滚方案

如果出现问题：
1. 移除模板选择对话框
2. 恢复默认的新建项目流程
