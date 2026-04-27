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
import { deleteClip, trimClip } from '@core/timeline-model';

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

  setPrompt: (p: string) => void;
  parseAndPlan: () => void;
  confirmPlan: () => void;
  cancelPlan: () => void;
  undoLast: () => void;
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
  togglePlanner: () => set((s) => ({
    useLLM: !s.useLLM,
    plannerProvider: s.useLLM ? ruleBasedPlanner : llmPlannerProvider,
  })),

  setPrompt: (p) => set({ userPrompt: p }),

  parseAndPlan: async () => {
    const { userPrompt, useLLM } = get();
    if (!userPrompt.trim()) return;
    set({ mode: 'planning' });

    try {
      const ctx = buildContext();
      const provider = useLLM ? llmPlannerProvider : ruleBasedPlanner;
      const plan = await provider.plan({ userPrompt, context: ctx });
      set({ currentPlan: plan, mode: 'plan_ready' });
    } catch (e: any) {
      if (useLLM) {
        addTrace('fallback', 'planner', `LLM failed: ${e.message}, using rule-based`);
        const ctx = buildContext();
        const plan = parseUserPrompt(userPrompt, ctx);
        set({ currentPlan: plan, mode: 'plan_ready', lastError: `LLM 计划失败，已改用规则模式生成计划（${e.message.slice(0, 60)}）` });
      } else {
        set({ mode: 'error', lastError: e.message });
      }
    }
  },

  confirmPlan: () => {
    const { currentPlan } = get();
    if (!currentPlan || currentPlan.status !== 'ready') return;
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

    const executor = createCommandExecutor(
      (ids) => { useUIStore.getState().setSelectedTranscriptIds(ids); },
      (mediaId, sourceIn, sourceOut, timelineIn, text, ids) => {
        useTimelineStore.getState().addClipFromTranscript(mediaId, 'track_video_main', sourceIn, sourceOut, timelineIn, text, ids);
      },
      (clipIds) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = deleteClip(tl, { clipIds });
        ps.applyPatch(result.patch);
      },
      (clipId, timelineOut) => {
        const tl = ps.getTimeline();
        if (!tl) return;
        const result = trimClip(tl, { clipId, timelineOut, mode: 'right' });
        ps.applyPatch(result.patch);
      },
      async () => { const { exportVideo } = await import('../services/exportService'); await exportVideo({ format: 'mp4' }); },
      async () => {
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
        const skillRoot = 'E:\\AiProject\\skills\\jianying';
        const script = generateJyProjectScript({
          model: compileResult.model,
          skillRoot,
          pythonPath: 'python',
          width: pf.project.width || 1920,
          height: pf.project.height || 1080,
        });
        const api = window.electronAPI as any;
        if (!api) throw new Error('electronAPI not available');
        const result = await api.jianyingExport({
          script,
          pythonPath: 'python',
          draftName: compileResult.model.name || 'aiedit_draft',
        });
        if (!result.success) throw new Error(result.stderr || result.error || 'Jianying export failed');
      },
    );

    const context: CommandContext = {
      projectId: ps.projectFile?.project.id ?? '',
      timeline: timeline!,
      media: ps.projectFile?.media ?? [],
      transcripts: ps.projectFile?.transcripts ?? [],
      settings: ps.projectFile?.settingsSnapshot ?? ({} as any),
    };

    // Atomic execution with rollback
    (async () => {
      let failedAt = -1;
      for (let i = 0; i < currentPlan.commands.length; i++) {
        try {
          const result = await executor.execute(currentPlan.commands[i], context);
          if (result.status !== 'success') { failedAt = i; break; }
        } catch { failedAt = i; break; }
      }

      if (failedAt >= 0) {
        addTrace(currentPlan.id, 'rollback', `命令 ${failedAt} 失败，回滚到 before snapshot`);
        const snap = getSnapshot();
        if (snap && ps.projectFile) {
          ps.projectFile.timeline = snap.timeline;
          ps.projectFile.timeline.version += 1;
          useUIStore.getState().setSelectedTranscriptIds(snap.selectedTranscriptIds || []);
        }
        clearSnapshot();
        set({ mode: 'error', lastError: `第 ${failedAt + 1} 条命令执行失败，已自动回滚` });
        return;
      }

      // Success — save after snapshot for undo
      const afterTimeline = ps.getTimeline();
      if (afterTimeline) {
        saveSnapshot(afterTimeline, useUIStore.getState().selectedTranscriptIds);
        addTrace(currentPlan.id, 'history', 'after snapshot saved for undo');
      }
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
}));
