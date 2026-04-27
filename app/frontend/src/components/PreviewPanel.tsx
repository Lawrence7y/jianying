import React, { useEffect, useMemo } from 'react';
import { useMediaPlayer } from '../hooks/useMediaPlayer';
import { useTimelineStore } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { clipAtTime } from '@core/timeline-model';

function formatTimecode(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

export default function PreviewPanel() {
  const { videoRef, playing, currentTime, duration, togglePlay } = useMediaPlayer();
  const getTimeline = useTimelineStore((s) => s.getTimeline);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const projectFile = useProjectStore((s) => s.projectFile);

  const media = projectFile?.media ?? [];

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

  return (
    <div className="panel" id="panel-preview">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">预览区</span>
          <span className="panel-subtitle">Video Preview</span>
        </div>
      </div>
      <div className="panel-body preview-body">
        <div className="preview-viewport" style={{ position: 'relative' }}>
          {currentMediaMissing ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: '#1a1a2e',
                color: '#E60012',
                fontSize: 16,
                fontWeight: 600,
                zIndex: 2,
              }}
            >
              <span style={{ marginBottom: 8 }}>素材不可用</span>
              <span style={{ fontSize: 12, fontWeight: 400, color: '#999' }}>
                当前片段素材缺失或已被移动
              </span>
            </div>
          ) : null}
          <video
            ref={videoRef}
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              background: '#000',
              visibility: currentMediaMissing ? 'hidden' : 'visible',
            }}
          />
        </div>
        <div className="preview-controls">
          <button className="btn" onClick={togglePlay}>
            {playing ? '暂停' : '播放'}
          </button>
          <span className="timecode">{formatTimecode(currentTime)}</span>
          <span className="timecode-dim"> / {formatTimecode(duration)}</span>
        </div>
      </div>
    </div>
  );
}
