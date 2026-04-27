import React, { useEffect } from 'react';
import { useUIStore } from '../../store/uiStore';
import { useTimelineStore } from '../../store/timelineStore';
import TopBar from './TopBar';
import MainWorkspace from '../../pages/MainWorkspace';
import SettingsCenter from '../SettingsCenter';
import ExportCenter from '../ExportCenter';

export default function AppShell() {
  const currentView = useUIStore((s) => s.currentView);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (currentView !== 'workspace') return;
      // Ignore if typing in an input
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) return;

      switch (e.key) {
        case ' ': {
          e.preventDefault();
          const playBtn = document.querySelector('.preview-player-play-btn') as HTMLButtonElement | null;
          playBtn?.click();
          break;
        }
        case 'ArrowLeft': {
          e.preventDefault();
          const tl = useTimelineStore.getState();
          tl.requestSeek(Math.max(0, tl.playhead - (e.shiftKey ? 5 : 1)));
          break;
        }
        case 'ArrowRight': {
          e.preventDefault();
          const tl = useTimelineStore.getState();
          tl.requestSeek(tl.playhead + (e.shiftKey ? 5 : 1));
          break;
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [currentView]);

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
