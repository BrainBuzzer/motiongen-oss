import type { MechanismDocument } from "@linkagelab/kinematics";
import {
  AUTHORING_EXTENSION_KEY,
  AUTHORING_EXTENSION_VERSION,
  type AngleMeasurementFeature,
  type AuthoringDocument,
  type AuthoringExtensionV1,
  type CylinderFeature,
  type DistanceMeasurementFeature,
  type EntityPresentation,
  type EntityRef,
  type MeasurementFeature,
  type SlottedLinkFeature,
} from "./types";

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const asString = (value: unknown, fallback = ""): string => typeof value === "string" ? value : fallback;
const asFinite = (value: unknown, fallback: number): number => typeof value === "number" && Number.isFinite(value) ? value : fallback;
const asBoolean = (value: unknown, fallback = false): boolean => typeof value === "boolean" ? value : fallback;
const asStringArray = (value: unknown): string[] => Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];

function pair(value: unknown): [string, string] | null {
  const entries = asStringArray(value);
  return entries[0] && entries[1] ? [entries[0], entries[1]] : null;
}

function triple(value: unknown): [string, string, string] | null {
  const entries = asStringArray(value);
  return entries[0] && entries[1] && entries[2] ? [entries[0], entries[1], entries[2]] : null;
}

function sanitizePresentation(value: unknown): Record<string, EntityPresentation> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([key, raw], index) => {
    if (!isRecord(raw)) return [];
    const color = typeof raw.color === "string" ? { color: raw.color } : {};
    return [[key, {
      zIndex: asFinite(raw.zIndex, index),
      hidden: asBoolean(raw.hidden),
      locked: asBoolean(raw.locked),
      ...color,
    } satisfies EntityPresentation]];
  }));
}

function linkedId(document: MechanismDocument, endJointIds: [string, string]): string {
  return document.links.find((link) => endJointIds.every((id) => link.jointIds.includes(id)))?.id ?? "";
}

function sanitizeSlot(value: unknown, index: number, document: MechanismDocument): SlottedLinkFeature | null {
  if (!isRecord(value)) return null;
  const endJointIds = pair(value.endJointIds ?? value.jointIds);
  if (!endJointIds) return null;
  const linkId = asString(value.linkId, linkedId(document, endJointIds));
  const link = document.links.find((entry) => entry.id === linkId);
  return {
    id: asString(value.id, `slot-${index + 1}`),
    name: asString(value.name, `Slot ${index + 1}`),
    linkId,
    endJointIds,
    sliderJointIds: asStringArray(value.sliderJointIds ?? value.jointIds).filter((id) => !endJointIds.includes(id)),
    width: Math.max(1, asFinite(value.width, Math.max(6, (link?.thickness ?? 20) * 0.45))),
    color: asString(value.color, link?.color ?? "#38bdf8"),
    hidden: asBoolean(value.hidden ?? value.isHidden),
    locked: asBoolean(value.locked ?? value.isLocked),
  };
}

function findLinearPair(document: MechanismDocument, jointIds: [string, string]): { linkId: string; actuatorId: string } {
  const linkId = document.links.find((link) => link.kind === "linear" && jointIds.every((id) => link.jointIds.includes(id)))?.id ?? "";
  const actuatorId = document.actuators.find((actuator) => actuator.type === "linear" && jointIds.every((id) => actuator.jointAId === id || actuator.jointBId === id))?.id ?? "";
  return { linkId, actuatorId };
}

function sanitizeCylinder(value: unknown, index: number, document: MechanismDocument): CylinderFeature | null {
  if (!isRecord(value)) return null;
  const jointIds = pair(value.jointIds);
  if (!jointIds) return null;
  const found = findLinearPair(document, jointIds);
  const minLength = Math.max(0, asFinite(value.minLength ?? value.min, 0));
  const maxLength = Math.max(minLength, asFinite(value.maxLength ?? value.max, minLength + Math.max(1, asFinite(value.stroke, 100))));
  return {
    id: asString(value.id, `cylinder-${index + 1}`),
    name: asString(value.name, `Cylinder ${index + 1}`),
    jointIds,
    linkId: asString(value.linkId, found.linkId),
    actuatorId: asString(value.actuatorId, found.actuatorId),
    stroke: Math.max(0, asFinite(value.stroke, maxLength - minLength)),
    minLength,
    maxLength,
    bodyRadius: Math.max(1, asFinite(value.bodyRadius, 9)),
    rodRadius: Math.max(0.5, asFinite(value.rodRadius, 4)),
    color: asString(value.color, "#38bdf8"),
    hidden: asBoolean(value.hidden ?? value.isHidden),
    locked: asBoolean(value.locked ?? value.isLocked),
  };
}

function sanitizeMeasurement(value: unknown, index: number): MeasurementFeature | null {
  if (!isRecord(value)) return null;
  const base = {
    id: asString(value.id, `measurement-${index + 1}`),
    name: asString(value.name, `Dimension ${index + 1}`),
    driving: asBoolean(value.driving),
    hidden: asBoolean(value.hidden ?? value.isHidden),
    locked: asBoolean(value.locked ?? value.isLocked),
    offset: asFinite(value.offset, 24),
    precision: Math.max(0, Math.min(8, Math.round(asFinite(value.precision, 2)))),
    color: asString(value.color, "#f59e0b"),
  };
  if (value.type === "angle") {
    const jointIds = triple(value.jointIds);
    if (!jointIds) return null;
    const optionalValue = typeof value.valueDeg === "number" && Number.isFinite(value.valueDeg) ? { valueDeg: value.valueDeg } : {};
    return { ...base, type: "angle", jointIds, ...optionalValue } satisfies AngleMeasurementFeature;
  }
  const jointIds = pair(value.jointIds);
  if (!jointIds) return null;
  const optionalValue = typeof value.value === "number" && Number.isFinite(value.value) ? { value: value.value } : {};
  return { ...base, type: "distance", jointIds, ...optionalValue } satisfies DistanceMeasurementFeature;
}

function mergeById<T extends { id: string }>(primary: T[], fallback: T[]): T[] {
  const seen = new Set(primary.map((item) => item.id));
  return [...primary, ...fallback.filter((item) => !seen.has(item.id))];
}

function legacyCollections(document: MechanismDocument): { slots: unknown[]; cylinders: unknown[]; measurements: unknown[] } {
  const value = document as unknown as UnknownRecord;
  return {
    slots: Array.isArray(value.slots) ? value.slots : [],
    cylinders: Array.isArray(value.cylinders) ? value.cylinders : [],
    measurements: Array.isArray(value.measurements) ? value.measurements : [],
  };
}

export function emptyAuthoringExtension(): AuthoringExtensionV1 {
  return { version: AUTHORING_EXTENSION_VERSION, presentation: {}, slots: [], cylinders: [], measurements: [] };
}

export function migrateAuthoringExtension(raw: unknown, document: MechanismDocument): AuthoringExtensionV1 {
  if (isRecord(raw) && typeof raw.version === "number" && raw.version > AUTHORING_EXTENSION_VERSION) {
    throw new Error(`This document uses authoring extension v${raw.version}; this build supports v${AUTHORING_EXTENSION_VERSION}.`);
  }
  const source = isRecord(raw) ? raw : {};
  const legacy = legacyCollections(document);
  const rawSlots = Array.isArray(source.slots) ? source.slots : [];
  const rawCylinders = Array.isArray(source.cylinders) ? source.cylinders : [];
  const rawMeasurements = Array.isArray(source.measurements)
    ? source.measurements
    : Array.isArray(source.dimensions) ? source.dimensions : [];
  const slots = rawSlots.map((item, index) => sanitizeSlot(item, index, document)).filter((item): item is SlottedLinkFeature => Boolean(item));
  const legacySlots = legacy.slots.map((item, index) => sanitizeSlot(item, index, document)).filter((item): item is SlottedLinkFeature => Boolean(item));
  const cylinders = rawCylinders.map((item, index) => sanitizeCylinder(item, index, document)).filter((item): item is CylinderFeature => Boolean(item));
  const legacyCylinders = legacy.cylinders.map((item, index) => sanitizeCylinder(item, index, document)).filter((item): item is CylinderFeature => Boolean(item));
  const measurements = rawMeasurements.map((item, index) => sanitizeMeasurement(item, index)).filter((item): item is MeasurementFeature => Boolean(item));
  const legacyMeasurements = legacy.measurements.map((item, index) => sanitizeMeasurement(item, index)).filter((item): item is MeasurementFeature => Boolean(item));
  return {
    version: AUTHORING_EXTENSION_VERSION,
    presentation: sanitizePresentation(source.presentation ?? source.entityPresentation),
    slots: mergeById(slots, legacySlots),
    cylinders: mergeById(cylinders, legacyCylinders),
    measurements: mergeById(measurements, legacyMeasurements),
  };
}

export function migrateAuthoringDocument(document: MechanismDocument): AuthoringDocument {
  const next = structuredClone(document) as AuthoringDocument;
  const raw = next.extensions?.[AUTHORING_EXTENSION_KEY];
  const extension = migrateAuthoringExtension(raw, next);
  next.extensions = { ...(next.extensions ?? {}), [AUTHORING_EXTENSION_KEY]: extension };
  return next;
}

export function getAuthoringExtension(document: MechanismDocument): AuthoringExtensionV1 {
  return migrateAuthoringExtension(
    (document as AuthoringDocument).extensions?.[AUTHORING_EXTENSION_KEY],
    document,
  );
}

export function updateAuthoringExtension(
  document: MechanismDocument,
  updater: (extension: AuthoringExtensionV1) => void,
): AuthoringDocument {
  const next = migrateAuthoringDocument(document);
  const extension = structuredClone(getAuthoringExtension(next));
  updater(extension);
  next.extensions = { ...(next.extensions ?? {}), [AUTHORING_EXTENSION_KEY]: extension };
  return next;
}

/**
 * Optional compatibility bridge for engine builds that expose these fields.
 * The namespaced extension remains the source of truth.
 */
export function materializeAuthoringCompatibilityFields(document: MechanismDocument): AuthoringDocument {
  const next = migrateAuthoringDocument(document);
  const extension = getAuthoringExtension(next);
  const target = next as unknown as UnknownRecord;
  target.slots = extension.slots.map((slot) => ({
    id: slot.id,
    name: slot.name,
    endJointIds: [...slot.endJointIds],
    sliderJointIds: [...slot.sliderJointIds],
    ...(slot.linkId ? { linkId: slot.linkId } : {}),
    color: slot.color,
    hidden: slot.hidden,
    locked: slot.locked,
  }));
  target.cylinders = extension.cylinders.map((cylinder) => ({
    id: cylinder.id,
    name: cylinder.name,
    jointIds: [...cylinder.jointIds],
    stroke: cylinder.stroke,
    minLength: cylinder.minLength,
    maxLength: cylinder.maxLength,
    color: cylinder.color,
    hidden: cylinder.hidden,
    locked: cylinder.locked,
  }));
  target.measurements = extension.measurements.map((measurement) => ({
    id: measurement.id,
    name: measurement.name,
    type: measurement.type,
    jointIds: [...measurement.jointIds],
    driving: measurement.driving,
    hidden: measurement.hidden,
    ...(measurement.type === "distance" && measurement.value !== undefined ? { value: measurement.value } : {}),
    ...(measurement.type === "angle" && measurement.valueDeg !== undefined ? { valueDeg: measurement.valueDeg } : {}),
  }));
  return next;
}

export function presentationKey(ref: EntityRef): string {
  return `${ref.type}:${ref.id}`;
}

export function allEntityRefs(document: MechanismDocument): EntityRef[] {
  const extension = getAuthoringExtension(document);
  return [
    ...document.joints.map((item) => ({ type: "joint", id: item.id } as const)),
    ...document.links.map((item) => ({ type: "link", id: item.id } as const)),
    ...document.actuators.map((item) => ({ type: "actuator", id: item.id } as const)),
    ...document.shapes.map((item) => ({ type: "shape", id: item.id } as const)),
    ...(document.images ?? []).map((item) => ({ type: "image", id: item.id } as const)),
    ...(document.geometry ?? []).map((item) => ({ type: "geometry", id: item.id } as const)),
    ...extension.slots.map((item) => ({ type: "slot", id: item.id } as const)),
    ...extension.cylinders.map((item) => ({ type: "cylinder", id: item.id } as const)),
    ...extension.measurements.map((item) => ({ type: "measurement", id: item.id } as const)),
  ];
}

export function defaultPresentation(document: MechanismDocument, ref: EntityRef): EntityPresentation {
  const extension = getAuthoringExtension(document);
  const stored = extension.presentation[presentationKey(ref)];
  let hidden = stored?.hidden ?? false;
  let locked = stored?.locked ?? false;
  let color = stored?.color;
  if (ref.type === "link") {
    const item = document.links.find((entry) => entry.id === ref.id);
    hidden ||= Boolean(item?.hidden);
    color ??= item?.color;
  } else if (ref.type === "image") {
    locked ||= Boolean(document.images?.find((entry) => entry.id === ref.id)?.locked);
  } else if (ref.type === "geometry") {
    const item = document.geometry?.find((entry) => entry.id === ref.id);
    hidden ||= Boolean(item?.hidden);
    locked ||= Boolean(item?.locked);
    color ??= item?.color;
  } else if (ref.type === "slot") {
    const item = extension.slots.find((entry) => entry.id === ref.id);
    hidden ||= Boolean(item?.hidden);
    locked ||= Boolean(item?.locked);
    color ??= item?.color;
  } else if (ref.type === "cylinder") {
    const item = extension.cylinders.find((entry) => entry.id === ref.id);
    hidden ||= Boolean(item?.hidden);
    locked ||= Boolean(item?.locked);
    color ??= item?.color;
  } else if (ref.type === "measurement") {
    const item = extension.measurements.find((entry) => entry.id === ref.id);
    hidden ||= Boolean(item?.hidden);
    locked ||= Boolean(item?.locked);
    color ??= item?.color;
  }
  return {
    zIndex: stored?.zIndex ?? allEntityRefs(document).findIndex((candidate) => candidate.type === ref.type && candidate.id === ref.id),
    hidden,
    locked,
    ...(color ? { color } : {}),
  };
}
