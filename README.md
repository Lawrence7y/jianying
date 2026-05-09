# AIEdit — AI 剪辑工作台

AI 驱动的视频剪辑工作台，支持智能转写、文本选片、时间线编辑、AI 指令规划和剪映草稿导出。

## 功能特性

### 核心编辑
- **多素材导入** — 支持视频、音频、图片批量导入
- **语音转写** — 基于 faster-whisper 的本地语音识别，支持中文
- **文本选片** — 从转写文本中选择片段，快速生成时间线
- **时间线编辑** — 多轨道画布编辑器，支持拖拽、裁剪、分割、移动

### AI 智能编辑
- **规则模式** — 关键词匹配的快速指令：
  - 剪气口 — 检测并移除沉默片段
  - 废话检测 — 识别填充词和口头禅
  - 卡点对齐 — 视频片段自动对齐到 BGM 节拍
  - 分镜检测 — 基于画面变化自动切分镜头
  - 风格模仿 — 分析参考视频风格并应用到当前项目
- **LLM 模式** — 自然语言指令，支持多步推理和上下文记忆
- **一键卡点** — 自动检测节拍、对齐片段、添加 BGM、平衡音量

### 导出
- **FFmpeg 导出** — MP4 / MP3 / WAV 格式
- **剪映草稿导出** — 生成剪映专业版可直接打开的草稿文件
- **诊断包** — 导出项目诊断信息用于排查问题

## 技术架构

```
app/
├── frontend/          # Electron + React 前端
│   ├── electron/      # Electron 主进程
│   └── src/           # React 应用
│       ├── components/    # UI 组件
│       │   ├── AIChatPanel.tsx        # AI 指令面板
│       │   ├── TimelinePanel.tsx      # 时间线编辑器
│       │   ├── MediaPanel.tsx         # 素材面板
│       │   ├── SceneDetectionDialog.tsx
│       │   └── StyleTransferDialog.tsx
│       ├── store/         # Zustand 状态管理
│       └── services/      # 后端通信服务
├── core/              # TypeScript 核心库
│   ├── agent-tools/       # AI Agent 工具集
│   │   └── tools/         # 具体工具实现
│   │       ├── beatSyncTools.ts       # 节拍同步
│   │       ├── sceneTools.ts          # 分镜检测
│   │       ├── smartEditTools.ts      # 智能编辑
│   │       ├── styleTools.ts          # 风格分析
│   │       └── timelineActionTools.ts # 时间线操作
│   ├── command-system/    # 指令系统
│   │   ├── commandPlanner.ts      # 规则引擎
│   │   ├── llmPlannerProvider.ts  # LLM 规划器
│   │   └── commandExecutor.ts     # 指令执行器
│   ├── timeline-model/    # 时间线数据模型
│   └── exporters/         # 导出器
│       └── jianying/      # 剪映草稿导出
└── backend/           # Python 后端服务
    ├── main.py            # FastAPI 服务
    └── services/          # 处理服务
        ├── transcribe_service.py   # 语音转写
        ├── beat_service.py         # 节拍检测
        ├── ffmpeg_service.py       # 视频处理
        └── keyframe_service.py     # 关键帧提取
```

## 系统要求

- Windows 10/11 64-bit
- 4GB+ RAM（推荐 8GB）
- 2GB+ 可用磁盘空间

## 外置依赖

需要用户自行安装：

1. **Python 3.10+** — 用于本地转写和后端服务
2. **FFmpeg** — 用于视频/音频导出
3. **faster-whisper**（可选）— 本地语音识别
4. **剪映专业版 5.9+**（可选）— 剪映草稿导出
5. **LLM API key**（可选）— 智能规划模式

## 快速开始

### 安装依赖

```bash
# 前端
cd app/frontend
npm install

# 后端
cd app/backend
pip install -r requirements.txt
```

### 开发模式

```bash
# 启动前端开发服务器
cd app/frontend
npm run dev

# 启动后端服务
cd app/backend
python main.py
```

### 构建发布包

```bash
cd app/frontend
npm run build:renderer
npm run build:electron
npm run dist:win
```

## 使用指南

1. 双击 `AIEdit.exe` 启动应用
2. 选择「新建项目」导入视频/音频素材
3. 在素材面板中选择片段添加到时间线
4. 使用 AI 面板输入指令进行智能编辑
5. 导出为 MP4 或剪映草稿

## AI 指令示例

```
# 规则模式（关键词匹配）
把素材放到时间线上
检测废话和口头禅
把视频片段卡点对齐到BGM
去掉沉默和停顿

# LLM 模式（自然语言）
帮我把开头的介绍部分剪掉
提取所有精彩片段，控制在 60 秒以内
给视频加上节奏感强的 BGM
```

## 文档

- [快速开始](docs/user/quick-start.md)
- [依赖安装](docs/user/dependency-setup.md)
- [导出指南](docs/user/export-guide.md)
- [剪映 Skill 集成](docs/user/jianying-skill-guide.md)
- [常见问题](docs/user/troubleshooting.md)

## 技术栈

| 层级 | 技术 |
|------|------|
| 前端框架 | React 18 + TypeScript |
| 桌面框架 | Electron |
| 状态管理 | Zustand |
| 构建工具 | Vite |
| 后端框架 | FastAPI (Python) |
| 语音识别 | faster-whisper |
| 视频处理 | FFmpeg |
| AI 规划 | 规则引擎 + LLM (OpenAI/Claude) |

## License

Private — All rights reserved.
