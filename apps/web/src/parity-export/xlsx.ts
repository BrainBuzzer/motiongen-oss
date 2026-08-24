import {
  analyzeJoint,
  analyzeLink,
  type MechanismDocument,
  type SimulationResult,
} from "@linkagelab/kinematics";
import { bytesToArrayBuffer, createStoredZip, type ZipEntryInput } from "./binary";
import type { ExportJobContext } from "./job";

export const XLSX_MIME_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const XLSX_MAX_ROWS = 1_048_576;

export type SpreadsheetCell = string | number | boolean | null;

export interface SpreadsheetSheet {
  name: string;
  rows: readonly (readonly SpreadsheetCell[])[];
}

export interface AnalysisWorkbookOptions {
  jointIds?: readonly string[];
  linkIds?: readonly string[];
  includeJointSeries?: boolean;
  includeLinkSeries?: boolean;
}

const xmlHeader = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';

export function escapeXml(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function spreadsheetColumnName(index: number): string {
  if (!Number.isInteger(index) || index < 0) throw new Error("Spreadsheet column indexes must be non-negative integers.");
  let value = index + 1;
  let name = "";
  while (value > 0) {
    value -= 1;
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26);
  }
  return name;
}

function finite(value: number): number | null {
  return Number.isFinite(value) ? value : null;
}

function cleanSheetName(input: string): string {
  const cleaned = input.replaceAll(/[\\/*?:[\]]/g, " ").replaceAll(/\s+/g, " ").trim().slice(0, 31);
  return cleaned || "Sheet";
}

function uniqueSheetNames(sheets: readonly SpreadsheetSheet[]): string[] {
  const used = new Set<string>();
  return sheets.map((sheet) => {
    const base = cleanSheetName(sheet.name);
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate.toLocaleLowerCase())) {
      const marker = ` ${suffix}`;
      candidate = `${base.slice(0, 31 - marker.length)}${marker}`;
      suffix += 1;
    }
    used.add(candidate.toLocaleLowerCase());
    return candidate;
  });
}

function cellXml(cell: SpreadsheetCell, column: number, row: number, header: boolean): string {
  const reference = `${spreadsheetColumnName(column)}${row}`;
  const style = header ? ' s="1"' : "";
  if (cell === null) return `<c r="${reference}"${style}/>`;
  if (typeof cell === "number") {
    return Number.isFinite(cell)
      ? `<c r="${reference}"${style} t="n"><v>${cell}</v></c>`
      : `<c r="${reference}"${style}/>`;
  }
  if (typeof cell === "boolean") return `<c r="${reference}"${style} t="b"><v>${cell ? 1 : 0}</v></c>`;
  return `<c r="${reference}"${style} t="inlineStr"><is><t xml:space="preserve">${escapeXml(cell)}</t></is></c>`;
}

function worksheetXml(sheet: SpreadsheetSheet): string {
  if (sheet.rows.length > XLSX_MAX_ROWS) throw new Error(`Worksheet “${sheet.name}” exceeds Excel's ${XLSX_MAX_ROWS.toLocaleString()}-row limit.`);
  const columnCount = Math.max(1, ...sheet.rows.map((row) => row.length));
  const rowCount = Math.max(1, sheet.rows.length);
  const widths = Array.from({ length: columnCount }, (_, column) => {
    const measured = sheet.rows.slice(0, 250).reduce((longest, row) => {
      const value = row[column];
      const length = value === null || value === undefined ? 0 : String(value).length;
      return Math.max(longest, length);
    }, 0);
    return Math.min(42, Math.max(10, measured + 2));
  });
  const rows = sheet.rows.map((row, index) => {
    const number = index + 1;
    return `<row r="${number}">${row.map((cell, column) => cellXml(cell, column, number, index === 0)).join("")}</row>`;
  }).join("");
  const columns = widths.map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`).join("");
  const lastCell = `${spreadsheetColumnName(columnCount - 1)}${rowCount}`;
  const filter = sheet.rows.length > 0 ? `<autoFilter ref="A1:${lastCell}"/>` : "";
  return `${xmlHeader}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="A1:${lastCell}"/><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${columns}</cols><sheetData>${rows}</sheetData>${filter}</worksheet>`;
}

function workbookXml(names: readonly string[]): string {
  return `${xmlHeader}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets>${names.map((name, index) => `<sheet name="${escapeXml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`;
}

function workbookRelationships(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("");
  return `${xmlHeader}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets}<Relationship Id="rId${sheetCount + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
}

function contentTypes(sheetCount: number): string {
  const sheets = Array.from({ length: sheetCount }, (_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("");
  return `${xmlHeader}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets}</Types>`;
}

const rootRelationships = `${xmlHeader}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;

const stylesXml = `${xmlHeader}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Aptos"/><family val="2"/></font><font><b/><color rgb="FFFFFFFF"/><sz val="11"/><name val="Aptos Display"/><family val="2"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F766E"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Creates a real OOXML workbook; strings are inline values, never executable formulas. */
export function createXlsxWorkbook(sheets: readonly SpreadsheetSheet[]): Uint8Array {
  if (sheets.length === 0) throw new Error("An XLSX workbook needs at least one worksheet.");
  const names = uniqueSheetNames(sheets);
  const entries: ZipEntryInput[] = [
    { name: "[Content_Types].xml", data: contentTypes(sheets.length) },
    { name: "_rels/.rels", data: rootRelationships },
    { name: "xl/workbook.xml", data: workbookXml(names) },
    { name: "xl/_rels/workbook.xml.rels", data: workbookRelationships(sheets.length) },
    { name: "xl/styles.xml", data: stylesXml },
    ...sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: worksheetXml(sheet) })),
  ];
  return createStoredZip(entries);
}

function selectedIds(allIds: readonly string[], requested?: readonly string[]): string[] {
  if (!requested) return [...allIds];
  const allowed = new Set(allIds);
  return [...new Set(requested)].filter((id) => allowed.has(id));
}

function mechanismLength(document: MechanismDocument, jointIds: readonly string[]): number {
  let length = 0;
  for (let index = 1; index < jointIds.length; index += 1) {
    const a = document.joints.find((joint) => joint.id === jointIds[index - 1]);
    const b = document.joints.find((joint) => joint.id === jointIds[index]);
    if (a && b) length += Math.hypot(b.position.x - a.position.x, b.position.y - a.position.y);
  }
  return length;
}

export function createAnalysisSheets(
  document: MechanismDocument,
  simulation: SimulationResult,
  options: AnalysisWorkbookOptions = {},
): SpreadsheetSheet[] {
  const jointIds = selectedIds(document.joints.map((joint) => joint.id), options.jointIds);
  const linkIds = selectedIds(document.links.map((link) => link.id), options.linkIds);
  const includeJointSeries = options.includeJointSeries ?? true;
  const includeLinkSeries = options.includeLinkSeries ?? true;
  const estimatedJointRows = 1 + (includeJointSeries ? simulation.samples.length * jointIds.length : 0);
  const estimatedLinkRows = 1 + (includeLinkSeries ? simulation.samples.length * linkIds.length : 0);
  if (estimatedJointRows > XLSX_MAX_ROWS) throw new Error("Joint graph data exceeds one Excel worksheet. Reduce the simulation duration, FPS, or selected joints.");
  if (estimatedLinkRows > XLSX_MAX_ROWS) throw new Error("Link graph data exceeds one Excel worksheet. Reduce the simulation duration, FPS, or selected links.");

  const summary: SpreadsheetCell[][] = [
    ["Metric", "Value"],
    ["Project", document.name],
    ["Description", document.description],
    ["Units", document.units],
    ["Joint count", document.joints.length],
    ["Link count", document.links.length],
    ["Actuator count", document.actuators.length],
    ["Duration (s)", simulation.duration],
    ["Frame rate (fps)", simulation.fps],
    ["Sample count", simulation.samples.length],
    ["Converged frames", simulation.convergedFrames],
    ["Maximum residual", finite(simulation.maxResidual)],
  ];
  const joints: SpreadsheetCell[][] = [["Joint ID", "Name", "Type", "Grounded", `Initial X (${document.units})`, `Initial Y (${document.units})`, "Incident links", "Traced"]];
  for (const joint of document.joints) joints.push([
    joint.id,
    joint.name,
    joint.kind,
    joint.grounded,
    finite(joint.position.x),
    finite(joint.position.y),
    document.links.filter((link) => link.jointIds.includes(joint.id)).length,
    document.traceJointIds.includes(joint.id),
  ]);
  const links: SpreadsheetCell[][] = [["Link ID", "Name", "Type", "Joint IDs", "Joint count", `Initial length (${document.units})`, `Thickness (${document.units})`, "Grounded", "Hidden"]];
  for (const link of document.links) links.push([
    link.id,
    link.name,
    link.kind,
    link.jointIds.join(", "),
    link.jointIds.length,
    finite(mechanismLength(document, link.jointIds)),
    finite(link.thickness),
    Boolean(link.grounded),
    Boolean(link.hidden),
  ]);

  const sheets: SpreadsheetSheet[] = [
    { name: "Summary", rows: summary },
    { name: "Joints", rows: joints },
    { name: "Links", rows: links },
  ];

  if (includeJointSeries) {
    const rows: SpreadsheetCell[][] = [["Time (s)", "Frame", "Joint ID", "Joint name", `X (${document.units})`, `Y (${document.units})`, `Speed (${document.units}/s)`, `Acceleration (${document.units}/s^2)`, "Converged", "Residual"]];
    for (const jointId of jointIds) {
      const joint = document.joints.find((item) => item.id === jointId);
      const analysis = analyzeJoint(simulation, jointId);
      simulation.samples.forEach((sample, index) => rows.push([
        finite(sample.time),
        sample.frame,
        jointId,
        joint?.name ?? jointId,
        finite(analysis.x[index]?.value ?? Number.NaN),
        finite(analysis.y[index]?.value ?? Number.NaN),
        finite(analysis.speed[index]?.value ?? Number.NaN),
        finite(analysis.acceleration[index]?.value ?? Number.NaN),
        sample.converged,
        finite(sample.residual),
      ]));
    }
    sheets.push({ name: "Joint Graph Data", rows });
  }

  if (includeLinkSeries) {
    const rows: SpreadsheetCell[][] = [["Time (s)", "Frame", "Link ID", "Link name", "Angle (rad)", "Angular velocity (rad/s)", "Angular acceleration (rad/s^2)", "Converged", "Residual"]];
    for (const linkId of linkIds) {
      const link = document.links.find((item) => item.id === linkId);
      const analysis = analyzeLink(document, simulation, linkId);
      simulation.samples.forEach((sample, index) => rows.push([
        finite(sample.time),
        sample.frame,
        linkId,
        link?.name ?? linkId,
        finite(analysis.angle[index]?.value ?? Number.NaN),
        finite(analysis.angularVelocity[index]?.value ?? Number.NaN),
        finite(analysis.angularAcceleration[index]?.value ?? Number.NaN),
        sample.converged,
        finite(sample.residual),
      ]));
    }
    sheets.push({ name: "Link Graph Data", rows });
  }
  return sheets;
}

export function createAnalysisXlsxBytes(
  document: MechanismDocument,
  simulation: SimulationResult,
  options: AnalysisWorkbookOptions = {},
): Uint8Array {
  return createXlsxWorkbook(createAnalysisSheets(document, simulation, options));
}

export function createAnalysisXlsx(
  document: MechanismDocument,
  simulation: SimulationResult,
  options: AnalysisWorkbookOptions = {},
): Blob {
  return new Blob([bytesToArrayBuffer(createAnalysisXlsxBytes(document, simulation, options))], { type: XLSX_MIME_TYPE });
}

export function createJointGraphXlsx(document: MechanismDocument, simulation: SimulationResult, jointId?: string): Blob {
  const options: AnalysisWorkbookOptions = { includeJointSeries: true, includeLinkSeries: false };
  if (jointId) options.jointIds = [jointId];
  return createAnalysisXlsx(document, simulation, options);
}

export function createLinkGraphXlsx(document: MechanismDocument, simulation: SimulationResult, linkId?: string): Blob {
  const options: AnalysisWorkbookOptions = { includeJointSeries: false, includeLinkSeries: true };
  if (linkId) options.linkIds = [linkId];
  return createAnalysisXlsx(document, simulation, options);
}

export async function createAnalysisXlsxJob(
  document: MechanismDocument,
  simulation: SimulationResult,
  context: ExportJobContext,
  options: AnalysisWorkbookOptions = {},
): Promise<Blob> {
  const jointIds = selectedIds(document.joints.map((joint) => joint.id), options.jointIds);
  const linkIds = selectedIds(document.links.map((link) => link.id), options.linkIds);
  const includeJointSeries = options.includeJointSeries ?? true;
  const includeLinkSeries = options.includeLinkSeries ?? true;
  if (1 + (includeJointSeries ? simulation.samples.length * jointIds.length : 0) > XLSX_MAX_ROWS) {
    throw new Error("Joint graph data exceeds one Excel worksheet. Reduce the simulation duration, FPS, or selected joints.");
  }
  if (1 + (includeLinkSeries ? simulation.samples.length * linkIds.length : 0) > XLSX_MAX_ROWS) {
    throw new Error("Link graph data exceeds one Excel worksheet. Reduce the simulation duration, FPS, or selected links.");
  }
  const workItems = (includeJointSeries ? jointIds.length : 0) + (includeLinkSeries ? linkIds.length : 0);
  const total = Math.max(2, workItems + 2);
  let completed = 0;
  context.report({ phase: "tables", completed, total, message: "Preparing numerical tables" });
  const sheets = createAnalysisSheets(document, simulation, { ...options, includeJointSeries: false, includeLinkSeries: false });

  if (includeJointSeries) {
    const rows: SpreadsheetCell[][] = [["Time (s)", "Frame", "Joint ID", "Joint name", `X (${document.units})`, `Y (${document.units})`, `Speed (${document.units}/s)`, `Acceleration (${document.units}/s^2)`, "Converged", "Residual"]];
    for (const jointId of jointIds) {
      const joint = document.joints.find((item) => item.id === jointId);
      const analysis = analyzeJoint(simulation, jointId);
      simulation.samples.forEach((sample, index) => rows.push([
        finite(sample.time), sample.frame, jointId, joint?.name ?? jointId,
        finite(analysis.x[index]?.value ?? Number.NaN), finite(analysis.y[index]?.value ?? Number.NaN),
        finite(analysis.speed[index]?.value ?? Number.NaN), finite(analysis.acceleration[index]?.value ?? Number.NaN),
        sample.converged, finite(sample.residual),
      ]));
      completed += 1;
      await context.checkpoint({ phase: "joint-data", completed, total, message: `Added ${joint?.name ?? jointId}` });
    }
    sheets.push({ name: "Joint Graph Data", rows });
  }

  if (includeLinkSeries) {
    const rows: SpreadsheetCell[][] = [["Time (s)", "Frame", "Link ID", "Link name", "Angle (rad)", "Angular velocity (rad/s)", "Angular acceleration (rad/s^2)", "Converged", "Residual"]];
    for (const linkId of linkIds) {
      const link = document.links.find((item) => item.id === linkId);
      const analysis = analyzeLink(document, simulation, linkId);
      simulation.samples.forEach((sample, index) => rows.push([
        finite(sample.time), sample.frame, linkId, link?.name ?? linkId,
        finite(analysis.angle[index]?.value ?? Number.NaN), finite(analysis.angularVelocity[index]?.value ?? Number.NaN),
        finite(analysis.angularAcceleration[index]?.value ?? Number.NaN), sample.converged, finite(sample.residual),
      ]));
      completed += 1;
      await context.checkpoint({ phase: "link-data", completed, total, message: `Added ${link?.name ?? linkId}` });
    }
    sheets.push({ name: "Link Graph Data", rows });
  }

  completed += 1;
  await context.checkpoint({ phase: "workbook", completed, total, message: "Packaging the Excel workbook" });
  const bytes = createXlsxWorkbook(sheets);
  context.report({ phase: "complete", completed: total, total, message: "Spreadsheet ready" });
  return new Blob([bytesToArrayBuffer(bytes)], { type: XLSX_MIME_TYPE });
}
