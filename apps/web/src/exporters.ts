import {
  estimateMobility,
  validateMechanism,
  type MechanismDocument,
  type SimulationResult,
  type Vec2,
} from "@linkagelab/kinematics";

function ascii(value: string): string {
  return value.normalize("NFKD").replace(/[^\x20-\x7E]/g, "?").replace(/[()\\]/g, "\\$&");
}

function pdfObject(id: number, body: string): string {
  return `${id} 0 obj\n${body}\nendobj\n`;
}

/** A compact, dependency-free PDF report with project metadata and validation. */
export function createPdfReport(document: MechanismDocument, simulation: SimulationResult): Blob {
  const diagnostics = validateMechanism(document);
  const lines = [
    document.name,
    document.description || "Planar mechanism report",
    "",
    `Units: ${document.units}`,
    `Joints: ${document.joints.length}    Links: ${document.links.length}    Mobility estimate: ${estimateMobility(document)}`,
    `Actuators: ${document.actuators.length}    Trace points: ${document.traceJointIds.length}`,
    `Simulation: ${simulation.duration.toFixed(2)} s at ${simulation.fps} fps`,
    `Converged frames: ${simulation.convergedFrames}/${simulation.samples.length}    Max residual: ${simulation.maxResidual.toExponential(3)}`,
    "",
    "Joints",
    ...document.joints.map((joint) => `${joint.name}  x=${joint.position.x.toFixed(2)}  y=${joint.position.y.toFixed(2)}  ${joint.grounded ? "grounded" : joint.kind}`),
    "",
    "Links",
    ...document.links.map((link) => `${link.name}  joints=${link.jointIds.join(", ")}  thickness=${link.thickness.toFixed(1)}`),
    "",
    "Diagnostics",
    ...(diagnostics.length ? diagnostics.map((item) => `[${item.severity.toUpperCase()}] ${item.message}`) : ["No validation issues found."]),
  ].slice(0, 42);
  const content = [
    "BT",
    "/F1 18 Tf",
    "54 744 Td",
    `(${ascii(lines[0] ?? "LinkageLab report")}) Tj`,
    "/F1 9 Tf",
    ...lines.slice(1).flatMap((line) => ["0 -16 Td", `(${ascii(line)}) Tj`]),
    "ET",
    "0.06 0.46 0.43 RG 1.5 w 54 716 m 558 716 l S",
  ].join("\n");
  const objects = [
    pdfObject(1, "<< /Type /Catalog /Pages 2 0 R >>"),
    pdfObject(2, "<< /Type /Pages /Kids [3 0 R] /Count 1 >>"),
    pdfObject(3, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"),
    pdfObject(4, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    pdfObject(5, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"),
  ];
  let output = "%PDF-1.4\n%LinkageLab\n";
  const offsets = [0];
  for (const object of objects) {
    offsets.push(output.length);
    output += object;
  }
  const xref = output.length;
  output += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) output += `${String(offset).padStart(10, "0")} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Blob([output], { type: "application/pdf" });
}

function pushAscii(target: number[], text: string): void {
  for (const char of text) target.push(char.charCodeAt(0));
}

function pushWord(target: number[], value: number): void {
  target.push(value & 255, (value >> 8) & 255);
}

function writeSubBlocks(target: number[], bytes: number[]): void {
  for (let offset = 0; offset < bytes.length; offset += 255) {
    const block = bytes.slice(offset, offset + 255);
    target.push(block.length, ...block);
  }
  target.push(0);
}

/** Valid GIF LZW stream using frequent clear codes to keep a fixed code width. */
function encodeGifPixels(indices: Uint8Array, minimumCodeSize: number): number[] {
  const clear = 1 << minimumCodeSize;
  const end = clear + 1;
  const codeWidth = minimumCodeSize + 1;
  const codes: number[] = [];
  for (const index of indices) codes.push(clear, index);
  codes.push(end);
  const bytes: number[] = [];
  let accumulator = 0;
  let bitCount = 0;
  for (const code of codes) {
    accumulator |= code << bitCount;
    bitCount += codeWidth;
    while (bitCount >= 8) {
      bytes.push(accumulator & 255);
      accumulator >>= 8;
      bitCount -= 8;
    }
  }
  if (bitCount > 0) bytes.push(accumulator & 255);
  return bytes;
}

const gifPalette: [number, number, number][] = [
  [246, 250, 250], [212, 241, 237], [15, 118, 110], [49, 151, 149],
  [91, 124, 250], [232, 132, 91], [155, 114, 207], [31, 41, 55],
];

function nearestPalette(r: number, g: number, b: number): number {
  let best = 0;
  let score = Number.POSITIVE_INFINITY;
  gifPalette.forEach((color, index) => {
    const distance = (r - color[0]) ** 2 + (g - color[1]) ** 2 + (b - color[2]) ** 2;
    if (distance < score) { best = index; score = distance; }
  });
  return best;
}

function drawGifFrame(context: CanvasRenderingContext2D, document: MechanismDocument, positions: Record<string, Vec2>, width: number, height: number): void {
  context.fillStyle = "#f6fafa";
  context.fillRect(0, 0, width, height);
  context.strokeStyle = "#d4f1ed";
  context.lineWidth = 1;
  for (let x = 0; x < width; x += 24) { context.beginPath(); context.moveTo(x, 0); context.lineTo(x, height); context.stroke(); }
  for (let y = 0; y < height; y += 24) { context.beginPath(); context.moveTo(0, y); context.lineTo(width, y); context.stroke(); }
  const all = Object.values(positions);
  const xs = all.map((point) => point.x); const ys = all.map((point) => point.y);
  const minX = Math.min(...xs, -100); const maxX = Math.max(...xs, 100);
  const minY = Math.min(...ys, -100); const maxY = Math.max(...ys, 100);
  const scale = Math.min((width - 70) / Math.max(1, maxX - minX), (height - 70) / Math.max(1, maxY - minY));
  const project = (point: Vec2): [number, number] => [
    width / 2 + (point.x - (minX + maxX) / 2) * scale,
    height / 2 - (point.y - (minY + maxY) / 2) * scale,
  ];
  document.links.forEach((link, linkIndex) => {
    const points = link.jointIds.flatMap((id) => positions[id] ? [project(positions[id]!)] : []);
    if (points.length < 2) return;
    context.beginPath();
    context.moveTo(points[0]![0], points[0]![1]);
    points.slice(1).forEach((point) => context.lineTo(point[0], point[1]));
    context.strokeStyle = ["#0f766e", "#5b7cfa", "#e8845b", "#9b72cf"][linkIndex % 4]!;
    context.lineWidth = Math.max(5, link.thickness * scale * 0.18);
    context.lineCap = "round";
    context.lineJoin = "round";
    context.stroke();
  });
  document.joints.forEach((joint) => {
    const point = project(positions[joint.id] ?? joint.position);
    context.beginPath(); context.arc(point[0], point[1], 5, 0, Math.PI * 2);
    context.fillStyle = "#f6fafa"; context.fill(); context.strokeStyle = "#0f766e"; context.lineWidth = 3; context.stroke();
  });
  context.fillStyle = "#1f2937"; context.font = "600 13px sans-serif"; context.fillText(document.name, 16, 24);
}

export async function createAnimatedGif(document: MechanismDocument, simulation: SimulationResult): Promise<Blob> {
  const width = 480;
  const height = 360;
  const canvas = documentGlobal.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Canvas rendering is unavailable in this browser.");
  const bytes: number[] = [];
  pushAscii(bytes, "GIF89a"); pushWord(bytes, width); pushWord(bytes, height);
  bytes.push(0xf2, 0, 0);
  gifPalette.forEach((color) => bytes.push(...color));
  bytes.push(0x21, 0xff, 0x0b); pushAscii(bytes, "NETSCAPE2.0"); bytes.push(3, 1, 0, 0, 0);
  const step = Math.max(1, Math.floor(simulation.samples.length / 24));
  const frames = simulation.samples.filter((_, index) => index % step === 0).slice(0, 24);
  for (const sample of frames) {
    drawGifFrame(context, document, sample.positions, width, height);
    const rgba = context.getImageData(0, 0, width, height).data;
    const indices = new Uint8Array(width * height);
    for (let index = 0; index < indices.length; index += 1) {
      const offset = index * 4;
      indices[index] = nearestPalette(rgba[offset]!, rgba[offset + 1]!, rgba[offset + 2]!);
    }
    const delay = Math.max(2, Math.round((100 * step) / simulation.fps));
    bytes.push(0x21, 0xf9, 4, 0, delay & 255, (delay >> 8) & 255, 0, 0);
    bytes.push(0x2c, 0, 0, 0, 0); pushWord(bytes, width); pushWord(bytes, height); bytes.push(0);
    bytes.push(3);
    writeSubBlocks(bytes, encodeGifPixels(indices, 3));
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  bytes.push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}

// Kept as an alias so the DOM global is unambiguous beside the document model parameters above.
const documentGlobal = window.document;

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = documentGlobal.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1_000);
}
