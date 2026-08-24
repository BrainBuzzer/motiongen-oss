import { describe, expect, it } from "vitest";
import type { MechanismDocument } from "@linkagelab/kinematics";
import {
  buildAssemblyLayout,
  capsuleOutline,
  orbitPosition,
  paddedViewBox,
  pointInPolygon,
  rigidFrame,
  segmentPerforations,
  transformAttachedShape,
  transformBetweenFrames,
} from "./geometry";

function fixtureDocument(): MechanismDocument {
  return {
    schemaVersion: 1,
    id: "parity-fixture",
    name: "Parity fixture",
    description: "Geometry test fixture",
    units: "mm",
    joints: [
      { id: "a", name: "A", position: { x: 0, y: 0 }, kind: "revolute", grounded: true },
      { id: "b", name: "B", position: { x: 10, y: 0 }, kind: "revolute", grounded: false },
      { id: "c", name: "C", position: { x: 20, y: 0 }, kind: "revolute", grounded: false },
    ],
    links: [
      { id: "lower", name: "Lower", jointIds: ["a", "b"], kind: "rigid", color: "#4f7df3", thickness: 12 },
      { id: "middle", name: "Middle", jointIds: ["b", "c"], kind: "rigid", color: "#18a395", thickness: 12 },
      { id: "upper", name: "Upper", jointIds: ["a", "b", "c"], kind: "rigid", color: "#d07b42", thickness: 12 },
    ],
    actuators: [],
    shapes: [],
    geometry: [],
    images: [],
    traceJointIds: [],
    view: {
      gridSize: 10,
      snapToGrid: true,
      showGrid: true,
      showLabels: true,
      showTraces: true,
      viewMode: "standard",
      background: "light",
    },
    createdAt: "2026-08-23T00:00:00.000Z",
    updatedAt: "2026-08-23T00:00:00.000Z",
  };
}

describe("parity view geometry", () => {
  it("moves world-space outlines between rigid link frames", () => {
    const from = rigidFrame([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
    const to = rigidFrame([{ x: 5, y: 5 }, { x: 5, y: 15 }]);
    expect(transformBetweenFrames({ x: 5, y: 2 }, from, to)).toEqual({ x: 3, y: 10 });
  });

  it("keeps an attached shape registered to an animated link", () => {
    const document = fixtureDocument();
    const shape = {
      id: "outline",
      name: "Outline",
      type: "polygon" as const,
      linkId: "lower",
      points: [{ x: 0, y: -2 }, { x: 10, y: -2 }, { x: 10, y: 2 }, { x: 0, y: 2 }],
      holes: [[{ x: 1, y: 0 }, { x: 2, y: 0 }, { x: 1.5, y: 1 }]],
      fill: "#4f7df3",
    };
    const moved = transformAttachedShape(shape, document.links[0]!, document, {
      a: { x: 5, y: 5 },
      b: { x: 5, y: 15 },
    });
    expect(moved.type).toBe("polygon");
    if (moved.type !== "polygon") throw new Error("Expected polygon fixture");
    expect(moved.points[0]?.x).toBeCloseTo(7);
    expect(moved.points[0]?.y).toBeCloseTo(5);
    expect(moved.holes?.[0]?.[0]?.x).toBeCloseTo(5);
    expect(moved.holes?.[0]?.[0]?.y).toBeCloseTo(6);
  });

  it("builds a closed capsule for coincident and ordinary endpoints", () => {
    const ordinary = capsuleOutline({ x: 0, y: 0 }, { x: 20, y: 0 }, 3, 6);
    const coincident = capsuleOutline({ x: 2, y: 2 }, { x: 2, y: 2 }, 3, 6);
    expect(ordinary).toHaveLength(14);
    expect(Math.min(...ordinary.map((point) => point.x))).toBeCloseTo(-3);
    expect(Math.max(...ordinary.map((point) => point.x))).toBeCloseTo(23);
    expect(coincident).toHaveLength(12);
    expect(coincident.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))).toBe(true);
  });

  it("centers a neutral perforation pitch away from link endpoints", () => {
    const holes = segmentPerforations({ x: 0, y: 0 }, { x: 100, y: 0 }, 25, 15);
    expect(holes).toEqual([{ x: 25, y: 0 }, { x: 50, y: 0 }, { x: 75, y: 0 }]);
    expect(segmentPerforations({ x: 0, y: 0 }, { x: 10, y: 0 }, 25, 8)).toEqual([]);
  });

  it("detects points for custom-outline drill holes", () => {
    const square = [{ x: -5, y: -5 }, { x: 5, y: -5 }, { x: 5, y: 5 }, { x: -5, y: 5 }];
    expect(pointInPolygon({ x: 0, y: 0 }, square)).toBe(true);
    expect(pointInPolygon({ x: 8, y: 0 }, square)).toBe(false);
  });

  it("centers link planes and spans them with rods and spacers", () => {
    const layout = buildAssemblyLayout(fixtureDocument(), { planeGap: 18, plateThickness: 5, rodOverhang: 4 });
    expect(layout.planes.map((plane) => plane.z)).toEqual([-18, 0, 18]);
    const rodB = layout.rods.find((rod) => rod.jointId === "b");
    expect(rodB?.linkIds).toEqual(["lower", "middle", "upper"]);
    expect(rodB?.zStart).toBe(-24.5);
    expect(rodB?.zEnd).toBe(24.5);
    expect(layout.spacers.filter((spacer) => spacer.jointId === "b")).toHaveLength(2);
  });

  it("orbits without changing camera radius", () => {
    const target = { x: 0, y: 0, z: 0 };
    const result = orbitPosition({ x: 10, y: 10, z: 10 }, target, Math.PI / 4, -0.2);
    expect(Math.hypot(result.x, result.y, result.z)).toBeCloseTo(Math.sqrt(300));
    expect(result).not.toEqual({ x: 10, y: 10, z: 10 });
  });

  it("returns a stable minimum view box for empty or tiny mechanisms", () => {
    expect(paddedViewBox([], 20, 120)).toEqual({ x: -60, y: -60, width: 120, height: 120 });
    expect(paddedViewBox([{ x: 10, y: 20 }], 20, 120)).toEqual({ x: -50, y: -40, width: 120, height: 120 });
  });
});
