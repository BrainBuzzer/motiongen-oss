import {
  mechanismToObj,
  mechanismToStl,
  type MechanismDocument,
  type MeshExportOptions,
  type PositionState,
} from "@linkagelab/kinematics";
import { bytesToArrayBuffer, createStoredZip, type ZipEntryInput } from "./binary";
import type { ExportJobContext } from "./job";

export type PartMeshFormat = "stl" | "obj";

export interface PartArchiveOptions extends MeshExportOptions {
  includeHidden?: boolean;
  includeManifest?: boolean;
}

function fileSlug(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "part";
}

export function partArchiveFilename(document: MechanismDocument, format: PartMeshFormat): string {
  return `${fileSlug(document.name)}-${format}-parts.zip`;
}

function exportableLinks(document: MechanismDocument, includeHidden: boolean) {
  return document.links.filter((link) => includeHidden || !link.hidden);
}

function documentForPart(document: MechanismDocument, linkId: string): MechanismDocument {
  const link = document.links.find((item) => item.id === linkId);
  if (!link) throw new Error(`Unknown link ${linkId}.`);
  const jointIds = new Set(link.jointIds);
  return {
    ...document,
    id: `${document.id}-${link.id}`,
    name: link.name,
    description: `Fabrication part exported from ${document.name}`,
    joints: document.joints.filter((joint) => jointIds.has(joint.id)),
    links: [{ ...link, hidden: false }],
    actuators: [],
    shapes: document.shapes.filter((shape) => shape.linkId === link.id),
    traceJointIds: document.traceJointIds.filter((jointId) => jointIds.has(jointId)),
  };
}

function meshText(
  document: MechanismDocument,
  state: PositionState | undefined,
  format: PartMeshFormat,
  options: MeshExportOptions,
): string {
  return format === "stl" ? mechanismToStl(document, state, options) : mechanismToObj(document, state, options);
}

function meshOptions(options: PartArchiveOptions): MeshExportOptions {
  const result: MeshExportOptions = {};
  if (options.thickness !== undefined) result.thickness = options.thickness;
  if (options.scale !== undefined) result.scale = options.scale;
  return result;
}

function manifest(
  document: MechanismDocument,
  format: PartMeshFormat,
  entries: readonly { linkId: string; linkName: string; filename: string; jointIds: readonly string[] }[],
  options: PartArchiveOptions,
): string {
  return JSON.stringify({
    schemaVersion: 1,
    generator: "LinkageLab",
    project: { id: document.id, name: document.name, units: document.units },
    format,
    mesh: { thickness: options.thickness ?? 3.175, scale: options.scale ?? 1 },
    parts: entries,
  }, null, 2);
}

export function createPartMeshEntries(
  document: MechanismDocument,
  state: PositionState | undefined,
  format: PartMeshFormat,
  options: PartArchiveOptions = {},
): ZipEntryInput[] {
  const links = exportableLinks(document, options.includeHidden ?? false);
  if (links.length === 0) throw new Error("There are no visible links to package as parts.");
  const digits = Math.max(2, String(links.length).length);
  const metadata: { linkId: string; linkName: string; filename: string; jointIds: readonly string[] }[] = [];
  const entries = links.map((link, index): ZipEntryInput => {
    const filename = `parts/${String(index + 1).padStart(digits, "0")}-${fileSlug(link.name)}.${format}`;
    metadata.push({ linkId: link.id, linkName: link.name, filename, jointIds: link.jointIds });
    const part = documentForPart(document, link.id);
    return {
      name: filename,
      data: meshText(part, state, format, meshOptions(options)),
    };
  });
  if (options.includeManifest ?? true) entries.unshift({ name: "manifest.json", data: manifest(document, format, metadata, options) });
  return entries;
}

export function createPartMeshArchiveBytes(
  document: MechanismDocument,
  state: PositionState | undefined,
  format: PartMeshFormat,
  options: PartArchiveOptions = {},
): Uint8Array {
  return createStoredZip(createPartMeshEntries(document, state, format, options));
}

export function createPartMeshArchive(
  document: MechanismDocument,
  state: PositionState | undefined,
  format: PartMeshFormat,
  options: PartArchiveOptions = {},
): Blob {
  return new Blob([bytesToArrayBuffer(createPartMeshArchiveBytes(document, state, format, options))], { type: "application/zip" });
}

export async function createPartMeshArchiveJob(
  document: MechanismDocument,
  state: PositionState | undefined,
  format: PartMeshFormat,
  context: ExportJobContext,
  options: PartArchiveOptions = {},
): Promise<Blob> {
  const links = exportableLinks(document, options.includeHidden ?? false);
  if (links.length === 0) throw new Error("There are no visible links to package as parts.");
  const total = links.length + 1;
  const digits = Math.max(2, String(links.length).length);
  const metadata: { linkId: string; linkName: string; filename: string; jointIds: readonly string[] }[] = [];
  const entries: ZipEntryInput[] = [];
  context.report({ phase: "meshes", completed: 0, total, message: `Preparing ${links.length} ${format.toUpperCase()} parts` });
  for (let index = 0; index < links.length; index += 1) {
    const link = links[index];
    if (!link) continue;
    const filename = `parts/${String(index + 1).padStart(digits, "0")}-${fileSlug(link.name)}.${format}`;
    metadata.push({ linkId: link.id, linkName: link.name, filename, jointIds: link.jointIds });
    entries.push({
      name: filename,
      data: meshText(documentForPart(document, link.id), state, format, meshOptions(options)),
    });
    await context.checkpoint({
      phase: "meshes",
      completed: index + 1,
      total,
      message: `Created ${link.name}`,
    });
  }
  if (options.includeManifest ?? true) entries.unshift({ name: "manifest.json", data: manifest(document, format, metadata, options) });
  context.throwIfCancelled();
  const bytes = createStoredZip(entries);
  context.report({ phase: "complete", completed: total, total, message: `${format.toUpperCase()} parts archive ready` });
  return new Blob([bytesToArrayBuffer(bytes)], { type: "application/zip" });
}
