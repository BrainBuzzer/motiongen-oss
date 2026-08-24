import { crankRockerExample } from "./examples.js";
import { simulateMechanism } from "./simulate.js";
import type { MechanismDocument, Vec2 } from "./types.js";
import { add, centroid, circleIntersections, cross, distance, dot, normalize, rotate, scale, sub } from "./vector.js";

/**
 * The planar one-degree-of-freedom families supported by the clean-room path
 * synthesizer. The six- and eight-bar mechanisms are assembled from a fitted
 * four-bar plus compatible passive dyads.
 */
export const TOPOLOGY_FAMILIES = [
  "RRRR",
  "RRRP",
  "RRPR",
  "Watt I",
  "Watt II",
  "Stephenson I",
  "Stephenson II",
  "Stephenson III",
  "Generic eight-bar",
] as const;

export type TopologyFamily = (typeof TOPOLOGY_FAMILIES)[number];

export interface WeightedTargetPoint extends Vec2 {
  /** Relative importance of this precision point. Zero deliberately ignores it. */
  weight?: number;
}

export interface PositionedTargetPoint {
  position: Vec2;
  /** Relative importance of this precision point. Zero deliberately ignores it. */
  weight?: number;
}

export interface NestedTargetPoint {
  point: Vec2;
  /** Relative importance of this precision point. Zero deliberately ignores it. */
  weight?: number;
}

export type TopologyTargetPoint = WeightedTargetPoint | PositionedTargetPoint | NestedTargetPoint;

export interface PathSegmentSelection {
  /** Inclusive, zero-based source segment index. Negative indices count from the end. */
  startIndex: number;
  /** Inclusive. Omit to select just startIndex; wrapped ranges are supported. */
  endIndex?: number;
  /** Optional multiplier overriding the emphasis/de-emphasis default. */
  weight?: number;
}

export type PathSegmentSelector = number | PathSegmentSelection;

export interface CircleSynthesisObstacle {
  kind: "circle";
  center: Vec2;
  radius: number;
  /** Extra keep-out distance local to this obstacle. */
  clearance?: number;
  id?: string;
}

export interface PolygonSynthesisObstacle {
  kind: "polygon";
  points: readonly Vec2[];
  /** Extra keep-out distance local to this obstacle. */
  clearance?: number;
  id?: string;
}

export type SynthesisObstacle = CircleSynthesisObstacle | PolygonSynthesisObstacle;

export interface SynthesisCancellationSignal {
  readonly aborted: boolean;
  readonly reason?: unknown;
}

export interface TopologySynthesisProgress {
  stage: "four-bar-search" | "slider-search" | "verification" | "complete";
  completed: number;
  total: number;
  fraction: number;
  generation?: number;
  topology?: TopologyFamily;
  bestNormalizedPathError?: number;
}

export interface TopologyPathSynthesisOptions {
  /** Families to include. Aliases such as "watt-1" and "eight-bar" are accepted. */
  topologies?: readonly (TopologyFamily | string)[];
  /** Total ranked results. At least one result is retained for every requested family. */
  resultCount?: number;
  /** Evolutionary generations; `iterations` is an equivalent convenience alias. */
  generations?: number;
  iterations?: number;
  population?: number;
  sampleCount?: number;
  seed?: number;
  /** Optional weights parallel to the supplied input points. They multiply inline weights. */
  pointWeights?: readonly number[];
  /** Optional weights parallel to the source path segments. */
  segmentWeights?: readonly number[];
  emphasizedSegments?: readonly PathSegmentSelector[];
  deemphasizedSegments?: readonly PathSegmentSelector[];
  emphasisMultiplier?: number;
  deemphasisMultiplier?: number;
  obstacles?: readonly SynthesisObstacle[];
  /** Desired distance from obstacle boundaries, in document units. */
  minimumClearance?: number;
  /** Penalty applied when a candidate violates minimumClearance. */
  clearanceWeight?: number;
  /** Small reward for additional clearance after satisfying the requirement. */
  clearanceReward?: number;
  /** Greedy path-space diversity reward used while selecting ranked candidates. */
  diversityWeight?: number;
  /** Samples per input revolution used to verify every returned document. */
  verificationSamples?: number;
  verificationTolerance?: number;
  minimumConvergenceRatio?: number;
  signal?: SynthesisCancellationSignal;
  /** Returning false cancels synchronous search, useful for UI progress dialogs. */
  onProgress?: (progress: TopologySynthesisProgress) => void | boolean;
}

export interface SynthesisConvergenceReport {
  converged: boolean;
  convergedFrames: number;
  totalFrames: number;
  ratio: number;
  maxResidual: number;
}

export interface TopologyPathSynthesisResult {
  rank: number;
  topology: TopologyFamily;
  document: MechanismDocument;
  /** Weighted RMS precision-point error divided by the target bounding-box scale. */
  normalizedPathError: number;
  /** Compatibility alias for consumers already displaying a normalized error field. */
  normalizedError: number;
  /** Minimum signed distance from the moving mechanism to all keep-out boundaries. */
  clearance: number;
  normalizedClearance: number;
  objective: number;
  branch: "open" | "crossed";
  circuit: "counterclockwise" | "clockwise";
  convergence: SynthesisConvergenceReport;
  converged: boolean;
  generatedPath: Vec2[];
}

export class TopologySynthesisCancelledError extends Error {
  readonly reason: unknown;

  constructor(reason?: unknown) {
    super("Topology path synthesis was cancelled.");
    this.name = "TopologySynthesisCancelledError";
    this.reason = reason;
  }
}

interface TargetSample {
  point: Vec2;
  weight: number;
  sourceSegment: number;
}

interface MechanismSample {
  b: Vec2;
  c: Vec2;
  p: Vec2;
  segments: readonly [Vec2, Vec2][];
}

interface CandidateMetrics {
  path: Vec2[];
  samples: MechanismSample[];
  normalizedPathError: number;
  clearance: number;
  objective: number;
}

interface FourBarParameters {
  kind: "four-bar";
  a: Vec2;
  d: Vec2;
  crank: number;
  coupler: number;
  rocker: number;
  couplerPoint: Vec2;
  phase: number;
  branch: 1 | -1;
  circuit: 1 | -1;
}

interface SliderParameters {
  kind: "slider";
  a: Vec2;
  railOrigin: Vec2;
  railAxis: Vec2;
  crank: number;
  rod: number;
  couplerPoint: Vec2;
  phase: number;
  branch: 1 | -1;
  circuit: 1 | -1;
}

type CandidateParameters = FourBarParameters | SliderParameters;
type EvaluatedCandidate = CandidateParameters & CandidateMetrics;

interface SearchContext {
  target: TargetSample[];
  center: Vec2;
  scaleValue: number;
  obstacles: readonly SynthesisObstacle[];
  minimumClearance: number;
  clearanceWeight: number;
  clearanceReward: number;
}

const TAU = Math.PI * 2;
const SYNTHESIS_TIMESTAMP = "2026-08-23T00:00:00.000Z";

function finiteNonNegative(value: number, label: string): number {
  if (!Number.isFinite(value) || value < 0) throw new Error(`${label} must be a finite non-negative number.`);
  return value;
}

function integerOption(value: number | undefined, fallback: number, minimum: number, label: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value)) throw new Error(`${label} must be finite.`);
  return Math.max(minimum, Math.trunc(value));
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function normalRandom(random: () => number): number {
  return (random() + random() + random() + random() - 2) * 0.75;
}

function parseTargetPoint(value: TopologyTargetPoint, index: number): { point: Vec2; weight: number } {
  let point: Vec2;
  let weight: number | undefined;
  if ("position" in value) {
    point = value.position;
    weight = value.weight;
  } else if ("point" in value) {
    point = value.point;
    weight = value.weight;
  } else {
    point = value;
    weight = value.weight;
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) {
    throw new Error(`Target point ${index} must have finite x and y coordinates.`);
  }
  return { point: { x: point.x, y: point.y }, weight: finiteNonNegative(weight ?? 1, `Target point ${index} weight`) };
}

function wrapIndex(index: number, count: number): number {
  return ((Math.trunc(index) % count) + count) % count;
}

function selectionContains(selection: PathSegmentSelector, index: number, count: number): boolean {
  if (typeof selection === "number") return wrapIndex(selection, count) === index;
  const start = wrapIndex(selection.startIndex, count);
  const end = wrapIndex(selection.endIndex ?? selection.startIndex, count);
  if (start <= end) return index >= start && index <= end;
  return index >= start || index <= end;
}

function selectionWeight(selection: PathSegmentSelector, fallback: number): number {
  return typeof selection === "number" ? fallback : selection.weight ?? fallback;
}

function buildTargetSamples(
  input: readonly TopologyTargetPoint[],
  sampleCount: number,
  options: TopologyPathSynthesisOptions,
): TargetSample[] {
  if (input.length < 6) throw new Error("Topology path synthesis needs at least six target points.");
  if (options.pointWeights && options.pointWeights.length !== input.length) {
    throw new Error("pointWeights must have exactly one entry for every target point.");
  }
  if (options.segmentWeights && options.segmentWeights.length !== input.length) {
    throw new Error("segmentWeights must have exactly one entry for every closed-path segment.");
  }
  const points = input.map(parseTargetPoint).map((entry, index) => ({
    point: entry.point,
    weight: entry.weight * finiteNonNegative(options.pointWeights?.[index] ?? 1, `pointWeights[${index}]`),
  }));
  const segmentWeights = points.map((_, index) => finiteNonNegative(options.segmentWeights?.[index] ?? 1, `segmentWeights[${index}]`));
  const emphasis = finiteNonNegative(options.emphasisMultiplier ?? 4, "emphasisMultiplier");
  const deemphasis = finiteNonNegative(options.deemphasisMultiplier ?? 0.25, "deemphasisMultiplier");
  for (const [label, selections] of [
    ["emphasizedSegments", options.emphasizedSegments ?? []],
    ["deemphasizedSegments", options.deemphasizedSegments ?? []],
  ] as const) {
    for (const selection of selections) {
      const start = typeof selection === "number" ? selection : selection.startIndex;
      const end = typeof selection === "number" ? selection : selection.endIndex ?? selection.startIndex;
      if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error(`${label} indices must be finite.`);
      if (typeof selection !== "number" && selection.weight !== undefined) finiteNonNegative(selection.weight, `${label} weight`);
    }
  }
  for (let index = 0; index < segmentWeights.length; index += 1) {
    for (const selection of options.emphasizedSegments ?? []) {
      if (selectionContains(selection, index, segmentWeights.length)) {
        segmentWeights[index] = segmentWeights[index]! * finiteNonNegative(selectionWeight(selection, emphasis), "emphasized segment weight");
      }
    }
    for (const selection of options.deemphasizedSegments ?? []) {
      if (selectionContains(selection, index, segmentWeights.length)) {
        segmentWeights[index] = segmentWeights[index]! * finiteNonNegative(selectionWeight(selection, deemphasis), "de-emphasized segment weight");
      }
    }
  }

  const cumulative = [0];
  for (let index = 0; index < points.length; index += 1) {
    const next = (index + 1) % points.length;
    cumulative.push(cumulative[index]! + distance(points[index]!.point, points[next]!.point));
  }
  const total = cumulative[cumulative.length - 1] ?? 0;
  if (total < 1e-9) throw new Error("Target path must contain at least two distinct points.");

  const result: TargetSample[] = [];
  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
    const targetLength = (sampleIndex / sampleCount) * total;
    let segment = 0;
    while (segment + 1 < cumulative.length && cumulative[segment + 1]! < targetLength) segment += 1;
    segment = Math.min(segment, points.length - 1);
    const start = points[segment]!;
    const end = points[(segment + 1) % points.length]!;
    const startLength = cumulative[segment]!;
    const segmentLength = Math.max(1e-12, cumulative[segment + 1]! - startLength);
    const t = (targetLength - startLength) / segmentLength;
    const point = add(start.point, scale(sub(end.point, start.point), t));
    const pointWeight = start.weight + (end.weight - start.weight) * t;
    result.push({ point, weight: pointWeight * segmentWeights[segment]!, sourceSegment: segment });
  }
  if (result.every((sample) => sample.weight <= 0)) throw new Error("At least one resampled target weight must be positive.");
  return result;
}

function normalizeTopology(value: TopologyFamily | string): TopologyFamily {
  const key = value.trim().toLowerCase().replace(/[ _]+/g, "-").replace(/-+/g, "-");
  const aliases: Record<string, TopologyFamily> = {
    rrrr: "RRRR",
    rrrp: "RRRP",
    rrpr: "RRPR",
    "watt-i": "Watt I",
    "watt-1": "Watt I",
    watti: "Watt I",
    "watt-ii": "Watt II",
    "watt-2": "Watt II",
    wattii: "Watt II",
    "stephenson-i": "Stephenson I",
    "stephenson-1": "Stephenson I",
    stephensoni: "Stephenson I",
    "stephenson-ii": "Stephenson II",
    "stephenson-2": "Stephenson II",
    stephensonii: "Stephenson II",
    "stephenson-iii": "Stephenson III",
    "stephenson-3": "Stephenson III",
    stephensoniii: "Stephenson III",
    "generic-eight-bar": "Generic eight-bar",
    "eight-bar": "Generic eight-bar",
    "8-bar": "Generic eight-bar",
    eightbar: "Generic eight-bar",
  };
  const result = aliases[key];
  if (!result) throw new Error(`Unsupported topology family: ${value}.`);
  return result;
}

function validateObstacles(obstacles: readonly SynthesisObstacle[]): void {
  for (const [index, obstacle] of obstacles.entries()) {
    finiteNonNegative(obstacle.clearance ?? 0, `Obstacle ${index} clearance`);
    if (obstacle.kind === "circle") {
      if (!Number.isFinite(obstacle.center.x) || !Number.isFinite(obstacle.center.y)) {
        throw new Error(`Circle obstacle ${index} needs a finite center.`);
      }
      if (!Number.isFinite(obstacle.radius) || obstacle.radius <= 0) {
        throw new Error(`Circle obstacle ${index} radius must be positive.`);
      }
    } else {
      if (obstacle.points.length < 3) throw new Error(`Polygon obstacle ${index} needs at least three points.`);
      if (obstacle.points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
        throw new Error(`Polygon obstacle ${index} needs finite points.`);
      }
      let doubledArea = 0;
      for (let pointIndex = 0; pointIndex < obstacle.points.length; pointIndex += 1) {
        doubledArea += cross(obstacle.points[pointIndex]!, obstacle.points[(pointIndex + 1) % obstacle.points.length]!);
      }
      if (Math.abs(doubledArea) < 1e-9) throw new Error(`Polygon obstacle ${index} must enclose a non-zero area.`);
    }
  }
}

function pointSegmentDistance(point: Vec2, a: Vec2, b: Vec2): number {
  const delta = sub(b, a);
  const denominator = dot(delta, delta);
  if (denominator < 1e-18) return distance(point, a);
  const t = Math.max(0, Math.min(1, dot(sub(point, a), delta) / denominator));
  return distance(point, add(a, scale(delta, t)));
}

function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index]!;
    const b = polygon[previous]!;
    if ((a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function pointObstacleClearance(point: Vec2, obstacle: SynthesisObstacle): number {
  if (obstacle.kind === "circle") return distance(point, obstacle.center) - obstacle.radius - (obstacle.clearance ?? 0);
  let edgeDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < obstacle.points.length; index += 1) {
    edgeDistance = Math.min(edgeDistance, pointSegmentDistance(point, obstacle.points[index]!, obstacle.points[(index + 1) % obstacle.points.length]!));
  }
  const signed = pointInPolygon(point, obstacle.points) ? -edgeDistance : edgeDistance;
  return signed - (obstacle.clearance ?? 0);
}

function movingClearance(samples: readonly MechanismSample[], obstacles: readonly SynthesisObstacle[]): number {
  if (obstacles.length === 0) return Number.POSITIVE_INFINITY;
  let result = Number.POSITIVE_INFINITY;
  for (const sample of samples) {
    for (const obstacle of obstacles) {
      for (const point of [sample.b, sample.c, sample.p]) {
        result = Math.min(result, pointObstacleClearance(point, obstacle));
      }
      // Sampling along the bodies catches both endpoint containment and links
      // crossing a keep-out region while remaining inexpensive during search.
      for (const [start, end] of sample.segments) {
        for (let step = 0; step <= 6; step += 1) {
          const point = add(start, scale(sub(end, start), step / 6));
          result = Math.min(result, pointObstacleClearance(point, obstacle));
        }
      }
    }
  }
  return result;
}

function weightedPathError(path: readonly Vec2[], target: readonly TargetSample[], scaleValue: number): number {
  let squared = 0;
  let weight = 0;
  for (let index = 0; index < target.length; index += 1) {
    const sampleWeight = target[index]!.weight;
    squared += sampleWeight * distance(path[index]!, target[index]!.point) ** 2;
    weight += sampleWeight;
  }
  return Math.sqrt(squared / Math.max(1e-12, weight)) / Math.max(1e-12, scaleValue);
}

function scoredObjective(normalizedPathError: number, clearance: number, context: SearchContext): number {
  let objective = normalizedPathError;
  if (context.obstacles.length > 0) {
    const violation = Math.max(0, context.minimumClearance - clearance) / context.scaleValue;
    const safeClearance = Math.max(0, clearance - context.minimumClearance) / context.scaleValue;
    objective += context.clearanceWeight * violation * violation;
    objective -= context.clearanceReward * Math.min(1, safeClearance);
  }
  return objective;
}

function metricsFor(samples: MechanismSample[], context: SearchContext): CandidateMetrics {
  const path = samples.map((sample) => sample.p);
  const normalizedPathError = weightedPathError(path, context.target, context.scaleValue);
  const clearance = movingClearance(samples, context.obstacles);
  const objective = scoredObjective(normalizedPathError, clearance, context);
  return { path, samples, normalizedPathError, clearance, objective };
}

function verifiedDocumentClearance(
  document: MechanismDocument,
  frames: readonly { positions: Record<string, Vec2> }[],
  obstacles: readonly SynthesisObstacle[],
): number {
  if (obstacles.length === 0) return Number.POSITIVE_INFINITY;
  let result = Number.POSITIVE_INFINITY;
  for (const frame of frames) {
    for (const obstacle of obstacles) {
      for (const joint of document.joints) {
        const point = frame.positions[joint.id];
        if (point) result = Math.min(result, pointObstacleClearance(point, obstacle));
      }
      for (const link of document.links) {
        for (let leftIndex = 0; leftIndex < link.jointIds.length; leftIndex += 1) {
          for (let rightIndex = leftIndex + 1; rightIndex < link.jointIds.length; rightIndex += 1) {
            const start = frame.positions[link.jointIds[leftIndex]!];
            const end = frame.positions[link.jointIds[rightIndex]!];
            if (!start || !end) continue;
            for (let step = 0; step <= 8; step += 1) {
              result = Math.min(result, pointObstacleClearance(add(start, scale(sub(end, start), step / 8)), obstacle));
            }
          }
        }
      }
    }
  }
  return result;
}

function evaluateFourBar(parameters: FourBarParameters, context: SearchContext): EvaluatedCandidate | null {
  const samples: MechanismSample[] = [];
  let previousC: Vec2 | undefined;
  for (let index = 0; index < context.target.length; index += 1) {
    const theta = parameters.phase + parameters.circuit * (index / context.target.length) * TAU;
    const b = add(parameters.a, { x: parameters.crank * Math.cos(theta), y: parameters.crank * Math.sin(theta) });
    const intersections = circleIntersections(b, parameters.coupler, parameters.d, parameters.rocker);
    if (!intersections) return null;
    let c: Vec2;
    if (previousC) {
      c = distance(previousC, intersections[0]) <= distance(previousC, intersections[1]) ? intersections[0] : intersections[1];
    } else {
      c = parameters.branch === 1 ? intersections[0] : intersections[1];
    }
    const angle = Math.atan2(c.y - b.y, c.x - b.x);
    const p = add(b, rotate(parameters.couplerPoint, angle));
    samples.push({ b, c, p, segments: [[parameters.a, b], [b, c], [c, parameters.d]] });
    previousC = c;
  }
  return { ...parameters, ...metricsFor(samples, context) };
}

function sliderPoint(parameters: SliderParameters, theta: number): { b: Vec2; c: Vec2; p: Vec2 } | null {
  const b = add(parameters.a, { x: parameters.crank * Math.cos(theta), y: parameters.crank * Math.sin(theta) });
  const axis = normalize(parameters.railAxis);
  const relative = sub(b, parameters.railOrigin);
  const along = dot(relative, axis);
  const perpendicular = cross(axis, relative);
  const extensionSquared = parameters.rod * parameters.rod - perpendicular * perpendicular;
  if (extensionSquared < -1e-8) return null;
  const extension = Math.sqrt(Math.max(0, extensionSquared));
  const c = add(parameters.railOrigin, scale(axis, along + parameters.branch * extension));
  const angle = Math.atan2(c.y - b.y, c.x - b.x);
  return { b, c, p: add(b, rotate(parameters.couplerPoint, angle)) };
}

function evaluateSlider(parameters: SliderParameters, context: SearchContext): EvaluatedCandidate | null {
  const samples: MechanismSample[] = [];
  for (let index = 0; index < context.target.length; index += 1) {
    const theta = parameters.phase + parameters.circuit * (index / context.target.length) * TAU;
    const point = sliderPoint(parameters, theta);
    if (!point) return null;
    samples.push({ ...point, segments: [[parameters.a, point.b], [point.b, point.c]] });
  }
  return { ...parameters, ...metricsFor(samples, context) };
}

function randomFourBar(random: () => number, context: SearchContext): FourBarParameters {
  const groundLength = context.scaleValue * (0.7 + random() * 1.35);
  const groundAngle = random() * TAU;
  const groundCenter = add(context.center, {
    x: (random() - 0.5) * context.scaleValue * 1.8,
    y: (random() - 0.5) * context.scaleValue * 1.8,
  });
  const groundVector = { x: groundLength * Math.cos(groundAngle), y: groundLength * Math.sin(groundAngle) };
  const a = add(groundCenter, scale(groundVector, -0.5));
  const d = add(groundCenter, scale(groundVector, 0.5));
  const crank = groundLength * (0.1 + random() * 0.28);
  const base = (groundLength + crank) * (0.57 + random() * 0.18);
  const maximumDifference = Math.max(context.scaleValue * 0.03, (groundLength - crank) * 0.55);
  const difference = (random() - 0.5) * maximumDifference;
  return {
    kind: "four-bar",
    a,
    d,
    crank,
    coupler: Math.max(context.scaleValue * 0.08, base + difference / 2),
    rocker: Math.max(context.scaleValue * 0.08, base - difference / 2),
    couplerPoint: {
      x: context.scaleValue * (-0.45 + random() * 1.9),
      y: context.scaleValue * (-0.95 + random() * 1.9),
    },
    phase: random() * TAU,
    branch: random() < 0.5 ? -1 : 1,
    circuit: random() < 0.5 ? -1 : 1,
  };
}

function mutateFourBar(parent: FourBarParameters, random: () => number, context: SearchContext, amount: number): FourBarParameters {
  const jitter = (factor = 1): number => normalRandom(random) * context.scaleValue * amount * factor;
  return {
    kind: "four-bar",
    a: { x: parent.a.x + jitter(), y: parent.a.y + jitter() },
    d: { x: parent.d.x + jitter(), y: parent.d.y + jitter() },
    crank: Math.max(context.scaleValue * 0.04, parent.crank + jitter(0.55)),
    coupler: Math.max(context.scaleValue * 0.08, parent.coupler + jitter(0.8)),
    rocker: Math.max(context.scaleValue * 0.08, parent.rocker + jitter(0.8)),
    couplerPoint: { x: parent.couplerPoint.x + jitter(), y: parent.couplerPoint.y + jitter() },
    phase: parent.phase + normalRandom(random) * amount * Math.PI,
    branch: random() < amount * 0.12 ? (parent.branch === 1 ? -1 : 1) : parent.branch,
    circuit: random() < amount * 0.08 ? (parent.circuit === 1 ? -1 : 1) : parent.circuit,
  };
}

function randomSlider(random: () => number, context: SearchContext): SliderParameters {
  const railAngle = random() * TAU;
  const railAxis = { x: Math.cos(railAngle), y: Math.sin(railAngle) };
  const a = add(context.center, {
    x: (random() - 0.5) * context.scaleValue * 1.9,
    y: (random() - 0.5) * context.scaleValue * 1.9,
  });
  const railOrigin = add(context.center, {
    x: (random() - 0.5) * context.scaleValue * 1.9,
    y: (random() - 0.5) * context.scaleValue * 1.9,
  });
  const crank = context.scaleValue * (0.12 + random() * 0.48);
  const offset = Math.abs(cross(railAxis, sub(a, railOrigin)));
  return {
    kind: "slider",
    a,
    railOrigin,
    railAxis,
    crank,
    rod: offset + crank + context.scaleValue * (0.2 + random() * 0.9),
    couplerPoint: {
      x: context.scaleValue * (-0.35 + random() * 1.7),
      y: context.scaleValue * (-0.85 + random() * 1.7),
    },
    phase: random() * TAU,
    branch: random() < 0.5 ? -1 : 1,
    circuit: random() < 0.5 ? -1 : 1,
  };
}

function mutateSlider(parent: SliderParameters, random: () => number, context: SearchContext, amount: number): SliderParameters {
  const jitter = (factor = 1): number => normalRandom(random) * context.scaleValue * amount * factor;
  const railAngle = Math.atan2(parent.railAxis.y, parent.railAxis.x) + normalRandom(random) * amount;
  return {
    kind: "slider",
    a: { x: parent.a.x + jitter(), y: parent.a.y + jitter() },
    railOrigin: { x: parent.railOrigin.x + jitter(), y: parent.railOrigin.y + jitter() },
    railAxis: { x: Math.cos(railAngle), y: Math.sin(railAngle) },
    crank: Math.max(context.scaleValue * 0.04, parent.crank + jitter(0.5)),
    rod: Math.max(context.scaleValue * 0.08, parent.rod + jitter(0.75)),
    couplerPoint: { x: parent.couplerPoint.x + jitter(), y: parent.couplerPoint.y + jitter() },
    phase: parent.phase + normalRandom(random) * amount * Math.PI,
    branch: random() < amount * 0.12 ? (parent.branch === 1 ? -1 : 1) : parent.branch,
    circuit: random() < amount * 0.08 ? (parent.circuit === 1 ? -1 : 1) : parent.circuit,
  };
}

function throwIfCancelled(options: TopologyPathSynthesisOptions): void {
  if (options.signal?.aborted) throw new TopologySynthesisCancelledError(options.signal.reason);
}

function reportProgress(options: TopologyPathSynthesisOptions, progress: TopologySynthesisProgress): void {
  throwIfCancelled(options);
  if (options.onProgress?.(progress) === false) throw new TopologySynthesisCancelledError("Progress callback returned false.");
}

function searchCandidates(
  kind: "four-bar" | "slider",
  context: SearchContext,
  population: number,
  generations: number,
  seed: number,
  options: TopologyPathSynthesisOptions,
  progressOffset: number,
  progressTotal: number,
): EvaluatedCandidate[] {
  const random = seededRandom(seed);
  const evaluate = (parameters: CandidateParameters): EvaluatedCandidate | null =>
    parameters.kind === "four-bar" ? evaluateFourBar(parameters, context) : evaluateSlider(parameters, context);
  const create = (): CandidateParameters => kind === "four-bar" ? randomFourBar(random, context) : randomSlider(random, context);
  const mutate = (parent: EvaluatedCandidate, amount: number): CandidateParameters =>
    parent.kind === "four-bar" ? mutateFourBar(parent, random, context, amount) : mutateSlider(parent, random, context, amount);
  let elite: EvaluatedCandidate[] = [];
  const archive: EvaluatedCandidate[] = [];
  for (let generation = 0; generation < generations; generation += 1) {
    throwIfCancelled(options);
    const candidates: EvaluatedCandidate[] = generation === 0 ? [] : [...elite];
    const amount = 0.42 * (1 - generation / Math.max(1, generations)) + 0.035;
    let attempts = 0;
    while (candidates.length < population && attempts < population * 24) {
      attempts += 1;
      const parameters = elite.length > 0 && random() < 0.84
        ? mutate(elite[Math.floor(random() * elite.length)]!, amount)
        : create();
      const candidate = evaluate(parameters);
      if (candidate && Number.isFinite(candidate.objective)) candidates.push(candidate);
    }
    if (candidates.length === 0) throw new Error(`No feasible ${kind} candidates were found.`);
    candidates.sort((left, right) => left.objective - right.objective);
    elite = candidates.slice(0, Math.max(6, Math.min(candidates.length, Math.ceil(population * 0.12))));
    archive.push(...candidates.slice(0, Math.max(10, Math.ceil(population * 0.25))));
    reportProgress(options, {
      stage: kind === "four-bar" ? "four-bar-search" : "slider-search",
      completed: progressOffset + generation + 1,
      total: progressTotal,
      fraction: (progressOffset + generation + 1) / progressTotal,
      generation: generation + 1,
      bestNormalizedPathError: elite[0]!.normalizedPathError,
    });
  }
  archive.sort((left, right) => left.objective - right.objective);
  return archive;
}

function pathDiversity(left: EvaluatedCandidate, right: EvaluatedCandidate, scaleValue: number): number {
  let squared = 0;
  for (let index = 0; index < left.path.length; index += 1) squared += distance(left.path[index]!, right.path[index]!) ** 2;
  let result = Math.sqrt(squared / left.path.length) / scaleValue;
  if (left.branch !== right.branch) result += 0.08;
  if (left.circuit !== right.circuit) result += 0.08;
  return result;
}

function selectDiverse(
  candidates: readonly EvaluatedCandidate[],
  count: number,
  scaleValue: number,
  diversityWeight: number,
): EvaluatedCandidate[] {
  if (candidates.length === 0) return [];
  const seen = new Set<string>();
  const unique = candidates.filter((candidate) => {
    const signature = `${candidate.kind}:${candidate.branch}:${candidate.circuit}:${candidate.path
      .slice(0, 5)
      .map((point) => `${point.x.toFixed(8)},${point.y.toFixed(8)}`)
      .join(";")}`;
    if (seen.has(signature)) return false;
    seen.add(signature);
    return true;
  });
  const selected: EvaluatedCandidate[] = [unique[0]!];
  const available = unique.slice(1, Math.max(count * 20, 80));
  while (selected.length < count && available.length > 0) {
    let bestIndex = 0;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let index = 0; index < available.length; index += 1) {
      const candidate = available[index]!;
      const diversity = Math.min(...selected.map((chosen) => pathDiversity(candidate, chosen, scaleValue)));
      const selectionScore = candidate.objective - diversityWeight * Math.min(diversity, 1);
      if (selectionScore < bestScore) {
        bestScore = selectionScore;
        bestIndex = index;
      }
    }
    selected.push(available.splice(bestIndex, 1)[0]!);
  }
  while (selected.length < count) selected.push(unique[selected.length % unique.length]!);
  return selected;
}

function freshDocument(id: string, name: string, description: string): MechanismDocument {
  const document = crankRockerExample();
  document.id = id;
  document.name = name;
  document.description = description;
  document.shapes = [];
  document.geometry = [];
  document.images = [];
  document.createdAt = SYNTHESIS_TIMESTAMP;
  document.updatedAt = SYNTHESIS_TIMESTAMP;
  return document;
}

function fourBarDocument(candidate: EvaluatedCandidate & FourBarParameters): MechanismDocument {
  const initial = candidate.samples[0]!;
  const document = freshDocument("topology-candidate", "Topology path candidate", "Unranked topology synthesis candidate.");
  document.joints = [
    { id: "a", name: "Ground A", position: candidate.a, kind: "revolute", grounded: true },
    { id: "b", name: "Crank pin B", position: initial.b, kind: "revolute", grounded: false },
    { id: "c", name: "Rocker pin C", position: initial.c, kind: "revolute", grounded: false },
    { id: "d", name: "Ground D", position: candidate.d, kind: "revolute", grounded: true },
    { id: "p", name: "Synthesized coupler point", position: initial.p, kind: "revolute", grounded: false },
  ];
  document.links = [
    { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
    { id: "crank", name: "Input crank", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 18 },
    { id: "coupler", name: "Coupler", jointIds: ["b", "c", "p"], kind: "rigid", color: "#38bdf8", thickness: 20 },
    { id: "rocker", name: "Output rocker", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 18 },
  ];
  document.actuators = [{
    id: "motor",
    name: "Synthesized input",
    type: "rotary",
    pivotJointId: "a",
    drivenJointId: "b",
    rpm: candidate.circuit * 60,
    phaseDeg: 0,
  }];
  document.traceJointIds = ["p"];
  return document;
}

function sliderDocument(candidate: EvaluatedCandidate & SliderParameters, topology: "RRRP" | "RRPR"): MechanismDocument {
  const initial = candidate.samples[0]!;
  const axis = normalize(candidate.railAxis);
  // Give the explicit ground link a second fixed point along the rail; the
  // prismatic carrier itself remains the engine's native implicit slider body.
  const railAnchor = add(candidate.railOrigin, scale(axis, candidate.rod * 0.3));
  const document = freshDocument("topology-candidate", "Topology path candidate", "Unranked topology synthesis candidate.");
  document.joints = [
    { id: "a", name: topology === "RRRP" ? "Ground revolute A" : "Ground revolute D", position: candidate.a, kind: "revolute", grounded: true },
    { id: "b", name: "Crank pin", position: initial.b, kind: "revolute", grounded: false },
    {
      id: "c",
      name: topology === "RRRP" ? "Terminal prismatic carrier" : "Intermediate prismatic carrier",
      position: initial.c,
      kind: "prismatic",
      grounded: false,
      slider: { origin: candidate.railOrigin, axis },
    },
    { id: "d", name: "Rail ground", position: railAnchor, kind: "revolute", grounded: true },
    { id: "p", name: "Synthesized coupler point", position: initial.p, kind: "revolute", grounded: false },
  ];
  document.links = [
    { id: "ground", name: "Ground and slider guide", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
    { id: "crank", name: topology === "RRRP" ? "RR input crank" : "Ground-inverted input crank", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 18 },
    { id: "coupler", name: topology === "RRRP" ? "RP connecting rod" : "PR connecting rod", jointIds: ["b", "c", "p"], kind: "rigid", color: "#38bdf8", thickness: 20 },
  ];
  document.actuators = [{
    id: "motor",
    name: "Synthesized input",
    type: "rotary",
    pivotJointId: "a",
    drivenJointId: "b",
    rpm: candidate.circuit * 60,
    phaseDeg: 0,
  }];
  document.traceJointIds = ["p"];
  return document;
}

type AttachmentLink = "coupler" | "crank" | "rocker";

function createAttachment(
  document: MechanismDocument,
  candidate: EvaluatedCandidate & FourBarParameters,
  linkId: AttachmentLink,
  suffix: string,
  side: 1 | -1,
): { jointId: string; path: Vec2[] } {
  if (linkId === "coupler" && suffix === "1") return { jointId: "p", path: candidate.samples.map((sample) => sample.p) };
  const jointId = `q${suffix}`;
  const path = candidate.samples.map((sample) => {
    const start = linkId === "crank" ? candidate.a : linkId === "rocker" ? candidate.d : sample.b;
    const end = linkId === "crank" ? sample.b : linkId === "rocker" ? sample.c : sample.c;
    const delta = sub(end, start);
    const perpendicular = scale(normalize({ x: -delta.y, y: delta.x }), candidate.coupler * 0.18 * side);
    return add(start, add(scale(delta, 0.52), perpendicular));
  });
  document.joints.push({ id: jointId, name: `Ternary attachment ${suffix}`, position: path[0]!, kind: "revolute", grounded: false });
  const link = document.links.find((entry) => entry.id === linkId);
  if (!link) throw new Error(`Missing ${linkId} while constructing a passive dyad.`);
  link.jointIds.push(jointId);
  return { jointId, path };
}

function addPassiveDyad(
  document: MechanismDocument,
  attachment: { jointId: string; path: Vec2[] },
  context: SearchContext,
  suffix: string,
  side: 1 | -1,
): void {
  const fixedId = `f${suffix}`;
  const elbowId = `g${suffix}`;
  const fixed = add(context.center, {
    x: context.scaleValue * (1.25 + Number(suffix) * 0.18) * side,
    y: context.scaleValue * (0.7 - Number(suffix) * 0.16),
  });
  const maxReach = Math.max(...attachment.path.map((point) => distance(point, fixed)));
  const dyadLength = Math.max(context.scaleValue * 0.8, maxReach * 0.62 + context.scaleValue * 0.42);
  const initial = attachment.path[0]!;
  const elbows = circleIntersections(initial, dyadLength, fixed, dyadLength);
  const elbow = elbows?.[side === 1 ? 0 : 1] ?? add(initial, { x: 0, y: dyadLength });
  document.joints.push(
    { id: fixedId, name: `Dyad ground ${suffix}`, position: fixed, kind: "revolute", grounded: true },
    { id: elbowId, name: `Dyad elbow ${suffix}`, position: elbow, kind: "revolute", grounded: false },
  );
  const ground = document.links.find((link) => link.id === "ground");
  if (!ground) throw new Error("A synthesized dyad requires an explicit ground link.");
  ground.jointIds.push(fixedId);
  document.links.push(
    { id: `dyad-${suffix}-inner`, name: `Passive dyad ${suffix} inner`, jointIds: [attachment.jointId, elbowId], kind: "rigid", color: "#34d399", thickness: 15 },
    { id: `dyad-${suffix}-outer`, name: `Passive dyad ${suffix} outer`, jointIds: [elbowId, fixedId], kind: "rigid", color: "#f472b6", thickness: 15 },
  );
}

function topologyDocument(
  candidate: EvaluatedCandidate,
  topology: TopologyFamily,
  context: SearchContext,
): MechanismDocument {
  if (candidate.kind === "slider") {
    if (topology !== "RRRP" && topology !== "RRPR") throw new Error(`${topology} requires a four-bar search candidate.`);
    return sliderDocument(candidate, topology);
  }
  const document = fourBarDocument(candidate);
  switch (topology) {
    case "RRRR":
      break;
    case "Watt I": {
      addPassiveDyad(document, createAttachment(document, candidate, "coupler", "1", 1), context, "1", 1);
      break;
    }
    case "Watt II": {
      addPassiveDyad(document, createAttachment(document, candidate, "coupler", "2", -1), context, "1", -1);
      break;
    }
    case "Stephenson I": {
      addPassiveDyad(document, createAttachment(document, candidate, "crank", "2", 1), context, "1", 1);
      break;
    }
    case "Stephenson II": {
      addPassiveDyad(document, createAttachment(document, candidate, "rocker", "2", -1), context, "1", -1);
      break;
    }
    case "Stephenson III": {
      addPassiveDyad(document, createAttachment(document, candidate, "crank", "3", -1), context, "1", -1);
      break;
    }
    case "Generic eight-bar": {
      addPassiveDyad(document, createAttachment(document, candidate, "coupler", "1", 1), context, "1", 1);
      addPassiveDyad(document, createAttachment(document, candidate, "rocker", "2", -1), context, "2", -1);
      break;
    }
    case "RRRP":
    case "RRPR":
      throw new Error(`${topology} requires a slider search candidate.`);
  }
  return document;
}

function topologySlug(topology: TopologyFamily): string {
  return topology.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function circuitName(candidate: EvaluatedCandidate): "counterclockwise" | "clockwise" {
  return candidate.circuit === 1 ? "counterclockwise" : "clockwise";
}

function branchName(candidate: EvaluatedCandidate): "open" | "crossed" {
  return candidate.branch === 1 ? "open" : "crossed";
}

interface PendingResult {
  topology: TopologyFamily;
  candidate: EvaluatedCandidate;
  document: MechanismDocument;
  convergence: SynthesisConvergenceReport;
  clearance: number;
  objective: number;
}

/**
 * Synthesizes ranked, path-diverse mechanisms for a weighted closed target
 * path. The implementation is deterministic for a fixed seed and options.
 */
export function synthesizeTopologyPath(
  points: readonly TopologyTargetPoint[],
  options: TopologyPathSynthesisOptions = {},
): TopologyPathSynthesisResult[] {
  throwIfCancelled(options);
  const requested = (options.topologies ?? ["RRRR"]).map(normalizeTopology);
  const topologies = [...new Set(requested)];
  if (topologies.length === 0) throw new Error("Request at least one topology family.");
  if (options.seed !== undefined && !Number.isFinite(options.seed)) throw new Error("seed must be finite.");
  const seed = Math.trunc(options.seed ?? 0x51a7e5);
  const sampleCount = integerOption(options.sampleCount, 36, 12, "sampleCount");
  const target = buildTargetSamples(points, sampleCount, options);
  const targetPoints = target.map((sample) => sample.point);
  const center = centroid(targetPoints);
  const xs = targetPoints.map((point) => point.x);
  const ys = targetPoints.map((point) => point.y);
  const scaleValue = Math.max(1e-6, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const obstacles = options.obstacles ?? [];
  validateObstacles(obstacles);
  const context: SearchContext = {
    target,
    center,
    scaleValue,
    obstacles,
    minimumClearance: finiteNonNegative(options.minimumClearance ?? 0, "minimumClearance"),
    clearanceWeight: finiteNonNegative(options.clearanceWeight ?? 8, "clearanceWeight"),
    clearanceReward: finiteNonNegative(options.clearanceReward ?? 0.015, "clearanceReward"),
  };
  const generations = integerOption(options.generations ?? options.iterations, 7, 1, "generations");
  const population = integerOption(options.population, 110, 18, "population");
  const resultCount = Math.max(topologies.length, integerOption(options.resultCount, Math.max(3, topologies.length), 1, "resultCount"));
  const fourBarFamilies = topologies.filter((topology) => topology !== "RRRP" && topology !== "RRPR");
  const sliderFamilies = topologies.filter((topology) => topology === "RRRP" || topology === "RRPR");
  const searchStages = generations * Number(fourBarFamilies.length > 0) + generations * Number(sliderFamilies.length > 0);
  const verificationStages = resultCount;
  const progressTotal = Math.max(1, searchStages + verificationStages);
  let progressOffset = 0;
  let fourBarArchive: EvaluatedCandidate[] = [];
  let sliderArchive: EvaluatedCandidate[] = [];
  if (fourBarFamilies.length > 0) {
    fourBarArchive = searchCandidates("four-bar", context, population, generations, seed ^ 0x97a43c21, options, progressOffset, progressTotal);
    progressOffset += generations;
  }
  if (sliderFamilies.length > 0) {
    sliderArchive = searchCandidates("slider", context, population, generations, seed ^ 0x2bd17f4a, options, progressOffset, progressTotal);
    progressOffset += generations;
  }

  const extraCount = Math.max(0, resultCount - topologies.length);
  const familySequence = [...topologies];
  for (let index = 0; index < extraCount; index += 1) familySequence.push(topologies[index % topologies.length]!);
  const fourNeeded = familySequence.filter((topology) => topology !== "RRRP" && topology !== "RRPR").length;
  const sliderNeeded = familySequence.length - fourNeeded;
  const diversityWeight = finiteNonNegative(options.diversityWeight ?? 0.12, "diversityWeight");
  const fourCandidates = selectDiverse(fourBarArchive, Math.max(1, fourNeeded + 8), scaleValue, diversityWeight);
  const sliderCandidates = selectDiverse(sliderArchive, Math.max(1, sliderNeeded + 8), scaleValue, diversityWeight);
  const verificationSamples = integerOption(options.verificationSamples, 18, 6, "verificationSamples");
  const verificationTolerance = options.verificationTolerance ?? 0.015;
  if (!Number.isFinite(verificationTolerance) || verificationTolerance <= 0) throw new Error("verificationTolerance must be positive.");
  const minimumRatio = options.minimumConvergenceRatio ?? 1;
  if (!Number.isFinite(minimumRatio) || minimumRatio < 0 || minimumRatio > 1) {
    throw new Error("minimumConvergenceRatio must be between zero and one.");
  }

  let fourIndex = 0;
  let sliderIndex = 0;
  const pending: PendingResult[] = [];
  for (const topology of familySequence) {
    const pool = topology === "RRRP" || topology === "RRPR" ? sliderCandidates : fourCandidates;
    let cursor = topology === "RRRP" || topology === "RRPR" ? sliderIndex : fourIndex;
    let accepted: PendingResult | undefined;
    for (let attempt = 0; attempt < pool.length; attempt += 1) {
      throwIfCancelled(options);
      const candidate = pool[(cursor + attempt) % pool.length]!;
      const document = topologyDocument(candidate, topology, context);
      const simulation = simulateMechanism(document, {
        duration: 1,
        fps: verificationSamples,
        tolerance: verificationTolerance,
        maxIterations: 280,
      });
      const totalFrames = simulation.samples.length;
      const ratio = simulation.convergedFrames / Math.max(1, totalFrames);
      const convergence: SynthesisConvergenceReport = {
        converged: ratio >= minimumRatio,
        convergedFrames: simulation.convergedFrames,
        totalFrames,
        ratio,
        maxResidual: simulation.maxResidual,
      };
      if (convergence.converged) {
        const clearance = verifiedDocumentClearance(document, simulation.samples, obstacles);
        accepted = {
          topology,
          candidate,
          document,
          convergence,
          clearance,
          objective: scoredObjective(candidate.normalizedPathError, clearance, context),
        };
        cursor += attempt + 1;
        break;
      }
    }
    if (!accepted) throw new Error(`No ${topology} candidate passed full-revolution solver verification.`);
    pending.push(accepted);
    if (topology === "RRRP" || topology === "RRPR") sliderIndex = cursor;
    else fourIndex = cursor;
    const completed = progressOffset + pending.length;
    reportProgress(options, {
      stage: "verification",
      completed,
      total: progressTotal,
      fraction: completed / progressTotal,
      topology,
      bestNormalizedPathError: accepted.candidate.normalizedPathError,
    });
  }

  pending.sort((left, right) =>
    left.objective - right.objective
      || topologies.indexOf(left.topology) - topologies.indexOf(right.topology));
  const results = pending.map((entry, index): TopologyPathSynthesisResult => {
    const rank = index + 1;
    const branch = branchName(entry.candidate);
    const circuit = circuitName(entry.candidate);
    const clearanceText = Number.isFinite(entry.clearance)
      ? `${entry.clearance.toFixed(6)} ${entry.document.units}`
      : "unbounded (no obstacles)";
    entry.document.id = `topology-synthesis-${seed >>> 0}-${topologySlug(entry.topology)}-${rank}`;
    entry.document.name = `Rank ${rank} ${entry.topology} path synthesis`;
    entry.document.description = [
      `Topology: ${entry.topology}`,
      `normalized path error: ${entry.candidate.normalizedPathError.toFixed(8)}`,
      `clearance: ${clearanceText}`,
      `convergence: ${entry.convergence.convergedFrames}/${entry.convergence.totalFrames} (${(entry.convergence.ratio * 100).toFixed(2)}%)`,
      `branch: ${branch}`,
      `circuit: ${circuit}`,
      `rank: ${rank}`,
    ].join("; ");
    return {
      rank,
      topology: entry.topology,
      document: entry.document,
      normalizedPathError: entry.candidate.normalizedPathError,
      normalizedError: entry.candidate.normalizedPathError,
      clearance: entry.clearance,
      normalizedClearance: entry.clearance / scaleValue,
      objective: entry.objective,
      branch,
      circuit,
      convergence: entry.convergence,
      converged: entry.convergence.converged,
      generatedPath: entry.candidate.path.map((point) => ({ ...point })),
    };
  });
  reportProgress(options, { stage: "complete", completed: progressTotal, total: progressTotal, fraction: 1 });
  return results;
}

/** Friendly aliases for UI and API consumers. */
export const synthesizeAdvancedPath = synthesizeTopologyPath;
export const synthesizePathCandidates = synthesizeTopologyPath;
