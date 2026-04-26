import React, { useEffect } from 'react';
import { useMediaPlayer } from '../hooks/useMediaPlayer';
import { useTimelineStore } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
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
      <div className="panel-header">预览</div>
      <div className="panel-body preview-body">
        <div className="preview-viewport">
          <video
            ref={videoRef}
            style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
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
