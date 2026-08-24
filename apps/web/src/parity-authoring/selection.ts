import { resolveGeometry, type GeometryEntity, type MechanismDocument, type Vec2 } from "@linkagelab/kinematics";
import {
  boundsFromPoints,
  distance,
  expandRect,
  imageCorners,
  normalizeRect,
  pointInPolygon,
  pointInRect,
  polygonIntersectsRect,
  rectContainsRect,
  rectsIntersect,
  segmentIntersectsRect,
} from "./geometry";
import { allEntityRefs, defaultPresentation, getAuthoringExtension, presentationKey } from "./schema";
import type { EntityRef, MarqueeGesture, Rect, SelectionCombineMode, SelectionSet } from "./types";

export type EntityPrimitive =
  | { kind: "point"; point: Vec2; radius: number }
  | { kind: "polyline"; points: Vec2[]; width: number }
  | { kind: "polygon"; points: Vec2[] }
  | { kind: "circle"; center: Vec2; radius: number };

interface GeometryContext {
  positions: Record<string, Vec2>;
  resolvedGeometry: GeometryEntity[];
  geometryPoints: Map<string, Vec2>;
}

function createContext(document: MechanismDocument, positions?: Record<string, Vec2>): GeometryContext {
  const resolvedGeometry = resolveGeometry(document.geometry ?? []).entities;
  return {
    positions: positions ?? Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position])),
    resolvedGeometry,
    geometryPoints: new Map(resolvedGeometry.flatMap((entity) => entity.type === "point" ? [[entity.id, entity.position] as const] : [])),
  };
}

function pointForJoint(context: GeometryContext, id: string): Vec2 | undefined {
  return context.positions[id];
}

function geometryPrimitives(entity: GeometryEntity, context: GeometryContext): EntityPrimitive[] {
  if (entity.type === "point") return [{ kind: "point", point: entity.position, radius: 5 }];
  if (entity.type === "line" || entity.type === "segment") {
    const a = context.geometryPoints.get(entity.pointAId);
    const b = context.geometryPoints.get(entity.pointBId);
    if (!a || !b) return [];
    if (entity.type === "segment") return [{ kind: "polyline", points: [a, b], width: entity.width }];
    const delta = { x: b.x - a.x, y: b.y - a.y };
    return [{ kind: "polyline", points: [
      { x: a.x - delta.x * 1_000, y: a.y - delta.y * 1_000 },
      { x: b.x + delta.x * 1_000, y: b.y + delta.y * 1_000 },
    ], width: entity.width }];
  }
  if (entity.type === "geometry-circle") {
    const center = context.geometryPoints.get(entity.centerPointId);
    const radiusPoint = entity.radiusPointId ? context.geometryPoints.get(entity.radiusPointId) : undefined;
    if (!center) return [];
    return [{ kind: "circle", center, radius: radiusPoint ? distance(center, radiusPoint) : entity.radius ?? 0 }];
  }
  if (entity.type === "spline") {
    const points = entity.pointIds.flatMap((id: string) => context.geometryPoints.get(id) ? [context.geometryPoints.get(id)!] : []);
    return points.length > 1
      ? [entity.closed ? { kind: "polygon", points } : { kind: "polyline", points, width: entity.width }]
      : [];
  }
  return [];
}

function primitivesForEntityWithContext(document: MechanismDocument, ref: EntityRef, context: GeometryContext): EntityPrimitive[] {
  const extension = getAuthoringExtension(document);
  if (ref.type === "joint") {
    const point = pointForJoint(context, ref.id);
    return point ? [{ kind: "point", point, radius: 8 }] : [];
  }
  if (ref.type === "link") {
    const link = document.links.find((item) => item.id === ref.id);
    if (!link) return [];
    const points = link.jointIds.flatMap((id) => pointForJoint(context, id) ? [pointForJoint(context, id)!] : []);
    return points.length > 1 ? [{ kind: "polyline", points, width: link.thickness }] : [];
  }
  if (ref.type === "actuator") {
    const actuator = document.actuators.find((item) => item.id === ref.id);
    if (!actuator) return [];
    if (actuator.type === "rotary") {
      const pivot = pointForJoint(context, actuator.pivotJointId);
      const driven = pointForJoint(context, actuator.drivenJointId);
      const primitives: EntityPrimitive[] = [];
      if (pivot) primitives.push({ kind: "circle", center: pivot, radius: 20 });
      if (pivot && driven) primitives.push({ kind: "polyline", points: [pivot, driven], width: 4 });
      return primitives;
    }
    const a = pointForJoint(context, actuator.jointAId);
    const b = pointForJoint(context, actuator.jointBId);
    return a && b ? [{ kind: "polyline", points: [a, b], width: 8 }] : [];
  }
  if (ref.type === "shape") {
    const shape = document.shapes.find((item) => item.id === ref.id);
    if (!shape) return [];
    return shape.type === "circle"
      ? [{ kind: "circle", center: shape.center, radius: shape.radius }]
      : [{ kind: "polygon", points: shape.points }];
  }
  if (ref.type === "image") {
    const image = document.images?.find((item) => item.id === ref.id);
    return image ? [{ kind: "polygon", points: [...imageCorners(image)] }] : [];
  }
  if (ref.type === "geometry") {
    const entity = context.resolvedGeometry.find((item) => item.id === ref.id);
    return entity ? geometryPrimitives(entity, context) : [];
  }
  if (ref.type === "slot") {
    const slot = extension.slots.find((item) => item.id === ref.id);
    if (!slot) return [];
    const a = pointForJoint(context, slot.endJointIds[0]);
    const b = pointForJoint(context, slot.endJointIds[1]);
    return a && b ? [{ kind: "polyline", points: [a, b], width: slot.width }] : [];
  }
  if (ref.type === "cylinder") {
    const cylinder = extension.cylinders.find((item) => item.id === ref.id);
    if (!cylinder) return [];
    const a = pointForJoint(context, cylinder.jointIds[0]);
    const b = pointForJoint(context, cylinder.jointIds[1]);
    return a && b ? [{ kind: "polyline", points: [a, b], width: cylinder.bodyRadius * 2 }] : [];
  }
  const measurement = extension.measurements.find((item) => item.id === ref.id);
  if (!measurement) return [];
  const points = measurement.jointIds.flatMap((id) => pointForJoint(context, id) ? [pointForJoint(context, id)!] : []);
  return points.length > 1 ? [{ kind: "polyline", points, width: 3 }] : [];
}

export function primitivesForEntity(
  document: MechanismDocument,
  ref: EntityRef,
  positions?: Record<string, Vec2>,
): EntityPrimitive[] {
  return primitivesForEntityWithContext(document, ref, createContext(document, positions));
}

export function primitiveBounds(primitive: EntityPrimitive): Rect | null {
  if (primitive.kind === "point") {
    return expandRect({ minX: primitive.point.x, minY: primitive.point.y, maxX: primitive.point.x, maxY: primitive.point.y }, primitive.radius);
  }
  if (primitive.kind === "circle") {
    return expandRect({ minX: primitive.center.x, minY: primitive.center.y, maxX: primitive.center.x, maxY: primitive.center.y }, primitive.radius);
  }
  const bounds = boundsFromPoints(primitive.points);
  return bounds && primitive.kind === "polyline" ? expandRect(bounds, primitive.width / 2) : bounds;
}

function primitiveContained(primitive: EntityPrimitive, rect: Rect): boolean {
  const bounds = primitiveBounds(primitive);
  return Boolean(bounds && rectContainsRect(rect, bounds));
}

function circleIntersectsRect(center: Vec2, radius: number, rect: Rect): boolean {
  const nearestX = Math.max(rect.minX, Math.min(rect.maxX, center.x));
  const nearestY = Math.max(rect.minY, Math.min(rect.maxY, center.y));
  return Math.hypot(center.x - nearestX, center.y - nearestY) <= radius;
}

function primitiveIntersects(primitive: EntityPrimitive, rect: Rect): boolean {
  const bounds = primitiveBounds(primitive);
  if (!bounds || !rectsIntersect(bounds, rect)) return false;
  if (primitive.kind === "point") return circleIntersectsRect(primitive.point, primitive.radius, rect);
  if (primitive.kind === "circle") return circleIntersectsRect(primitive.center, primitive.radius, rect);
  if (primitive.kind === "polygon") return polygonIntersectsRect(primitive.points, rect);
  const hitRect = expandRect(rect, primitive.width / 2);
  for (let index = 1; index < primitive.points.length; index += 1) {
    const a = primitive.points[index - 1];
    const b = primitive.points[index];
    if (a && b && segmentIntersectsRect(a, b, hitRect)) return true;
  }
  return false;
}

export function entityBounds(document: MechanismDocument, ref: EntityRef, positions?: Record<string, Vec2>): Rect | null {
  const primitives = primitivesForEntity(document, ref, positions);
  const bounds = primitives.flatMap((primitive) => {
    const value = primitiveBounds(primitive);
    return value ? [value] : [];
  });
  if (bounds.length === 0) return null;
  return bounds.reduce((result, candidate) => ({
    minX: Math.min(result.minX, candidate.minX),
    minY: Math.min(result.minY, candidate.minY),
    maxX: Math.max(result.maxX, candidate.maxX),
    maxY: Math.max(result.maxY, candidate.maxY),
  }));
}

export function selectionBounds(document: MechanismDocument, selection: SelectionSet, positions?: Record<string, Vec2>): Rect | null {
  const bounds = selection.flatMap((ref) => {
    const value = entityBounds(document, ref, positions);
    return value ? [value] : [];
  });
  if (bounds.length === 0) return null;
  return bounds.reduce((result, candidate) => ({
    minX: Math.min(result.minX, candidate.minX),
    minY: Math.min(result.minY, candidate.minY),
    maxX: Math.max(result.maxX, candidate.maxX),
    maxY: Math.max(result.maxY, candidate.maxY),
  }));
}

export interface MarqueeSelectionOptions {
  positions?: Record<string, Vec2>;
  types?: readonly EntityRef["type"][];
  includeLocked?: boolean;
}

/**
 * CAD selection semantics: left-to-right requires full containment; a
 * right-to-left crossing window selects any actual primitive intersection.
 */
export function selectInMarquee(
  document: MechanismDocument,
  gesture: MarqueeGesture,
  options: MarqueeSelectionOptions = {},
): EntityRef[] {
  const rect = normalizeRect(gesture.start, gesture.current);
  const typeSet = options.types ? new Set(options.types) : null;
  const context = createContext(document, options.positions);
  return allEntityRefs(document).filter((ref) => {
    if (typeSet && !typeSet.has(ref.type)) return false;
    const presentation = defaultPresentation(document, ref);
    if (presentation.hidden || (!options.includeLocked && presentation.locked)) return false;
    const primitives = primitivesForEntityWithContext(document, ref, context);
    if (primitives.length === 0) return false;
    return gesture.mode === "window"
      ? primitives.every((primitive) => primitiveContained(primitive, rect))
      : primitives.some((primitive) => primitiveIntersects(primitive, rect));
  });
}

export function sameEntity(left: EntityRef, right: EntityRef): boolean {
  return left.type === right.type && left.id === right.id;
}

export function uniqueSelection(selection: SelectionSet): EntityRef[] {
  const seen = new Set<string>();
  return selection.filter((ref) => {
    const key = presentationKey(ref);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map((ref) => ({ ...ref }));
}

export function combineSelection(current: SelectionSet, incoming: SelectionSet, mode: SelectionCombineMode): EntityRef[] {
  const before = uniqueSelection(current);
  const next = uniqueSelection(incoming);
  const nextKeys = new Set(next.map(presentationKey));
  if (mode === "replace") return next;
  if (mode === "add") return uniqueSelection([...before, ...next]);
  if (mode === "subtract") return before.filter((ref) => !nextKeys.has(presentationKey(ref)));
  const beforeKeys = new Set(before.map(presentationKey));
  return [
    ...before.filter((ref) => !nextKeys.has(presentationKey(ref))),
    ...next.filter((ref) => !beforeKeys.has(presentationKey(ref))),
  ];
}

export function selectionModeFromModifiers(modifiers: { shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }): SelectionCombineMode {
  if (modifiers.altKey) return "subtract";
  if (modifiers.shiftKey) return "toggle";
  if (modifiers.metaKey || modifiers.ctrlKey) return "add";
  return "replace";
}

function pointHitsPrimitive(point: Vec2, primitive: EntityPrimitive, tolerance: number): boolean {
  if (primitive.kind === "point") return distance(point, primitive.point) <= primitive.radius + tolerance;
  if (primitive.kind === "circle") return Math.abs(distance(point, primitive.center) - primitive.radius) <= tolerance || distance(point, primitive.center) <= primitive.radius;
  if (primitive.kind === "polygon") return pointInPolygon(point, primitive.points);
  for (let index = 1; index < primitive.points.length; index += 1) {
    const a = primitive.points[index - 1];
    const b = primitive.points[index];
    if (!a || !b) continue;
    const lengthSquared = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
    const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSquared));
    const projected = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    if (distance(point, projected) <= primitive.width / 2 + tolerance) return true;
  }
  return false;
}

/** Returns topmost first, using extension z-order across entity kinds. */
export function hitTestEntities(
  document: MechanismDocument,
  point: Vec2,
  tolerance = 5,
  positions?: Record<string, Vec2>,
): EntityRef[] {
  const context = createContext(document, positions);
  return allEntityRefs(document)
    .filter((ref) => !defaultPresentation(document, ref).hidden)
    .filter((ref) => primitivesForEntityWithContext(document, ref, context).some((primitive) => pointHitsPrimitive(point, primitive, tolerance)))
    .sort((left, right) => defaultPresentation(document, right).zIndex - defaultPresentation(document, left).zIndex);
}
