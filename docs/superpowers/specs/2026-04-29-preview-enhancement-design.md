# 子项目D: 预览增强 设计文档

> **目标:** 增强视频预览和时间线的功能，添加字幕渲染、波形显示、播放速度/音量控制、逐帧步进。

## 决策记录

| 决策 | 选择 |
|------|------|
| 范围 | 全部5个功能都做 |

## 1. 字幕渲染

### 方案：Canvas叠加层

在 `<video>` 元素上方叠加一个透明Canvas，实时绘制当前时间点的字幕文本。

### 实现细节

```typescript
// PreviewPanel.tsx 新增
const subtitleCanvasRef = useRef<HTMLCanvasElement>(null);

useEffect(() => {
  const canvas = subtitleCanvasRef.current;
  if (!canvas) return;
  const ctx = canvas.getContext('2d')!;

  // 查找当前时间的字幕clip
  const subtitleClip = findSubtitleClipAtTime(timeline, currentTime);

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (subtitleClip) {
    const text = subtitleClip.text;
    const fontSize = canvas.height * 0.05;
    ctx.font = `bold ${fontSize}px "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    // 黑色描边
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
    ctx.lineWidth = 3;
    ctx.strokeText(text, canvas.width / 2, canvas.height * 0.9);

    // 白色填充
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, canvas.width / 2, canvas.height * 0.9);
  }
}, [currentTime, timeline]);
```

### 字幕查找函数

```typescript
// previewMapper.ts 新增
export function findSubtitleClipAtTime(timeline: Timeline, time: number): Clip | null {
  const subtitleTrack = timeline.tracks.find(t => t.type === 'subtitle');
  if (!subtitleTrack) return null;
  return subtitleTrack.clips.find(c => time >= c.timelineIn && time < c.timelineOut) || null;
}
```

### CSS布局

```css
.preview-container { position: relative; }
.preview-container canvas.subtitle-overlay {
  position: absolute;
  bottom: 0; left: 0; right: 0;
  height: 100%;
  pointer-events: none;
  z-index: 2;
}
```

## 2. 波形显示

### 方案：Web Audio API解码 + Canvas绘制

### 实现细节

**波形数据提取：**
```typescript
// TimelinePanel.tsx 或 新建 waveformUtils.ts
async function extractWaveform(file: string): Promise<Float32Array> {
  const response = await fetch(`file:///${file}`);
  const arrayBuffer = await response.arrayBuffer();
  const audioCtx = new AudioContext();
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  const rawData = audioBuffer.getChannelData(0);
  const samples = 1000; // 每个clip的采样点数
  const blockSize = Math.floor(rawData.length / samples);
  const filteredData = new Float32Array(samples);

  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (let j = 0; j < blockSize; j++) {
      sum += Math.abs(rawData[i * blockSize + j]);
    }
    filteredData[i] = sum / blockSize;
  }
  return filteredData;
}
```

**波形缓存：**
```typescript
const waveformCache = useRef<Map<string, Float32Array>>(new Map());

async function getWaveformData(filePath: string): Promise<Float32Array> {
  if (waveformCache.current.has(filePath)) {
    return waveformCache.current.get(filePath)!;
  }
  const data = await extractWaveform(filePath);
  waveformCache.current.set(filePath, data);
  return data;
}
```

**Canvas绘制：**
```typescript
function drawWaveform(ctx: CanvasRenderingContext2D, data: Float32Array,
  x: number, y: number, width: number, height: number, color: string) {

  const centerY = y + height / 2;
  ctx.fillStyle = color;
  ctx.globalAlpha = 0.6;

  const step = Math.ceil(data.length / width);
  for (let i = 0; i < width; i++) {
    const idx = Math.min(i * step, data.length - 1);
    const amplitude = data[idx] * height / 2;
    ctx.fillRect(x + i, centerY - amplitude, 1, amplitude * 2);
  }
  ctx.globalAlpha = 1;
}
```

**集成到TimelinePanel的draw()函数：**
- 遍历audio track的clips
- 对每个clip，获取其媒体文件的波形数据
- 在clip矩形区域内绘制波形
- 只绘制可视区域内的clips

## 3. 播放速度控制

### 实现

```typescript
// useMediaPlayer.ts 新增
const [playbackRate, setPlaybackRateState] = useState(1);

const changeSpeed = useCallback((rate: number) => {
  const video = videoRef.current;
  if (video) {
    video.playbackRate = rate;
    setPlaybackRateState(rate);
  }
}, []);
```

### UI

PreviewPanel 底部工具栏添加速度选择器：
- 预设按钮：0.5x, 0.75x, 1x, 1.25x, 1.5x, 2x
- 当前速度高亮
- 快捷键：`[` 减速到上一档, `]` 加速到下一档

## 4. 音量控制

### 实现

```typescript
// useMediaPlayer.ts 新增
const [volume, setVolumeState] = useState(1);
const [muted, setMutedState] = useState(false);

const changeVolume = useCallback((vol: number) => {
  const video = videoRef.current;
  if (video) {
    video.volume = Math.max(0, Math.min(1, vol));
    setVolumeState(video.volume);
    if (vol > 0 && video.muted) {
      video.muted = false;
      setMutedState(false);
    }
  }
}, []);

const toggleMute = useCallback(() => {
  const video = videoRef.current;
  if (video) {
    video.muted = !video.muted;
    setMutedState(video.muted);
  }
}, []);
```

### UI

PreviewPanel 底部工具栏：
- 音量图标（静音/低/高状态切换）
- 音量滑块 (0-100%)
- 快捷键：`M` 静音切换, `↑` 音量+10%, `↓` 音量-10%

## 5. 逐帧步进

### 实现

```typescript
// useMediaPlayer.ts 新增
const stepFrame = useCallback((direction: 'forward' | 'backward') => {
  const video = videoRef.current;
  if (!video) return;

  // 从当前clip获取fps，默认30
  const fps = activeClipRef.current?.fps || 30;
  const frameDuration = 1 / fps;
  const delta = direction === 'forward' ? frameDuration : -frameDuration;

  video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));

  // 暂停状态才能看到单帧
  if (!video.paused) {
    video.pause();
  }
}, []);
```

### UI

PreviewPanel 播放控制栏：
- 前一帧 (`⏮`) / 后一帧 (`⏭`) 按钮
- 放置在播放/暂停按钮两侧
- 快捷键：`←` 后一帧(暂停时), `→` 前一帧(暂停时)

## 需要修改的文件

| 文件 | 改动内容 |
|------|---------|
| `app/frontend/src/components/PreviewPanel.tsx` | 字幕Canvas叠加层、速度选择器UI、音量控制UI、逐帧按钮 |
| `app/frontend/src/hooks/useMediaPlayer.ts` | 新增volume, playbackRate, muted state; changeSpeed, changeVolume, toggleMute, stepFrame |
| `app/frontend/src/components/TimelinePanel.tsx` | 波形绘制逻辑、波形数据缓存、波形提取 |
| `app/core/timeline-model/previewMapper.ts` | 新增findSubtitleClipAtTime |
| `app/frontend/src/components/layout/AppShell.tsx` | 新增快捷键绑定([, ], M, ←, →, ↑, ↓) |

## 不在范围内

- 字幕样式自定义UI
- 波形颜色主题
- 画中画模式
- 录屏/截图功能
- A/B循环标记
