import type { Actuator, CylinderEntity, ImageOverlay, Joint, Link, LinkShape, MechanismDocument, MeasurementEntity, SimulationResult, SlotEntity, Vec2 } from "./types.js";
import { validateMechanism } from "./validation.js";

export function serializeProject(document: MechanismDocument): string {
  return JSON.stringify({ ...document, updatedAt: new Date().toISOString() }, null, 2);
}

export function parseProject(input: string): MechanismDocument {
  const value: unknown = JSON.parse(input);
  if (!value || typeof value !== "object") throw new Error("Project file must contain an object.");
  const foreignName = (value as { name?: unknown }).name;
  if (foreignName === "motiongen" || foreignName === "motiongen-pro") {
    return importMotionGenProject(value as MotionGenProject);
  }
  const candidate = value as Partial<MechanismDocument>;
  if (candidate.schemaVersion !== 1) throw new Error(`Unsupported project schema: ${String(candidate.schemaVersion)}.`);
  if (!Array.isArray(candidate.joints) || !Array.isArray(candidate.links) || !Array.isArray(candidate.actuators)) {
    throw new Error("Project file is missing joints, links, or actuators.");
  }
  const document = candidate as MechanismDocument;
  const errors = validateMechanism(document).filter((item) => item.severity === "error");
  if (errors.length > 0) throw new Error(errors.map((item) => item.message).join(" "));
  return document;
}

interface MotionGenJoint {
  id?: unknown;
  x?: unknown;
  y?: unknown;
  curveColor?: unknown;
  isShowCurve?: unknown;
  isLocked?: unknown;
}

interface MotionGenLink {
  id?: unknown;
  jointIds?: unknown;
  color?: unknown;
  isGround?: unknown;
  isHidden?: unknown;
  trace?: unknown;
  plane?: unknown;
}

interface MotionGenActuator {
  id?: unknown;
  type?: unknown;
  at?: unknown;
  from?: unknown;
  to?: unknown;
  min?: unknown;
  max?: unknown;
  velocity?: unknown;
}

interface MotionGenSlot {
  id?: unknown;
  endJointIds?: unknown;
  jointIds?: unknown;
}

interface MotionGenCylinder {
  id?: unknown;
  jointIds?: unknown;
  stroke?: unknown;
  color?: unknown;
  isHidden?: unknown;
}

interface MotionGenShape {
  id?: unknown;
  paths?: unknown;
  m?: unknown;
  color?: unknown;
  isClosed?: unknown;
  plane?: unknown;
}

interface MotionGenImage {
  id?: unknown;
  src?: unknown;
  dataUrl?: unknown;
  width?: unknown;
  height?: unknown;
  m?: unknown;
  opacity?: unknown;
}

interface MotionGenProject {
  name?: unknown;
  version?: unknown;
  mechanism?: {
    joints?: unknown;
    links?: unknown;
    actuators?: unknown;
    slots?: unknown;
    cylinders?: unknown;
    measurements?: unknown;
  };
  shapes?: unknown;
  images?: unknown;
  geometry?: unknown;
  motionSynthesis?: unknown;
  settings?: { linearUnit?: unknown; angularUnit?: unknown };
}

export interface MotionGenImportReport {
  sourceName: string;
  sourceVersion: string;
  mapped: {
    joints: number;
    links: number;
    actuators: number;
    slots: number;
    cylinders: number;
    measurements: number;
    shapes: number;
    images: number;
  };
  preservedOnly: string[];
  warnings: string[];
}

const finite = (value: unknown, fallback = 0): number =>
  typeof value === "number" && Number.isFinite(value) ? value : fallback;
const text = (value: unknown, fallback: string): string => typeof value === "string" ? value : fallback;
const stringArray = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

function unitScale(project: MotionGenProject): number {
  const unit = typeof project.settings?.linearUnit === "string" ? project.settings.linearUnit.toLowerCase() : "in";
  if (unit.includes("mm") || unit.includes("millimeter")) return 1;
  if (unit.includes("cm") || unit.includes("centimeter")) return 10;
  if (unit.includes("m") && !unit.includes("mm")) return 1000;
  return 25.4;
}

function transformPoint(point: Vec2, matrix: unknown, factor: number): Vec2 {
  const m = Array.isArray(matrix) && matrix.length === 6 ? matrix.map((item) => finite(item)) : [1, 0, 0, 1, 0, 0];
  return {
    x: (m[0]! * point.x + m[2]! * point.y + m[4]!) * factor,
    y: (m[1]! * point.x + m[3]! * point.y + m[5]!) * factor,
  };
}

export function importMotionGenProject(project: MotionGenProject): MechanismDocument {
  const rawJoints = Array.isArray(project.mechanism?.joints) ? project.mechanism.joints as MotionGenJoint[] : [];
  const rawLinks = Array.isArray(project.mechanism?.links) ? project.mechanism.links as MotionGenLink[] : [];
  const rawSlots = Array.isArray(project.mechanism?.slots) ? project.mechanism.slots as MotionGenSlot[] : [];
  const rawCylinders = Array.isArray(project.mechanism?.cylinders) ? project.mechanism.cylinders as MotionGenCylinder[] : [];
  const rawActuators = Array.isArray(project.mechanism?.actuators) ? project.mechanism.actuators as MotionGenActuator[] : [];
  const rawMeasurements = Array.isArray(project.mechanism?.measurements) ? project.mechanism.measurements : [];
  const factor = unitScale(project);
  const knownJointIds = new Set(rawJoints.map((joint, index) => text(joint.id, `joint-${index + 1}`)));
  const groundJointIds = new Set(rawLinks.filter((link) => link.isGround === true).flatMap((link) => stringArray(link.jointIds)));
  const sliderByJoint = new Map<string, { origin: Vec2; axis: Vec2; min: number; max: number }>();
  const rawPosition = new Map(rawJoints.map((joint, index) => [
    text(joint.id, `joint-${index + 1}`),
    { x: finite(joint.x) * factor, y: finite(joint.y) * factor },
  ]));

  for (const slot of rawSlots) {
    const [startId, endId] = stringArray(slot.endJointIds);
    const start = startId ? rawPosition.get(startId) : undefined;
    const end = endId ? rawPosition.get(endId) : undefined;
    if (!start || !end) continue;
    const axis = { x: end.x - start.x, y: end.y - start.y };
    const max = Math.hypot(axis.x, axis.y);
    for (const jointId of stringArray(slot.jointIds)) sliderByJoint.set(jointId, { origin: start, axis, min: 0, max });
  }

  const joints: Joint[] = rawJoints.map((joint, index) => {
    const id = text(joint.id, `joint-${index + 1}`);
    const slider = sliderByJoint.get(id);
    return {
      id,
      name: `Joint ${index + 1}`,
      position: rawPosition.get(id) ?? { x: 0, y: 0 },
      kind: slider ? "prismatic" : "revolute",
      grounded: groundJointIds.has(id),
      ...(slider ? { slider } : {}),
    };
  });

  const slots: SlotEntity[] = rawSlots.flatMap((slot, index) => {
    const [startId, endId] = stringArray(slot.endJointIds);
    if (!startId || !endId || !knownJointIds.has(startId) || !knownJointIds.has(endId)) return [];
    return [{
      id: text(slot.id, `slot-${index + 1}`),
      name: `Slot ${index + 1}`,
      endJointIds: [startId, endId],
      sliderJointIds: stringArray(slot.jointIds).filter((jointId) => knownJointIds.has(jointId)),
      color: "rgba(148, 163, 184, 0.72)",
      hidden: false,
      locked: false,
    }];
  });

  const span = joints.length > 1
    ? Math.max(...joints.map((joint) => joint.position.x)) - Math.min(...joints.map((joint) => joint.position.x))
    : 100;
  const thickness = Math.max(3, span * 0.018);
  const links: Link[] = rawLinks.map((link, index) => ({
    id: text(link.id, `link-${index + 1}`),
    name: `Link ${index + 1}`,
    jointIds: stringArray(link.jointIds).filter((jointId) => knownJointIds.has(jointId)),
    kind: "rigid",
    color: text(link.color, "rgba(96, 165, 250, 0.72)"),
    thickness,
    grounded: link.isGround === true,
    hidden: link.isHidden === true,
    trace: finite(link.trace, 0),
    plane: finite(link.plane, 0),
  }));

  for (const [index, cylinder] of rawCylinders.entries()) {
    const jointIds = stringArray(cylinder.jointIds).filter((jointId) => knownJointIds.has(jointId));
    if (jointIds.length < 2) continue;
    links.push({
      id: text(cylinder.id, `cylinder-${index + 1}`),
      name: `Cylinder ${index + 1}`,
      jointIds,
      kind: "linear",
      color: text(cylinder.color, "rgba(56, 189, 248, 0.72)"),
      thickness,
      hidden: cylinder.isHidden === true,
    });
  }

  const cylinders: CylinderEntity[] = rawCylinders.flatMap((cylinder, index) => {
    const [jointAId, jointBId] = stringArray(cylinder.jointIds);
    if (!jointAId || !jointBId || !knownJointIds.has(jointAId) || !knownJointIds.has(jointBId)) return [];
    const a = rawPosition.get(jointAId);
    const b = rawPosition.get(jointBId);
    const initial = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 10;
    return [{
      id: text(cylinder.id, `cylinder-${index + 1}`),
      name: `Cylinder ${index + 1}`,
      jointIds: [jointAId, jointBId],
      stroke: finite(cylinder.stroke) * factor,
      minLength: Math.max(0, initial - Math.abs(finite(cylinder.stroke) * factor)),
      maxLength: initial + Math.abs(finite(cylinder.stroke) * factor),
      color: text(cylinder.color, "rgba(56, 189, 248, 0.72)"),
      hidden: cylinder.isHidden === true,
      locked: false,
    }];
  });

  const measurements: MeasurementEntity[] = rawMeasurements.flatMap<MeasurementEntity>((value, index) => {
    if (!value || typeof value !== "object") return [] as MeasurementEntity[];
    const raw = value as { id?: unknown; type?: unknown; jointIds?: unknown; value?: unknown; angle?: unknown };
    const ids = stringArray(raw.jointIds).filter((jointId) => knownJointIds.has(jointId));
    if ((raw.type === "angle" || ids.length === 3) && ids.length >= 3) {
      return [{ id: text(raw.id, `measurement-${index + 1}`), name: `Angle ${index + 1}`, type: "angle" as const, jointIds: [ids[0]!, ids[1]!, ids[2]!], valueDeg: finite(raw.angle ?? raw.value), driving: false, hidden: false } satisfies MeasurementEntity];
    }
    if (ids.length >= 2) {
      return [{ id: text(raw.id, `measurement-${index + 1}`), name: `Distance ${index + 1}`, type: "distance" as const, jointIds: [ids[0]!, ids[1]!], value: finite(raw.value) * factor, driving: false, hidden: false } satisfies MeasurementEntity];
    }
    return [] as MeasurementEntity[];
  });

  const actuators: Actuator[] = rawActuators.flatMap<Actuator>((actuator, index) => {
    const id = text(actuator.id, `actuator-${index + 1}`);
    const at = text(actuator.at, "");
    const from = text(actuator.from, "");
    const to = text(actuator.to, "");
    if (actuator.type === "linear") {
      const a = knownJointIds.has(from) ? from : at;
      const b = knownJointIds.has(to) ? to : at;
      if (!knownJointIds.has(a) || !knownJointIds.has(b) || a === b) return [] as Actuator[];
      const initial = rawPosition.get(a) && rawPosition.get(b)
        ? Math.hypot(rawPosition.get(b)!.x - rawPosition.get(a)!.x, rawPosition.get(b)!.y - rawPosition.get(a)!.y)
        : 10;
      return [{
        id,
        name: `Linear actuator ${index + 1}`,
        type: "linear" as const,
        jointAId: a,
        jointBId: b,
        speed: finite(actuator.velocity, 1) * factor,
        minLength: typeof actuator.min === "number" ? actuator.min * factor : Math.max(0, initial * 0.5),
        maxLength: typeof actuator.max === "number" ? actuator.max * factor : initial * 1.5,
        phase: 0,
      } satisfies Actuator];
    }
    const pivot = knownJointIds.has(at) ? at : from;
    const driven = knownJointIds.has(to) ? to : from;
    if (!knownJointIds.has(pivot) || !knownJointIds.has(driven) || pivot === driven) return [] as Actuator[];
    return [{
      id,
      name: `Rotary actuator ${index + 1}`,
      type: "rotary" as const,
      pivotJointId: pivot,
      drivenJointId: driven,
      rpm: finite(actuator.velocity, 10),
      phaseDeg: 0,
    } satisfies Actuator];
  });

  const rawShapes = Array.isArray(project.shapes) ? project.shapes as MotionGenShape[] : [];
  const shapes: LinkShape[] = rawShapes.flatMap((shape, index) => {
    const paths = Array.isArray(shape.paths) ? shape.paths : [];
    const firstPath = Array.isArray(paths[0]) ? paths[0] : [];
    const points = firstPath.flatMap((point): Vec2[] => {
      if (!point || typeof point !== "object") return [];
      const value = point as { x?: unknown; y?: unknown };
      return [transformPoint({ x: finite(value.x), y: finite(value.y) }, shape.m, factor)];
    });
    if (points.length < 3) return [];
    return [{
      id: text(shape.id, `shape-${index + 1}`),
      name: `Shape ${index + 1}`,
      type: "polygon" as const,
      linkId: "unassigned",
      points,
      fill: text(shape.color, "rgba(148, 163, 184, 0.65)"),
      plane: finite(shape.plane, 0),
    }];
  });

  const rawImages = Array.isArray(project.images) ? project.images as MotionGenImage[] : [];
  const images: ImageOverlay[] = rawImages.flatMap((image, index) => {
    const dataUrl = text(image.dataUrl, text(image.src, ""));
    if (!dataUrl) return [];
    const matrix: [number, number, number, number, number, number] = Array.isArray(image.m) && image.m.length === 6
      ? image.m.map((value) => finite(value)) as [number, number, number, number, number, number]
      : [1, 0, 0, 1, 0, 0];
    return [{
      id: text(image.id, `image-${index + 1}`),
      name: `Image ${index + 1}`,
      dataUrl,
      width: finite(image.width, 100) * factor,
      height: finite(image.height, 100) * factor,
      transform: matrix,
      opacity: finite(image.opacity, 1),
      locked: false,
    }];
  });

  const now = new Date().toISOString();
  const preservedOnly: string[] = [];
  if (project.geometry && typeof project.geometry === "object") preservedOnly.push("construction geometry");
  if (project.motionSynthesis && typeof project.motionSynthesis === "object") preservedOnly.push("motion-synthesis constraints");
  const importReport: MotionGenImportReport = {
    sourceName: text(project.name, "motiongen"),
    sourceVersion: text(project.version, "unknown"),
    mapped: {
      joints: joints.length,
      links: links.length,
      actuators: actuators.length,
      slots: slots.length,
      cylinders: cylinders.length,
      measurements: measurements.length,
      shapes: shapes.length,
      images: images.length,
    },
    preservedOnly,
    warnings: [
      "Selection, transient UI, plane-order, and unsupported presentation flags are not interpreted as LinkageLab behavior.",
      ...(preservedOnly.length > 0 ? [`${preservedOnly.join(" and ")} remain preserved in the source extension but are not converted into editable LinkageLab entities.`] : []),
      "The complete source object is preserved under extensions.motiongen.preservedSource for audit and future migrations.",
    ],
  };
  return {
    schemaVersion: 1,
    id: `motiongen-import-${Date.now()}`,
    name: "Imported MotionGen project",
    description: `Clean-room import of MotionGen ${text(project.version, "unknown")} JSON. Mapped ${joints.length} joints, ${links.length} links, ${actuators.length} actuators, ${slots.length} slots, ${cylinders.length} cylinders, ${measurements.length} measurements, ${shapes.length} shapes, and ${images.length} images. Coordinates were normalized to millimeters.${preservedOnly.length ? ` Preserved without conversion: ${preservedOnly.join(", ")}.` : ""}`,
    units: "mm",
    joints,
    links,
    actuators,
    shapes,
    geometry: [],
    images,
    slots,
    cylinders,
    measurements,
    extensions: {
      motiongen: {
        source: "motiongen",
        sourceName: text(project.name, "motiongen"),
        sourceVersion: text(project.version, "unknown"),
        importReport,
        preservedSource: structuredClone(project),
      },
    },
    traceJointIds: rawJoints.flatMap((joint, index) => joint.isShowCurve === true ? [text(joint.id, `joint-${index + 1}`)] : []),
    view: { gridSize: 20, snapToGrid: true, showGrid: true, showLabels: false, showTraces: true, viewMode: "standard", background: "light" },
    createdAt: now,
    updatedAt: now,
  };
}

export function simulationToCsv(document: MechanismDocument, simulation: SimulationResult): string {
  const jointHeaders = document.joints.flatMap((joint) => [`${joint.name} x`, `${joint.name} y`]);
  const rows = simulation.samples.map((sample) => [
    sample.time.toFixed(6),
    sample.converged ? "1" : "0",
    sample.residual.toExponential(6),
    ...document.joints.flatMap((joint) => {
      const position = sample.positions[joint.id];
      return [position?.x.toFixed(6) ?? "", position?.y.toFixed(6) ?? ""];
    }),
  ]);
  return [["time", "converged", "residual", ...jointHeaders], ...rows]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","))
    .join("\n");
}
