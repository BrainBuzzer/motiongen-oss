import { describe, expect, it } from "vitest";
import { crc32, createStoredZip, normalizeZipPath } from "./binary";
import { readStoredZipEntries } from "./test-helpers";

describe("dependency-free ZIP writer", () => {
  it("matches the standard CRC-32 check value", () => {
    expect(crc32(new TextEncoder().encode("123456789"))).toBe(0xcbf43926);
  });

  it("writes multiple UTF-8 stored entries with valid CRCs", () => {
    const zip = createStoredZip([
      { name: "hello.txt", data: "hello" },
      { name: "parts/coupler-β.obj", data: new Uint8Array([1, 2, 3, 4]) },
    ]);
    expect(new DataView(zip.buffer).getUint32(0, true)).toBe(0x04034b50);
    const entries = readStoredZipEntries(zip);
    expect(new TextDecoder().decode(entries.get("hello.txt"))).toBe("hello");
    expect([...entries.get("parts/coupler-β.obj") ?? []]).toEqual([1, 2, 3, 4]);
    expect(new DataView(zip.buffer).getUint32(zip.byteLength - 22, true)).toBe(0x06054b50);
  });

  it("rejects traversal and duplicate paths", () => {
    expect(() => normalizeZipPath("../escape.txt")).toThrow(/Unsafe ZIP/);
    expect(() => createStoredZip([{ name: "a.txt", data: "a" }, { name: "a.txt", data: "b" }])).toThrow(/Duplicate/);
  });
});
