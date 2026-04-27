import { useRef, useCallback, useEffect, useState } from 'react';
import type { Seconds, MediaClip } from '@core/timeline-model';
import { clipAtTime, findNextVideoClip } from '@core/timeline-model';
import { useProjectStore } from '../store/projectStore';
import { useTimelineStore } from '../store/timelineStore';

interface ActiveClipInfo {
  clip: MediaClip;
  assetPath: string;
  expectedSourceTime: number;
}

export function useMediaPlayer() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState<Seconds>(0);
  const [duration, setDuration] = useState<Seconds>(0);

  // Update duration from timeline total length instead of single video duration
  useEffect(() => {
    const timeline = useProjectStore.getState().getTimeline();
    if (timeline && timeline.duration > 0) {
      setDuration(timeline.duration);
    }
  }, [currentTime]);

  const rafRef = useRef<number>(0);
  const lastThrottleRef = useRef<number>(0);
  const activeClipRef = useRef<ActiveClipInfo | null>(null);
  const transitionUntilRef = useRef<number>(0);
  const THROTTLE_MS = 33;

  const seekTo = useCallback((time: Seconds) => {
    const timeline = useProjectStore.getState().getTimeline();
    const projectFile = useProjectStore.getState().projectFile;
    if (!timeline || !projectFile) return;

    const result = clipAtTime(timeline, time);
    if (!result) return;

    const asset = projectFile.media.find((m) => m.id === result.clip.mediaId);
    if (!asset || !videoRef.current) return;

    const video = videoRef.current;
    const fileUrl = `file://${asset.path}`;
    const targetSourceTime = result.sourceTime;

    if (video.src !== fileUrl) {
      video.pause();
      video.src = fileUrl;
      video.load();
      // During src transition, currentTime may not reflect immediately.
      // Mark a ~400ms transition window to skip boundary checks.
      transitionUntilRef.current = performance.now() + 400;
    }

    video.currentTime = targetSourceTime;
    activeClipRef.current = {
      clip: result.clip,
      assetPath: asset.path,
      expectedSourceTime: targetSourceTime,
    };
    setCurrentTime(time);
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (!video.src || video.src === window.location.href) {
        seekTo(currentTime);
      }
      video.play().catch(() => {});
      setPlaying(true);
      startPlaybackLoop();
    } else {
      video.pause();
      setPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
  }, [seekTo, currentTime]);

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

      const active = activeClipRef.current;
      if (!active) {
        const tlTime = useTimelineStore.getState().playhead;
        seekTo(tlTime);
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      const sourceTime = video.currentTime;
      const clip = active.clip;
      const now = performance.now();

      // During src transition, skip boundary checks until currentTime stabilizes
      const inTransition = now < transitionUntilRef.current;
      const currentTimeNotStabilized =
        video.readyState < 1 ||
        Math.abs(sourceTime - active.expectedSourceTime) > 1.5;

      if (inTransition || currentTimeNotStabilized) {
        // Just update timeline time and continue
        const timelineTime =
          clip.timelineIn + (sourceTime - clip.sourceIn) / clip.speed;
        if (typeof timelineTime === 'number' && !isNaN(timelineTime)) {
          setCurrentTime(timelineTime);
          if (now - lastThrottleRef.current > THROTTLE_MS) {
            useTimelineStore.getState().setPlayhead(timelineTime);
            lastThrottleRef.current = now;
          }
        }
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      // Check if we've gone past this clip's source range
      if (sourceTime >= clip.sourceOut || sourceTime < clip.sourceIn - 0.05) {
        const nextClip = findNextVideoClip(timeline, clip.timelineOut);
        if (nextClip) {
          seekTo(nextClip.timelineIn);
          video.play().catch(() => {});
          rafRef.current = requestAnimationFrame(loop);
          return;
        } else {
          video.pause();
          setPlaying(false);
          cancelAnimationFrame(rafRef.current);
          return;
        }
      }

      // Normal playback: map sourceTime -> timelineTime
      const timelineTime =
        clip.timelineIn + (sourceTime - clip.sourceIn) / clip.speed;

      if (typeof timelineTime === 'number' && !isNaN(timelineTime)) {
        setCurrentTime(timelineTime);
        if (now - lastThrottleRef.current > THROTTLE_MS) {
          useTimelineStore.getState().setPlayhead(timelineTime);
          lastThrottleRef.current = now;
        }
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
      const timeline = useProjectStore.getState().getTimeline();
      if (!timeline) return;
      const active = activeClipRef.current;
      if (active) {
        const nextClip = findNextVideoClip(timeline, active.clip.timelineOut);
        if (nextClip) {
          seekTo(nextClip.timelineIn);
          // Ensure RAF loop continues after ended event
          setTimeout(() => {
            if (video.paused) {
              video.play().catch(() => {});
            }
            startPlaybackLoop();
          }, 50);
          return;
        }
      }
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
  }, [seekTo]);

  return { videoRef, playing, currentTime, duration, seekTo, togglePlay, setCurrentTime };
}
