import { create } from 'zustand';
import type { ProjectTemplate } from '@core/templates';
import { PRESET_TEMPLATES } from '@core/templates';

interface Track {
  id: string;
  type: 'video' | 'audio' | 'subtitle' | 'effect';
  name: string;
  locked: boolean;
  clips: any[];
}

interface TemplateStoreState {
  templates: ProjectTemplate[];
  selectedTemplate: ProjectTemplate | null;
  
  loadTemplates: () => void;
  selectTemplate: (templateId: string) => void;
  applyTemplate: (templateId: string) => Track[];
  saveCustomTemplate: (template: Omit<ProjectTemplate, 'id' | 'isPreset'>) => void;
  deleteCustomTemplate: (templateId: string) => void;
  getTemplateById: (templateId: string) => ProjectTemplate | undefined;
}

const CUSTOM_TEMPLATES_KEY = 'aiedit_custom_templates';

export const useTemplateStore = create<TemplateStoreState>((set, get) => ({
  templates: [],
  selectedTemplate: null,

  loadTemplates: () => {
    const presets = PRESET_TEMPLATES;
    
    let customTemplates: ProjectTemplate[] = [];
    try {
      const stored = localStorage.getItem(CUSTOM_TEMPLATES_KEY);
      if (stored) {
        customTemplates = JSON.parse(stored);
      }
    } catch (e) {
      console.error('Failed to load custom templates:', e);
    }

    set({ templates: [...presets, ...customTemplates] });
  },

  selectTemplate: (templateId: string) => {
    const template = get().templates.find(t => t.id === templateId);
    set({ selectedTemplate: template || null });
  },

  applyTemplate: (templateId: string) => {
    const template = get().templates.find(t => t.id === templateId);
    if (!template) return [];

    const trackStructure = template.config.trackStructure;
    if (!trackStructure || trackStructure.length === 0) {
      return [
        { id: 'main-video', type: 'video', name: '主视频', locked: false, clips: [] },
        { id: 'bgm', type: 'audio', name: '背景音乐', locked: false, clips: [] },
        { id: 'subtitle', type: 'subtitle', name: '字幕', locked: false, clips: [] },
      ];
    }

    return trackStructure.map(track => ({
      ...track,
      locked: track.locked ?? false,
      clips: [],
    }));
  },

  saveCustomTemplate: (templateData) => {
    const newTemplate: ProjectTemplate = {
      ...templateData,
      id: `custom_${Date.now()}`,
      isPreset: false,
    };

    const currentTemplates = get().templates;
    const customTemplates = currentTemplates.filter(t => !t.isPreset);
    const updatedCustomTemplates = [...customTemplates, newTemplate];

    try {
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(updatedCustomTemplates));
    } catch (e) {
      console.error('Failed to save custom template:', e);
    }

    const presetTemplates = currentTemplates.filter(t => t.isPreset);
    set({ templates: [...presetTemplates, ...updatedCustomTemplates] });
  },

  deleteCustomTemplate: (templateId: string) => {
    const currentTemplates = get().templates;
    const customTemplates = currentTemplates.filter(t => !t.isPreset && t.id !== templateId);

    try {
      localStorage.setItem(CUSTOM_TEMPLATES_KEY, JSON.stringify(customTemplates));
    } catch (e) {
      console.error('Failed to delete custom template:', e);
    }

    const presetTemplates = currentTemplates.filter(t => t.isPreset);
    set({ templates: [...presetTemplates, ...customTemplates] });
  },

  getTemplateById: (templateId: string) => {
    return get().templates.find(t => t.id === templateId);
  },
}));
