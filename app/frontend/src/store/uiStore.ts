import { create } from 'zustand';

export type SettingsTabKey = 'general' | 'ai' | 'timeline' | 'transcription' | 'export' | 'shortcuts' | 'integration';

interface UIState {
  currentView: 'workspace' | 'settings' | 'export';
  settingsTab: SettingsTabKey;
  showSettings: boolean;
  showExport: boolean;
  selectedTranscriptIds: string[];
  exportJobId: string | null;
  exportStatus: string;
  exportProgress: number;

  setCurrentView: (view: UIState['currentView']) => void;
  setSettingsTab: (tab: SettingsTabKey) => void;
  toggleSettings: () => void;
  toggleExport: () => void;
  setSelectedTranscriptIds: (ids: string[]) => void;
  toggleTranscriptId: (id: string) => void;
  setExportJob: (jobId: string | null) => void;
  setExportStatus: (status: string) => void;
  setExportProgress: (p: number) => void;
}

export const useUIStore = create<UIState>((set) => ({
  currentView: 'workspace',
  settingsTab: 'general',
  showSettings: false,
  showExport: false,
  selectedTranscriptIds: [],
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
}));
