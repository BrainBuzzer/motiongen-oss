import earcut from "earcut";

import type { Link, MechanismDocument, PositionState, Vec2 } from "./types.js";
import { add, normalize, scale, sub } from "./vector.js";

export interface VectorExportOptions {
  padding?: number;
  showGrid?: boolean;
  includeLabels?: boolean;
  fabrication?: boolean;
}

export interface MeshExportOptions {
  thickness?: number;
  scale?: number;
}

interface Mesh {
  name: string;
  vertices: [number, number, number][];
  triangles: [number, number, number][];
}

const escapeXml = (value: string): string => value
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&apos;");

function currentPositions(document: MechanismDocument, state?: PositionState): Record<string, Vec2> {
  return Object.fromEntries(document.joints.map((joint) => [joint.id, state?.positions[joint.id] ?? joint.position]));
}

function bounds(points: Vec2[], padding: number): { x: number; y: number; width: number; height: number } {
  if (points.length === 0) return { x: -200, y: -150, width: 400, height: 300 };
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const minX = Math.min(...xs) - padding;
  const minY = Math.min(...ys) - padding;
  const maxX = Math.max(...xs) + padding;
  const maxY = Math.max(...ys) + padding;
  return { x: minX, y: minY, width: Math.max(1, maxX - minX), height: Math.max(1, maxY - minY) };
}

export function mechanismToSvg(
  document: MechanismDocument,
  state?: PositionState,
  options: VectorExportOptions = {},
): string {
  const positions = currentPositions(document, state);
  const padding = options.padding ?? 32;
  const allPoints = [
    ...Object.values(positions),
    ...document.shapes.flatMap((shape) => shape.type === "polygon" ? shape.points : [shape.center]),
  ];
  const viewBox = bounds(allPoints, padding);
  const gridSize = Math.max(1, document.view.gridSize);
  const output: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" role="img" aria-label="${escapeXml(document.name)}">`,
    `<title>${escapeXml(document.name)}</title>`,
    "<defs>",
    `<pattern id="grid" width="${gridSize}" height="${gridSize}" patternUnits="userSpaceOnUse"><path d="M ${gridSize} 0 L 0 0 0 ${gridSize}" fill="none" stroke="#94a3b8" stroke-opacity=".18" stroke-width=".7"/></pattern>`,
    "</defs>",
  ];
  if (options.showGrid) output.push(`<rect x="${viewBox.x}" y="${viewBox.y}" width="${viewBox.width}" height="${viewBox.height}" fill="url(#grid)"/>`);

  for (const shape of document.shapes) {
    if (shape.type === "polygon" && shape.points.length >= 3) {
      if (shape.holes && shape.holes.length > 0) {
        const rings = [shape.points, ...shape.holes]
          .map((ring) => `${ring.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ")} Z`)
          .join(" ");
        output.push(`<path d="${rings}" fill="${escapeXml(shape.fill)}" fill-opacity=".72" fill-rule="evenodd" stroke="${escapeXml(shape.fill)}" stroke-width="1.5"/>`);
      } else {
        output.push(`<polygon points="${shape.points.map((point) => `${point.x},${point.y}`).join(" ")}" fill="${escapeXml(shape.fill)}" fill-opacity=".72" stroke="${escapeXml(shape.fill)}" stroke-width="1.5"/>`);
      }
    } else if (shape.type === "circle") {
      output.push(`<circle cx="${shape.center.x}" cy="${shape.center.y}" r="${shape.radius}" fill="${escapeXml(shape.fill)}" fill-opacity=".72" stroke="${escapeXml(shape.fill)}" stroke-width="1.5"/>`);
    }
  }

  for (const slot of document.slots ?? []) {
    if (slot.hidden) continue;
    const start = positions[slot.endJointIds[0]];
    const end = positions[slot.endJointIds[1]];
    if (!start || !end) continue;
    const link = slot.linkId ? document.links.find((item) => item.id === slot.linkId) : undefined;
    const width = Math.max(5, (link?.thickness ?? 18) * 0.42);
    output.push(`<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="${options.fabrication ? "#000000" : escapeXml(slot.color)}" stroke-width="${width + 3}" stroke-linecap="round"/>`);
    output.push(`<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="${options.fabrication ? "#ffffff" : "#0f172a"}" stroke-opacity="${options.fabrication ? 1 : 0.72}" stroke-width="${width}" stroke-linecap="round"/>`);
  }

  for (const cylinder of document.cylinders ?? []) {
    if (cylinder.hidden) continue;
    const start = positions[cylinder.jointIds[0]];
    const end = positions[cylinder.jointIds[1]];
    if (!start || !end) continue;
    const middle = { x: start.x + (end.x - start.x) * 0.58, y: start.y + (end.y - start.y) * 0.58 };
    const outline = options.fabrication ? "#000000" : escapeXml(cylinder.color);
    output.push(`<line x1="${start.x}" y1="${start.y}" x2="${middle.x}" y2="${middle.y}" stroke="${outline}" stroke-width="18" stroke-linecap="round"/>`);
    output.push(`<line x1="${middle.x}" y1="${middle.y}" x2="${end.x}" y2="${end.y}" stroke="${options.fabrication ? "#000000" : "#94a3b8"}" stroke-width="8" stroke-linecap="round"/>`);
  }

  for (const link of document.links) {
    const points = link.jointIds.map((jointId) => positions[jointId]).filter((point): point is Vec2 => Boolean(point));
    if (points.length < 2 || link.hidden) continue;
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1]!;
      const b = points[index]!;
      const stroke = options.fabrication ? "#000000" : link.color;
      const fill = options.fabrication ? "none" : stroke;
      output.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="${escapeXml(stroke)}" stroke-width="${link.thickness}" stroke-linecap="round" stroke-opacity="${options.fabrication ? 1 : 0.72}" fill="${fill}"/>`);
      if (options.fabrication) {
        output.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#ffffff" stroke-width="${Math.max(1, link.thickness - 2)}" stroke-linecap="round"/>`);
      }
    }
  }

  for (const joint of document.joints) {
    const point = positions[joint.id];
    if (!point) continue;
    if (options.fabrication) {
      output.push(`<circle cx="${point.x}" cy="${point.y}" r="4" fill="#ffffff" stroke="#000000" stroke-width="1.5"/>`);
    } else {
      output.push(`<circle cx="${point.x}" cy="${point.y}" r="6" fill="#f8fafc" stroke="${joint.grounded ? "#8b5cf6" : "#0f172a"}" stroke-width="${joint.grounded ? 3 : 2}"/>`);
      if (joint.kind === "prismatic" && joint.slider) {
        const direction = normalize(joint.slider.axis);
        const start = add(point, scale(direction, -22));
        const end = add(point, scale(direction, 22));
        output.push(`<line x1="${start.x}" y1="${start.y}" x2="${end.x}" y2="${end.y}" stroke="#0ea5e9" stroke-width="2"/>`);
      }
    }
    if (options.includeLabels) output.push(`<text x="${point.x + 9}" y="${point.y - 9}" font-family="Inter, sans-serif" font-size="10" fill="#334155">${escapeXml(joint.name)}</text>`);
  }
  if (!options.fabrication) {
    for (const measurement of document.measurements ?? []) {
      if (measurement.hidden) continue;
      if (measurement.type === "distance") {
        const a = positions[measurement.jointIds[0]];
        const b = positions[measurement.jointIds[1]];
        if (!a || !b) continue;
        const value = measurement.value ?? Math.hypot(b.x - a.x, b.y - a.y);
        output.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="5 4"/>`);
        output.push(`<text x="${(a.x + b.x) / 2}" y="${(a.y + b.y) / 2 - 7}" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" fill="#b45309">${value.toFixed(2)} ${escapeXml(document.units)}</text>`);
      } else {
        const a = positions[measurement.jointIds[0]];
        const vertex = positions[measurement.jointIds[1]];
        const b = positions[measurement.jointIds[2]];
        if (!a || !vertex || !b) continue;
        const startAngle = Math.atan2(a.y - vertex.y, a.x - vertex.x);
        let endAngle = Math.atan2(b.y - vertex.y, b.x - vertex.x);
        while (endAngle < startAngle) endAngle += Math.PI * 2;
        if (endAngle - startAngle > Math.PI) endAngle -= Math.PI * 2;
        const radius = 24;
        const startPoint = { x: vertex.x + Math.cos(startAngle) * radius, y: vertex.y + Math.sin(startAngle) * radius };
        const endPoint = { x: vertex.x + Math.cos(endAngle) * radius, y: vertex.y + Math.sin(endAngle) * radius };
        const largeArc = Math.abs(endAngle - startAngle) > Math.PI ? 1 : 0;
        const sweep = endAngle >= startAngle ? 1 : 0;
        const degrees = measurement.valueDeg ?? Math.abs((endAngle - startAngle) * 180 / Math.PI);
        output.push(`<path d="M ${startPoint.x} ${startPoint.y} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${endPoint.x} ${endPoint.y}" fill="none" stroke="#f59e0b" stroke-width="1.5"/>`);
        output.push(`<text x="${vertex.x}" y="${vertex.y - radius - 6}" text-anchor="middle" font-family="Inter, sans-serif" font-size="10" fill="#b45309">${degrees.toFixed(1)}°</text>`);
      }
    }
  }
  output.push("</svg>");
  return output.join("\n");
}

function capsulePolygon(a: Vec2, b: Vec2, radius: number, arcSegments = 8): Vec2[] {
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const result: Vec2[] = [];
  for (let index = 0; index <= arcSegments; index += 1) {
    const theta = angle - Math.PI / 2 + (index / arcSegments) * Math.PI;
    result.push({ x: b.x + Math.cos(theta) * radius, y: b.y + Math.sin(theta) * radius });
  }
  for (let index = 0; index <= arcSegments; index += 1) {
    const theta = angle + Math.PI / 2 + (index / arcSegments) * Math.PI;
    result.push({ x: a.x + Math.cos(theta) * radius, y: a.y + Math.sin(theta) * radius });
  }
  return result;
}

function extrudePolygon(name: string, polygon: Vec2[], height: number, factor: number, holes: Vec2[][] = []): Mesh {
  const rings = [polygon, ...holes.filter((ring) => ring.length >= 3)];
  const flatPoints = rings.flat();
  const holeIndices: number[] = [];
  let offset = polygon.length;
  for (const hole of rings.slice(1)) {
    holeIndices.push(offset);
    offset += hole.length;
  }
  const vertices: Mesh["vertices"] = [
    ...flatPoints.map((point) => [point.x * factor, -point.y * factor, 0] as [number, number, number]),
    ...flatPoints.map((point) => [point.x * factor, -point.y * factor, height * factor] as [number, number, number]),
  ];
  const triangles: Mesh["triangles"] = [];
  const faceIndices = earcut(flatPoints.flatMap((point) => [point.x, -point.y]), holeIndices, 2);
  const count = flatPoints.length;
  for (let index = 0; index < faceIndices.length; index += 3) {
    const a = faceIndices[index];
    const b = faceIndices[index + 1];
    const c = faceIndices[index + 2];
    if (a === undefined || b === undefined || c === undefined) continue;
    triangles.push([a, c, b]);
    triangles.push([count + a, count + b, count + c]);
  }
  let ringOffset = 0;
  for (const ring of rings) {
    for (let index = 0; index < ring.length; index += 1) {
      const current = ringOffset + index;
      const next = ringOffset + (index + 1) % ring.length;
      triangles.push([current, next, count + next], [current, count + next, count + current]);
    }
    ringOffset += ring.length;
  }
  return { name, vertices, triangles };
}

function linkMeshes(document: MechanismDocument, state?: PositionState, options: MeshExportOptions = {}): Mesh[] {
  const positions = currentPositions(document, state);
  const height = options.thickness ?? 3.175;
  const factor = options.scale ?? 1;
  const meshes: Mesh[] = [];
  for (const link of document.links) {
    if (link.hidden) continue;
    const attachedShape = document.shapes.find((shape) => shape.linkId === link.id && shape.type === "polygon");
    const slotHoles = (document.slots ?? []).flatMap((slot) => {
      if (slot.hidden || slot.linkId !== link.id) return [];
      const start = positions[slot.endJointIds[0]];
      const end = positions[slot.endJointIds[1]];
      if (!start || !end) return [];
      return [capsulePolygon(start, end, Math.max(2, link.thickness * 0.2), 10)];
    });
    if (attachedShape?.type === "polygon" && attachedShape.points.length >= 3) {
      meshes.push(extrudePolygon(link.name, attachedShape.points, height, factor, [...(attachedShape.holes ?? []), ...slotHoles]));
      continue;
    }
    const [aId, bId] = link.jointIds;
    const a = aId ? positions[aId] : undefined;
    const b = bId ? positions[bId] : undefined;
    if (!a || !b) continue;
    meshes.push(extrudePolygon(link.name, capsulePolygon(a, b, Math.max(2, link.thickness / 2)), height, factor, slotHoles));
  }
  return meshes;
}

export function mechanismToObj(
  document: MechanismDocument,
  state?: PositionState,
  options: MeshExportOptions = {},
): string {
  const output = [`# ${document.name}`, "# Generated by LinkageLab"];
  let vertexOffset = 1;
  for (const mesh of linkMeshes(document, state, options)) {
    output.push(`o ${mesh.name.replaceAll(/\s+/g, "_")}`);
    for (const vertex of mesh.vertices) output.push(`v ${vertex[0]} ${vertex[1]} ${vertex[2]}`);
    for (const triangle of mesh.triangles) {
      output.push(`f ${triangle[0] + vertexOffset} ${triangle[1] + vertexOffset} ${triangle[2] + vertexOffset}`);
    }
    vertexOffset += mesh.vertices.length;
  }
  return output.join("\n");
}

function normal(a: [number, number, number], b: [number, number, number], c: [number, number, number]): [number, number, number] {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
  const value: [number, number, number] = [
    ab[1] * ac[2] - ab[2] * ac[1],
    ab[2] * ac[0] - ab[0] * ac[2],
    ab[0] * ac[1] - ab[1] * ac[0],
  ];
  const magnitude = Math.hypot(...value) || 1;
  return [value[0] / magnitude, value[1] / magnitude, value[2] / magnitude];
}

export function mechanismToStl(
  document: MechanismDocument,
  state?: PositionState,
  options: MeshExportOptions = {},
): string {
  const output = [`solid ${document.name.replaceAll(/\s+/g, "_")}`];
  for (const mesh of linkMeshes(document, state, options)) {
    for (const triangle of mesh.triangles) {
      const a = mesh.vertices[triangle[0]]!;
      const b = mesh.vertices[triangle[1]]!;
      const c = mesh.vertices[triangle[2]]!;
      const n = normal(a, b, c);
      output.push(`  facet normal ${n[0]} ${n[1]} ${n[2]}`);
      output.push("    outer loop");
      output.push(`      vertex ${a[0]} ${a[1]} ${a[2]}`);
      output.push(`      vertex ${b[0]} ${b[1]} ${b[2]}`);
      output.push(`      vertex ${c[0]} ${c[1]} ${c[2]}`);
      output.push("    endloop", "  endfacet");
    }
  }
  output.push(`endsolid ${document.name.replaceAll(/\s+/g, "_")}`);
  return output.join("\n");
}
