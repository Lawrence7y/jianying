import type { AiSnapshot } from './commandTypes';
import type { Timeline } from '../timeline-model/types';

let undoSnapshot: AiSnapshot | null = null;

export function saveSnapshot(timeline: Timeline, selectedTranscriptIds: string[]): void {
  undoSnapshot = { timeline: JSON.parse(JSON.stringify(timeline)), selectedTranscriptIds: [...selectedTranscriptIds], selectedSegments: [] };
}

export function getSnapshot(): AiSnapshot | null { return undoSnapshot; }
export function clearSnapshot(): void { undoSnapshot = null; }
export function hasUndo(): boolean { return undoSnapshot !== null; }
