import { create } from 'zustand';
import type { Timeline, Seconds, MediaClip, SubtitleClip, Clip, ClipType } from '@core/timeline-model';
import { createClip, trimClip, splitClip, moveClip, deleteClip } from '@core/timeline-model';
import { useProjectStore } from './projectStore';

export type SnapType = 'clip-edge' | 'playhead' | 'marker';

interface TimelineUIState {
  playhead: Seconds;
  zoom: number; // pixels per second
  selectedClipId: string | null;
  /** Timestamp for one-off seek requests (e.g. timeline click). PreviewPanel consumes this. */
  seekRequest: number | null;
  snapIndicator: { visible: boolean; position: number; type: SnapType };

  setPlayhead: (t: Seconds) => void;
  setZoom: (z: number) => void;
  setSelectedClip: (id: string | null) => void;
  requestSeek: (time: Seconds) => void;
  clearSeekRequest: () => void;
  setSnapIndicator: (indicator: { visible: boolean; position: number; type: SnapType }) => void;
  clearSnapIndicator: () => void;

  addClipFromTranscript: (
    mediaId: string,
    trackId: string,
    sourceIn: Seconds,
    sourceOut: Seconds,
    timelineIn: Seconds,
    text: string,
    transcriptSegmentIds: string[],
  ) => void;

  getClips: () => Clip[];
  getTimeline: () => Timeline | null;

  addMarker: (time: number) => void;
  removeMarker: (markerId: string) => void;

  toggleTrackLocked: (trackId: string) => void;
  toggleTrackHidden: (trackId: string) => void;
  toggleTrackMuted: (trackId: string) => void;
}

export const useTimelineStore = create<TimelineUIState>((set, get) => ({
  playhead: 0,
  zoom: 50,
  selectedClipId: null,
  seekRequest: null,
  snapIndicator: { visible: false, position: 0, type: 'clip-edge' as SnapType },

  setPlayhead: (t) => set({ playhead: t }),
  setZoom: (z) => set({ zoom: Math.max(10, Math.min(500, z)) }),
  setSelectedClip: (id) => set({ selectedClipId: id }),
  requestSeek: (time) => set({ playhead: time, seekRequest: time }),
  clearSeekRequest: () => set({ seekRequest: null }),
  setSnapIndicator: (indicator) => set({ snapIndicator: indicator }),
  clearSnapIndicator: () => set({ snapIndicator: { visible: false, position: 0, type: 'clip-edge' as SnapType } }),

  addClipFromTranscript: (mediaId, trackId, sourceIn, sourceOut, timelineIn, text, transcriptSegmentIds) => {
    const store = useProjectStore.getState();
    const tl = store.getTimeline();
    if (!tl) return;

    // Add video clip
    const videoResult = createClip(tl, {
      trackId: 'track_video_main',
      mediaId,
      type: 'video',
      sourceIn,
      sourceOut,
      timelineIn,
    });
    store.applyPatch(videoResult.patch);

    // Add subtitle clip
    const updatedTl = store.getTimeline();
    if (!updatedTl) return;
    const subtitleResult = createClip(updatedTl, {
      trackId: 'track_subtitle_main',
      type: 'subtitle',
      timelineIn,
      sourceOut: sourceOut - sourceIn,
      text,
      transcriptSegmentIds,
    });
    store.applyPatch(subtitleResult.patch);
  },

  getClips: () => {
    const store = useProjectStore.getState();
    const tl = store.getTimeline();
    if (!tl) return [];
    return tl.tracks.flatMap((t) => t.clips);
  },

  getTimeline: () => {
    return useProjectStore.getState().getTimeline();
  },

  addMarker: (time: number) => {
    const ps = useProjectStore.getState();
    const timeline = ps.getTimeline();
    if (!timeline) return;

    const existingMarker = timeline.markers?.find(m => Math.abs(m.time - time) < 0.1);
    if (existingMarker) return;

    const newMarker = {
      id: `marker_${Date.now()}`,
      time,
      label: '',
      color: '#eab308',
    };

    if (!timeline.markers) {
      timeline.markers = [];
    }
    timeline.markers.push(newMarker);
    timeline.markers.sort((a, b) => a.time - b.time);

    ps.markDirty();
  },

  removeMarker: (markerId: string) => {
    const ps = useProjectStore.getState();
    const timeline = ps.getTimeline();
    if (!timeline || !timeline.markers) return;

    timeline.markers = timeline.markers.filter(m => m.id !== markerId);
    ps.markDirty();
  },

  toggleTrackLocked: (trackId: string) => {
    const ps = useProjectStore.getState();
    const tl = ps.getTimeline();
    if (!tl) return;
    const before = JSON.parse(JSON.stringify(tl));
    const track = tl.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.locked = !track.locked;
    const patch: import('@core/timeline-model').TimelinePatch = {
      id: `patch_toggle_locked_${Date.now()}`,
      description: `${track.locked ? '锁定' : '解锁'}轨道 ${track.name}`,
      before,
      after: JSON.parse(JSON.stringify(tl)),
      createdAt: new Date().toISOString(),
    };
    ps.applyPatch(patch);
  },

  toggleTrackHidden: (trackId: string) => {
    const ps = useProjectStore.getState();
    const tl = ps.getTimeline();
    if (!tl) return;
    const before = JSON.parse(JSON.stringify(tl));
    const track = tl.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.visible = !track.visible;
    const patch: import('@core/timeline-model').TimelinePatch = {
      id: `patch_toggle_hidden_${Date.now()}`,
      description: `${track.visible ? '显示' : '隐藏'}轨道 ${track.name}`,
      before,
      after: JSON.parse(JSON.stringify(tl)),
      createdAt: new Date().toISOString(),
    };
    ps.applyPatch(patch);
  },

  toggleTrackMuted: (trackId: string) => {
    const ps = useProjectStore.getState();
    const tl = ps.getTimeline();
    if (!tl) return;
    const before = JSON.parse(JSON.stringify(tl));
    const track = tl.tracks.find((t) => t.id === trackId);
    if (!track) return;
    track.muted = !track.muted;
    const patch: import('@core/timeline-model').TimelinePatch = {
      id: `patch_toggle_muted_${Date.now()}`,
      description: `${track.muted ? '静音' : '取消静音'}轨道 ${track.name}`,
      before,
      after: JSON.parse(JSON.stringify(tl)),
      createdAt: new Date().toISOString(),
    };
    ps.applyPatch(patch);
  },
}));
