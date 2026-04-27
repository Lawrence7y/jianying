import { useRef, useCallback, useEffect, useState } from 'react';
import type { Seconds, MediaClip } from '@core/timeline-model';
import { clipAtTime, findNextVideoClip } from '@core/timeline-model';
import { useProjectStore } from '../store/projectStore';
import { useTimelineStore } from '../store/timelineStore';

export function useMediaPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<Seconds>(0);
  const [duration, setDuration] = useState<Seconds>(0);

  const rafRef = useRef<number>(0);
  const lastThrottleRef = useRef<number>(0);
  const THROTTLE_MS = 33; // ~30fps for timeline store writes

  const seekTo = useCallback((time: Seconds) => {
    const timeline = useProjectStore.getState().getTimeline();
    const projectFile = useProjectStore.getState().projectFile;
    if (!timeline || !projectFile) return;

    const result = clipAtTime(timeline, time);
    if (result) {
      const asset = projectFile.media.find((m) => m.id === result.clip.mediaId);
      if (asset && videoRef.current) {
        const fileUrl = `file://${asset.path}`;
        if (videoRef.current.src !== fileUrl) {
          videoRef.current.src = fileUrl;
        }
        videoRef.current.currentTime = result.sourceTime;
      }
    }
    setCurrentTime(time);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play().catch(() => {});
      setPlaying(true);
      startPlaybackLoop();
    } else {
      video.pause();
      setPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
  }, []);

  const startPlaybackLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const loop = () => {
      const video = videoRef.current;
      if (!video || video.paused) {
        cancelAnimationFrame(rafRef.current);
        return;
      }

      const timeline = useProjectStore.getState().getTimeline();
      if (!timeline) return;

      const sourceTime = video.currentTime;
      let timelineTime: Seconds = sourceTime;

      // Find current clip and compute timeline time from source time
      const result = clipAtTime(timeline, sourceTime);
      if (result) {
        timelineTime = result.clip.timelineIn + (sourceTime - result.clip.sourceIn) / result.clip.speed;

        // Check clip boundary
        if (sourceTime >= result.clip.sourceOut) {
          const nextClip = findNextVideoClip(timeline, result.clip.timelineOut);
          if (nextClip) {
            seekTo(nextClip.timelineIn);
            rafRef.current = requestAnimationFrame(loop);
            return;
          } else {
            video.pause();
            setPlaying(false);
            cancelAnimationFrame(rafRef.current);
            return;
          }
        }
      } else {
        // Not in any clip — find next
        const nextClip = findNextVideoClip(timeline, sourceTime);
        if (nextClip) {
          seekTo(nextClip.timelineIn);
          rafRef.current = requestAnimationFrame(loop);
          return;
        } else {
          video.pause();
          setPlaying(false);
          cancelAnimationFrame(rafRef.current);
          return;
        }
      }

      if (typeof timelineTime === 'number' && !isNaN(timelineTime)) {
        setCurrentTime(timelineTime);
      }

      // Throttle store write to ~30fps
      const now = performance.now();
      if (now - lastThrottleRef.current > THROTTLE_MS) {
        useTimelineStore.getState().setPlayhead(timelineTime);
        lastThrottleRef.current = now;
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [seekTo]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const onLoaded = () => setDuration(video.duration);
    const onEnded = () => {
      setPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    video.addEventListener('loadedmetadata', onLoaded);
    video.addEventListener('ended', onEnded);
    return () => {
      video.removeEventListener('loadedmetadata', onLoaded);
      video.removeEventListener('ended', onEnded);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  return { videoRef, playing, currentTime, duration, seekTo, togglePlay, setCurrentTime };
}
