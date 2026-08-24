import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  emptyDocument,
  parseProject,
  serializeProject,
  validateMechanism,
  type Actuator,
  type Joint,
  type Link,
  type MechanismDocument,
  type UnitSystem,
} from "@linkagelab/kinematics";

export interface SerialArmOptions {
  name: string;
  description?: string;
  units: UnitSystem;
  linkLengths: number[];
  initialJointAnglesDeg?: number[];
  servoSpeedsRpm?: number[];
}

export type ProjectOperation =
  | { type: "set_metadata"; name?: string; description?: string }
  | { type: "upsert_joint"; joint: Joint }
  | { type: "upsert_link"; link: Link }
  | { type: "upsert_actuator"; actuator: Actuator }
  | { type: "remove_joint"; id: string }
  | { type: "remove_link"; id: string }
  | { type: "remove_actuator"; id: string }
  | { type: "set_trace_joints"; jointIds: string[] };

export interface StoredProject {
  path: string;
  revision: string;
  document: MechanismDocument;
}

const colors = ["#e8845b", "#5b7cfa", "#9b72cf", "#0f9d91", "#f59e0b", "#38bdf8"];

function finitePositive(value: number, label: string): number {
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${label} must be a finite positive number.`);
  return value;
}

function angleAt(values: number[] | undefined, index: number): number {
  const value = values?.[index] ?? 0;
  if (!Number.isFinite(value)) throw new Error(`Joint angle ${index + 1} must be finite.`);
  return value;
}

function rpmAt(values: number[] | undefined, index: number): number {
  const value = values?.[index] ?? 0;
  if (!Number.isFinite(value)) throw new Error(`Servo speed ${index + 1} must be finite.`);
  return value;
}

export function createSerialArm(options: SerialArmOptions): MechanismDocument {
  if (options.linkLengths.length < 1 || options.linkLengths.length > 16) {
    throw new Error("A serial arm needs between 1 and 16 link lengths.");
  }
  if (options.initialJointAnglesDeg && options.initialJointAnglesDeg.length !== options.linkLengths.length) {
    throw new Error("initialJointAnglesDeg must contain one relative angle per link.");
  }
  if (options.servoSpeedsRpm && options.servoSpeedsRpm.length !== options.linkLengths.length) {
    throw new Error("servoSpeedsRpm must contain one speed per link.");
  }

  const lengths = options.linkLengths.map((value, index) => finitePositive(value, `Link length ${index + 1}`));
  const now = new Date().toISOString();
  const base = emptyDocument();
  const joints: Joint[] = [{
    id: "base",
    name: "Rotating base",
    position: { x: 0, y: 0 },
    kind: "revolute",
    grounded: true,
  }];
  const links: Link[] = [];
  const actuators: Actuator[] = [];
  let cumulativeAngleDeg = 0;
  let position = { x: 0, y: 0 };
  const thickness = Math.max(0.5, Math.min(...lengths) * 0.09);

  for (let index = 0; index < lengths.length; index += 1) {
    cumulativeAngleDeg += angleAt(options.initialJointAnglesDeg, index);
    const radians = cumulativeAngleDeg * Math.PI / 180;
    position = {
      x: position.x + lengths[index]! * Math.cos(radians),
      y: position.y + lengths[index]! * Math.sin(radians),
    };
    const startId = index === 0 ? "base" : `joint-${index}`;
    const endId = index === lengths.length - 1 ? "tool" : `joint-${index + 1}`;
    joints.push({
      id: endId,
      name: endId === "tool" ? "Tool point" : `Arm joint ${index + 1}`,
      position: { ...position },
      kind: "revolute",
      grounded: false,
    });
    links.push({
      id: `arm-link-${index + 1}`,
      name: `Arm link ${index + 1}`,
      jointIds: [startId, endId],
      kind: "rigid",
      color: colors[index % colors.length]!,
      thickness,
      plane: index,
    });
    actuators.push({
      id: `servo-${index + 1}`,
      name: index === 0 ? "Base servo" : `Joint servo ${index + 1}`,
      type: "rotary",
      pivotJointId: startId,
      drivenJointId: endId,
      rpm: rpmAt(options.servoSpeedsRpm, index),
      phaseDeg: 0,
    });
  }

  const document: MechanismDocument = {
    ...base,
    id: options.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "serial-arm",
    name: options.name,
    description: options.description ?? `Planar ${lengths.length}-servo serial robot arm.`,
    units: options.units,
    joints,
    links,
    actuators,
    traceJointIds: ["tool"],
    view: {
      ...base.view,
      gridSize: Math.max(0.1, Math.round(Math.min(...lengths) / 5 * 100) / 100),
      viewMode: "kinematic",
    },
    extensions: {
      ...(base.extensions ?? {}),
      "io.linkagelab.ai": {
        version: 1,
        generator: "serial-arm",
        linkLengths: lengths,
        initialJointAnglesDeg: lengths.map((_, index) => angleAt(options.initialJointAnglesDeg, index)),
        actuatorSemantics: "absolute-world-angle",
        note: "The current planar solver drives each link orientation in the world frame; it does not model 3D base yaw, torque, load, backlash, or servo limits.",
      },
    },
    createdAt: now,
    updatedAt: now,
  };
  assertValidProject(document);
  return document;
}

function upsert<T extends { id: string }>(items: T[], value: T): void {
  const index = items.findIndex((item) => item.id === value.id);
  if (index === -1) items.push(structuredClone(value));
  else items[index] = structuredClone(value);
}

export function applyProjectOperations(document: MechanismDocument, operations: ProjectOperation[]): MechanismDocument {
  const next = structuredClone(document);
  for (const operation of operations) {
    switch (operation.type) {
      case "set_metadata":
        if (operation.name !== undefined) next.name = operation.name;
        if (operation.description !== undefined) next.description = operation.description;
        break;
      case "upsert_joint": upsert(next.joints, operation.joint); break;
      case "upsert_link": upsert(next.links, operation.link); break;
      case "upsert_actuator": upsert(next.actuators, operation.actuator); break;
      case "remove_joint": next.joints = next.joints.filter((item) => item.id !== operation.id); break;
      case "remove_link": next.links = next.links.filter((item) => item.id !== operation.id); break;
      case "remove_actuator": next.actuators = next.actuators.filter((item) => item.id !== operation.id); break;
      case "set_trace_joints": next.traceJointIds = [...operation.jointIds]; break;
    }
  }
  next.updatedAt = new Date().toISOString();
  assertValidProject(next);
  return next;
}

export function assertValidProject(document: MechanismDocument): void {
  if (document.schemaVersion !== 1 || typeof document.id !== "string" || typeof document.name !== "string" || typeof document.description !== "string") {
    throw new Error("Project metadata is incomplete or uses an unsupported schema.");
  }
  if (document.units !== "mm" && document.units !== "cm" && document.units !== "in") throw new Error("Project units must be mm, cm, or in.");
  if (!Array.isArray(document.joints) || !Array.isArray(document.links) || !Array.isArray(document.actuators) || !Array.isArray(document.shapes) || !Array.isArray(document.traceJointIds)) {
    throw new Error("Project joints, links, actuators, shapes, and traceJointIds must be arrays.");
  }
  if (!document.view || !Number.isFinite(document.view.gridSize)) throw new Error("Project view settings are missing or invalid.");
  const errors = validateMechanism(document).filter((item) => item.severity === "error");
  if (errors.length > 0) throw new Error(errors.map((item) => `${item.code}: ${item.message}`).join(" "));
}

export function projectSummary(document: MechanismDocument): Record<string, unknown> {
  return {
    id: document.id,
    name: document.name,
    description: document.description,
    units: document.units,
    counts: {
      joints: document.joints.length,
      links: document.links.length,
      actuators: document.actuators.length,
      shapes: document.shapes.length,
      geometry: document.geometry?.length ?? 0,
    },
    joints: document.joints.map((joint) => ({
      id: joint.id,
      name: joint.name,
      kind: joint.kind,
      grounded: joint.grounded,
      position: joint.position,
    })),
    links: document.links.map((link) => ({ id: link.id, name: link.name, kind: link.kind, jointIds: link.jointIds })),
    actuators: document.actuators,
    traceJointIds: document.traceJointIds,
  };
}

function revisionFor(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}

export class ProjectStore {
  readonly path: string;

  constructor(path: string) {
    this.path = resolve(path);
  }

  async read(): Promise<StoredProject> {
    const content = await readFile(this.path, "utf8");
    return { path: this.path, revision: revisionFor(content), document: parseProject(content) };
  }

  async write(document: MechanismDocument): Promise<StoredProject> {
    assertValidProject(document);
    const content = serializeProject(document);
    await mkdir(dirname(this.path), { recursive: true });
    const temporary = `${this.path}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(temporary, content, { encoding: "utf8", mode: 0o600 });
    await rename(temporary, this.path);
    return { path: this.path, revision: revisionFor(content), document: parseProject(content) };
  }
}
