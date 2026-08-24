export type ExportJobStatus = "idle" | "running" | "cancelling" | "succeeded" | "cancelled" | "failed";

export interface ExportProgress {
  phase: string;
  completed: number;
  total: number;
  percent: number;
  message: string;
}

export interface ExportProgressInput {
  phase?: string;
  completed?: number;
  total?: number;
  message?: string;
}

export interface ExportJobContext {
  readonly signal: AbortSignal;
  report(update: ExportProgressInput): void;
  checkpoint(update?: ExportProgressInput): Promise<void>;
  throwIfCancelled(): void;
}

export class ExportCancelledError extends Error {
  constructor(message = "Export cancelled.") {
    super(message);
    this.name = "AbortError";
  }
}

export const EMPTY_EXPORT_PROGRESS: ExportProgress = {
  phase: "waiting",
  completed: 0,
  total: 1,
  percent: 0,
  message: "Waiting to start",
};

export function normalizeProgress(input: ExportProgressInput, previous: ExportProgress = EMPTY_EXPORT_PROGRESS): ExportProgress {
  const total = Math.max(1, Math.round(input.total ?? previous.total));
  const completed = Math.min(total, Math.max(0, input.completed ?? previous.completed));
  return {
    phase: input.phase ?? previous.phase,
    completed,
    total,
    percent: Math.round((completed / total) * 100),
    message: input.message ?? previous.message,
  };
}

export function throwIfCancelled(signal?: AbortSignal): void {
  if (signal?.aborted) throw new ExportCancelledError(typeof signal.reason === "string" ? signal.reason : undefined);
}

export function isExportCancelled(error: unknown): boolean {
  return error instanceof ExportCancelledError || (error instanceof DOMException && error.name === "AbortError") || (
    error instanceof Error && error.name === "AbortError"
  );
}

export function createExportJobContext(
  signal: AbortSignal,
  onProgress: (progress: ExportProgress) => void,
): ExportJobContext {
  let current = EMPTY_EXPORT_PROGRESS;
  const report = (update: ExportProgressInput) => {
    throwIfCancelled(signal);
    current = normalizeProgress(update, current);
    onProgress(current);
  };
  return {
    signal,
    report,
    throwIfCancelled: () => throwIfCancelled(signal),
    checkpoint: async (update) => {
      if (update) report(update);
      throwIfCancelled(signal);
      await new Promise<void>((resolve) => globalThis.setTimeout(resolve, 0));
      throwIfCancelled(signal);
    },
  };
}
