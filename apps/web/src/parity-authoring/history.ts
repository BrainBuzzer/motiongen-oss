import { useCallback, useMemo, useReducer } from "react";
import type { MechanismDocument } from "@linkagelab/kinematics";
import { migrateAuthoringDocument } from "./schema";
import { uniqueSelection } from "./selection";
import type {
  AuthoringHistoryAction,
  AuthoringHistoryState,
  EntityRef,
  HistoryEntry,
  OperationResult,
  SelectionSet,
} from "./types";

function snapshot(entry: HistoryEntry): HistoryEntry {
  return {
    document: structuredClone(entry.document),
    selection: uniqueSelection(entry.selection),
    label: entry.label,
  };
}

function entry(document: MechanismDocument, selection: SelectionSet, label: string): HistoryEntry {
  return { document: migrateAuthoringDocument(document), selection: uniqueSelection(selection), label };
}

export function createAuthoringHistory(
  document: MechanismDocument,
  selection: SelectionSet = [],
  limit = 50,
): AuthoringHistoryState {
  return {
    present: entry(document, selection, "Initial document"),
    past: [],
    future: [],
    limit: Math.max(1, Math.floor(limit)),
  };
}

export function commitAuthoringHistory(
  state: AuthoringHistoryState,
  document: MechanismDocument,
  label: string,
  selection: SelectionSet = state.present.selection,
): AuthoringHistoryState {
  return {
    ...state,
    past: [...state.past, snapshot(state.present)].slice(-state.limit),
    present: entry(document, selection, label),
    future: [],
  };
}

export function undoAuthoringHistory(state: AuthoringHistoryState): AuthoringHistoryState {
  const previous = state.past.at(-1);
  if (!previous) return state;
  return {
    ...state,
    past: state.past.slice(0, -1),
    present: snapshot(previous),
    future: [snapshot(state.present), ...state.future].slice(0, state.limit),
  };
}

export function redoAuthoringHistory(state: AuthoringHistoryState): AuthoringHistoryState {
  const next = state.future[0];
  if (!next) return state;
  return {
    ...state,
    past: [...state.past, snapshot(state.present)].slice(-state.limit),
    present: snapshot(next),
    future: state.future.slice(1),
  };
}

export function authoringHistoryReducer(
  state: AuthoringHistoryState,
  action: AuthoringHistoryAction,
): AuthoringHistoryState {
  if (action.type === "undo") return undoAuthoringHistory(state);
  if (action.type === "redo") return redoAuthoringHistory(state);
  if (action.type === "clear-history") return { ...state, past: [], future: [] };
  if (action.type === "select") return { ...state, present: { ...state.present, selection: uniqueSelection(action.selection) } };
  if (action.type === "commit") return commitAuthoringHistory(state, action.document, action.label, action.selection ?? state.present.selection);
  const next = entry(action.document, action.selection ?? [], action.label);
  if (action.keepHistory) {
    return { ...state, past: [...state.past, snapshot(state.present)].slice(-state.limit), present: next, future: [] };
  }
  return { ...state, present: next, past: [], future: [] };
}

export interface UseAuthoringHistoryResult {
  document: MechanismDocument;
  selection: EntityRef[];
  label: string;
  canUndo: boolean;
  canRedo: boolean;
  setSelection: (selection: SelectionSet) => void;
  commit: (label: string, document: MechanismDocument, selection?: SelectionSet) => void;
  commitResult: (label: string, result: OperationResult) => void;
  execute: (label: string, operation: (document: MechanismDocument, selection: SelectionSet) => OperationResult) => OperationResult;
  undo: () => void;
  redo: () => void;
  replace: (document: MechanismDocument, selection?: SelectionSet, keepHistory?: boolean) => void;
  state: AuthoringHistoryState;
}

/**
 * A reducer-backed integration for consumers that do not already own history.
 * Pointer gestures should preview locally and call `commitResult` once on
 * pointer-up, producing exactly one undo entry.
 */
export function useAuthoringHistory(
  initialDocument: MechanismDocument,
  initialSelection: SelectionSet = [],
  limit = 50,
): UseAuthoringHistoryResult {
  const [state, dispatch] = useReducer(authoringHistoryReducer, undefined, () => createAuthoringHistory(initialDocument, initialSelection, limit));
  const setSelection = useCallback((selection: SelectionSet) => dispatch({ type: "select", selection }), []);
  const commit = useCallback((label: string, document: MechanismDocument, selection?: SelectionSet) => {
    dispatch({ type: "commit", label, document, ...(selection ? { selection } : {}) });
  }, []);
  const commitResult = useCallback((label: string, result: OperationResult) => {
    dispatch({ type: "commit", label, document: result.document, selection: result.selection });
  }, []);
  const execute = useCallback((label: string, operation: (document: MechanismDocument, selection: SelectionSet) => OperationResult) => {
    const result = operation(state.present.document, state.present.selection);
    dispatch({ type: "commit", label, document: result.document, selection: result.selection });
    return result;
  }, [state.present.document, state.present.selection]);
  const undo = useCallback(() => dispatch({ type: "undo" }), []);
  const redo = useCallback(() => dispatch({ type: "redo" }), []);
  const replace = useCallback((document: MechanismDocument, selection: SelectionSet = [], keepHistory = false) => {
    dispatch({ type: "replace", label: "Replace document", document, selection, keepHistory });
  }, []);
  return useMemo(() => ({
    document: state.present.document,
    selection: state.present.selection,
    label: state.present.label,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    setSelection,
    commit,
    commitResult,
    execute,
    undo,
    redo,
    replace,
    state,
  }), [commit, commitResult, execute, redo, replace, setSelection, state, undo]);
}
