import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMediaPlayer } from '../hooks/useMediaPlayer';
import { useTimelineStore } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { clipAtTime } from '@core/timeline-model';

type ObjectFitMode = 'contain' | 'cover' | 'fill';

function formatTimecode(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export default function PreviewPanel() {
  const { videoRef, playing, currentTime, duration, togglePlay, seekTo, volume, muted, playbackRate, changeVolume, toggleMute, changeSpeed, stepFrame } = useMediaPlayer();
  const getTimeline = useTimelineStore((s) => s.getTimeline);
  const seekRequest = useTimelineStore((s) => s.seekRequest);
  const clearSeekRequest = useTimelineStore((s) => s.clearSeekRequest);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const projectFile = useProjectStore((s) => s.projectFile);
  const [objectFit, setObjectFit] = useState<ObjectFitMode>('contain');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const subtitleCanvasRef = useRef<HTMLCanvasElement>(null);

  const media = projectFile?.media ?? [];

  const currentSubtitle = useMemo(() => {
    const timeline = useProjectStore.getState().getTimeline();
    if (!timeline) return null;
    const subtitleTrack = timeline.tracks.find(t => t.type === 'subtitle');
    if (!subtitleTrack) return null;
    const clip = subtitleTrack.clips.find(c => currentTime >= c.timelineIn && currentTime < c.timelineOut);
    if (!clip || clip.type !== 'subtitle') return null;
    return clip.text || null;
  }, [currentTime]);

  useEffect(() => {
    const canvas = subtitleCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const video = videoRef.current;
    if (video) { canvas.width = video.clientWidth; canvas.height = video.clientHeight; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (currentSubtitle) {
      const fontSize = Math.max(16, canvas.height * 0.04);
      ctx.font = `bold ${fontSize}px "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.8)';
      ctx.lineWidth = 3;
      ctx.strokeText(currentSubtitle, canvas.width / 2, canvas.height * 0.88);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(currentSubtitle, canvas.width / 2, canvas.height * 0.88);
    }
  }, [currentSubtitle, currentTime]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT' || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
      switch (e.key) {
        case 'ArrowLeft': e.preventDefault(); stepFrame('backward'); break;
        case 'ArrowRight': e.preventDefault(); stepFrame('forward'); break;
        case 'm': case 'M': toggleMute(); break;
        case ']': changeSpeed(Math.min(2, playbackRate + 0.25)); break;
        case '[': changeSpeed(Math.max(0.5, playbackRate - 0.25)); break;
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [playbackRate]);

  const currentMediaMissing = useMemo(() => {
    const tl = getTimeline();
    if (!tl) return false;
    const result = clipAtTime(tl, currentTime);
    if (!result) return false;
    const asset = media.find((m) => m.id === result.clip.mediaId);
    return asset?.missing === true;
  }, [currentTime, getTimeline, media]);

  useEffect(() => {
    const tl = getTimeline();
    if (!tl) return;
    const result = clipAtTime(tl, currentTime);
    if (result) {
      setActiveMediaId(result.clip.mediaId, 'preview');
    }
  }, [currentTime, getTimeline, setActiveMediaId]);

  const toggleFullscreen = () => {
    const el = document.getElementById('panel-preview');
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const handler = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', handler);
    return () => document.removeEventListener('fullscreenchange', handler);
  }, []);

  // Respond to timeline seek requests (e.g. user clicked on timeline)
  useEffect(() => {
    if (seekRequest !== null) {
      seekTo(seekRequest);
      clearSeekRequest();
    }
  }, [seekRequest, seekTo, clearSeekRequest]);

  return (
    <div className="panel" id="panel-preview">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">预览区</span>
          <span className="panel-subtitle">Video Preview</span>
        </div>
      </div>
      <div className="panel-body preview-body" style={{ padding: 0 }}>
        <div className="preview-player-shell">
          {/* Header */}
          <div className="preview-player-header">
            <span className="preview-player-title">播放器</span>
            <button className="preview-player-menu-btn" title="设置">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 5 15.4a1.65 1.65 0 0 0-1.51 1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 20.4 9a1.65 1.65 0 0 0 1.51 1H22a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>
          </div>

          {/* Viewport */}
          <div className="preview-player-viewport">
            {currentMediaMissing ? (
              <div className="preview-player-missing">
                <span>素材不可用</span>
                <span style={{ fontSize: 12, fontWeight: 400, color: '#888' }}>
                  当前片段素材缺失或已被移动
                </span>
              </div>
            ) : null}
            <video
              ref={videoRef}
              className="preview-player-video"
              style={{
                objectFit,
                visibility: currentMediaMissing ? 'hidden' : 'visible',
              }}
              onContextMenu={(e) => e.preventDefault()}
              playsInline
            />
            <canvas ref={subtitleCanvasRef} style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '100%', pointerEvents: 'none', zIndex: 2 }} />
          </div>

          {/* Footer Controls */}
          <div className="preview-player-footer">
            <div className="preview-player-controls">
            <div className="preview-player-time">
              <span className="timecode">{formatTimecode(currentTime)}</span>
              <span className="timecode-dim"> / {formatTimecode(duration)}</span>
            </div>

            <button className="preview-player-play-btn" onClick={togglePlay} title={playing ? '暂停' : '播放'}>
              {playing ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <rect x="6" y="4" width="4" height="16" rx="1" />
                  <rect x="14" y="4" width="4" height="16" rx="1" />
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <polygon points="5 3 19 12 5 21 5 3" />
                </svg>
              )}
            </button>

            <button className="btn" onClick={() => stepFrame('backward')} style={{ fontSize: 11, padding: '2px 6px' }} title="上一帧 (←)">⏮</button>
            <button className="btn" onClick={() => stepFrame('forward')} style={{ fontSize: 11, padding: '2px 6px' }} title="下一帧 (→)">⏭</button>

            {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => (
              <button key={rate} className="btn" onClick={() => changeSpeed(rate)} title={`${rate}x 速度`}
                style={{ fontSize: 10, padding: '2px 6px', background: playbackRate === rate ? '#3b82f6' : 'transparent', color: playbackRate === rate ? '#fff' : '#9ca3af' }}>
                {rate}x
              </button>
            ))}

            <button className="btn" onClick={toggleMute} style={{ fontSize: 11, padding: '2px 6px' }} title="静音 (M)">
              {muted ? '🔇' : volume > 0.5 ? '🔊' : '🔉'}
            </button>
            <input type="range" min="0" max="1" step="0.05" value={muted ? 0 : volume}
              onChange={(e) => changeVolume(parseFloat(e.target.value))} style={{ width: 60 }} title="音量" />
            </div>

            <div className="preview-player-actions">
              <button
                className={`preview-player-action-btn ${objectFit === 'contain' ? 'active' : ''}`}
                onClick={() => setObjectFit('contain')}
                title="适应"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M8 3v18M16 3v18M3 8h18M3 16h18" opacity="0.3" />
                </svg>
                <span>适应</span>
              </button>
              <button
                className={`preview-player-action-btn ${objectFit === 'cover' ? 'active' : ''}`}
                onClick={() => setObjectFit('cover')}
                title="填充"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M8 3v6M16 3v6M3 8h6M3 16h6" />
                </svg>
                <span>填充</span>
              </button>
              <button
                className={`preview-player-action-btn ${objectFit === 'fill' ? 'active' : ''}`}
                onClick={() => setObjectFit('fill')}
                title="拉伸"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M3 3l18 18M21 3L3 21" opacity="0.5" />
                </svg>
                <span>拉伸</span>
              </button>
              <button className="preview-player-action-btn" onClick={toggleFullscreen} title="全屏">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  {isFullscreen ? (
                    <path d="M8 3v3H5M5 21h3v-3M16 21v-3h3M21 8h-3V5" />
                  ) : (
                    <path d="M15 3h6v6M9 21H3v-6M21 9V3h-6M3 15v6h6" />
                  )}
                </svg>
                <span>全屏</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
