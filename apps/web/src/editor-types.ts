import type { ConstructionNode, MechanismDocument } from "@linkagelab/kinematics";
import type { EntityRef } from "./parity-authoring";

export type EditorTool =
  | "select"
  | "multi-select"
  | "pan"
  | "link"
  | "joint"
  | "ground"
  | "trace"
  | "motor"
  | "path"
  | "shape-freehand"
  | "geometry-point"
  | "geometry-line"
  | "geometry-infinite-line"
  | "geometry-circle"
  | "geometry-semicircle"
  | "geometry-arc"
  | "slotted-link"
  | "slot"
  | "slider-joint"
  | "cylinder"
  | "joint-on-link"
  | "measure-distance"
  | "measure-angle"
  | "path-emphasis"
  | "path-deemphasis"
  | "obstacle-circle"
  | "obstacle-polygon";

export type Selection = EntityRef | null;

export const ADVANCED_GEOMETRY_EXTENSION_KEY = "io.linkagelab.geometry-advanced";
export const ADVANCED_GEOMETRY_EXTENSION_VERSION = 1 as const;

interface AdvancedGeometryExtensionV1 {
  version: typeof ADVANCED_GEOMETRY_EXTENSION_VERSION;
  nodes: EditorConstructionNode[];
}

export interface EditorConstructionNode extends ConstructionNode {
  name?: string;
  color?: string;
  hidden?: boolean;
  locked?: boolean;
}

export type ExtendedMechanismDocument = MechanismDocument & {
  geometryAdvanced?: EditorConstructionNode[];
};

export function advancedGeometryNodes(document: MechanismDocument): EditorConstructionNode[] {
  const extension = document.extensions?.[ADVANCED_GEOMETRY_EXTENSION_KEY] as Partial<AdvancedGeometryExtensionV1> | undefined;
  if (extension?.version === ADVANCED_GEOMETRY_EXTENSION_VERSION && Array.isArray(extension.nodes)) return extension.nodes;
  return (document as ExtendedMechanismDocument).geometryAdvanced ?? [];
}

export function ensureAdvancedGeometry(document: MechanismDocument): EditorConstructionNode[] {
  const target = document as ExtendedMechanismDocument;
  document.extensions ??= {};
  const existing = document.extensions[ADVANCED_GEOMETRY_EXTENSION_KEY] as Partial<AdvancedGeometryExtensionV1> | undefined;
  if (existing?.version === ADVANCED_GEOMETRY_EXTENSION_VERSION && Array.isArray(existing.nodes)) return existing.nodes;
  const nodes = structuredClone(target.geometryAdvanced ?? []);
  document.extensions[ADVANCED_GEOMETRY_EXTENSION_KEY] = { version: ADVANCED_GEOMETRY_EXTENSION_VERSION, nodes } satisfies AdvancedGeometryExtensionV1;
  delete target.geometryAdvanced;
  return nodes;
}

export type DocumentUpdater = (draft: MechanismDocument) => void;
export type CommitDocument = (updater: DocumentUpdater) => void;
