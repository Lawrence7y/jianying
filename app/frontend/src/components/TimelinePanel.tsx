import React, { useRef, useEffect, useCallback, useState } from 'react';
import { useTimelineStore, type SnapType } from '../store/timelineStore';
import { useUIStore } from '../store/uiStore';
import { useProjectStore } from '../store/projectStore';
import { useSettingsStore } from '../store/settingsStore';
import { getThumbnail } from '../services/backendClient';
import {
  clampLeftTrimTimelineIn,
  clampRightTrimTimelineOut,
  sourceInForLeftTrim,
  sourceOutForRightTrim,
  type TrimBoundsInput,
} from './timeline/timelineEditMath';
import { clipAtTime, createClip, deleteClip, moveClip, batchMoveClips, splitClip, trimClip, updateAudioClip, updateSubtitleClip } from '@core/timeline-model';
import type { Clip, MediaClip, SubtitleClip, Timeline, TimelinePatch } from '@core/timeline-model';
import type { MediaAsset } from '@core/project-model';
import { useAiCommandStore } from '../store/aiCommandStore';

const BASE_TRACK_HEIGHTS: Record<string, number> = {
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

const LABEL_WIDTH = 80;
const MARKER_LANE_HEIGHT = 18;
const TIME_RULER_HEIGHT = 24;
const RULER_HEIGHT = MARKER_LANE_HEIGHT + TIME_RULER_HEIGHT;

type TimelineInteractionMode = 'move' | 'trim-left' | 'trim-right';

interface InteractionState {
  mode: TimelineInteractionMode;
  clipId: string;
  trackId: string;
  startMouseX: number;
  startTimelineIn: number;
  startTimelineOut: number;
  startSourceIn?: number;
  startSourceOut?: number;
  speed: number;
  currentTimelineIn: number;
  currentTimelineOut: number;
  duration: number;
  selectedClipIds: string[]; // all clips selected at drag start
}

interface TimelineHit {
  clip: Clip;
  trackId: string;
  edge: 'left' | 'right' | 'body';
}

function getTrackHeightScale(mode: string): number {
  if (mode === 'small') return 0.75;
  if (mode === 'large') return 1.5;
  return 1;
}

function mediaHue(mediaId: string): number {
  let hash = 0;
  for (let i = 0; i < mediaId.length; i++) hash = mediaId.charCodeAt(i) + ((hash << 5) - hash);
  return Math.abs(hash) % 360;
}

function formatRuler(secs: number): string {
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function getClipLabel(clip: Clip, media: MediaAsset[]): string {
  if (clip.type === 'subtitle') return clip.text.slice(0, 15);
  const source = media.find((m) => m.id === clip.mediaId);
  const prefix = source ? source.name : '未知素材';
  const text = clip.name || '';
  const display = `${prefix} - ${text.slice(0, 15)}`;
  return display.length > 30 ? `${display.slice(0, 27)}...` : display;
}

function getClipTooltip(clip: Clip, media: MediaAsset[]): string {
  if (clip.type === 'subtitle') return clip.text;
  const source = media.find((m) => m.id === clip.mediaId);
  const fileName = source ? source.name : '未知素材';
  const timeRange = `${clip.sourceIn.toFixed(1)}s - ${clip.sourceOut.toFixed(1)}s`;
  let text = `${fileName}\n时间: ${timeRange}\n${clip.name || ''}`;
  if (clip.metadata?.transition) {
    const t = clip.metadata.transition as { type?: string; duration?: number };
    const typeLabel = { cut: '硬切', fade: '淡入淡出', dissolve: '叠化', wipe: '擦除', zoom: '缩放' }[t.type || ''] || t.type;
    text += `\n转场: ${typeLabel || '自动'}${t.duration ? ` (${t.duration.toFixed(1)}s)` : ''}`;
  }
  return text;
}

function drawTransitionMarker(ctx: CanvasRenderingContext2D, cx: number, cy: number, cw: number, th: number, transitionType: string | undefined) {
  if (!transitionType || transitionType === 'cut') return;
  const iconSize = Math.min(16, th - 12);
  const iconX = cx + 2;
  const iconY = cy + (th - iconSize) / 2;
  ctx.save();
  if (transitionType === 'fade') {
    const grad = ctx.createLinearGradient(iconX, iconY, iconX + iconSize, iconY);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.8)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(iconX, iconY, iconSize, iconSize);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(iconX, iconY, iconSize, iconSize);
  } else if (transitionType === 'dissolve') {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1;
    for (let i = 0; i < iconSize; i += 3) {
      ctx.beginPath();
      ctx.moveTo(iconX + i, iconY);
      ctx.lineTo(iconX, iconY + i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    for (let i = 0; i < iconSize; i += 3) {
      ctx.beginPath();
      ctx.moveTo(iconX + iconSize - i, iconY + iconSize);
      ctx.lineTo(iconX + iconSize, iconY + iconSize - i);
      ctx.stroke();
    }
  } else if (transitionType === 'wipe') {
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.moveTo(iconX, iconY + iconSize);
    ctx.lineTo(iconX + iconSize, iconY);
    ctx.lineTo(iconX + iconSize, iconY + iconSize);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 1;
    ctx.strokeRect(iconX, iconY, iconSize, iconSize);
  } else if (transitionType === 'zoom') {
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 1.5;
    const r = iconSize / 2 - 2;
    ctx.beginPath();
    ctx.arc(iconX + iconSize / 2, iconY + iconSize / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(iconX + iconSize / 2 + r * 0.7, iconY + iconSize / 2 + r * 0.7);
    ctx.lineTo(iconX + iconSize - 1, iconY + iconSize - 1);
    ctx.stroke();
  }
  ctx.restore();
}

interface SnapCandidate {
  time: number;
  type: SnapType;
}

function snapTime(value: number, candidates: number[], threshold = 0.3): number {
  for (const candidate of candidates) {
    if (Math.abs(value - candidate) <= threshold) return candidate;
  }
  return value;
}

function snapTimeWithType(value: number, candidates: SnapCandidate[], threshold = 0.3): { snapped: number; type: SnapType | null } {
  for (const candidate of candidates) {
    if (Math.abs(value - candidate.time) <= threshold) return { snapped: candidate.time, type: candidate.type };
  }
  return { snapped: value, type: null };
}

function collectSnapCandidates(timeline: Timeline, excludeClipId: string | null, playhead: number): number[] {
  const candidates = new Set<number>([0, playhead]);
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.id === excludeClipId) continue;
      candidates.add(clip.timelineIn);
      candidates.add(clip.timelineOut);
    }
  }
  return Array.from(candidates).sort((a, b) => a - b);
}

function collectSnapCandidatesWithType(timeline: Timeline, excludeClipId: string | null, playhead: number): SnapCandidate[] {
  const candidates: SnapCandidate[] = [];
  const seen = new Set<number>();
  const add = (time: number, type: SnapType) => {
    if (!seen.has(time)) {
      seen.add(time);
      candidates.push({ time, type });
    }
  };
  add(0, 'clip-edge');
  add(playhead, 'playhead');
  for (const track of timeline.tracks) {
    for (const clip of track.clips) {
      if (clip.id === excludeClipId) continue;
      add(clip.timelineIn, 'clip-edge');
      add(clip.timelineOut, 'clip-edge');
    }
  }
  if (timeline.markers) {
    for (const marker of timeline.markers) {
      add(marker.time, 'marker');
    }
  }
  candidates.sort((a, b) => a.time - b.time);
  return candidates;
}

function isEditableTextTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable;
}

function clearSelectionIfMissing(): void {
  const selected = useTimelineStore.getState().selectedClipId;
  if (!selected) return;
  const tlAfter = useProjectStore.getState().getTimeline();
  const stillExists = !!tlAfter?.tracks.some((track) => track.clips.some((clip) => clip.id === selected));
  if (!stillExists) useTimelineStore.getState().setSelectedClip(null);
}

function drawWaveform(ctx: CanvasRenderingContext2D, data: Float32Array, x: number, y: number, width: number, height: number, color: string) {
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

async function extractWaveform(file: string): Promise<Float32Array> {
  const normalizedPath = file.replace(/\\/g, '/');
  const response = await fetch(`file:///${normalizedPath}`);
  const arrayBuffer = await response.arrayBuffer();
  const audioCtx = new OfflineAudioContext(1, 1, 44100);
  const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer);
  const rawData = audioBuffer.getChannelData(0);
  const samples = 1000;
  const blockSize = Math.floor(rawData.length / samples);
  const filteredData = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    let sum = 0;
    for (let j = 0; j < blockSize; j++) sum += Math.abs(rawData[i * blockSize + j]);
    filteredData[i] = sum / blockSize;
  }
  return filteredData;
}

function trimBoundsFromInteraction(interaction: InteractionState): TrimBoundsInput {
  return {
    startTimelineIn: interaction.startTimelineIn,
    startTimelineOut: interaction.startTimelineOut,
    startSourceIn: interaction.startSourceIn ?? 0,
    startSourceOut: interaction.startSourceOut ?? 0,
    speed: interaction.speed,
    minTimeline: 0,
  };
}

export default function TimelinePanel() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const suppressNextClickRef = useRef(false);
  const [scrollLeft, setScrollLeft] = useState(0);
  const aiSetPrompt = useAiCommandStore((s) => s.setPrompt);
  const aiParseAndPlan = useAiCommandStore((s) => s.parseAndPlan);
  const timeline = useTimelineStore((s) => s.getTimeline());
  const playhead = useTimelineStore((s) => s.playhead);
  const zoom = useTimelineStore((s) => s.zoom);
  const setZoom = useTimelineStore((s) => s.setZoom);
  const selectedClipId = useTimelineStore((s) => s.selectedClipId);
  const setSelectedClip = useTimelineStore((s) => s.setSelectedClip);
  const requestSeek = useTimelineStore((s) => s.requestSeek);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const projectFile = useProjectStore((s) => s.projectFile);
  const undoRedo = useProjectStore((s) => s.undoRedo);
  const undoAction = useProjectStore((s) => s.undoAction);
  const redoAction = useProjectStore((s) => s.redoAction);

  const [tooltip, setTooltip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [interaction, setInteraction] = useState<InteractionState | null>(null);
  const [selectedClipIds, setSelectedClipIds] = useState<string[]>([]);
  const isDraggingPlayhead = useRef(false);
  const snapIndicator = useTimelineStore((s) => s.snapIndicator);

  const media = projectFile?.media ?? [];
  const wheelZoomMode = useSettingsStore((s) => s.timeline.wheelZoom);
  const snapEnabled = useSettingsStore((s) => s.timeline.snap);
  const defaultTrackHeight = useSettingsStore((s) => s.timeline.defaultTrackHeight);
  const showVideoTrack = useSettingsStore((s) => s.timeline.showVideoTrack);
  const showAudioTrack = useSettingsStore((s) => s.timeline.showAudioTrack);
  const showSubtitleTrack = useSettingsStore((s) => s.timeline.showSubtitleTrack);
  const playheadFollow = useSettingsStore((s) => s.timeline.playheadFollow);

  const canUndoTimeline = (undoRedo?.undoStack.length ?? 0) > 0;
  const canRedoTimeline = (undoRedo?.redoStack.length ?? 0) > 0;
  const maxMediaDuration = Math.max(0, ...media.map(m => m.duration ?? 0));
  const totalSecs = Math.max(maxMediaDuration + 5, (timeline?.duration ?? 0) + 5, 30);
  const canvasMinWidth = Math.max(800, LABEL_WIDTH + totalSecs * zoom + 80);

  const thumbnailCache = useRef<Map<string, HTMLImageElement>>(new Map());
  const waveformCache = useRef<Map<string, Float32Array>>(new Map());
  const [thumbnailVersion, setThumbnailVersion] = useState(0);
  const THUMB_CACHE_KEY = 'aiedit_thumbnail_cache_v1';
  const THUMB_CACHE_MAX = 50;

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
      // Ignore corrupt thumbnail cache entries.
    }
  }, []);

  useEffect(() => {
    if (!timeline) return;
    const videoTrack = timeline.tracks.find((t) => t.type === 'video');
    if (!videoTrack) return;

    const toLoad: { mediaId: string; path: string; sourceIn: number }[] = [];
    for (const clip of videoTrack.clips) {
      if (!('mediaId' in clip)) continue;
      if (thumbnailCache.current.has(clip.mediaId)) continue;
      const asset = media.find((m) => m.id === clip.mediaId);
      if (asset && !asset.missing) toLoad.push({ mediaId: clip.mediaId, path: asset.path, sourceIn: clip.sourceIn });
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
            // Ignore persistence errors; thumbnails are an optimization only.
          }
        };
        img.src = url;
      }).catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [timeline, media]);

  const getVisibleTracks = useCallback((tl: Timeline) => {
    return tl.tracks.filter((track) => {
      if (!track.visible) return false;
      if (track.type === 'video' && !showVideoTrack) return false;
      if (track.type === 'audio' && !showAudioTrack) return false;
      if (track.type === 'subtitle' && !showSubtitleTrack) return false;
      return true;
    });
  }, [showVideoTrack, showAudioTrack, showSubtitleTrack]);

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
    const heightScale = getTrackHeightScale(defaultTrackHeight);
    const trackHeight = (type: string) => (BASE_TRACK_HEIGHTS[type] || 40) * heightScale;
    const trackList = getVisibleTracks(timeline);

    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#f3f4f6';
    ctx.fillRect(0, 0, LABEL_WIDTH, RULER_HEIGHT);
    ctx.fillStyle = '#4b5563';
    ctx.font = '10px sans-serif';
    ctx.fillText('Markers', 8, MARKER_LANE_HEIGHT - 5);

    ctx.fillStyle = '#fffbeb';
    ctx.fillRect(LABEL_WIDTH, 0, width - LABEL_WIDTH, MARKER_LANE_HEIGHT);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LABEL_WIDTH, MARKER_LANE_HEIGHT);
    ctx.lineTo(width, MARKER_LANE_HEIGHT);
    ctx.stroke();

    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(LABEL_WIDTH, MARKER_LANE_HEIGHT, width - LABEL_WIDTH, TIME_RULER_HEIGHT);
    ctx.strokeStyle = '#e5e7eb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LABEL_WIDTH, RULER_HEIGHT);
    ctx.lineTo(width, RULER_HEIGHT);
    ctx.stroke();

    ctx.fillStyle = '#6b7280';
    ctx.font = '10px sans-serif';
    for (let t = 0; t <= totalSecs; t += 5) {
      const x = LABEL_WIDTH + t * zoom;
      if (x > width) break;
      ctx.fillText(formatRuler(t), x + 2, RULER_HEIGHT - 6);
      ctx.beginPath();
      ctx.moveTo(x, RULER_HEIGHT - 4);
      ctx.lineTo(x, RULER_HEIGHT);
      ctx.stroke();
    }

    let y = RULER_HEIGHT;
    for (const track of trackList) {
      const th = trackHeight(track.type);

      ctx.fillStyle = '#f8f9fa';
      ctx.fillRect(0, y, LABEL_WIDTH, th);
      ctx.strokeStyle = '#e5e7eb';
      ctx.strokeRect(0, y, LABEL_WIDTH, th);
      ctx.fillStyle = '#1a1a2e';
      ctx.font = '11px sans-serif';
      ctx.fillText(track.name, 8, y + th / 2 - 2);

      const iconY = y + th - 16;
      const iconSize = 14;
      const iconPad = 2;
      const showMute = track.type === 'audio' || track.type === 'bgm';
      const iconStartX = showMute ? 2 : 6;

      ctx.font = '10px sans-serif';
      ctx.fillStyle = track.locked ? '#e03a3a' : '#9ca3af';
      ctx.fillText('🔒', iconStartX, iconY + 11);

      ctx.fillStyle = track.visible ? '#6b7280' : '#e03a3a';
      ctx.fillText('👁', iconStartX + (showMute ? 24 : 28), iconY + 11);

      if (showMute) {
        ctx.fillStyle = track.muted ? '#e03a3a' : '#6b7280';
        ctx.fillText('🔇', iconStartX + 48, iconY + 11);
      }

      ctx.fillStyle = '#fafbfc';
      ctx.fillRect(LABEL_WIDTH, y, width - LABEL_WIDTH, th);
      ctx.strokeStyle = '#eee';
      ctx.strokeRect(LABEL_WIDTH, y, width - LABEL_WIDTH, th);

      for (const clip of track.clips) {
        if (interaction && interaction.clipId === clip.id) continue;

        const cx = LABEL_WIDTH + clip.timelineIn * zoom;
        const cw = (clip.timelineOut - clip.timelineIn) * zoom;
        let color = TRACK_COLORS[track.type] || '#999';
        let isMissing = false;

        if ('mediaId' in clip) {
          const asset = media.find((m) => m.id === clip.mediaId);
          if (asset?.missing) {
            isMissing = true;
            color = '#E60012';
          } else if (track.type === 'video') {
            color = `hsl(${mediaHue(clip.mediaId)}, 70%, 45%)`;
          }
        }

        const thumb = 'mediaId' in clip ? thumbnailCache.current.get(clip.mediaId) : undefined;
        ctx.save();
        if (!track.visible) ctx.globalAlpha = 0.3;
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

        if (clip.id === selectedClipId || selectedClipIds.includes(clip.id)) {
          ctx.save();
          ctx.strokeStyle = '#00d5ff';
          ctx.lineWidth = 2;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(cx - 1, y + 3, cw + 2, th - 6);
          ctx.restore();
        }

        ctx.fillStyle = isMissing ? '#E60012' : '#fff';
        ctx.font = clip.type === 'subtitle' ? '10px sans-serif' : '9px sans-serif';
        const maxChars = Math.max(1, Math.floor(cw / 7));
        ctx.fillText(getClipLabel(clip, media).slice(0, maxChars), cx + 4, y + th / 2 + 3);
        if (isMissing) {
          ctx.fillStyle = '#E60012';
          ctx.font = '8px sans-serif';
          ctx.fillText('素材不可用', cx + 4, y + th - 4);
        }

        if (track.type === 'audio' && 'mediaId' in clip && !isMissing) {
          const asset = media.find((m) => m.id === clip.mediaId);
          if (asset) {
            const cached = waveformCache.current.get(clip.mediaId);
            if (cached) {
              drawWaveform(ctx, cached, cx + 1, y + 5, cw - 2, th - 10, color);
            } else if (!waveformCache.current.has(`loading:${clip.mediaId}`)) {
              waveformCache.current.set(`loading:${clip.mediaId}`, new Float32Array(0));
              extractWaveform(asset.path).then((data) => {
                waveformCache.current.set(clip.mediaId, data);
                waveformCache.current.delete(`loading:${clip.mediaId}`);
                setThumbnailVersion((v) => v + 1);
              }).catch(() => {});
            }
          }
        }

        if (clip.metadata?.transition) {
          const t = clip.metadata.transition as { type?: string; duration?: number };
          drawTransitionMarker(ctx, cx, y + 4, cw, th - 8, t.type);
        }

        ctx.restore();
      }

      y += th;
    }

    if (interaction) {
      // Find all clips that are being dragged
      const draggedClipIds = new Set(interaction.selectedClipIds);
      const delta = interaction.currentTimelineIn - interaction.startTimelineIn;

      let gy = RULER_HEIGHT;
      for (const track of trackList) {
        const th = trackHeight(track.type);
        for (const clip of track.clips) {
          if (!draggedClipIds.has(clip.id)) continue;
          const ghostIn = clip.timelineIn + delta;
          const ghostOut = clip.timelineOut + delta;
          const ghostX = LABEL_WIDTH + ghostIn * zoom;
          const ghostW = (ghostOut - ghostIn) * zoom;
          ctx.setLineDash([4, 4]);
          ctx.strokeStyle = '#E60012';
          ctx.lineWidth = 2;
          ctx.strokeRect(ghostX, gy + 4, ghostW, th - 8);
          ctx.setLineDash([]);
          ctx.fillStyle = 'rgba(230, 0, 18, 0.15)';
          ctx.fillRect(ghostX, gy + 4, ghostW, th - 8);
        }
        gy += th;
      }
    }

    if (snapIndicator.visible) {
      const SNAP_COLORS: Record<SnapType, string> = {
        'clip-edge': '#3b82f6',
        'playhead': '#22c55e',
        'marker': '#eab308',
      };
      const SNAP_LABELS: Record<SnapType, string> = {
        'clip-edge': '对齐',
        'playhead': '播放头',
        'marker': '标记',
      };
      const snapX = LABEL_WIDTH + snapIndicator.position * zoom;
      const snapColor = SNAP_COLORS[snapIndicator.type];
      ctx.save();
      // Glow effect
      ctx.shadowColor = snapColor;
      ctx.shadowBlur = 6;
      ctx.strokeStyle = snapColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(snapX, RULER_HEIGHT);
      ctx.lineTo(snapX, height);
      ctx.stroke();
      ctx.shadowBlur = 0;
      // Label badge
      const label = SNAP_LABELS[snapIndicator.type];
      ctx.font = '10px sans-serif';
      const textW = ctx.measureText(label).width + 8;
      ctx.fillStyle = snapColor;
      ctx.fillRect(snapX - textW / 2, RULER_HEIGHT, textW, 16);
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, snapX, RULER_HEIGHT + 8);
      ctx.restore();
    }

    const px = LABEL_WIDTH + playhead * zoom;
    ctx.strokeStyle = '#e03a3a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }, [
    timeline,
    playhead,
    zoom,
    totalSecs,
    media,
    interaction,
    selectedClipId,
    selectedClipIds,
    thumbnailVersion,
    defaultTrackHeight,
    getVisibleTracks,
    snapIndicator,
  ]);

  useEffect(() => {
    draw();
  }, [draw]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(() => draw());
    observer.observe(container);
    return () => observer.disconnect();
  }, [draw]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const onScroll = () => setScrollLeft(container.scrollLeft);
    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (playheadFollow === 'off') return;
    const container = containerRef.current;
    if (!container) return;
    const px = playhead * zoom;
    const scrollLeft = container.scrollLeft;
    const viewWidth = container.clientWidth;
    const margin = 60;
    if (px < scrollLeft + margin) {
      container.scrollLeft = Math.max(0, px - margin);
    } else if (px > scrollLeft + viewWidth - margin) {
      container.scrollLeft = px - viewWidth + margin;
    }
  }, [playhead, zoom, playheadFollow]);

  const findClipAtMouse = useCallback((clientX: number, clientY: number): TimelineHit | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || !timeline) return null;

    const mouseX = clientX - rect.left;
    const mouseY = clientY - rect.top;
    const heightScale = getTrackHeightScale(defaultTrackHeight);
    const trackHeight = (type: string) => (BASE_TRACK_HEIGHTS[type] || 40) * heightScale;
    const trackList = getVisibleTracks(timeline);

    let y = RULER_HEIGHT;
    for (const track of trackList) {
      const th = trackHeight(track.type);
      if (mouseY >= y && mouseY < y + th) {
        for (const clip of track.clips) {
          const cx = LABEL_WIDTH + clip.timelineIn * zoom;
          const cw = (clip.timelineOut - clip.timelineIn) * zoom;
          if (mouseX >= cx && mouseX <= cx + cw) {
            const edgePx = Math.min(8, Math.max(4, cw / 4));
            const edge = mouseX <= cx + edgePx ? 'left' : mouseX >= cx + cw - edgePx ? 'right' : 'body';
            return { clip, trackId: track.id, edge };
          }
        }
      }
      y += th;
    }
    return null;
  }, [timeline, zoom, defaultTrackHeight, getVisibleTracks]);

  const applyTimelinePatch = useCallback((patch: TimelinePatch) => {
    const store = useProjectStore.getState();
    store.applyPatch(patch);
    store.saveProject();
  }, []);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedClipIds.length > 0 ? selectedClipIds : (useTimelineStore.getState().selectedClipId ? [useTimelineStore.getState().selectedClipId!] : []);
    if (ids.length === 0) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    try {
      const result = deleteClip(tl, { clipIds: ids });
      applyTimelinePatch(result.patch);
      useTimelineStore.getState().setSelectedClip(null);
      setSelectedClipIds([]);
    } catch (e) {
      console.error('Delete clip failed', e);
    }
  }, [applyTimelinePatch, selectedClipIds]);

  const handleSplitSelected = useCallback(() => {
    const clipId = useTimelineStore.getState().selectedClipId;
    if (!clipId) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    const found = tl.tracks.flatMap((track) => track.clips).find((clip) => clip.id === clipId);
    if (!found || !('sourceIn' in found)) {
      console.warn('Split clip skipped: selected clip is not a media clip');
      return;
    }
    try {
      const result = splitClip(tl, { clipId, time: useTimelineStore.getState().playhead });
      applyTimelinePatch(result.patch);
    } catch (e) {
      console.error('Split clip failed', e);
    }
  }, [applyTimelinePatch]);

  const handleUndoTimeline = useCallback(() => {
    undoAction();
    clearSelectionIfMissing();
  }, [undoAction]);

  const handleRedoTimeline = useCallback(() => {
    redoAction();
    clearSelectionIfMissing();
  }, [redoAction]);

  const handleZoomOut = useCallback(() => setZoom(zoom - 10), [setZoom, zoom]);
  const handleZoomIn = useCallback(() => setZoom(zoom + 10), [setZoom, zoom]);
  const handleZoomReset = useCallback(() => setZoom(50), [setZoom]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableTextTarget(event.target)) return;

      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) useProjectStore.getState().redoAction();
        else useProjectStore.getState().undoAction();
        clearSelectionIfMissing();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        useProjectStore.getState().redoAction();
        clearSelectionIfMissing();
        return;
      }
      if ((event.key === 's' || event.key === 'S') && !event.ctrlKey && !event.metaKey) {
        event.preventDefault();
        handleSplitSelected();
        return;
      }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault();
        handleDeleteSelected();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleDeleteSelected, handleSplitSelected]);

  const handleMouseDown = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (rect) {
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      if (mouseX < LABEL_WIDTH && mouseY >= RULER_HEIGHT && timeline) {
        const heightScale = getTrackHeightScale(defaultTrackHeight);
        const thFn = (type: string) => (BASE_TRACK_HEIGHTS[type] || 40) * heightScale;
        const trackList = getVisibleTracks(timeline);
        let y = RULER_HEIGHT;
        for (const track of trackList) {
          const th = thFn(track.type);
          if (mouseY >= y && mouseY < y + th) {
            const iconY = y + th - 16;
            const showMute = track.type === 'audio' || track.type === 'bgm';
            const iconStartX = showMute ? 2 : 6;
            if (mouseY >= iconY && mouseY < iconY + 14) {
              if (mouseX >= iconStartX && mouseX < iconStartX + 20) {
                useTimelineStore.getState().toggleTrackLocked(track.id);
                return;
              }
              const eyeX = iconStartX + (showMute ? 24 : 28);
              if (mouseX >= eyeX && mouseX < eyeX + 20) {
                useTimelineStore.getState().toggleTrackHidden(track.id);
                return;
              }
              if (showMute && mouseX >= iconStartX + 48 && mouseX < iconStartX + 68) {
                useTimelineStore.getState().toggleTrackMuted(track.id);
                return;
              }
            }
            break;
          }
          y += th;
        }
        return;
      }

      const px = LABEL_WIDTH + playhead * zoom;
      if (Math.abs(mouseX - px) <= 8) {
        isDraggingPlayhead.current = true;
        suppressNextClickRef.current = true;
        if (canvasRef.current) canvasRef.current.style.cursor = 'col-resize';
        return;
      }
    }

    const hit = findClipAtMouse(e.clientX, e.clientY);
    suppressNextClickRef.current = false;
    if (!hit) {
      setSelectedClip(null);
      setSelectedClipIds([]);
      return;
    }

    // Ctrl+Click: toggle multi-select
    if (e.ctrlKey || e.metaKey) {
      setSelectedClipIds(prev => {
        if (prev.includes(hit.clip.id)) {
          const next = prev.filter(id => id !== hit.clip.id);
          setSelectedClip(next.length > 0 ? next[next.length - 1] : null);
          return next;
        } else {
          setSelectedClip(hit.clip.id);
          return [...prev, hit.clip.id];
        }
      });
      return;
    }

    // Regular click: if clicking on already-selected clip in multi-select, keep multi-select for drag
    const isPartOfMultiSelect = selectedClipIds.includes(hit.clip.id) && selectedClipIds.length > 1;

    if (!isPartOfMultiSelect) {
      setSelectedClip(hit.clip.id);
      setSelectedClipIds([hit.clip.id]);
    }

    const hitTrack = timeline?.tracks.find(t => t.id === hit.trackId);
    if (hitTrack?.locked) return;

    if (hit.edge !== 'body' && 'sourceIn' in hit.clip && 'sourceOut' in hit.clip) {
      setInteraction({
        mode: hit.edge === 'left' ? 'trim-left' : 'trim-right',
        clipId: hit.clip.id,
        trackId: hit.trackId,
        startMouseX: e.clientX,
        startTimelineIn: hit.clip.timelineIn,
        startTimelineOut: hit.clip.timelineOut,
        startSourceIn: hit.clip.sourceIn,
        startSourceOut: hit.clip.sourceOut,
        speed: hit.clip.speed || 1,
        currentTimelineIn: hit.clip.timelineIn,
        currentTimelineOut: hit.clip.timelineOut,
        duration: hit.clip.timelineOut - hit.clip.timelineIn,
        selectedClipIds: [hit.clip.id],
      });
      if (canvasRef.current) canvasRef.current.style.cursor = hit.edge === 'left' ? 'w-resize' : 'e-resize';
      return;
    }

    if (hit.edge === 'body') {
      const idsToMove = isPartOfMultiSelect ? selectedClipIds : [hit.clip.id];
      setInteraction({
        mode: 'move',
        clipId: hit.clip.id,
        trackId: hit.trackId,
        startMouseX: e.clientX,
        startTimelineIn: hit.clip.timelineIn,
        startTimelineOut: hit.clip.timelineOut,
        speed: 'speed' in hit.clip ? hit.clip.speed || 1 : 1,
        currentTimelineIn: hit.clip.timelineIn,
        currentTimelineOut: hit.clip.timelineOut,
        duration: hit.clip.timelineOut - hit.clip.timelineIn,
        selectedClipIds: idsToMove,
      });
      if (canvasRef.current) canvasRef.current.style.cursor = 'grabbing';
    }
  }, [findClipAtMouse, setSelectedClip, selectedClipIds, defaultTrackHeight, getVisibleTracks, timeline, zoom, playhead]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const tl = useTimelineStore.getState().getTimeline();
    if (!rect || !tl) {
      setTooltip(null);
      return;
    }

    // Playhead drag
    if (isDraggingPlayhead.current) {
      const mouseX = Math.max(0, e.clientX - rect.left - LABEL_WIDTH);
      const time = Math.max(0, mouseX / zoom);
      useTimelineStore.getState().setPlayhead(time);
      return;
    }

    if (interaction?.mode === 'trim-left' || interaction?.mode === 'trim-right') {
      suppressNextClickRef.current = true;
      const deltaTime = (e.clientX - interaction.startMouseX) / zoom;
      const typedCandidates = snapEnabled ? collectSnapCandidatesWithType(tl, interaction.clipId, playhead) : [];
      const bounds = trimBoundsFromInteraction(interaction);
      if (interaction.mode === 'trim-left') {
        let newIn = interaction.startTimelineIn + deltaTime;
        if (snapEnabled) {
          const result = snapTimeWithType(newIn, typedCandidates);
          newIn = result.snapped;
          if (result.type) {
            useTimelineStore.getState().setSnapIndicator({ visible: true, position: newIn, type: result.type });
          } else {
            useTimelineStore.getState().clearSnapIndicator();
          }
        }
        newIn = clampLeftTrimTimelineIn(newIn, bounds);
        setInteraction({ ...interaction, currentTimelineIn: newIn });
      } else {
        let newOut = interaction.startTimelineOut + deltaTime;
        if (snapEnabled) {
          const result = snapTimeWithType(newOut, typedCandidates);
          newOut = result.snapped;
          if (result.type) {
            useTimelineStore.getState().setSnapIndicator({ visible: true, position: newOut, type: result.type });
          } else {
            useTimelineStore.getState().clearSnapIndicator();
          }
        }
        newOut = clampRightTrimTimelineOut(newOut, bounds);
        setInteraction({ ...interaction, currentTimelineOut: newOut });
      }
      return;
    }

    if (interaction?.mode === 'move') {
      suppressNextClickRef.current = true;
      const deltaTime = (e.clientX - interaction.startMouseX) / zoom;
      let newIn = Math.max(0, interaction.startTimelineIn + deltaTime);
      if (snapEnabled) {
        const typedCandidates = collectSnapCandidatesWithType(tl, interaction.clipId, playhead);
        const result = snapTimeWithType(newIn, typedCandidates);
        newIn = result.snapped;
        if (result.type) {
          useTimelineStore.getState().setSnapIndicator({ visible: true, position: newIn, type: result.type });
        } else {
          useTimelineStore.getState().clearSnapIndicator();
        }
      }
      setInteraction({
        ...interaction,
        currentTimelineIn: newIn,
        currentTimelineOut: newIn + interaction.duration,
      });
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
      setTooltip({ text: getClipTooltip(result.clip, media), x: e.clientX - rect.left, y: e.clientY - rect.top - 10 });
    } else {
      setTooltip(null);
    }

    const hit = findClipAtMouse(e.clientX, e.clientY);
    if (canvasRef.current) {
      canvasRef.current.style.cursor = hit
        ? hit.edge === 'left'
          ? 'w-resize'
          : hit.edge === 'right'
            ? 'e-resize'
            : 'grab'
        : 'crosshair';
    }
  }, [interaction, zoom, media, findClipAtMouse, snapEnabled, playhead]);

  const handleMouseUp = useCallback(() => {
    useTimelineStore.getState().clearSnapIndicator();
    // Stop playhead drag
    if (isDraggingPlayhead.current) {
      isDraggingPlayhead.current = false;
      if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
      return;
    }
    if (!interaction) return;
    const tl = useProjectStore.getState().getTimeline();
    const changed =
      interaction.mode === 'move'
        ? Math.abs(interaction.currentTimelineIn - interaction.startTimelineIn) > 0.001
        : interaction.mode === 'trim-left'
          ? Math.abs(interaction.currentTimelineIn - interaction.startTimelineIn) > 0.001
          : Math.abs(interaction.currentTimelineOut - interaction.startTimelineOut) > 0.001;

    if (!changed) {
      setInteraction(null);
      if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
      return;
    }

    if (tl) {
      try {
        if (interaction.mode === 'move') {
          const delta = interaction.currentTimelineIn - interaction.startTimelineIn;
          if (interaction.selectedClipIds.length > 1) {
            const result = batchMoveClips(tl, { clipIds: interaction.selectedClipIds, delta });
            applyTimelinePatch(result.patch);
          } else {
            const result = moveClip(tl, { clipId: interaction.clipId, timelineIn: interaction.currentTimelineIn });
            applyTimelinePatch(result.patch);
          }
        } else if (interaction.mode === 'trim-left') {
          const bounds = trimBoundsFromInteraction(interaction);
          const result = trimClip(tl, {
            clipId: interaction.clipId,
            mode: 'left',
            timelineIn: interaction.currentTimelineIn,
            sourceIn: sourceInForLeftTrim(interaction.currentTimelineIn, bounds),
          });
          applyTimelinePatch(result.patch);
        } else if (interaction.mode === 'trim-right') {
          const bounds = trimBoundsFromInteraction(interaction);
          const result = trimClip(tl, {
            clipId: interaction.clipId,
            mode: 'right',
            timelineOut: interaction.currentTimelineOut,
            sourceOut: sourceOutForRightTrim(interaction.currentTimelineOut, bounds),
          });
          applyTimelinePatch(result.patch);
        }
      } catch (e) {
        console.error('Timeline clip edit failed', e);
      }
    }
    setInteraction(null);
    if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
  }, [interaction, applyTimelinePatch]);

  const handleMouseLeave = useCallback(() => {
    setTooltip(null);
    useTimelineStore.getState().clearSnapIndicator();
    if (isDraggingPlayhead.current) {
      isDraggingPlayhead.current = false;
      if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
    }
    if (interaction) {
      setInteraction(null);
      if (canvasRef.current) canvasRef.current.style.cursor = 'crosshair';
    }
  }, [interaction]);

  const handleCanvasClick = useCallback((e: React.MouseEvent<HTMLCanvasElement>) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mouseX = e.clientX - rect.left;
    const mouseY = e.clientY - rect.top;

    // Click on ruler area → add/remove marker
    if (mouseY >= MARKER_LANE_HEIGHT && mouseY < RULER_HEIGHT && mouseX >= LABEL_WIDTH) {
      const time = Math.max(0, (mouseX - LABEL_WIDTH + scrollLeft) / zoom);
      const tl = useTimelineStore.getState().getTimeline();
      const existing = tl?.markers?.find((m: any) => Math.abs(m.time - time) < 0.1);
      if (existing) {
        useTimelineStore.getState().removeMarker(existing.id);
      } else {
        useTimelineStore.getState().addMarker(time);
      }
      return;
    }

    const x = mouseX - LABEL_WIDTH;
    const time = Math.max(0, x / zoom);
    requestSeek(time);

    const tl = useTimelineStore.getState().getTimeline();
    if (!tl) return;
    const result = clipAtTime(tl, time);
    if (result && 'mediaId' in result.clip) setActiveMediaId(result.clip.mediaId, 'timeline');
  }, [zoom, scrollLeft, requestSeek, setActiveMediaId]);

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const mode = wheelZoomMode || 'ctrl';
    const shouldZoom =
      mode === 'always' ||
      (mode === 'ctrl' && (e.ctrlKey || e.metaKey)) ||
      (mode === 'shift' && e.shiftKey);
    if (shouldZoom) setZoom(zoom + (e.deltaY > 0 ? -10 : 10));
  }, [zoom, setZoom, wheelZoomMode]);

  const totalClips = timeline?.tracks?.reduce((sum, track) => sum + (track.clips?.length || 0), 0) ?? 0;
  const selectedSubtitleClip = React.useMemo(() => {
    if (!timeline || !selectedClipId) return null;
    const clip = timeline.tracks.flatMap((track) => track.clips).find((c) => c.id === selectedClipId);
    return clip?.type === 'subtitle' ? (clip as SubtitleClip) : null;
  }, [timeline, selectedClipId]);
  const [subtitleDraft, setSubtitleDraft] = useState('');
  const selectedAudioClip = React.useMemo(() => {
    if (!timeline || !selectedClipId) return null;
    const clip = timeline.tracks.flatMap((track) => track.clips).find((c) => c.id === selectedClipId);
    return clip?.type === 'audio' ? (clip as MediaClip) : null;
  }, [timeline, selectedClipId]);
  const [audioVolumeDraft, setAudioVolumeDraft] = useState(1);
  const [audioMutedDraft, setAudioMutedDraft] = useState(false);

  useEffect(() => {
    setSubtitleDraft(selectedSubtitleClip?.text ?? '');
  }, [selectedSubtitleClip?.id, selectedSubtitleClip?.text]);

  useEffect(() => {
    setAudioVolumeDraft(selectedAudioClip?.volume ?? 1);
    setAudioMutedDraft(selectedAudioClip?.disabled ?? false);
  }, [selectedAudioClip?.id, selectedAudioClip?.volume, selectedAudioClip?.disabled]);

  const handleSaveSubtitle = useCallback(() => {
    if (!selectedSubtitleClip) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    try {
      const result = updateSubtitleClip(tl, {
        clipId: selectedSubtitleClip.id,
        text: subtitleDraft,
      });
      applyTimelinePatch(result.patch);
    } catch (e) {
      console.error('Subtitle update failed', e);
    }
  }, [selectedSubtitleClip, subtitleDraft, applyTimelinePatch]);

  const handleSaveAudio = useCallback(() => {
    if (!selectedAudioClip) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;
    try {
      const result = updateAudioClip(tl, {
        clipId: selectedAudioClip.id,
        volume: audioVolumeDraft,
        disabled: audioMutedDraft,
      });
      applyTimelinePatch(result.patch);
    } catch (e) {
      console.error('Audio update failed', e);
    }
  }, [selectedAudioClip, audioVolumeDraft, audioMutedDraft, applyTimelinePatch]);

  return (
    <div className="panel" id="panel-timeline">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">时间线区</span>
          <span className="panel-subtitle">Video | Audio | Subtitle Tracks</span>
        </div>
        <div className="panel-actions" style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn" onClick={handleUndoTimeline} disabled={!canUndoTimeline}>撤销</button>
          <button className="btn" onClick={handleRedoTimeline} disabled={!canRedoTimeline}>重做</button>
          <button className="btn" onClick={handleSplitSelected} disabled={!selectedClipId}>分割</button>
          <button className="btn" onClick={handleDeleteSelected} disabled={!selectedClipId && selectedClipIds.length === 0}>删除</button>
          <button className="btn" onClick={handleZoomOut}>-</button>
          <input
            className="input"
            type="range"
            min={10}
            max={500}
            step={10}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            style={{ width: 120 }}
            aria-label="Timeline zoom"
          />
          <button className="btn" onClick={handleZoomIn}>+</button>
          <button className="btn" onClick={handleZoomReset}>重置</button>
          <button
            className="btn"
            onClick={() => { aiSetPrompt('把素材放到时间线上'); aiParseAndPlan(); }}
            style={{
              padding: '4px 8px',
              backgroundColor: '#444',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              fontSize: '12px',
            }}
          >
            放时间线
          </button>
        </div>
      </div>
      <div className="panel-body" style={{ padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {/* ─── Context Toolbar: shown when a clip is selected ─────────────── */}
        {selectedClipId && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 6, padding: '4px 10px',
            borderBottom: '1px solid var(--color-border)',
            background: '#1e293b', flexShrink: 0,
          }}>
            <span style={{ fontSize: 11, color: '#94a3b8', marginRight: 4 }}>已选中片段</span>
            <button
              className="btn"
              style={{ fontSize: 11, padding: '2px 8px' }}
              onClick={handleSplitSelected}
              title="在播放头处分割 (S)"
            >✂ 分割</button>
            <button
              className="btn"
              style={{ fontSize: 11, padding: '2px 8px', color: '#f87171', borderColor: '#f87171' }}
              onClick={handleDeleteSelected}
              title="删除选中片段 (Del)"
            >🗑 删除</button>
            {/* Audio clip: quick mute toggle */}
            {selectedAudioClip && (
              <button
                className="btn"
                style={{ fontSize: 11, padding: '2px 8px', background: selectedAudioClip.disabled ? '#fef2f2' : undefined }}
                onClick={() => {
                  const tl = useProjectStore.getState().getTimeline();
                  if (!tl || !selectedAudioClip) return;
                  try {
                    const result = updateAudioClip(tl, { clipId: selectedAudioClip.id, disabled: !selectedAudioClip.disabled });
                    applyTimelinePatch(result.patch);
                  } catch (e) { console.error(e); }
                }}
                title="快速静音切换"
              >{selectedAudioClip.disabled ? '🔇 已静音' : '🔊 静音'}</button>
            )}
            <span style={{ flex: 1 }} />
            <button
              className="btn"
              style={{ fontSize: 11, padding: '2px 8px', color: '#94a3b8' }}
              onClick={() => { setSelectedClip(null); setSelectedClipIds([]); }}
              title="取消选中 (Esc)"
            >✕ 取消</button>
          </div>
        )}
        {selectedSubtitleClip && (
          <div style={{ padding: 8, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong style={{ fontSize: 12 }}>字幕编辑</strong>
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                {selectedSubtitleClip.timelineIn.toFixed(2)}s - {selectedSubtitleClip.timelineOut.toFixed(2)}s
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              <textarea
                className="input"
                value={subtitleDraft}
                onChange={(event) => setSubtitleDraft(event.target.value)}
                rows={2}
                style={{ flex: 1, resize: 'vertical' }}
                placeholder="输入字幕文本"
              />
              <button
                className="btn btn-primary"
                onClick={handleSaveSubtitle}
                disabled={!subtitleDraft.trim() || subtitleDraft.trim() === selectedSubtitleClip.text}
              >
                保存字幕
              </button>
            </div>
            {!subtitleDraft.trim() && (
              <div style={{ marginTop: 4, fontSize: 11, color: '#e03a3a' }}>字幕不能为空</div>
            )}
          </div>
        )}
        {selectedAudioClip && (
          <div style={{ padding: 8, borderBottom: '1px solid var(--color-border)', background: 'var(--color-surface)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
              <strong style={{ fontSize: 12 }}>音频编辑</strong>
              <span style={{ fontSize: 11, color: '#6b7280' }}>
                {selectedAudioClip.timelineIn.toFixed(2)}s - {selectedAudioClip.timelineOut.toFixed(2)}s
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                音量 {Math.round(audioVolumeDraft * 100)}%
                <input
                  type="range"
                  min={0}
                  max={2}
                  step={0.05}
                  value={audioVolumeDraft}
                  onChange={(event) => setAudioVolumeDraft(Number(event.target.value))}
                />
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12 }}>
                <input
                  type="checkbox"
                  checked={audioMutedDraft}
                  onChange={(event) => setAudioMutedDraft(event.target.checked)}
                />
                静音
              </label>
              <button
                className="btn btn-primary"
                onClick={handleSaveAudio}
                disabled={audioVolumeDraft === (selectedAudioClip.volume ?? 1) && audioMutedDraft === (selectedAudioClip.disabled ?? false)}
              >
                保存音频
              </button>
            </div>
          </div>
        )}
        {totalClips === 0 ? (
          <div className="timeline-placeholder timeline-empty-state ui-state ui-state-empty" style={{ position: 'relative' }}>
            <p>视频轨 | 音频轨 | 字幕轨 | BGM 轨</p>
            <p className="panel-placeholder" style={{ marginTop: 8 }}>拖拽素材到此处或点击"加到视频轨"按钮</p>
            <div
              ref={containerRef}
              style={{ position: 'absolute', inset: 0, opacity: 0 }}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'copy';
              }}
              onDrop={(e) => {
                e.preventDefault();
                const raw = e.dataTransfer.getData('application/aiedit-media');
                if (!raw || !timeline) return;
                try {
                  const data = JSON.parse(raw) as { mediaId: string; type: string; sourceIn: number; sourceOut: number; name: string };
                  const clipType = data.type === 'audio' ? 'audio' : data.type === 'image' ? 'image' : 'video';
                  const tl = useProjectStore.getState().getTimeline();
                  if (!tl) return;
                  const result = createClip(tl, {
                    trackId: clipType === 'audio' ? 'track_audio_main' : 'track_video_main',
                    mediaId: data.mediaId,
                    type: clipType,
                    sourceIn: data.sourceIn,
                    sourceOut: Math.max(0.1, data.sourceOut),
                    timelineIn: 0,
                  });
                  useProjectStore.getState().applyPatch(result.patch);
                  useProjectStore.getState().saveProject();
                } catch {
                  // ignore
                }
              }}
            />
          </div>
        ) : (
          <div
            ref={containerRef}
            style={{ width: '100%', flex: 1, minHeight: 0, overflowX: 'auto', overflowY: 'auto', position: 'relative' }}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
            }}
            onDrop={(e) => {
              e.preventDefault();
              const raw = e.dataTransfer.getData('application/aiedit-media');
              if (!raw || !timeline) return;
              try {
                const data = JSON.parse(raw) as { mediaId: string; type: string; sourceIn: number; sourceOut: number; name: string };
                const container = containerRef.current;
                if (!container) return;
                const rect = container.getBoundingClientRect();
                const dropX = e.clientX - rect.left - LABEL_WIDTH + container.scrollLeft;
                const dropY = e.clientY - rect.top - RULER_HEIGHT;
                let time = Math.max(0, dropX / zoom);

                if (snapEnabled) {
                  const threshold = 0.3;
                  const candidates = new Set<number>([0]);
                  for (const tr of timeline.tracks) {
                    for (const c of tr.clips) {
                      candidates.add(c.timelineIn);
                      candidates.add(c.timelineOut);
                    }
                  }
                  for (const t of candidates) {
                    if (Math.abs(time - t) < threshold) { time = t; break; }
                  }
                }

                const heightScale = getTrackHeightScale(defaultTrackHeight);
                const th = (tp: string) => (BASE_TRACK_HEIGHTS[tp] || 40) * heightScale;
                let trackId = 'track_video_main';
                let y = 0;
                for (const t of timeline.tracks.filter(tv => tv.visible)) {
                  if (dropY >= y && dropY < y + th(t.type)) {
                    trackId = t.id;
                    break;
                  }
                  y += th(t.type);
                }

                const clipType = data.type === 'audio' ? 'audio' : data.type === 'image' ? 'image' : 'video';
                if (trackId.includes('audio') && clipType !== 'audio') trackId = 'track_audio_main';
                if (trackId.includes('subtitle')) trackId = 'track_video_main';
                if (trackId.includes('bgm') && clipType === 'video') trackId = 'track_video_main';

                const tl = useProjectStore.getState().getTimeline();
                if (!tl) return;
                const result = createClip(tl, {
                  trackId,
                  mediaId: data.mediaId,
                  type: clipType,
                  sourceIn: data.sourceIn,
                  sourceOut: Math.max(0.1, data.sourceOut),
                  timelineIn: time,
                });
                useProjectStore.getState().applyPatch(result.patch);
                useProjectStore.getState().saveProject();
              } catch {
                // ignore parse errors
              }
            }}
          >
            <canvas
              ref={canvasRef}
              style={{ width: canvasMinWidth, height: '100%', minWidth: 800, minHeight: 120, cursor: 'crosshair', display: 'block' }}
              onClick={handleCanvasClick}
              onMouseDown={handleMouseDown}
              onMouseMove={handleMouseMove}
              onMouseUp={handleMouseUp}
              onMouseLeave={handleMouseLeave}
              onWheel={handleWheel}
            />
            {timeline?.markers && timeline.markers.length > 0 && (
              <div className="timeline-marker-overlay" style={{ width: canvasMinWidth, height: RULER_HEIGHT }}>
                {timeline.markers.map((marker) => {
                  const x = LABEL_WIDTH + marker.time * zoom - scrollLeft;
                  if (x < LABEL_WIDTH - 12 || x > canvasMinWidth + 12) return null;
                  return (
                    <div
                      key={marker.id}
                      className="timeline-marker-diamond"
                      style={{
                        left: x - 6,
                        backgroundColor: marker.color || '#eab308',
                        transform: 'rotate(45deg)',
                      }}
                      title={formatRuler(marker.time)}
                      onClick={(e) => {
                        e.stopPropagation();
                        useTimelineStore.getState().removeMarker(marker.id);
                      }}
                    />
                  );
                })}
              </div>
            )}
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
