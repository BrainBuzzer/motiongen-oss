import { describe, expect, it } from "vitest";

import {
  decodeExportContent,
  getExportFileSpec,
  sanitizeSuggestedName,
} from "../src/file-policy";

describe("desktop file policy", () => {
  it("drops directory components and adds a permitted extension", () => {
    expect(sanitizeSuggestedName("../../dangerous:name", "project.json", ["json"]))
      .toBe("dangerous-name.json");
    expect(sanitizeSuggestedName("mechanism.JSON", "project.json", ["json"]))
      .toBe("mechanism.JSON");
  });

  it("falls back for empty or reserved-looking names", () => {
    expect(sanitizeSuggestedName("..", "project.json", ["json"]))
      .toBe("project.json");
  });

  it("allows only explicitly supported export MIME types", () => {
    expect(getExportFileSpec("image/svg+xml; charset=utf-8")?.extensions).toEqual(["svg"]);
    expect(getExportFileSpec("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")?.extensions).toEqual(["xlsx"]);
    expect(getExportFileSpec("application/zip")?.extensions).toEqual(["zip"]);
    expect(getExportFileSpec("video/webm; codecs=vp9")?.extensions).toEqual(["webm"]);
    expect(getExportFileSpec("text/html")).toBeNull();
  });

  it("accepts text directly and binary only as a matching data URL", () => {
    expect(decodeExportContent("x,y\n1,2", "text/csv")?.toString("utf8"))
      .toBe("x,y\n1,2");
    expect(decodeExportContent("data:image/png;base64,aGVsbG8=", "image/png")?.toString("utf8"))
      .toBe("hello");
    expect(decodeExportContent("aGVsbG8=", "image/png")).toBeNull();
    expect(decodeExportContent("data:image/gif;base64,aGVsbG8=", "image/png")).toBeNull();
    expect(decodeExportContent("data:application/zip;base64,aGVsbG8=", "application/zip")?.toString("utf8"))
      .toBe("hello");
  });
});
