import type { ImageOverlay, Vec2 } from "@linkagelab/kinematics";
import type { MarqueeGesture, Rect, TransformSpec } from "./types";

const EPSILON = 1e-9;

export function addPoint(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function subtractPoint(a: Vec2, b: Vec2): Vec2 {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scalePoint(point: Vec2, scale: number): Vec2 {
  return { x: point.x * scale, y: point.y * scale };
}

export function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function normalizeRect(a: Vec2, b: Vec2): Rect {
  return { minX: Math.min(a.x, b.x), minY: Math.min(a.y, b.y), maxX: Math.max(a.x, b.x), maxY: Math.max(a.y, b.y) };
}

export function createMarquee(start: Vec2, current: Vec2): MarqueeGesture {
  return { start, current, mode: current.x < start.x ? "crossing" : "window" };
}

export function pointInRect(point: Vec2, rect: Rect, tolerance = EPSILON): boolean {
  return point.x >= rect.minX - tolerance && point.x <= rect.maxX + tolerance
    && point.y >= rect.minY - tolerance && point.y <= rect.maxY + tolerance;
}

export function rectContainsRect(container: Rect, candidate: Rect, tolerance = EPSILON): boolean {
  return candidate.minX >= container.minX - tolerance && candidate.maxX <= container.maxX + tolerance
    && candidate.minY >= container.minY - tolerance && candidate.maxY <= container.maxY + tolerance;
}

export function rectsIntersect(a: Rect, b: Rect, tolerance = EPSILON): boolean {
  return a.minX <= b.maxX + tolerance && a.maxX >= b.minX - tolerance
    && a.minY <= b.maxY + tolerance && a.maxY >= b.minY - tolerance;
}

export function boundsFromPoints(points: readonly Vec2[]): Rect | null {
  if (points.length === 0) return null;
  return points.reduce<Rect>((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y),
  }), { minX: points[0]!.x, minY: points[0]!.y, maxX: points[0]!.x, maxY: points[0]!.y });
}

export function expandRect(rect: Rect, amount: number): Rect {
  return { minX: rect.minX - amount, minY: rect.minY - amount, maxX: rect.maxX + amount, maxY: rect.maxY + amount };
}

function cross(a: Vec2, b: Vec2, c: Vec2): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

export function segmentsIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  if (((abC > EPSILON && abD < -EPSILON) || (abC < -EPSILON && abD > EPSILON))
    && ((cdA > EPSILON && cdB < -EPSILON) || (cdA < -EPSILON && cdB > EPSILON))) return true;
  const onSegment = (start: Vec2, end: Vec2, point: Vec2): boolean =>
    Math.abs(cross(start, end, point)) <= EPSILON
    && point.x >= Math.min(start.x, end.x) - EPSILON && point.x <= Math.max(start.x, end.x) + EPSILON
    && point.y >= Math.min(start.y, end.y) - EPSILON && point.y <= Math.max(start.y, end.y) + EPSILON;
  return onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b);
}

export function rectCorners(rect: Rect): [Vec2, Vec2, Vec2, Vec2] {
  return [
    { x: rect.minX, y: rect.minY },
    { x: rect.maxX, y: rect.minY },
    { x: rect.maxX, y: rect.maxY },
    { x: rect.minX, y: rect.maxY },
  ];
}

export function segmentIntersectsRect(a: Vec2, b: Vec2, rect: Rect): boolean {
  if (pointInRect(a, rect) || pointInRect(b, rect)) return true;
  const corners = rectCorners(rect);
  return segmentsIntersect(a, b, corners[0], corners[1])
    || segmentsIntersect(a, b, corners[1], corners[2])
    || segmentsIntersect(a, b, corners[2], corners[3])
    || segmentsIntersect(a, b, corners[3], corners[0]);
}

export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const currentPoint = polygon[index];
    const previousPoint = polygon[previous];
    if (!currentPoint || !previousPoint) continue;
    const crosses = (currentPoint.y > point.y) !== (previousPoint.y > point.y)
      && point.x < ((previousPoint.x - currentPoint.x) * (point.y - currentPoint.y)) / ((previousPoint.y - currentPoint.y) || EPSILON) + currentPoint.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function polygonIntersectsRect(polygon: readonly Vec2[], rect: Rect): boolean {
  if (polygon.some((point) => pointInRect(point, rect))) return true;
  if (rectCorners(rect).some((point) => pointInPolygon(point, polygon))) return true;
  for (let index = 0; index < polygon.length; index += 1) {
    const a = polygon[index];
    const b = polygon[(index + 1) % polygon.length];
    if (a && b && segmentIntersectsRect(a, b, rect)) return true;
  }
  return false;
}

export function closestPointOnSegment(point: Vec2, a: Vec2, b: Vec2): { point: Vec2; t: number; distance: number } {
  const delta = subtractPoint(b, a);
  const lengthSquared = delta.x * delta.x + delta.y * delta.y;
  const t = lengthSquared <= EPSILON ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * delta.x + (point.y - a.y) * delta.y) / lengthSquared));
  const closest = { x: a.x + delta.x * t, y: a.y + delta.y * t };
  return { point: closest, t, distance: distance(point, closest) };
}

export function transformPoint(point: Vec2, spec: TransformSpec): Vec2 {
  const radians = spec.rotationDeg * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const localX = (point.x - spec.origin.x) * spec.scaleX;
  const localY = (point.y - spec.origin.y) * spec.scaleY;
  return {
    x: spec.origin.x + localX * cosine - localY * sine + spec.translation.x,
    y: spec.origin.y + localX * sine + localY * cosine + spec.translation.y,
  };
}

export function transformVector(vector: Vec2, spec: TransformSpec): Vec2 {
  const radians = spec.rotationDeg * Math.PI / 180;
  const cosine = Math.cos(radians);
  const sine = Math.sin(radians);
  const x = vector.x * spec.scaleX;
  const y = vector.y * spec.scaleY;
  return { x: x * cosine - y * sine, y: x * sine + y * cosine };
}

export function applyAffine(point: Vec2, matrix: readonly [number, number, number, number, number, number]): Vec2 {
  const [a, b, c, d, e, f] = matrix;
  return { x: a * point.x + c * point.y + e, y: b * point.x + d * point.y + f };
}

export function imageCorners(image: ImageOverlay): [Vec2, Vec2, Vec2, Vec2] {
  const halfWidth = image.width / 2;
  const halfHeight = image.height / 2;
  return [
    applyAffine({ x: -halfWidth, y: -halfHeight }, image.transform),
    applyAffine({ x: halfWidth, y: -halfHeight }, image.transform),
    applyAffine({ x: halfWidth, y: halfHeight }, image.transform),
    applyAffine({ x: -halfWidth, y: halfHeight }, image.transform),
  ];
}

export function imageCenter(image: ImageOverlay): Vec2 {
  return { x: image.transform[4], y: image.transform[5] };
}

export function angleDegrees(a: Vec2, vertex: Vec2, b: Vec2): number {
  const left = Math.atan2(a.y - vertex.y, a.x - vertex.x);
  const right = Math.atan2(b.y - vertex.y, b.x - vertex.x);
  let angle = (right - left) * 180 / Math.PI;
  while (angle <= -180) angle += 360;
  while (angle > 180) angle -= 360;
  return angle;
}

export function selectionOrigin(bounds: Rect | null): Vec2 {
  return bounds ? { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 } : { x: 0, y: 0 };
}
