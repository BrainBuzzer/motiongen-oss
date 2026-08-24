import { describe, expect, it } from "vitest";
import { chooseRecordingMimeType, describeRecordingError, recordingExtension, recordingFilename } from "./RecordingPanel";

describe("recording helpers", () => {
  it("selects the first supported browser codec", () => {
    expect(chooseRecordingMimeType((mime) => mime.includes("vp8"))).toContain("vp8");
    expect(chooseRecordingMimeType(() => false)).toBe("");
  });

  it("creates safe deterministic download names", () => {
    expect(recordingFilename("My Mechanism / Demo", "video/mp4", new Date("2026-08-23T10:11:12Z"))).toBe("my-mechanism-demo-2026-08-23T10-11-12-000Z.mp4");
    expect(recordingExtension("video/webm;codecs=vp9")).toBe("webm");
  });

  it("turns permission failures into actionable messages", () => {
    const message = describeRecordingError(new DOMException("denied", "NotAllowedError"));
    expect(message).toMatch(/permission was denied/i);
    expect(message).toMatch(/Choose this tab/i);
  });
});
