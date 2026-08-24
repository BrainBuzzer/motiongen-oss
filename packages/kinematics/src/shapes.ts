import polygonClipping from "polygon-clipping";

import type { PolygonShape, Vec2 } from "./types.js";

export type ShapeBooleanOperation = "union" | "difference" | "intersection";

type Ring = [number, number][];
type Polygon = Ring[];
type MultiPolygon = Polygon[];

function closeRing(points: Vec2[]): Ring {
  const ring: Ring = points.map((point) => [point.x, point.y]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) ring.push([...first]);
  return ring;
}

function toPolygon(shape: PolygonShape): Polygon {
  return [closeRing(shape.points), ...(shape.holes ?? []).map(closeRing)];
}

function fromRing(ring: Ring): Vec2[] {
  const points = ring.map(([x, y]) => ({ x, y }));
  if (points.length > 1) {
    const first = points[0]!;
    const last = points[points.length - 1]!;
    if (first.x === last.x && first.y === last.y) points.pop();
  }
  return points;
}

export function booleanPolygonShapes(
  first: PolygonShape,
  second: PolygonShape,
  operation: ShapeBooleanOperation,
): PolygonShape[] {
  if (first.points.length < 3 || second.points.length < 3) throw new Error("Shape booleans require two closed polygons.");
  const a = toPolygon(first);
  const b = toPolygon(second);
  let result: MultiPolygon;
  if (operation === "union") result = polygonClipping.union(a, b) as MultiPolygon;
  else if (operation === "difference") result = polygonClipping.difference(a, b) as MultiPolygon;
  else result = polygonClipping.intersection(a, b) as MultiPolygon;
  return result.flatMap((polygon, index) => {
    const exterior = polygon[0];
    if (!exterior || exterior.length < 4) return [];
    const holes = polygon.slice(1).map(fromRing).filter((ring) => ring.length >= 3);
    return [{
      id: `${operation}-${Date.now()}-${index + 1}`,
      name: `${operation[0]?.toUpperCase()}${operation.slice(1)} result ${index + 1}`,
      type: "polygon" as const,
      linkId: first.linkId || second.linkId,
      points: fromRing(exterior),
      ...(holes.length > 0 ? { holes } : {}),
      fill: first.fill,
    }];
  });
}

export function attachShapeToLink(shape: PolygonShape, linkId: string): PolygonShape {
  if (!linkId) throw new Error("Choose a link before merging a shape into it.");
  return { ...structuredClone(shape), id: `${shape.id}-linked`, name: `${shape.name} link body`, linkId };
}
