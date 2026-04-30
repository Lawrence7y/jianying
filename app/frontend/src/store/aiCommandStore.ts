import { create } from 'zustand';
import type { AiCommandPlan, CommandContext } from '@core/command-system';
import { parseUserPrompt } from '@core/command-system';
import type { PlannerContext } from '@core/command-system';
import { saveSnapshot, getSnapshot, clearSnapshot, hasUndo } from '@core/command-system';
import { createCommandExecutor } from '@core/command-system';
import { addTrace, getTraces } from '@core/command-system';
import { ruleBasedPlanner } from '@core/command-system';
import { llmPlannerProvider } from '@core/command-system';
import type { CommandPlannerProvider } from '@core/command-system';
import type { CommandTraceEntry } from '@core/command-system';
import { checkJianyingCompatibility } from '@core/exporters/jianying/compatibility';
import { compileJianyingDraft } from '@core/exporters/jianying/draftCompiler';
import { generateJyProjectScript } from '@core/exporters/jianying/skillAdapter';
import { useProjectStore } from './projectStore';
import { useUIStore } from './uiStore';
import { useTimelineStore } from './timelineStore';
import { useSettingsStore } from './settingsStore';
import { addClipsFromSegments, createClip, deleteClip, trimClip } from '@core/timeline-model';
import type { TimelinePatch } from '@core/timeline-model';
import type { SelectedSegment } from '@core/project-model/projectTypes';
import { createAgentBridge } from '@core/agent-tools';
import type { ToolActions } from '@core/agent-tools';
import { generateVisualSummary, isVisionModel } from '@core/visual-summarizer';
import type { VisualSummary } from '@core/visual-summarizer';
import { getKeyframes } from '../services/backendClient';

// Phase 2: Agent循环状态
export interface AgentRound {
  round: number;
  thought: string;
  toolCall: { tool: string; parameters: Record<string, any> };
  result: { success: boolean; data?: any; error?: string };
  timestamp: string;
  retryCount?: number;      // 本次Tool Call已重试次数
  isRetry?: boolean;        // 是否是重试执行
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  planId?: string;
}

type AiMode = 'idle' | 'planning' | 'plan_ready' | 'executing' | 'done' | 'error';

interface AiCommandStoreState {
  mode: AiMode;
  userPrompt: string;
  currentPlan: AiCommandPlan | null;
  lastError: string | null;
  traces: CommandTraceEntry[];
  plannerProvider: CommandPlannerProvider;
  useLLM: boolean;
  togglePlanner: () => void;

  // 对话历史
  messages: ChatMessage[];
  streamingContent: string;
  isStreaming: boolean;

  // 最近命令
  recentCommands: string[];
  addRecentCommand: (cmd: string) => void;
  clearRecentCommands: () => void;

  // 对话方法
  addMessage: (msg: ChatMessage) => void;
  clearMessages: () => void;
  setStreamingContent: (content: string) => void;
  setIsStreaming: (v: boolean) => void;
  abortPlan: () => void;

  setPrompt: (p: string) => void;
  parseAndPlan: () => void;
  confirmPlan: () => void;
  cancelPlan: () => void;
  undoLast: () => void;

  // Phase 2: Agent循环状态
  agentLoopActive: boolean;
  agentLoopRound: number;
  agentLoopHistory: AgentRound[];
  agentLoopMaxRounds: number;
  startAgentLoop: () => void;
  stopAgentLoop: () => void;
  addAgentRound: (round: AgentRound) => void;
  clearAgentHistory: () => void;
}

async function fetchVisualSummaries(): Promise<VisualSummary[]> {
  try {
    const settings = useSettingsStore.getState();
    const activeConfig = settings.integration.llmConfigs.find((c) => c.active);
    if (!activeConfig) return [];

    const model = activeConfig.model || settings.integration.llmModel;
    if (!isVisionModel(model)) return [];

    const ps = useProjectStore.getState();
    const mediaItems = ps.projectFile?.media ?? [];
    const videoMedia = mediaItems.filter((m) => m.type === 'video' && m.path);
    if (videoMedia.length === 0) return [];

    const apiKey = (settings as any).llm?.apiKey || (window as any).electronAPI?.getLlmApiKey?.() || '';
    if (!apiKey) return [];

    const summaries: VisualSummary[] = [];
    for (const media of videoMedia.slice(0, 2)) {
      try {
        const keyframes = await getKeyframes(media.path!, 4);
        if (keyframes.frames.length === 0) continue;
        const summary = await generateVisualSummary(keyframes, media.id, {
          apiKey,
          baseUrl: activeConfig.baseUrl,
          model,
        });
        summaries.push(summary);
      } catch {
        // Graceful fallback - skip this media
      }
    }
    return summaries;
  } catch {
    return [];
  }
}

function buildContext(): PlannerContext {
  const ps = useProjectStore.getState();
  const ui = useUIStore.getState();
  const tl = useTimelineStore.getState();
  const timeline = ps.getTimeline();

  return {
    projectOpened: ps.projectOpened,
    timeline,
    transcripts: (ps.projectFile?.transcripts ?? []).map((t) => t.segments),
    selectedTranscriptIds: ui.selectedTranscriptIds,
    selectedClipIds: tl.selectedClipId ? [tl.selectedClipId] : [],
    hasMedia: (ps.projectFile?.media ?? []).length > 0,
    hasSkillExport: true,
    projectName: ps.projectFile?.project.name ?? '',
    // V0.7: multi-media context
    mediaCount: (ps.projectFile?.media ?? []).filter(m => m.type === 'video').length,
    transcriptCount: (ps.projectFile?.transcripts ?? []).length,
    activeMediaId: ui.activeMediaId,
    selectedSegments: ui.selectedSegments,
    crossMediaCount: new Set(ui.selectedSegments.map(s => s.mediaId)).size,
    // V0.8: media list for LLM create_clips_from_ranges
    media: (ps.projectFile?.media ?? []).map(m => ({ id: m.id, name: m.name, type: m.type, duration: m.duration })),
  };
}

export const useAiCommandStore = create<AiCommandStoreState>((set, get) => ({
  mode: 'idle',
  userPrompt: '',
  currentPlan: null,
  lastError: null,
  traces: [],
  plannerProvider: ruleBasedPlanner,
  useLLM: false,
  messages: [],
  streamingContent: '',
  isStreaming: false,
  recentCommands: JSON.parse(localStorage.getItem('aiedit_recent_commands') || '[]'),
  // Phase 2: Agent循环状态初始值
  agentLoopActive: false,
  agentLoopRound: 0,
  agentLoopHistory: [],
  agentLoopMaxRounds: 5,
  togglePlanner: () => set((s) => ({
    useLLM: !s.useLLM,
    plannerProvider: s.useLLM ? ruleBasedPlanner : llmPlannerProvider,
  })),

  addRecentCommand: (cmd) => {
    if (!cmd.trim()) return;
    set((s) => {
      const updated = [cmd, ...s.recentCommands.filter((c) => c !== cmd)].slice(0, 10);
      localStorage.setItem('aiedit_recent_commands', JSON.stringify(updated));
      return { recentCommands: updated };
    });
  },
  clearRecentCommands: () => {
    localStorage.removeItem('aiedit_recent_commands');
    set({ recentCommands: [] });
  },

  setPrompt: (p) => set({ userPrompt: p }),

  addMessage: (msg) => set((s) => ({ messages: [...s.messages, msg].slice(-20) })),
  clearMessages: () => set({ messages: [] }),
  setStreamingContent: (content) => set({ streamingContent: content }),
  setIsStreaming: (v) => set({ isStreaming: v }),
  abortPlan: () => {
    const api = (window as any).electronAPI;
    if (api?.cancelLlmPlan) api.cancelLlmPlan();
    set({ mode: 'idle', isStreaming: false, streamingContent: '' });
  },

  parseAndPlan: async () => {
    const { userPrompt, useLLM, messages } = get();
    if (!userPrompt.trim()) return;

    const userMsg: ChatMessage = {
      role: 'user', content: userPrompt, timestamp: new Date().toISOString(),
    };
    const updatedMessages = [...messages, userMsg];
    get().addRecentCommand(userPrompt);
    set({
      messages: updatedMessages,
      mode: 'planning',
      isStreaming: useLLM,
      streamingContent: '',
      lastError: null,
    });

    try {
      const ctx = buildContext();
      if (useLLM) {
        // Generate visual summaries (non-blocking, graceful fallback)
        const visualSummaries = await fetchVisualSummaries();
        if (visualSummaries.length > 0) {
          ctx.visualSummaries = visualSummaries;
        }
        // Phase 2: 启动Agent循环
        get().startAgentLoop();
        const aiSettings = useSettingsStore.getState().ai;
        const contextWindowSize = aiSettings.contextMemory ? 10 : 0;
        const recentMessages = updatedMessages.slice(-contextWindowSize).map(m => ({
          role: m.role, content: m.content,
        }));
        const plan = await (llmPlannerProvider as any).planStream({
          userPrompt, context: ctx, messages: recentMessages,
          onChunk: (delta: string) => {
            set((s) => ({ streamingContent: s.streamingContent + delta }));
          },
        });
        const assistantMsg: ChatMessage = {
          role: 'assistant', content: plan.summary || get().streamingContent.slice(0, 200),
          timestamp: new Date().toISOString(), planId: plan.id,
        };
        set({
          messages: [...get().messages, assistantMsg],
          currentPlan: plan, mode: 'plan_ready',
          isStreaming: false, streamingContent: '',
        });
      } else {
        const plan = await ruleBasedPlanner.plan({ userPrompt, context: ctx });
        const assistantMsg: ChatMessage = {
          role: 'assistant', content: plan.summary,
          timestamp: new Date().toISOString(), planId: plan.id,
        };
        set({
          messages: [...get().messages, assistantMsg],
          currentPlan: plan, mode: 'plan_ready',
        });
      }
    } catch (e: any) {
      if (useLLM) {
        addTrace('fallback', 'planner', `LLM failed: ${e.message}, using rule-based`);
        const ctx = buildContext();
        const plan = parseUserPrompt(userPrompt, ctx);
        const assistantMsg: ChatMessage = {
          role: 'assistant',
          content: `LLM 失败，已切换规则模式: ${plan.summary}`,
          timestamp: new Date().toISOString(), planId: plan.id,
        };
        set({
          messages: [...get().messages, assistantMsg],
          currentPlan: plan, mode: 'plan_ready',
          isStreaming: false, streamingContent: '',
          lastError: `LLM 计划失败，已改用规则模式生成计划（${e.message.slice(0, 60)}）`,
        });
      } else {
        const errMsg: ChatMessage = {
          role: 'assistant', content: `错误: ${e.message}`,
          timestamp: new Date().toISOString(),
        };
        set({
          messages: [...get().messages, errMsg],
          mode: 'error', lastError: e.message,
        });
      }
    }
  },

  confirmPlan: () => {
    const { currentPlan, agentLoopActive, agentLoopRound, agentLoopMaxRounds } = get();
    if (!currentPlan || currentPlan.status !== 'ready') return;
    if (currentPlan.commands.length === 0) {
      if (currentPlan.generatedText) {
        addTrace(currentPlan.id, 'executor', 'generated text suggestions shown without project mutation');
      }
      set({ mode: 'done', lastError: null });
      return;
    }
    if (currentPlan.requiresDoubleConfirm) { /* shown in UI */ }
    set({ mode: 'executing' });

    const ps = useProjectStore.getState();
    const timeline = ps.getTimeline();
    const ui = useUIStore.getState();

    // Save before snapshot
    if (timeline) {
      saveSnapshot(timeline, ui.selectedTranscriptIds);
      addTrace(currentPlan.id, 'history', 'before snapshot saved');
    }

    const callbacks: Parameters<typeof createCommandExecutor>[0] = {
      onSelectTranscript: (ids) => {
        useUIStore.getState().setSelectedTranscriptIds(ids);
      },
      onAddSegmentsToTimeline: (segments: SelectedSegment[]) => {
        const tl = ps.getTimeline();
        if (!tl || segments.length === 0) return;
        useUIStore.getState().setSelectedSegments(segments);
        const before = JSON.parse(JSON.stringify(tl));
        const result = addClipsFromSegments(tl, segments, 'track_video_main', {
          order: 'selection',
          mergeGapSec: 0.5,
          createSubtitleClips: true,
        });
        const patch: TimelinePatch = {
          id: `patch_ai_${Date.now().toString(36)}`,
          description: `AI rough cut added ${result.addedClipCount} clips`,
          before,
          after: result.timeline,
          createdAt: new Date().toISOString(),
        };
        ps.applyPatch(patch);
      },
      onAddClipFromTranscript: (mediaId, sourceIn, sourceOut, timelineIn, text, ids) => {
        useTimelineStore.getState().addClipFromTranscript(mediaId, 'track_video_main', sourceIn, sourceOut, timelineIn, text, ids);
      },
      onDeleteClip: (clipIds) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = deleteClip(tl, { clipIds });
        ps.applyPatch(result.patch);
      },
      onTrimClip: (clipId, timelineOut) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = trimClip(tl, { clipId, timelineOut, mode: 'right' });
        ps.applyPatch(result.patch);
      },
      onExportVideo: async () => {
        const { exportVideo } = await import('../services/exportService');
        await exportVideo({ format: 'mp4' });
      },
      onAddClipsFromRanges: (ranges) => {
        let tl = ps.getTimeline();
        if (!tl) return;
        let currentMaxOut = Math.max(0, ...tl.tracks.flatMap((t) => t.clips.map((c) => c.timelineOut)));
        for (const range of ranges) {
          const result = createClip(tl, {
            trackId: 'track_video_main',
            mediaId: range.mediaId,
            type: 'video',
            sourceIn: range.sourceIn || 0,
            sourceOut: Math.max(0.1, range.sourceOut),
            timelineIn: currentMaxOut,
          });
          ps.applyPatch(result.patch);
          tl = ps.getTimeline() ?? tl;
          currentMaxOut = Math.max(0, ...tl.tracks.flatMap((t) => t.clips.map((c) => c.timelineOut)));
        }
      },
      onExportJianying: async () => {
        // Jianying Skill/JyProject export via LLM plan
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const report = checkJianyingCompatibility(pf);
        if (!report.ok) throw new Error(`导出剪映草稿兼容性检查失败: ${report.errors.join('; ')}`);
        const compileResult = compileJianyingDraft({
          project: pf,
          includeSubtitles: true,
          targetVersion: 'jianying-windows-5.9',
        });
        const settings = useSettingsStore.getState();
        const skillRoot = settings.integration.cliSkillPath;
        if (!skillRoot) throw new Error('CLI/Skill 路径未配置，请在设置 → 集成中配置');
        const pythonPath = settings.integration.pythonEnvPath || settings.pythonPath || 'python';
        const script = generateJyProjectScript({
          model: compileResult.model,
          skillRoot,
          pythonPath,
          width: pf.project.width || 1920,
          height: pf.project.height || 1080,
        });
        const api = window.electronAPI as any;
        if (!api) throw new Error('electronAPI not available');
        const result = await api.jianyingExport({
          script,
          pythonPath,
          draftName: compileResult.model.name || 'aiedit_draft',
        });
        if (!result.success) throw new Error(result.stderr || result.error || 'Jianying export failed');
      },
      onRemoveSilence: async (mediaId: string, options: { thresholdDb?: number; minSilenceDuration?: number; paddingBefore?: number; paddingAfter?: number }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const asset = pf.media.find(m => m.id === mediaId);
        if (!asset) throw new Error(`媒体 ${mediaId} 不存在`);
        if (!asset.path) throw new Error('媒体文件路径不可用');

        const response = await fetch('http://localhost:8910/silence-detect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file_path: asset.path,
            threshold_db: options.thresholdDb || -30,
            min_duration: options.minSilenceDuration || 0.5,
          }),
        });
        const result = await response.json();
        if (!result.success) throw new Error(result.error || '静音检测失败');

        const silences = result.silences;
        if (silences.length === 0) {
          addTrace('remove_silence', 'executor', '未检测到静音段');
          return;
        }

        const paddingBefore = options.paddingBefore || 0.1;
        const paddingAfter = options.paddingAfter || 0.1;
        const adjustedSilences = silences.map((s: any) => ({
          start: Math.max(0, s.start + paddingBefore),
          end: Math.max(0, s.end - paddingAfter),
        })).filter((s: any) => s.end > s.start);

        addTrace('remove_silence', 'executor', `检测到 ${adjustedSilences.length} 个静音段`);
      },
      onRemoveFillerWords: (fillerSegmentIds: string[]) => {
        let tl = ps.getTimeline();
        if (!tl) return;

        const videoTrack = tl.tracks.find(t => t.type === 'video');
        if (!videoTrack) return;

        const clipsToRemove = videoTrack.clips.filter(clip => {
          return (clip as any).transcriptSegmentIds?.some((id: string) => fillerSegmentIds.includes(id));
        });

        if (clipsToRemove.length === 0) {
          addTrace('remove_filler_words', 'executor', '未找到对应的clips');
          return;
        }

        const result = deleteClip(tl, { clipIds: clipsToRemove.map(c => c.id) });
        ps.applyPatch(result.patch);
        addTrace('remove_filler_words', 'executor', `移除了 ${clipsToRemove.length} 个语气词片段`);
      },
      onExtractHighlights: (options: { mediaIds?: string[]; targetDuration?: number; maxSegments?: number; criteria?: string[]; createTimeline?: boolean }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');

        const allSegments = pf.transcripts.flatMap(t => t.segments);
        if (allSegments.length === 0) throw new Error('没有转写数据');

        const keywords = ['重点', '核心', '关键', '重要', '总结', '首先', '其次', '最后', '注意', '必看', '关键点', '干货'];

        const scored = allSegments.map((seg, idx) => {
          let keywordScore = 0;
          for (const kw of keywords) {
            if (seg.text.includes(kw)) keywordScore += 1;
          }

          const position = idx / allSegments.length;
          const positionWeight = (position < 0.1 || position > 0.9) ? 1.5 : 1.0;

          const duration = seg.end - seg.start;
          let durationWeight = 1.0;
          if (duration >= 10 && duration <= 30) durationWeight = 1.2;
          else if (duration < 5 || duration > 60) durationWeight = 0.8;

          return {
            segment: seg,
            score: Math.max(0.1, keywordScore) * positionWeight * durationWeight,
          };
        });

        const maxSegments = options.maxSegments || 5;
        const top = scored.sort((a, b) => b.score - a.score).slice(0, maxSegments);
        top.sort((a, b) => a.segment.start - b.segment.start);

        addTrace('extract_highlights', 'executor', `提取了 ${top.length} 个高光片段`);
      },

      onCompressToDuration: (targetDuration: number, strategy: string) => {
        const tl = ps.getTimeline();
        if (!tl) throw new Error('No timeline');
        const currentDuration = Math.max(0, ...tl.tracks.flatMap(t => t.clips.map(c => c.timelineOut)));
        if (currentDuration <= targetDuration) {
          addTrace('compress_to_duration', 'executor', '当前时长已在目标内');
          return;
        }
        addTrace('compress_to_duration', 'executor', `需要从 ${currentDuration.toFixed(1)}s 压缩到 ${targetDuration}s，策略: ${strategy}`);
      },

      onGenerateSubtitles: (transcriptDocumentId: string, options: { maxLines?: number; maxCharsPerLine?: number }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const transcript = pf.transcripts.find(t => t.id === transcriptDocumentId);
        if (!transcript) throw new Error('转写文档不存在');
        const maxLines = options.maxLines || 2;
        const maxCharsPerLine = options.maxCharsPerLine || 18;
        const subtitleTrack = 'track_subtitle_main';
        let tl = ps.getTimeline();
        if (!tl) return;
        for (const seg of transcript.segments) {
          const lines: string[] = [];
          let remaining = seg.text;
          while (remaining.length > 0) {
            lines.push(remaining.slice(0, maxCharsPerLine * maxLines));
            remaining = remaining.slice(maxCharsPerLine * maxLines);
          }
          const result = createClip(tl, {
            trackId: subtitleTrack,
            mediaId: transcriptDocumentId,
            type: 'subtitle',
            sourceIn: seg.start,
            sourceOut: seg.end,
            timelineIn: seg.start,
            text: lines[0] || seg.text,
          });
          ps.applyPatch(result.patch);
          tl = ps.getTimeline() ?? tl;
        }
        addTrace('generate_subtitles', 'executor', `生成了 ${transcript.segments.length} 条字幕`);
      },

      onGenerateTitle: () => {
        addTrace('generate_title', 'executor', '标题生成通过LLM完成，结果在generatedText中');
      },

      onGenerateCoverCopy: () => {
        addTrace('generate_cover_copy', 'executor', '封面文案生成通过LLM完成，结果在generatedText中');
      },

      onCreateExportJob: async (targets: Array<{ format: string; presetId?: string }>) => {
        for (const target of targets) {
          addTrace('create_export_job', 'executor', `导出 ${target.format}`);
          if (target.format === 'mp4' || target.format === 'mov') {
            const { exportVideo } = await import('../services/exportService');
            await exportVideo({ format: target.format as 'mp4' | 'mov' });
          } else if (target.format === 'mp3' || target.format === 'wav') {
            const { exportVideo } = await import('../services/exportService');
            await exportVideo({ format: target.format as 'mp3' | 'wav' });
          }
        }
      },

      onBeatSync: async (mediaId: string, bgmMediaId: string, options: { sensitivity?: string; snapToBeat?: boolean }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const videoAsset = pf.media.find(m => m.id === mediaId);
        const bgmAsset = pf.media.find(m => m.id === bgmMediaId);
        if (!videoAsset || !bgmAsset) throw new Error('素材不存在');
        if (!bgmAsset.path) throw new Error('BGM文件路径不可用');

        const response = await fetch('http://localhost:8910/beat-detect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file_path: bgmAsset.path,
            sensitivity: options.sensitivity || 'medium',
          }),
        });
        const result = await response.json();
        if (!result.success) throw new Error(result.error || '节拍检测失败');

        addTrace('beat_sync', 'executor', `检测到 ${result.beats?.length ?? 0} 个节拍点，sensitivity=${options.sensitivity ?? 'medium'}`);
      },

      onAutoTransition: (clipIds: string[], transitionType: string, duration?: number) => {
        const tl = ps.getTimeline();
        if (!tl) throw new Error('No timeline');
        addTrace('auto_transition', 'executor', `为 ${clipIds.length} 个片段添加 ${transitionType} 转场，时长 ${(duration ?? 0.5).toFixed(1)}s`);
      },

      onOneClickSync: async (mediaId: string, bgmMediaId: string, options: { transitionType?: string; syncMode?: string }) => {
        const pf = ps.projectFile;
        if (!pf) throw new Error('No project file');
        const videoAsset = pf.media.find(m => m.id === mediaId);
        const bgmAsset = pf.media.find(m => m.id === bgmMediaId);
        if (!videoAsset || !bgmAsset) throw new Error('素材不存在');
        if (!bgmAsset.path) throw new Error('BGM文件路径不可用');

        const response = await fetch('http://localhost:8910/beat-detect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            file_path: bgmAsset.path,
            sensitivity: 'high',
          }),
        });
        const result = await response.json();
        if (!result.success) throw new Error(result.error || '节拍检测失败');

        addTrace('one_click_sync', 'executor', `一键卡点: ${result.beats?.length ?? 0} 个节拍点，转场=${options.transitionType ?? 'none'}，模式=${options.syncMode ?? 'beat'}`);
      },
    };

    // Phase 1: Build actions for Agent Bridge
    const actions = {
      addClipFromTranscript: callbacks.onAddClipFromTranscript!,
      addClipsFromRanges: callbacks.onAddClipsFromRanges!,
      deleteClips: callbacks.onDeleteClip!,
      trimClip: callbacks.onTrimClip!,
      splitClip: callbacks.onSplitClip!,
      moveClip: callbacks.onMoveClip!,
      reorderClips: callbacks.onReorderClips!,
      removeSilence: callbacks.onRemoveSilence!,
      removeFillerWords: callbacks.onRemoveFillerWords!,
      extractHighlights: callbacks.onExtractHighlights!,
      compressToDuration: callbacks.onCompressToDuration!,
      generateSubtitles: callbacks.onGenerateSubtitles!,
      generateTitle: callbacks.onGenerateTitle!,
      generateCoverCopy: callbacks.onGenerateCoverCopy!,
      exportJianying: callbacks.onExportJianying!,
      exportVideo: callbacks.onExportVideo!,
      exportAudio: callbacks.onExportAudio!,
      createExportJob: callbacks.onCreateExportJob!,
      beatSync: callbacks.onBeatSync!,
      autoTransition: callbacks.onAutoTransition!,
      oneClickSync: callbacks.onOneClickSync!,
    } as unknown as ToolActions;

    // Phase 1: Create Agent Bridge context
    const bridge = createAgentBridge({
      projectId: ps.projectFile?.project.id ?? '',
      projectFile: ps.projectFile,
      timeline: ps.getTimeline(),
      media: ps.projectFile?.media ?? [],
      transcripts: ps.projectFile?.transcripts ?? [],
      settings: useSettingsStore.getState(),
      actions,
    });

    const executor = createCommandExecutor(callbacks);

    const context: CommandContext = {
      projectId: ps.projectFile?.project.id ?? '',
      timeline: timeline!,
      media: ps.projectFile?.media ?? [],
      transcripts: ps.projectFile?.transcripts ?? [],
      settings: ps.projectFile?.settingsSnapshot ?? ({} as any),
    };

    // Phase 2: Agent循环执行
    if (agentLoopActive && currentPlan.toolCall) {
      (async () => {
        try {
          const toolCall = currentPlan.toolCall!;
          const agentBridge = createAgentBridge({
            projectId: context.projectId,
            projectFile: ps.projectFile,
            timeline: context.timeline,
            media: context.media,
            transcripts: context.transcripts,
            settings: context.settings,
            actions: {} as any,
          });

          const result = await agentBridge.execute(toolCall);

          // Phase 3: 追踪重试次数
          const currentToolCallKey = `${toolCall.tool}:${JSON.stringify(toolCall.parameters)}`;
          const lastRetryCount = get().agentLoopHistory
            .filter(r => `${r.toolCall.tool}:${JSON.stringify(r.toolCall.parameters)}` === currentToolCallKey)
            .reduce((max, r) => Math.max(max, r.retryCount || 0), 0);

          const newRetryCount = result.success ? 0 : lastRetryCount + 1;

          const round: AgentRound = {
            round: agentLoopRound + 1,
            thought: currentPlan.summary,
            toolCall: toolCall,
            result: result,
            timestamp: new Date().toISOString(),
            retryCount: newRetryCount,
            isRetry: newRetryCount > 0,
          };
          get().addAgentRound(round);

          if (agentLoopRound + 1 >= agentLoopMaxRounds) {
            const assistantMsg: ChatMessage = {
              role: 'assistant',
              content: `已达到最大执行轮数（${agentLoopMaxRounds}轮），Agent循环结束。`,
              timestamp: new Date().toISOString(),
            };
            set({
              messages: [...get().messages, assistantMsg],
              mode: 'done',
              lastError: null,
              agentLoopActive: false,
            });
            return;
          }

          const feedbackMsg = buildFeedbackMessage(toolCall.tool, result, newRetryCount);
          const feedbackMessages = [
            ...get().messages,
            { role: 'user' as const, content: feedbackMsg, timestamp: new Date().toISOString() },
          ];

          set({
            messages: feedbackMessages,
            mode: 'planning',
            isStreaming: true,
            streamingContent: '',
          });

          const ctx = buildContext();
          const nextPlan = await (llmPlannerProvider as any).planStream({
            userPrompt: feedbackMsg,
            context: ctx,
            messages: feedbackMessages.slice(-10).map(m => ({
              role: m.role, content: m.content,
            })),
            onChunk: (delta: string) => {
              set((s) => ({ streamingContent: s.streamingContent + delta }));
            },
          });

          if (nextPlan.status === 'complete') {
            const assistantMsg: ChatMessage = {
              role: 'assistant',
              content: nextPlan.summary || '所有操作已完成。',
              timestamp: new Date().toISOString(),
            };
            set({
              messages: [...get().messages, assistantMsg],
              mode: 'done',
              lastError: null,
              agentLoopActive: false,
            });
            return;
          }

          const assistantMsg: ChatMessage = {
            role: 'assistant',
            content: nextPlan.summary || get().streamingContent.slice(0, 200),
            timestamp: new Date().toISOString(),
            planId: nextPlan.id,
          };
          set({
            messages: [...get().messages, assistantMsg],
            currentPlan: nextPlan,
            mode: 'plan_ready',
            isStreaming: false,
            streamingContent: '',
          });

        } catch (e: any) {
          addTrace('agent_loop', 'executor', `Agent循环失败: ${e.message}`);
          set({
            mode: 'error',
            lastError: `Agent循环失败: ${e.message}`,
            agentLoopActive: false,
          });
        }
      })();
      return;
    }

    // Phase 1: Feature flag for Agent Bridge execution
    const useAgentBridge = false; // TODO: 在设置中添加开关

    // Atomic execution with rollback
    (async () => {
      let failedAt = -1;
      let failReason = '';
      for (let i = 0; i < currentPlan.commands.length; i++) {
        try {
          let result: any;
          if (useAgentBridge) {
            // Agent Bridge path
            const cmd = currentPlan.commands[i];
            const toolName = mapCommandTypeToToolName(cmd.type);
            const bridgeResult = await bridge.execute({
              tool: toolName,
              parameters: cmd.payload,
            });
            result = {
              status: bridgeResult.success ? 'success' : 'failed',
              message: bridgeResult.error || bridgeResult.data,
            };
          } else {
            // Legacy executor path
            result = await executor.execute(currentPlan.commands[i], context);
          }
          if (result.status !== 'success') {
            failedAt = i;
            failReason = result.message || '';
            break;
          }
        } catch (e: any) {
          failedAt = i;
          failReason = e?.message || String(e);
          break;
        }
      }

      if (failedAt >= 0) {
        addTrace(currentPlan.id, 'rollback', `命令 ${failedAt} 失败，回滚到 before snapshot`, { reason: failReason });
        const snap = getSnapshot();
        if (snap && ps.projectFile) {
          ps.projectFile.timeline = snap.timeline;
          ps.projectFile.timeline.version += 1;
          useUIStore.getState().setSelectedTranscriptIds(snap.selectedTranscriptIds || []);
        }
        clearSnapshot();
        const displayError = failReason
          ? `第 ${failedAt + 1} 条命令失败: ${failReason}`
          : `第 ${failedAt + 1} 条命令执行失败，已自动回滚`;
        set({ mode: 'error', lastError: displayError });
        return;
      }

      // Keep the pre-execution snapshot so undo rolls back the AI mutation.
      addTrace(currentPlan.id, 'history', 'before snapshot retained for undo');
      ps.markDirty();
      set({ mode: 'done', lastError: null });
    })();
  },

  cancelPlan: () => {
    set({ currentPlan: null, mode: 'idle' });
  },

  undoLast: () => {
    if (!hasUndo()) return;
    const snap = getSnapshot();
    if (!snap) return;
    const ps = useProjectStore.getState();
    if (ps.projectFile) {
      ps.projectFile.timeline = snap.timeline;
      ps.projectFile.timeline.version += 1;
      ps.projectFile.timeline.updatedAt = new Date().toISOString();
    }
    useUIStore.getState().setSelectedTranscriptIds(snap.selectedTranscriptIds || []);
    clearSnapshot();
    ps.markDirty();
    set({ mode: 'done', lastError: null });
  },

  // Phase 2: Agent循环方法
  startAgentLoop: () => set({
    agentLoopActive: true,
    agentLoopRound: 0,
    agentLoopHistory: [],
  }),

  stopAgentLoop: () => set({
    agentLoopActive: false,
  }),

  addAgentRound: (round: AgentRound) => set((state) => ({
    agentLoopRound: state.agentLoopRound + 1,
    agentLoopHistory: [...state.agentLoopHistory, round],
  })),

  clearAgentHistory: () => set({
    agentLoopHistory: [],
    agentLoopRound: 0,
  }),
}));

// Phase 2: 构建Agent循环反馈消息（Phase 3: 增强重试指示）
function buildFeedbackMessage(
  toolName: string, 
  result: { success: boolean; data?: any; error?: string },
  retryCount: number = 0,
  maxRetries: number = 2
): string {
  const ps = useProjectStore.getState();
  const timeline = ps.getTimeline();
  const clipCount = timeline?.tracks?.reduce((sum: number, t: any) => sum + (t.clips?.length || 0), 0) || 0;
  const duration = timeline ? Math.max(0, ...timeline.tracks.flatMap((t: any) => t.clips.map((c: any) => c.timelineOut))) : 0;

  let feedback = `Tool 执行结果：\n`;
  feedback += `- 工具: ${toolName}\n`;
  feedback += `- 状态: ${result.success ? '成功' : '失败'}\n`;
  
  if (result.success && result.data) {
    feedback += `- 数据: ${JSON.stringify(result.data).slice(0, 200)}\n`;
  }
  
  if (!result.success && result.error) {
    feedback += `- 错误: ${result.error}\n`;
    feedback += `- 已重试: ${retryCount}/${maxRetries} 次\n`;
    
    if (retryCount < maxRetries) {
      feedback += `\n你可以选择：\n`;
      feedback += `1. 重试相同操作（输出相同的Tool Call）\n`;
      feedback += `2. 调整参数后重试（输出修改后的Tool Call）\n`;
      feedback += `3. 放弃此操作，执行其他操作\n`;
      feedback += `4. 输出【COMPLETE】结束任务\n`;
    } else {
      feedback += `\n已达到最大重试次数，无法继续重试此操作。\n`;
      feedback += `你可以选择：\n`;
      feedback += `1. 放弃此操作，执行其他操作\n`;
      feedback += `2. 输出【COMPLETE】结束任务\n`;
    }
  }
  
  if (result.success) {
    feedback += `- 当前时间线: ${clipCount}个片段，总时长${duration.toFixed(1)}s\n`;
    feedback += `\n请继续执行下一个操作，或回复【COMPLETE】结束。`;
  }

  return feedback;
}

// Phase 1: 命令类型到Agent Tool名称的映射
function mapCommandTypeToToolName(commandType: string): string {
  const map: Record<string, string> = {
    create_clip_from_transcript: 'timeline.addClip',
    create_clips_from_ranges: 'timeline.addClipsFromRanges',
    trim_clip: 'timeline.trimClip',
    split_clip: 'timeline.splitClip',
    move_clip: 'timeline.moveClip',
    reorder_clips: 'timeline.reorderClips',
    delete_clip: 'timeline.deleteClips',
    export_jianying_draft: 'export.jianyingDraft',
    export_final_video: 'export.video',
    export_audio_only: 'export.audio',
    create_export_job: 'export.createJob',
    remove_silence: 'smart.removeSilence',
    remove_filler_words: 'smart.removeFillerWords',
    extract_highlights: 'smart.extractHighlights',
    compress_to_duration: 'smart.compressDuration',
    generate_subtitles: 'generate.subtitles',
    generate_title: 'generate.title',
    generate_cover_copy: 'generate.coverCopy',
    ask_clarification: 'ask.clarification',
    beat_sync: 'beatSync.detect',
    auto_transition: 'beatSync.autoTransition',
    one_click_sync: 'beatSync.oneClick',
  };
  return map[commandType] || commandType;
}
