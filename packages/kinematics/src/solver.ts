import type {
  LinearActuator,
  MechanismDocument,
  PositionState,
  RotaryActuator,
  SolveOptions,
  SolveResult,
  Vec2,
  VelocityProfile,
} from "./types.js";
import { add, angleOf, clamp, closestPointOnLine, degToRad, distance, length, normalize, scale, sub } from "./vector.js";
import { validateMechanism } from "./validation.js";

interface DistanceConstraint {
  a: string;
  b: string;
  target: number;
}

interface ResidualTerm {
  index: number;
  coefficient: number;
}

interface ResidualEquation {
  value: number;
  terms: ResidualTerm[];
}

function profileTime(profile: VelocityProfile, time: number): number {
  if (!profile.loop || profile.duration <= 0) return clamp(time, 0, profile.duration);
  return ((time % profile.duration) + profile.duration) % profile.duration;
}

export function integrateVelocityProfile(profile: VelocityProfile, time: number): number {
  if (profile.keyframes.length === 0 || time <= 0) return 0;
  const sorted = [...profile.keyframes].sort((a, b) => a.time - b.time);
  const oneCycle = (end: number): number => {
    let area = 0;
    for (let index = 0; index < sorted.length; index += 1) {
      const current = sorted[index];
      if (!current) continue;
      const next = sorted[index + 1];
      const start = clamp(current.time, 0, end);
      const finish = clamp(next?.time ?? end, 0, end);
      if (finish <= start || start >= end) continue;
      const duration = finish - start;
      if (current.interpolation === "linear" && next) {
        const segmentDuration = Math.max(1e-9, next.time - current.time);
        const startValue = current.value + ((next.value - current.value) * (start - current.time)) / segmentDuration;
        const endValue = current.value + ((next.value - current.value) * (finish - current.time)) / segmentDuration;
        area += ((startValue + endValue) / 2) * duration;
      } else {
        area += current.value * duration;
      }
    }
    return area;
  };

  if (!profile.loop || profile.duration <= 0) return oneCycle(profileTime(profile, time));
  const cycles = Math.floor(time / profile.duration);
  return cycles * oneCycle(profile.duration) + oneCycle(profileTime(profile, time));
}

function rotaryAngle(document: MechanismDocument, actuator: RotaryActuator, time: number): number {
  const pivot = document.joints.find((joint) => joint.id === actuator.pivotJointId);
  const driven = document.joints.find((joint) => joint.id === actuator.drivenJointId);
  const restAngle = pivot && driven ? angleOf(pivot.position, driven.position) : 0;
  const turns = actuator.profile
    ? integrateVelocityProfile(actuator.profile, time) / 60
    : (actuator.rpm * time) / 60;
  return restAngle + degToRad(actuator.phaseDeg) + turns * Math.PI * 2;
}

function linearLength(document: MechanismDocument, actuator: LinearActuator, time: number): number {
  const a = document.joints.find((joint) => joint.id === actuator.jointAId)?.position;
  const b = document.joints.find((joint) => joint.id === actuator.jointBId)?.position;
  const initial = a && b ? distance(a, b) : actuator.minLength;
  const travel = actuator.profile ? integrateVelocityProfile(actuator.profile, time) : actuator.speed * time;
  const span = Math.max(1e-9, actuator.maxLength - actuator.minLength);
  const raw = initial + actuator.phase + travel;
  const cycle = (((raw - actuator.minLength) % (2 * span)) + 2 * span) % (2 * span);
  const folded = actuator.minLength + span - Math.abs(cycle - span);
  return clamp(folded, actuator.minLength, actuator.maxLength);
}

function pairKey(a: string, b: string): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function buildDistanceConstraints(document: MechanismDocument, time: number): DistanceConstraint[] {
  const positions = new Map(document.joints.map((joint) => [joint.id, joint.position]));
  const linearPairs = new Map<string, number>();
  for (const actuator of document.actuators) {
    if (actuator.type === "linear") {
      linearPairs.set(pairKey(actuator.jointAId, actuator.jointBId), linearLength(document, actuator, time));
    }
  }

  const constraints: DistanceConstraint[] = [];
  const seen = new Set<string>();
  for (const link of document.links) {
    for (let aIndex = 0; aIndex < link.jointIds.length; aIndex += 1) {
      for (let bIndex = aIndex + 1; bIndex < link.jointIds.length; bIndex += 1) {
        const a = link.jointIds[aIndex];
        const b = link.jointIds[bIndex];
        if (!a || !b) continue;
        const key = pairKey(a, b);
        if (seen.has(key)) continue;
        const restA = positions.get(a);
        const restB = positions.get(b);
        if (!restA || !restB) continue;
        const linearTarget = linearPairs.get(key);
        if (link.kind === "linear" && linearTarget === undefined) continue;
        constraints.push({ a, b, target: linearTarget ?? distance(restA, restB) });
        seen.add(key);
      }
    }
  }
  for (const [key, target] of linearPairs) {
    if (seen.has(key)) continue;
    const [a, b] = key.split(":");
    if (a && b) constraints.push({ a, b, target });
  }
  return constraints;
}

function clonePositions(document: MechanismDocument, previous?: PositionState): Record<string, Vec2> {
  return Object.fromEntries(document.joints.map((joint) => {
    const old = previous?.positions[joint.id];
    return [joint.id, old ? { ...old } : { ...joint.position }];
  }));
}

function solveDenseSystem(matrix: number[][], vector: number[]): number[] | null {
  const size = vector.length;
  const augmented = matrix.map((row, index) => [...row, vector[index] ?? 0]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row]?.[column] ?? 0) > Math.abs(augmented[pivot]?.[column] ?? 0)) pivot = row;
    }
    if (Math.abs(augmented[pivot]?.[column] ?? 0) < 1e-14) return null;
    [augmented[column], augmented[pivot]] = [augmented[pivot]!, augmented[column]!];
    const divisor = augmented[column]?.[column] ?? 1;
    for (let index = column; index <= size; index += 1) {
      augmented[column]![index] = (augmented[column]![index] ?? 0) / divisor;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const multiplier = augmented[row]?.[column] ?? 0;
      if (Math.abs(multiplier) < 1e-18) continue;
      for (let index = column; index <= size; index += 1) {
        augmented[row]![index] = (augmented[row]![index] ?? 0) - multiplier * (augmented[column]![index] ?? 0);
      }
    }
  }
  return augmented.map((row) => row[size] ?? 0);
}

function buildResidualEquations(
  document: MechanismDocument,
  positions: Record<string, Vec2>,
  constraints: DistanceConstraint[],
  variableIndices: Map<string, number>,
): ResidualEquation[] {
  const equations: ResidualEquation[] = [];
  for (const constraint of constraints) {
    const a = positions[constraint.a];
    const b = positions[constraint.b];
    if (!a || !b) continue;
    const delta = sub(a, b);
    const magnitude = Math.max(1e-12, length(delta));
    const direction = scale(delta, 1 / magnitude);
    const terms: ResidualTerm[] = [];
    const aIndex = variableIndices.get(constraint.a);
    const bIndex = variableIndices.get(constraint.b);
    if (aIndex !== undefined) terms.push({ index: aIndex, coefficient: direction.x }, { index: aIndex + 1, coefficient: direction.y });
    if (bIndex !== undefined) terms.push({ index: bIndex, coefficient: -direction.x }, { index: bIndex + 1, coefficient: -direction.y });
    equations.push({ value: magnitude - constraint.target, terms });
  }
  for (const joint of document.joints) {
    if (joint.kind !== "prismatic") continue;
    const point = positions[joint.id];
    const index = variableIndices.get(joint.id);
    if (!point || index === undefined) continue;
    const slider = sliderConstraintForJoint(document, joint.id, positions);
    if (!slider) continue;
    const direction = normalize(slider.axis);
    const offset = sub(point, slider.origin);
    equations.push({
      value: offset.x * direction.y - offset.y * direction.x,
      terms: [{ index, coefficient: direction.y }, { index: index + 1, coefficient: -direction.x }],
    });
    const along = offset.x * direction.x + offset.y * direction.y;
    if (slider.min !== undefined && along < slider.min) {
      equations.push({ value: along - slider.min, terms: [{ index, coefficient: direction.x }, { index: index + 1, coefficient: direction.y }] });
    }
    if (slider.max !== undefined && along > slider.max) {
      equations.push({ value: along - slider.max, terms: [{ index, coefficient: direction.x }, { index: index + 1, coefficient: direction.y }] });
    }
  }
  return equations;
}

function sliderConstraintForJoint(
  document: MechanismDocument,
  jointId: string,
  positions: Record<string, Vec2>,
): { origin: Vec2; axis: Vec2; min?: number; max?: number } | undefined {
  const slot = document.slots?.find((item) => item.sliderJointIds.includes(jointId) && !item.hidden);
  if (slot) {
    const start = positions[slot.endJointIds[0]];
    const end = positions[slot.endJointIds[1]];
    if (start && end) {
      const axis = sub(end, start);
      const extent = length(axis);
      if (extent > 1e-9) return { origin: start, axis, min: 0, max: extent };
    }
  }
  const joint = document.joints.find((item) => item.id === jointId);
  return joint?.slider;
}

function equationCost(equations: ResidualEquation[]): number {
  return equations.reduce((sum, equation) => sum + equation.value * equation.value, 0) / Math.max(1, equations.length);
}

function equationResidual(equations: ResidualEquation[]): number {
  return equations.reduce((maximum, equation) => Math.max(maximum, Math.abs(equation.value)), 0);
}

function refineWithLevenbergMarquardt(
  document: MechanismDocument,
  positions: Record<string, Vec2>,
  constraints: DistanceConstraint[],
  pinned: Set<string>,
  applyPins: () => void,
  tolerance: number,
  maxIterations = 90,
): { iterations: number; residual: number } {
  const variableIndices = new Map<string, number>();
  for (const joint of document.joints) {
    if (!pinned.has(joint.id)) variableIndices.set(joint.id, variableIndices.size * 2);
  }
  const size = variableIndices.size * 2;
  if (size === 0) {
    const equations = buildResidualEquations(document, positions, constraints, variableIndices);
    return { iterations: 0, residual: equationResidual(equations) };
  }
  let equations = buildResidualEquations(document, positions, constraints, variableIndices);
  let cost = equationCost(equations);
  let residual = equationResidual(equations);
  let lambda = 1e-2;
  let iteration = 0;

  for (iteration = 1; iteration <= maxIterations && residual > tolerance; iteration += 1) {
    const normal = Array.from({ length: size }, () => Array.from({ length: size }, () => 0));
    const gradient = Array.from({ length: size }, () => 0);
    for (const equation of equations) {
      for (const left of equation.terms) {
        gradient[left.index] = (gradient[left.index] ?? 0) + left.coefficient * equation.value;
        for (const right of equation.terms) {
          normal[left.index]![right.index] = (normal[left.index]![right.index] ?? 0) + left.coefficient * right.coefficient;
        }
      }
    }
    for (let index = 0; index < size; index += 1) {
      const diagonal = normal[index]?.[index] ?? 0;
      normal[index]![index] = diagonal + lambda * Math.max(1, diagonal);
    }
    const delta = solveDenseSystem(normal, gradient.map((value) => -value));
    if (!delta) {
      lambda *= 10;
      continue;
    }

    const backup = Object.fromEntries([...variableIndices.keys()].map((jointId) => [jointId, { ...positions[jointId]! }]));
    let accepted = false;
    for (const step of [1, 0.5, 0.2, 0.08]) {
      for (const [jointId, index] of variableIndices) {
        const original = backup[jointId]!;
        positions[jointId] = {
          x: original.x + (delta[index] ?? 0) * step,
          y: original.y + (delta[index + 1] ?? 0) * step,
        };
      }
      applyPins();
      const candidateEquations = buildResidualEquations(document, positions, constraints, variableIndices);
      const candidateCost = equationCost(candidateEquations);
      if (Number.isFinite(candidateCost) && candidateCost < cost) {
        equations = candidateEquations;
        cost = candidateCost;
        residual = equationResidual(equations);
        lambda = Math.max(1e-9, lambda / 2.5);
        accepted = true;
        break;
      }
    }
    if (!accepted) {
      for (const [jointId, point] of Object.entries(backup)) positions[jointId] = point;
      applyPins();
      lambda = Math.min(1e12, lambda * 8);
      if (lambda >= 1e11) break;
    }
  }
  return { iterations: Math.min(iteration, maxIterations), residual };
}

export function solvePosition(
  document: MechanismDocument,
  time: number,
  previous?: PositionState,
  options: SolveOptions = {},
): SolveResult {
  const maxIterations = options.maxIterations ?? 220;
  const tolerance = options.tolerance ?? 1e-3;
  const relaxation = options.relaxation ?? 0.92;
  const positions = clonePositions(document, previous);
  const diagnostics = validateMechanism(document).filter((item) => item.severity === "error").map((item) => item.message);
  if (diagnostics.length > 0) {
    return { time, positions, converged: false, iterations: 0, residual: Number.POSITIVE_INFINITY, diagnostics };
  }

  const original = Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position]));
  const pinned = new Set(document.joints.filter((joint) => joint.grounded).map((joint) => joint.id));
  const drivenTargets = new Map<string, Vec2>();
  const rotaryActuators = document.actuators.filter((actuator): actuator is RotaryActuator => actuator.type === "rotary");
  const rotaryDrivenIds = new Set(rotaryActuators.map((actuator) => actuator.drivenJointId));
  const pending = [...rotaryActuators];
  while (pending.length > 0) {
    let progress = false;
    for (let index = pending.length - 1; index >= 0; index -= 1) {
      const actuator = pending[index]!;
      if (rotaryDrivenIds.has(actuator.pivotJointId) && !drivenTargets.has(actuator.pivotJointId)) continue;
      const pivot = drivenTargets.get(actuator.pivotJointId) ?? positions[actuator.pivotJointId];
      const restPivot = original[actuator.pivotJointId];
      const restDriven = original[actuator.drivenJointId];
      if (pivot && restPivot && restDriven) {
        const radius = distance(restPivot, restDriven);
        const angle = rotaryAngle(document, actuator, time);
        drivenTargets.set(actuator.drivenJointId, add(pivot, { x: radius * Math.cos(angle), y: radius * Math.sin(angle) }));
        pinned.add(actuator.drivenJointId);
      }
      pending.splice(index, 1);
      progress = true;
    }
    if (!progress) {
      diagnostics.push("Rotary actuator dependency cycle detected; chained drive targets could not be resolved.");
      break;
    }
  }

  const constraints = buildDistanceConstraints(document, time);
  let residual = Number.POSITIVE_INFINITY;
  let iterations = 0;

  const applyPins = (): void => {
    for (const joint of document.joints) {
      if (joint.grounded) positions[joint.id] = { ...joint.position };
    }
    for (const [jointId, target] of drivenTargets) positions[jointId] = { ...target };
  };

  applyPins();
  for (iterations = 1; iterations <= maxIterations; iterations += 1) {
    residual = 0;
    applyPins();

    for (const constraint of constraints) {
      const a = positions[constraint.a];
      const b = positions[constraint.b];
      if (!a || !b) continue;
      const delta = sub(b, a);
      const currentLength = length(delta);
      if (currentLength < 1e-9) continue;
      const error = currentLength - constraint.target;
      residual = Math.max(residual, Math.abs(error));
      const inverseA = pinned.has(constraint.a) ? 0 : 1;
      const inverseB = pinned.has(constraint.b) ? 0 : 1;
      const inverseSum = inverseA + inverseB;
      if (inverseSum === 0) continue;
      const correction = scale(normalize(delta), error * relaxation);
      if (inverseA > 0) positions[constraint.a] = add(a, scale(correction, inverseA / inverseSum));
      if (inverseB > 0) positions[constraint.b] = sub(b, scale(correction, inverseB / inverseSum));
    }

    for (const joint of document.joints) {
      if (joint.kind !== "prismatic" || pinned.has(joint.id)) continue;
      const point = positions[joint.id];
      if (!point) continue;
      const slider = sliderConstraintForJoint(document, joint.id, positions);
      if (!slider) continue;
      const projected = closestPointOnLine(point, slider.origin, slider.axis, slider.min, slider.max);
      residual = Math.max(residual, distance(point, projected));
      positions[joint.id] = projected;
    }

    applyPins();
    if (residual <= tolerance) break;
  }

  if (residual > tolerance) {
    const refined = refineWithLevenbergMarquardt(document, positions, constraints, pinned, applyPins, tolerance);
    residual = refined.residual;
    iterations = Math.min(maxIterations + refined.iterations, maxIterations + 90);
  }

  const converged = residual <= tolerance;
  if (!converged) diagnostics.push(`Solver residual ${residual.toFixed(4)} exceeded tolerance ${tolerance}.`);
  return { time, positions, converged, iterations, residual, diagnostics };
}
