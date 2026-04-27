# 依赖安装与配置

AI 剪辑工作台依赖以下外部组件才能正常运行。本文档逐一说明如何安装和验证。

---

## FFmpeg

FFmpeg 是音视频处理的核心依赖（导出、转码等操作都需要）。

### 安装步骤

1. 访问 [FFmpeg 官网](https://ffmpeg.org/download.html) 下载 Windows 版本
2. 解压到任意目录，例如 `C:\ffmpeg`
3. 将 `C:\ffmpeg\bin` 目录添加到系统 PATH 环境变量

### 验证

```text
ffmpeg -version
```

应显示 FFmpeg 版本信息。

### 路径配置

如果未添加到 PATH，可在「设置 → 集成」的 **FFmpeg 路径** 输入框中指定 `ffmpeg.exe` 的完整路径，或点击「选择文件」定位。

## Python 3.10+

Python 用于运行后端服务和 AI 模型（faster-whisper 等）。

### 安装步骤

1. 访问 [Python 官网](https://www.python.org/downloads/) 下载 Python 3.10 或更高版本
2. 安装时务必勾选「Add Python to PATH」
3. 完成安装

### 验证

```text
python --version
```

应显示 Python 3.10.x 或更高版本。

### 路径配置

在「设置 → 集成」的 **Python 环境路径** 中可指定自定义 Python 路径（如使用虚拟环境）。

## Backend

后端服务（FastAPI + Uvicorn）在应用启动时自动运行。首次启动时应用会尝试自动检测和启动后端。

### 手动检查

在「设置 → 集成」中点击「一键检测全部」，查看「后端服务」项的状态：

- ✅ **后端目录正常**：表示后端代码和依赖就绪
- ⚠️ **部分 Python 依赖未安装**：需安装 `fastapi` 和 `uvicorn`

### 安装后端依赖

```text
pip install fastapi uvicorn
```

## faster-whisper

faster-whisper 是本地语音转写引擎，用于将视频中的语音转换为文字。

### 安装

```text
pip install faster-whisper
```

### 验证

在「设置 → 集成」中点击「一键检测全部」，查看 **faster-whisper** 项状态。

如显示「faster-whisper 未安装」，运行上述安装命令后重新检测。

## 剪映 5.9+

剪映专业版用于草稿导出（可选依赖，仅在使用「剪映草稿」导出时需要）。

### 安装

从 [剪映官网](https://jyy.capcut.com/) 下载并安装剪映专业版 5.9 或更高版本。

### 路径配置

默认安装路径通常为：

```text
C:\Program Files\JianyingPro\JianyingPro.exe
```

如果安装在其他位置，在「设置 → 集成」的 **剪映路径** 中指定 `JianyingPro.exe` 的完整路径。

## LLM API Key

AI 智能剪辑功能（AI 命令、文本选片等）需要 LLM API Key。

### 格式

```text
sk-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

### 配置方式

1. 打开「设置 → 集成」
2. 在 **API Key** 行点击「设置」按钮
3. 在弹出的对话框中输入你的 API Key
4. 可选：修改 **LLM Base URL**（默认 `https://api.openai.com/v1`）和 **LLM Model**（默认 `gpt-4o`）
5. 点击「测试连接」验证配置是否正确

## 各依赖默认路径与检测方法

| 依赖 | 默认检测路径 | 检测方法 |
|------|-------------|----------|
| FFmpeg | `ffmpeg`（PATH）/ 用户配置路径 | `ffmpeg -version` |
| Python | `py` → `python` → `python3` | `python --version` |
| faster-whisper | Python 环境下 | `python -c "import faster_whisper"` |
| Backend | 用户配置目录 | 检查 `main.py` + `fastapi`/`uvicorn` |
| 剪映 | 用户配置路径 | 检查 `JianyingPro.exe` 是否存在 |
| LLM API | 用户配置 URL | HTTP GET `{base_url}/models` |
| 缓存/导出目录 | 用户配置路径 | 检查目录是否可写 |

在「设置 → 集成」中点击「一键检测全部」可一次性检查所有依赖的状态。
