import React from 'react';
import MediaPanel from '../components/MediaPanel';
import PreviewPanel from '../components/PreviewPanel';
import TextPanel from '../components/TextPanel';
import AIChatPanel from '../components/AIChatPanel';
import TimelinePanel from '../components/TimelinePanel';
import WorkflowNav from '../components/WorkflowNav';
import AiPlanPreview from '../components/AiPlanPreview';

export default function MainWorkspace() {
  return (
    <div className="workspace">
      {/* 5-Step Workflow Navigation */}
      <WorkflowNav currentStep={3} />

      {/* 4-Panel Layout: Materials | Preview | Text | AI Chat */}
      <div className="workspace-panels">
        <div className="workspace-panel-col">
          <MediaPanel />
        </div>
        <div className="workspace-panel-col">
          <PreviewPanel />
        </div>
        <div className="workspace-panel-col">
          <TextPanel />
        </div>
        <div className="workspace-panel-col">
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
