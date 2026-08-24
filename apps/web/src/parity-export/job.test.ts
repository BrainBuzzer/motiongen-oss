import { describe, expect, it } from "vitest";
import { createExportJobContext, ExportCancelledError, normalizeProgress, throwIfCancelled } from "./job";

describe("export job progress and cancellation", () => {
  it("clamps progress and calculates a stable percentage", () => {
    expect(normalizeProgress({ phase: "mesh", completed: 12, total: 10, message: "done" })).toEqual({
      phase: "mesh",
      completed: 10,
      total: 10,
      percent: 100,
      message: "done",
    });
  });

  it("reports checkpoints and rejects promptly after cancellation", async () => {
    const controller = new AbortController();
    const reports: number[] = [];
    const context = createExportJobContext(controller.signal, (progress) => reports.push(progress.percent));
    await context.checkpoint({ completed: 1, total: 4, message: "one" });
    expect(reports).toEqual([25]);
    controller.abort("stop");
    await expect(context.checkpoint()).rejects.toBeInstanceOf(ExportCancelledError);
    expect(() => throwIfCancelled(controller.signal)).toThrow(/stop/);
  });
});
