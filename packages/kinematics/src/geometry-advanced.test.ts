import { describe, expect, it } from "vitest";
import {
  analyzeFourBarReachability,
  angleBisector,
  arc,
  circle,
  compass,
  evaluateSpline,
  infiniteLine,
  intersectCircles,
  intersectLineCircle,
  intersectLines,
  measureAngle,
  measureDistance,
  midpoint,
  parallelLine,
  perpendicularBisector,
  perpendicularLine,
  point,
  polygon,
  recomputeConstructionGraph,
  sampleSpline,
  segment,
  semicircle,
  spline,
  synchronizeSegmentLength,
  synthesizeThreePositionGraphicalFourBar,
  synthesizeTwoPositionFourBar,
  type ConstructionNode,
  type GeometryValue,
  type SegmentGeometry,
} from "./geometry-advanced.js";

function expectPointClose(actual: { x: number; y: number }, expected: { x: number; y: number }, precision = 8): void {
  expect(actual.x).toBeCloseTo(expected.x, precision);
  expect(actual.y).toBeCloseTo(expected.y, precision);
}

function valueAs<T extends GeometryValue["kind"]>(
  values: ReadonlyMap<string, GeometryValue>,
  id: string,
  kind: T,
): Extract<GeometryValue, { kind: T }> {
  const value = values.get(id);
  expect(value?.kind).toBe(kind);
  return value as Extract<GeometryValue, { kind: T }>;
}

describe("advanced classical construction catalog", () => {
  it("constructs points, midpoint, segment, line, parallel, perpendicular, and bisectors", () => {
    const a = point({ x: 0, y: 0 });
    const b = point({ x: 8, y: 0 });
    const m = midpoint(a, b);
    const base = segment(a, b);
    const line = infiniteLine(a, b);
    const parallel = parallelLine(line, { x: 2, y: 3 });
    const perpendicular = perpendicularLine(base, { x: 5, y: 2 });
    const bisector = perpendicularBisector(base);
    const angular = angleBisector({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 });

    expectPointClose(m.position, { x: 4, y: 0 });
    expect(measureDistance(base.start, base.end)).toBeCloseTo(8);
    expectPointClose(line.direction, { x: 1, y: 0 });
    expectPointClose(parallel.origin, { x: 2, y: 3 });
    expectPointClose(parallel.direction, { x: 1, y: 0 });
    expectPointClose(perpendicular.direction, { x: 0, y: 1 });
    expectPointClose(bisector.origin, { x: 4, y: 0 });
    expectPointClose(bisector.direction, { x: 0, y: 1 });
    expect(angular.direction.x).toBeCloseTo(Math.SQRT1_2);
    expect(angular.direction.y).toBeCloseTo(Math.SQRT1_2);
    const zeroAngleExternal = angleBisector({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 2, y: 0 }, "external");
    expectPointClose(zeroAngleExternal.direction, { x: 0, y: 1 });
    expect(measureAngle({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 }).degrees).toBeCloseTo(90);
  });

  it("constructs circles, semicircles, compass transfers, arcs, and polygons", () => {
    const source = segment({ x: 1, y: 1 }, { x: 4, y: 5 });
    const directCircle = circle({ x: 2, y: 2 }, 6);
    const throughCircle = circle({ x: 0, y: 0 }, { x: 0, y: 3 });
    const transferred = compass({ x: 10, y: 10 }, source);
    const half = semicircle({ x: -2, y: 0 }, { x: 2, y: 0 });
    const quarter = arc({ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 0, y: 2 });
    const triangle = polygon([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }]);

    expect(directCircle.radius).toBe(6);
    expect(throughCircle.radius).toBe(3);
    expect(transferred.radius).toBe(5);
    expectPointClose(transferred.center, { x: 10, y: 10 });
    expect(half.kind).toBe("semicircle");
    expect(half.radius).toBe(2);
    expect(Math.abs(half.endAngle - half.startAngle)).toBeCloseTo(Math.PI);
    expect(quarter.radius).toBe(2);
    expect(quarter.startAngle).toBeCloseTo(0);
    expect(quarter.endAngle).toBeCloseTo(Math.PI / 2);
    expect(triangle.vertices).toHaveLength(3);
    expect(triangle.closed).toBe(true);
  });

  it("evaluates Bezier and open/closed Catmull-Rom splines deterministically", () => {
    const bezier = spline([
      { x: 0, y: 0 },
      { x: 0, y: 10 },
      { x: 10, y: 10 },
      { x: 10, y: 0 },
    ], { mode: "bezier" });
    expectPointClose(evaluateSpline(bezier, 0), { x: 0, y: 0 });
    expectPointClose(evaluateSpline(bezier, 0.5), { x: 5, y: 7.5 });
    expectPointClose(evaluateSpline(bezier, 1), { x: 10, y: 0 });

    const open = spline([{ x: 0, y: 0 }, { x: 4, y: 3 }, { x: 8, y: 0 }]);
    const samples = sampleSpline(open, 9);
    expect(samples).toHaveLength(9);
    expectPointClose(samples[0]!, { x: 0, y: 0 });
    expectPointClose(samples[8]!, { x: 8, y: 0 });

    const closed = spline([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 4 }, { x: 0, y: 4 }], { closed: true });
    expectPointClose(evaluateSpline(closed, 0), evaluateSpline(closed, 1));
  });

  it("synchronizes segment lengths around all supported anchors", () => {
    const source = segment({ x: 0, y: 0 }, { x: 3, y: 4 });
    const target = segment({ x: 10, y: 5 }, { x: 12, y: 5 });
    const fromStart = synchronizeSegmentLength(target, source);
    const fromEnd = synchronizeSegmentLength(target, source, { anchor: "end" });
    const aroundMiddle = synchronizeSegmentLength(target, source, { anchor: "midpoint", reverse: true, scale: 2 });

    expectPointClose(fromStart.end, { x: 15, y: 5 });
    expectPointClose(fromEnd.start, { x: 7, y: 5 });
    expect(measureDistance(aroundMiddle.start, aroundMiddle.end)).toBeCloseTo(10);
    expectPointClose(midpoint(aroundMiddle.start, aroundMiddle.end).position, { x: 11, y: 5 });
  });

  it("rejects geometrically undefined classical constructions", () => {
    expect(() => infiniteLine({ x: 1, y: 1 }, { x: 1, y: 1 })).toThrow(/distinct/i);
    expect(() => perpendicularBisector(segment({ x: 0, y: 0 }, { x: 0, y: 0 }))).toThrow(/zero-length/i);
    expect(() => circle({ x: 0, y: 0 }, -1)).toThrow(/non-negative/i);
    expect(() => polygon([{ x: 0, y: 0 }, { x: 1, y: 0 }])).toThrow(/three/i);
  });
});

describe("classified robust intersections", () => {
  it("classifies line intersections, parallel lines, coincidence, and finite overlap", () => {
    const crossing = intersectLines(
      infiniteLine({ x: -2, y: 0 }, { x: 2, y: 0 }),
      infiniteLine({ x: 1, y: -3 }, { x: 1, y: 3 }),
    );
    expect(crossing.classification).toBe("point");
    expectPointClose(crossing.points[0]!, { x: 1, y: 0 });

    const parallel = intersectLines(
      infiniteLine({ x: 0, y: 0 }, { x: 1, y: 0 }),
      infiniteLine({ x: 0, y: 1 }, { x: 1, y: 1 }),
    );
    expect(parallel.classification).toBe("parallel");

    const coincident = intersectLines(
      infiniteLine({ x: 0, y: 0 }, { x: 2, y: 0 }),
      infiniteLine({ x: 8, y: 0 }, { x: 4, y: 0 }),
    );
    expect(coincident.classification).toBe("coincident");

    const overlap = intersectLines(
      segment({ x: 0, y: 0 }, { x: 10, y: 0 }),
      segment({ x: 4, y: 0 }, { x: 12, y: 0 }),
    );
    expect(overlap.classification).toBe("overlap");
    expectPointClose(overlap.points[0]!, { x: 4, y: 0 });
    expectPointClose(overlap.points[1]!, { x: 10, y: 0 });

    const endpoint = intersectLines(
      segment({ x: 0, y: 0 }, { x: 4, y: 0 }),
      segment({ x: 4, y: 0 }, { x: 8, y: 0 }),
    );
    expect(endpoint.classification).toBe("point");
    expectPointClose(endpoint.points[0]!, { x: 4, y: 0 });
  });

  it("classifies line-circle secants and tangencies while honoring segment bounds", () => {
    const value = circle({ x: 0, y: 0 }, 5);
    const secant = intersectLineCircle(infiniteLine({ x: -10, y: 0 }, { x: 10, y: 0 }), value);
    expect(secant.classification).toBe("secant");
    expect(secant.points).toHaveLength(2);
    expectPointClose(secant.points[0]!, { x: -5, y: 0 });
    expectPointClose(secant.points[1]!, { x: 5, y: 0 });

    const tangent = intersectLineCircle(infiniteLine({ x: -10, y: 5 }, { x: 10, y: 5 }), value);
    expect(tangent.classification).toBe("tangent");
    expectPointClose(tangent.points[0]!, { x: 0, y: 5 });

    const clipped = intersectLineCircle(segment({ x: 0, y: 0 }, { x: 10, y: 0 }), value);
    expect(clipped.classification).toBe("point");
    expect(clipped.points).toHaveLength(1);
    expectPointClose(clipped.points[0]!, { x: 5, y: 0 });
  });

  it("classifies circle secants, external/internal tangencies, containment, and coincidence", () => {
    const secant = intersectCircles(circle({ x: 0, y: 0 }, 5), circle({ x: 6, y: 0 }, 5));
    expect(secant.classification).toBe("secant");
    expect(secant.points).toHaveLength(2);
    expect(secant.points[0]?.x).toBeCloseTo(3);
    expect(Math.abs(secant.points[0]?.y ?? 0)).toBeCloseTo(4);

    const externalTangent = intersectCircles(circle({ x: 0, y: 0 }, 2), circle({ x: 5, y: 0 }, 3));
    expect(externalTangent.classification).toBe("tangent");
    expectPointClose(externalTangent.points[0]!, { x: 2, y: 0 });

    const internalTangent = intersectCircles(circle({ x: 0, y: 0 }, 5), circle({ x: 3, y: 0 }, 2));
    expect(internalTangent.classification).toBe("tangent");
    expectPointClose(internalTangent.points[0]!, { x: 5, y: 0 });

    expect(intersectCircles(circle({ x: 0, y: 0 }, 5), circle({ x: 1, y: 0 }, 1)).classification).toBe("contained");
    expect(intersectCircles(circle({ x: 0, y: 0 }, 5), circle({ x: 0, y: 0 }, 5)).classification).toBe("coincident");
  });
});

describe("dependency recomputation", () => {
  const graph: ConstructionNode[] = [
    { id: "hit", construction: { kind: "intersection", entityAId: "bisector", entityBId: "copy-circle", branch: 1 } },
    { id: "angle", construction: { kind: "angle", pointAId: "a", vertexId: "b", pointBId: "c" } },
    { id: "outline", construction: { kind: "polygon", pointIds: ["a", "b", "c"] } },
    { id: "curve", construction: { kind: "spline", pointIds: ["a", "b", "c"], mode: "catmull-rom" } },
    { id: "copied", construction: { kind: "synchronized-segment", targetSegmentId: "diagonal", sourceSegmentId: "base", anchor: "start" } },
    { id: "copy-circle", construction: { kind: "compass", centerPointId: "middle", sourceSegmentId: "base" } },
    { id: "bisector", construction: { kind: "perpendicular-bisector", segmentId: "base" } },
    { id: "middle", construction: { kind: "midpoint", pointAId: "a", pointBId: "b" } },
    { id: "length", construction: { kind: "distance", pointAId: "a", pointBId: "b" } },
    { id: "diagonal", construction: { kind: "segment", pointAId: "a", pointBId: "c" } },
    { id: "base", construction: { kind: "segment", pointAId: "a", pointBId: "b" } },
    { id: "c", construction: { kind: "point", position: { x: 10, y: 10 } } },
    { id: "b", construction: { kind: "point", position: { x: 10, y: 0 } } },
    { id: "a", construction: { kind: "point", position: { x: 0, y: 0 } } },
  ];

  it("topologically evaluates out-of-order constructions and measurements", () => {
    const result = recomputeConstructionGraph(graph);
    expect(result.diagnostics).toEqual([]);
    expect(result.unresolvedIds).toEqual([]);
    expectPointClose(valueAs(result.values, "middle", "point").position, { x: 5, y: 0 });
    expectPointClose(valueAs(result.values, "hit", "point").position, { x: 5, y: 10 });
    expect(valueAs(result.values, "length", "distance-measurement").value).toBeCloseTo(10);
    expect(valueAs(result.values, "angle", "angle-measurement").degrees).toBeCloseTo(90);
    expect(valueAs(result.values, "outline", "polygon").vertices).toHaveLength(3);
    expect(valueAs(result.values, "curve", "spline").controlPoints).toHaveLength(3);
    expect(measureDistance(
      valueAs(result.values, "copied", "segment").start,
      valueAs(result.values, "copied", "segment").end,
    )).toBeCloseTo(10);
  });

  it("recomputes the full dependent chain from interactive point overrides without mutating definitions", () => {
    const result = recomputeConstructionGraph(graph, { b: { x: 20, y: 0 } });
    expectPointClose(valueAs(result.values, "middle", "point").position, { x: 10, y: 0 });
    expect(valueAs(result.values, "length", "distance-measurement").value).toBeCloseTo(20);
    expect(valueAs(result.values, "copy-circle", "circle").radius).toBeCloseTo(20);
    expect((graph.find((node) => node.id === "b")?.construction as { position: { x: number } }).position.x).toBe(10);
  });

  it("evaluates every line, circle, and arc dependency variant", () => {
    const result = recomputeConstructionGraph([
      { id: "a", construction: { kind: "point", position: { x: 0, y: 0 } } },
      { id: "b", construction: { kind: "point", position: { x: 8, y: 0 } } },
      { id: "c", construction: { kind: "point", position: { x: 8, y: 6 } } },
      { id: "line", construction: { kind: "line", pointAId: "a", pointBId: "b" } },
      { id: "parallel", construction: { kind: "parallel", lineId: "line", throughPointId: "c" } },
      { id: "perpendicular", construction: { kind: "perpendicular", lineId: "line", throughPointId: "c" } },
      { id: "angular", construction: { kind: "angle-bisector", pointAId: "a", vertexId: "b", pointBId: "c" } },
      { id: "numeric-circle", construction: { kind: "circle", centerPointId: "a", radius: 5 } },
      { id: "through-circle", construction: { kind: "circle", centerPointId: "a", radiusPointId: "b" } },
      { id: "half", construction: { kind: "semicircle", pointAId: "a", pointBId: "b", clockwise: true } },
      { id: "arc", construction: { kind: "arc", centerPointId: "a", startPointId: "b", endPointId: "c" } },
    ]);

    expect(result.diagnostics).toEqual([]);
    expectPointClose(valueAs(result.values, "parallel", "line").direction, { x: 1, y: 0 });
    expectPointClose(valueAs(result.values, "perpendicular", "line").direction, { x: 0, y: 1 });
    expect(valueAs(result.values, "angular", "line").direction.x).toBeLessThan(0);
    expect(valueAs(result.values, "angular", "line").direction.y).toBeGreaterThan(0);
    expect(valueAs(result.values, "numeric-circle", "circle").radius).toBe(5);
    expect(valueAs(result.values, "through-circle", "circle").radius).toBe(8);
    expect(valueAs(result.values, "half", "semicircle").clockwise).toBe(true);
    expect(valueAs(result.values, "arc", "arc").radius).toBe(8);
  });

  it("reports cycles, missing references, type mismatches, and absent intersection branches", () => {
    const result = recomputeConstructionGraph([
      { id: "cycle-a", construction: { kind: "midpoint", pointAId: "cycle-b", pointBId: "p" } },
      { id: "cycle-b", construction: { kind: "midpoint", pointAId: "cycle-a", pointBId: "p" } },
      { id: "p", construction: { kind: "point", position: { x: 0, y: 0 } } },
      { id: "missing", construction: { kind: "segment", pointAId: "p", pointBId: "nowhere" } },
      { id: "wrong-type", construction: { kind: "perpendicular-bisector", segmentId: "p" } },
      { id: "far", construction: { kind: "point", position: { x: 100, y: 0 } } },
      { id: "small", construction: { kind: "circle", centerPointId: "p", radius: 1 } },
      { id: "other", construction: { kind: "circle", centerPointId: "far", radius: 1 } },
      { id: "none", construction: { kind: "intersection", entityAId: "small", entityBId: "other" } },
    ]);
    const codes = result.diagnostics.map((diagnostic) => diagnostic.code);
    expect(codes).toContain("CYCLIC_DEPENDENCY");
    expect(codes).toContain("MISSING_DEPENDENCY");
    expect(codes).toContain("TYPE_MISMATCH");
    expect(codes).toContain("NO_INTERSECTION");
    expect(result.unresolvedIds).toEqual(expect.arrayContaining(["cycle-a", "cycle-b", "missing", "wrong-type", "none"]));
  });
});

function assertPrescribedLengthsRemainExact(result: ReturnType<typeof synthesizeTwoPositionFourBar>): void {
  expect(result.mechanism).not.toBeNull();
  const mechanism = result.mechanism!;
  for (const configuration of result.configurations) {
    expect(measureDistance(configuration.a, configuration.b)).toBeCloseTo(mechanism.lengths.input, 7);
    expect(measureDistance(configuration.b, configuration.c)).toBeCloseTo(mechanism.lengths.coupler, 7);
    expect(measureDistance(configuration.c, configuration.d)).toBeCloseTo(mechanism.lengths.output, 7);
  }
}

describe("graphical four-bar synthesis", () => {
  it("constructs an exact two-position coupler-output four-bar from perpendicular bisectors", () => {
    const result = synthesizeTwoPositionFourBar([
      { x: -10, y: 5, angleDeg: -15 },
      { x: 35, y: 24, angleDeg: 32 },
    ], { couplerSpan: 80, fixedPivotOffsets: [95, -105] });

    expect(result.ok).toBe(true);
    expect(result.kind).toBe("two-position");
    expect(result.exact).toBe(true);
    expect(result.maximumClosureError).toBeLessThan(1e-7);
    expect(result.guides.left.perpendicularBisectors).toHaveLength(1);
    expect(result.guides.right.perpendicularBisectors).toHaveLength(1);
    expect(result.reachability?.assemblable).toBe(true);
    assertPrescribedLengthsRemainExact(result);
  });

  it("accepts exact interactive fixed pivots and rejects a pivot off its displacement bisector", () => {
    const poses = [
      { x: 2, y: 0, angleDeg: 0 },
      { x: 0, y: 2, angleDeg: 90 },
    ] as const;
    const exact = synthesizeTwoPositionFourBar(poses, {
      movingPivots: [{ x: -1, y: 0 }, { x: 1, y: 0 }],
      fixedPivots: [{ x: 0, y: 0 }, { x: 4, y: 4 }],
    });
    expect(exact.ok).toBe(true);
    expect(exact.diagnostics.some((diagnostic) => diagnostic.code === "TOGGLE_POSITION")).toBe(true);
    assertPrescribedLengthsRemainExact(exact);

    const invalid = synthesizeTwoPositionFourBar(poses, {
      movingPivots: [{ x: -1, y: 0 }, { x: 1, y: 0 }],
      fixedPivots: [{ x: 2, y: 0 }, { x: 4, y: 4 }],
    });
    expect(invalid.ok).toBe(false);
    expect(invalid.diagnostics[0]?.code).toBe("FIXED_PIVOT_OFF_BISECTOR");
  });

  it("finds fixed pivots for three prescribed positions with explicit graphical guides", () => {
    const result = synthesizeThreePositionGraphicalFourBar([
      { x: -30, y: 20, angleDeg: -18 },
      { x: 0, y: -10, angleDeg: 5 },
      { x: 38, y: 18, angleDeg: 32 },
    ], { couplerSpan: 90 });

    expect(result.ok).toBe(true);
    expect(result.kind).toBe("three-position");
    expect(result.mode).toBe("find-fixed-pivots");
    expect(result.guides.frame).toBe("world");
    expect(result.guides.left.chords).toHaveLength(2);
    expect(result.guides.left.perpendicularBisectors).toHaveLength(2);
    expect(result.guides.left.center).not.toBeNull();
    expect(result.maximumClosureError).toBeLessThan(1e-7);
    assertPrescribedLengthsRemainExact(result);
  });

  it("solves the inverted three-position construction when fixed pivots are given", () => {
    const result = synthesizeThreePositionGraphicalFourBar([
      { x: -25, y: 12, angleDeg: -25 },
      { x: 4, y: -8, angleDeg: 8 },
      { x: 42, y: 16, angleDeg: 38 },
    ], { fixedPivots: [{ x: -110, y: 20 }, { x: 125, y: -15 }] });

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("given-fixed-pivots");
    expect(result.guides.frame).toBe("coupler-local");
    expect(result.mechanism?.movingPivotsLocal).toHaveLength(2);
    assertPrescribedLengthsRemainExact(result);
  });

  it("reports collinear three-position traces instead of producing unstable pivots", () => {
    const result = synthesizeThreePositionGraphicalFourBar([
      { x: 0, y: 0, angleDeg: 0 },
      { x: 10, y: 0, angleDeg: 0 },
      { x: 20, y: 0, angleDeg: 0 },
    ]);
    expect(result.ok).toBe(false);
    expect(result.mechanism).toBeNull();
    expect(result.diagnostics[0]?.code).toBe("DEGENERATE_POSES");
  });

  it("classifies Grashof rotation capability and impossible length sets", () => {
    const crankRocker = analyzeFourBarReachability({ ground: 4, input: 1, coupler: 4, output: 3 });
    expect(crankRocker.assemblable).toBe(true);
    expect(crankRocker.grashof).toBe(true);
    expect(crankRocker.classification).toBe("crank-rocker");
    expect(crankRocker.inputCanFullyRotate).toBe(true);

    const impossible = analyzeFourBarReachability({ ground: 10, input: 1, coupler: 1, output: 1 });
    expect(impossible.assemblable).toBe(false);
    expect(impossible.classification).toBe("degenerate");
  });
});
