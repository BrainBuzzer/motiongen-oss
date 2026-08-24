import type { DyadSynthesisConstraint, LineConstraint, MechanismDocument, Pose, Vec2 } from "./types.js";
import { crankRockerExample } from "./examples.js";
import { add, centroid, circleIntersections, cross, degToRad, distance, normalize, rotate, scale, sub } from "./vector.js";

function transformLocal(pose: Pose, point: Vec2): Vec2 {
  return add({ x: pose.x, y: pose.y }, rotate(point, degToRad(pose.angleDeg)));
}

export function circumcenter(a: Vec2, b: Vec2, c: Vec2): Vec2 | null {
  const determinant = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y));
  if (Math.abs(determinant) < 1e-8) return null;
  const a2 = a.x * a.x + a.y * a.y;
  const b2 = b.x * b.x + b.y * b.y;
  const c2 = c.x * c.x + c.y * c.y;
  return {
    x: (a2 * (b.y - c.y) + b2 * (c.y - a.y) + c2 * (a.y - b.y)) / determinant,
    y: (a2 * (c.x - b.x) + b2 * (a.x - c.x) + c2 * (b.x - a.x)) / determinant,
  };
}

export function synthesizeThreePositionFourBar(
  poses: [Pose, Pose, Pose],
  couplerSpan = 90,
): MechanismDocument {
  const leftLocal = { x: -couplerSpan / 2, y: 0 };
  const rightLocal = { x: couplerSpan / 2, y: 0 };
  const leftPositions = poses.map((pose) => transformLocal(pose, leftLocal)) as [Vec2, Vec2, Vec2];
  const rightPositions = poses.map((pose) => transformLocal(pose, rightLocal)) as [Vec2, Vec2, Vec2];
  const groundA = circumcenter(...leftPositions);
  const groundD = circumcenter(...rightPositions);
  if (!groundA || !groundD || distance(groundA, groundD) < 1e-6) {
    throw new Error("The poses are degenerate. Move or rotate one pose so each coupler pivot follows a circular arc.");
  }
  const base = crankRockerExample();
  return {
    ...base,
    id: `synthesis-${Date.now()}`,
    name: "Three-position synthesis",
    description: "An exact RR-RR four-bar dyad construction for three prescribed coupler poses.",
    joints: [
      { id: "a", name: "Ground A", position: groundA, kind: "revolute", grounded: true },
      { id: "b", name: "Moving pivot B", position: leftPositions[0], kind: "revolute", grounded: false },
      { id: "c", name: "Moving pivot C", position: rightPositions[0], kind: "revolute", grounded: false },
      { id: "d", name: "Ground D", position: groundD, kind: "revolute", grounded: true },
      { id: "p", name: "Coupler origin", position: { x: poses[0].x, y: poses[0].y }, kind: "revolute", grounded: false },
    ],
    links: [
      { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
      { id: "input", name: "Input dyad", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 20 },
      { id: "coupler", name: "Coupler", jointIds: ["b", "c", "p"], kind: "rigid", color: "#60a5fa", thickness: 24 },
      { id: "output", name: "Output dyad", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 20 },
    ],
    actuators: [{ id: "motor", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 5, phaseDeg: 0 }],
    traceJointIds: ["p"],
    updatedAt: new Date().toISOString(),
  };
}

interface CircleFit {
  center: Vec2;
  radius: number;
  error: number;
}

export interface MotionSynthesisOptions {
  couplerSpan?: number;
  left?: DyadSynthesisConstraint;
  right?: DyadSynthesisConstraint;
  seed?: number;
  iterations?: number;
}

export interface MotionSynthesisResult {
  document: MechanismDocument;
  normalizedError: number;
  leftError: number;
  rightError: number;
}

function solveLinear3(matrix: number[][], vector: number[]): [number, number, number] | null {
  const rows = matrix.map((row, index) => [...row, vector[index] ?? 0]);
  for (let column = 0; column < 3; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < 3; row += 1) {
      if (Math.abs(rows[row]?.[column] ?? 0) > Math.abs(rows[pivot]?.[column] ?? 0)) pivot = row;
    }
    if (Math.abs(rows[pivot]?.[column] ?? 0) < 1e-10) return null;
    [rows[column], rows[pivot]] = [rows[pivot]!, rows[column]!];
    const divisor = rows[column]?.[column] ?? 1;
    for (let index = column; index < 4; index += 1) rows[column]![index] = (rows[column]![index] ?? 0) / divisor;
    for (let row = 0; row < 3; row += 1) {
      if (row === column) continue;
      const multiplier = rows[row]?.[column] ?? 0;
      for (let index = column; index < 4; index += 1) {
        rows[row]![index] = (rows[row]![index] ?? 0) - multiplier * (rows[column]![index] ?? 0);
      }
    }
  }
  return [rows[0]?.[3] ?? 0, rows[1]?.[3] ?? 0, rows[2]?.[3] ?? 0];
}

function fitCircle(points: Vec2[], fixedCenter?: Vec2): CircleFit | null {
  if (points.length < 2) return null;
  let center = fixedCenter;
  if (!center) {
    const normal = Array.from({ length: 3 }, () => [0, 0, 0]);
    const rhs = [0, 0, 0];
    for (const point of points) {
      const row = [2 * point.x, 2 * point.y, 1];
      const target = point.x * point.x + point.y * point.y;
      for (let i = 0; i < 3; i += 1) {
        rhs[i] = (rhs[i] ?? 0) + (row[i] ?? 0) * target;
        for (let j = 0; j < 3; j += 1) normal[i]![j] = (normal[i]![j] ?? 0) + (row[i] ?? 0) * (row[j] ?? 0);
      }
    }
    const solution = solveLinear3(normal, rhs);
    if (!solution) return null;
    center = { x: solution[0], y: solution[1] };
  }
  const distances = points.map((point) => distance(point, center!));
  const radius = distances.reduce((sum, value) => sum + value, 0) / distances.length;
  const error = Math.sqrt(distances.reduce((sum, value) => sum + (value - radius) ** 2, 0) / distances.length);
  return { center, radius, error };
}

function lineDistance(point: Vec2, line: LineConstraint): number {
  const direction = normalize(line.direction);
  return Math.abs(cross(sub(point, line.point), direction));
}

function projectToLine(point: Vec2, line: LineConstraint): Vec2 {
  const direction = normalize(line.direction);
  const offset = sub(point, line.point);
  return add(line.point, scale(direction, offset.x * direction.x + offset.y * direction.y));
}

interface DyadFit extends CircleFit {
  movingPivot: Vec2;
  objective: number;
}

function fitDyad(
  poses: Pose[],
  initial: Vec2,
  constraint: DyadSynthesisConstraint | undefined,
  random: () => number,
  scaleValue: number,
  iterations: number,
): DyadFit {
  const evaluate = (movingPivot: Vec2): DyadFit | null => {
    const constrainedMoving = constraint?.movingPivot
      ? constraint.movingPivot
      : constraint?.movingPivotLine
        ? projectToLine(movingPivot, constraint.movingPivotLine)
        : movingPivot;
    const positions = poses.map((pose) => transformLocal(pose, constrainedMoving));
    const fit = fitCircle(positions, constraint?.fixedPivot);
    if (!fit) return null;
    let penalty = fit.error;
    if (constraint?.fixedPivotLine) penalty += lineDistance(fit.center, constraint.fixedPivotLine) * 4;
    if (constraint?.movingPivotLine) penalty += lineDistance(constrainedMoving, constraint.movingPivotLine) * 4;
    return { ...fit, movingPivot: constrainedMoving, objective: penalty };
  };

  if (constraint?.movingPivot) {
    const result = evaluate(constraint.movingPivot);
    if (!result) throw new Error("The prescribed moving pivot does not produce a valid dyad.");
    return result;
  }

  let best = evaluate(initial);
  for (let generation = 0; generation < iterations; generation += 1) {
    const spread = scaleValue * (0.75 * (1 - generation / iterations) + 0.015);
    const attempts = generation === 0 ? 320 : 110;
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const base = best?.movingPivot ?? initial;
      const candidate = generation === 0
        ? { x: initial.x + (random() - 0.5) * scaleValue * 4, y: initial.y + (random() - 0.5) * scaleValue * 4 }
        : { x: base.x + (random() - random()) * spread, y: base.y + (random() - random()) * spread };
      const result = evaluate(candidate);
      if (result && (!best || result.objective < best.objective)) best = result;
    }
  }
  if (!best) throw new Error("No valid RR dyad could be fitted to the prescribed poses.");
  if (constraint?.fixedPivotLine) best.center = projectToLine(best.center, constraint.fixedPivotLine);
  return best;
}

export function synthesizeMotionFourBar(
  poses: Pose[],
  options: MotionSynthesisOptions = {},
): MotionSynthesisResult {
  if (poses.length < 3 || poses.length > 12) throw new Error("Motion synthesis needs between 3 and 12 poses.");
  if (poses.some((pose) => !Number.isFinite(pose.x) || !Number.isFinite(pose.y) || !Number.isFinite(pose.angleDeg))) {
    throw new Error("Every synthesis pose needs finite X, Y, and angle values.");
  }
  const span = options.couplerSpan ?? Math.max(40, Math.hypot(
    Math.max(...poses.map((pose) => pose.x)) - Math.min(...poses.map((pose) => pose.x)),
    Math.max(...poses.map((pose) => pose.y)) - Math.min(...poses.map((pose) => pose.y)),
  ));
  const random = seededRandom(options.seed ?? 402504);
  const iterations = Math.max(2, options.iterations ?? 9);
  const left = fitDyad(poses, { x: -span / 2, y: 0 }, options.left, random, span, iterations);
  const right = fitDyad(poses, { x: span / 2, y: 0 }, options.right, random, span, iterations);
  if (distance(left.center, right.center) < span * 0.02 || distance(left.movingPivot, right.movingPivot) < span * 0.02) {
    throw new Error("The fitted dyads collapse into a degenerate four-bar. Add a pivot or line constraint.");
  }
  const first = poses[0]!;
  const b = transformLocal(first, left.movingPivot);
  const c = transformLocal(first, right.movingPivot);
  const document = crankRockerExample();
  document.id = `motion-synthesis-${Date.now()}`;
  document.name = `${poses.length}-position motion synthesis`;
  document.description = `RR-RR four-bar fitted to ${poses.length} prescribed coupler poses.`;
  document.joints = [
    { id: "a", name: "Ground A", position: left.center, kind: "revolute", grounded: true },
    { id: "b", name: "Moving pivot B", position: b, kind: "revolute", grounded: false },
    { id: "c", name: "Moving pivot C", position: c, kind: "revolute", grounded: false },
    { id: "d", name: "Ground D", position: right.center, kind: "revolute", grounded: true },
    { id: "p", name: "Coupler origin", position: { x: first.x, y: first.y }, kind: "revolute", grounded: false },
  ];
  document.links = [
    { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
    { id: "input", name: "Input dyad", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 20 },
    { id: "coupler", name: "Coupler", jointIds: ["b", "c", "p"], kind: "rigid", color: "#60a5fa", thickness: 24 },
    { id: "output", name: "Output dyad", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 20 },
  ];
  document.actuators = [{ id: "motor", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 5, phaseDeg: 0 }];
  document.traceJointIds = ["p"];
  document.updatedAt = new Date().toISOString();
  const leftError = left.error / Math.max(1e-9, span);
  const rightError = right.error / Math.max(1e-9, span);
  return { document, normalizedError: Math.hypot(leftError, rightError), leftError, rightError };
}

interface Candidate {
  a: Vec2;
  d: Vec2;
  crank: number;
  coupler: number;
  rocker: number;
  point: Vec2;
  phase: number;
  branch: 1 | -1;
  score: number;
  path: Vec2[];
}

export interface PathSynthesisOptions {
  iterations?: number;
  population?: number;
  seed?: number;
}

export interface PathSynthesisResult {
  document: MechanismDocument;
  normalizedError: number;
  generatedPath: Vec2[];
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

function resampleClosedPath(points: Vec2[], count: number): Vec2[] {
  if (points.length < 2) return points;
  const closed = [...points, points[0]!];
  const lengths = [0];
  for (let index = 1; index < closed.length; index += 1) {
    lengths.push(lengths[index - 1]! + distance(closed[index - 1]!, closed[index]!));
  }
  const total = lengths[lengths.length - 1] ?? 0;
  if (total < 1e-9) return Array.from({ length: count }, () => ({ ...points[0]! }));
  return Array.from({ length: count }, (_, sampleIndex) => {
    const target = (sampleIndex / count) * total;
    let segment = 1;
    while ((lengths[segment] ?? total) < target) segment += 1;
    const startLength = lengths[segment - 1] ?? 0;
    const endLength = lengths[segment] ?? total;
    const t = (target - startLength) / Math.max(1e-9, endLength - startLength);
    const start = closed[segment - 1]!;
    const end = closed[segment]!;
    return add(start, scale(sub(end, start), t));
  });
}

function candidatePath(candidate: Omit<Candidate, "score" | "path">, count: number): Vec2[] | null {
  const path: Vec2[] = [];
  let previousC: Vec2 | undefined;
  for (let index = 0; index < count; index += 1) {
    const theta = candidate.phase + (index / count) * Math.PI * 2;
    const b = add(candidate.a, { x: candidate.crank * Math.cos(theta), y: candidate.crank * Math.sin(theta) });
    const intersections = circleIntersections(b, candidate.coupler, candidate.d, candidate.rocker);
    if (!intersections) return null;
    let c: Vec2;
    if (previousC) {
      c = distance(previousC, intersections[0]) <= distance(previousC, intersections[1]) ? intersections[0] : intersections[1];
    } else {
      c = candidate.branch === 1 ? intersections[0] : intersections[1];
    }
    const couplerAngle = Math.atan2(c.y - b.y, c.x - b.x);
    path.push(add(b, rotate(candidate.point, couplerAngle)));
    previousC = c;
  }
  return path;
}

function scorePath(generated: Vec2[], target: Vec2[], scaleValue: number): number {
  let score = 0;
  for (let index = 0; index < target.length; index += 1) {
    score += distance(generated[index]!, target[index]!) ** 2;
  }
  return Math.sqrt(score / target.length) / Math.max(1e-9, scaleValue);
}

export function synthesizePath(points: Vec2[], options: PathSynthesisOptions = {}): PathSynthesisResult {
  if (points.length < 6) throw new Error("Draw at least six path points before running synthesis.");
  const target = resampleClosedPath(points, 40);
  const center = centroid(target);
  const xs = target.map((point) => point.x);
  const ys = target.map((point) => point.y);
  const width = Math.max(...xs) - Math.min(...xs);
  const height = Math.max(...ys) - Math.min(...ys);
  const scaleValue = Math.max(width, height, 20);
  const random = seededRandom(options.seed ?? 20260823);
  const population = Math.max(40, options.population ?? 180);
  const generations = Math.max(2, options.iterations ?? 10);

  const createRandom = (): Omit<Candidate, "score" | "path"> => ({
    a: { x: center.x + (random() - 0.5) * scaleValue * 2.4, y: center.y + (random() - 0.5) * scaleValue * 2.4 },
    d: { x: center.x + (random() - 0.5) * scaleValue * 2.4, y: center.y + (random() - 0.5) * scaleValue * 2.4 },
    crank: scaleValue * (0.18 + random() * 0.8),
    coupler: scaleValue * (0.35 + random() * 1.5),
    rocker: scaleValue * (0.35 + random() * 1.5),
    point: { x: (random() - 0.25) * scaleValue * 1.4, y: (random() - 0.5) * scaleValue * 1.4 },
    phase: random() * Math.PI * 2,
    branch: random() > 0.5 ? 1 : -1,
  });

  const evaluate = (candidate: Omit<Candidate, "score" | "path">): Candidate | null => {
    const path = candidatePath(candidate, target.length);
    if (!path) return null;
    return { ...candidate, path, score: scorePath(path, target, scaleValue) };
  };

  let elite: Candidate[] = [];
  for (let generation = 0; generation < generations; generation += 1) {
    const candidates: Candidate[] = [...elite];
    const mutation = 0.42 * (1 - generation / generations) + 0.04;
    while (candidates.length < population) {
      let raw = createRandom();
      if (elite.length > 0 && random() < 0.82) {
        const parent = elite[Math.floor(random() * elite.length)]!;
        const jitter = (): number => (random() - random()) * scaleValue * mutation;
        raw = {
          a: { x: parent.a.x + jitter(), y: parent.a.y + jitter() },
          d: { x: parent.d.x + jitter(), y: parent.d.y + jitter() },
          crank: Math.max(scaleValue * 0.05, parent.crank + jitter()),
          coupler: Math.max(scaleValue * 0.05, parent.coupler + jitter()),
          rocker: Math.max(scaleValue * 0.05, parent.rocker + jitter()),
          point: { x: parent.point.x + jitter(), y: parent.point.y + jitter() },
          phase: parent.phase + (random() - 0.5) * Math.PI * mutation,
          branch: random() < 0.08 ? (parent.branch === 1 ? -1 : 1) : parent.branch,
        };
      }
      const candidate = evaluate(raw);
      if (candidate) candidates.push(candidate);
    }
    candidates.sort((a, b) => a.score - b.score);
    elite = candidates.slice(0, Math.max(8, Math.floor(population * 0.08)));
  }

  const best = elite[0];
  if (!best) throw new Error("No feasible four-bar was found for this path. Try a smoother closed path.");
  const theta = best.phase;
  const b = add(best.a, { x: best.crank * Math.cos(theta), y: best.crank * Math.sin(theta) });
  const intersections = circleIntersections(b, best.coupler, best.d, best.rocker);
  if (!intersections) throw new Error("The best synthesis candidate became infeasible.");
  const c = best.branch === 1 ? intersections[0] : intersections[1];
  const p = add(b, rotate(best.point, Math.atan2(c.y - b.y, c.x - b.x)));
  const document = crankRockerExample();
  document.id = `path-synthesis-${Date.now()}`;
  document.name = "Path synthesis result";
  document.description = `Approximate four-bar fit with ${(best.score * 100).toFixed(1)}% normalized RMS error.`;
  document.joints = [
    { id: "a", name: "Ground A", position: best.a, kind: "revolute", grounded: true },
    { id: "b", name: "Crank pin", position: b, kind: "revolute", grounded: false },
    { id: "c", name: "Rocker pin", position: c, kind: "revolute", grounded: false },
    { id: "d", name: "Ground D", position: best.d, kind: "revolute", grounded: true },
    { id: "p", name: "Coupler point", position: p, kind: "revolute", grounded: false },
  ];
  document.links = [
    { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
    { id: "crank", name: "Crank", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 20 },
    { id: "coupler", name: "Coupler", jointIds: ["b", "c", "p"], kind: "rigid", color: "#60a5fa", thickness: 24 },
    { id: "rocker", name: "Rocker", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 20 },
  ];
  document.actuators = [{ id: "motor", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 5, phaseDeg: 0 }];
  document.traceJointIds = ["p"];
  return { document, normalizedError: best.score, generatedPath: best.path };
}
