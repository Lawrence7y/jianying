import React, { useEffect } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useTimelineStore } from '../../store/timelineStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useProjectStore } from '../../store/projectStore';
import TopBar from './TopBar';
import MainWorkspace from '../../pages/MainWorkspace';
import SettingsCenter from '../SettingsCenter';
import ExportCenter from '../ExportCenter';

function matchShortcut(e: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  const parts = binding.toLowerCase().split('+').map((s) => s.trim());
  const key = parts.pop() ?? '';
  const needsCtrl = parts.includes('ctrl') || parts.includes('control');
  const needsShift = parts.includes('shift');
  const needsAlt = parts.includes('alt');
  if (needsCtrl !== e.ctrlKey && needsCtrl !== e.metaKey) return false;
  if (needsShift !== e.shiftKey) return false;
  if (needsAlt !== e.altKey) return false;
  return e.key.toLowerCase() === key || e.code.toLowerCase() === `key${key.toUpperCase()}`;
}

export default function AppShell() {
  const currentView = useUIStore((s) => s.currentView);
  const shortcuts = useSettingsStore((s) => s.shortcuts.shortcuts);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (currentView !== 'workspace') return;
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

      // Built-in defaults (always active)
      switch (e.key) {
        case ' ': {
          e.preventDefault();
          const playBtn = document.querySelector('.preview-player-play-btn') as HTMLButtonElement | null;
          playBtn?.click();
          return;
        }
        case 'ArrowLeft': {
          e.preventDefault();
          const tl = useTimelineStore.getState();
          tl.requestSeek(Math.max(0, tl.playhead - (e.shiftKey ? 5 : 1)));
          return;
        }
        case 'ArrowRight': {
          e.preventDefault();
          const tl = useTimelineStore.getState();
          tl.requestSeek(tl.playhead + (e.shiftKey ? 5 : 1));
          return;
        }
      }

      // User-configurable shortcuts from settings
      if (matchShortcut(e, shortcuts.split || 's')) {
        e.preventDefault();
        // Split at playhead: find clip at current time and split
        const tl = useProjectStore.getState().getTimeline();
        const playhead = useTimelineStore.getState().playhead;
        if (tl) {
          const videoTrack = tl.tracks.find((t) => t.type === 'video');
          const clip = videoTrack?.clips.find((c) => playhead >= c.timelineIn && playhead < c.timelineOut);
          if (clip && 'mediaId' in clip) {
            const { splitClip } = require('@core/timeline-model');
            const result = splitClip(tl, { clipId: clip.id, time: playhead });
            useProjectStore.getState().applyPatch(result.patch);
            useProjectStore.getState().saveProject();
          }
        }
        return;
      }

      if (matchShortcut(e, shortcuts.delete || 'delete')) {
        e.preventDefault();
        const tl = useProjectStore.getState().getTimeline();
        const playhead = useTimelineStore.getState().playhead;
        if (tl) {
          const videoTrack = tl.tracks.find((t) => t.type === 'video');
          const clip = videoTrack?.clips.find((c) => playhead >= c.timelineIn && playhead < c.timelineOut);
          if (clip) {
            const { deleteClip } = require('@core/timeline-model');
            const result = deleteClip(tl, { clipIds: [clip.id] });
            useProjectStore.getState().applyPatch(result.patch);
            useProjectStore.getState().saveProject();
          }
        }
        return;
      }

      if (matchShortcut(e, shortcuts.export || 'ctrl+e')) {
        e.preventDefault();
        useUIStore.getState().toggleExport();
        return;
      }

      if (matchShortcut(e, shortcuts.settings || 'ctrl+,')) {
        e.preventDefault();
        useUIStore.getState().toggleSettings();
        return;
      }

      if (matchShortcut(e, shortcuts.undo || 'ctrl+z')) {
        e.preventDefault();
        useProjectStore.getState().undoAction();
        return;
      }

      if (matchShortcut(e, shortcuts.redo || 'ctrl+y')) {
        e.preventDefault();
        useProjectStore.getState().redoAction();
        return;
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [currentView, shortcuts]);

  return (
    <div className="app-shell">
      <TopBar />
      <main className="app-shell-main">
        {currentView === 'workspace' && <MainWorkspace />}
        {currentView === 'settings' && <SettingsCenter />}
        {currentView === 'export' && <ExportCenter mode="page" />}
      </main>
    </div>
  );
}
