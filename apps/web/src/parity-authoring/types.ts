import type { MechanismDocument, Vec2 } from "@linkagelab/kinematics";

/**
 * A deliberately namespaced extension. Keeping authoring-only state out of the
 * solver schema lets older engine builds round-trip the document unchanged.
 */
export const AUTHORING_EXTENSION_KEY = "io.linkagelab.motiongen-authoring";
export const AUTHORING_EXTENSION_VERSION = 1 as const;

export type AuthoringEntityType =
  | "joint"
  | "link"
  | "actuator"
  | "shape"
  | "image"
  | "geometry"
  | "slot"
  | "cylinder"
  | "measurement";

export interface EntityRef {
  type: AuthoringEntityType;
  id: string;
}

export type SelectionSet = readonly EntityRef[];

export interface EntityPresentation {
  zIndex: number;
  hidden: boolean;
  locked: boolean;
  /** An optional display override; the underlying mechanical entity is intact. */
  color?: string;
}

export interface SlottedLinkFeature {
  id: string;
  name: string;
  linkId: string;
  endJointIds: [string, string];
  sliderJointIds: string[];
  width: number;
  color: string;
  hidden: boolean;
  locked: boolean;
}

export interface CylinderFeature {
  id: string;
  name: string;
  jointIds: [string, string];
  linkId: string;
  actuatorId: string;
  stroke: number;
  minLength: number;
  maxLength: number;
  bodyRadius: number;
  rodRadius: number;
  color: string;
  hidden: boolean;
  locked: boolean;
}

interface MeasurementBase {
  id: string;
  name: string;
  driving: boolean;
  hidden: boolean;
  locked: boolean;
  offset: number;
  precision: number;
  color: string;
}

export interface DistanceMeasurementFeature extends MeasurementBase {
  type: "distance";
  jointIds: [string, string];
  value?: number;
}

export interface AngleMeasurementFeature extends MeasurementBase {
  type: "angle";
  /** Start, vertex, end. */
  jointIds: [string, string, string];
  valueDeg?: number;
}

export type MeasurementFeature = DistanceMeasurementFeature | AngleMeasurementFeature;

export interface AuthoringExtensionV1 {
  version: typeof AUTHORING_EXTENSION_VERSION;
  presentation: Record<string, EntityPresentation>;
  slots: SlottedLinkFeature[];
  cylinders: CylinderFeature[];
  measurements: MeasurementFeature[];
}

/** Shape accepted from early internal builds before the versioned namespace. */
export interface AuthoringExtensionV0 {
  version?: 0;
  entityPresentation?: Record<string, Partial<EntityPresentation>>;
  slots?: unknown[];
  cylinders?: unknown[];
  dimensions?: unknown[];
  measurements?: unknown[];
}

export type AuthoringDocument = MechanismDocument & {
  extensions?: Record<string, unknown>;
};

export interface Rect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface MarqueeGesture {
  start: Vec2;
  current: Vec2;
  /** Right-to-left is the conventional CAD crossing gesture. */
  mode: "window" | "crossing";
}

export type SelectionCombineMode = "replace" | "add" | "subtract" | "toggle";

export interface TransformSpec {
  origin: Vec2;
  translation: Vec2;
  rotationDeg: number;
  scaleX: number;
  scaleY: number;
}

export interface MoveOptions {
  /**
   * `rigid-component` expands through every rigid link so translation cannot
   * alter any rigid-link rest length. `selected-links` only expands explicit
   * link selections and is useful for intentional mechanism editing.
   */
  preserve?: "rigid-component" | "selected-links";
  allowGrounded?: boolean;
  includeLocked?: boolean;
}

export interface OperationResult {
  document: AuthoringDocument;
  selection: EntityRef[];
  affected: EntityRef[];
  warnings: string[];
}

export interface HistoryEntry {
  document: AuthoringDocument;
  selection: EntityRef[];
  label: string;
}

export interface AuthoringHistoryState {
  present: HistoryEntry;
  past: HistoryEntry[];
  future: HistoryEntry[];
  limit: number;
}

export type AuthoringHistoryAction =
  | { type: "commit"; label: string; document: MechanismDocument; selection?: SelectionSet }
  | { type: "replace"; label: string; document: MechanismDocument; selection?: SelectionSet; keepHistory?: boolean }
  | { type: "select"; selection: SelectionSet }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "clear-history" };

export type ZOrderDirection = "front" | "forward" | "backward" | "back";

export type ImageResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

export type AuthoringCommand =
  | { type: "delete" }
  | { type: "duplicate" }
  | { type: "toggle-hidden" }
  | { type: "toggle-locked" }
  | { type: "set-color"; color: string }
  | { type: "reorder"; direction: ZOrderDirection }
  | { type: "transform"; spec: TransformSpec }
  | { type: "ground-joint" }
  | { type: "toggle-trace" }
  | { type: "reverse-actuator" }
  | { type: "begin-add-joint-on-link" }
  | { type: "add-slot" }
  | { type: "begin-measure-distance" }
  | { type: "begin-measure-angle" }
  | { type: "set-image-opacity"; opacity: number }
  | { type: "rotate-image"; degrees: number }
  | { type: "reset-image-transform" };

export interface IdFactory {
  (prefix: string): string;
}
