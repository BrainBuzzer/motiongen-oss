import type { Pose, Vec2 } from "./types.js";

/**
 * Clean-room straightedge/compass geometry and graphical four-bar synthesis.
 *
 * The value objects in this module are deliberately independent from canvas
 * presentation state.  They can be evaluated in a worker, a browser, Electron,
 * or Node without DOM or GPU dependencies.
 */

export const GEOMETRY_EPSILON = 1e-9;

export interface PointGeometry {
  kind: "point";
  position: Vec2;
}

export interface SegmentGeometry {
  kind: "segment";
  start: Vec2;
  end: Vec2;
}

export interface InfiniteLineGeometry {
  kind: "line";
  origin: Vec2;
  /** Unit direction vector. */
  direction: Vec2;
}

export interface CircleGeometry {
  kind: "circle";
  center: Vec2;
  radius: number;
}

interface CircularArcGeometry {
  center: Vec2;
  radius: number;
  startAngle: number;
  endAngle: number;
  clockwise: boolean;
}

export interface ArcGeometry extends CircularArcGeometry {
  kind: "arc";
}

export interface SemicircleGeometry extends CircularArcGeometry {
  kind: "semicircle";
}

export interface PolygonGeometry {
  kind: "polygon";
  vertices: Vec2[];
  closed: true;
}

export type SplineMode = "catmull-rom" | "bezier";

export interface SplineGeometry {
  kind: "spline";
  controlPoints: Vec2[];
  closed: boolean;
  mode: SplineMode;
  /** Catmull-Rom tension in [0, 1]. Zero is the standard interpolating curve. */
  tension: number;
}

export interface DistanceMeasurementGeometry {
  kind: "distance-measurement";
  value: number;
}

export interface AngleMeasurementGeometry {
  kind: "angle-measurement";
  radians: number;
  degrees: number;
}

export type GeometryValue =
  | PointGeometry
  | SegmentGeometry
  | InfiniteLineGeometry
  | CircleGeometry
  | ArcGeometry
  | SemicircleGeometry
  | PolygonGeometry
  | SplineGeometry
  | DistanceMeasurementGeometry
  | AngleMeasurementGeometry;

export type PointLike = Vec2 | PointGeometry;
export type LineLike = SegmentGeometry | InfiniteLineGeometry;

function cloneVector(value: Vec2): Vec2 {
  return { x: value.x, y: value.y };
}

function positionOf(value: PointLike): Vec2 {
  return (value as PointGeometry).kind === "point" ? (value as PointGeometry).position : value as Vec2;
}

function isFiniteVector(value: Vec2): boolean {
  return Number.isFinite(value.x) && Number.isFinite(value.y);
}

function requireFiniteVector(value: Vec2, label: string): void {
  if (!isFiniteVector(value)) throw new RangeError(`${label} must have finite coordinates.`);
}

function add(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

function subtract(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

function multiply(value: Vec2, scalar: number): Vec2 {
  return { x: value.x * scalar, y: value.y * scalar };
}

function dotProduct(a: Vec2, b: Vec2): number {
  return a.x * b.x + a.y * b.y;
}

function crossProduct(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

function magnitudeSquared(value: Vec2): number {
  return dotProduct(value, value);
}

function magnitude(value: Vec2): number {
  return Math.hypot(value.x, value.y);
}

function unit(value: Vec2, tolerance = GEOMETRY_EPSILON): Vec2 | null {
  const size = magnitude(value);
  return size <= tolerance ? null : multiply(value, 1 / size);
}

function perpendicularVector(value: Vec2): Vec2 {
  return { x: -value.y, y: value.x };
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function almostEqual(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance * Math.max(1, Math.abs(a), Math.abs(b));
}

function almostSamePoint(a: Vec2, b: Vec2, tolerance: number): boolean {
  return measureDistance(a, b) <= tolerance * Math.max(1, magnitude(a), magnitude(b));
}

export function point(position: Vec2): PointGeometry {
  requireFiniteVector(position, "Point");
  return { kind: "point", position: cloneVector(position) };
}

export function midpoint(first: PointLike, second: PointLike): PointGeometry {
  const a = positionOf(first);
  const b = positionOf(second);
  requireFiniteVector(a, "First midpoint point");
  requireFiniteVector(b, "Second midpoint point");
  return point({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
}

export function segment(start: PointLike, end: PointLike): SegmentGeometry {
  const a = positionOf(start);
  const b = positionOf(end);
  requireFiniteVector(a, "Segment start");
  requireFiniteVector(b, "Segment end");
  return { kind: "segment", start: cloneVector(a), end: cloneVector(b) };
}

export function infiniteLine(first: PointLike, second: PointLike, tolerance = GEOMETRY_EPSILON): InfiniteLineGeometry {
  const a = positionOf(first);
  const b = positionOf(second);
  requireFiniteVector(a, "Line first point");
  requireFiniteVector(b, "Line second point");
  const direction = unit(subtract(b, a), tolerance);
  if (!direction) throw new RangeError("An infinite line needs two distinct points.");
  return { kind: "line", origin: cloneVector(a), direction };
}

export function parallelLine(source: LineLike, through: PointLike, tolerance = GEOMETRY_EPSILON): InfiniteLineGeometry {
  const origin = positionOf(through);
  const direction = lineDirection(source, tolerance);
  requireFiniteVector(origin, "Parallel-line point");
  if (!direction) throw new RangeError("Cannot construct a parallel from a zero-length segment.");
  return { kind: "line", origin: cloneVector(origin), direction };
}

export function perpendicularLine(source: LineLike, through: PointLike, tolerance = GEOMETRY_EPSILON): InfiniteLineGeometry {
  const origin = positionOf(through);
  const direction = lineDirection(source, tolerance);
  requireFiniteVector(origin, "Perpendicular-line point");
  if (!direction) throw new RangeError("Cannot construct a perpendicular from a zero-length segment.");
  return { kind: "line", origin: cloneVector(origin), direction: perpendicularVector(direction) };
}

export function perpendicularBisector(source: SegmentGeometry, tolerance = GEOMETRY_EPSILON): InfiniteLineGeometry {
  const direction = unit(subtract(source.end, source.start), tolerance);
  if (!direction) throw new RangeError("Cannot bisect a zero-length segment.");
  return {
    kind: "line",
    origin: midpoint(source.start, source.end).position,
    direction: perpendicularVector(direction),
  };
}

export type AngleBisectorKind = "internal" | "external";

export function angleBisector(
  firstArmPoint: PointLike,
  vertex: PointLike,
  secondArmPoint: PointLike,
  kind: AngleBisectorKind = "internal",
  tolerance = GEOMETRY_EPSILON,
): InfiniteLineGeometry {
  const a = positionOf(firstArmPoint);
  const v = positionOf(vertex);
  const b = positionOf(secondArmPoint);
  const firstDirection = unit(subtract(a, v), tolerance);
  const secondDirection = unit(subtract(b, v), tolerance);
  if (!firstDirection || !secondDirection) throw new RangeError("An angle bisector needs three distinct angle points.");

  let direction = unit(
    kind === "internal" ? add(firstDirection, secondDirection) : subtract(firstDirection, secondDirection),
    tolerance,
  );
  // A straight interior angle, or the external bisector of coincident rays,
  // leaves the vector sum/difference at zero. The perpendicular is the stable
  // complementary bisector in either case.
  if (!direction) {
    direction = perpendicularVector(firstDirection);
  }
  return { kind: "line", origin: cloneVector(v), direction };
}

export function circle(center: PointLike, radiusOrPoint: number | PointLike): CircleGeometry {
  const centerPosition = positionOf(center);
  const radius = typeof radiusOrPoint === "number"
    ? radiusOrPoint
    : measureDistance(centerPosition, positionOf(radiusOrPoint));
  requireFiniteVector(centerPosition, "Circle center");
  if (!Number.isFinite(radius) || radius < 0) throw new RangeError("Circle radius must be a finite non-negative number.");
  return { kind: "circle", center: cloneVector(centerPosition), radius };
}

export type SemicircleSide = "counterclockwise" | "clockwise";

export function semicircle(
  diameterStart: PointLike,
  diameterEnd: PointLike,
  side: SemicircleSide = "counterclockwise",
  tolerance = GEOMETRY_EPSILON,
): SemicircleGeometry {
  const start = positionOf(diameterStart);
  const end = positionOf(diameterEnd);
  const radius = measureDistance(start, end) / 2;
  if (radius <= tolerance) throw new RangeError("A semicircle needs a non-zero diameter.");
  const center = midpoint(start, end).position;
  const startAngle = Math.atan2(start.y - center.y, start.x - center.x);
  return {
    kind: "semicircle",
    center,
    radius,
    startAngle,
    endAngle: startAngle + (side === "clockwise" ? -Math.PI : Math.PI),
    clockwise: side === "clockwise",
  };
}

export function compass(center: PointLike, source: SegmentGeometry | readonly [PointLike, PointLike]): CircleGeometry {
  const radius = (source as SegmentGeometry).kind === "segment"
    ? measureDistance((source as SegmentGeometry).start, (source as SegmentGeometry).end)
    : measureDistance(positionOf((source as readonly [PointLike, PointLike])[0]), positionOf((source as readonly [PointLike, PointLike])[1]));
  return circle(center, radius);
}

export function arc(
  center: PointLike,
  start: PointLike,
  end: PointLike,
  clockwise = false,
  tolerance = GEOMETRY_EPSILON,
): ArcGeometry {
  const centerPosition = positionOf(center);
  const startPosition = positionOf(start);
  const endPosition = positionOf(end);
  const radius = measureDistance(centerPosition, startPosition);
  if (radius <= tolerance) throw new RangeError("An arc start must differ from its center.");
  if (measureDistance(centerPosition, endPosition) <= tolerance) throw new RangeError("An arc end must differ from its center.");
  return {
    kind: "arc",
    center: cloneVector(centerPosition),
    radius,
    startAngle: Math.atan2(startPosition.y - centerPosition.y, startPosition.x - centerPosition.x),
    endAngle: Math.atan2(endPosition.y - centerPosition.y, endPosition.x - centerPosition.x),
    clockwise,
  };
}

export function polygon(vertices: readonly PointLike[]): PolygonGeometry {
  if (vertices.length < 3) throw new RangeError("A polygon needs at least three vertices.");
  const positions = vertices.map((vertex) => cloneVector(positionOf(vertex)));
  positions.forEach((vertex) => requireFiniteVector(vertex, "Polygon vertex"));
  return { kind: "polygon", vertices: positions, closed: true };
}

export interface SplineOptions {
  closed?: boolean;
  mode?: SplineMode;
  tension?: number;
}

export function spline(controlPoints: readonly PointLike[], options: SplineOptions = {}): SplineGeometry {
  if (controlPoints.length < 2) throw new RangeError("A spline needs at least two control points.");
  const points = controlPoints.map((value) => cloneVector(positionOf(value)));
  points.forEach((value) => requireFiniteVector(value, "Spline control point"));
  const tension = options.tension ?? 0;
  if (!Number.isFinite(tension) || tension < 0 || tension > 1) {
    throw new RangeError("Spline tension must be between zero and one.");
  }
  return {
    kind: "spline",
    controlPoints: points,
    closed: options.closed ?? false,
    mode: options.mode ?? "catmull-rom",
    tension,
  };
}

function evaluateBezier(points: readonly Vec2[], t: number): Vec2 {
  const work = points.map(cloneVector);
  for (let width = work.length - 1; width > 0; width -= 1) {
    for (let index = 0; index < width; index += 1) {
      const current = work[index]!;
      const next = work[index + 1]!;
      work[index] = {
        x: current.x + (next.x - current.x) * t,
        y: current.y + (next.y - current.y) * t,
      };
    }
  }
  return work[0]!;
}

function wrappedPoint(points: readonly Vec2[], index: number): Vec2 {
  const wrapped = ((index % points.length) + points.length) % points.length;
  return points[wrapped]!;
}

export function evaluateSpline(value: SplineGeometry, parameter: number): Vec2 {
  if (!Number.isFinite(parameter)) throw new RangeError("Spline parameter must be finite.");
  const t = clamp01(parameter);
  if (value.mode === "bezier") return evaluateBezier(value.controlPoints, t);

  const pointCount = value.controlPoints.length;
  const segmentCount = value.closed ? pointCount : pointCount - 1;
  if (!value.closed && t === 1) return cloneVector(value.controlPoints[pointCount - 1]!);
  const scaled = (value.closed && t === 1 ? 0 : t) * segmentCount;
  const segmentIndex = Math.min(segmentCount - 1, Math.floor(scaled));
  const localT = scaled - Math.floor(scaled);
  const p1 = value.closed
    ? wrappedPoint(value.controlPoints, segmentIndex)
    : value.controlPoints[segmentIndex]!;
  const p2 = value.closed
    ? wrappedPoint(value.controlPoints, segmentIndex + 1)
    : value.controlPoints[segmentIndex + 1]!;
  const p0 = value.closed
    ? wrappedPoint(value.controlPoints, segmentIndex - 1)
    : value.controlPoints[Math.max(0, segmentIndex - 1)]!;
  const p3 = value.closed
    ? wrappedPoint(value.controlPoints, segmentIndex + 2)
    : value.controlPoints[Math.min(pointCount - 1, segmentIndex + 2)]!;
  const tangentScale = (1 - value.tension) / 2;
  const m1 = multiply(subtract(p2, p0), tangentScale);
  const m2 = multiply(subtract(p3, p1), tangentScale);
  const t2 = localT * localT;
  const t3 = t2 * localT;
  const h00 = 2 * t3 - 3 * t2 + 1;
  const h10 = t3 - 2 * t2 + localT;
  const h01 = -2 * t3 + 3 * t2;
  const h11 = t3 - t2;
  return add(add(multiply(p1, h00), multiply(m1, h10)), add(multiply(p2, h01), multiply(m2, h11)));
}

export function sampleSpline(value: SplineGeometry, sampleCount: number): Vec2[] {
  if (!Number.isInteger(sampleCount) || sampleCount < 2) throw new RangeError("Spline sample count must be an integer of at least two.");
  const denominator = value.closed ? sampleCount : sampleCount - 1;
  return Array.from({ length: sampleCount }, (_, index) => evaluateSpline(value, index / denominator));
}

export function measureDistance(first: PointLike, second: PointLike): number {
  const a = positionOf(first);
  const b = positionOf(second);
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function measureAngle(
  firstArmPoint: PointLike,
  vertex: PointLike,
  secondArmPoint: PointLike,
  tolerance = GEOMETRY_EPSILON,
): AngleMeasurementGeometry {
  const a = unit(subtract(positionOf(firstArmPoint), positionOf(vertex)), tolerance);
  const b = unit(subtract(positionOf(secondArmPoint), positionOf(vertex)), tolerance);
  if (!a || !b) throw new RangeError("An angle measurement needs three distinct angle points.");
  const radians = Math.atan2(Math.abs(crossProduct(a, b)), Math.max(-1, Math.min(1, dotProduct(a, b))));
  return { kind: "angle-measurement", radians, degrees: radians * 180 / Math.PI };
}

export type SegmentAnchor = "start" | "end" | "midpoint";

export interface SegmentLengthSynchronizationOptions {
  anchor?: SegmentAnchor;
  reverse?: boolean;
  scale?: number;
  fallbackDirection?: Vec2;
  tolerance?: number;
}

export function synchronizeSegmentLength(
  target: SegmentGeometry,
  source: SegmentGeometry,
  options: SegmentLengthSynchronizationOptions = {},
): SegmentGeometry {
  const tolerance = options.tolerance ?? GEOMETRY_EPSILON;
  const scaleFactor = options.scale ?? 1;
  if (!Number.isFinite(scaleFactor) || scaleFactor < 0) throw new RangeError("Segment length scale must be finite and non-negative.");
  const length = measureDistance(source.start, source.end) * scaleFactor;
  const fallback = options.fallbackDirection ?? subtract(source.end, source.start);
  const targetDirection = unit(subtract(target.end, target.start), tolerance) ?? unit(fallback, tolerance);
  if (!targetDirection && length > tolerance) throw new RangeError("A synchronized segment needs a usable direction.");
  const direction = multiply(targetDirection ?? { x: 1, y: 0 }, options.reverse ? -1 : 1);
  const anchor = options.anchor ?? "start";
  if (anchor === "start") return segment(target.start, add(target.start, multiply(direction, length)));
  if (anchor === "end") return segment(add(target.end, multiply(direction, -length)), target.end);
  const center = midpoint(target.start, target.end).position;
  const half = multiply(direction, length / 2);
  return segment(subtract(center, half), add(center, half));
}

function lineOrigin(value: LineLike): Vec2 {
  return value.kind === "line" ? value.origin : value.start;
}

function lineVector(value: LineLike): Vec2 {
  return value.kind === "line" ? value.direction : subtract(value.end, value.start);
}

function lineDirection(value: LineLike, tolerance: number): Vec2 | null {
  return unit(lineVector(value), tolerance);
}

function parameterInDomain(value: LineLike, parameter: number, tolerance: number): boolean {
  return value.kind === "line" || (parameter >= -tolerance && parameter <= 1 + tolerance);
}

function pointOnLineLike(position: Vec2, value: LineLike, tolerance: number): boolean {
  const origin = lineOrigin(value);
  const direction = lineVector(value);
  const lengthSquared = magnitudeSquared(direction);
  if (lengthSquared <= tolerance * tolerance) return almostSamePoint(position, origin, tolerance);
  const offset = subtract(position, origin);
  if (Math.abs(crossProduct(offset, direction)) > tolerance * Math.max(1, magnitude(offset) * magnitude(direction))) return false;
  const parameter = dotProduct(offset, direction) / lengthSquared;
  return parameterInDomain(value, parameter, tolerance);
}

export type IntersectionClassification =
  | "none"
  | "point"
  | "tangent"
  | "secant"
  | "parallel"
  | "coincident"
  | "overlap"
  | "contained";

export interface GeometryIntersection {
  classification: IntersectionClassification;
  points: Vec2[];
  parametersA?: number[];
  parametersB?: number[];
  overlap?: SegmentGeometry | InfiniteLineGeometry;
}

function noIntersection(classification: "none" | "parallel" | "contained" = "none"): GeometryIntersection {
  return { classification, points: [] };
}

function pointIntersection(position: Vec2, parameterA?: number, parameterB?: number): GeometryIntersection {
  const result: GeometryIntersection = { classification: "point", points: [cloneVector(position)] };
  if (parameterA !== undefined) result.parametersA = [parameterA];
  if (parameterB !== undefined) result.parametersB = [parameterB];
  return result;
}

function projectedParameter(position: Vec2, line: LineLike): number {
  const direction = lineVector(line);
  const denominator = magnitudeSquared(direction);
  return denominator === 0 ? 0 : dotProduct(subtract(position, lineOrigin(line)), direction) / denominator;
}

export function intersectLines(first: LineLike, second: LineLike, tolerance = GEOMETRY_EPSILON): GeometryIntersection {
  const p = lineOrigin(first);
  const q = lineOrigin(second);
  const r = lineVector(first);
  const s = lineVector(second);
  const rLength = magnitude(r);
  const sLength = magnitude(s);

  if (rLength <= tolerance && sLength <= tolerance) {
    return almostSamePoint(p, q, tolerance) ? pointIntersection(p, 0, 0) : noIntersection();
  }
  if (rLength <= tolerance) {
    return pointOnLineLike(p, second, tolerance) ? pointIntersection(p, 0, projectedParameter(p, second)) : noIntersection();
  }
  if (sLength <= tolerance) {
    return pointOnLineLike(q, first, tolerance) ? pointIntersection(q, projectedParameter(q, first), 0) : noIntersection();
  }

  const denominator = crossProduct(r, s);
  const parallelThreshold = tolerance * Math.max(1, rLength * sLength);
  const qMinusP = subtract(q, p);
  if (Math.abs(denominator) <= parallelThreshold) {
    const collinear = Math.abs(crossProduct(qMinusP, r)) <= tolerance * Math.max(1, magnitude(qMinusP) * rLength);
    if (!collinear) return noIntersection("parallel");
    if (first.kind === "line" && second.kind === "line") {
      return { classification: "coincident", points: [], overlap: { kind: "line", origin: cloneVector(first.origin), direction: cloneVector(first.direction) } };
    }
    if (first.kind === "line" && second.kind === "segment") {
      return { classification: "overlap", points: [cloneVector(second.start), cloneVector(second.end)], overlap: segment(second.start, second.end) };
    }
    if (first.kind === "segment" && second.kind === "line") {
      return { classification: "overlap", points: [cloneVector(first.start), cloneVector(first.end)], overlap: segment(first.start, first.end) };
    }

    const firstSegment = first as SegmentGeometry;
    const secondSegment = second as SegmentGeometry;
    const secondStart = projectedParameter(secondSegment.start, firstSegment);
    const secondEnd = projectedParameter(secondSegment.end, firstSegment);
    const lower = Math.max(0, Math.min(secondStart, secondEnd));
    const upper = Math.min(1, Math.max(secondStart, secondEnd));
    if (upper < lower - tolerance) return noIntersection();
    if (almostEqual(lower, upper, tolerance)) {
      const location = add(p, multiply(r, (lower + upper) / 2));
      return pointIntersection(location, lower, projectedParameter(location, second));
    }
    const start = add(p, multiply(r, lower));
    const end = add(p, multiply(r, upper));
    return {
      classification: "overlap",
      points: [start, end],
      parametersA: [lower, upper],
      parametersB: [projectedParameter(start, second), projectedParameter(end, second)],
      overlap: segment(start, end),
    };
  }

  const parameterA = crossProduct(qMinusP, s) / denominator;
  const parameterB = crossProduct(qMinusP, r) / denominator;
  if (!parameterInDomain(first, parameterA, tolerance) || !parameterInDomain(second, parameterB, tolerance)) {
    return noIntersection();
  }
  return pointIntersection(add(p, multiply(r, parameterA)), parameterA, parameterB);
}

function uniqueRootEntries(entries: Array<{ parameter: number; position: Vec2 }>, tolerance: number): Array<{ parameter: number; position: Vec2 }> {
  const unique: Array<{ parameter: number; position: Vec2 }> = [];
  for (const entry of entries) {
    if (!unique.some((other) => almostSamePoint(other.position, entry.position, tolerance))) unique.push(entry);
  }
  return unique;
}

export function intersectLineCircle(line: LineLike, value: CircleGeometry, tolerance = GEOMETRY_EPSILON): GeometryIntersection {
  const origin = lineOrigin(line);
  const direction = lineVector(line);
  const a = magnitudeSquared(direction);
  const offset = subtract(origin, value.center);
  if (a <= tolerance * tolerance) {
    return almostEqual(magnitudeSquared(offset), value.radius * value.radius, tolerance)
      ? { classification: "tangent", points: [cloneVector(origin)], parametersA: [0] }
      : noIntersection();
  }
  const b = 2 * dotProduct(offset, direction);
  const c = magnitudeSquared(offset) - value.radius * value.radius;
  const discriminant = b * b - 4 * a * c;
  const discriminantTolerance = tolerance * Math.max(1, Math.abs(b * b), Math.abs(4 * a * c));
  if (discriminant < -discriminantTolerance) return noIntersection();

  const tangent = Math.abs(discriminant) <= discriminantTolerance;
  const root = Math.sqrt(Math.max(0, discriminant));
  const stableTerm = -0.5 * (b + (b < 0 ? -root : root));
  const roots = tangent
    ? [-b / (2 * a)]
    : Math.abs(stableTerm) <= tolerance
      ? [(-b - root) / (2 * a), (-b + root) / (2 * a)]
      : [stableTerm / a, c / stableTerm];
  const entries = uniqueRootEntries(
    roots
      .filter((parameter) => parameterInDomain(line, parameter, tolerance))
      .map((parameter) => ({ parameter, position: add(origin, multiply(direction, parameter)) }))
      .sort((left, right) => left.parameter - right.parameter),
    tolerance,
  );
  if (entries.length === 0) return noIntersection();
  return {
    classification: tangent ? "tangent" : entries.length === 2 ? "secant" : "point",
    points: entries.map((entry) => entry.position),
    parametersA: entries.map((entry) => entry.parameter),
  };
}

export function intersectCircles(first: CircleGeometry, second: CircleGeometry, tolerance = GEOMETRY_EPSILON): GeometryIntersection {
  const delta = subtract(second.center, first.center);
  const centerDistance = magnitude(delta);
  const scale = Math.max(1, first.radius, second.radius, centerDistance);
  const absoluteTolerance = tolerance * scale;
  if (centerDistance <= absoluteTolerance) {
    return almostEqual(first.radius, second.radius, tolerance)
      ? { classification: "coincident", points: [] }
      : noIntersection("contained");
  }
  const radiusSum = first.radius + second.radius;
  const radiusDifference = Math.abs(first.radius - second.radius);
  if (centerDistance > radiusSum + absoluteTolerance) return noIntersection();
  if (centerDistance < radiusDifference - absoluteTolerance) return noIntersection("contained");

  const along = (first.radius * first.radius - second.radius * second.radius + centerDistance * centerDistance) / (2 * centerDistance);
  const heightSquared = first.radius * first.radius - along * along;
  if (heightSquared < -absoluteTolerance * scale) return noIntersection();
  const direction = multiply(delta, 1 / centerDistance);
  const base = add(first.center, multiply(direction, along));
  const height = Math.sqrt(Math.max(0, heightSquared));
  if (height <= absoluteTolerance) return { classification: "tangent", points: [base] };
  const offset = multiply(perpendicularVector(direction), height);
  return { classification: "secant", points: [add(base, offset), subtract(base, offset)] };
}

export function intersectGeometry(
  first: LineLike | CircleGeometry,
  second: LineLike | CircleGeometry,
  tolerance = GEOMETRY_EPSILON,
): GeometryIntersection {
  if (first.kind === "circle" && second.kind === "circle") return intersectCircles(first, second, tolerance);
  if (first.kind === "circle") return intersectLineCircle(second as LineLike, first, tolerance);
  if (second.kind === "circle") return intersectLineCircle(first, second, tolerance);
  return intersectLines(first, second, tolerance);
}

// Dependency graph ---------------------------------------------------------

export type ConstructionDefinition =
  | { kind: "point"; position: Vec2 }
  | { kind: "midpoint"; pointAId: string; pointBId: string }
  | { kind: "segment"; pointAId: string; pointBId: string }
  | { kind: "line"; pointAId: string; pointBId: string }
  | { kind: "parallel"; lineId: string; throughPointId: string }
  | { kind: "perpendicular"; lineId: string; throughPointId: string }
  | { kind: "perpendicular-bisector"; segmentId: string }
  | { kind: "angle-bisector"; pointAId: string; vertexId: string; pointBId: string; external?: boolean }
  | { kind: "circle"; centerPointId: string; radiusPointId?: string; radius?: number }
  | { kind: "semicircle"; pointAId: string; pointBId: string; clockwise?: boolean }
  | { kind: "compass"; centerPointId: string; sourceSegmentId: string }
  | { kind: "arc"; centerPointId: string; startPointId: string; endPointId: string; clockwise?: boolean }
  | { kind: "polygon"; pointIds: string[] }
  | { kind: "spline"; pointIds: string[]; closed?: boolean; mode?: SplineMode; tension?: number }
  | { kind: "intersection"; entityAId: string; entityBId: string; branch?: number }
  | { kind: "distance"; pointAId: string; pointBId: string }
  | { kind: "angle"; pointAId: string; vertexId: string; pointBId: string }
  | { kind: "synchronized-segment"; targetSegmentId: string; sourceSegmentId: string; anchor?: SegmentAnchor; reverse?: boolean; scale?: number };

export interface ConstructionNode {
  id: string;
  construction: ConstructionDefinition;
}

export type ConstructionDiagnosticSeverity = "info" | "warning" | "error";

export interface ConstructionDiagnostic {
  code: "DUPLICATE_ID" | "MISSING_DEPENDENCY" | "CYCLIC_DEPENDENCY" | "TYPE_MISMATCH" | "DEGENERATE_CONSTRUCTION" | "NO_INTERSECTION";
  severity: ConstructionDiagnosticSeverity;
  nodeId: string;
  message: string;
  dependencyIds: string[];
}

export interface ConstructionGraphResult {
  values: ReadonlyMap<string, GeometryValue>;
  evaluationOrder: string[];
  unresolvedIds: string[];
  diagnostics: ConstructionDiagnostic[];
}

export type PointOverrides = ReadonlyMap<string, Vec2> | Readonly<Record<string, Vec2>>;

export function constructionDependencies(definition: ConstructionDefinition): string[] {
  switch (definition.kind) {
    case "point": return [];
    case "midpoint":
    case "segment":
    case "line":
    case "distance": return [definition.pointAId, definition.pointBId];
    case "parallel":
    case "perpendicular": return [definition.lineId, definition.throughPointId];
    case "perpendicular-bisector": return [definition.segmentId];
    case "angle-bisector":
    case "angle": return [definition.pointAId, definition.vertexId, definition.pointBId];
    case "circle": return definition.radiusPointId
      ? [definition.centerPointId, definition.radiusPointId]
      : [definition.centerPointId];
    case "semicircle": return [definition.pointAId, definition.pointBId];
    case "compass": return [definition.centerPointId, definition.sourceSegmentId];
    case "arc": return [definition.centerPointId, definition.startPointId, definition.endPointId];
    case "polygon":
    case "spline": return [...definition.pointIds];
    case "intersection": return [definition.entityAId, definition.entityBId];
    case "synchronized-segment": return [definition.targetSegmentId, definition.sourceSegmentId];
  }
}

class ConstructionFailure extends Error {
  readonly code: ConstructionDiagnostic["code"];
  readonly dependencyIds: string[];

  constructor(code: ConstructionDiagnostic["code"], message: string, dependencyIds: string[] = []) {
    super(message);
    this.code = code;
    this.dependencyIds = dependencyIds;
  }
}

function expectPointValue(value: GeometryValue, dependencyId: string): Vec2 {
  if (value.kind !== "point") throw new ConstructionFailure("TYPE_MISMATCH", `${dependencyId} is not a point.`, [dependencyId]);
  return value.position;
}

function expectLineValue(value: GeometryValue, dependencyId: string): LineLike {
  if (value.kind !== "line" && value.kind !== "segment") {
    throw new ConstructionFailure("TYPE_MISMATCH", `${dependencyId} is not a line or segment.`, [dependencyId]);
  }
  return value;
}

function expectSegmentValue(value: GeometryValue, dependencyId: string): SegmentGeometry {
  if (value.kind !== "segment") throw new ConstructionFailure("TYPE_MISMATCH", `${dependencyId} is not a segment.`, [dependencyId]);
  return value;
}

function expectIntersectableValue(value: GeometryValue, dependencyId: string): LineLike | CircleGeometry {
  if (value.kind !== "line" && value.kind !== "segment" && value.kind !== "circle") {
    throw new ConstructionFailure("TYPE_MISMATCH", `${dependencyId} cannot participate in a classical intersection.`, [dependencyId]);
  }
  return value;
}

function overrideFor(overrides: PointOverrides | undefined, id: string): Vec2 | undefined {
  if (!overrides) return undefined;
  return overrides instanceof Map
    ? (overrides as ReadonlyMap<string, Vec2>).get(id)
    : (overrides as Readonly<Record<string, Vec2>>)[id];
}

export function recomputeConstructionGraph(
  input: readonly ConstructionNode[],
  overrides?: PointOverrides,
  tolerance = GEOMETRY_EPSILON,
): ConstructionGraphResult {
  const nodes = new Map<string, ConstructionNode>();
  const diagnostics: ConstructionDiagnostic[] = [];
  const diagnosticKeys = new Set<string>();
  const values = new Map<string, GeometryValue>();
  const states = new Map<string, "visiting" | "done" | "failed">();
  const evaluationOrder: string[] = [];

  const addDiagnostic = (diagnostic: ConstructionDiagnostic): void => {
    const key = `${diagnostic.code}:${diagnostic.nodeId}:${diagnostic.dependencyIds.join(",")}`;
    if (!diagnosticKeys.has(key)) {
      diagnosticKeys.add(key);
      diagnostics.push(diagnostic);
    }
  };

  for (const node of input) {
    if (nodes.has(node.id)) {
      addDiagnostic({
        code: "DUPLICATE_ID",
        severity: "error",
        nodeId: node.id,
        message: `Construction id ${node.id} is duplicated.`,
        dependencyIds: [],
      });
    } else {
      nodes.set(node.id, node);
    }
  }

  const resolve = (id: string, path: string[]): GeometryValue | undefined => {
    const state = states.get(id);
    if (state === "done") return values.get(id);
    if (state === "failed") return undefined;
    if (state === "visiting") {
      const cycleStart = path.indexOf(id);
      const cycle = [...(cycleStart >= 0 ? path.slice(cycleStart) : path), id];
      addDiagnostic({
        code: "CYCLIC_DEPENDENCY",
        severity: "error",
        nodeId: id,
        message: `Cyclic construction dependency: ${cycle.join(" -> ")}.`,
        dependencyIds: cycle,
      });
      return undefined;
    }
    const node = nodes.get(id);
    if (!node) return undefined;
    states.set(id, "visiting");

    const dependency = (dependencyId: string): GeometryValue => {
      if (!nodes.has(dependencyId)) {
        throw new ConstructionFailure("MISSING_DEPENDENCY", `Missing construction dependency ${dependencyId}.`, [dependencyId]);
      }
      const value = resolve(dependencyId, [...path, id]);
      if (!value) throw new ConstructionFailure("MISSING_DEPENDENCY", `Construction dependency ${dependencyId} could not be evaluated.`, [dependencyId]);
      return value;
    };

    try {
      const definition = node.construction;
      let value: GeometryValue;
      switch (definition.kind) {
        case "point": {
          value = point(overrideFor(overrides, id) ?? definition.position);
          break;
        }
        case "midpoint": {
          value = midpoint(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
          );
          break;
        }
        case "segment": {
          value = segment(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
          );
          break;
        }
        case "line": {
          value = infiniteLine(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
            tolerance,
          );
          break;
        }
        case "parallel": {
          value = parallelLine(
            expectLineValue(dependency(definition.lineId), definition.lineId),
            expectPointValue(dependency(definition.throughPointId), definition.throughPointId),
            tolerance,
          );
          break;
        }
        case "perpendicular": {
          value = perpendicularLine(
            expectLineValue(dependency(definition.lineId), definition.lineId),
            expectPointValue(dependency(definition.throughPointId), definition.throughPointId),
            tolerance,
          );
          break;
        }
        case "perpendicular-bisector": {
          value = perpendicularBisector(expectSegmentValue(dependency(definition.segmentId), definition.segmentId), tolerance);
          break;
        }
        case "angle-bisector": {
          value = angleBisector(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.vertexId), definition.vertexId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
            definition.external ? "external" : "internal",
            tolerance,
          );
          break;
        }
        case "circle": {
          const centerValue = expectPointValue(dependency(definition.centerPointId), definition.centerPointId);
          if (definition.radiusPointId) {
            value = circle(centerValue, expectPointValue(dependency(definition.radiusPointId), definition.radiusPointId));
          } else if (definition.radius !== undefined) {
            value = circle(centerValue, definition.radius);
          } else {
            throw new ConstructionFailure("DEGENERATE_CONSTRUCTION", "A circle needs either a radius point or a numeric radius.");
          }
          break;
        }
        case "semicircle": {
          value = semicircle(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
            definition.clockwise ? "clockwise" : "counterclockwise",
            tolerance,
          );
          break;
        }
        case "compass": {
          value = compass(
            expectPointValue(dependency(definition.centerPointId), definition.centerPointId),
            expectSegmentValue(dependency(definition.sourceSegmentId), definition.sourceSegmentId),
          );
          break;
        }
        case "arc": {
          value = arc(
            expectPointValue(dependency(definition.centerPointId), definition.centerPointId),
            expectPointValue(dependency(definition.startPointId), definition.startPointId),
            expectPointValue(dependency(definition.endPointId), definition.endPointId),
            definition.clockwise ?? false,
            tolerance,
          );
          break;
        }
        case "polygon": {
          value = polygon(definition.pointIds.map((pointId) => expectPointValue(dependency(pointId), pointId)));
          break;
        }
        case "spline": {
          const splineOptions: SplineOptions = {};
          if (definition.closed !== undefined) splineOptions.closed = definition.closed;
          if (definition.mode !== undefined) splineOptions.mode = definition.mode;
          if (definition.tension !== undefined) splineOptions.tension = definition.tension;
          value = spline(definition.pointIds.map((pointId) => expectPointValue(dependency(pointId), pointId)), splineOptions);
          break;
        }
        case "intersection": {
          const first = expectIntersectableValue(dependency(definition.entityAId), definition.entityAId);
          const second = expectIntersectableValue(dependency(definition.entityBId), definition.entityBId);
          const result = intersectGeometry(first, second, tolerance);
          const branch = Math.max(0, Math.floor(definition.branch ?? 0));
          const selected = result.points[branch] ?? (branch === 0 ? result.points[0] : undefined);
          if (!selected) {
            throw new ConstructionFailure(
              "NO_INTERSECTION",
              `${definition.entityAId} and ${definition.entityBId} do not have intersection branch ${branch}.`,
              [definition.entityAId, definition.entityBId],
            );
          }
          value = point(selected);
          break;
        }
        case "distance": {
          value = {
            kind: "distance-measurement",
            value: measureDistance(
              expectPointValue(dependency(definition.pointAId), definition.pointAId),
              expectPointValue(dependency(definition.pointBId), definition.pointBId),
            ),
          };
          break;
        }
        case "angle": {
          value = measureAngle(
            expectPointValue(dependency(definition.pointAId), definition.pointAId),
            expectPointValue(dependency(definition.vertexId), definition.vertexId),
            expectPointValue(dependency(definition.pointBId), definition.pointBId),
            tolerance,
          );
          break;
        }
        case "synchronized-segment": {
          const syncOptions: SegmentLengthSynchronizationOptions = { tolerance };
          if (definition.anchor !== undefined) syncOptions.anchor = definition.anchor;
          if (definition.reverse !== undefined) syncOptions.reverse = definition.reverse;
          if (definition.scale !== undefined) syncOptions.scale = definition.scale;
          value = synchronizeSegmentLength(
            expectSegmentValue(dependency(definition.targetSegmentId), definition.targetSegmentId),
            expectSegmentValue(dependency(definition.sourceSegmentId), definition.sourceSegmentId),
            syncOptions,
          );
          break;
        }
      }
      values.set(id, value);
      states.set(id, "done");
      evaluationOrder.push(id);
      return value;
    } catch (error) {
      const failure = error instanceof ConstructionFailure
        ? error
        : new ConstructionFailure("DEGENERATE_CONSTRUCTION", error instanceof Error ? error.message : String(error));
      addDiagnostic({
        code: failure.code,
        severity: "error",
        nodeId: id,
        message: failure.message,
        dependencyIds: failure.dependencyIds,
      });
      states.set(id, "failed");
      return undefined;
    }
  };

  for (const id of nodes.keys()) resolve(id, []);
  const unresolvedIds = [...nodes.keys()].filter((id) => !values.has(id));
  return { values, evaluationOrder, unresolvedIds, diagnostics };
}

export const recomputeDependencies = recomputeConstructionGraph;

// Graphical four-bar synthesis --------------------------------------------

export type FourBarLinkName = "ground" | "input" | "coupler" | "output";
export type AssemblyBranch = "open" | "crossed" | "toggle";

export interface FourBarLengths {
  ground: number;
  input: number;
  coupler: number;
  output: number;
}

export interface FourBarGeometry {
  /** Conventional A-B-C-D initial configuration. A and D are fixed. */
  a: Vec2;
  b: Vec2;
  c: Vec2;
  d: Vec2;
  couplerOrigin: Vec2;
  movingPivotsLocal: [Vec2, Vec2];
  lengths: FourBarLengths;
}

export interface FourBarConfiguration {
  poseIndex: number;
  pose: Pose;
  a: Vec2;
  b: Vec2;
  c: Vec2;
  d: Vec2;
  couplerOrigin: Vec2;
  branch: AssemblyBranch;
  orientation: -1 | 0 | 1;
  inputToggle: boolean;
  outputToggle: boolean;
  transmissionAngleDeg: number;
  closureError: number;
}

export type FourBarMobilityClass = "double-crank" | "crank-rocker" | "double-rocker" | "change-point" | "degenerate";

export interface FourBarReachability {
  assemblable: boolean;
  grashof: boolean;
  changePoint: boolean;
  shortestLink: FourBarLinkName;
  longestLink: FourBarLinkName;
  classification: FourBarMobilityClass;
  inputCanFullyRotate: boolean;
  outputCanFullyRotate: boolean;
  grashofMargin: number;
}

export interface FourBarBranchAnalysis {
  branches: AssemblyBranch[];
  orientations: Array<-1 | 0 | 1>;
  hasBranchDefect: boolean;
  togglePoseIndices: number[];
}

export type FourBarDiagnosticCode =
  | "EXACT_TARGETS"
  | "DEGENERATE_POSES"
  | "DEGENERATE_LINKAGE"
  | "UNREACHABLE_LINKAGE"
  | "LIMITED_INPUT_ROTATION"
  | "TOGGLE_POSITION"
  | "NEAR_TOGGLE"
  | "BRANCH_DEFECT"
  | "FIXED_PIVOT_OFF_BISECTOR";

export interface FourBarSynthesisDiagnostic {
  code: FourBarDiagnosticCode;
  severity: "info" | "warning" | "error";
  message: string;
  poseIndex: number | null;
}

export interface DyadConstructionGuide {
  /** Moving-pivot trace in the guide's declared coordinate frame. */
  trace: Vec2[];
  chords: SegmentGeometry[];
  perpendicularBisectors: InfiniteLineGeometry[];
  center: Vec2 | null;
}

export interface FourBarSynthesisGuides {
  frame: "world" | "coupler-local";
  left: DyadConstructionGuide;
  right: DyadConstructionGuide;
}

export interface FourBarSynthesisResult {
  ok: boolean;
  kind: "two-position" | "three-position";
  mode: "find-fixed-pivots" | "given-fixed-pivots";
  exact: boolean;
  mechanism: FourBarGeometry | null;
  configurations: FourBarConfiguration[];
  guides: FourBarSynthesisGuides;
  reachability: FourBarReachability | null;
  branchAnalysis: FourBarBranchAnalysis;
  diagnostics: FourBarSynthesisDiagnostic[];
  maximumClosureError: number;
}

export interface TwoPositionFourBarOptions {
  /** Two distinct points fixed in the moving coupler's local frame. */
  movingPivots?: readonly [Vec2, Vec2];
  /** Used only when movingPivots is omitted. */
  couplerSpan?: number;
  /** Signed distances along each displacement chord's perpendicular bisector. */
  fixedPivotOffsets?: readonly [number, number];
  /** Optional exact fixed pivots. Each must lie on its moving pivot's bisector. */
  fixedPivots?: readonly [Vec2, Vec2];
  tolerance?: number;
}

export interface ThreePositionFourBarOptions {
  /** Choose these to graphically find the corresponding fixed pivots. */
  movingPivots?: readonly [Vec2, Vec2];
  /** Or provide fixed pivots to solve the inverted graphical construction. */
  fixedPivots?: readonly [Vec2, Vec2];
  /** Used only when neither pivot pair is supplied. */
  couplerSpan?: number;
  tolerance?: number;
}

function rotateVector(value: Vec2, radians: number): Vec2 {
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  return { x: value.x * cosine - value.y * sine, y: value.x * sine + value.y * cosine };
}

function transformByPose(pose: Pose, local: Vec2): Vec2 {
  return add({ x: pose.x, y: pose.y }, rotateVector(local, pose.angleDeg * Math.PI / 180));
}

function inverseTransformByPose(pose: Pose, world: Vec2): Vec2 {
  return rotateVector(subtract(world, { x: pose.x, y: pose.y }), -pose.angleDeg * Math.PI / 180);
}

function validatePoses(poses: readonly Pose[], count: number): FourBarSynthesisDiagnostic[] {
  if (poses.length !== count) {
    return [{
      code: "DEGENERATE_POSES",
      severity: "error",
      message: `Expected exactly ${count} prescribed poses.`,
      poseIndex: null,
    }];
  }
  const invalidIndex = poses.findIndex((pose) => !Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.angleDeg));
  return invalidIndex < 0 ? [] : [{
    code: "DEGENERATE_POSES",
    severity: "error",
    message: `Pose ${invalidIndex + 1} contains a non-finite coordinate or angle.`,
    poseIndex: invalidIndex,
  }];
}

function defaultMovingPivots(span: number): [Vec2, Vec2] {
  return [{ x: -span / 2, y: 0 }, { x: span / 2, y: 0 }];
}

function copyPivotPair(pair: readonly [Vec2, Vec2]): [Vec2, Vec2] {
  return [cloneVector(pair[0]), cloneVector(pair[1])];
}

function constructionGuide(trace: readonly Vec2[], tolerance: number): DyadConstructionGuide {
  const chords: SegmentGeometry[] = [];
  const bisectors: InfiniteLineGeometry[] = [];
  for (let index = 0; index < trace.length - 1; index += 1) {
    const chord = segment(trace[index]!, trace[index + 1]!);
    chords.push(chord);
    if (measureDistance(chord.start, chord.end) > tolerance) bisectors.push(perpendicularBisector(chord, tolerance));
  }
  return {
    trace: trace.map(cloneVector),
    chords,
    perpendicularBisectors: bisectors,
    center: null,
  };
}

export function circumcenterFromPoints(first: Vec2, second: Vec2, third: Vec2, tolerance = GEOMETRY_EPSILON): Vec2 | null {
  if (!isFiniteVector(first) || !isFiniteVector(second) || !isFiniteVector(third)) return null;
  const translatedB = subtract(second, first);
  const translatedC = subtract(third, first);
  const determinant = 2 * crossProduct(translatedB, translatedC);
  const scale = Math.max(1, magnitude(translatedB), magnitude(translatedC));
  if (Math.abs(determinant) <= tolerance * scale * scale) return null;
  const bSquared = magnitudeSquared(translatedB);
  const cSquared = magnitudeSquared(translatedC);
  return {
    x: first.x + (translatedC.y * bSquared - translatedB.y * cSquared) / determinant,
    y: first.y + (translatedB.x * cSquared - translatedC.x * bSquared) / determinant,
  };
}

function emptyBranchAnalysis(): FourBarBranchAnalysis {
  return { branches: [], orientations: [], hasBranchDefect: false, togglePoseIndices: [] };
}

function failedSynthesis(
  kind: FourBarSynthesisResult["kind"],
  mode: FourBarSynthesisResult["mode"],
  guides: FourBarSynthesisGuides,
  diagnostics: FourBarSynthesisDiagnostic[],
): FourBarSynthesisResult {
  return {
    ok: false,
    kind,
    mode,
    exact: false,
    mechanism: null,
    configurations: [],
    guides,
    reachability: null,
    branchAnalysis: emptyBranchAnalysis(),
    diagnostics,
    maximumClosureError: Number.POSITIVE_INFINITY,
  };
}

function lengthEntries(lengths: FourBarLengths): Array<[FourBarLinkName, number]> {
  return [
    ["ground", lengths.ground],
    ["input", lengths.input],
    ["coupler", lengths.coupler],
    ["output", lengths.output],
  ];
}

export function analyzeFourBarReachability(lengths: FourBarLengths, tolerance = GEOMETRY_EPSILON): FourBarReachability {
  if (!Number.isFinite(tolerance) || tolerance < 0) throw new RangeError("Four-bar tolerance must be finite and non-negative.");
  const suppliedLengths = Object.values(lengths);
  if (suppliedLengths.some((length) => !Number.isFinite(length) || length < 0)) {
    throw new RangeError("Four-bar lengths must be finite and non-negative.");
  }
  const sorted = lengthEntries(lengths).sort((left, right) => left[1] - right[1]);
  const shortest = sorted[0]!;
  const longest = sorted[3]!;
  const middleSum = sorted[1]![1] + sorted[2]![1];
  const grashofMargin = middleSum - shortest[1] - longest[1];
  const absoluteTolerance = tolerance * Math.max(1, longest[1]);
  const assemblable = longest[1] <= shortest[1] + middleSum + absoluteTolerance;
  const grashof = grashofMargin >= -absoluteTolerance;
  const changePoint = Math.abs(grashofMargin) <= absoluteTolerance;
  const allPositive = sorted.every((entry) => entry[1] > absoluteTolerance);

  const inputMinimumDistance = Math.abs(lengths.ground - lengths.input);
  const inputMaximumDistance = lengths.ground + lengths.input;
  const outputPairMinimum = Math.abs(lengths.coupler - lengths.output);
  const outputPairMaximum = lengths.coupler + lengths.output;
  const inputCanFullyRotate = allPositive
    && inputMinimumDistance >= outputPairMinimum - absoluteTolerance
    && inputMaximumDistance <= outputPairMaximum + absoluteTolerance;

  const outputMinimumDistance = Math.abs(lengths.ground - lengths.output);
  const outputMaximumDistance = lengths.ground + lengths.output;
  const inputPairMinimum = Math.abs(lengths.input - lengths.coupler);
  const inputPairMaximum = lengths.input + lengths.coupler;
  const outputCanFullyRotate = allPositive
    && outputMinimumDistance >= inputPairMinimum - absoluteTolerance
    && outputMaximumDistance <= inputPairMaximum + absoluteTolerance;

  let classification: FourBarMobilityClass;
  if (!assemblable || !allPositive) classification = "degenerate";
  else if (changePoint) classification = "change-point";
  else if (!grashof) classification = "double-rocker";
  else if (shortest[0] === "ground") classification = "double-crank";
  else if (shortest[0] === "coupler") classification = "double-rocker";
  else classification = "crank-rocker";

  return {
    assemblable,
    grashof,
    changePoint,
    shortestLink: shortest[0],
    longestLink: longest[0],
    classification,
    inputCanFullyRotate,
    outputCanFullyRotate,
    grashofMargin,
  };
}

function normalizedCollinearity(first: Vec2, vertex: Vec2, second: Vec2, tolerance: number): boolean {
  const a = subtract(first, vertex);
  const b = subtract(second, vertex);
  const denominator = magnitude(a) * magnitude(b);
  return denominator <= tolerance || Math.abs(crossProduct(a, b)) <= tolerance * denominator;
}

function properSegmentCrossing(first: SegmentGeometry, second: SegmentGeometry, tolerance: number): boolean {
  const result = intersectLines(first, second, tolerance);
  if (result.classification !== "point" || !result.parametersA || !result.parametersB) return false;
  const a = result.parametersA[0]!;
  const b = result.parametersB[0]!;
  return a > tolerance && a < 1 - tolerance && b > tolerance && b < 1 - tolerance;
}

function configurationBranch(a: Vec2, b: Vec2, c: Vec2, d: Vec2, inputToggle: boolean, outputToggle: boolean, tolerance: number): AssemblyBranch {
  if (inputToggle || outputToggle) return "toggle";
  return properSegmentCrossing(segment(a, b), segment(c, d), tolerance)
    || properSegmentCrossing(segment(b, c), segment(d, a), tolerance)
    ? "crossed"
    : "open";
}

function branchOrientation(b: Vec2, c: Vec2, d: Vec2, tolerance: number): -1 | 0 | 1 {
  const signed = crossProduct(subtract(d, b), subtract(c, b));
  const scale = magnitude(subtract(d, b)) * magnitude(subtract(c, b));
  if (Math.abs(signed) <= tolerance * Math.max(1, scale)) return 0;
  return signed > 0 ? 1 : -1;
}

function transmissionAngleDegrees(b: Vec2, c: Vec2, d: Vec2, tolerance: number): number {
  const angle = measureAngle(b, c, d, tolerance).degrees;
  return Math.min(angle, 180 - angle);
}

function analyzeBranches(configurations: readonly FourBarConfiguration[]): FourBarBranchAnalysis {
  const orientations = configurations.map((configuration) => configuration.orientation);
  const nonToggleOrientations = orientations.filter((orientation) => orientation !== 0);
  const firstOrientation = nonToggleOrientations[0];
  const branchKinds = configurations.map((configuration) => configuration.branch).filter((branch) => branch !== "toggle");
  const firstBranch = branchKinds[0];
  return {
    branches: configurations.map((configuration) => configuration.branch),
    orientations,
    hasBranchDefect: (firstOrientation !== undefined && nonToggleOrientations.some((orientation) => orientation !== firstOrientation))
      || (firstBranch !== undefined && branchKinds.some((branch) => branch !== firstBranch)),
    togglePoseIndices: configurations.filter((configuration) => configuration.inputToggle || configuration.outputToggle).map((configuration) => configuration.poseIndex),
  };
}

function buildSynthesisResult(
  kind: FourBarSynthesisResult["kind"],
  mode: FourBarSynthesisResult["mode"],
  poses: readonly Pose[],
  movingPivots: [Vec2, Vec2],
  fixedPivots: [Vec2, Vec2],
  guides: FourBarSynthesisGuides,
  tolerance: number,
): FourBarSynthesisResult {
  const firstPose = poses[0]!;
  const initialB = transformByPose(firstPose, movingPivots[0]);
  const initialC = transformByPose(firstPose, movingPivots[1]);
  const lengths: FourBarLengths = {
    ground: measureDistance(fixedPivots[0], fixedPivots[1]),
    input: measureDistance(fixedPivots[0], initialB),
    coupler: measureDistance(initialB, initialC),
    output: measureDistance(initialC, fixedPivots[1]),
  };
  const mechanism: FourBarGeometry = {
    a: cloneVector(fixedPivots[0]),
    b: initialB,
    c: initialC,
    d: cloneVector(fixedPivots[1]),
    couplerOrigin: { x: firstPose.x, y: firstPose.y },
    movingPivotsLocal: copyPivotPair(movingPivots),
    lengths,
  };
  const lengthScale = Math.max(1, ...Object.values(lengths));
  const configurations = poses.map((pose, poseIndex): FourBarConfiguration => {
    const b = transformByPose(pose, movingPivots[0]);
    const c = transformByPose(pose, movingPivots[1]);
    const inputToggle = normalizedCollinearity(b, c, fixedPivots[1], tolerance);
    const outputToggle = normalizedCollinearity(fixedPivots[0], b, c, tolerance);
    const closureError = Math.max(
      Math.abs(measureDistance(fixedPivots[0], b) - lengths.input),
      Math.abs(measureDistance(b, c) - lengths.coupler),
      Math.abs(measureDistance(c, fixedPivots[1]) - lengths.output),
    );
    return {
      poseIndex,
      pose: { x: pose.x, y: pose.y, angleDeg: pose.angleDeg },
      a: cloneVector(fixedPivots[0]),
      b,
      c,
      d: cloneVector(fixedPivots[1]),
      couplerOrigin: { x: pose.x, y: pose.y },
      branch: configurationBranch(fixedPivots[0], b, c, fixedPivots[1], inputToggle, outputToggle, tolerance),
      orientation: branchOrientation(b, c, fixedPivots[1], tolerance),
      inputToggle,
      outputToggle,
      transmissionAngleDeg: transmissionAngleDegrees(b, c, fixedPivots[1], tolerance),
      closureError,
    };
  });
  const maximumClosureError = Math.max(...configurations.map((configuration) => configuration.closureError));
  const exact = maximumClosureError <= tolerance * lengthScale * 20;
  const reachability = analyzeFourBarReachability(lengths, tolerance);
  const branchAnalysis = analyzeBranches(configurations);
  const diagnostics: FourBarSynthesisDiagnostic[] = [];

  if (exact) diagnostics.push({ code: "EXACT_TARGETS", severity: "info", message: "All prescribed positions satisfy the synthesized link lengths.", poseIndex: null });
  if (!reachability.assemblable) diagnostics.push({ code: "UNREACHABLE_LINKAGE", severity: "error", message: "The synthesized lengths cannot assemble as a quadrilateral.", poseIndex: null });
  if (reachability.classification === "degenerate") diagnostics.push({ code: "DEGENERATE_LINKAGE", severity: "error", message: "One or more synthesized links have zero or degenerate length.", poseIndex: null });
  if (!reachability.inputCanFullyRotate) diagnostics.push({ code: "LIMITED_INPUT_ROTATION", severity: "warning", message: "The input link cannot rotate through a complete revolution; target order may be bounded by toggles.", poseIndex: null });
  for (const configuration of configurations) {
    if (configuration.inputToggle || configuration.outputToggle) {
      diagnostics.push({ code: "TOGGLE_POSITION", severity: "warning", message: `Prescribed position ${configuration.poseIndex + 1} is a toggle configuration.`, poseIndex: configuration.poseIndex });
    } else if (configuration.transmissionAngleDeg < 5) {
      diagnostics.push({ code: "NEAR_TOGGLE", severity: "warning", message: `Prescribed position ${configuration.poseIndex + 1} is within five degrees of a toggle.`, poseIndex: configuration.poseIndex });
    }
  }
  if (branchAnalysis.hasBranchDefect) diagnostics.push({ code: "BRANCH_DEFECT", severity: "warning", message: "The prescribed positions occupy different assembly branches and cannot be traversed continuously without disassembly or a toggle crossing.", poseIndex: null });

  return {
    ok: exact && reachability.assemblable && reachability.classification !== "degenerate",
    kind,
    mode,
    exact,
    mechanism,
    configurations,
    guides,
    reachability,
    branchAnalysis,
    diagnostics,
    maximumClosureError,
  };
}

function emptyGuides(frame: FourBarSynthesisGuides["frame"]): FourBarSynthesisGuides {
  const empty = (): DyadConstructionGuide => ({ trace: [], chords: [], perpendicularBisectors: [], center: null });
  return { frame, left: empty(), right: empty() };
}

function pivotPairIsFinite(pair: readonly [Vec2, Vec2]): boolean {
  return isFiniteVector(pair[0]) && isFiniteVector(pair[1]);
}

export function synthesizeTwoPositionFourBar(
  poses: readonly [Pose, Pose],
  options: TwoPositionFourBarOptions = {},
): FourBarSynthesisResult {
  const tolerance = options.tolerance ?? GEOMETRY_EPSILON;
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    return failedSynthesis("two-position", "find-fixed-pivots", emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Synthesis tolerance must be finite and non-negative.",
      poseIndex: null,
    }]);
  }
  const poseDiagnostics = validatePoses(poses, 2);
  if (poseDiagnostics.length > 0) return failedSynthesis("two-position", "find-fixed-pivots", emptyGuides("world"), poseDiagnostics);
  const span = options.couplerSpan ?? 100;
  if (!Number.isFinite(span) || span <= tolerance) {
    return failedSynthesis("two-position", "find-fixed-pivots", emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Coupler span must be a finite positive number.",
      poseIndex: null,
    }]);
  }
  const movingPivots = copyPivotPair(options.movingPivots ?? defaultMovingPivots(span));
  if (!pivotPairIsFinite(movingPivots) || (options.fixedPivots !== undefined && !pivotPairIsFinite(options.fixedPivots))) {
    return failedSynthesis("two-position", "find-fixed-pivots", emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Moving and fixed pivots must have finite coordinates.",
      poseIndex: null,
    }]);
  }
  if (measureDistance(movingPivots[0], movingPivots[1]) <= tolerance) {
    return failedSynthesis("two-position", "find-fixed-pivots", emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "The two moving pivots must be distinct.",
      poseIndex: null,
    }]);
  }
  const leftTrace = poses.map((pose) => transformByPose(pose, movingPivots[0]));
  const rightTrace = poses.map((pose) => transformByPose(pose, movingPivots[1]));
  const leftGuide = constructionGuide(leftTrace, tolerance);
  const rightGuide = constructionGuide(rightTrace, tolerance);
  const guides: FourBarSynthesisGuides = { frame: "world", left: leftGuide, right: rightGuide };
  if (leftGuide.perpendicularBisectors.length !== 1 || rightGuide.perpendicularBisectors.length !== 1) {
    return failedSynthesis("two-position", "find-fixed-pivots", guides, [{
      code: "DEGENERATE_POSES",
      severity: "error",
      message: "Each selected moving pivot must occupy two distinct positions.",
      poseIndex: null,
    }]);
  }

  let fixedPivots: [Vec2, Vec2];
  if (options.fixedPivots) {
    fixedPivots = copyPivotPair(options.fixedPivots);
    const offBisector = [0, 1].find((index) => {
      const pivot = fixedPivots[index]!;
      const trace = index === 0 ? leftTrace : rightTrace;
      return !almostEqual(measureDistance(pivot, trace[0]!), measureDistance(pivot, trace[1]!), tolerance * 10);
    });
    if (offBisector !== undefined) {
      return failedSynthesis("two-position", "find-fixed-pivots", guides, [{
        code: "FIXED_PIVOT_OFF_BISECTOR",
        severity: "error",
        message: `Fixed pivot ${offBisector + 1} is not equidistant from its two prescribed moving-pivot positions.`,
        poseIndex: null,
      }]);
    }
  } else {
    const offsets = options.fixedPivotOffsets ?? [span, -span] as const;
    if (offsets.some((offset) => !Number.isFinite(offset))) {
      return failedSynthesis("two-position", "find-fixed-pivots", guides, [{
        code: "DEGENERATE_LINKAGE",
        severity: "error",
        message: "Fixed-pivot offsets must be finite.",
        poseIndex: null,
      }]);
    }
    fixedPivots = [
      add(leftGuide.perpendicularBisectors[0]!.origin, multiply(leftGuide.perpendicularBisectors[0]!.direction, offsets[0])),
      add(rightGuide.perpendicularBisectors[0]!.origin, multiply(rightGuide.perpendicularBisectors[0]!.direction, offsets[1])),
    ];
  }
  leftGuide.center = cloneVector(fixedPivots[0]);
  rightGuide.center = cloneVector(fixedPivots[1]);
  return buildSynthesisResult("two-position", "find-fixed-pivots", poses, movingPivots, fixedPivots, guides, tolerance);
}

export const synthesizeTwoPositionCouplerFourBar = synthesizeTwoPositionFourBar;

export function synthesizeThreePositionGraphicalFourBar(
  poses: readonly [Pose, Pose, Pose],
  options: ThreePositionFourBarOptions = {},
): FourBarSynthesisResult {
  const tolerance = options.tolerance ?? GEOMETRY_EPSILON;
  if (!Number.isFinite(tolerance) || tolerance < 0) {
    return failedSynthesis("three-position", options.fixedPivots ? "given-fixed-pivots" : "find-fixed-pivots", emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Synthesis tolerance must be finite and non-negative.",
      poseIndex: null,
    }]);
  }
  const poseDiagnostics = validatePoses(poses, 3);
  const mode: FourBarSynthesisResult["mode"] = options.fixedPivots ? "given-fixed-pivots" : "find-fixed-pivots";
  if (poseDiagnostics.length > 0) return failedSynthesis("three-position", mode, emptyGuides(mode === "given-fixed-pivots" ? "coupler-local" : "world"), poseDiagnostics);
  if (options.fixedPivots && options.movingPivots) {
    return failedSynthesis("three-position", mode, emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Choose moving pivots or fixed pivots for three-position construction, not both.",
      poseIndex: null,
    }]);
  }
  const span = options.couplerSpan ?? 100;
  if (!Number.isFinite(span) || span <= tolerance) {
    return failedSynthesis("three-position", mode, emptyGuides("world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Coupler span must be a finite positive number.",
      poseIndex: null,
    }]);
  }
  if ((options.movingPivots !== undefined && !pivotPairIsFinite(options.movingPivots))
    || (options.fixedPivots !== undefined && !pivotPairIsFinite(options.fixedPivots))) {
    return failedSynthesis("three-position", mode, emptyGuides(mode === "given-fixed-pivots" ? "coupler-local" : "world"), [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "Moving and fixed pivots must have finite coordinates.",
      poseIndex: null,
    }]);
  }

  let movingPivots: [Vec2, Vec2];
  let fixedPivots: [Vec2, Vec2];
  let guides: FourBarSynthesisGuides;
  if (options.fixedPivots) {
    fixedPivots = copyPivotPair(options.fixedPivots);
    const inverseLeft = poses.map((pose) => inverseTransformByPose(pose, fixedPivots[0]));
    const inverseRight = poses.map((pose) => inverseTransformByPose(pose, fixedPivots[1]));
    const leftGuide = constructionGuide(inverseLeft, tolerance);
    const rightGuide = constructionGuide(inverseRight, tolerance);
    const leftMoving = circumcenterFromPoints(inverseLeft[0]!, inverseLeft[1]!, inverseLeft[2]!, tolerance);
    const rightMoving = circumcenterFromPoints(inverseRight[0]!, inverseRight[1]!, inverseRight[2]!, tolerance);
    guides = { frame: "coupler-local", left: leftGuide, right: rightGuide };
    if (!leftMoving || !rightMoving) {
      return failedSynthesis("three-position", mode, guides, [{
        code: "DEGENERATE_POSES",
        severity: "error",
        message: "The inverted fixed-pivot tracks are collinear, so a unique moving-pivot pair does not exist.",
        poseIndex: null,
      }]);
    }
    movingPivots = [leftMoving, rightMoving];
    leftGuide.center = cloneVector(leftMoving);
    rightGuide.center = cloneVector(rightMoving);
  } else {
    movingPivots = copyPivotPair(options.movingPivots ?? defaultMovingPivots(span));
    const leftTrace = poses.map((pose) => transformByPose(pose, movingPivots[0]));
    const rightTrace = poses.map((pose) => transformByPose(pose, movingPivots[1]));
    const leftGuide = constructionGuide(leftTrace, tolerance);
    const rightGuide = constructionGuide(rightTrace, tolerance);
    const leftFixed = circumcenterFromPoints(leftTrace[0]!, leftTrace[1]!, leftTrace[2]!, tolerance);
    const rightFixed = circumcenterFromPoints(rightTrace[0]!, rightTrace[1]!, rightTrace[2]!, tolerance);
    guides = { frame: "world", left: leftGuide, right: rightGuide };
    if (!leftFixed || !rightFixed) {
      return failedSynthesis("three-position", mode, guides, [{
        code: "DEGENERATE_POSES",
        severity: "error",
        message: "A moving-pivot trace is collinear, so its perpendicular bisectors do not define a unique fixed pivot.",
        poseIndex: null,
      }]);
    }
    fixedPivots = [leftFixed, rightFixed];
    leftGuide.center = cloneVector(leftFixed);
    rightGuide.center = cloneVector(rightFixed);
  }

  if (measureDistance(movingPivots[0], movingPivots[1]) <= tolerance || measureDistance(fixedPivots[0], fixedPivots[1]) <= tolerance) {
    return failedSynthesis("three-position", mode, guides, [{
      code: "DEGENERATE_LINKAGE",
      severity: "error",
      message: "The synthesized fixed or moving pivot pair collapses to a single point.",
      poseIndex: null,
    }]);
  }
  return buildSynthesisResult("three-position", mode, poses, movingPivots, fixedPivots, guides, tolerance);
}

export const synthesizeThreePositionFourBarGraphical = synthesizeThreePositionGraphicalFourBar;

// Explicit construction aliases make call sites read naturally while keeping
// the concise factory names available for interactive tooling.
export const constructPoint = point;
export const constructMidpoint = midpoint;
export const constructSegment = segment;
export const constructInfiniteLine = infiniteLine;
export const constructParallelLine = parallelLine;
export const constructPerpendicularLine = perpendicularLine;
export const constructPerpendicularBisector = perpendicularBisector;
export const constructAngleBisector = angleBisector;
export const constructCircle = circle;
export const constructSemicircle = semicircle;
export const constructCompassCircle = compass;
export const constructArc = arc;
export const constructPolygon = polygon;
export const constructSpline = spline;
export const lineLineIntersection = intersectLines;
export const lineCircleIntersection = intersectLineCircle;
export const circleCircleIntersection = intersectCircles;
export const distanceBetween = measureDistance;
