import type {
  Link,
  LinkShape,
  MechanismDocument,
  PolygonShape,
  SimulationSample,
  Vec2,
} from "@linkagelab/kinematics";

const EPSILON = 1e-9;

export interface Bounds2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface ViewBox2D {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RigidFrame2D {
  origin: Vec2;
  angle: number;
}

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

export interface LinkPlane {
  linkId: string;
  index: number;
  z: number;
  thickness: number;
}

export interface JointRod {
  jointId: string;
  linkIds: string[];
  zStart: number;
  zEnd: number;
}

export interface JointSpacer {
  jointId: string;
  lowerLinkId: string;
  upperLinkId: string;
  zStart: number;
  zEnd: number;
}

export interface AssemblyLayout {
  planes: LinkPlane[];
  rods: JointRod[];
  spacers: JointSpacer[];
}

export interface AssemblyLayoutOptions {
  planeGap?: number;
  plateThickness?: number;
  rodOverhang?: number;
}

export type PositionMap = Readonly<Record<string, Vec2 | undefined>>;

function finitePoint(point: Vec2 | undefined): point is Vec2 {
  return Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y));
}

function distance(a: Vec2, b: Vec2): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function pointsEqual(a: Vec2, b: Vec2, tolerance = EPSILON): boolean {
  return distance(a, b) <= tolerance;
}

export function positionForJoint(
  jointId: string,
  positions: PositionMap,
  document: Pick<MechanismDocument, "joints">,
): Vec2 | undefined {
  const current = positions[jointId];
  if (finitePoint(current)) return current;
  return document.joints.find((joint) => joint.id === jointId)?.position;
}

/** Resolves a link polyline while retaining its declared joint order. */
export function pointsForLink(
  link: Pick<Link, "jointIds">,
  positions: PositionMap,
  document: Pick<MechanismDocument, "joints">,
): Vec2[] {
  return link.jointIds.flatMap((jointId) => {
    const point = positionForJoint(jointId, positions, document);
    return point ? [point] : [];
  });
}

/** Returns a stable rigid frame using the first non-coincident pair in a link. */
export function rigidFrame(points: readonly Vec2[]): RigidFrame2D {
  const origin = points.find(finitePoint) ?? { x: 0, y: 0 };
  const directionPoint = points.find((point) => finitePoint(point) && !pointsEqual(point, origin));
  return {
    origin: { ...origin },
    angle: directionPoint
      ? Math.atan2(directionPoint.y - origin.y, directionPoint.x - origin.x)
      : 0,
  };
}

export function worldToFrame(point: Vec2, frame: RigidFrame2D): Vec2 {
  const dx = point.x - frame.origin.x;
  const dy = point.y - frame.origin.y;
  const cosine = Math.cos(frame.angle);
  const sine = Math.sin(frame.angle);
  return {
    x: dx * cosine + dy * sine,
    y: -dx * sine + dy * cosine,
  };
}

export function frameToWorld(point: Vec2, frame: RigidFrame2D): Vec2 {
  const cosine = Math.cos(frame.angle);
  const sine = Math.sin(frame.angle);
  return {
    x: frame.origin.x + point.x * cosine - point.y * sine,
    y: frame.origin.y + point.x * sine + point.y * cosine,
  };
}

export function transformBetweenFrames(point: Vec2, from: RigidFrame2D, to: RigidFrame2D): Vec2 {
  return frameToWorld(worldToFrame(point, from), to);
}

export function linkFrames(
  document: Pick<MechanismDocument, "joints">,
  link: Pick<Link, "jointIds">,
  positions: PositionMap,
): { rest: RigidFrame2D; current: RigidFrame2D } {
  const restPositions = Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position]));
  return {
    rest: rigidFrame(pointsForLink(link, restPositions, document)),
    current: rigidFrame(pointsForLink(link, positions, document)),
  };
}

/**
 * Moves an attached outline with its link using the link's rest/current rigid
 * frames. Shape coordinates remain interoperable with the existing world-space
 * project schema.
 */
export function transformAttachedShape(
  shape: LinkShape,
  link: Pick<Link, "jointIds">,
  document: Pick<MechanismDocument, "joints">,
  positions: PositionMap,
): LinkShape {
  const { rest, current } = linkFrames(document, link, positions);
  const move = (point: Vec2) => transformBetweenFrames(point, rest, current);
  if (shape.type === "circle") return { ...shape, center: move(shape.center) };
  return {
    ...shape,
    points: shape.points.map(move),
    ...(shape.holes ? { holes: shape.holes.map((hole) => hole.map(move)) } : {}),
  };
}

export function polygonSvgPath(shape: Pick<PolygonShape, "points" | "holes">): string {
  return [shape.points, ...(shape.holes ?? [])]
    .map((ring) => svgPath(ring, true))
    .filter(Boolean)
    .join(" ");
}

export function svgPath(points: readonly Vec2[], close = false): string {
  const valid = points.filter(finitePoint);
  if (valid.length === 0) return "";
  const commands = valid.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`);
  if (close && valid.length >= 3) commands.push("Z");
  return commands.join(" ");
}

/** A rounded capsule polygon suitable for SVG, extrusion, and hit testing. */
export function capsuleOutline(a: Vec2, b: Vec2, radius: number, arcSegments = 10): Vec2[] {
  const safeRadius = Math.max(EPSILON, Math.abs(radius));
  const safeSegments = Math.max(3, Math.floor(arcSegments));
  const length = distance(a, b);
  if (length <= EPSILON) {
    return Array.from({ length: safeSegments * 2 }, (_, index) => {
      const angle = (index / (safeSegments * 2)) * Math.PI * 2;
      return { x: a.x + Math.cos(angle) * safeRadius, y: a.y + Math.sin(angle) * safeRadius };
    });
  }
  const angle = Math.atan2(b.y - a.y, b.x - a.x);
  const outline: Vec2[] = [];
  for (let index = 0; index <= safeSegments; index += 1) {
    const theta = angle + Math.PI / 2 + (index / safeSegments) * Math.PI;
    outline.push({ x: a.x + Math.cos(theta) * safeRadius, y: a.y + Math.sin(theta) * safeRadius });
  }
  for (let index = 0; index <= safeSegments; index += 1) {
    const theta = angle - Math.PI / 2 + (index / safeSegments) * Math.PI;
    outline.push({ x: b.x + Math.cos(theta) * safeRadius, y: b.y + Math.sin(theta) * safeRadius });
  }
  return outline;
}

/**
 * Produces evenly spaced, non-endpoint perforations. The run is centered so
 * short links do not receive a visually awkward partial pitch.
 */
export function segmentPerforations(a: Vec2, b: Vec2, spacing: number, endpointInset: number): Vec2[] {
  const length = distance(a, b);
  const safeSpacing = Math.max(EPSILON, Math.abs(spacing));
  const safeInset = Math.max(0, endpointInset);
  const usable = length - safeInset * 2;
  if (usable < -EPSILON || length <= EPSILON) return [];
  const count = Math.floor(Math.max(0, usable) / safeSpacing) + 1;
  const occupied = (count - 1) * safeSpacing;
  const start = (length - occupied) / 2;
  const dx = (b.x - a.x) / length;
  const dy = (b.y - a.y) / length;
  return Array.from({ length: count }, (_, index) => ({
    x: a.x + dx * (start + index * safeSpacing),
    y: a.y + dy * (start + index * safeSpacing),
  })).filter((point) => distance(point, a) > safeInset - EPSILON && distance(point, b) > safeInset - EPSILON);
}

export function polylinePerforations(
  points: readonly Vec2[],
  spacing: number,
  endpointInset: number,
  dedupeTolerance = 0.5,
): Vec2[] {
  const result: Vec2[] = [];
  for (let index = 1; index < points.length; index += 1) {
    const a = points[index - 1];
    const b = points[index];
    if (!a || !b) continue;
    for (const candidate of segmentPerforations(a, b, spacing, endpointInset)) {
      if (!result.some((point) => distance(point, candidate) <= dedupeTolerance)) result.push(candidate);
    }
  }
  return result;
}

export function pointInPolygon(point: Vec2, polygon: readonly Vec2[]): boolean {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const a = polygon[index];
    const b = polygon[previous];
    if (!a || !b) continue;
    const crosses = (a.y > point.y) !== (b.y > point.y)
      && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y || EPSILON) + a.x;
    if (crosses) inside = !inside;
  }
  return inside;
}

export function boundsOf(points: readonly Vec2[]): Bounds2D | null {
  const valid = points.filter(finitePoint);
  if (valid.length === 0) return null;
  return valid.reduce<Bounds2D>((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x),
    maxY: Math.max(bounds.maxY, point.y),
  }), {
    minX: valid[0]!.x,
    minY: valid[0]!.y,
    maxX: valid[0]!.x,
    maxY: valid[0]!.y,
  });
}

export function paddedViewBox(points: readonly Vec2[], padding = 40, minimumExtent = 120): ViewBox2D {
  const bounds = boundsOf(points);
  if (!bounds) return { x: -minimumExtent / 2, y: -minimumExtent / 2, width: minimumExtent, height: minimumExtent };
  const width = Math.max(minimumExtent, bounds.maxX - bounds.minX + padding * 2);
  const height = Math.max(minimumExtent, bounds.maxY - bounds.minY + padding * 2);
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerY = (bounds.minY + bounds.maxY) / 2;
  return { x: centerX - width / 2, y: centerY - height / 2, width, height };
}

export function tracePoints(samples: readonly SimulationSample[], jointId: string): Vec2[] {
  return samples.flatMap((sample) => {
    const point = sample.positions[jointId];
    return finitePoint(point) ? [point] : [];
  });
}

export function mechanismViewPoints(
  document: MechanismDocument,
  positions: PositionMap,
  samples: readonly SimulationSample[] = [],
): Vec2[] {
  const points = document.joints.flatMap((joint) => {
    const point = positionForJoint(joint.id, positions, document);
    return point ? [point] : [];
  });
  for (const shape of document.shapes) {
    const link = document.links.find((item) => item.id === shape.linkId);
    const displayed = link ? transformAttachedShape(shape, link, document, positions) : shape;
    if (displayed.type === "circle") {
      points.push(
        { x: displayed.center.x - displayed.radius, y: displayed.center.y - displayed.radius },
        { x: displayed.center.x + displayed.radius, y: displayed.center.y + displayed.radius },
      );
    } else {
      points.push(...displayed.points, ...(displayed.holes ?? []).flat());
    }
  }
  for (const jointId of document.traceJointIds) points.push(...tracePoints(samples, jointId));
  return points;
}

export function buildAssemblyLayout(
  document: Pick<MechanismDocument, "joints" | "links">,
  options: AssemblyLayoutOptions = {},
): AssemblyLayout {
  const visibleLinks = document.links.filter((link) => !link.hidden);
  const planeGap = Math.max(1, options.planeGap ?? 18);
  const thickness = Math.max(0.5, options.plateThickness ?? 5);
  const overhang = Math.max(0, options.rodOverhang ?? 4);
  const centerIndex = (visibleLinks.length - 1) / 2;
  const planes = visibleLinks.map<LinkPlane>((link, index) => ({
    linkId: link.id,
    index,
    z: (index - centerIndex) * planeGap,
    thickness,
  }));
  const planeByLink = new Map(planes.map((plane) => [plane.linkId, plane]));
  const rods: JointRod[] = [];
  const spacers: JointSpacer[] = [];

  for (const joint of document.joints) {
    const connected = visibleLinks
      .filter((link) => link.jointIds.includes(joint.id))
      .flatMap((link) => {
        const plane = planeByLink.get(link.id);
        return plane ? [{ link, plane }] : [];
      })
      .sort((left, right) => left.plane.z - right.plane.z);
    if (connected.length === 0) continue;
    const lower = connected[0]!.plane;
    const upper = connected[connected.length - 1]!.plane;
    rods.push({
      jointId: joint.id,
      linkIds: connected.map(({ link }) => link.id),
      zStart: lower.z - thickness / 2 - overhang,
      zEnd: upper.z + thickness / 2 + overhang,
    });
    for (let index = 1; index < connected.length; index += 1) {
      const previous = connected[index - 1];
      const current = connected[index];
      if (!previous || !current) continue;
      const zStart = previous.plane.z + thickness / 2;
      const zEnd = current.plane.z - thickness / 2;
      if (zEnd - zStart <= EPSILON) continue;
      spacers.push({
        jointId: joint.id,
        lowerLinkId: previous.link.id,
        upperLinkId: current.link.id,
        zStart,
        zEnd,
      });
    }
  }
  return { planes, rods, spacers };
}

/** Spherical keyboard orbit that preserves radius and clamps the polar angle. */
export function orbitPosition(
  position: Vec3Like,
  target: Vec3Like,
  deltaAzimuth: number,
  deltaPolar: number,
  minPolar = 0.08,
  maxPolar = Math.PI - 0.08,
): Vec3Like {
  const relative = {
    x: position.x - target.x,
    y: position.y - target.y,
    z: position.z - target.z,
  };
  const radius = Math.hypot(relative.x, relative.y, relative.z) || 1;
  const azimuth = Math.atan2(relative.x, relative.z) + deltaAzimuth;
  const polar = Math.min(maxPolar, Math.max(minPolar, Math.acos(Math.min(1, Math.max(-1, relative.y / radius))) + deltaPolar));
  const horizontalRadius = radius * Math.sin(polar);
  return {
    x: target.x + horizontalRadius * Math.sin(azimuth),
    y: target.y + radius * Math.cos(polar),
    z: target.z + horizontalRadius * Math.cos(azimuth),
  };
}

export function scaleFromTarget(position: Vec3Like, target: Vec3Like, factor: number): Vec3Like {
  const safeFactor = Math.max(0.05, factor);
  return {
    x: target.x + (position.x - target.x) * safeFactor,
    y: target.y + (position.y - target.y) * safeFactor,
    z: target.z + (position.z - target.z) * safeFactor,
  };
}
