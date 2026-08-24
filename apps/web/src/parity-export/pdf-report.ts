import {
  analyzeJoint,
  analyzeLink,
  estimateMobility,
  validateMechanism,
  type MechanismDocument,
  type PositionState,
  type ScalarSample,
  type SimulationResult,
  type Vec2,
} from "@linkagelab/kinematics";
import type { ExportJobContext } from "./job";
import { bytesToArrayBuffer } from "./binary";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 44;
const utf8 = new TextEncoder();

export interface DetailedPdfReportOptions {
  state?: PositionState;
  primaryJointId?: string;
  primaryLinkId?: string;
  reportTitle?: string;
}

interface PlotSeries {
  label: string;
  color: string;
  samples: readonly ScalarSample[];
}

interface PdfTableColumn {
  label: string;
  width: number;
  align?: "left" | "right";
}

function number(value: number): string {
  return Number.isFinite(value) ? Number(value.toFixed(3)).toString() : "0";
}

function printable(value: string): string {
  return value
    .replace(/[\u2012-\u2015\u2212]/g, "-")
    .replace(/\u00d7/g, "x")
    .replace(/\u00b0/g, " deg")
    .replace(/\u221e/g, "infinity")
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "?");
}

function pdfString(value: string): string {
  return printable(value).replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function parseColor(value: string): [number, number, number] {
  const match = /^#([\da-f]{6})/i.exec(value);
  if (!match?.[1]) return [0.06, 0.46, 0.43];
  const raw = Number.parseInt(match[1], 16);
  return [((raw >> 16) & 0xff) / 255, ((raw >> 8) & 0xff) / 255, (raw & 0xff) / 255];
}

function colorCommand(value: string, stroke: boolean): string {
  const [r, g, b] = parseColor(value);
  return `${number(r)} ${number(g)} ${number(b)} ${stroke ? "RG" : "rg"}`;
}

function approximateTextWidth(value: string, size: number): number {
  return printable(value).length * size * 0.51;
}

function truncate(value: string, width: number, size: number): string {
  const safe = printable(value);
  const max = Math.max(1, Math.floor(width / (size * 0.51)));
  return safe.length <= max ? safe : `${safe.slice(0, Math.max(1, max - 3))}...`;
}

class PdfCanvas {
  readonly commands: string[] = [];

  private y(value: number): number {
    return PAGE_HEIGHT - value;
  }

  text(value: string, x: number, y: number, size = 10, color = "#1f2937", bold = false, align: "left" | "right" = "left"): void {
    const position = align === "right" ? x - approximateTextWidth(value, size) : x;
    this.commands.push(`BT /${bold ? "F2" : "F1"} ${number(size)} Tf ${colorCommand(color, false)} ${number(position)} ${number(this.y(y))} Td (${pdfString(value)}) Tj ET`);
  }

  line(x1: number, y1: number, x2: number, y2: number, color = "#d1d5db", width = 1): void {
    this.commands.push(`q ${colorCommand(color, true)} ${number(width)} w 1 J ${number(x1)} ${number(this.y(y1))} m ${number(x2)} ${number(this.y(y2))} l S Q`);
  }

  rect(x: number, y: number, width: number, height: number, fill?: string, stroke?: string, lineWidth = 1): void {
    const commands = ["q"];
    if (fill) commands.push(colorCommand(fill, false));
    if (stroke) commands.push(colorCommand(stroke, true), `${number(lineWidth)} w`);
    commands.push(`${number(x)} ${number(this.y(y + height))} ${number(width)} ${number(height)} re`);
    commands.push(fill && stroke ? "B" : fill ? "f" : "S", "Q");
    this.commands.push(commands.join(" "));
  }

  circle(x: number, y: number, radius: number, fill?: string, stroke?: string, lineWidth = 1): void {
    const k = radius * 0.5522847498;
    const cy = this.y(y);
    const commands = ["q"];
    if (fill) commands.push(colorCommand(fill, false));
    if (stroke) commands.push(colorCommand(stroke, true), `${number(lineWidth)} w`);
    commands.push(
      `${number(x + radius)} ${number(cy)} m`,
      `${number(x + radius)} ${number(cy + k)} ${number(x + k)} ${number(cy + radius)} ${number(x)} ${number(cy + radius)} c`,
      `${number(x - k)} ${number(cy + radius)} ${number(x - radius)} ${number(cy + k)} ${number(x - radius)} ${number(cy)} c`,
      `${number(x - radius)} ${number(cy - k)} ${number(x - k)} ${number(cy - radius)} ${number(x)} ${number(cy - radius)} c`,
      `${number(x + k)} ${number(cy - radius)} ${number(x + radius)} ${number(cy - k)} ${number(x + radius)} ${number(cy)} c`,
    );
    commands.push(fill && stroke ? "B" : fill ? "f" : "S", "Q");
    this.commands.push(commands.join(" "));
  }

  polyline(points: readonly [number, number][], color: string, width = 1.5): void {
    const first = points[0];
    if (!first || points.length < 2) return;
    const path = [`${number(first[0])} ${number(this.y(first[1]))} m`];
    for (const point of points.slice(1)) path.push(`${number(point[0])} ${number(this.y(point[1]))} l`);
    this.commands.push(`q ${colorCommand(color, true)} ${number(width)} w 1 J 1 j ${path.join(" ")} S Q`);
  }

  polygon(points: readonly [number, number][], fill: string, stroke: string): void {
    const first = points[0];
    if (!first || points.length < 3) return;
    const path = [`${number(first[0])} ${number(this.y(first[1]))} m`];
    for (const point of points.slice(1)) path.push(`${number(point[0])} ${number(this.y(point[1]))} l`);
    this.commands.push(`q ${colorCommand(fill, false)} ${colorCommand(stroke, true)} 0.8 w ${path.join(" ")} h B Q`);
  }

  finish(): string {
    return this.commands.join("\n");
  }
}

function pageHeading(canvas: PdfCanvas, eyebrow: string, title: string, detail?: string): void {
  canvas.text(eyebrow.toUpperCase(), MARGIN, 38, 8, "#0f766e", true);
  canvas.text(truncate(title, PAGE_WIDTH - MARGIN * 2, 21), MARGIN, 65, 21, "#111827", true);
  if (detail) canvas.text(truncate(detail, PAGE_WIDTH - MARGIN * 2, 9), MARGIN, 84, 9, "#6b7280");
  canvas.line(MARGIN, 95, PAGE_WIDTH - MARGIN, 95, "#99d8d1", 1.5);
}

function currentPositions(document: MechanismDocument, simulation: SimulationResult, state?: PositionState): Record<string, Vec2> {
  const fallback = simulation.samples[0];
  return Object.fromEntries(document.joints.map((joint) => [joint.id, state?.positions[joint.id] ?? fallback?.positions[joint.id] ?? joint.position]));
}

function pointBounds(points: readonly Vec2[]): { minX: number; maxX: number; minY: number; maxY: number } {
  if (points.length === 0) return { minX: -1, maxX: 1, minY: -1, maxY: 1 };
  return {
    minX: Math.min(...points.map((point) => point.x)),
    maxX: Math.max(...points.map((point) => point.x)),
    minY: Math.min(...points.map((point) => point.y)),
    maxY: Math.max(...points.map((point) => point.y)),
  };
}

function drawMechanism(
  canvas: PdfCanvas,
  document: MechanismDocument,
  positions: Record<string, Vec2>,
  box: { x: number; y: number; width: number; height: number },
  time: number,
): void {
  canvas.rect(box.x, box.y, box.width, box.height, "#f7fbfb", "#d7e7e5", 1);
  const points = Object.values(positions);
  if (points.length === 0) {
    canvas.text("No joints to render", box.x + 18, box.y + 30, 10, "#6b7280");
    return;
  }
  const bounds = pointBounds([
    ...points,
    ...document.shapes.flatMap((shape) => shape.type === "polygon" ? shape.points : [shape.center]),
  ]);
  const rangeX = Math.max(1, bounds.maxX - bounds.minX);
  const rangeY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((box.width - 54) / rangeX, (box.height - 54) / rangeY);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  const project = (point: Vec2): [number, number] => [
    box.x + box.width / 2 + (point.x - centerX) * scale,
    box.y + box.height / 2 - (point.y - centerY) * scale,
  ];

  for (const shape of document.shapes) {
    if (shape.type === "polygon" && shape.points.length >= 3) {
      canvas.polygon(shape.points.map(project), "#e6f4f2", shape.fill);
    } else if (shape.type === "circle") {
      const center = project(shape.center);
      canvas.circle(center[0], center[1], Math.max(1, shape.radius * scale), "#e6f4f2", shape.fill, 0.8);
    }
  }
  for (const link of document.links) {
    if (link.hidden) continue;
    const linkPoints = link.jointIds.flatMap((id) => positions[id] ? [project(positions[id]!)] : []);
    for (let index = 1; index < linkPoints.length; index += 1) {
      const a = linkPoints[index - 1];
      const b = linkPoints[index];
      if (a && b) canvas.line(a[0], a[1], b[0], b[1], link.color, Math.min(10, Math.max(2.5, link.thickness * scale * 0.16)));
    }
  }
  for (const joint of document.joints) {
    const point = positions[joint.id];
    if (!point) continue;
    const [x, y] = project(point);
    canvas.circle(x, y, joint.grounded ? 5.5 : 4.5, "#ffffff", joint.grounded ? "#7c3aed" : "#0f766e", joint.grounded ? 2.2 : 1.7);
    canvas.text(truncate(joint.name, 72, 7), x + 7, y - 7, 7, "#374151");
  }
  canvas.text(`Rendered pose at ${time.toFixed(2)} s`, box.x + 12, box.y + box.height - 12, 7, "#6b7280");
}

function drawStat(canvas: PdfCanvas, x: number, y: number, width: number, label: string, value: string): void {
  canvas.rect(x, y, width, 62, "#f2f8f7", "#d7e7e5");
  canvas.text(label.toUpperCase(), x + 12, y + 19, 7, "#6b7280", true);
  canvas.text(value, x + 12, y + 45, 17, "#0f766e", true);
}

function drawPlot(canvas: PdfCanvas, box: { x: number; y: number; width: number; height: number }, title: string, unit: string, series: readonly PlotSeries[]): void {
  canvas.rect(box.x, box.y, box.width, box.height, "#ffffff", "#d7e7e5");
  canvas.text(title, box.x + 12, box.y + 21, 10, "#111827", true);
  canvas.text(unit, box.x + box.width - 12, box.y + 21, 7, "#6b7280", false, "right");
  const values = series.flatMap((item) => item.samples.map((sample) => sample.value)).filter(Number.isFinite);
  const times = series.flatMap((item) => item.samples.map((sample) => sample.time)).filter(Number.isFinite);
  if (values.length === 0 || times.length === 0) {
    canvas.text("No sampled data", box.x + 12, box.y + 48, 9, "#6b7280");
    return;
  }
  let minY = Math.min(...values);
  let maxY = Math.max(...values);
  if (Math.abs(maxY - minY) < 1e-12) { minY -= 1; maxY += 1; }
  const minX = Math.min(...times);
  const maxX = Math.max(...times);
  const left = box.x + 43;
  const top = box.y + 38;
  const right = box.x + box.width - 13;
  const bottom = box.y + box.height - 34;
  canvas.line(left, top, left, bottom, "#9ca3af", 0.7);
  canvas.line(left, bottom, right, bottom, "#9ca3af", 0.7);
  for (let grid = 0; grid <= 4; grid += 1) {
    const y = top + ((bottom - top) * grid) / 4;
    canvas.line(left, y, right, y, "#e5e7eb", 0.45);
  }
  canvas.text(minY.toPrecision(3), left - 4, bottom + 2, 6.5, "#6b7280", false, "right");
  canvas.text(maxY.toPrecision(3), left - 4, top + 2, 6.5, "#6b7280", false, "right");
  canvas.text(`${minX.toFixed(2)} s`, left, bottom + 13, 6.5, "#6b7280");
  canvas.text(`${maxX.toFixed(2)} s`, right, bottom + 13, 6.5, "#6b7280", false, "right");
  series.forEach((item, seriesIndex) => {
    const stride = Math.max(1, Math.ceil(item.samples.length / 240));
    const samples = item.samples.filter((sample, index) => index % stride === 0 && Number.isFinite(sample.time) && Number.isFinite(sample.value));
    const points = samples.map((sample): [number, number] => [
      left + ((sample.time - minX) / Math.max(1e-12, maxX - minX)) * (right - left),
      bottom - ((sample.value - minY) / (maxY - minY)) * (bottom - top),
    ]);
    canvas.polyline(points, item.color, 1.3);
    const legendX = left + seriesIndex * 86;
    canvas.line(legendX, box.y + box.height - 12, legendX + 13, box.y + box.height - 12, item.color, 1.8);
    canvas.text(truncate(item.label, 66, 6.5), legendX + 17, box.y + box.height - 10, 6.5, "#4b5563");
  });
}

function tablePages(title: string, detail: string, columns: readonly PdfTableColumn[], rows: readonly (readonly string[])[]): string[] {
  const pages: string[] = [];
  const rowsPerPage = 30;
  const chunks = rows.length === 0 ? [[]] : Array.from({ length: Math.ceil(rows.length / rowsPerPage) }, (_, index) => rows.slice(index * rowsPerPage, (index + 1) * rowsPerPage));
  chunks.forEach((chunk, pageIndex) => {
    const canvas = new PdfCanvas();
    pageHeading(canvas, "Numerical tables", title, chunks.length > 1 ? `${detail} — section ${pageIndex + 1} of ${chunks.length}` : detail);
    let x = MARGIN;
    const headerY = 112;
    columns.forEach((column) => {
      canvas.rect(x, headerY, column.width, 24, "#0f766e", "#ffffff", 0.3);
      const labelX = column.align === "right" ? x + column.width - 6 : x + 6;
      canvas.text(truncate(column.label, column.width - 12, 7), labelX, headerY + 16, 7, "#ffffff", true, column.align ?? "left");
      x += column.width;
    });
    chunk.forEach((row, rowIndex) => {
      let cellX = MARGIN;
      const rowY = headerY + 24 + rowIndex * 21;
      columns.forEach((column, columnIndex) => {
        canvas.rect(cellX, rowY, column.width, 21, rowIndex % 2 === 0 ? "#f7fbfb" : "#ffffff", "#d7e7e5", 0.35);
        const value = row[columnIndex] ?? "";
        const valueX = column.align === "right" ? cellX + column.width - 6 : cellX + 6;
        canvas.text(truncate(value, column.width - 12, 7), valueX, rowY + 14, 7, "#374151", false, column.align ?? "left");
        cellX += column.width;
      });
    });
    if (chunk.length === 0) canvas.text("No records", MARGIN + 8, headerY + 52, 9, "#6b7280");
    pages.push(canvas.finish());
  });
  return pages;
}

function reportPages(document: MechanismDocument, simulation: SimulationResult, options: DetailedPdfReportOptions): string[] {
  const pages: string[] = [];
  const positions = currentPositions(document, simulation, options.state);
  const title = options.reportTitle ?? `${document.name} - kinematic report`;
  const diagnostics = validateMechanism(document);

  const overview = new PdfCanvas();
  pageHeading(overview, "LinkageLab engineering report", title, document.description || "Planar mechanism design and simulation results");
  drawMechanism(overview, document, positions, { x: MARGIN, y: 112, width: PAGE_WIDTH - MARGIN * 2, height: 355 }, options.state?.time ?? simulation.samples[0]?.time ?? 0);
  const statWidth = (PAGE_WIDTH - MARGIN * 2 - 24) / 3;
  drawStat(overview, MARGIN, 489, statWidth, "Mobility estimate", String(estimateMobility(document)));
  drawStat(overview, MARGIN + statWidth + 12, 489, statWidth, "Converged frames", `${simulation.convergedFrames}/${simulation.samples.length}`);
  drawStat(overview, MARGIN + (statWidth + 12) * 2, 489, statWidth, "Maximum residual", simulation.maxResidual.toExponential(2));
  overview.text("Model summary", MARGIN, 585, 12, "#111827", true);
  const summaryLines = [
    `Units: ${document.units}   Joints: ${document.joints.length}   Links: ${document.links.length}   Actuators: ${document.actuators.length}`,
    `Simulation: ${simulation.duration.toFixed(2)} seconds at ${simulation.fps} fps (${simulation.samples.length} samples)`,
    `Trace joints: ${document.traceJointIds.length}   Shapes: ${document.shapes.length}   Validation findings: ${diagnostics.length}`,
  ];
  summaryLines.forEach((line, index) => overview.text(line, MARGIN, 610 + index * 21, 9, "#374151"));
  overview.rect(MARGIN, 690, PAGE_WIDTH - MARGIN * 2, 73, diagnostics.some((item) => item.severity === "error") ? "#fff4f2" : "#f2f8f7", "#d7e7e5");
  overview.text("Validation", MARGIN + 12, 712, 9, "#111827", true);
  overview.text(truncate(diagnostics[0]?.message ?? "No validation issues found.", PAGE_WIDTH - MARGIN * 2 - 24, 8), MARGIN + 12, 735, 8, "#4b5563");
  pages.push(overview.finish());

  const plots = new PdfCanvas();
  const jointId = options.primaryJointId ?? document.traceJointIds[0] ?? document.joints[0]?.id;
  const linkId = options.primaryLinkId ?? document.links[0]?.id;
  const joint = jointId ? document.joints.find((item) => item.id === jointId) : undefined;
  const link = linkId ? document.links.find((item) => item.id === linkId) : undefined;
  pageHeading(plots, "Simulation plots", "Kinematic response", `${joint?.name ?? "No joint selected"} and ${link?.name ?? "no link selected"}`);
  if (jointId) {
    const analysis = analyzeJoint(simulation, jointId);
    drawPlot(plots, { x: MARGIN, y: 112, width: 244, height: 294 }, `${joint?.name ?? jointId} displacement`, document.units, [
      { label: "X", color: "#0f766e", samples: analysis.x },
      { label: "Y", color: "#5b7cfa", samples: analysis.y },
    ]);
    drawPlot(plots, { x: 307, y: 112, width: 244, height: 294 }, "Speed and acceleration magnitude", `${document.units}/s and /s^2`, [
      { label: "Speed", color: "#e8845b", samples: analysis.speed },
      { label: "Acceleration", color: "#9b72cf", samples: analysis.acceleration },
    ]);
  } else {
    plots.text("Add a joint to generate displacement plots.", MARGIN, 135, 10, "#6b7280");
  }
  if (linkId) {
    const analysis = analyzeLink(document, simulation, linkId);
    drawPlot(plots, { x: MARGIN, y: 432, width: 244, height: 294 }, `${link?.name ?? linkId} angle`, "rad", [
      { label: "Angle", color: "#0f766e", samples: analysis.angle },
    ]);
    drawPlot(plots, { x: 307, y: 432, width: 244, height: 294 }, "Angular derivatives", "rad/s", [
      { label: "Velocity", color: "#e8845b", samples: analysis.angularVelocity },
      { label: "Acceleration", color: "#9b72cf", samples: analysis.angularAcceleration },
    ]);
  } else {
    plots.text("Add a link to generate angular plots.", MARGIN, 455, 10, "#6b7280");
  }
  pages.push(plots.finish());

  const jointRows = document.joints.map((joint) => {
    const point = positions[joint.id] ?? joint.position;
    return [joint.name, joint.id, joint.kind, joint.grounded ? "Yes" : "No", point.x.toFixed(4), point.y.toFixed(4), String(document.links.filter((link) => link.jointIds.includes(joint.id)).length)];
  });
  pages.push(...tablePages("Joint table", `Coordinates in ${document.units} at the rendered pose`, [
    { label: "Name", width: 86 },
    { label: "ID", width: 78 },
    { label: "Type", width: 62 },
    { label: "Ground", width: 48 },
    { label: "X", width: 76, align: "right" },
    { label: "Y", width: 76, align: "right" },
    { label: "Links", width: 50, align: "right" },
  ], jointRows));

  const linkRows = document.links.map((link) => {
    let length = 0;
    for (let index = 1; index < link.jointIds.length; index += 1) {
      const aId = link.jointIds[index - 1];
      const bId = link.jointIds[index];
      const a = aId ? positions[aId] : undefined;
      const b = bId ? positions[bId] : undefined;
      if (a && b) length += Math.hypot(b.x - a.x, b.y - a.y);
    }
    return [link.name, link.id, link.kind, link.jointIds.join(", "), length.toFixed(4), link.thickness.toFixed(3), link.hidden ? "Hidden" : "Visible"];
  });
  pages.push(...tablePages("Link table", `Lengths and thicknesses in ${document.units}`, [
    { label: "Name", width: 82 },
    { label: "ID", width: 72 },
    { label: "Type", width: 55 },
    { label: "Joint IDs", width: 118 },
    { label: "Length", width: 70, align: "right" },
    { label: "Thickness", width: 60, align: "right" },
    { label: "State", width: 50 },
  ], linkRows));

  const diagnosticRows = diagnostics.map((item) => [item.severity.toUpperCase(), item.code, item.entityId ?? "—", item.message]);
  pages.push(...tablePages("Validation findings", "Solver-independent model checks", [
    { label: "Severity", width: 58 },
    { label: "Code", width: 95 },
    { label: "Entity", width: 78 },
    { label: "Message", width: 276 },
  ], diagnosticRows.length > 0 ? diagnosticRows : [["INFO", "OK", "—", "No validation issues found."]]));
  return pages;
}

function addFooter(content: string, page: number, total: number, documentName: string): string {
  const canvas = new PdfCanvas();
  canvas.line(MARGIN, 797, PAGE_WIDTH - MARGIN, 797, "#d7e7e5", 0.6);
  canvas.text(truncate(documentName, 300, 7), MARGIN, 817, 7, "#6b7280");
  canvas.text(`Page ${page} of ${total}`, PAGE_WIDTH - MARGIN, 817, 7, "#6b7280", false, "right");
  return `${content}\n${canvas.finish()}`;
}

function concatenate(chunks: readonly Uint8Array[]): Uint8Array {
  const output = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.byteLength, 0));
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return output;
}

function encodePdf(pageContents: readonly string[], documentName: string): Uint8Array {
  const pages = pageContents.map((content, index) => addFooter(content, index + 1, pageContents.length, documentName));
  const objectBodies = new Map<number, string>();
  objectBodies.set(1, "<< /Type /Catalog /Pages 2 0 R >>");
  objectBodies.set(3, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objectBodies.set(4, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  const pageIds: number[] = [];
  pages.forEach((content, index) => {
    const contentId = 5 + index * 2;
    const pageId = contentId + 1;
    pageIds.push(pageId);
    objectBodies.set(contentId, `<< /Length ${utf8.encode(content).byteLength} >>\nstream\n${content}\nendstream`);
    objectBodies.set(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(PAGE_WIDTH)} ${number(PAGE_HEIGHT)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
  });
  objectBodies.set(2, `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`);

  const chunks: Uint8Array[] = [utf8.encode("%PDF-1.4\n%LinkageLab detailed report\n")];
  const offsets = new Array<number>(Math.max(...objectBodies.keys()) + 1).fill(0) as number[];
  let length = chunks[0]?.byteLength ?? 0;
  for (let id = 1; id < offsets.length; id += 1) {
    const body = objectBodies.get(id);
    if (!body) throw new Error(`Missing PDF object ${id}.`);
    offsets[id] = length;
    const bytes = utf8.encode(`${id} 0 obj\n${body}\nendobj\n`);
    chunks.push(bytes);
    length += bytes.byteLength;
  }
  const xrefOffset = length;
  const xref = [`xref`, `0 ${offsets.length}`, "0000000000 65535 f "];
  for (let id = 1; id < offsets.length; id += 1) xref.push(`${String(offsets[id]).padStart(10, "0")} 00000 n `);
  xref.push(`trailer`, `<< /Size ${offsets.length} /Root 1 0 R >>`, `startxref`, String(xrefOffset), "%%EOF");
  chunks.push(utf8.encode(`${xref.join("\n")}\n`));
  return concatenate(chunks);
}

/** A multi-page, dependency-free PDF with vector mechanism art, plots, tables, and numbered pages. */
export function createDetailedPdfReportBytes(
  document: MechanismDocument,
  simulation: SimulationResult,
  options: DetailedPdfReportOptions = {},
): Uint8Array {
  return encodePdf(reportPages(document, simulation, options), document.name);
}

export function createDetailedPdfReport(
  document: MechanismDocument,
  simulation: SimulationResult,
  options: DetailedPdfReportOptions = {},
): Blob {
  return new Blob([bytesToArrayBuffer(createDetailedPdfReportBytes(document, simulation, options))], { type: "application/pdf" });
}

export async function createDetailedPdfReportJob(
  document: MechanismDocument,
  simulation: SimulationResult,
  context: ExportJobContext,
  options: DetailedPdfReportOptions = {},
): Promise<Blob> {
  context.report({ phase: "layout", completed: 0, total: 3, message: "Laying out the mechanism report" });
  await context.checkpoint({ phase: "plots", completed: 1, total: 3, message: "Rendering mechanism and plots" });
  const bytes = createDetailedPdfReportBytes(document, simulation, options);
  await context.checkpoint({ phase: "document", completed: 2, total: 3, message: "Writing PDF pages and tables" });
  context.report({ phase: "complete", completed: 3, total: 3, message: "PDF report ready" });
  return new Blob([bytesToArrayBuffer(bytes)], { type: "application/pdf" });
}
