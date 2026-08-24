import { describe, expect, it } from "vitest";
import { crankRockerExample, mechanismToSvg } from "@linkagelab/kinematics";
import { parseAnyProject } from "./model";
import { getAuthoringExtension } from "./parity-authoring";
import { ADVANCED_GEOMETRY_EXTENSION_KEY, advancedGeometryNodes } from "./editor-types";

describe("project interoperability", () => {
  it("parses native project JSON", () => {
    const source = crankRockerExample();
    const parsed = parseAnyProject(JSON.stringify(source));
    expect(parsed.links).toHaveLength(source.links.length);
    expect(parsed.geometry).toEqual([]);
    expect(parsed.images).toEqual([]);
    expect(parsed.slots).toEqual([]);
    expect(parsed.cylinders).toEqual([]);
    expect(parsed.measurements).toEqual([]);
    expect(advancedGeometryNodes(parsed)).toEqual([]);
    expect((parsed as typeof parsed & { geometryAdvanced?: unknown[] }).geometryAdvanced).toBeUndefined();
    expect(parsed.extensions?.[ADVANCED_GEOMETRY_EXTENSION_KEY]).toMatchObject({ version: 1, nodes: [] });
    expect(getAuthoringExtension(parsed).version).toBe(1);
  });

  it("best-effort converts MotionGen 1.x files", () => {
    const document = parseAnyProject(JSON.stringify({
      name: "motiongen",
      version: "1.1.5",
      mechanism: {
        joints: [
          { id: "a", x: 0, y: 0, grounded: true },
          { id: "b", x: 50, y: 0 },
        ],
        links: [{ id: "crank", jointIds: ["a", "b"] }],
        actuators: [{ at: "a", to: "b", velocity: 8 }],
      },
    }));
    expect(document.joints).toHaveLength(2);
    expect(document.links[0]?.jointIds).toEqual(["a", "b"]);
    expect(document.actuators[0]?.type).toBe("rotary");
  });

  it("migrates legacy top-level advanced geometry into a versioned extension", () => {
    const source = crankRockerExample() as ReturnType<typeof crankRockerExample> & { geometryAdvanced?: unknown[] };
    source.geometryAdvanced = [{ id: "p", name: "Point", construction: { kind: "point", position: { x: 1, y: 2 } } }];
    const parsed = parseAnyProject(JSON.stringify(source));
    expect(advancedGeometryNodes(parsed)).toHaveLength(1);
    expect((parsed as typeof parsed & { geometryAdvanced?: unknown[] }).geometryAdvanced).toBeUndefined();
  });

  it("exports a portable SVG", () => {
    const svg = mechanismToSvg(crankRockerExample());
    expect(svg).toContain("<svg");
    expect(svg).toContain("Crank-rocker");
  });
});
