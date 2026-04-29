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
  const [volume, setVolumeState] = useState(1);
  const [muted, setMutedState] = useState(false);
  const [playbackRate, setPlaybackRateState] = useState(1);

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
  const lastSrcRef = useRef<string>('');
  const playbackIntentRef = useRef<boolean>(false);

  // Estimated-time fallback for smooth playhead during video transitions
  const lastGoodTimelineTimeRef = useRef<Seconds>(0);
  const lastGoodTimeAtRef = useRef<number>(0);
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
    // Normalize Windows paths to forward slashes for consistent file URLs
    const normalizedPath = asset.path.replace(/\\/g, '/');
    const fileUrl = `file://${normalizedPath}`;
    const targetSourceTime = result.sourceTime;

    // Use lastSrcRef to avoid re-setting src (video.src getter returns browser-normalized URL)
    const srcChanged = lastSrcRef.current !== fileUrl;
    if (srcChanged) {
      video.pause();
      video.src = fileUrl;
      lastSrcRef.current = fileUrl;
      video.load();
    }

    video.currentTime = targetSourceTime;
    activeClipRef.current = {
      clip: result.clip,
      assetPath: asset.path,
      expectedSourceTime: targetSourceTime,
    };
    setCurrentTime(time);
    // Reset estimated-time baseline to the exact seek target
    lastGoodTimelineTimeRef.current = time;
    lastGoodTimeAtRef.current = performance.now();
  }, []);

  const togglePlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (!video.src || video.src === window.location.href) {
        seekTo(currentTime);
      }
      playbackIntentRef.current = true;
      video.play().catch(() => {});
      setPlaying(true);
      startPlaybackLoop();
    } else {
      playbackIntentRef.current = false;
      video.pause();
      setPlaying(false);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
  }, [seekTo, currentTime]);

  // Helper: publish timeline position (throttled to store, immediate to local state)
  const publishTime = useCallback((timelineTime: Seconds, now: number) => {
    if (typeof timelineTime !== 'number' || isNaN(timelineTime)) return;
    setCurrentTime(timelineTime);
    if (now - lastThrottleRef.current > THROTTLE_MS) {
      useTimelineStore.getState().setPlayhead(timelineTime);
      lastThrottleRef.current = now;
    }
  }, []);

  const startPlaybackLoop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    const loop = () => {
      const video = videoRef.current;
      if (!video) {
        cancelAnimationFrame(rafRef.current);
        return;
      }

      // If user explicitly paused, stop the loop
      if (!playbackIntentRef.current) {
        cancelAnimationFrame(rafRef.current);
        return;
      }

      const timeline = useProjectStore.getState().getTimeline();
      if (!timeline) return;

      const active = activeClipRef.current;
      const now = performance.now();

      if (!active) {
        const tlTime = useTimelineStore.getState().playhead;
        seekTo(tlTime);
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      const clip = active.clip;
      const sourceTime = video.currentTime;
      const isSeeking = video.seeking;
      const isPaused = video.paused;

      // ── Transition / loading state ──────────────────────────────
      // When switching between video files, the browser pauses the video
      // and seeks to the new currentTime. During this gap video.currentTime
      // is unreliable (may still show the old video's position).
      // We use an estimated clock so the playhead keeps moving smoothly.
      if (isPaused || isSeeking) {
        video.play().catch(() => {});
        // Hold playhead at the expected clip start during src loading
        publishTime(lastGoodTimelineTimeRef.current, now);
        rafRef.current = requestAnimationFrame(loop);
        return;
      }

      // ── Normal playback ─────────────────────────────────────────
      const timelineTime =
        clip.timelineIn + (sourceTime - clip.sourceIn) / clip.speed;

      if (typeof timelineTime === 'number' && !isNaN(timelineTime)) {
        publishTime(timelineTime, now);
        // Update the fallback clock baseline
        lastGoodTimelineTimeRef.current = timelineTime;
        lastGoodTimeAtRef.current = now;
      }

      // ── Boundary check ──────────────────────────────────────────
      if (sourceTime >= clip.sourceOut || sourceTime < clip.sourceIn - 0.05) {
        const nextClip = findNextVideoClip(timeline, clip.timelineOut);
        if (nextClip) {
          seekTo(nextClip.timelineIn);
          rafRef.current = requestAnimationFrame(loop);
          return;
        } else {
          playbackIntentRef.current = false;
          video.pause();
          setPlaying(false);
          cancelAnimationFrame(rafRef.current);
          return;
        }
      }

      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
  }, [seekTo, publishTime]);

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
          playbackIntentRef.current = true;
          seekTo(nextClip.timelineIn);
          // Restart RAF loop in case it stopped when video paused at the end
          startPlaybackLoop();
          return;
        }
      }
      playbackIntentRef.current = false;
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
  }, [seekTo, startPlaybackLoop]);

  const changeVolume = useCallback((vol: number) => {
    const video = videoRef.current;
    if (video) {
      video.volume = Math.max(0, Math.min(1, vol));
      setVolumeState(video.volume);
      if (vol > 0 && video.muted) { video.muted = false; setMutedState(false); }
    }
  }, []);

  const toggleMute = useCallback(() => {
    const video = videoRef.current;
    if (video) { video.muted = !video.muted; setMutedState(video.muted); }
  }, []);

  const changeSpeed = useCallback((rate: number) => {
    const video = videoRef.current;
    if (video) { video.playbackRate = rate; setPlaybackRateState(rate); }
  }, []);

  const stepFrame = useCallback((direction: 'forward' | 'backward') => {
    const video = videoRef.current;
    if (!video) return;
    const fps = 30;
    const frameDuration = 1 / fps;
    const delta = direction === 'forward' ? frameDuration : -frameDuration;
    video.currentTime = Math.max(0, Math.min(video.duration || 0, video.currentTime + delta));
    if (!video.paused) video.pause();
  }, []);

  return { videoRef, playing, currentTime, duration, seekTo, togglePlay, setCurrentTime, volume, muted, playbackRate, changeVolume, toggleMute, changeSpeed, stepFrame };
}
