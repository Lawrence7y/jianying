import type { Timeline, TimelinePatch } from './types';

export interface UndoRedoState {
  undoStack: TimelinePatch[];
  redoStack: TimelinePatch[];
  currentTimeline: Timeline;
}

export function createUndoRedoState(initialTimeline: Timeline): UndoRedoState {
  return {
    undoStack: [],
    redoStack: [],
    currentTimeline: initialTimeline,
  };
}

export function pushPatch(state: UndoRedoState, patch: TimelinePatch): UndoRedoState {
  return {
    undoStack: [...state.undoStack, patch],
    redoStack: [],
    currentTimeline: patch.after,
  };
}

export function undo(state: UndoRedoState): UndoRedoState {
  if (state.undoStack.length === 0) return state;

  const patch = state.undoStack[state.undoStack.length - 1];
  return {
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, patch],
    currentTimeline: patch.before,
  };
}

export function redo(state: UndoRedoState): UndoRedoState {
  if (state.redoStack.length === 0) return state;

  const patch = state.redoStack[state.redoStack.length - 1];
  return {
    undoStack: [...state.undoStack, patch],
    redoStack: state.redoStack.slice(0, -1),
    currentTimeline: patch.after,
  };
}

export function canUndo(state: UndoRedoState): boolean {
  return state.undoStack.length > 0;
}

export function canRedo(state: UndoRedoState): boolean {
  return state.redoStack.length > 0;
}
