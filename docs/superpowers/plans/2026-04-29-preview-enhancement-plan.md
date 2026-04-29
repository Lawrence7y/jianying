# 子项目D: 预览增强 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 增强视频预览和时间线功能，添加字幕渲染、波形显示、播放速度/音量控制、逐帧步进。

**Architecture:** 字幕用Canvas叠加层渲染；波形用Web Audio API解码后在TimelinePanel Canvas绘制；速度/音量通过HTML5 video API控制；逐帧通过精确seek实现。

**Tech Stack:** HTML5 Video API, Web Audio API, Canvas 2D, React hooks

---

### Task 1: useMediaPlayer扩展音量和速度控制

**Files:**
- Modify: `app/frontend/src/hooks/useMediaPlayer.ts`

- [ ] **Step 1: 添加volume和playbackRate state**

在 `useMediaPlayer` hook的state声明区域添加：

```typescript
const [volume, setVolumeState] = useState(1);
const [muted, setMutedState] = useState(false);
const [playbackRate, setPlaybackRateState] = useState(1);
```

- [ ] **Step 2: 添加changeVolume方法**

```typescript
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
```

- [ ] **Step 3: 添加toggleMute方法**

```typescript
const toggleMute = useCallback(() => {
  const video = videoRef.current;
  if (video) {
    video.muted = !video.muted;
    setMutedState(video.muted);
  }
}, []);
```

- [ ] **Step 4: 添加changeSpeed方法**

```typescript
const changeSpeed = useCallback((rate: number) => {
  const video = videoRef.current;
  if (video) {
    video.playbackRate = rate;
    setPlaybackRateState(rate);
  }
}, []);
```

- [ ] **Step 5: 添加stepFrame方法**

```typescript
const stepFrame = useCallback((direction: 'forward' | 'backward') => {
  const video = videoRef.current;
  if (!video) return;

  const fps = 30; // 默认30fps
  const frameDuration = 1 / fps;
  const delta = direction === 'forward' ? frameDuration : -frameDuration;

  video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
  if (!video.paused) video.pause();
}, []);
```

- [ ] **Step 6: 在return中导出新state和方法**

更新hook的return值：

```typescript
return {
  videoRef, playing, currentTime, duration,
  togglePlay, seekTo,
  // 新增
  volume, muted, playbackRate,
  changeVolume, toggleMute, changeSpeed, stepFrame,
};
```

- [ ] **Step 7: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 2: PreviewPanel添加字幕Canvas叠加层

**Files:**
- Modify: `app/frontend/src/components/PreviewPanel.tsx`

- [ ] **Step 1: 添加字幕查找函数**

在文件顶部添加辅助函数：

```typescript
function findSubtitleAtTime(timeline: any, time: number): string | null {
  if (!timeline) return null;
  const subtitleTrack = timeline.tracks.find((t: any) => t.type === 'subtitle');
  if (!subtitleTrack) return null;
  const clip = subtitleTrack.clips.find((c: any) => time >= c.timelineIn && time < c.timelineOut);
  return clip?.text || null;
}
```

- [ ] **Step 2: 添加字幕Canvas ref和渲染**

在组件内部：

```typescript
const subtitleCanvasRef = useRef<HTMLCanvasElement>(null);
const currentSubtitle = useMemo(() => {
  const timeline = useProjectStore.getState().getTimeline();
  return findSubtitleAtTime(timeline, currentTime);
}, [currentTime]);
```

- [ ] **Step 3: useEffect渲染字幕到Canvas**

```typescript
useEffect(() => {
  const canvas = subtitleCanvasRef.current;
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // 设置canvas尺寸
  const video = videoRef.current;
  if (video) {
    canvas.width = video.clientWidth;
    canvas.height = video.clientHeight;
  }

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (currentSubtitle) {
    const fontSize = Math.max(16, canvas.height * 0.04);
    ctx.font = `bold ${fontSize}px "Microsoft YaHei", "PingFang SC", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';

    // 自动换行
    const maxWidth = canvas.width * 0.8;
    const words = currentSubtitle.split('');
    let line = '';
    const lines: string[] = [];
    for (const char of words) {
      const testLine = line + char;
      if (ctx.measureText(testLine).width > maxWidth) {
        lines.push(line);
        line = char;
      } else {
        line = testLine;
      }
    }
    lines.push(line);

    const lineHeight = fontSize * 1.3;
    const totalHeight = lines.length * lineHeight;
    const startY = canvas.height * 0.88 - totalHeight;

    for (let i = 0; i < lines.length; i++) {
      const y = startY + i * lineHeight;
      // 黑色描边
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = 3;
      ctx.strokeText(lines[i], canvas.width / 2, y);
      // 白色填充
      ctx.fillStyle = '#ffffff';
      ctx.fillText(lines[i], canvas.width / 2, y);
    }
  }
}, [currentSubtitle, currentTime]);
```

- [ ] **Step 4: 在JSX中添加字幕Canvas**

在 `<video>` 元素之后、closing `</div>` 之前添加：

```tsx
<canvas
  ref={subtitleCanvasRef}
  style={{
    position: 'absolute', bottom: 0, left: 0, right: 0,
    height: '100%', pointerEvents: 'none', zIndex: 2,
  }}
/>
```

- [ ] **Step 5: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 3: PreviewPanel添加速度/音量/逐帧控制UI

**Files:**
- Modify: `app/frontend/src/components/PreviewPanel.tsx`

- [ ] **Step 1: 从useMediaPlayer解构新功能**

更新hook调用：

```typescript
const {
  videoRef, playing, currentTime, duration,
  togglePlay, seekTo,
  volume, muted, playbackRate,
  changeVolume, toggleMute, changeSpeed, stepFrame,
} = useMediaPlayer();
```

- [ ] **Step 2: 添加速度选择器UI**

在播放控制栏中添加：

```tsx
{/* 速度选择 */}
<div style={{ display: 'flex', gap: 2, alignItems: 'center' }}>
  {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => (
    <button
      key={rate}
      className="btn"
      onClick={() => changeSpeed(rate)}
      style={{
        fontSize: 10, padding: '2px 6px',
        background: playbackRate === rate ? '#3b82f6' : 'transparent',
        color: playbackRate === rate ? '#fff' : '#9ca3af',
      }}
    >
      {rate}x
    </button>
  ))}
</div>
```

- [ ] **Step 3: 添加音量控制UI**

```tsx
{/* 音量控制 */}
<div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
  <button className="btn" onClick={toggleMute} style={{ fontSize: 11, padding: '2px 6px' }}>
    {muted ? '🔇' : volume > 0.5 ? '🔊' : '🔉'}
  </button>
  <input
    type="range" min="0" max="1" step="0.05"
    value={muted ? 0 : volume}
    onChange={(e) => changeVolume(parseFloat(e.target.value))}
    style={{ width: 60 }}
  />
</div>
```

- [ ] **Step 4: 添加逐帧按钮**

在播放/暂停按钮两侧添加：

```tsx
<button className="btn" onClick={() => stepFrame('backward')} style={{ fontSize: 11, padding: '2px 6px' }}>
  ⏮
</button>
{/* 播放/暂停按钮 */}
<button className="btn" onClick={togglePlay} style={{ fontSize: 11, padding: '2px 8px' }}>
  {playing ? '⏸' : '▶'}
</button>
<button className="btn" onClick={() => stepFrame('forward')} style={{ fontSize: 11, padding: '2px 6px' }}>
  ⏭
</button>
```

- [ ] **Step 5: 添加快捷键支持**

在组件内添加useEffect：

```typescript
useEffect(() => {
  const handleKeyDown = (e: KeyboardEvent) => {
    // 只在preview panel聚焦时响应
    if ((e.target as HTMLElement).tagName === 'INPUT') return;

    switch (e.key) {
      case 'ArrowLeft':
        e.preventDefault();
        stepFrame('backward');
        break;
      case 'ArrowRight':
        e.preventDefault();
        stepFrame('forward');
        break;
      case 'm': case 'M':
        toggleMute();
        break;
      case ']':
        changeSpeed(Math.min(2, playbackRate + 0.25));
        break;
      case '[':
        changeSpeed(Math.max(0.5, playbackRate - 0.25));
        break;
    }
  };

  window.addEventListener('keydown', handleKeyDown);
  return () => window.removeEventListener('keydown', handleKeyDown);
}, [playbackRate, stepFrame, toggleMute, changeSpeed]);
```

- [ ] **Step 6: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 4: TimelinePanel添加波形显示

**Files:**
- Modify: `app/frontend/src/components/TimelinePanel.tsx`

- [ ] **Step 1: 添加波形数据缓存**

在组件顶部添加波形缓存：

```typescript
const waveformCache = useRef<Map<string, Float32Array>>(new Map());

async function extractWaveform(file: string): Promise<Float32Array> {
  const response = await fetch(`file:///${file.replace(/\\/g, '/')}`);
  const arrayBuffer = await response.arrayBuffer();
  const audioCtx = new OfflineAudioContext(1, 1, 44100);
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);

  const rawData = audioBuffer.getChannelData(0);
  const samples = 1000;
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

- [ ] **Step 2: 在draw函数中添加波形绘制**

在 `draw()` 函数中，找到绘制audio track clips的位置，在绘制clip矩形之后添加波形：

```typescript
// 在绘制audio clip矩形之后
if (track.type === 'audio' && clip.mediaId) {
  const media = mediaMap.get(clip.mediaId);
  if (media?.filePath) {
    const waveformData = waveformCache.current.get(media.filePath);
    if (waveformData) {
      drawWaveform(ctx, waveformData, clipX, clipY, clipWidth, clipHeight, track.color);
    } else {
      // 异步加载波形
      extractWaveform(media.filePath).then(data => {
        waveformCache.current.set(media.filePath, data);
        // 触发重绘
        requestAnimationFrame(() => draw());
      }).catch(() => {});
    }
  }
}
```

- [ ] **Step 3: 添加drawWaveform辅助函数**

在文件顶部或draw函数外添加：

```typescript
function drawWaveform(
  ctx: CanvasRenderingContext2D,
  data: Float32Array,
  x: number, y: number,
  width: number, height: number,
  color: string
) {
  const centerY = y + height / 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();

  ctx.fillStyle = color;
  ctx.globalAlpha = 0.4;

  const step = Math.max(1, Math.ceil(data.length / width));
  for (let i = 0; i < width; i++) {
    const idx = Math.min(Math.floor(i * step), data.length - 1);
    const amplitude = Math.min(data[idx] * height * 2, height / 2);
    ctx.fillRect(x + i, centerY - amplitude, 1, amplitude * 2);
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}
```

- [ ] **Step 4: 验证TypeScript编译**

Run: `cd app/frontend && npx tsc --noEmit`

---

### Task 5: 端到端验证

- [ ] **Step 1: 测试字幕渲染**

1. 导入一个带转写的视频
2. 生成字幕(generate_subtitles命令)
3. 播放视频
4. 验证：字幕显示在视频底部，白字黑边

- [ ] **Step 2: 测试波形显示**

1. 导入一个音频文件
2. 添加到audio track
3. 验证：时间线中audio clip区域显示蓝色波形

- [ ] **Step 3: 测试速度控制**

1. 播放视频
2. 点击2x速度按钮
3. 验证：视频加速播放
4. 按 `]` 键
5. 验证：速度增加

- [ ] **Step 4: 测试音量控制**

1. 播放视频
2. 拖动音量滑块到50%
3. 验证：音量降低
4. 按 `M` 键
5. 验证：静音切换

- [ ] **Step 5: 测试逐帧步进**

1. 播放视频后暂停
2. 点击 ⏭ 按钮
3. 验证：前进一帧
4. 按 `←` 键
5. 验证：后退一帧

- [ ] **Step 6: 提交**

```bash
git add -A
git commit -m "feat(preview): add subtitle rendering, waveform, speed/volume controls, frame stepping

- Subtitle overlay: Canvas-based rendering with auto-wrap, white text black stroke
- Waveform display: Web Audio API decode + Canvas draw in timeline audio tracks
- Playback speed: 0.5x-2x selector with [/] keyboard shortcuts
- Volume control: slider + mute toggle with M/↑/↓ shortcuts
- Frame stepping: forward/backward with ⏮⏭ buttons and ←→ arrow keys
- Extend useMediaPlayer hook with volume, muted, playbackRate, stepFrame"
```
