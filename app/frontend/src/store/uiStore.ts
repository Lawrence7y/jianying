import { create } from 'zustand';
import type { SelectedSegment } from '@core/project-model/projectTypes';
import { getSelectedSegmentKey } from '@core/project-model/projectTypes';

export type SettingsTabKey = 'general' | 'ai' | 'timeline' | 'transcription' | 'export' | 'shortcuts' | 'integration';

interface UIState {
  currentView: 'workspace' | 'settings' | 'export';
  settingsTab: SettingsTabKey;
  showSettings: boolean;
  showExport: boolean;
  /** @deprecated Use `selectedSegments` with `toggleSelectedSegment` instead. */
  selectedTranscriptIds: string[];
  exportJobId: string | null;
  exportStatus: string;
  exportProgress: number;

  // V0.7: multi-media selection source of truth
  selectedSegments: SelectedSegment[];

  // V0.7: current "active" media for "current media" filter
  activeMediaId: string | null;
  activeMediaSource: 'user' | 'timeline' | 'preview' | null;

  setCurrentView: (view: UIState['currentView']) => void;
  setSettingsTab: (tab: SettingsTabKey) => void;
  toggleSettings: () => void;
  toggleExport: () => void;
  /** @deprecated Use `setSelectedSegments` or `addSelectedSegments` instead. */
  setSelectedTranscriptIds: (ids: string[]) => void;
  /** @deprecated Use `toggleSelectedSegment` instead. */
  toggleTranscriptId: (id: string) => void;
  setExportJob: (jobId: string | null) => void;
  setExportStatus: (status: string) => void;
  setExportProgress: (p: number) => void;

  // V0.7: multi-media selection methods
  setSelectedSegments: (segments: SelectedSegment[]) => void;
  addSelectedSegments: (segments: SelectedSegment[]) => void;
  addSelectedSegment: (seg: SelectedSegment) => void;
  removeSelectedSegment: (seg: SelectedSegment) => void;
  toggleSelectedSegment: (seg: SelectedSegment) => void;
  clearSelectedSegments: () => void;

  setActiveMediaId: (id: string | null, source: 'user' | 'timeline' | 'preview') => void;
}

export const useUIStore = create<UIState>((set) => ({
  currentView: 'workspace',
  settingsTab: 'general',
  showSettings: false,
  showExport: false,
  selectedTranscriptIds: [],
  selectedSegments: [],
  activeMediaId: null,
  activeMediaSource: null,
  exportJobId: null,
  exportStatus: '',
  exportProgress: 0,

  setCurrentView: (view) => set({ currentView: view }),
  setSettingsTab: (tab) => set({ settingsTab: tab }),

  toggleSettings: () =>
    set((s) => ({
      showSettings: !s.showSettings,
      currentView: s.currentView === 'settings' ? 'workspace' : 'settings',
    })),

  toggleExport: () =>
    set((s) => ({
      showExport: !s.showExport,
      currentView: s.currentView === 'export' ? 'workspace' : 'export',
    })),

  setSelectedTranscriptIds: (ids) => set({ selectedTranscriptIds: ids }),

  toggleTranscriptId: (id) =>
    set((s) => {
      const exists = s.selectedTranscriptIds.includes(id);
      return {
        selectedTranscriptIds: exists
          ? s.selectedTranscriptIds.filter((i) => i !== id)
          : [...s.selectedTranscriptIds, id],
      };
    }),

  setExportJob: (jobId) => set({ exportJobId: jobId }),
  setExportStatus: (status) => set({ exportStatus: status }),
  setExportProgress: (p) => set({ exportProgress: p }),

  // V0.7: multi-media selection methods
  setSelectedSegments: (segments) => set({
    selectedSegments: segments,
    selectedTranscriptIds: segments.map(s => s.segmentId),
  }),

  addSelectedSegments: (segments) => set((s) => {
    const existing = new Set(s.selectedSegments.map(getSelectedSegmentKey));
    const added = segments.filter(seg => !existing.has(getSelectedSegmentKey(seg)));
    const merged = [...s.selectedSegments, ...added];
    return {
      selectedSegments: merged,
      selectedTranscriptIds: merged.map(s => s.segmentId),
    };
  }),

  addSelectedSegment: (seg) => set((s) => {
    const key = getSelectedSegmentKey(seg);
    if (s.selectedSegments.some(x => getSelectedSegmentKey(x) === key)) return {};
    const merged = [...s.selectedSegments, seg];
    return {
      selectedSegments: merged,
      selectedTranscriptIds: merged.map(s => s.segmentId),
    };
  }),

  removeSelectedSegment: (seg) => set((s) => {
    const key = getSelectedSegmentKey(seg);
    const filtered = s.selectedSegments.filter(x => getSelectedSegmentKey(x) !== key);
    return {
      selectedSegments: filtered,
      selectedTranscriptIds: filtered.map(s => s.segmentId),
    };
  }),

  toggleSelectedSegment: (seg) => set((s) => {
    const key = getSelectedSegmentKey(seg);
    const exists = s.selectedSegments.some(x => getSelectedSegmentKey(x) === key);
    const merged = exists
      ? s.selectedSegments.filter(x => getSelectedSegmentKey(x) !== key)
      : [...s.selectedSegments, seg];
    return {
      selectedSegments: merged,
      selectedTranscriptIds: merged.map(s => s.segmentId),
    };
  }),

  clearSelectedSegments: () => set({ selectedSegments: [], selectedTranscriptIds: [] }),

  setActiveMediaId: (id, source) => set((s) => {
    if (s.activeMediaSource === 'user' && source !== 'user') return {};
    if (s.activeMediaSource === 'timeline' && source === 'preview') return {};
    return { activeMediaId: id, activeMediaSource: source };
  }),
}));
