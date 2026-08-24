import type { MechanismDocument, Vec2 } from "./types.js";
import { add, degToRad, rotate, sub } from "./vector.js";

export interface TransformSpec {
  origin: Vec2;
  translation: Vec2;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
}

function transformPoint(point: Vec2, spec: TransformSpec): Vec2 {
  const local = sub(point, spec.origin);
  const scaled = { x: local.x * spec.scaleX, y: local.y * spec.scaleY };
  return add(add(spec.origin, rotate(scaled, degToRad(spec.rotationDeg))), spec.translation);
}

function transformVector(vector: Vec2, spec: TransformSpec): Vec2 {
  return rotate({ x: vector.x * spec.scaleX, y: vector.y * spec.scaleY }, degToRad(spec.rotationDeg));
}

export function transformMechanism(
  source: MechanismDocument,
  spec: TransformSpec,
  entityIds?: string[],
): MechanismDocument {
  const document = structuredClone(source);
  const requested = entityIds ? new Set(entityIds) : null;
  const jointIds = new Set<string>();
  if (!requested) {
    for (const joint of document.joints) jointIds.add(joint.id);
  } else {
    for (const joint of document.joints) if (requested.has(joint.id)) jointIds.add(joint.id);
    for (const link of document.links) {
      if (requested.has(link.id)) for (const jointId of link.jointIds) jointIds.add(jointId);
    }
  }

  for (const joint of document.joints) {
    if (!jointIds.has(joint.id)) continue;
    joint.position = transformPoint(joint.position, spec);
    if (joint.slider) {
      joint.slider.origin = transformPoint(joint.slider.origin, spec);
      joint.slider.axis = transformVector(joint.slider.axis, spec);
      const scaleMagnitude = Math.hypot(spec.scaleX, spec.scaleY) / Math.SQRT2;
      if (joint.slider.min !== undefined) joint.slider.min *= scaleMagnitude;
      if (joint.slider.max !== undefined) joint.slider.max *= scaleMagnitude;
    }
  }

  for (const shape of document.shapes) {
    if (requested && !requested.has(shape.id) && !(shape.linkId && requested.has(shape.linkId))) continue;
    if (shape.type === "polygon") {
      shape.points = shape.points.map((point) => transformPoint(point, spec));
    } else {
      shape.center = transformPoint(shape.center, spec);
      shape.radius *= (Math.abs(spec.scaleX) + Math.abs(spec.scaleY)) / 2;
    }
  }

  if (document.geometry) {
    for (const entity of document.geometry) {
      if (requested && !requested.has(entity.id)) continue;
      if (entity.type === "point" && !entity.construction) entity.position = transformPoint(entity.position, spec);
      if (entity.type === "geometry-circle" && entity.radius !== undefined) {
        entity.radius *= (Math.abs(spec.scaleX) + Math.abs(spec.scaleY)) / 2;
      }
    }
  }
  if (document.images) {
    for (const image of document.images) {
      if (requested && !requested.has(image.id)) continue;
      const [a, b, c, d, e, f] = image.transform;
      const xBasis = transformVector({ x: a, y: b }, spec);
      const yBasis = transformVector({ x: c, y: d }, spec);
      const translated = transformPoint({ x: e, y: f }, spec);
      image.transform = [xBasis.x, xBasis.y, yBasis.x, yBasis.y, translated.x, translated.y];
    }
  }
  const lengthScale = (Math.abs(spec.scaleX) + Math.abs(spec.scaleY)) / 2;
  for (const cylinder of document.cylinders ?? []) {
    if (requested && !requested.has(cylinder.id)) continue;
    cylinder.stroke *= lengthScale;
    cylinder.minLength *= lengthScale;
    cylinder.maxLength *= lengthScale;
  }
  for (const measurement of document.measurements ?? []) {
    if (requested && !requested.has(measurement.id)) continue;
    if (measurement.type === "distance" && measurement.value !== undefined) measurement.value *= lengthScale;
  }
  document.updatedAt = new Date().toISOString();
  return document;
}

export const mirrorHorizontal = (document: MechanismDocument, origin: Vec2, entityIds?: string[]): MechanismDocument =>
  transformMechanism(document, { origin, translation: { x: 0, y: 0 }, scaleX: -1, scaleY: 1, rotationDeg: 0 }, entityIds);

export const mirrorVertical = (document: MechanismDocument, origin: Vec2, entityIds?: string[]): MechanismDocument =>
  transformMechanism(document, { origin, translation: { x: 0, y: 0 }, scaleX: 1, scaleY: -1, rotationDeg: 0 }, entityIds);
