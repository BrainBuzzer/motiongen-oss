import type { GeometryCircle, GeometryEntity, GeometryLine, GeometryPoint, Vec2 } from "./types.js";
import { add, circleIntersections, cross, distance, dot, lerp, normalize, scale, sub } from "./vector.js";

export interface ResolvedGeometry {
  entities: GeometryEntity[];
  diagnostics: string[];
}

function lineIntersection(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const r = sub(a2, a1);
  const s = sub(b2, b1);
  const denominator = cross(r, s);
  if (Math.abs(denominator) < 1e-9) return null;
  const t = cross(sub(b1, a1), s) / denominator;
  return add(a1, scale(r, t));
}

function lineCircleIntersections(a: Vec2, b: Vec2, center: Vec2, radius: number): Vec2[] {
  const direction = normalize(sub(b, a));
  const offset = sub(a, center);
  const projection = dot(offset, direction);
  const discriminant = projection * projection - (dot(offset, offset) - radius * radius);
  if (discriminant < -1e-9) return [];
  const root = Math.sqrt(Math.max(0, discriminant));
  return [add(a, scale(direction, -projection - root)), add(a, scale(direction, -projection + root))];
}

function resolveLineEndpoints(
  line: GeometryLine,
  points: Map<string, GeometryPoint>,
): [Vec2, Vec2] | null {
  const a = points.get(line.pointAId)?.position;
  const b = points.get(line.pointBId)?.position;
  return a && b ? [a, b] : null;
}

function resolveCircle(
  circle: GeometryCircle,
  points: Map<string, GeometryPoint>,
): { center: Vec2; radius: number } | null {
  const center = points.get(circle.centerPointId)?.position;
  const radiusPoint = circle.radiusPointId ? points.get(circle.radiusPointId)?.position : undefined;
  if (!center) return null;
  const radius = radiusPoint ? distance(center, radiusPoint) : circle.radius;
  return radius !== undefined && radius > 1e-9 ? { center, radius } : null;
}

function intersectionCandidates(
  first: GeometryEntity,
  second: GeometryEntity,
  points: Map<string, GeometryPoint>,
): Vec2[] {
  if ((first.type === "line" || first.type === "segment") && (second.type === "line" || second.type === "segment")) {
    const a = resolveLineEndpoints(first, points);
    const b = resolveLineEndpoints(second, points);
    const intersection = a && b ? lineIntersection(a[0], a[1], b[0], b[1]) : null;
    return intersection ? [intersection] : [];
  }
  if ((first.type === "line" || first.type === "segment") && second.type === "geometry-circle") {
    const line = resolveLineEndpoints(first, points);
    const circle = resolveCircle(second, points);
    return line && circle ? lineCircleIntersections(line[0], line[1], circle.center, circle.radius) : [];
  }
  if (first.type === "geometry-circle" && (second.type === "line" || second.type === "segment")) {
    return intersectionCandidates(second, first, points);
  }
  if (first.type === "geometry-circle" && second.type === "geometry-circle") {
    const a = resolveCircle(first, points);
    const b = resolveCircle(second, points);
    const intersections = a && b ? circleIntersections(a.center, a.radius, b.center, b.radius) : null;
    return intersections ?? [];
  }
  return [];
}

export function resolveGeometry(input: GeometryEntity[]): ResolvedGeometry {
  const entities = structuredClone(input);
  const diagnostics: string[] = [];

  for (let pass = 0; pass < Math.max(2, entities.length); pass += 1) {
    const points = new Map(entities.filter((entity): entity is GeometryPoint => entity.type === "point").map((point) => [point.id, point]));
    const byId = new Map(entities.map((entity) => [entity.id, entity]));
    let changed = false;

    for (const entity of entities) {
      if (entity.type === "point" && entity.construction?.kind === "midpoint") {
        const a = points.get(entity.construction.pointAId)?.position;
        const b = points.get(entity.construction.pointBId)?.position;
        if (a && b) {
          const next = lerp(a, b, 0.5);
          changed ||= distance(next, entity.position) > 1e-9;
          entity.position = next;
        }
      } else if (entity.type === "point" && entity.construction?.kind === "intersection") {
        const a = byId.get(entity.construction.entityAId);
        const b = byId.get(entity.construction.entityBId);
        const candidates = a && b ? intersectionCandidates(a, b, points) : [];
        const next = candidates[entity.construction.branch] ?? candidates[0];
        if (next) {
          changed ||= distance(next, entity.position) > 1e-9;
          entity.position = next;
        }
      } else if ((entity.type === "line" || entity.type === "segment") && entity.construction) {
        const construction = entity.construction;
        if (construction.kind === "parallel" || construction.kind === "perpendicular") {
          const source = byId.get(construction.lineId);
          const through = points.get(construction.throughPointId);
          if (source && (source.type === "line" || source.type === "segment") && through) {
            const sourceEndpoints = resolveLineEndpoints(source, points);
            const endPoint = points.get(entity.pointBId);
            const startPoint = points.get(entity.pointAId);
            if (sourceEndpoints && startPoint && endPoint) {
              const sourceDirection = normalize(sub(sourceEndpoints[1], sourceEndpoints[0]));
              const direction = construction.kind === "parallel"
                ? sourceDirection
                : { x: -sourceDirection.y, y: sourceDirection.x };
              startPoint.position = { ...through.position };
              endPoint.position = add(through.position, scale(direction, Math.max(1, distance(startPoint.position, endPoint.position))));
              changed = true;
            }
          }
        } else if (construction.kind === "perpendicular-bisector") {
          const source = byId.get(construction.segmentId);
          const startPoint = points.get(entity.pointAId);
          const endPoint = points.get(entity.pointBId);
          if (source && (source.type === "line" || source.type === "segment") && startPoint && endPoint) {
            const sourceEndpoints = resolveLineEndpoints(source, points);
            if (sourceEndpoints) {
              const middle = lerp(sourceEndpoints[0], sourceEndpoints[1], 0.5);
              const sourceDirection = normalize(sub(sourceEndpoints[1], sourceEndpoints[0]));
              const direction = { x: -sourceDirection.y, y: sourceDirection.x };
              const halfLength = Math.max(40, distance(sourceEndpoints[0], sourceEndpoints[1]) * 0.75);
              startPoint.position = add(middle, scale(direction, -halfLength));
              endPoint.position = add(middle, scale(direction, halfLength));
              changed = true;
            }
          }
        }
      }
    }
    if (!changed) break;
  }

  const pointIds = new Set(entities.filter((entity) => entity.type === "point").map((entity) => entity.id));
  for (const entity of entities) {
    if ((entity.type === "line" || entity.type === "segment") && (!pointIds.has(entity.pointAId) || !pointIds.has(entity.pointBId))) {
      diagnostics.push(`${entity.name} references a missing construction point.`);
    }
    if (entity.type === "geometry-circle" && !pointIds.has(entity.centerPointId)) {
      diagnostics.push(`${entity.name} references a missing center point.`);
    }
  }
  return { entities, diagnostics };
}
