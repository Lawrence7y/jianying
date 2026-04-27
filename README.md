# AIEdit v1.0.0-preview.1 — AI 剪辑工作台

AI 驱动的剪映级工作流编辑器。支持智能转写、文本选片、时间线编辑、FFmpeg 导出和剪映 Skill 集成。

> ⚠️ Lite 版本 — 不内嵌 Python / FFmpeg / Whisper 模型 / 剪映

## 系统要求
- Windows 10/11 64-bit
- 4GB+ RAM（推荐 8GB）
- 2GB+ 可用磁盘空间

## 外置依赖
需要用户自行安装：
1. **Python 3.10+** — 用于本地转写服务
2. **FFmpeg** — 用于视频/音频导出
3. **faster-whisper**（可选）— 本地语音识别
4. **剪映专业版 5.9+**（可选）— 剪映草稿导出
5. **LLM API key**（可选）— 智能规划模式

详见 [docs/user/dependency-setup.md](docs/user/dependency-setup.md)。

## 快速开始
1. 下载并解压发布包
2. 双击 `AIEdit.exe`
3. 选择「新建项目」或「打开示例项目」
4. 详见 [docs/user/quick-start.md](docs/user/quick-start.md)

## 功能
- 多素材导入与批量转写
- 文本选片（跨素材选择）
- 时间线编辑（三种添加顺序）
- AI 指令（规则模式 + LLM 模式）
- FFmpeg 导出（MP4/MP3/WAV）
- 剪映 Skill / JyProject 草稿导出
- 诊断包导出

## 无依赖时
应用进入 degraded mode，核心编辑功能可用，但转写/导出功能受限。

## 构建
```bash
cd app/frontend
npm install
npm run build:renderer
npm run build:electron
npm run dist:win
```

## 验证的版本
- 开发环境: Windows 10/11, Node 18+, Python 3.10+
- 运行环境: Windows 10/11 64-bit

## 文档
- [快速开始](docs/user/quick-start.md)
- [依赖安装](docs/user/dependency-setup.md)
- [导出指南](docs/user/export-guide.md)
- [剪映 Skill 集成](docs/user/jianying-skill-guide.md)
- [常见问题](docs/user/troubleshooting.md)
