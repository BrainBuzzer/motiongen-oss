import type { Vec2 } from "./types.js";

export const EPSILON = 1e-9;

export const add = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, y: a.y + b.y });
export const sub = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, y: a.y - b.y });
export const scale = (a: Vec2, value: number): Vec2 => ({ x: a.x * value, y: a.y * value });
export const dot = (a: Vec2, b: Vec2): number => a.x * b.x + a.y * b.y;
export const cross = (a: Vec2, b: Vec2): number => a.x * b.y - a.y * b.x;
export const lengthSquared = (a: Vec2): number => dot(a, a);
export const length = (a: Vec2): number => Math.sqrt(lengthSquared(a));
export const distance = (a: Vec2, b: Vec2): number => length(sub(b, a));
export const normalize = (a: Vec2): Vec2 => {
  const magnitude = length(a);
  return magnitude < EPSILON ? { x: 1, y: 0 } : scale(a, 1 / magnitude);
};
export const rotate = (a: Vec2, radians: number): Vec2 => ({
  x: a.x * Math.cos(radians) - a.y * Math.sin(radians),
  y: a.x * Math.sin(radians) + a.y * Math.cos(radians),
});
export const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
});
export const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));
export const angleOf = (a: Vec2, b: Vec2): number => Math.atan2(b.y - a.y, b.x - a.x);
export const radToDeg = (radians: number): number => (radians * 180) / Math.PI;
export const degToRad = (degrees: number): number => (degrees * Math.PI) / 180;

export function circleIntersections(
  centerA: Vec2,
  radiusA: number,
  centerB: Vec2,
  radiusB: number,
): [Vec2, Vec2] | null {
  const delta = sub(centerB, centerA);
  const d = length(delta);
  if (d < EPSILON || d > radiusA + radiusB || d < Math.abs(radiusA - radiusB)) return null;
  const along = (radiusA * radiusA - radiusB * radiusB + d * d) / (2 * d);
  const heightSquared = Math.max(0, radiusA * radiusA - along * along);
  const height = Math.sqrt(heightSquared);
  const direction = scale(delta, 1 / d);
  const midpoint = add(centerA, scale(direction, along));
  const perpendicular = { x: -direction.y, y: direction.x };
  return [add(midpoint, scale(perpendicular, height)), add(midpoint, scale(perpendicular, -height))];
}

export function closestPointOnLine(point: Vec2, origin: Vec2, axis: Vec2, min?: number, max?: number): Vec2 {
  const direction = normalize(axis);
  let t = dot(sub(point, origin), direction);
  if (min !== undefined) t = Math.max(min, t);
  if (max !== undefined) t = Math.min(max, t);
  return add(origin, scale(direction, t));
}

export function centroid(points: Vec2[]): Vec2 {
  if (points.length === 0) return { x: 0, y: 0 };
  const sum = points.reduce((acc, point) => add(acc, point), { x: 0, y: 0 });
  return scale(sum, 1 / points.length);
}
