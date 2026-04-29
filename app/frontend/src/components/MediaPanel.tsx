import React, { useEffect, useRef, useState } from 'react';
import { useTaskStore } from '../store/taskStore';
import { useProjectStore } from '../store/projectStore';
import { useUIStore } from '../store/uiStore';
import type { MediaAsset, TranscriptDocument } from '@core/project-model';
import { getMediaInfo, getThumbnail, transcribeAudio, type BackendMediaInfo } from '../services/backendClient';
import { useSettingsStore } from '../store/settingsStore';


export default function MediaPanel() {
  const projectFile = useProjectStore((s) => s.projectFile);
  const addMedia = useProjectStore((s) => s.addMedia);
  const activeMediaId = useUIStore((s) => s.activeMediaId);
  const setActiveMediaId = useUIStore((s) => s.setActiveMediaId);
  const [importing, setImporting] = useState(false);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const thumbnailCache = useRef<Map<string, string>>(new Map());

  const media = projectFile?.media ?? [];

  useEffect(() => {
    let cancelled = false;
    const videoAssets = media.filter((m) => m.type === 'video' && !m.missing);

    async function loadThumbs() {
      const newThumbs: Record<string, string> = {};
      for (const asset of videoAssets) {
        const cached = thumbnailCache.current.get(asset.path);
        if (cached) {
          newThumbs[asset.id] = cached;
          continue;
        }
        try {
          const url = await getThumbnail(asset.path, 0.1, 128, 72);
          if (url) {
            thumbnailCache.current.set(asset.path, url);
            newThumbs[asset.id] = url;
          }
        } catch {
          // ignore thumbnail errors
        }
      }
      if (!cancelled) {
        setThumbnails((prev) => ({ ...prev, ...newThumbs }));
      }
    }

    loadThumbs();

    return () => {
      cancelled = true;
    };
  }, [media]);

  const handleRemoveMedia = async (mediaId: string) => {
    const store = useProjectStore.getState();
    const pf = store.projectFile;
    if (!pf) return;
    const asset = pf.media.find((m) => m.id === mediaId);
    if (!asset) return;
    const ok = window.confirm(`确定删除素材 "${asset.name}" 吗？\n同时会从时间线中移除该素材的所有片段。`);
    if (!ok) return;
    store.removeMedia(mediaId);
    await store.saveProject();
  };

  const handleDragStart = (e: React.DragEvent, asset: MediaAsset) => {
    const payload = {
      mediaId: asset.id,
      type: asset.type,
      sourceIn: 0,
      sourceOut: Math.max(0.1, asset.duration ?? (asset.type === 'image' ? 5 : 10)),
      name: asset.name,
    };
    e.dataTransfer.setData('application/aiedit-media', JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleImport = async () => {
    const api = window.electronAPI;
    if (!api) return;
    const { createTask, markRunning, markSuccess, markFailed, updateProgress } = useTaskStore.getState();
    const task = createTask('import_media');
    markRunning(task.id);
    setImporting(true);
    try {
      const files = await api.importMedia();
      if (!files || files.length === 0) {
        markSuccess(task.id, '未选择文件');
        setImporting(false);
        return;
      }
      let imported = 0;
      let skipped = 0;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        let info: BackendMediaInfo = { sizeBytes: f.size };
        try {
          info = await getMediaInfo(f.filePath);
        } catch {
          // getMediaInfo via backend failed — try Electron main's native ffprobe
          try {
            const native = await api.getMediaInfo(f.filePath);
            if (native?.duration) info = { ...native };
          } catch {
            skipped++;
          }
        }
        const ext = f.filePath.split('.').pop()?.toLowerCase() ?? '';
        const type: MediaAsset['type'] =
          ['mp4','mov','avi','mkv','webm'].includes(ext) ? 'video'
          : ['mp3','wav','aac','flac','ogg'].includes(ext) ? 'audio' : 'image';

        const originalPath = f.filePath;
        const projectRoot = useProjectStore.getState().projectFile?.project.rootPath ?? '';
        const relativePath = originalPath.startsWith(projectRoot)
          ? originalPath.substring(projectRoot.length + 1)
          : undefined;

        const asset: MediaAsset = {
          id: `media_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          type, name: f.name, path: originalPath, originalPath, relativePath,
          fingerprint: `${f.filePath}_${f.size}`,
          duration: info.duration, width: info.width, height: info.height, fps: info.fps,
          sampleRate: info.sampleRate, channels: info.channels,
          format: info.format, codec: info.codec, sizeBytes: info.sizeBytes,
          importedAt: new Date().toISOString(),
        };
        addMedia(asset);
        imported++;
        updateProgress(task.id, Math.round(((i + 1) / files.length) * 100));
      }
      await useProjectStore.getState().saveProject();
      markSuccess(task.id, `导入 ${imported} 个素材` + (skipped > 0 ? ` (${skipped} 个元数据读取失败，已跳过)` : ''));

      // ─── 自动转写视频素材 ──────────────────────────────────────────
      const videoAssets = useProjectStore.getState().projectFile?.media.filter(
        (m) => m.type === 'video' && !useProjectStore.getState().projectFile?.transcripts.some((t) => t.mediaId === m.id)
      ) ?? [];
      if (videoAssets.length > 0) {
        const settings = useSettingsStore.getState();
        // 后台异步转写，不阻塞UI
        (async () => {
          for (const asset of videoAssets) {
            try {
              const result = await transcribeAudio(asset.path, {
                provider: settings.provider || 'mock',
                pythonPath: settings.pythonPath,
                modelSize: settings.modelSize,
                whisperServiceUrl: settings.whisperServiceUrl,
                sourceDuration: asset.duration,
                sourcePath: asset.path,
              });

              const isMock = result.source === 'mock';
              const doc: TranscriptDocument = {
                id: `transcript_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 4)}`,
                mediaId: asset.id,
                language: 'zh',
                model: isMock ? 'mock' : 'whisper',
                status: 'done',
                segments: result.segments.map((seg) => ({
                  id: seg.id,
                  start: seg.start,
                  end: seg.end,
                  text: seg.text,
                  words: seg.words?.map((w) => ({
                    id: w.id,
                    start: w.start,
                    end: w.end,
                    text: w.text,
                    confidence: w.confidence,
                  })),
                })),
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
              };

              useProjectStore.getState().addTranscript(doc);
              await useProjectStore.getState().saveProject();
            } catch (err: any) {
              console.warn(`自动转写失败: ${asset.name}`, err.message);
            }
          }
        })();
      }
    } catch (e: any) {
      markFailed(task.id, e.message || '导入失败');
    }
    setImporting(false);
  };

  return (
    <div className="panel" id="panel-media">
      <div className="panel-header">
        <div className="panel-header-main">
          <span className="panel-title">素材区</span>
          <span className="panel-subtitle">Media Assets</span>
        </div>
      </div>
      <div className="panel-body">
        <button className="btn btn-primary" onClick={handleImport} disabled={importing}>
          {importing ? '导入中...' : '导入素材'}
        </button>
        <div className="media-list">
          {media.map((m) => (
            <div
              key={m.id}
              className={`media-card${activeMediaId === m.id ? ' active' : ''}`}
              onClick={() => setActiveMediaId(m.id, 'user')}
              draggable={!m.missing}
              onDragStart={(e) => handleDragStart(e, m)}
              style={{ cursor: m.missing ? 'default' : 'grab', position: 'relative' }}
            >
              <div className="media-card-thumbnail">
                {m.type === 'video' && thumbnails[m.id] ? (
                  <img src={thumbnails[m.id]} alt="" />
                ) : (
                  <span className="media-card-type">{m.type === 'video' ? '🎬' : m.type === 'audio' ? '🎵' : '🖼'}</span>
                )}
              </div>
              <div className="media-card-info">
                <div className="media-card-name">{m.name}
                {m.missing && (
                  <span style={{ color: '#e03a3a', fontSize: 11, marginLeft: 8 }}>🔴 素材丢失</span>
                )}
                </div>
                <div className="media-card-meta">
                  {m.duration ? `${m.duration.toFixed(1)}s` : ''}
                  {m.width ? ` ${m.width}x${m.height}` : ''}
                </div>
                {m.missing && (
                  <button className="btn" style={{ fontSize: 11, padding: '2px 8px', marginTop: 4 }} onClick={async () => {
                    const api = window.electronAPI;
                    if (!api) return;
                    const store = useProjectStore.getState();
                    const files = await api.importMedia();
                    if (!files || files.length === 0) return;
                    const newPath = files[0].filePath;
                    const projectRoot = store.projectFile?.project.rootPath ?? '';
                    const info = await getMediaInfo(newPath);
                    const ext = newPath.split('.').pop()?.toLowerCase() ?? '';
                    const type: MediaAsset['type'] =
                      ['mp4','mov','avi','mkv','webm'].includes(ext) ? 'video'
                      : ['mp3','wav','aac','flac','ogg'].includes(ext) ? 'audio' : 'image';
                    const asset = store.projectFile?.media.find((a) => a.id === m.id);
                    if (!asset) return;
                    asset.originalPath = newPath;
                    asset.path = newPath;
                    asset.relativePath = newPath.startsWith(projectRoot) ? newPath.substring(projectRoot.length + 1) : undefined;
                    asset.missing = false;
                    asset.duration = info.duration;
                    asset.width = info.width;
                    asset.height = info.height;
                    asset.fps = info.fps;
                    asset.format = info.format;
                    asset.codec = info.codec;
                    asset.sizeBytes = info.sizeBytes;
                    await store.saveProject();
                    useProjectStore.setState({ projectFile: { ...store.projectFile! } });
                  }}>重新定位</button>
                )}
              </div>
              {/* 删除按钮 — hover时显示 */}
              <button
                className="media-card-delete"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemoveMedia(m.id);
                }}
                title="删除素材"
              >
                ✕
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
