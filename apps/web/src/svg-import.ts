import type { LinkShape, Vec2 } from "@linkagelab/kinematics";

const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_SVG_ELEMENTS = 500;

export interface SvgShapeImportOptions {
  scale?: number;
  idPrefix?: string;
  defaultFill?: string;
}

function finite(value: string | null, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export function parseSvgPoints(value: string): Vec2[] {
  const numbers = value.trim().split(/[\s,]+/).map(Number).filter(Number.isFinite);
  const points: Vec2[] = [];
  for (let index = 0; index + 1 < numbers.length; index += 2) points.push({ x: numbers[index]!, y: numbers[index + 1]! });
  return points;
}

function sanitizeMountedSvg(svg: SVGSVGElement): void {
  svg.querySelectorAll("script,style,foreignObject,image,use,a,iframe,object,embed,link,metadata").forEach((element) => element.remove());
  svg.querySelectorAll("*").forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name) || /^(?:href|xlink:href)$/i.test(attribute.name)) element.removeAttribute(attribute.name);
    }
  });
}

function elementFill(element: SVGElement, fallback: string): string {
  const raw = element.getAttribute("fill") || globalThis.getComputedStyle?.(element).fill || fallback;
  return raw === "none" || raw === "transparent" || raw.startsWith("url(") ? fallback : raw;
}

function transformedPoint(element: SVGGraphicsElement, point: Vec2, center: Vec2, scaleValue: number): Vec2 {
  const matrix = element.getCTM();
  const transformed = matrix ? new DOMPoint(point.x, point.y).matrixTransform(matrix) : new DOMPoint(point.x, point.y);
  return { x: (transformed.x - center.x) * scaleValue, y: (center.y - transformed.y) * scaleValue };
}

function samplePath(element: SVGPathElement): Vec2[] {
  const length = element.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) return [];
  const count = Math.max(12, Math.min(180, Math.ceil(length / 6)));
  return Array.from({ length: count }, (_, index) => {
    const point = element.getPointAtLength((index / count) * length);
    return { x: point.x, y: point.y };
  });
}

function sourcePoints(element: SVGGraphicsElement): Vec2[] {
  const tag = element.tagName.toLowerCase();
  if (tag === "polygon" || tag === "polyline") return parseSvgPoints(element.getAttribute("points") ?? "");
  if (tag === "rect") {
    const x = finite(element.getAttribute("x"));
    const y = finite(element.getAttribute("y"));
    const width = Math.max(0, finite(element.getAttribute("width")));
    const height = Math.max(0, finite(element.getAttribute("height")));
    return [{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }];
  }
  if (tag === "circle" || tag === "ellipse") {
    const cx = finite(element.getAttribute("cx"));
    const cy = finite(element.getAttribute("cy"));
    const rx = tag === "circle" ? Math.max(0, finite(element.getAttribute("r"))) : Math.max(0, finite(element.getAttribute("rx")));
    const ry = tag === "circle" ? rx : Math.max(0, finite(element.getAttribute("ry")));
    return Array.from({ length: 48 }, (_, index) => {
      const angle = (index / 48) * Math.PI * 2;
      return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry };
    });
  }
  if (tag === "line") {
    return [
      { x: finite(element.getAttribute("x1")), y: finite(element.getAttribute("y1")) },
      { x: finite(element.getAttribute("x2")), y: finite(element.getAttribute("y2")) },
    ];
  }
  if (tag === "path") return samplePath(element as SVGPathElement);
  return [];
}

/**
 * Converts common SVG geometry into editable LinkageLab polygon shapes. The
 * source is parsed as inert XML, active/external content is removed, and only
 * geometry is sampled. No source scripts, images, links, or styles are kept.
 */
export async function importSvgAsShapes(
  source: string,
  filename: string,
  options: SvgShapeImportOptions = {},
): Promise<LinkShape[]> {
  if (source.length > 8 * 1024 * 1024) throw new Error("SVG input is larger than 8 MiB.");
  const parsed = new DOMParser().parseFromString(source, "image/svg+xml");
  if (parsed.querySelector("parsererror") || parsed.documentElement.tagName.toLowerCase() !== "svg") throw new Error("The SVG file is malformed.");
  const mounted = globalThis.document.importNode(parsed.documentElement, true) as unknown as SVGSVGElement;
  sanitizeMountedSvg(mounted);
  mounted.setAttribute("xmlns", SVG_NS);
  mounted.style.position = "fixed";
  mounted.style.left = "-100000px";
  mounted.style.top = "-100000px";
  mounted.style.visibility = "hidden";
  mounted.style.pointerEvents = "none";
  const viewBox = mounted.viewBox.baseVal;
  const width = viewBox.width || finite(mounted.getAttribute("width"), 100);
  const height = viewBox.height || finite(mounted.getAttribute("height"), 100);
  const originX = viewBox.width ? viewBox.x : 0;
  const originY = viewBox.height ? viewBox.y : 0;
  const center = { x: originX + width / 2, y: originY + height / 2 };
  const scaleValue = Number.isFinite(options.scale) ? Math.max(1e-6, Math.abs(options.scale!)) : 1;
  const prefix = options.idPrefix ?? `svg-${Date.now().toString(36)}`;
  const fallback = options.defaultFill ?? "#5b7cfa";
  globalThis.document.body.append(mounted);
  try {
    const elements = [...mounted.querySelectorAll<SVGGraphicsElement>("path,polygon,polyline,rect,circle,ellipse,line")];
    if (elements.length > MAX_SVG_ELEMENTS) throw new Error(`SVG contains more than ${MAX_SVG_ELEMENTS} geometry elements.`);
    const stem = filename.replace(/\.svg$/i, "").trim() || "Imported SVG";
    return elements.flatMap((element, index): LinkShape[] => {
      const points = sourcePoints(element);
      if (points.length < 2) return [];
      const transformed = points.map((point) => transformedPoint(element, point, center, scaleValue));
      // Open lines are given a small visual thickness by duplicating their
      // endpoints into a narrow editable polygon.
      const polygon = transformed.length === 2
        ? (() => {
            const [a, b] = transformed as [Vec2, Vec2];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const magnitude = Math.hypot(dx, dy) || 1;
            const nx = (-dy / magnitude) * 1.5;
            const ny = (dx / magnitude) * 1.5;
            return [{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }, { x: b.x - nx, y: b.y - ny }, { x: a.x - nx, y: a.y - ny }];
          })()
        : transformed;
      return [{
        id: `${prefix}-${index + 1}`,
        name: `${stem} ${index + 1}`,
        type: "polygon",
        linkId: "unassigned",
        points: polygon,
        fill: elementFill(element, fallback),
      }];
    });
  } finally {
    mounted.remove();
  }
}
