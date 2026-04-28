import type { JianyingDraftModel, JianyingMaterial, JianyingSegment } from './types';

export interface SkillExportInput {
  model: JianyingDraftModel;
  skillRoot: string;
  pythonPath: string;
  width: number;
  height: number;
  conflictPolicy?: 'overwrite' | 'rename';
  existingDraftNames?: string[];
}

export interface SkillExportResult {
  success: boolean;
  draftName: string;
  draftPath?: string;
  scriptPath: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  error?: string;
}

function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9\u4e00-\u9fff_]/g, '_').slice(0, 30);
}

export function generateJyProjectScript(input: SkillExportInput): string {
  let draftName = sanitizeName(input.model.name || 'aiedit_draft');

  // Handle naming conflicts
  if (input.conflictPolicy === 'rename' && input.existingDraftNames) {
    let counter = 1;
    let candidate = draftName;
    while (input.existingDraftNames.includes(candidate)) {
      candidate = `${draftName}_${counter}`;
      counter++;
    }
    draftName = candidate;
  }

  const clips: Array<{ path: string; sourceStart: number; duration: number; targetStart: number; track: string }> = [];
  const subtitles: Array<{ text: string; startTime: number; duration: number }> = [];

  for (const track of input.model.tracks) {
    for (const seg of track.segments) {
      if (seg.text) {
        subtitles.push({
          text: seg.text,
          startTime: seg.targetStartUs / 1_000_000,
          duration: seg.targetDurationUs / 1_000_000,
        });
      } else {
        const mat = input.model.materials.find((m) => m.id === seg.materialId);
        if (!mat?.sourcePath) continue;
        clips.push({
          path: mat.sourcePath.replace(/\\/g, '\\\\'),
          sourceStart: (seg.sourceStartUs ?? 0) / 1_000_000,
          duration: (seg.sourceDurationUs ?? seg.targetDurationUs) / 1_000_000,
          targetStart: seg.targetStartUs / 1_000_000,
          track: track.type === 'audio' ? 'AudioTrack' : 'VideoTrack',
        });
      }
    }
  }

  const clipsJson = JSON.stringify(clips);
  const subtitlesJson = JSON.stringify(subtitles);

  return `# -*- coding: utf-8 -*-
# AiEdit generated Jianying Skill script
import os, sys, json

SKILL_ROOT = r"${input.skillRoot.replace(/\\/g, '\\\\')}"
sys.path.insert(0, os.path.join(SKILL_ROOT, "scripts"))

from jy_wrapper import JyProject

clips = json.loads(r'''${clipsJson}''')
subtitles = json.loads(r'''${subtitlesJson}''')

project = JyProject("${draftName}", width=${input.width}, height=${input.height}, overwrite=True)

for c in clips:
    project.add_media_safe(
        c["path"],
        start_time=str(c["targetStart"]) + "s",
        duration=str(c["duration"]) + "s",
        track_name=c["track"],
        source_start=str(c["sourceStart"]) + "s"
    )

for s in subtitles:
    project.add_text_simple(
        s["text"],
        start_time=str(s["startTime"]) + "s",
        duration=str(s["duration"]) + "s"
    )

result = project.save()
print("DRAFT_PATH:" + str(result.get("draft_path", "")))
`;
}

export function prepareSkillExport(input: SkillExportInput): {
  script: string;
  draftName: string;
  args: string[];
} {
  const script = generateJyProjectScript(input);
  const draftName = sanitizeName(input.model.name || 'aiedit_draft');
  return {
    script,
    draftName,
    args: ['-c', script],
  };
}
