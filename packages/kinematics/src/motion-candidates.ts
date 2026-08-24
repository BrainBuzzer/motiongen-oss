import { simulateMechanism } from "./simulate.js";
import { synthesizeMotionFourBar, type MotionSynthesisOptions } from "./synthesis.js";
import type { MechanismDocument, Pose, Vec2 } from "./types.js";
import { circleIntersections, distance, normalize, sub } from "./vector.js";

export type MotionCircuitPreference = "open" | "crossed" | "both";
export type MotionDyadType = "RR-RR" | "RR-RP" | "PR-RR";

export interface MotionCandidateOptions extends MotionSynthesisOptions {
  resultCount?: number;
  circuit?: MotionCircuitPreference;
  rrOnly?: boolean;
  verificationDuration?: number;
  verificationFps?: number;
}

export interface MotionSynthesisCandidate {
  rank: number;
  document: MechanismDocument;
  normalizedError: number;
  circuit: "open" | "crossed";
  dyadType: MotionDyadType;
  convergedFrames: number;
  totalFrames: number;
  convergenceRatio: number;
  maxResidual: number;
  warnings: string[];
}

function orientation(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsCross(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const abC = orientation(a, b, c);
  const abD = orientation(a, b, d);
  const cdA = orientation(c, d, a);
  const cdB = orientation(c, d, b);
  return abC * abD < 0 && cdA * cdB < 0;
}

function classifyCircuit(document: MechanismDocument): "open" | "crossed" {
  const point = (id: string): Vec2 | undefined => document.joints.find((joint) => joint.id === id)?.position;
  const a = point("a");
  const b = point("b");
  const c = point("c");
  const d = point("d");
  if (!a || !b || !c || !d) return "open";
  return segmentsCross(a, d, b, c) || segmentsCross(a, b, c, d) ? "crossed" : "open";
}

function alternateAssembly(document: MechanismDocument): MechanismDocument | null {
  const clone = structuredClone(document);
  const b = clone.joints.find((joint) => joint.id === "b");
  const c = clone.joints.find((joint) => joint.id === "c");
  const d = clone.joints.find((joint) => joint.id === "d");
  const p = clone.joints.find((joint) => joint.id === "p");
  if (!b || !c || !d) return null;
  const couplerLength = distance(b.position, c.position);
  const rockerLength = distance(c.position, d.position);
  const intersections = circleIntersections(b.position, couplerLength, d.position, rockerLength);
  if (!intersections) return null;
  const other = distance(intersections[0], c.position) > distance(intersections[1], c.position) ? intersections[0] : intersections[1];
  if (distance(other, c.position) < 1e-7) return null;
  if (p) {
    const oldAxis = normalize(sub(c.position, b.position));
    const newAxis = normalize(sub(other, b.position));
    const oldNormal = { x: -oldAxis.y, y: oldAxis.x };
    const newNormal = { x: -newAxis.y, y: newAxis.x };
    const offset = sub(p.position, b.position);
    const u = offset.x * oldAxis.x + offset.y * oldAxis.y;
    const v = offset.x * oldNormal.x + offset.y * oldNormal.y;
    p.position = {
      x: b.position.x + u * newAxis.x - v * newNormal.x,
      y: b.position.y + u * newAxis.y - v * newNormal.y,
    };
  }
  c.position = other;
  clone.id = `${document.id}-alternate`;
  clone.name = `${document.name} — alternate circuit`;
  clone.description = `${document.description} Alternate assembly circuit; verify pose order and branch before fabrication.`;
  return clone;
}

function mixedDyadVariant(document: MechanismDocument, type: Exclude<MotionDyadType, "RR-RR">): MechanismDocument | null {
  const clone = structuredClone(document);
  const a = clone.joints.find((joint) => joint.id === "a");
  const b = clone.joints.find((joint) => joint.id === "b");
  const c = clone.joints.find((joint) => joint.id === "c");
  const d = clone.joints.find((joint) => joint.id === "d");
  if (!a || !b || !c || !d) return null;
  if (type === "RR-RP") {
    const axis = normalize(sub(c.position, d.position));
    c.kind = "prismatic";
    c.slider = { origin: d.position, axis, min: -distance(c.position, d.position) * 2, max: distance(c.position, d.position) * 2 };
    clone.links = clone.links.filter((link) => link.id !== "output");
  } else {
    const axis = normalize(sub(b.position, a.position));
    b.kind = "prismatic";
    b.slider = { origin: a.position, axis, min: -distance(b.position, a.position) * 2, max: distance(b.position, a.position) * 2 };
    clone.links = clone.links.filter((link) => link.id !== "input");
    clone.actuators = [{ id: "motor", name: "Output-side motor", type: "rotary", pivotJointId: "d", drivenJointId: "c", rpm: 5, phaseDeg: 0 }];
  }
  clone.id = `${document.id}-${type.toLowerCase().replaceAll("-", "")}`;
  clone.name = `${document.name} — ${type}`;
  clone.description = `${document.description} Mixed revolute/prismatic alternative generated from the fitted RR dyads.`;
  return clone;
}

function dimensionSignature(document: MechanismDocument): string {
  const positions = new Map(document.joints.map((joint) => [joint.id, joint.position]));
  return document.links
    .filter((link) => !link.grounded)
    .map((link) => {
      const [first, second] = link.jointIds;
      const a = first ? positions.get(first) : undefined;
      const b = second ? positions.get(second) : undefined;
      return a && b ? distance(a, b).toFixed(3) : "0";
    })
    .sort()
    .join(":");
}

export function synthesizeMotionCandidates(
  poses: Pose[],
  options: MotionCandidateOptions = {},
): MotionSynthesisCandidate[] {
  const resultCount = Math.max(1, Math.min(30, Math.trunc(options.resultCount ?? 6)));
  const candidates: Array<Omit<MotionSynthesisCandidate, "rank"> & { objective: number }> = [];
  const signatures = new Set<string>();
  const attempts = Math.max(resultCount * 4, 12);
  const duration = options.verificationDuration ?? 6;
  const fps = options.verificationFps ?? 24;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let base;
    try {
      base = synthesizeMotionFourBar(poses, { ...options, seed: (options.seed ?? 402504) + attempt * 7919 });
    } catch {
      continue;
    }
    const documents: Array<{ document: MechanismDocument; dyadType: MotionDyadType; warning?: string }> = [
      { document: base.document, dyadType: "RR-RR" },
    ];
    const alternate = alternateAssembly(base.document);
    if (alternate) documents.push({ document: alternate, dyadType: "RR-RR", warning: "Alternate circuit may contain order or branch defects." });
    if (!options.rrOnly) {
      const rrRp = mixedDyadVariant(base.document, "RR-RP");
      const prRr = mixedDyadVariant(base.document, "PR-RR");
      if (rrRp) documents.push({ document: rrRp, dyadType: "RR-RP", warning: "Mixed-dyad alternative is approximate; verify slider travel." });
      if (prRr) documents.push({ document: prRr, dyadType: "PR-RR", warning: "Mixed-dyad alternative is approximate; verify slider travel." });
    }
    for (const entry of documents) {
      const circuit = classifyCircuit(entry.document);
      if (options.circuit && options.circuit !== "both" && options.circuit !== circuit) continue;
      const signature = `${entry.dyadType}:${circuit}:${dimensionSignature(entry.document)}`;
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      const simulation = simulateMechanism(entry.document, { duration, fps, tolerance: 0.02, maxIterations: 180 });
      const convergenceRatio = simulation.convergedFrames / Math.max(1, simulation.samples.length);
      const warnings = entry.warning ? [entry.warning] : [];
      if (convergenceRatio < 0.98) warnings.push(`${Math.round((1 - convergenceRatio) * 100)}% of verification frames did not converge.`);
      candidates.push({
        document: entry.document,
        normalizedError: base.normalizedError,
        circuit,
        dyadType: entry.dyadType,
        convergedFrames: simulation.convergedFrames,
        totalFrames: simulation.samples.length,
        convergenceRatio,
        maxResidual: simulation.maxResidual,
        warnings,
        objective: base.normalizedError + (1 - convergenceRatio) * 2 + (entry.dyadType === "RR-RR" ? 0 : 0.03),
      });
    }
  }
  candidates.sort((left, right) => left.objective - right.objective);
  const selected: typeof candidates = [];
  const addUnique = (candidate: (typeof candidates)[number] | undefined): void => {
    if (candidate && !selected.includes(candidate) && selected.length < resultCount) selected.push(candidate);
  };
  addUnique(candidates.find((candidate) => candidate.dyadType === "RR-RR"));
  if (!options.rrOnly) {
    addUnique(candidates.find((candidate) => candidate.dyadType === "RR-RP"));
    addUnique(candidates.find((candidate) => candidate.dyadType === "PR-RR"));
  }
  for (const candidate of candidates) addUnique(candidate);
  selected.sort((left, right) => left.objective - right.objective);
  return selected.map(({ objective: _objective, ...candidate }, index) => ({ ...candidate, rank: index + 1 }));
}
