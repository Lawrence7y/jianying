import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useTimelineStore } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { useSettingsStore } from '../store/settingsStore';
import { getThumbnail } from '../services/backendClient';
import { clipAtTime, moveClip } from '@core/timeline-model';
import type { Clip, MediaClip } from '@core/timeline-model';
import type { MediaAsset } from '@core/project-model';

const BASE_TRACK_HEIGHTS: Record<string, number> = {
  video: 56,
  audio: 40,
  subtitle: 36,
  bgm: 40,
  image: 40,
};

function getTrackHeightScale(mode: string): number {
  if (mode === 'small') return 0.75;
  if (mode === 'large') return 1.5;
  return 1;
}

const TRACK_COLORS: Record<string, string> = {
  video: '#e03a3a',
  audio: '#3b82f6',
  subtitle: '#10b981',
  bgm: '#8b5cf6',
  image: '#f59e0b',
};

/** Generate a consistent hue for each mediaId so different clips are visually distinct. */
function mediaHue(mediaId: string): number {
  let hash = 0;
  for (let i = 0; i < mediaId.length; i++) hash = mediaId.charCodeAt(i) + ((hash << 5) - hash);
  return Math.abs(hash) % 360;
}

const LABEL_WIDTH = 80;
const RULER_HEIGHT = 24;

function formatRuler(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getClipLabel(clip: Clip, media: MediaAsset[]): string {
  if (clip.type === 'subtitle') {
    const text = 'text' in clip ? (clip as { text: string }).text : '';
    return text.slice(0, 15);
  }
  const mediaClip = clip as MediaClip;
  const source = media.find((m) => m.id === mediaClip.mediaId);
  const prefix = source ? source.name : '未知素材';
  const text = mediaClip.name || '';
  const display = `${prefix} — ${text.slice(0, 15)}`;
  return display.length > 30 ? display.slice(0, 27) + '...' : display;
}

function getClipTooltip(clip: Clip, media: MediaAsset[]): string {
  if (clip.type === 'subtitle') {
    const text = 'text' in clip ? (clip as { text: string }).text : '';
    return text;
  }
  const mediaClip = clip as MediaClip;
  const source = media.find((m) => m.id === mediaClip.mediaId);
  const fileName = source ? source.name : '未知素材';
  const timeRange = `${mediaClip.sourceIn.toFixed(1)}s - ${mediaClip.sourceOut.toFixed(1)}s`;
  return `${fileName}\n时间: ${timeRange}\n${mediaClip.name || ''}`;
}

interface DragState {
  active: boolean;
  clipId: string;
  trackId: string;
  startMouseX: number;
  startTimelineIn: number;
  currentTime: number;
  duration: number;
}

export default function TimelinePanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timeline = useTimelineStore((s) => s.getTimeline());
  const playhead = useTimelineStore((s) => s.playhead);
  const zoom = useTimelineStore((s) => s.zoom);
  const setZoom = useTimelineStore((s) => s.setZoom);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const projectFile = useProjectStore((s) => s.projectFile);
  const requestSeek = useTimelineStore((s) => s.requestSeek);

  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const media = projectFile?.media ?? [];

  const wheelZoomMode = useSettingsStore((s) => s.timeline.wheelZoom);
  const snapEnabled = useSettingsStore((s) => s.timeline.snap);
  const defaultTrackHeight = useSettingsStore((s) => s.timeline.defaultTrackHeight);
  const showVideoTrack = useSettingsStore((s) => s.timeline.showVideoTrack);
  const showAudioTrack = useSettingsStore((s) => s.timeline.showAudioTrack);
  const showSubtitleTrack = useSettingsStore((s) => s.timeline.showSubtitleTrack);
  const playheadFollow = useSettingsStore((s) => s.timeline.playheadFollow);

  // Thumbnail cache (memory + localStorage base64 persistence)
  const thumbnailCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const [thumbnailVersion, setThumbnailVersion] = useState(0);

  const THUMB_CACHE_KEY = 'aiedit_thumbnail_cache_v1';
  const THUMB_CACHE_MAX = 50; // max entries to keep in localStorage

  // Load persisted thumbnails from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem(THUMB_CACHE_KEY);
      if (!raw) return;
      const entries: Array<{ mediaId: string; base64: string }> = JSON.parse(raw);
      for (const e of entries.slice(-THUMB_CACHE_MAX)) {
        const img = new Image();
        img.onload = () => {
          thumbnailCache.current.set(e.mediaId, img);
          setThumbnailVersion((v) => v + 1);
        };
        img.src = e.base64;
      }
    } catch {
      // ignore parse errors
    }
  }, []);

  // Preload thumbnails for video clips
  useEffect(() => {
    if (!timeline) return;
    const videoTrack = timeline.tracks.find((t) => t.type === 'video');
    if (!videoTrack) return;

    const toLoad: { mediaId: string; path: string; sourceIn: number }[] = [];
    for (const clip of videoTrack.clips) {
      const mc = clip as MediaClip;
      if (thumbnailCache.current.has(mc.mediaId)) continue;
      const asset = media.find((m) => m.id === mc.mediaId);
      if (asset && !asset.missing) {
        toLoad.push({ mediaId: mc.mediaId, path: asset.path, sourceIn: mc.sourceIn });
      }
    }

    let cancelled = false;
    const newEntries: Array<{ mediaId: string; base64: string }> = [];

    for (const item of toLoad) {
      getThumbnail(item.path, item.sourceIn, 120, 68).then((url) => {
        if (cancelled || !url) return;
        const img = new Image();
        img.onload = () => {
          if (cancelled) return;
          thumbnailCache.current.set(item.mediaId, img);
          setThumbnailVersion((v) => v + 1);
          // Persist base64 to localStorage (limit to recent 50)
          try {
            fetch(url)
              .then((r) => r.blob())
              .then((blob) => {
                const reader = new FileReader();
                reader.onloadend = () => {
                  const base64 = reader.result as string;
                  newEntries.push({ mediaId: item.mediaId, base64 });
                  if (newEntries.length >= toLoad.length) {
                    const existingRaw = localStorage.getItem(THUMB_CACHE_KEY);
                    const existing: Array<{ mediaId: string; base64: string }> = existingRaw ? JSON.parse(existingRaw) : [];
                    const merged = [...existing, ...newEntries].slice(-THUMB_CACHE_MAX);
                    localStorage.setItem(THUMB_CACHE_KEY, JSON.stringify(merged));
                  }
                };
                reader.readAsDataURL(blob);
              })
              .catch(() => {});
          } catch {
            // ignore persistence errors
          }
        };
        img.src = url;
      }).catch(() => {});
    }

    return () => { cancelled = true; };
  }, [timeline, media]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !timeline) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const width = rect.width;
    const height = rect.height;

    ctx.clearRect(0, 0, width, height);

    const heightScale = getTrackHeightScale(defaultTrackHeight);
    const trackHeight = (type: string) => (BASE_TRACK_HEIGHTS[type] || 40) * heightScale;
    const trackList = timeline.tracks.filter((t) => {
      if (!t.visible) return false;
      if (t.type === 'video' && !showVideoTrack) return false;
      if (t.type === 'audio' && !showAudioTrack) return false;
      if (t.type === 'subtitle' && !showSubtitleTrack) return false;
      return true;
    });
    let y = RULER_HEIGHT;

    // Ruler
    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(LABEL_WIDTH, 0, width - LABEL_WIDTH, RULER_HEIGHT);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LABEL_WIDTH, RULER_HEIGHT);
    ctx.lineTo(width, RULER_HEIGHT);
    ctx.stroke();

    ctx.fillStyle = '#6b7280';
    ctx.font = '10px sans-serif';
    const totalSecs = Math.max(timeline.duration + 5, 30);
    for (let t = 0; t <= totalSecs; t += 5) {
      const x = LABEL_WIDTH + t * zoom;
      if (x > width) break;
      ctx.fillText(formatRuler(t), x + 2, RULER_HEIGHT - 6);
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT - 4);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();
    }

    // Tracks
    for (const track of trackList) {
      const th = trackHeight(track.type);

        // Track label
        ctx.fillStyle = '#f8f9fa';
        ctx.fillRect(0, y, LABEL_WIDTH, th);
      ctx.strokeStyle = '#e5e7eb';
      ctx.strokeRect(0, y, LABEL_WIDTH, th);
      ctx.fillStyle = '#1a1a2e';
      ctx.font = '11px sans-serif';
      ctx.fillText(track.name, 8, y + th / 2 + 4);

      // Track background
      ctx.fillStyle = '#fafbfc';
      ctx.fillRect(LABEL_WIDTH, y, width - LABEL_WIDTH, th);
      ctx.strokeStyle = '#eee';
      ctx.strokeRect(LABEL_WIDTH, y, width - LABEL_WIDTH, th);

      // Clips on track
      for (const clip of track.clips) {
        if (drag?.active && drag.clipId === clip.id) continue; // skip original, draw ghost below
        const cx = LABEL_WIDTH + clip.timelineIn * zoom;
        const cw = (clip.timelineOut - clip.timelineIn) * zoom;
        let color = TRACK_COLORS[track.type] || '#999';

        const isMediaClip = 'mediaId' in clip;
        let isMissing = false;
        if (isMediaClip) {
          const mc = clip as MediaClip;
          const asset = media.find((m) => m.id === mc.mediaId);
          if (asset?.missing) {
            isMissing = true;
            color = '#E60012';
          } else if (track.type === 'video') {
            color = `hsl(${mediaHue(mc.mediaId)}, 70%, 45%)`;
          }
        }

        // Draw thumbnail if available for video clips
        const thumb = isMediaClip ? thumbnailCache.current.get((clip as MediaClip).mediaId) : undefined;
        if (thumb && track.type === 'video' && !isMissing && cw > 20) {
          ctx.drawImage(thumb, cx, y + 4, cw, th - 8);
        } else {
          ctx.fillStyle = isMissing ? '#fef2f2' : color;
          ctx.globalAlpha = isMissing ? 1 : 0.8;
          ctx.fillRect(cx, y + 4, cw, th - 8);
          ctx.globalAlpha = 1;
        }

        ctx.strokeStyle = color;
        ctx.lineWidth = isMissing ? 2 : 1;
        ctx.strokeRect(cx, y + 4, cw, th - 8);

        const clipLabel = getClipLabel(clip, media);
        if (clip.type === 'subtitle') {
          ctx.fillStyle = isMissing ? '#E60012' : '#fff';
          ctx.font = '10px sans-serif';
          ctx.fillText(clipLabel.slice(0, Math.max(1, cw / 12)), cx + 4, y + th / 2 + 4);
        } else {
          ctx.fillStyle = isMissing ? '#E60012' : '#fff';
          ctx.font = '9px sans-serif';
          const maxChars = Math.max(1, Math.floor(cw / 7));
          ctx.fillText(clipLabel.slice(0, maxChars), cx + 4, y + th / 2 + 3);
          if (isMissing) {
            ctx.fillStyle = '#E60012';
            ctx.font = '8px sans-serif';
            ctx.fillText('素材不可用', cx + 4, y + th - 4);
          }
        }
      }

      y += th;
    }

    // Drag ghost
    if (drag?.active) {
      const ghostX = LABEL_WIDTH + drag.currentTime * zoom;
      const ghostW = drag.duration * zoom;
      // find track Y
      let gy = RULER_HEIGHT;
      for (const t of trackList) {
        const th = trackHeight(t.type);
        if (t.id === drag.trackId) {
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#E60012';
          ctx.lineWidth = 2;
          ctx.strokeRect(ghostX, gy + 4, ghostW, th - 8);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(230, 0, 18, 0.15)';
          ctx.fillRect(ghostX, gy + 4, ghostW, th - 8);
          break;
        }
        gy += th;
      }
    }

    // Playhead line
    const px = LABEL_WIDTH + playhead * zoom;
    ctx.strokeStyle = '#e03a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();

  }, [timeline, playhead, zoom, media, drag, thumbnailVersion, defaultTrackHeight, showVideoTrack, showAudioTrack, showSubtitleTrack]);

  useEffect(() => {
    draw();
  }, [draw]);

  // Resize observer
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [draw]);

  // Playhead auto-scroll
  useEffect(() => {
    if (playheadFollow === 'off') return;
    const container = containerRef.current;
    if (!container) return;
    const px = playhead * zoom;
    const scrollLeft = container.scrollLeft;
    const viewWidth = container.clientWidth;
    const margin = 60; // px margin before scrolling
    if (px < scrollLeft + margin) {
      container.scrollLeft = Math.max(0, px - margin);
    } else if (px > scrollLeft + viewWidth - margin) {
      container.scrollLeft = px - viewWidth + margin;
    }
  }, [playhead, zoom, playheadFollow]);

  const findClipAtMouse = useCallback((clientX: number, clientY: number): { clip: Clip; trackId: string } | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !timeline) return null;
    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    const heightScale = getTrackHeightScale(defaultTrackHeight);
    const trackHeight = (type: string) => (BASE_TRACK_HEIGHTS[type] || 40) * heightScale;
    const trackList = timeline.tracks.filter((t) => {
      if (!t.visible) return false;
      if (t.type === 'video' && !showVideoTrack) return false;
      if (t.type === 'audio' && !showAudioTrack) return false;
      if (t.type === 'subtitle' && !showSubtitleTrack) return false;
      return true;
    });
    let y = RULER_HEIGHT;
    for (const track of trackList) {
      const th = trackHeight(track.type);
      if (mouseY >= y && mouseY < y + th) {
        for (const clip of track.clips) {
          const cx = LABEL_WIDTH + clip.timelineIn * zoom;
          const cw = (clip.timelineOut - clip.timelineIn) * zoom;
          if (mouseX >= cx && mouseX <= cx + cw) {
            return { clip, trackId: track.id };
          }
        }
      }
      y += th;
    }
    return null;
  }, [timeline, zoom]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const hit = findClipAtMouse(e.clientX, e.clientY);
    if (hit) {
      const mc = hit.clip as MediaClip;
      setDrag({
        active: true,
        clipId: hit.clip.id,
        trackId: hit.trackId,
        startMouseX: e.clientX,
        startTimelineIn: hit.clip.timelineIn,
        currentTime: hit.clip.timelineIn,
        duration: hit.clip.timelineOut - hit.clip.timelineIn,
      });
      if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
    }
  }, [findClipAtMouse]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const tl = useTimelineStore.getState().getTimeline();
    if (!rect || !tl) {
      setTooltip(null);
      return;
    }

    // Drag handling
    if (drag?.active) {
      const deltaX = e.clientX - drag.startMouseX;
      const deltaTime = deltaX / zoom;
      let newTime = Math.max(0, drag.startTimelineIn + deltaTime);
      if (snapEnabled && tl) {
        const threshold = 0.3; // seconds
        const candidates = new Set<number>([0]);
        for (const tr of tl.tracks) {
          for (const c of tr.clips) {
            if (c.id !== drag.clipId) {
              candidates.add(c.timelineIn);
              candidates.add(c.timelineOut);
            }
          }
        }
        for (const t of candidates) {
          if (Math.abs(newTime - t) < threshold) {
            newTime = t;
            break;
          }
        }
      }
      setDrag({ ...drag, currentTime: newTime });
      return;
    }

    // Hover / tooltip
    const x = e.clientX - rect.left - LABEL_WIDTH;
    if (x < 0) {
      setTooltip(null);
      return;
    }
    const time = Math.max(0, x / zoom);
    const result = clipAtTime(tl, time);
    if (result) {
      const ttText = getClipTooltip(result.clip, media);
      setTooltip({ text: ttText, x: e.clientX - rect.left, y: e.clientY - rect.top - 10 });
    } else {
      setTooltip(null);
    }

    // Cursor
    const hit = findClipAtMouse(e.clientX, e.clientY);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = hit ? 'grab' : 'crosshair';
    }
  }, [drag, zoom, media, findClipAtMouse]);

  const handleMouseUp = useCallback(() => {
    if (!drag?.active) return;
    const tl = useProjectStore.getState().getTimeline();
    if (tl) {
      try {
        const result = moveClip(tl, {
          clipId: drag.clipId,
          timelineIn: drag.currentTime,
        });
        useProjectStore.getState().applyPatch(result.patch);
        useProjectStore.getState().saveProject();
      } catch (e) {
        console.error('Move clip failed', e);
      }
    }
    setDrag(null);
    if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
  }, [drag]);

  const handleMouseLeave = useCallback(() => {
    setTooltip(null);
    if (drag?.active) {
      // Cancel drag on mouse leave
      setDrag(null);
      if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
    }
  }, [drag]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (drag?.active) return; // ignore clicks during drag
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left - LABEL_WIDTH;
    const time = Math.max(0, x / zoom);
    requestSeek(time);

    const tl = useTimelineStore.getState().getTimeline();
    if (tl) {
      const result = clipAtTime(tl, time);
      if (result) {
        setActiveMediaId(result.clip.mediaId, 'timeline');
      }
    }
  }, [zoom, requestSeek, setActiveMediaId, drag]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const mode = wheelZoomMode || 'ctrl';
    const shouldZoom =
      mode === 'always' ||
      (mode === 'ctrl' && (e.ctrlKey || e.metaKey)) ||
      (mode === 'shift' && e.shiftKey);
    if (shouldZoom) {
      setZoom(zoom + (e.deltaY > 0 ? -10 : 10));
    }
  }, [zoom, setZoom, wheelZoomMode]);

  const totalClips = timeline?.tracks?.reduce((sum, t) => sum + (t.clips?.length || 0), 0) ?? 0;

  return (
    <div className="panel" id="panel-timeline">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">时间线区</span>
          <span className="panel-subtitle">Video | Audio | Subtitle Tracks</span>
        </div>
      </div>
      <div className="panel-body" style={{ padding: 0, overflow: 'hidden' }}>
        {totalClips === 0 ? (
          <div className="timeline-placeholder">
            <p>视频轨 | 音频轨 | 字幕轨 | BGM 轨</p>
            <p className="panel-placeholder" style={{ marginTop: 8 }}>导入素材并创建片段后将在此显示</p>
          </div>
        ) : (
          <div
            ref={containerRef}
            style={{ width: '100%', height: '100%', overflowX: 'auto', overflowY: 'hidden', position: 'relative' }}
          >
            <canvas
              ref={canvasRef}
              style={{ width: '100%', height: '100%', minWidth: '800px', cursor: 'crosshair' }}
              onClick={handleCanvasClick}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseLeave}
              onWheel={handleWheel}
            />
            {tooltip && (
              <div
                style={{
                  position: 'absolute',
                  left: tooltip.x + 12,
                  top: tooltip.y,
                  background: 'rgba(0,0,0,0.85)',
                  color: '#fff',
                  fontSize: 11,
                  padding: '4px 8px',
                  borderRadius: 4,
                  whiteSpace: 'pre-line',
                  pointerEvents: 'none',
                  zIndex: 100,
                  maxWidth: 280,
                }}
              >
                {tooltip.text}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
