import { describe, expect, it } from "vitest";
import { crankRockerExample } from "@linkagelab/kinematics";
import { createPartMeshArchiveBytes, createPartMeshEntries, partArchiveFilename } from "./mesh-archive";
import { readStoredZipEntries } from "./test-helpers";

describe("per-part fabrication archives", () => {
  it("writes one STL per visible link and a manifest", () => {
    const document = crankRockerExample();
    const entries = readStoredZipEntries(createPartMeshArchiveBytes(document, undefined, "stl", { thickness: 4 }));
    const partNames = [...entries.keys()].filter((name) => name.endsWith(".stl"));
    expect(partNames).toHaveLength(document.links.filter((link) => !link.hidden).length);
    expect(entries.has("manifest.json")).toBe(true);
    expect(new TextDecoder().decode(entries.get(partNames[0] ?? ""))).toMatch(/^solid /);
    const manifest = JSON.parse(new TextDecoder().decode(entries.get("manifest.json"))) as { parts: unknown[]; format: string };
    expect(manifest.parts).toHaveLength(partNames.length);
    expect(manifest.format).toBe("stl");
    expect(partArchiveFilename(document, "stl")).toMatch(/-stl-parts\.zip$/);
  });

  it("writes independent OBJ objects and can omit the manifest", () => {
    const document = crankRockerExample();
    const entries = createPartMeshEntries(document, undefined, "obj", { includeManifest: false });
    expect(entries.every((entry) => entry.name.endsWith(".obj"))).toBe(true);
    expect(String(entries[0]?.data)).toContain("\no ");
  });
});
