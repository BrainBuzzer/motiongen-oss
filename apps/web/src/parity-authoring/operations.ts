import type {
  GeometryEntity,
  ImageOverlay,
  Joint,
  Link,
  MechanismDocument,
  Vec2,
} from "@linkagelab/kinematics";
import {
  angleDegrees,
  closestPointOnSegment,
  distance,
  transformPoint,
  transformVector,
} from "./geometry";
import {
  allEntityRefs,
  defaultPresentation,
  getAuthoringExtension,
  materializeAuthoringCompatibilityFields,
  migrateAuthoringDocument,
  presentationKey,
} from "./schema";
import { selectionBounds, uniqueSelection } from "./selection";
import type {
  AngleMeasurementFeature,
  AuthoringDocument,
  AuthoringExtensionV1,
  CylinderFeature,
  DistanceMeasurementFeature,
  EntityPresentation,
  EntityRef,
  IdFactory,
  ImageResizeHandle,
  MeasurementFeature,
  MoveOptions,
  OperationResult,
  SelectionSet,
  SlottedLinkFeature,
  TransformSpec,
  ZOrderDirection,
} from "./types";
import { AUTHORING_EXTENSION_KEY } from "./types";

export interface JointAnchor {
  point: Vec2;
  jointId?: string;
}

export interface DrawSlottedLinkOptions {
  name?: string;
  color?: string;
  width?: number;
  linkThickness?: number;
  idFactory?: IdFactory;
}

export interface DrawCylinderOptions {
  name?: string;
  color?: string;
  stroke?: number;
  minLength?: number;
  maxLength?: number;
  speed?: number;
  bodyRadius?: number;
  rodRadius?: number;
  idFactory?: IdFactory;
}

export interface MeasurementOptions {
  name?: string;
  driving?: boolean;
  offset?: number;
  precision?: number;
  color?: string;
  idFactory?: IdFactory;
}

interface MutableOperation {
  document: AuthoringDocument;
  extension: AuthoringExtensionV1;
  warnings: string[];
}

const defaultIdFactory: IdFactory = (prefix) => {
  const suffix = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${suffix}`;
};

function startOperation(document: MechanismDocument): MutableOperation {
  const next = migrateAuthoringDocument(document);
  return { document: next, extension: structuredClone(getAuthoringExtension(next)), warnings: [] };
}

function finishOperation(operation: MutableOperation, selection: SelectionSet, affected: SelectionSet = selection): OperationResult {
  operation.document.extensions = {
    ...(operation.document.extensions ?? {}),
    [AUTHORING_EXTENSION_KEY]: operation.extension,
  };
  operation.document.updatedAt = new Date().toISOString();
  return {
    document: materializeAuthoringCompatibilityFields(operation.document),
    selection: uniqueSelection(selection),
    affected: uniqueSelection(affected),
    warnings: operation.warnings,
  };
}

function presentationForMutation(operation: MutableOperation, ref: EntityRef): EntityPresentation {
  const key = presentationKey(ref);
  const current = operation.extension.presentation[key] ?? defaultPresentation(operation.document, ref);
  const next = { ...current };
  operation.extension.presentation[key] = next;
  return next;
}

function existingRef(document: MechanismDocument, ref: EntityRef): boolean {
  const extension = getAuthoringExtension(document);
  if (ref.type === "joint") return document.joints.some((item) => item.id === ref.id);
  if (ref.type === "link") return document.links.some((item) => item.id === ref.id);
  if (ref.type === "actuator") return document.actuators.some((item) => item.id === ref.id);
  if (ref.type === "shape") return document.shapes.some((item) => item.id === ref.id);
  if (ref.type === "image") return Boolean(document.images?.some((item) => item.id === ref.id));
  if (ref.type === "geometry") return Boolean(document.geometry?.some((item) => item.id === ref.id));
  if (ref.type === "slot") return extension.slots.some((item) => item.id === ref.id);
  if (ref.type === "cylinder") return extension.cylinders.some((item) => item.id === ref.id);
  return extension.measurements.some((item) => item.id === ref.id);
}

function isLocked(document: MechanismDocument, ref: EntityRef): boolean {
  return defaultPresentation(document, ref).locked;
}

function syncCorePresentation(document: AuthoringDocument, extension: AuthoringExtensionV1, ref: EntityRef, presentation: EntityPresentation): void {
  if (ref.type === "link") {
    const link = document.links.find((item) => item.id === ref.id);
    if (link) {
      link.hidden = presentation.hidden;
      if (presentation.color) link.color = presentation.color;
    }
  } else if (ref.type === "shape") {
    const shape = document.shapes.find((item) => item.id === ref.id);
    if (shape && presentation.color) shape.fill = presentation.color;
  } else if (ref.type === "image") {
    const image = document.images?.find((item) => item.id === ref.id);
    if (image) image.locked = presentation.locked;
  } else if (ref.type === "geometry") {
    const geometry = document.geometry?.find((item) => item.id === ref.id);
    if (geometry) {
      geometry.hidden = presentation.hidden;
      geometry.locked = presentation.locked;
      if (presentation.color) geometry.color = presentation.color;
    }
  } else if (ref.type === "slot") {
    const slot = extension.slots.find((item) => item.id === ref.id);
    if (slot) {
      slot.hidden = presentation.hidden;
      slot.locked = presentation.locked;
      if (presentation.color) slot.color = presentation.color;
    }
  } else if (ref.type === "cylinder") {
    const cylinder = extension.cylinders.find((item) => item.id === ref.id);
    if (cylinder) {
      cylinder.hidden = presentation.hidden;
      cylinder.locked = presentation.locked;
      if (presentation.color) cylinder.color = presentation.color;
    }
  } else if (ref.type === "measurement") {
    const measurement = extension.measurements.find((item) => item.id === ref.id);
    if (measurement) {
      measurement.hidden = presentation.hidden;
      measurement.locked = presentation.locked;
      if (presentation.color) measurement.color = presentation.color;
    }
  }
}

export function setSelectionHidden(document: MechanismDocument, selection: SelectionSet, hidden: boolean): OperationResult {
  const operation = startOperation(document);
  const affected: EntityRef[] = [];
  for (const ref of uniqueSelection(selection)) {
    if (!existingRef(operation.document, ref)) continue;
    const presentation = presentationForMutation(operation, ref);
    presentation.hidden = hidden;
    syncCorePresentation(operation.document, operation.extension, ref, presentation);
    affected.push(ref);
  }
  return finishOperation(operation, selection, affected);
}

export function toggleSelectionHidden(document: MechanismDocument, selection: SelectionSet): OperationResult {
  const refs = uniqueSelection(selection).filter((ref) => existingRef(document, ref));
  const shouldHide = refs.some((ref) => !defaultPresentation(document, ref).hidden);
  return setSelectionHidden(document, refs, shouldHide);
}

export function setSelectionLocked(document: MechanismDocument, selection: SelectionSet, locked: boolean): OperationResult {
  const operation = startOperation(document);
  const affected: EntityRef[] = [];
  for (const ref of uniqueSelection(selection)) {
    if (!existingRef(operation.document, ref)) continue;
    const presentation = presentationForMutation(operation, ref);
    presentation.locked = locked;
    syncCorePresentation(operation.document, operation.extension, ref, presentation);
    affected.push(ref);
  }
  return finishOperation(operation, selection, affected);
}

export function toggleSelectionLocked(document: MechanismDocument, selection: SelectionSet): OperationResult {
  const refs = uniqueSelection(selection).filter((ref) => existingRef(document, ref));
  const shouldLock = refs.some((ref) => !defaultPresentation(document, ref).locked);
  return setSelectionLocked(document, refs, shouldLock);
}

export function setSelectionColor(document: MechanismDocument, selection: SelectionSet, color: string): OperationResult {
  const operation = startOperation(document);
  const affected: EntityRef[] = [];
  for (const ref of uniqueSelection(selection)) {
    if (!existingRef(operation.document, ref)) continue;
    const presentation = presentationForMutation(operation, ref);
    presentation.color = color;
    syncCorePresentation(operation.document, operation.extension, ref, presentation);
    affected.push(ref);
  }
  return finishOperation(operation, selection, affected);
}

export function reorderSelection(document: MechanismDocument, selection: SelectionSet, direction: ZOrderDirection): OperationResult {
  const operation = startOperation(document);
  const refs = uniqueSelection(selection).filter((ref) => existingRef(operation.document, ref));
  const all = allEntityRefs(operation.document);
  const zValues = all.map((ref) => defaultPresentation(operation.document, ref).zIndex);
  const minimum = Math.min(0, ...zValues);
  const maximum = Math.max(0, ...zValues);
  for (const ref of refs) {
    const presentation = presentationForMutation(operation, ref);
    if (direction === "front") presentation.zIndex = maximum + 1;
    else if (direction === "back") presentation.zIndex = minimum - 1;
    else presentation.zIndex += direction === "forward" ? 1 : -1;
  }
  return finishOperation(operation, refs, refs);
}

export function sortRefsByZ(document: MechanismDocument, refs: SelectionSet = allEntityRefs(document)): EntityRef[] {
  return uniqueSelection(refs).sort((left, right) => {
    const delta = defaultPresentation(document, left).zIndex - defaultPresentation(document, right).zIndex;
    return delta || presentationKey(left).localeCompare(presentationKey(right));
  });
}

function jointIdsForRef(document: MechanismDocument, extension: AuthoringExtensionV1, ref: EntityRef): string[] {
  if (ref.type === "joint") return [ref.id];
  if (ref.type === "link") return document.links.find((item) => item.id === ref.id)?.jointIds ?? [];
  if (ref.type === "actuator") {
    const actuator = document.actuators.find((item) => item.id === ref.id);
    if (!actuator) return [];
    return actuator.type === "rotary" ? [actuator.pivotJointId, actuator.drivenJointId] : [actuator.jointAId, actuator.jointBId];
  }
  if (ref.type === "slot") {
    const slot = extension.slots.find((item) => item.id === ref.id);
    return slot ? [...slot.endJointIds, ...slot.sliderJointIds] : [];
  }
  if (ref.type === "cylinder") return extension.cylinders.find((item) => item.id === ref.id)?.jointIds ?? [];
  return [];
}

export function expandRigidMoveSelection(document: MechanismDocument, selection: SelectionSet): { jointIds: Set<string>; linkIds: Set<string> } {
  const extension = getAuthoringExtension(document);
  const refs = uniqueSelection(selection);
  const jointIds = new Set(refs.flatMap((ref) => jointIdsForRef(document, extension, ref)));
  const linkIds = new Set(refs.filter((ref) => ref.type === "link").map((ref) => ref.id));
  let changed = true;
  while (changed) {
    changed = false;
    for (const link of document.links) {
      if (link.kind !== "rigid" || !link.jointIds.some((id) => jointIds.has(id))) continue;
      linkIds.add(link.id);
      for (const jointId of link.jointIds) {
        if (!jointIds.has(jointId)) {
          jointIds.add(jointId);
          changed = true;
        }
      }
    }
  }
  return { jointIds, linkIds };
}

function selectedLinkMove(document: MechanismDocument, selection: SelectionSet): { jointIds: Set<string>; linkIds: Set<string> } {
  const extension = getAuthoringExtension(document);
  const refs = uniqueSelection(selection);
  const linkIds = new Set(refs.filter((ref) => ref.type === "link").map((ref) => ref.id));
  const jointIds = new Set(refs.flatMap((ref) => jointIdsForRef(document, extension, ref)));
  return { jointIds, linkIds };
}

function geometryPointIds(document: MechanismDocument, selection: SelectionSet): Set<string> {
  const selectedIds = new Set(selection.filter((ref) => ref.type === "geometry").map((ref) => ref.id));
  const result = new Set<string>();
  for (const entity of document.geometry ?? []) {
    if (!selectedIds.has(entity.id)) continue;
    if (entity.type === "point") result.add(entity.id);
    else if (entity.type === "line" || entity.type === "segment") { result.add(entity.pointAId); result.add(entity.pointBId); }
    else if (entity.type === "geometry-circle") {
      result.add(entity.centerPointId);
      if (entity.radiusPointId) result.add(entity.radiusPointId);
    } else if (entity.type === "spline") for (const id of entity.pointIds) result.add(id);
  }
  return result;
}

function transformImageMatrix(image: ImageOverlay, spec: TransformSpec): void {
  const [a, b, c, d, e, f] = image.transform;
  const radians = spec.rotationDeg * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const ba = cosine * spec.scaleX;
  const bc = -sine * spec.scaleY;
  const bb = sine * spec.scaleX;
  const bd = cosine * spec.scaleY;
  const center = transformPoint({ x: e, y: f }, spec);
  image.transform = [
    ba * a + bc * b,
    bb * a + bd * b,
    ba * c + bc * d,
    bb * c + bd * d,
    center.x,
    center.y,
  ];
}

export function transformSelection(
  document: MechanismDocument,
  selection: SelectionSet,
  spec: TransformSpec,
  options: MoveOptions = {},
): OperationResult {
  const operation = startOperation(document);
  const refs = uniqueSelection(selection).filter((ref) => existingRef(operation.document, ref));
  const movable = refs.filter((ref) => options.includeLocked || !isLocked(operation.document, ref));
  if (movable.length !== refs.length) operation.warnings.push("Locked objects were left unchanged.");
  const closure = options.preserve === "selected-links"
    ? selectedLinkMove(operation.document, movable)
    : expandRigidMoveSelection(operation.document, movable);
  const blockedJoints = operation.document.joints.filter((joint) => closure.jointIds.has(joint.id) && joint.grounded);
  if (blockedJoints.length > 0 && !options.allowGrounded) {
    operation.warnings.push(`Move blocked: ${blockedJoints.map((joint) => joint.name).join(", ")} ${blockedJoints.length === 1 ? "is" : "are"} grounded.`);
    return finishOperation(operation, refs, []);
  }
  const lockedClosure = [...closure.jointIds].filter((id) => isLocked(operation.document, { type: "joint", id }));
  if (lockedClosure.length > 0 && !options.includeLocked) {
    operation.warnings.push("Move blocked because the rigid component contains a locked joint.");
    return finishOperation(operation, refs, []);
  }

  for (const joint of operation.document.joints) {
    if (!closure.jointIds.has(joint.id)) continue;
    joint.position = transformPoint(joint.position, spec);
    if (joint.slider) {
      joint.slider.origin = transformPoint(joint.slider.origin, spec);
      joint.slider.axis = transformVector(joint.slider.axis, spec);
      const scaleMagnitude = Math.hypot(spec.scaleX, spec.scaleY) / Math.SQRT2;
      if (joint.slider.min !== undefined) joint.slider.min *= scaleMagnitude;
      if (joint.slider.max !== undefined) joint.slider.max *= scaleMagnitude;
    }
  }

  const selectedShapeIds = new Set(movable.filter((ref) => ref.type === "shape").map((ref) => ref.id));
  for (const shape of operation.document.shapes) {
    if (!selectedShapeIds.has(shape.id) && !closure.linkIds.has(shape.linkId)) continue;
    if (isLocked(operation.document, { type: "shape", id: shape.id }) && !options.includeLocked) continue;
    if (shape.type === "polygon") {
      shape.points = shape.points.map((point) => transformPoint(point, spec));
      if (shape.holes) shape.holes = shape.holes.map((ring) => ring.map((point) => transformPoint(point, spec)));
    } else {
      shape.center = transformPoint(shape.center, spec);
      shape.radius *= (Math.abs(spec.scaleX) + Math.abs(spec.scaleY)) / 2;
    }
  }

  const selectedImageIds = new Set(movable.filter((ref) => ref.type === "image").map((ref) => ref.id));
  for (const image of operation.document.images ?? []) {
    if (selectedImageIds.has(image.id)) transformImageMatrix(image, spec);
  }

  const selectedGeometryPointIds = geometryPointIds(operation.document, movable);
  for (const entity of operation.document.geometry ?? []) {
    if (entity.type !== "point" || !selectedGeometryPointIds.has(entity.id)) continue;
    if (entity.construction) {
      operation.warnings.push(`${entity.name} is construction-driven and was not moved directly.`);
    } else {
      entity.position = transformPoint(entity.position, spec);
    }
  }

  const affected: EntityRef[] = [
    ...movable,
    ...[...closure.jointIds].map((id) => ({ type: "joint", id } as const)),
    ...[...closure.linkIds].map((id) => ({ type: "link", id } as const)),
  ];
  return finishOperation(operation, refs, affected);
}

export function moveMechanismSelection(
  document: MechanismDocument,
  selection: SelectionSet,
  delta: Vec2,
  options: MoveOptions = {},
): OperationResult {
  const bounds = selectionBounds(document, selection);
  const origin = bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : { x: 0, y: 0 };
  return transformSelection(document, selection, {
    origin,
    translation: delta,
    rotationDeg: 0,
    scaleX: 1,
    scaleY: 1,
  }, { preserve: "rigid-component", ...options });
}

function imageOperation(document: MechanismDocument, imageId: string): { operation: MutableOperation; image: ImageOverlay | undefined; ref: EntityRef } {
  const operation = startOperation(document);
  const ref: EntityRef = { type: "image", id: imageId };
  return { operation, image: operation.document.images?.find((item) => item.id === imageId), ref };
}

export function setImageOpacity(document: MechanismDocument, imageId: string, opacity: number): OperationResult {
  const { operation, image, ref } = imageOperation(document, imageId);
  if (!image) {
    operation.warnings.push("Image no longer exists.");
    return finishOperation(operation, [], []);
  }
  image.opacity = Math.max(0, Math.min(1, opacity));
  return finishOperation(operation, [ref], [ref]);
}

export function setImageLocked(document: MechanismDocument, imageId: string, locked: boolean): OperationResult {
  return setSelectionLocked(document, [{ type: "image", id: imageId }], locked);
}

export function moveImage(document: MechanismDocument, imageId: string, delta: Vec2): OperationResult {
  const { operation, image, ref } = imageOperation(document, imageId);
  if (!image) {
    operation.warnings.push("Image no longer exists.");
    return finishOperation(operation, [], []);
  }
  if (isLocked(operation.document, ref)) {
    operation.warnings.push("Unlock the image before moving it.");
    return finishOperation(operation, [ref], []);
  }
  image.transform[4] += delta.x;
  image.transform[5] += delta.y;
  return finishOperation(operation, [ref], [ref]);
}

export function rotateImage(document: MechanismDocument, imageId: string, degrees: number): OperationResult {
  const { operation, image, ref } = imageOperation(document, imageId);
  if (!image) {
    operation.warnings.push("Image no longer exists.");
    return finishOperation(operation, [], []);
  }
  if (isLocked(operation.document, ref)) {
    operation.warnings.push("Unlock the image before rotating it.");
    return finishOperation(operation, [ref], []);
  }
  const radians = degrees * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const [a, b, c, d] = image.transform;
  image.transform = [
    cosine * a - sine * b,
    sine * a + cosine * b,
    cosine * c - sine * d,
    sine * c + cosine * d,
    image.transform[4],
    image.transform[5],
  ];
  return finishOperation(operation, [ref], [ref]);
}

export function rotateImageFromPointers(
  document: MechanismDocument,
  imageId: string,
  startPointer: Vec2,
  currentPointer: Vec2,
): OperationResult {
  const image = document.images?.find((item) => item.id === imageId);
  if (!image) return rotateImage(document, imageId, 0);
  const center = { x: image.transform[4], y: image.transform[5] };
  const startAngle = Math.atan2(startPointer.y - center.y, startPointer.x - center.x);
  const currentAngle = Math.atan2(currentPointer.y - center.y, currentPointer.x - center.x);
  return rotateImage(document, imageId, (currentAngle - startAngle) * 180 / Math.PI);
}

export function resizeImageFromHandle(
  document: MechanismDocument,
  imageId: string,
  handle: ImageResizeHandle,
  delta: Vec2,
  keepAspect = false,
): OperationResult {
  const { operation, image, ref } = imageOperation(document, imageId);
  if (!image) {
    operation.warnings.push("Image no longer exists.");
    return finishOperation(operation, [], []);
  }
  if (isLocked(operation.document, ref)) {
    operation.warnings.push("Unlock the image before resizing it.");
    return finishOperation(operation, [ref], []);
  }
  const [a, b, c, d, e, f] = image.transform;
  const currentScaleX = Math.max(1e-9, Math.hypot(a, b));
  const currentScaleY = Math.max(1e-9, Math.hypot(c, d));
  const xAxis = { x: a / currentScaleX, y: b / currentScaleX };
  const yAxis = { x: c / currentScaleY, y: d / currentScaleY };
  const localDeltaX = delta.x * xAxis.x + delta.y * xAxis.y;
  const localDeltaY = delta.x * yAxis.x + delta.y * yAxis.y;
  const horizontalSign = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0;
  const verticalSign = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
  let factorX = horizontalSign === 0 ? 1 : Math.max(0.02, 1 + horizontalSign * localDeltaX / Math.max(1, image.width * currentScaleX));
  let factorY = verticalSign === 0 ? 1 : Math.max(0.02, 1 + verticalSign * localDeltaY / Math.max(1, image.height * currentScaleY));
  if (keepAspect) {
    const factor = horizontalSign === 0 ? factorY : verticalSign === 0 ? factorX : Math.max(factorX, factorY);
    factorX = factor;
    factorY = factor;
  }
  const centerShift = {
    x: xAxis.x * localDeltaX * (horizontalSign === 0 ? 0 : 0.5) + yAxis.x * localDeltaY * (verticalSign === 0 ? 0 : 0.5),
    y: xAxis.y * localDeltaX * (horizontalSign === 0 ? 0 : 0.5) + yAxis.y * localDeltaY * (verticalSign === 0 ? 0 : 0.5),
  };
  image.transform = [a * factorX, b * factorX, c * factorY, d * factorY, e + centerShift.x, f + centerShift.y];
  return finishOperation(operation, [ref], [ref]);
}

export function resetImageTransform(document: MechanismDocument, imageId: string): OperationResult {
  const { operation, image, ref } = imageOperation(document, imageId);
  if (!image) {
    operation.warnings.push("Image no longer exists.");
    return finishOperation(operation, [], []);
  }
  const determinant = image.transform[0] * image.transform[3] - image.transform[1] * image.transform[2];
  image.transform = [1, 0, 0, determinant < 0 ? -1 : 1, image.transform[4], image.transform[5]];
  return finishOperation(operation, [ref], [ref]);
}

function resolveAnchor(
  operation: MutableOperation,
  anchor: JointAnchor,
  idFactory: IdFactory,
  namePrefix = "Joint",
): string {
  if (anchor.jointId) {
    const existing = operation.document.joints.find((joint) => joint.id === anchor.jointId);
    if (!existing) throw new Error(`Joint ${anchor.jointId} does not exist.`);
    return existing.id;
  }
  const id = idFactory("joint");
  operation.document.joints.push({
    id,
    name: `${namePrefix} ${operation.document.joints.length + 1}`,
    position: { ...anchor.point },
    kind: "revolute",
    grounded: false,
  });
  return id;
}

export function drawSlottedLink(
  document: MechanismDocument,
  start: JointAnchor,
  end: JointAnchor,
  options: DrawSlottedLinkOptions = {},
): OperationResult {
  const operation = startOperation(document);
  const makeId = options.idFactory ?? defaultIdFactory;
  const startId = resolveAnchor(operation, start, makeId);
  const endId = resolveAnchor(operation, end, makeId);
  if (startId === endId) throw new Error("A slotted link needs two different endpoints.");
  const linkId = makeId("link");
  const slotId = makeId("slot");
  const color = options.color ?? "#38bdf8";
  const width = Math.max(2, options.width ?? 10);
  operation.document.links.push({
    id: linkId,
    name: options.name ?? `Slotted link ${operation.extension.slots.length + 1}`,
    jointIds: [startId, endId],
    kind: "rigid",
    color,
    thickness: Math.max(width + 8, options.linkThickness ?? 20),
  });
  operation.extension.slots.push({
    id: slotId,
    name: options.name ? `${options.name} slot` : `Slot ${operation.extension.slots.length + 1}`,
    linkId,
    endJointIds: [startId, endId],
    sliderJointIds: [],
    width,
    color,
    hidden: false,
    locked: false,
  });
  const selection: EntityRef[] = [{ type: "slot", id: slotId }];
  return finishOperation(operation, selection, [
    ...selection,
    { type: "link", id: linkId },
    { type: "joint", id: startId },
    { type: "joint", id: endId },
  ]);
}

export function addSlotToLink(
  document: MechanismDocument,
  linkId: string,
  options: Omit<DrawSlottedLinkOptions, "linkThickness"> & { endJointIds?: [string, string] } = {},
): OperationResult {
  const operation = startOperation(document);
  const link = operation.document.links.find((item) => item.id === linkId);
  if (!link || link.jointIds.length < 2) throw new Error("Choose a link with at least two joints.");
  const endJointIds = options.endJointIds ?? [link.jointIds[0]!, link.jointIds.at(-1)!];
  if (!endJointIds.every((id) => link.jointIds.includes(id))) throw new Error("Slot endpoints must belong to the selected link.");
  const makeId = options.idFactory ?? defaultIdFactory;
  const id = makeId("slot");
  operation.extension.slots.push({
    id,
    name: options.name ?? `Slot ${operation.extension.slots.length + 1}`,
    linkId,
    endJointIds,
    sliderJointIds: [],
    width: Math.max(2, options.width ?? Math.max(6, link.thickness * 0.45)),
    color: options.color ?? link.color,
    hidden: false,
    locked: false,
  });
  return finishOperation(operation, [{ type: "slot", id }], [{ type: "slot", id }, { type: "link", id: linkId }]);
}

export function addSliderJointToSlot(
  document: MechanismDocument,
  slotId: string,
  point: Vec2,
  idFactory: IdFactory = defaultIdFactory,
): OperationResult {
  const operation = startOperation(document);
  const slot = operation.extension.slots.find((item) => item.id === slotId);
  if (!slot) throw new Error("Slot no longer exists.");
  if (slot.locked) {
    operation.warnings.push("Unlock the slot before adding a slider joint.");
    return finishOperation(operation, [{ type: "slot", id: slotId }], []);
  }
  const a = operation.document.joints.find((joint) => joint.id === slot.endJointIds[0])?.position;
  const b = operation.document.joints.find((joint) => joint.id === slot.endJointIds[1])?.position;
  if (!a || !b) throw new Error("Slot endpoints are missing.");
  const projection = closestPointOnSegment(point, a, b).point;
  const length = distance(a, b);
  if (length < 1e-9) throw new Error("Slot endpoints cannot overlap.");
  const id = idFactory("joint");
  operation.document.joints.push({
    id,
    name: `Slider ${slot.sliderJointIds.length + 1}`,
    position: projection,
    kind: "prismatic",
    grounded: false,
    slider: {
      origin: { ...a },
      axis: { x: (b.x - a.x) / length, y: (b.y - a.y) / length },
      min: 0,
      max: length,
    },
  });
  slot.sliderJointIds.push(id);
  return finishOperation(operation, [{ type: "joint", id }], [{ type: "joint", id }, { type: "slot", id: slotId }]);
}

export function addJointOnLink(
  document: MechanismDocument,
  linkId: string,
  point: Vec2,
  idFactory: IdFactory = defaultIdFactory,
): OperationResult {
  const operation = startOperation(document);
  const link = operation.document.links.find((item) => item.id === linkId);
  if (!link || link.jointIds.length < 2) throw new Error("Choose a link with at least two joints.");
  if (isLocked(operation.document, { type: "link", id: linkId })) {
    operation.warnings.push("Unlock the link before adding a joint.");
    return finishOperation(operation, [{ type: "link", id: linkId }], []);
  }
  let best: { point: Vec2; distance: number; segment: number } | null = null;
  for (let index = 1; index < link.jointIds.length; index += 1) {
    const a = operation.document.joints.find((joint) => joint.id === link.jointIds[index - 1])?.position;
    const b = operation.document.joints.find((joint) => joint.id === link.jointIds[index])?.position;
    if (!a || !b) continue;
    const candidate = closestPointOnSegment(point, a, b);
    if (!best || candidate.distance < best.distance) best = { point: candidate.point, distance: candidate.distance, segment: index };
  }
  if (!best) throw new Error("The link has no valid segment.");
  const existing = operation.document.joints.find((joint) => link.jointIds.includes(joint.id) && distance(joint.position, best!.point) < 1e-7);
  if (existing) return finishOperation(operation, [{ type: "joint", id: existing.id }], []);
  const id = idFactory("joint");
  operation.document.joints.push({ id, name: `Joint ${operation.document.joints.length + 1}`, position: best.point, kind: "revolute", grounded: false });
  link.jointIds.splice(best.segment, 0, id);
  return finishOperation(operation, [{ type: "joint", id }], [{ type: "joint", id }, { type: "link", id: linkId }]);
}

export function drawCylinder(
  document: MechanismDocument,
  start: JointAnchor,
  end: JointAnchor,
  options: DrawCylinderOptions = {},
): OperationResult {
  const operation = startOperation(document);
  const makeId = options.idFactory ?? defaultIdFactory;
  const startId = resolveAnchor(operation, start, makeId);
  const endId = resolveAnchor(operation, end, makeId);
  if (startId === endId) throw new Error("A cylinder needs two different endpoints.");
  const a = operation.document.joints.find((joint) => joint.id === startId)!.position;
  const b = operation.document.joints.find((joint) => joint.id === endId)!.position;
  const initialLength = Math.max(1e-6, distance(a, b));
  const stroke = Math.max(0, options.stroke ?? initialLength * 0.5);
  const minLength = Math.max(0, options.minLength ?? Math.max(1, initialLength - stroke / 2));
  const maxLength = Math.max(minLength + 1e-6, options.maxLength ?? minLength + Math.max(1, stroke));
  const linkId = makeId("cylinder-link");
  const actuatorId = makeId("cylinder-actuator");
  const cylinderId = makeId("cylinder");
  const color = options.color ?? "#38bdf8";
  operation.document.links.push({
    id: linkId,
    name: options.name ?? `Cylinder ${operation.extension.cylinders.length + 1}`,
    jointIds: [startId, endId],
    kind: "linear",
    color,
    thickness: Math.max(4, (options.bodyRadius ?? 9) * 2),
  });
  operation.document.actuators.push({
    id: actuatorId,
    name: `${options.name ?? `Cylinder ${operation.extension.cylinders.length + 1}`} drive`,
    type: "linear",
    jointAId: startId,
    jointBId: endId,
    speed: options.speed ?? Math.max(1, stroke / 2),
    minLength,
    maxLength,
    phase: 0,
  });
  operation.extension.cylinders.push({
    id: cylinderId,
    name: options.name ?? `Cylinder ${operation.extension.cylinders.length + 1}`,
    jointIds: [startId, endId],
    linkId,
    actuatorId,
    stroke: maxLength - minLength,
    minLength,
    maxLength,
    bodyRadius: Math.max(1, options.bodyRadius ?? 9),
    rodRadius: Math.max(0.5, options.rodRadius ?? 4),
    color,
    hidden: false,
    locked: false,
  });
  const selection: EntityRef[] = [{ type: "cylinder", id: cylinderId }];
  return finishOperation(operation, selection, [
    ...selection,
    { type: "joint", id: startId },
    { type: "joint", id: endId },
    { type: "link", id: linkId },
    { type: "actuator", id: actuatorId },
  ]);
}

function requireJoints(document: MechanismDocument, ids: readonly string[]): Joint[] {
  const joints = ids.map((id) => document.joints.find((joint) => joint.id === id));
  if (joints.some((joint) => !joint)) throw new Error("A measurement anchor joint is missing.");
  return joints as Joint[];
}

export function createDistanceMeasurement(
  document: MechanismDocument,
  jointAId: string,
  jointBId: string,
  options: MeasurementOptions = {},
): OperationResult {
  if (jointAId === jointBId) throw new Error("A distance dimension needs two different joints.");
  const operation = startOperation(document);
  const [a, b] = requireJoints(operation.document, [jointAId, jointBId]);
  const id = (options.idFactory ?? defaultIdFactory)("measurement");
  operation.extension.measurements.push({
    id,
    name: options.name ?? `Distance ${operation.extension.measurements.length + 1}`,
    type: "distance",
    jointIds: [jointAId, jointBId],
    value: distance(a!.position, b!.position),
    driving: options.driving ?? false,
    hidden: false,
    locked: false,
    offset: options.offset ?? 24,
    precision: Math.max(0, Math.min(8, options.precision ?? 2)),
    color: options.color ?? "#f59e0b",
  });
  return finishOperation(operation, [{ type: "measurement", id }]);
}

export function createAngleMeasurement(
  document: MechanismDocument,
  startJointId: string,
  vertexJointId: string,
  endJointId: string,
  options: MeasurementOptions = {},
): OperationResult {
  if (new Set([startJointId, vertexJointId, endJointId]).size < 3) throw new Error("An angle dimension needs three different joints.");
  const operation = startOperation(document);
  const [start, vertex, end] = requireJoints(operation.document, [startJointId, vertexJointId, endJointId]);
  const id = (options.idFactory ?? defaultIdFactory)("measurement");
  operation.extension.measurements.push({
    id,
    name: options.name ?? `Angle ${operation.extension.measurements.length + 1}`,
    type: "angle",
    jointIds: [startJointId, vertexJointId, endJointId],
    valueDeg: angleDegrees(start!.position, vertex!.position, end!.position),
    driving: options.driving ?? false,
    hidden: false,
    locked: false,
    offset: options.offset ?? 28,
    precision: Math.max(0, Math.min(8, options.precision ?? 1)),
    color: options.color ?? "#f59e0b",
  });
  return finishOperation(operation, [{ type: "measurement", id }]);
}

export function measurementValue(document: MechanismDocument, measurement: MeasurementFeature): number | null {
  const joints = measurement.jointIds.map((id) => document.joints.find((joint) => joint.id === id));
  if (joints.some((joint) => !joint)) return null;
  if (measurement.type === "distance") return distance(joints[0]!.position, joints[1]!.position);
  return angleDegrees(joints[0]!.position, joints[1]!.position, joints[2]!.position);
}

export interface MeasurementPatch {
  name?: string;
  driving?: boolean;
  hidden?: boolean;
  locked?: boolean;
  offset?: number;
  precision?: number;
  color?: string;
}

export function updateMeasurement(
  document: MechanismDocument,
  measurementId: string,
  patch: MeasurementPatch,
): OperationResult {
  const operation = startOperation(document);
  const measurement = operation.extension.measurements.find((item) => item.id === measurementId);
  if (!measurement) throw new Error("Measurement no longer exists.");
  if (patch.name !== undefined) measurement.name = patch.name;
  if (patch.driving !== undefined) measurement.driving = patch.driving;
  if (patch.hidden !== undefined) measurement.hidden = patch.hidden;
  if (patch.locked !== undefined) measurement.locked = patch.locked;
  if (patch.offset !== undefined) measurement.offset = patch.offset;
  if (patch.precision !== undefined) measurement.precision = Math.max(0, Math.min(8, Math.round(patch.precision)));
  if (patch.color !== undefined) measurement.color = patch.color;
  const ref: EntityRef = { type: "measurement", id: measurementId };
  const presentation = presentationForMutation(operation, ref);
  presentation.hidden = measurement.hidden;
  presentation.locked = measurement.locked;
  presentation.color = measurement.color;
  return finishOperation(operation, [ref], [ref]);
}

function movableDimensionJoint(operation: MutableOperation, preferred: Joint, fallback: Joint): { moving: Joint | null; fixed: Joint; reverse: boolean } {
  const preferredLocked = preferred.grounded || isLocked(operation.document, { type: "joint", id: preferred.id });
  const fallbackLocked = fallback.grounded || isLocked(operation.document, { type: "joint", id: fallback.id });
  if (!preferredLocked) return { moving: preferred, fixed: fallback, reverse: false };
  if (!fallbackLocked) return { moving: fallback, fixed: preferred, reverse: true };
  return { moving: null, fixed: fallback, reverse: false };
}

export function setMeasurementValue(
  document: MechanismDocument,
  measurementId: string,
  value: number,
): OperationResult {
  const operation = startOperation(document);
  const measurement = operation.extension.measurements.find((item) => item.id === measurementId);
  if (!measurement) throw new Error("Measurement no longer exists.");
  const ref: EntityRef = { type: "measurement", id: measurementId };
  if (measurement.locked) {
    operation.warnings.push("Unlock the dimension before editing its value.");
    return finishOperation(operation, [ref], []);
  }
  if (measurement.type === "distance") {
    const [a, b] = requireJoints(operation.document, measurement.jointIds);
    measurement.value = Math.max(0, value);
    if (measurement.driving) {
      const choice = movableDimensionJoint(operation, b!, a!);
      if (!choice.moving) {
        operation.warnings.push("The driving dimension cannot move two grounded or locked joints.");
      } else {
        const current = { x: choice.moving.position.x - choice.fixed.position.x, y: choice.moving.position.y - choice.fixed.position.y };
        const magnitude = Math.hypot(current.x, current.y);
        const direction = magnitude > 1e-9 ? { x: current.x / magnitude, y: current.y / magnitude } : { x: choice.reverse ? -1 : 1, y: 0 };
        choice.moving.position = {
          x: choice.fixed.position.x + direction.x * measurement.value,
          y: choice.fixed.position.y + direction.y * measurement.value,
        };
      }
    }
  } else {
    const [start, vertex, end] = requireJoints(operation.document, measurement.jointIds);
    measurement.valueDeg = value;
    if (measurement.driving) {
      if (end!.grounded || isLocked(operation.document, { type: "joint", id: end!.id })) {
        operation.warnings.push("The angle endpoint is grounded or locked.");
      } else {
        const radius = Math.max(1e-9, distance(vertex!.position, end!.position));
        const startAngle = Math.atan2(start!.position.y - vertex!.position.y, start!.position.x - vertex!.position.x);
        const target = startAngle + value * Math.PI / 180;
        end!.position = { x: vertex!.position.x + Math.cos(target) * radius, y: vertex!.position.y + Math.sin(target) * radius };
      }
    }
  }
  return finishOperation(operation, [ref], [ref]);
}

export function toggleJointGrounded(document: MechanismDocument, jointId: string): OperationResult {
  const operation = startOperation(document);
  const joint = operation.document.joints.find((item) => item.id === jointId);
  if (!joint) throw new Error("Joint no longer exists.");
  joint.grounded = !joint.grounded;
  const ref: EntityRef = { type: "joint", id: jointId };
  return finishOperation(operation, [ref], [ref]);
}

export function toggleJointTrace(document: MechanismDocument, jointId: string): OperationResult {
  const operation = startOperation(document);
  if (!operation.document.joints.some((joint) => joint.id === jointId)) throw new Error("Joint no longer exists.");
  operation.document.traceJointIds = operation.document.traceJointIds.includes(jointId)
    ? operation.document.traceJointIds.filter((id) => id !== jointId)
    : [...operation.document.traceJointIds, jointId];
  const ref: EntityRef = { type: "joint", id: jointId };
  return finishOperation(operation, [ref], [ref]);
}

export function reverseActuator(document: MechanismDocument, actuatorId: string): OperationResult {
  const operation = startOperation(document);
  const actuator = operation.document.actuators.find((item) => item.id === actuatorId);
  if (!actuator) throw new Error("Actuator no longer exists.");
  if (actuator.type === "rotary") actuator.rpm *= -1;
  else actuator.speed *= -1;
  const ref: EntityRef = { type: "actuator", id: actuatorId };
  return finishOperation(operation, [ref], [ref]);
}

function translatedPoint(point: Vec2, offset: Vec2): Vec2 {
  return { x: point.x + offset.x, y: point.y + offset.y };
}

function refMapForType(
  ref: EntityRef,
  maps: Record<EntityRef["type"], Map<string, string>>,
): EntityRef | null {
  const id = maps[ref.type].get(ref.id);
  return id ? { type: ref.type, id } : null;
}

export function duplicateSelection(
  document: MechanismDocument,
  selection: SelectionSet,
  offset: Vec2 = { x: 20, y: -20 },
  idFactory: IdFactory = defaultIdFactory,
): OperationResult {
  const operation = startOperation(document);
  const refs = uniqueSelection(selection).filter((ref) => existingRef(operation.document, ref));
  const maps: Record<EntityRef["type"], Map<string, string>> = {
    joint: new Map(), link: new Map(), actuator: new Map(), shape: new Map(), image: new Map(),
    geometry: new Map(), slot: new Map(), cylinder: new Map(), measurement: new Map(),
  };
  const affected: EntityRef[] = [];

  const cloneJoint = (jointId: string): string => {
    const prior = maps.joint.get(jointId);
    if (prior) return prior;
    const source = operation.document.joints.find((joint) => joint.id === jointId);
    if (!source) throw new Error(`Joint ${jointId} no longer exists.`);
    const id = idFactory("joint");
    const slider = source.slider ? {
      slider: {
        ...structuredClone(source.slider),
        origin: translatedPoint(source.slider.origin, offset),
      },
    } : {};
    operation.document.joints.push({
      ...structuredClone(source),
      ...slider,
      id,
      name: `${source.name} copy`,
      position: translatedPoint(source.position, offset),
      grounded: false,
    });
    maps.joint.set(jointId, id);
    affected.push({ type: "joint", id });
    return id;
  };

  const linkIds = new Set(refs.filter((ref) => ref.type === "link").map((ref) => ref.id));
  const actuatorIds = new Set(refs.filter((ref) => ref.type === "actuator").map((ref) => ref.id));
  for (const ref of refs) {
    if (ref.type === "joint") cloneJoint(ref.id);
    if (ref.type === "slot") {
      const slot = operation.extension.slots.find((item) => item.id === ref.id);
      if (slot) {
        linkIds.add(slot.linkId);
        [...slot.endJointIds, ...slot.sliderJointIds].forEach(cloneJoint);
      }
    }
    if (ref.type === "cylinder") {
      const cylinder = operation.extension.cylinders.find((item) => item.id === ref.id);
      if (cylinder) {
        linkIds.add(cylinder.linkId);
        actuatorIds.add(cylinder.actuatorId);
        cylinder.jointIds.forEach(cloneJoint);
      }
    }
    if (ref.type === "measurement") {
      operation.extension.measurements.find((item) => item.id === ref.id)?.jointIds.forEach(cloneJoint);
    }
  }

  for (const linkId of linkIds) {
    const source = operation.document.links.find((link) => link.id === linkId);
    if (!source) continue;
    const id = idFactory("link");
    operation.document.links.push({
      ...structuredClone(source),
      id,
      name: `${source.name} copy`,
      jointIds: source.jointIds.map(cloneJoint),
      grounded: false,
    });
    maps.link.set(linkId, id);
    affected.push({ type: "link", id });
  }

  for (const actuatorId of actuatorIds) {
    const source = operation.document.actuators.find((actuator) => actuator.id === actuatorId);
    if (!source) continue;
    const id = idFactory("actuator");
    if (source.type === "rotary") {
      operation.document.actuators.push({
        ...structuredClone(source), id, name: `${source.name} copy`,
        pivotJointId: cloneJoint(source.pivotJointId), drivenJointId: cloneJoint(source.drivenJointId),
      });
    } else {
      operation.document.actuators.push({
        ...structuredClone(source), id, name: `${source.name} copy`,
        jointAId: cloneJoint(source.jointAId), jointBId: cloneJoint(source.jointBId),
      });
    }
    maps.actuator.set(actuatorId, id);
    affected.push({ type: "actuator", id });
  }

  const selectedShapeIds = new Set(refs.filter((ref) => ref.type === "shape").map((ref) => ref.id));
  const shapesToClone = operation.document.shapes.filter((shape) => selectedShapeIds.has(shape.id) || linkIds.has(shape.linkId));
  for (const source of shapesToClone) {
    const id = idFactory("shape");
    if (source.type === "polygon") {
      operation.document.shapes.push({
        ...structuredClone(source), id, name: `${source.name} copy`,
        linkId: maps.link.get(source.linkId) ?? source.linkId,
        points: source.points.map((point) => translatedPoint(point, offset)),
        ...(source.holes ? { holes: source.holes.map((ring) => ring.map((point) => translatedPoint(point, offset))) } : {}),
      });
    } else {
      operation.document.shapes.push({
        ...structuredClone(source), id, name: `${source.name} copy`,
        linkId: maps.link.get(source.linkId) ?? source.linkId,
        center: translatedPoint(source.center, offset),
      });
    }
    maps.shape.set(source.id, id);
    affected.push({ type: "shape", id });
  }

  for (const ref of refs.filter((entry) => entry.type === "image")) {
    const source = operation.document.images?.find((image) => image.id === ref.id);
    if (!source) continue;
    const id = idFactory("image");
    const clone = structuredClone(source);
    clone.id = id;
    clone.name = `${source.name} copy`;
    clone.transform[4] += offset.x;
    clone.transform[5] += offset.y;
    operation.document.images ??= [];
    operation.document.images.push(clone);
    maps.image.set(source.id, id);
    affected.push({ type: "image", id });
  }

  const requestedGeometry = new Set(refs.filter((ref) => ref.type === "geometry").map((ref) => ref.id));
  for (const entity of operation.document.geometry ?? []) {
    if (!requestedGeometry.has(entity.id)) continue;
    if (entity.type === "line" || entity.type === "segment") { requestedGeometry.add(entity.pointAId); requestedGeometry.add(entity.pointBId); }
    else if (entity.type === "geometry-circle") {
      requestedGeometry.add(entity.centerPointId);
      if (entity.radiusPointId) requestedGeometry.add(entity.radiusPointId);
    } else if (entity.type === "spline") entity.pointIds.forEach((id) => requestedGeometry.add(id));
  }
  const geometrySources = (operation.document.geometry ?? []).filter((entity) => requestedGeometry.has(entity.id));
  for (const source of geometrySources) maps.geometry.set(source.id, idFactory("geometry"));
  for (const source of geometrySources) {
    const id = maps.geometry.get(source.id)!;
    let clone: GeometryEntity;
    if (source.type === "point") {
      clone = {
        ...structuredClone(source), id, name: `${source.name} copy`,
        position: translatedPoint(source.position, offset),
      };
    } else if (source.type === "line" || source.type === "segment") {
      clone = {
        ...structuredClone(source), id, name: `${source.name} copy`,
        pointAId: maps.geometry.get(source.pointAId) ?? source.pointAId,
        pointBId: maps.geometry.get(source.pointBId) ?? source.pointBId,
      };
    } else if (source.type === "geometry-circle") {
      clone = {
        ...structuredClone(source), id, name: `${source.name} copy`,
        centerPointId: maps.geometry.get(source.centerPointId) ?? source.centerPointId,
        ...(source.radiusPointId ? { radiusPointId: maps.geometry.get(source.radiusPointId) ?? source.radiusPointId } : {}),
      };
    } else if (source.type === "spline") {
      clone = {
        ...structuredClone(source), id, name: `${source.name} copy`,
        pointIds: source.pointIds.map((pointId: string) => maps.geometry.get(pointId) ?? pointId),
      };
    } else {
      continue;
    }
    operation.document.geometry ??= [];
    operation.document.geometry.push(clone);
    affected.push({ type: "geometry", id });
  }

  for (const ref of refs.filter((entry) => entry.type === "slot")) {
    const source = operation.extension.slots.find((item) => item.id === ref.id);
    if (!source) continue;
    const id = idFactory("slot");
    operation.extension.slots.push({
      ...structuredClone(source), id, name: `${source.name} copy`,
      linkId: maps.link.get(source.linkId) ?? source.linkId,
      endJointIds: source.endJointIds.map(cloneJoint) as [string, string],
      sliderJointIds: source.sliderJointIds.map(cloneJoint),
    });
    maps.slot.set(source.id, id);
    affected.push({ type: "slot", id });
  }
  for (const ref of refs.filter((entry) => entry.type === "cylinder")) {
    const source = operation.extension.cylinders.find((item) => item.id === ref.id);
    if (!source) continue;
    const id = idFactory("cylinder");
    operation.extension.cylinders.push({
      ...structuredClone(source), id, name: `${source.name} copy`,
      jointIds: source.jointIds.map(cloneJoint) as [string, string],
      linkId: maps.link.get(source.linkId) ?? source.linkId,
      actuatorId: maps.actuator.get(source.actuatorId) ?? source.actuatorId,
    });
    maps.cylinder.set(source.id, id);
    affected.push({ type: "cylinder", id });
  }
  for (const ref of refs.filter((entry) => entry.type === "measurement")) {
    const source = operation.extension.measurements.find((item) => item.id === ref.id);
    if (!source) continue;
    const id = idFactory("measurement");
    if (source.type === "distance") {
      operation.extension.measurements.push({ ...structuredClone(source), id, name: `${source.name} copy`, jointIds: source.jointIds.map(cloneJoint) as [string, string] });
    } else {
      operation.extension.measurements.push({ ...structuredClone(source), id, name: `${source.name} copy`, jointIds: source.jointIds.map(cloneJoint) as [string, string, string] });
    }
    maps.measurement.set(source.id, id);
    affected.push({ type: "measurement", id });
  }

  const maxZ = Math.max(0, ...allEntityRefs(operation.document).map((ref) => defaultPresentation(operation.document, ref).zIndex));
  let zOffset = 1;
  for (const ref of refs) {
    const mapped = refMapForType(ref, maps);
    if (!mapped) continue;
    const sourcePresentation = defaultPresentation(operation.document, ref);
    operation.extension.presentation[presentationKey(mapped)] = { ...sourcePresentation, zIndex: maxZ + zOffset };
    zOffset += 1;
  }
  const nextSelection = refs.flatMap((ref) => {
    const mapped = refMapForType(ref, maps);
    return mapped ? [mapped] : [];
  });
  return finishOperation(operation, nextSelection, affected);
}

export function deleteEntities(document: MechanismDocument, selection: SelectionSet): OperationResult {
  const operation = startOperation(document);
  const refs = uniqueSelection(selection).filter((ref) => existingRef(operation.document, ref));
  const ids = Object.fromEntries([
    "joint", "link", "actuator", "shape", "image", "geometry", "slot", "cylinder", "measurement",
  ].map((type) => [type, new Set(refs.filter((ref) => ref.type === type).map((ref) => ref.id))])) as Record<EntityRef["type"], Set<string>>;

  for (const cylinder of operation.extension.cylinders) {
    if (!ids.cylinder.has(cylinder.id)) continue;
    ids.link.add(cylinder.linkId);
    ids.actuator.add(cylinder.actuatorId);
  }
  for (const jointId of ids.joint) {
    for (const actuator of operation.document.actuators) {
      const touches = actuator.type === "rotary"
        ? actuator.pivotJointId === jointId || actuator.drivenJointId === jointId
        : actuator.jointAId === jointId || actuator.jointBId === jointId;
      if (touches) ids.actuator.add(actuator.id);
    }
  }
  operation.document.joints = operation.document.joints.filter((joint) => !ids.joint.has(joint.id));
  operation.document.links = operation.document.links
    .filter((link) => !ids.link.has(link.id))
    .map((link) => ({ ...link, jointIds: link.jointIds.filter((id) => !ids.joint.has(id)) }))
    .filter((link) => link.jointIds.length >= 2);
  const survivingLinkIds = new Set(operation.document.links.map((link) => link.id));
  operation.document.actuators = operation.document.actuators.filter((actuator) => {
    if (ids.actuator.has(actuator.id)) return false;
    const referenced = actuator.type === "rotary"
      ? [actuator.pivotJointId, actuator.drivenJointId]
      : [actuator.jointAId, actuator.jointBId];
    return referenced.every((id) => operation.document.joints.some((joint) => joint.id === id));
  });
  operation.document.shapes = operation.document.shapes
    .filter((shape) => !ids.shape.has(shape.id))
    .map((shape) => survivingLinkIds.has(shape.linkId) || shape.linkId === "unassigned" ? shape : { ...shape, linkId: "unassigned" });
  if (operation.document.images) operation.document.images = operation.document.images.filter((image) => !ids.image.has(image.id));
  if (operation.document.geometry) operation.document.geometry = operation.document.geometry.filter((entity) => !ids.geometry.has(entity.id));
  operation.document.traceJointIds = operation.document.traceJointIds.filter((id) => !ids.joint.has(id));
  const survivingJointIds = new Set(operation.document.joints.map((joint) => joint.id));
  operation.extension.slots = operation.extension.slots.filter((slot) =>
    !ids.slot.has(slot.id) && survivingLinkIds.has(slot.linkId) && slot.endJointIds.every((id) => survivingJointIds.has(id)));
  operation.extension.cylinders = operation.extension.cylinders.filter((cylinder) =>
    !ids.cylinder.has(cylinder.id) && cylinder.jointIds.every((id) => survivingJointIds.has(id))
    && survivingLinkIds.has(cylinder.linkId) && operation.document.actuators.some((actuator) => actuator.id === cylinder.actuatorId));
  operation.extension.measurements = operation.extension.measurements.filter((measurement) =>
    !ids.measurement.has(measurement.id) && measurement.jointIds.every((id) => survivingJointIds.has(id)));
  for (const ref of refs) delete operation.extension.presentation[presentationKey(ref)];
  return finishOperation(operation, [], refs);
}
