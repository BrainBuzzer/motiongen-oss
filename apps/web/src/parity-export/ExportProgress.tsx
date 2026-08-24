import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
  createExportJobContext,
  EMPTY_EXPORT_PROGRESS,
  isExportCancelled,
  type ExportJobContext,
  type ExportJobStatus,
  type ExportProgress,
} from "./job";

export interface ExportJobSnapshot<Result> {
  status: ExportJobStatus;
  progress: ExportProgress;
  result: Result | null;
  error: string | null;
}

export interface ExportJobController<Result> extends ExportJobSnapshot<Result> {
  start(work: (context: ExportJobContext) => Promise<Result>): Promise<Result | null>;
  cancel(): void;
  reset(): void;
}

const initialSnapshot = <Result,>(): ExportJobSnapshot<Result> => ({
  status: "idle",
  progress: EMPTY_EXPORT_PROGRESS,
  result: null,
  error: null,
});

/** Runs one cancellable export at a time and ignores stale completion callbacks. */
export function useExportJob<Result>(): ExportJobController<Result> {
  const [snapshot, setSnapshot] = useState<ExportJobSnapshot<Result>>(initialSnapshot);
  const abortRef = useRef<AbortController | null>(null);
  const runRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => () => {
    mountedRef.current = false;
    abortRef.current?.abort("Export view was closed.");
  }, []);

  const start = useCallback(async (work: (context: ExportJobContext) => Promise<Result>): Promise<Result | null> => {
    abortRef.current?.abort("Replaced by a new export.");
    const controller = new AbortController();
    abortRef.current = controller;
    const run = ++runRef.current;
    setSnapshot({ status: "running", progress: EMPTY_EXPORT_PROGRESS, result: null, error: null });
    const context = createExportJobContext(controller.signal, (progress) => {
      if (mountedRef.current && runRef.current === run) setSnapshot((previous) => ({ ...previous, progress }));
    });
    try {
      const result = await work(context);
      context.throwIfCancelled();
      if (mountedRef.current && runRef.current === run) {
        setSnapshot((previous) => ({ ...previous, status: "succeeded", result, error: null }));
      }
      return result;
    } catch (error) {
      if (mountedRef.current && runRef.current === run) {
        if (isExportCancelled(error) || controller.signal.aborted) {
          setSnapshot((previous) => ({ ...previous, status: "cancelled", result: null, error: null }));
        } else {
          setSnapshot((previous) => ({
            ...previous,
            status: "failed",
            result: null,
            error: error instanceof Error ? error.message : "Export failed.",
          }));
        }
      }
      return null;
    } finally {
      if (runRef.current === run) abortRef.current = null;
    }
  }, []);

  const cancel = useCallback(() => {
    const controller = abortRef.current;
    if (!controller || controller.signal.aborted) return;
    setSnapshot((previous) => previous.status === "running" ? { ...previous, status: "cancelling" } : previous);
    controller.abort("Export cancelled by user.");
  }, []);

  const reset = useCallback(() => {
    abortRef.current?.abort("Export reset.");
    abortRef.current = null;
    runRef.current += 1;
    setSnapshot(initialSnapshot());
  }, []);

  return { ...snapshot, start, cancel, reset };
}

export interface ExportProgressPanelProps {
  status: ExportJobStatus;
  progress: ExportProgress;
  error?: string | null;
  onCancel?: () => void;
  onDismiss?: () => void;
  completeAction?: ReactNode;
  className?: string;
}

const panelStyle: CSSProperties = {
  display: "grid",
  gap: 10,
  padding: 14,
  border: "1px solid color-mix(in srgb, currentColor 16%, transparent)",
  borderRadius: 12,
  background: "color-mix(in srgb, Canvas 94%, #0f766e 6%)",
};

const actionStyle: CSSProperties = {
  minHeight: 34,
  padding: "7px 12px",
  border: "1px solid color-mix(in srgb, currentColor 22%, transparent)",
  borderRadius: 8,
  background: "Canvas",
  color: "CanvasText",
  cursor: "pointer",
};

export function ExportProgressPanel(props: ExportProgressPanelProps) {
  const active = props.status === "running" || props.status === "cancelling";
  const failed = props.status === "failed";
  const cancelled = props.status === "cancelled";
  const succeeded = props.status === "succeeded";
  const label = failed
    ? "Export failed"
    : cancelled
      ? "Export cancelled"
      : succeeded
        ? "Export complete"
        : props.status === "cancelling"
          ? "Cancelling export"
          : props.progress.message;
  return (
    <section className={props.className} style={panelStyle} aria-live="polite" aria-busy={active}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <strong>{label}</strong>
        {active && <span>{props.progress.percent}%</span>}
      </div>
      {active && (
        <progress
          aria-label={props.progress.message}
          value={props.progress.completed}
          max={props.progress.total}
          style={{ width: "100%", accentColor: "#0f766e" }}
        />
      )}
      {active && <small>{props.progress.message}</small>}
      {failed && <p role="alert" style={{ margin: 0, color: "#b42318" }}>{props.error ?? "Export failed."}</p>}
      {cancelled && <small>No partial file was downloaded.</small>}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        {props.status === "running" && props.onCancel && <button type="button" style={actionStyle} onClick={props.onCancel}>Cancel</button>}
        {succeeded && props.completeAction}
        {(failed || cancelled || succeeded) && props.onDismiss && <button type="button" style={actionStyle} onClick={props.onDismiss}>Dismiss</button>}
      </div>
    </section>
  );
}
