import { parseProject, serializeProject, type MechanismDocument } from "@linkagelab/kinematics";
import { migrateAuthoringDocument } from "./parity-authoring";
import { ensureAdvancedGeometry, type ExtendedMechanismDocument } from "./editor-types";

export const AUTOSAVE_KEY = "linkagelab.autosave.v1";
export const THEME_KEY = "linkagelab.theme";

/** Native LinkageLab and legacy/current MotionGen JSON are normalized by the engine parser. */
export function parseAnyProject(input: string): MechanismDocument {
  return normalizeProjectDocument(parseProject(input));
}

export function normalizeProjectDocument(document: MechanismDocument): MechanismDocument {
  const next = migrateAuthoringDocument(document) as ExtendedMechanismDocument;
  next.geometry ??= [];
  next.images ??= [];
  next.slots ??= [];
  next.cylinders ??= [];
  next.measurements ??= [];
  ensureAdvancedGeometry(next);
  return next;
}

export function cloneDocument(document: MechanismDocument): MechanismDocument {
  return structuredClone(document);
}

export function restoreAutosave(): MechanismDocument | null {
  try {
    const saved = localStorage.getItem(AUTOSAVE_KEY);
    return saved ? parseAnyProject(saved) : null;
  } catch {
    return null;
  }
}

export function persistAutosave(document: MechanismDocument): void {
  try {
    localStorage.setItem(AUTOSAVE_KEY, serializeProject(document));
  } catch {
    // Private browsing and storage quotas can make localStorage unavailable.
  }
}

export function projectFileName(document: MechanismDocument): string {
  const slug = document.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "untitled";
  return `${slug}.linkage.json`;
}

export function downloadText(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = globalThis.document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
