import type { JianyingDraftModel, JianyingMaterial, JianyingSegment, JianyingTrack, DraftCompileResult, DraftCompileInput } from './types';
import { secondsToUs } from './types';
import { checkJianyingCompatibility } from './compatibility';

export function compileJianyingDraft(input: DraftCompileInput): DraftCompileResult {
  const warnings: string[] = [];
  const project = input.project as any;

  const compat = checkJianyingCompatibility(project);
  if (!compat.ok) {
    throw new Error(`Compatibility check failed: ${compat.errors.join('; ')}`);
  }

  const timeline = project.timeline;
  const media: any[] = project.media ?? [];
  const mediaMap = new Map<string, any>(media.map((m: any) => [m.id, m]));

  const model: JianyingDraftModel = {
    draftId: `draft_${project.project.id}`,
    name: project.project.name || '未命名草稿',
    version: 'jianying-windows-5.9',
    materials: [],
    tracks: [],
    metadata: { sourceProjectId: project.project.id, appVersion: project.appVersion, exportedAt: new Date().toISOString() },
  };

  let materialCounter = 0;
  const materialIdMap = new Map<string, string>();

  for (const track of timeline.tracks) {
    if (!track.visible) continue;
    if (track.type === 'bgm') continue;

    const jTrack: JianyingTrack = {
      id: track.id,
      type: track.type === 'subtitle' ? 'text' : track.type === 'audio' ? 'audio' : 'video',
      order: track.order,
      segments: [],
    };

    for (const clip of (track.clips || [])) {
      if (clip.type === 'subtitle') {
        if (!input.includeSubtitles) continue;
        const textKey = clip.text?.trim();
        if (!textKey) { warnings.push(`字幕片段 ${clip.id} 文本为空，已跳过`); continue; }

        let textMatId = materialIdMap.get(`text_${textKey}`);
        if (!textMatId) {
          textMatId = `mat_text_${++materialCounter}`;
          materialIdMap.set(`text_${textKey}`, textMatId);
          model.materials.push({ id: textMatId, type: 'text', name: textKey.slice(0, 20) });
        }

        jTrack.segments.push({
          id: clip.id, materialId: textMatId, trackId: track.id,
          targetStartUs: secondsToUs(clip.timelineIn),
          targetDurationUs: secondsToUs(clip.timelineOut - clip.timelineIn),
          text: textKey,
        });
      } else {
        const asset = mediaMap.get(clip.mediaId);
        if (!asset || asset.missing) { warnings.push(`素材 ${clip.mediaId} 不可用，跳过片段 ${clip.id}`); continue; }

        if (!materialIdMap.has(clip.mediaId)) {
          const matId = `mat_${track.type}_${++materialCounter}`;
          materialIdMap.set(clip.mediaId, matId);
          model.materials.push({
            id: matId, type: track.type === 'video' ? 'video' : 'audio',
            name: asset.name || `素材 ${matId}`, sourcePath: asset.path,
            durationUs: asset.duration ? secondsToUs(asset.duration) : undefined,
          });
        }

        jTrack.segments.push({
          id: clip.id, materialId: materialIdMap.get(clip.mediaId)!, trackId: track.id,
          targetStartUs: secondsToUs(clip.timelineIn),
          targetDurationUs: secondsToUs(clip.timelineOut - clip.timelineIn),
          sourceStartUs: secondsToUs(clip.sourceIn || 0),
          sourceDurationUs: clip.sourceOut && clip.sourceIn !== undefined ? secondsToUs(clip.sourceOut - clip.sourceIn) : undefined,
        });
      }
    }

    if (jTrack.segments.length > 0 || track.type !== 'subtitle') { model.tracks.push(jTrack); }
  }

  return { model, warnings };
}
