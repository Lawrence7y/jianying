import React from 'react';
import MediaPanel from '../components/MediaPanel';
import PreviewPanel from '../components/PreviewPanel';
import TextPanel from '../components/TextPanel';
import AIChatPanel from '../components/AIChatPanel';
import TimelinePanel from '../components/TimelinePanel';
import AiPlanPreview from '../components/AiPlanPreview';
import BeatSyncPanel from '../components/BeatSyncPanel';

export default function MainWorkspace() {
  return (
    <div className="workspace">
      {/* 3-Panel: Media(+Text) | Preview | AI Chat (Jianying style) */}
      <div className="workspace-panels">
        <div className="workspace-panel-col workspace-panel-col--source" style={{ gap: 8 }}>
          <MediaPanel />
          <TextPanel />
          <BeatSyncPanel />
        </div>
        <div className="workspace-panel-col workspace-panel-col--preview">
          <PreviewPanel />
        </div>
        <div className="workspace-panel-col workspace-panel-col--ai">
          <AIChatPanel />
        </div>
      </div>

      {/* Timeline at bottom */}
      <div className="workspace-timeline">
        <TimelinePanel />
      </div>

      <AiPlanPreview />
    </div>
  );
}
