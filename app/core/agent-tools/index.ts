// AI Agent Tool Interface - Main Export
export { ToolRegistry, toolRegistry } from './toolRegistry';
export { AgentBridge, createAgentBridge } from './agentBridge';
export { SecurityMiddleware, securityMiddleware } from './securityMiddleware';
export * from './types';

// Tool implementations
export * from './tools/timelineTools';
export * from './tools/mediaTools';
export * from './tools/exportTools';
export * from './tools/projectTools';
export * from './tools/smartEditTools';
export * from './tools/timelineActionTools';
export * from './tools/exportActionTools';
export * from './tools/smartEditActionTools';
export * from './tools/generateActionTools';
export * from './tools/askActionTools';
export * from './tools/timelineMarkerTools';
export * from './tools/templateTools';
export * from './tools/sceneTools';
export * from './tools/styleTools';
export * from './tools/beatSyncTools';
export * from './tools/beatSyncOperations';

// Registration function
import { toolRegistry } from './toolRegistry';
import {
  timelineGetClipsTool,
  timelineGetTracksTool,
  timelineGetStatsTool,
} from './tools/timelineTools';
import {
  mediaGetListTool,
  mediaGetInfoTool,
  mediaSearchTranscriptTool,
} from './tools/mediaTools';
import {
  exportGetCapabilitiesTool,
} from './tools/exportTools';
import {
  projectGetStatusTool,
  projectGetSettingsTool,
} from './tools/projectTools';
import {
  smartGetFillerWordsTool,
  smartGetHighlightsTool,
  smartAnalyzeSilenceTool,
} from './tools/smartEditTools';
import {
  timelineAddClipTool,
  timelineAddClipsFromRangesTool,
  timelineTrimClipTool,
  timelineSplitClipTool,
  timelineMoveClipTool,
  timelineReorderClipsTool,
  timelineDeleteClipsTool,
} from './tools/timelineActionTools';
import {
  exportJianyingDraftTool,
  exportVideoTool,
  exportAudioTool,
  exportCreateJobTool,
} from './tools/exportActionTools';
import {
  smartRemoveSilenceTool,
  smartRemoveFillerWordsTool,
  smartExtractHighlightsTool,
  smartCompressDurationTool,
} from './tools/smartEditActionTools';
import {
  generateSubtitlesTool,
  generateTitleTool,
  generateCoverCopyTool,
} from './tools/generateActionTools';
import { askClarificationTool } from './tools/askActionTools';
import {
  timelineAddMarkerTool,
  timelineRemoveMarkerTool,
  timelineGetMarkersTool,
} from './tools/timelineMarkerTools';
import {
  templateGetListTool,
  templateApplyTool,
  templateSaveTool,
} from './tools/templateTools';
import {
  sceneDetectTool,
  sceneDetectAndMarkTool,
} from './tools/sceneTools';
import {
  styleAnalyzeTool,
  styleTransferTool,
} from './tools/styleTools';
import { createBeatSyncTools } from './tools/beatSyncTools';

export function registerAllTools(): void {
  // Timeline tools
  toolRegistry.register(timelineGetClipsTool);
  toolRegistry.register(timelineGetTracksTool);
  toolRegistry.register(timelineGetStatsTool);

  // Media tools
  toolRegistry.register(mediaGetListTool);
  toolRegistry.register(mediaGetInfoTool);
  toolRegistry.register(mediaSearchTranscriptTool);

  // Export tools
  toolRegistry.register(exportGetCapabilitiesTool);

  // Project tools
  toolRegistry.register(projectGetStatusTool);
  toolRegistry.register(projectGetSettingsTool);

  // Smart edit tools
  toolRegistry.register(smartGetFillerWordsTool);
  toolRegistry.register(smartGetHighlightsTool);
  toolRegistry.register(smartAnalyzeSilenceTool);

  // Timeline action tools (Phase 1)
  toolRegistry.register(timelineAddClipTool);
  toolRegistry.register(timelineAddClipsFromRangesTool);
  toolRegistry.register(timelineTrimClipTool);
  toolRegistry.register(timelineSplitClipTool);
  toolRegistry.register(timelineMoveClipTool);
  toolRegistry.register(timelineReorderClipsTool);
  toolRegistry.register(timelineDeleteClipsTool);

  // Export action tools (Phase 1)
  toolRegistry.register(exportJianyingDraftTool);
  toolRegistry.register(exportVideoTool);
  toolRegistry.register(exportAudioTool);
  toolRegistry.register(exportCreateJobTool);

  // Smart edit action tools (Phase 1)
  toolRegistry.register(smartRemoveSilenceTool);
  toolRegistry.register(smartRemoveFillerWordsTool);
  toolRegistry.register(smartExtractHighlightsTool);
  toolRegistry.register(smartCompressDurationTool);

  // Generate action tools (Phase 1)
  toolRegistry.register(generateSubtitlesTool);
  toolRegistry.register(generateTitleTool);
  toolRegistry.register(generateCoverCopyTool);

  // Ask clarification tool (Phase 1)
  toolRegistry.register(askClarificationTool);

  // Timeline marker tools (Phase 2)
  toolRegistry.register(timelineAddMarkerTool);
  toolRegistry.register(timelineRemoveMarkerTool);
  toolRegistry.register(timelineGetMarkersTool);

  // Template tools (Phase 2)
  toolRegistry.register(templateGetListTool);
  toolRegistry.register(templateApplyTool);
  toolRegistry.register(templateSaveTool);

  // Scene detection tools (Phase 2)
  toolRegistry.register(sceneDetectTool);
  toolRegistry.register(sceneDetectAndMarkTool);

  // Style transfer tools (Phase 2)
  toolRegistry.register(styleAnalyzeTool);
  toolRegistry.register(styleTransferTool);

  // Beat sync tools (Phase 2)
  for (const tool of createBeatSyncTools()) {
    toolRegistry.register(tool);
  }
}
