import { describe, expect, it } from "vitest";
import { analyzeJoint } from "./analysis.js";
import { crankRockerExample, emptyDocument, fiveBarExample, sliderCrankExample } from "./examples.js";
import { mechanismToObj, mechanismToStl, mechanismToSvg } from "./export.js";
import { resolveGeometry } from "./geometry.js";
import { parseProject, serializeProject, simulationToCsv } from "./io.js";
import { simulateMechanism } from "./simulate.js";
import { solvePosition } from "./solver.js";
import { booleanPolygonShapes } from "./shapes.js";
import { circumcenter, synthesizeMotionFourBar, synthesizePath, synthesizeThreePositionFourBar } from "./synthesis.js";
import { mirrorHorizontal, transformMechanism } from "./transforms.js";
import { distance } from "./vector.js";
import { estimateMobility } from "./validation.js";

describe("constraint solver", () => {
  it("closes every crank-rocker link over a full turn", () => {
    const document = crankRockerExample();
    const simulation = simulateMechanism(document, { duration: 6, fps: 24, tolerance: 2e-3 });
    expect(simulation.convergedFrames).toBeGreaterThan(simulation.samples.length * 0.98);
    expect(simulation.maxResidual).toBeLessThan(0.01);
    const restLengths = new Map(document.links.flatMap((link) => {
      const [aId, bId] = link.jointIds;
      const a = document.joints.find((joint) => joint.id === aId)?.position;
      const b = document.joints.find((joint) => joint.id === bId)?.position;
      return aId && bId && a && b ? [[link.id, distance(a, b)] as const] : [];
    }));
    for (const sample of simulation.samples) {
      for (const link of document.links) {
        const [aId, bId] = link.jointIds;
        const a = aId ? sample.positions[aId] : undefined;
        const b = bId ? sample.positions[bId] : undefined;
        const expected = restLengths.get(link.id);
        if (a && b && expected !== undefined) expect(distance(a, b)).toBeCloseTo(expected, 2);
      }
    }
  });

  it("keeps a prismatic joint on its rail", () => {
    const document = sliderCrankExample();
    const result = solvePosition(document, 1.2, undefined, { tolerance: 1e-3 });
    expect(result.converged).toBe(true);
    expect(result.positions.c?.y).toBeCloseTo(0, 6);
  });

  it("supports two independently actuated inputs", () => {
    const result = solvePosition(fiveBarExample(), 0.35, undefined, { tolerance: 1e-3 });
    expect(result.converged).toBe(true);
    expect(result.positions.c?.x).toBeTypeOf("number");
  });

  it("resolves rotary actuator targets along a serial chain", () => {
    const document = emptyDocument();
    document.joints = [
      { id: "base", name: "Base", position: { x: 0, y: 0 }, kind: "revolute", grounded: true },
      { id: "j1", name: "Joint 1", position: { x: 10, y: 0 }, kind: "revolute", grounded: false },
      { id: "j2", name: "Joint 2", position: { x: 20, y: 0 }, kind: "revolute", grounded: false },
      { id: "tool", name: "Tool", position: { x: 30, y: 0 }, kind: "revolute", grounded: false },
    ];
    document.links = [
      { id: "l1", name: "Link 1", jointIds: ["base", "j1"], kind: "rigid", color: "#fff", thickness: 1 },
      { id: "l2", name: "Link 2", jointIds: ["j1", "j2"], kind: "rigid", color: "#fff", thickness: 1 },
      { id: "l3", name: "Link 3", jointIds: ["j2", "tool"], kind: "rigid", color: "#fff", thickness: 1 },
    ];
    document.actuators = [
      { id: "s1", name: "Servo 1", type: "rotary", pivotJointId: "base", drivenJointId: "j1", rpm: 15, phaseDeg: 0 },
      { id: "s2", name: "Servo 2", type: "rotary", pivotJointId: "j1", drivenJointId: "j2", rpm: 0, phaseDeg: 0 },
      { id: "s3", name: "Servo 3", type: "rotary", pivotJointId: "j2", drivenJointId: "tool", rpm: -15, phaseDeg: 0 },
    ];

    const result = solvePosition(document, 1, undefined, { tolerance: 1e-6 });
    expect(result.converged).toBe(true);
    expect(result.positions.j1).toEqual(expect.objectContaining({ x: expect.closeTo(0, 6), y: expect.closeTo(10, 6) }));
    expect(result.positions.j2).toEqual(expect.objectContaining({ x: expect.closeTo(10, 6), y: expect.closeTo(10, 6) }));
    expect(result.positions.tool).toEqual(expect.objectContaining({ x: expect.closeTo(10, 6), y: expect.closeTo(0, 6) }));
  });

  it("keeps a slider on a slot carried by a moving link", () => {
    const document = emptyDocument();
    document.joints = [
      { id: "a", name: "Ground", position: { x: 0, y: 0 }, kind: "revolute", grounded: true },
      { id: "b", name: "Driven end", position: { x: 100, y: 0 }, kind: "revolute", grounded: false },
      { id: "s", name: "Slider", position: { x: 50, y: 0 }, kind: "prismatic", grounded: false, slider: { origin: { x: 0, y: 0 }, axis: { x: 1, y: 0 }, min: 0, max: 100 } },
      { id: "e", name: "Rod ground", position: { x: 0, y: 60 }, kind: "revolute", grounded: true },
    ];
    document.links = [
      { id: "carrier", name: "Moving slot carrier", jointIds: ["a", "b"], kind: "rigid", color: "#38bdf8", thickness: 20 },
      { id: "rod", name: "Slider rod", jointIds: ["e", "s"], kind: "rigid", color: "#f97316", thickness: 12 },
    ];
    document.slots = [{ id: "slot", name: "Moving slot", endJointIds: ["a", "b"], sliderJointIds: ["s"], linkId: "carrier", color: "#38bdf8", hidden: false, locked: false }];
    document.actuators = [{ id: "motor", name: "Motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 15, phaseDeg: 0 }];
    const result = solvePosition(document, 0.25, undefined, { tolerance: 1e-3, maxIterations: 300 });
    const a = result.positions.a!;
    const b = result.positions.b!;
    const slider = result.positions.s!;
    const crossTrack = Math.abs((slider.x - a.x) * (b.y - a.y) - (slider.y - a.y) * (b.x - a.x)) / Math.hypot(b.x - a.x, b.y - a.y);
    expect(result.converged).toBe(true);
    expect(crossTrack).toBeLessThan(1e-3);
    expect(Math.abs(b.y)).toBeGreaterThan(10);
  });

  it("reports the expected planar mobility for common mechanisms", () => {
    expect(estimateMobility(crankRockerExample())).toBe(1);
    expect(estimateMobility(sliderCrankExample())).toBe(1);
    expect(estimateMobility(fiveBarExample())).toBe(2);
  });
});

describe("analysis and IO", () => {
  it("derives finite joint kinematics and CSV", () => {
    const document = crankRockerExample();
    const simulation = simulateMechanism(document, { duration: 1, fps: 30 });
    const analysis = analyzeJoint(simulation, "e");
    expect(analysis.speed).toHaveLength(31);
    expect(analysis.acceleration.every((sample) => Number.isFinite(sample.value))).toBe(true);
    expect(analysis.velocityX).toHaveLength(31);
    expect(analysis.accelerationY).toHaveLength(31);
    expect(analysis.acceleration.every((sample) => sample.value >= 0)).toBe(true);
    expect(simulationToCsv(document, simulation)).toContain('"Coupler point x"');
  });

  it("round-trips versioned project JSON", () => {
    const document = crankRockerExample();
    const parsed = parseProject(serializeProject(document));
    expect(parsed.name).toBe(document.name);
    expect(parsed.joints).toHaveLength(document.joints.length);
  });

  it("imports legacy MotionGen JSON without copying its implementation", () => {
    const imported = parseProject(JSON.stringify({
      name: "motiongen-pro",
      version: "1.0.0",
      mechanism: {
        joints: [
          { id: "a", x: 0, y: 0, isShowCurve: false },
          { id: "b", x: 2, y: 0, isShowCurve: true },
        ],
        links: [{ id: "ground", jointIds: ["a", "b"], color: "rgba(1,2,3,.5)", isGround: true }],
        slots: [],
        cylinders: [],
        actuators: [{ id: "motor", type: "rotary", at: "a", from: "a", to: "b", velocity: 12 }],
      },
      shapes: [],
      images: [],
    }));
    expect(imported.joints[0]?.grounded).toBe(true);
    expect(imported.joints[1]?.position.x).toBeCloseTo(50.8);
    expect(imported.traceJointIds).toEqual(["b"]);
    expect(imported.actuators[0]?.type).toBe("rotary");
    const motiongen = imported.extensions?.motiongen as { importReport?: { mapped?: { joints?: number; links?: number }; warnings?: string[] }; preservedSource?: unknown } | undefined;
    expect(motiongen?.importReport?.mapped).toMatchObject({ joints: 2, links: 1 });
    expect(motiongen?.importReport?.warnings?.length).toBeGreaterThan(0);
    expect(motiongen?.preservedSource).toBeTruthy();
  });

  it("exports editable vector and printable mesh formats", () => {
    const document = crankRockerExample();
    expect(mechanismToSvg(document, undefined, { fabrication: true })).toContain("<svg");
    expect(mechanismToObj(document)).toContain("\nf ");
    expect(mechanismToStl(document)).toContain("facet normal");
    const slotted = structuredClone(document);
    slotted.slots = [{ id: "slot", name: "Crank slot", endJointIds: ["a", "b"], sliderJointIds: [], linkId: "crank", color: "#334155", hidden: false, locked: false }];
    const plainFacets = mechanismToStl(document).match(/facet normal/g)?.length ?? 0;
    const slottedFacets = mechanismToStl(slotted).match(/facet normal/g)?.length ?? 0;
    expect(slottedFacets).toBeGreaterThan(plainFacets);
  });
});

describe("motion synthesis", () => {
  it("finds the center of three points", () => {
    const center = circumcenter({ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
    expect(center?.x).toBeCloseTo(0);
    expect(center?.y).toBeCloseTo(0);
  });

  it("constructs a four-bar for three non-degenerate poses", () => {
    const document = synthesizeThreePositionFourBar([
      { x: -30, y: 20, angleDeg: -18 },
      { x: 0, y: -10, angleDeg: 5 },
      { x: 38, y: 18, angleDeg: 32 },
    ]);
    expect(document.links).toHaveLength(4);
    expect(document.joints.filter((joint) => joint.grounded)).toHaveLength(2);
  });

  it("returns a feasible approximate mechanism for a sketched closed path", () => {
    const path = Array.from({ length: 24 }, (_, index) => {
      const angle = (index / 24) * Math.PI * 2;
      return { x: Math.cos(angle) * 90, y: Math.sin(angle) * 45 };
    });
    const result = synthesizePath(path, { population: 70, iterations: 4, seed: 7 });
    expect(result.document.links).toHaveLength(4);
    expect(Number.isFinite(result.normalizedError)).toBe(true);
    expect(result.generatedPath).toHaveLength(40);
  });

  it("fits an RR-RR mechanism to five prescribed poses", () => {
    const result = synthesizeMotionFourBar([
      { x: -45, y: 14, angleDeg: -22 },
      { x: -20, y: -4, angleDeg: -10 },
      { x: 4, y: -12, angleDeg: 3 },
      { x: 28, y: -2, angleDeg: 18 },
      { x: 48, y: 22, angleDeg: 34 },
    ], { iterations: 4, seed: 9 });
    expect(result.document.links).toHaveLength(4);
    expect(Number.isFinite(result.normalizedError)).toBe(true);
  });
});

describe("dependent construction geometry", () => {
  it("updates a midpoint and a perpendicular bisector", () => {
    const result = resolveGeometry([
      { id: "a", name: "A", type: "point", position: { x: 0, y: 0 }, color: "#fff", locked: false, hidden: false },
      { id: "b", name: "B", type: "point", position: { x: 100, y: 0 }, color: "#fff", locked: false, hidden: false },
      { id: "m", name: "Midpoint", type: "point", position: { x: 0, y: 0 }, construction: { kind: "midpoint", pointAId: "a", pointBId: "b" }, color: "#fff", locked: false, hidden: false },
      { id: "s", name: "Segment", type: "segment", pointAId: "a", pointBId: "b", color: "#fff", width: 1, dashed: false, locked: false, hidden: false },
    ]);
    const midpoint = result.entities.find((entity) => entity.id === "m");
    expect(midpoint?.type === "point" ? midpoint.position.x : 0).toBeCloseTo(50);
  });
});

describe("mechanism transforms", () => {
  it("translates, rotates, and mirrors a selected link with its joints", () => {
    const document = crankRockerExample();
    const transformed = transformMechanism(document, {
      origin: { x: 0, y: 0 },
      translation: { x: 12, y: -8 },
      scaleX: 1,
      scaleY: 1,
      rotationDeg: 90,
    }, ["crank"]);
    expect(transformed.joints.find((joint) => joint.id === "a")?.position.x).not.toBe(document.joints.find((joint) => joint.id === "a")?.position.x);
    expect(transformed.joints.find((joint) => joint.id === "d")?.position).toEqual(document.joints.find((joint) => joint.id === "d")?.position);
    const mirrored = mirrorHorizontal(document, { x: 0, y: 0 });
    expect(mirrored.joints[0]?.position.x).toBeCloseTo(-(document.joints[0]?.position.x ?? 0));
  });

  it("composes image affine transforms without scaling intrinsic dimensions twice", () => {
    const document = crankRockerExample();
    document.images = [{ id: "image", name: "Reference", dataUrl: "data:image/png;base64,AA==", width: 100, height: 50, transform: [1, 0, 0, 1, 0, 0], opacity: 1, locked: false }];
    const transformed = transformMechanism(document, { origin: { x: 0, y: 0 }, translation: { x: 10, y: 20 }, scaleX: 2, scaleY: 3, rotationDeg: 0 }, ["image"]);
    expect(transformed.images?.[0]?.width).toBe(100);
    expect(transformed.images?.[0]?.height).toBe(50);
    expect(transformed.images?.[0]?.transform).toEqual([2, 0, 0, 3, 10, 20]);
  });
});

describe("custom shape booleans", () => {
  it("unions and intersects two link-body polygons", () => {
    const first = { id: "s1", name: "First", type: "polygon" as const, linkId: "", fill: "#38bdf8", points: [
      { x: 0, y: 0 }, { x: 80, y: 0 }, { x: 80, y: 50 }, { x: 0, y: 50 },
    ] };
    const second = { id: "s2", name: "Second", type: "polygon" as const, linkId: "", fill: "#38bdf8", points: [
      { x: 40, y: 20 }, { x: 120, y: 20 }, { x: 120, y: 70 }, { x: 40, y: 70 },
    ] };
    expect(booleanPolygonShapes(first, second, "union")[0]?.points.length).toBeGreaterThan(4);
    expect(booleanPolygonShapes(first, second, "intersection")[0]?.points).toHaveLength(4);
  });
});
