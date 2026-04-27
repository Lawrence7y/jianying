import React from 'react';
import { useTaskStore } from '../store/taskStore';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import { useTimelineStore } from '../store/timelineStore';
import { useSettingsStore } from '../store/settingsStore';
import { transcribeAudio } from '../services/backendClient';
import type { TranscriptDocument, TranscriptSegment } from '@core/project-model';
import type { SelectedSegment } from '@core/project-model/projectTypes';
import { getSelectedSegmentKey } from '@core/project-model/projectTypes';
import { addClipsFromSegments } from '@core/timeline-model';
import type { SegmentAddOrder } from '@core/timeline-model';
import type { TimelinePatch } from '@core/timeline-model';
import BatchTranscribeDialog from './BatchTranscribeDialog';

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m.toString().padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
}

type FilterMode = 'all' | 'current' | 'selected' | 'unselected';

interface FlatSegmentView {
  seg: TranscriptSegment;
  mediaId: string;
  transcriptId: string;
  mediaName: string;
  sel: SelectedSegment;
}

export default function TextPanel() {
  const projectFile = useProjectStore((s) => s.projectFile);
  const addTranscript = useProjectStore((s) => s.addTranscript);
  const saveProject = useProjectStore((s) => s.saveProject);
  const selectedSegments = useUIStore((s) => s.selectedSegments);
  const toggleSelectedSegment = useUIStore((s) => s.toggleSelectedSegment);
  const addSelectedSegments = useUIStore((s) => s.addSelectedSegments);
  const setSelectedSegments = useUIStore((s) => s.setSelectedSegments);
  const clearSelectedSegments = useUIStore((s) => s.clearSelectedSegments);
  const activeMediaId = useUIStore((s) => s.activeMediaId);

  const [transcribing, setTranscribing] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState('');
  const [filterMode, setFilterMode] = React.useState<FilterMode>('all');
  const [showAddDropdown, setShowAddDropdown] = React.useState(false);
  const [showBatchDialog, setShowBatchDialog] = React.useState(false);
  const [collapsedGroups, setCollapsedGroups] = React.useState<Set<string>>(new Set());

  const transcripts = projectFile?.transcripts ?? [];
  const media = projectFile?.media ?? [];

  const selectedKeySet = React.useMemo(
    () => new Set(selectedSegments.map(getSelectedSegmentKey)),
    [selectedSegments],
  );

  const flatSegments: FlatSegmentView[] = React.useMemo(() => {
    return transcripts.flatMap((t) => {
      const m = media.find((m) => m.id === t.mediaId);
      if (!m) return [] as FlatSegmentView[];
      return t.segments.map((seg) => ({
        seg,
        mediaId: t.mediaId,
        transcriptId: t.id,
        mediaName: m.name,
        sel: {
          mediaId: t.mediaId,
          transcriptId: t.id,
          segmentId: seg.id,
          text: seg.text,
          start: seg.start,
          end: seg.end,
        } as SelectedSegment,
      }));
    });
  }, [transcripts, media]);

  const filteredFlat: FlatSegmentView[] = React.useMemo(() => {
    let result = flatSegments;

    const effectiveMode: FilterMode =
      filterMode === 'current' && !activeMediaId ? 'all' : filterMode;

    if (effectiveMode === 'current' && activeMediaId) {
      result = result.filter((f) => f.mediaId === activeMediaId);
    } else if (effectiveMode === 'selected') {
      result = result.filter((f) => selectedKeySet.has(getSelectedSegmentKey(f.sel)));
    } else if (effectiveMode === 'unselected') {
      result = result.filter((f) => !selectedKeySet.has(getSelectedSegmentKey(f.sel)));
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((f) => f.seg.text.toLowerCase().includes(q));
    }

    return result;
  }, [flatSegments, filterMode, activeMediaId, selectedKeySet, searchQuery]);

  const grouped: Map<string, { mediaName: string; items: FlatSegmentView[] }> = React.useMemo(() => {
    const map = new Map<string, { mediaName: string; items: FlatSegmentView[] }>();
    for (const f of filteredFlat) {
      let entry = map.get(f.mediaId);
      if (!entry) {
        entry = { mediaName: f.mediaName, items: [] };
        map.set(f.mediaId, entry);
      }
      entry.items.push(f);
    }
    return map;
  }, [filteredFlat]);

  const groupedWithCounts = React.useMemo(() => {
    return Array.from(grouped.entries()).map(([mediaId, group]) => {
      const totalGroupSegments = flatSegments.filter((f) => f.mediaId === mediaId);
      const selectedCount = totalGroupSegments.filter((f) =>
        selectedKeySet.has(getSelectedSegmentKey(f.sel)),
      ).length;
      const allSelected = selectedCount === totalGroupSegments.length && totalGroupSegments.length > 0;
      return { mediaId, mediaName: group.mediaName, items: group.items, selectedCount, allSelected };
    });
  }, [grouped, flatSegments, selectedKeySet]);

  const toggleGroupCollapse = (mediaId: string) => {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(mediaId)) next.delete(mediaId);
      else next.add(mediaId);
      return next;
    });
  };

  const handleSelectAllMedia = (mediaId: string) => {
    const groupSegments = flatSegments.filter((f) => f.mediaId === mediaId);
    const allSelected = groupSegments.every((f) => selectedKeySet.has(getSelectedSegmentKey(f.sel)));
    if (allSelected) {
      const groupKeys = new Set(groupSegments.map((f) => getSelectedSegmentKey(f.sel)));
      setSelectedSegments(selectedSegments.filter((s) => !groupKeys.has(getSelectedSegmentKey(s))));
    } else {
      const toAdd = groupSegments.filter((f) => !selectedKeySet.has(getSelectedSegmentKey(f.sel)));
      addSelectedSegments(toAdd.map((f) => f.sel));
    }
  };

  const handleSegmentClick = (item: FlatSegmentView) => {
    toggleSelectedSegment(item.sel);
  };

  const handleAddToTimeline = (order: SegmentAddOrder) => {
    const segs = useUIStore.getState().selectedSegments;
    if (segs.length === 0) return;
    const tl = useProjectStore.getState().getTimeline();
    if (!tl) return;

    const before = JSON.parse(JSON.stringify(tl));
    const result = addClipsFromSegments(tl, segs, 'track_video_main', {
      order,
      mergeGapSec: 0.5,
      createSubtitleClips: true,
    });

    const patch: TimelinePatch = {
      id: `patch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      description: `添加 ${result.addedClipCount} 个片段 / ${result.addedSubtitleClipCount ?? 0} 条字幕 (${order})`,
      before,
      after: result.timeline,
      createdAt: new Date().toISOString(),
    };

    useProjectStore.getState().applyPatch(patch);
    clearSelectedSegments();
    setShowAddDropdown(false);
    saveProject();
  };

  const handleTranscribe = async () => {
    const targetMediaId = activeMediaId || media.find((m) => m.type === 'video')?.id;
    const videoMedia = media.find((m) => m.id === targetMediaId && m.type === 'video');
    if (!videoMedia) return;

    const settings = useSettingsStore.getState();
    const provider = settings.provider;
    const pythonPath = settings.integration.pythonEnvPath || settings.pythonPath;
    const modelSize = settings.modelSize;
    const whisperServiceUrl = settings.whisperServiceUrl;

    const { createTask, markRunning, markSuccess, markFailed, generateRunId, getTask } = useTaskStore.getState();

    const task = createTask('transcribe', { mediaId: videoMedia.id });
    markRunning(task.id);
    const runId = getTask(task.id)?.runId || '';

    setTranscribing(true);

    try {
      const result = await transcribeAudio(videoMedia.path, {
        provider, pythonPath, modelSize, whisperServiceUrl,
        sourceDuration: videoMedia.duration,
        sourcePath: videoMedia.path,
      });

      const currentTask = getTask(task.id);
      if (!currentTask || currentTask.runId !== runId || currentTask.status === 'cancelled') {
        return;
      }

      const isMock = result.source === 'mock';

      const doc: TranscriptDocument = {
        id: `transcript_${Date.now().toString(36)}`,
        mediaId: videoMedia.id,
        language: 'zh',
        model: isMock ? 'mock' : 'whisper',
        status: 'done',
        segments: result.segments.map((seg) => ({
          id: seg.id, start: seg.start, end: seg.end, text: seg.text,
          words: seg.words?.map((w) => ({
            id: w.id, start: w.start, end: w.end, text: w.text, confidence: w.confidence,
          })),
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      addTranscript(doc);
      await saveProject();

      if (isMock) {
        markSuccess(task.id, '使用演示数据完成');
        const t = getTask(task.id);
        if (t) { t.source = 'mock'; useProjectStore.getState().upsertTask(t); useProjectStore.getState().markTaskDirty(); }
      } else {
        markSuccess(task.id, '转写完成');
      }
    } catch (e: any) {
      const currentTask = getTask(task.id);
      if (currentTask && currentTask.runId === runId && currentTask.status !== 'cancelled') {
        markFailed(task.id, e.message || '转写失败');
      }
    }
    setTranscribing(false);
  };

  const allSegments = transcripts.flatMap((t) => t.segments);

  return (
    <div className="panel" id="panel-text">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">文本区</span>
          <span className="panel-subtitle">自动转写（双击句子跳转时间线）</span>
        </div>
      </div>
      <div className="panel-body" style={allSegments.length > 0 ? { alignItems: 'stretch', justifyContent: 'flex-start' } : undefined}>
        {allSegments.length === 0 ? (
          <>
            <p className="panel-placeholder">
              导入视频后，点击下方按钮进行语音转写。<br />转写完成后可选中文字生成视频片段。
            </p>
            <button
              className="btn btn-primary"
              onClick={handleTranscribe}
              disabled={transcribing || media.length === 0}
              style={{ marginTop: 8 }}
            >
              {transcribing ? '转写中...' : '开始转写'}
            </button>
            {transcribing && (
              <button className="btn" onClick={() => {
                const tasks = useTaskStore.getState().getAllTasks();
                const runningTask = tasks.find((t) => t.type === 'transcribe' && t.status === 'running');
                if (runningTask) useTaskStore.getState().cancelTask(runningTask.id);
                setTranscribing(false);
              }} style={{ marginLeft: 8, marginTop: 8 }}>取消</button>
            )}
          {(media.length > 0 && allSegments.length === 0) && (() => {
            const existingTasks = useTaskStore.getState().getAllTasks();
            const failedTask = existingTasks.find(
              (t) => t.type === 'transcribe' && t.status === 'failed' && t.context?.mediaId === media[0]?.id,
            );
            if (!failedTask) return null;
            return (
              <div style={{ marginTop: 8, display: 'flex', gap: 8, flexDirection: 'column', alignItems: 'center' }}>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn" onClick={() => {
                    const retryTask = useTaskStore.getState().retryTask;
                    retryTask(failedTask.id);
                    handleTranscribe();
                  }}>重试转写</button>
                  <button className="btn" onClick={async () => {
                    const videoMedia = media[0];
                    if (!videoMedia) return;
                    const { createTask, markRunning, markSuccess, markFailed } = useTaskStore.getState();
                    const task = createTask('transcribe', { mediaId: videoMedia.id });
                    markRunning(task.id);
                    try {
                      const result = await transcribeAudio(videoMedia.path, {
                        whisperServiceUrl: '',
                        sourceDuration: videoMedia.duration,
                        sourcePath: videoMedia.path,
                      });
                      const doc: TranscriptDocument = {
                        id: `transcript_${Date.now().toString(36)}`,
                        mediaId: videoMedia.id,
                        language: 'zh',
                        model: 'mock',
                        status: 'done',
                        segments: result.segments.map((seg: any) => ({
                          id: seg.id, start: seg.start, end: seg.end, text: seg.text,
                          words: seg.words?.map((w: any) => ({ id: w.id, start: w.start, end: w.end, text: w.text, confidence: w.confidence })),
                        })),
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                      };
                      addTranscript(doc);
                      await saveProject();
                      markSuccess(task.id, '使用演示数据完成');
                      const t = useTaskStore.getState().getTask(task.id);
                      if (t) { t.source = 'mock'; useProjectStore.getState().upsertTask(t); useProjectStore.getState().markTaskDirty(); }
                    } catch (err: any) {
                      markFailed(task.id, err.message || 'mock 转写失败');
                    }
                  }}>使用演示数据</button>
                </div>
                {failedTask.error && (
                  <div style={{ fontSize: 11, color: '#e03a3a' }}>{failedTask.error}</div>
                )}
              </div>
            );
          })()}
          </>
        ) : (
          <>
            <div className="transcript-filter-bar">
              <input
                className="input"
                type="text"
                placeholder="搜索..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ flex: 1, minWidth: 0 }}
              />
              <select
                className="input"
                value={filterMode}
                onChange={(e) => setFilterMode(e.target.value as FilterMode)}
              >
                <option value="all">全部素材</option>
                <option value="current">当前素材</option>
                <option value="selected">已选片段</option>
                <option value="unselected">未选片段</option>
              </select>
              {media.filter((m) => m.type === 'video').length > 1 && (
                <button className="btn" onClick={() => setShowBatchDialog(true)}>
                  批量转写
                </button>
              )}
              <div style={{ position: 'relative' }}>
                <button
                  className="btn btn-primary"
                  disabled={selectedSegments.length === 0}
                  onClick={() => setShowAddDropdown(!showAddDropdown)}
                >
                  添加到时间线 ({selectedSegments.length})
                </button>
                {showAddDropdown && (
                  <div
                    className="transcript-add-dropdown"
                    style={{
                      position: 'absolute',
                      top: '100%',
                      right: 0,
                      marginTop: 4,
                      background: 'var(--color-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 6,
                      boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                      zIndex: 10,
                      minWidth: 180,
                    }}
                  >
                    <div
                      className="transcript-add-dropdown-item"
                      onClick={() => handleAddToTimeline('selection')}
                    >
                      按选择顺序添加
                    </div>
                    <div
                      className="transcript-add-dropdown-item"
                      onClick={() => handleAddToTimeline('media')}
                    >
                      按素材顺序添加
                    </div>
                    <div
                      className="transcript-add-dropdown-item"
                      onClick={() => handleAddToTimeline('time')}
                    >
                      按时序添加
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="transcript-list">
              {groupedWithCounts.length === 0 ? (
                <p className="panel-placeholder">无匹配结果</p>
              ) : (
                groupedWithCounts.map((group) => {
                  const isCollapsed = collapsedGroups.has(group.mediaId);
                  return (
                    <div key={group.mediaId} className="transcript-group">
                      <div
                        className="transcript-group-header"
                        onClick={() => toggleGroupCollapse(group.mediaId)}
                      >
                        <span className="transcript-group-arrow">
                          {isCollapsed ? '▶' : '▼'}
                        </span>
                        <span className="media-name">{group.mediaName}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                          <button
                            className="btn"
                            style={{ fontSize: 11, padding: '2px 8px' }}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAllMedia(group.mediaId);
                            }}
                          >
                            {group.allSelected ? '取消全选' : '全选'}
                          </button>
                          {group.selectedCount > 0 && (
                            <span className="badge">{group.selectedCount}</span>
                          )}
                        </div>
                      </div>
                      {!isCollapsed && (
                        <div className="transcript-group-items">
                          {group.items.map((item) => {
                            const key = getSelectedSegmentKey(item.sel);
                            const isSelected = selectedKeySet.has(key);
                            return (
                              <div
                                key={key}
                                className={`transcript-item ${isSelected ? 'selected' : ''}`}
                                onClick={() => handleSegmentClick(item)}
                              >
                                <span className="transcript-time">{formatTime(item.seg.start)}</span>
                                <span className="transcript-text">{item.seg.text}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
            {transcripts.length > 0 && transcripts[0].model === 'mock' && (
              <div style={{ fontSize: 11, color: '#f59e0b', marginTop: 4, textAlign: 'center' }}>
                ⚠ 演示数据 — 请配置 Whisper 服务获取真实转写
              </div>
            )}
          </>
        )}
      </div>

      {showAddDropdown && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 5 }}
          onClick={() => setShowAddDropdown(false)}
        />
      )}

      {showBatchDialog && (
        <BatchTranscribeDialog onClose={() => setShowBatchDialog(false)} />
      )}
    </div>
  );
}
