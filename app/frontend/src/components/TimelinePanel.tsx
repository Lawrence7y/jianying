import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useTimelineStore } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { clipAtTime } from '@core/timeline-model';
import type { Clip, MediaClip } from '@core/timeline-model';
import type { MediaAsset } from '@core/project-model';

const TRACK_HEIGHTS: Record<string, number> = {
  video: 56,
  audio: 40,
  subtitle: 36,
  bgm: 40,
  image: 40,
};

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

export default function TimelinePanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const timeline = useTimelineStore((s) => s.getTimeline());
  const playhead = useTimelineStore((s) => s.playhead);
  const zoom = useTimelineStore((s) => s.zoom);
  const setPlayhead = useTimelineStore((s) => s.setPlayhead);
  const setZoom = useTimelineStore((s) => s.setZoom);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const projectFile = useProjectStore((s) => s.projectFile);
  const requestSeek = useTimelineStore((s) => s.requestSeek);

  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const media = projectFile?.media ?? [];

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

    const trackList = timeline.tracks.filter((t) => t.visible);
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
      const th = TRACK_HEIGHTS[track.type] || 40;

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
            // Distinguish clips from different media sources
            color = `hsl(${mediaHue(mc.mediaId)}, 70%, 45%)`;
          }
        }

        ctx.fillStyle = isMissing ? '#fef2f2' : color;
        ctx.globalAlpha = isMissing ? 1 : 0.8;
        ctx.fillRect(cx, y + 4, cw, th - 8);
        ctx.globalAlpha = 1;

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

    // Playhead line
    const px = LABEL_WIDTH + playhead * zoom;
    ctx.strokeStyle = '#e03a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();

  }, [timeline, playhead, zoom, media]);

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

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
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
  }, [zoom, requestSeek, setActiveMediaId]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const tl = useTimelineStore.getState().getTimeline();
    if (!rect || !tl) {
      setTooltip(null);
      return;
    }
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
  }, [media]);

  const handleMouseLeave = useCallback(() => {
    setTooltip(null);
  }, []);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      setZoom(zoom + (e.deltaY > 0 ? -10 : 10));
    }
  }, [zoom, setZoom]);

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
              onMouseMove={handleMouseMove}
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
