import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Link, LinkShape, MechanismDocument, Vec2 } from "@linkagelab/kinematics";
import {
  boundsOf,
  buildAssemblyLayout,
  capsuleOutline,
  mechanismViewPoints,
  orbitPosition,
  pointInPolygon,
  pointsForLink,
  rigidFrame,
  scaleFromTarget,
  tracePoints,
  worldToFrame,
  type PositionMap,
  type RigidFrame2D,
} from "./geometry";
import type { AssemblyPreview3DProps } from "./types";
import "./parity-views.css";

interface LinkNode {
  link: Link;
  group: THREE.Group;
}

interface JointNode {
  jointId: string;
  objects: THREE.Object3D[];
}

function linkColor(value: string): THREE.Color {
  const color = new THREE.Color("#2f8f88");
  try {
    color.set(value);
  } catch {
    // Keep the neutral fallback for malformed imported color values.
  }
  return color;
}

function normalizeRing(points: readonly Vec2[], clockwise: boolean): Vec2[] {
  const ring = points.map((point) => ({ ...point }));
  const vectors = ring.map((point) => new THREE.Vector2(point.x, point.y));
  if (THREE.ShapeUtils.isClockWise(vectors) !== clockwise) ring.reverse();
  return ring;
}

function appendRing(target: THREE.Shape | THREE.Path, points: readonly Vec2[]): void {
  const first = points[0];
  if (!first) return;
  target.moveTo(first.x, first.y);
  for (let index = 1; index < points.length; index += 1) {
    const point = points[index];
    if (point) target.lineTo(point.x, point.y);
  }
  target.closePath();
}

function toSceneLocal(point: Vec2, frame: RigidFrame2D): Vec2 {
  const local = worldToFrame(point, frame);
  return { x: local.x, y: -local.y };
}

function ringShape(
  outline: readonly Vec2[],
  holes: readonly (readonly Vec2[])[],
  drillCenters: readonly Vec2[],
  drillRadius: number,
): THREE.Shape | null {
  if (outline.length < 3) return null;
  const shape = new THREE.Shape();
  appendRing(shape, normalizeRing(outline, true));
  for (const ring of holes) {
    if (ring.length < 3) continue;
    const path = new THREE.Path();
    appendRing(path, normalizeRing(ring, false));
    shape.holes.push(path);
  }
  for (const point of drillCenters) {
    const path = new THREE.Path();
    path.absellipse(point.x, point.y, drillRadius, drillRadius, 0, Math.PI * 2, false);
    shape.holes.push(path);
  }
  return shape;
}

function circleShape(center: Vec2, radius: number, drillCenters: readonly Vec2[], drillRadius: number): THREE.Shape {
  const shape = new THREE.Shape();
  shape.absellipse(center.x, center.y, radius, radius, 0, Math.PI * 2, false);
  for (const point of drillCenters) {
    const hole = new THREE.Path();
    hole.absellipse(point.x, point.y, drillRadius, drillRadius, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }
  return shape;
}

function addExtrudedBody(
  group: THREE.Group,
  shape: THREE.Shape,
  depth: number,
  material: THREE.MeshStandardMaterial,
  edgeColor: THREE.ColorRepresentation,
): void {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: Math.min(1.2, depth * 0.18),
    bevelThickness: Math.min(0.9, depth * 0.14),
    curveSegments: 24,
  });
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.z = -depth / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  const edges = new THREE.LineSegments(
    new THREE.EdgesGeometry(geometry, 28),
    new THREE.LineBasicMaterial({ color: edgeColor, transparent: true, opacity: 0.38 }),
  );
  edges.position.z = -depth / 2;
  group.add(edges);
}

function customBodies(
  shapes: readonly LinkShape[],
  restFrame: RigidFrame2D,
  restJointPoints: readonly Vec2[],
  drillRadius: number,
): THREE.Shape[] {
  const bodies: THREE.Shape[] = [];
  for (const source of shapes) {
    if (source.type === "circle") {
      const center = toSceneLocal(source.center, restFrame);
      const drillCenters = restJointPoints
        .filter((point) => Math.hypot(point.x - source.center.x, point.y - source.center.y) < source.radius - drillRadius * 0.4)
        .map((point) => toSceneLocal(point, restFrame));
      bodies.push(circleShape(center, source.radius, drillCenters, drillRadius));
      continue;
    }
    const outline = source.points.map((point) => toSceneLocal(point, restFrame));
    const holes = (source.holes ?? []).map((hole) => hole.map((point) => toSceneLocal(point, restFrame)));
    const drillCenters = restJointPoints
      .filter((point) => pointInPolygon(point, source.points))
      .map((point) => toSceneLocal(point, restFrame));
    const body = ringShape(outline, holes, drillCenters, drillRadius);
    if (body) bodies.push(body);
  }
  return bodies;
}

function generatedBodies(
  link: Link,
  restPoints: readonly Vec2[],
  restFrame: RigidFrame2D,
  drillRadius: number,
): THREE.Shape[] {
  const bodies: THREE.Shape[] = [];
  const radius = Math.max(6, link.thickness / 2);
  for (let index = 1; index < restPoints.length; index += 1) {
    const a = restPoints[index - 1];
    const b = restPoints[index];
    if (!a || !b) continue;
    const outlineWorld = capsuleOutline(a, b, radius, 14);
    const outline = outlineWorld.map((point) => toSceneLocal(point, restFrame));
    const drillCenters = [a, b].map((point) => toSceneLocal(point, restFrame));
    const body = ringShape(outline, [], drillCenters, drillRadius);
    if (body) bodies.push(body);
  }
  return bodies;
}

function zCylinder(radius: number, zStart: number, zEnd: number, material: THREE.Material, radialSegments = 28): THREE.Mesh {
  const length = Math.max(0.1, zEnd - zStart);
  const geometry = new THREE.CylinderGeometry(radius, radius, length, radialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.z = (zStart + zEnd) / 2;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function disposeScene(scene: THREE.Scene): void {
  const materials = new Set<THREE.Material>();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse((object) => {
    if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
      geometries.add(object.geometry);
      const source = object.material;
      if (Array.isArray(source)) source.forEach((material) => materials.add(material));
      else materials.add(source);
    }
  });
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

function updateLinkNode(node: LinkNode, document: MechanismDocument, positions: PositionMap): void {
  const frame = rigidFrame(pointsForLink(node.link, positions, document));
  node.group.position.x = frame.origin.x;
  node.group.position.y = -frame.origin.y;
  node.group.rotation.z = -frame.angle;
}

/**
 * Layered WebGL assembly preview with pointer and keyboard orbit. This remains
 * an explanatory visualization: it does not claim collision or tolerance
 * validation, and it intentionally does not require WebGPU.
 */
export function AssemblyPreview3D({
  document,
  positions,
  simulation,
  dark = false,
  className = "",
  planeGap = 18,
  plateThickness = 5,
  showAxes = true,
}: AssemblyPreview3DProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const positionsRef = useRef(positions);
  const resetViewRef = useRef<() => void>(() => undefined);
  const [error, setError] = useState<string | null>(null);
  positionsRef.current = positions;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setError(null);

    const scene = new THREE.Scene();
    const background = new THREE.Color(dark ? "#101820" : "#eef4f3");
    scene.background = background;
    scene.fog = new THREE.Fog(background, 700, 1_900);
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 4_000);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      setError("WebGL is unavailable. Use a 2D view or enable hardware acceleration.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = dark ? 1.05 : 0.92;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.tabIndex = 0;
    renderer.domElement.setAttribute("role", "img");
    renderer.domElement.setAttribute("aria-label", `Interactive three-dimensional assembly preview of ${document.name}`);
    renderer.domElement.setAttribute("aria-keyshortcuts", "ArrowLeft ArrowRight ArrowUp ArrowDown + - Home");
    host.replaceChildren(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.enablePan = true;
    controls.screenSpacePanning = true;

    const layout = buildAssemblyLayout(document, { planeGap, plateThickness, rodOverhang: Math.max(3, plateThickness * 0.75) });
    const viewPoints = mechanismViewPoints(document, {}, simulation?.samples ?? []);
    const bounds = boundsOf(viewPoints) ?? { minX: -80, minY: -60, maxX: 80, maxY: 60 };
    const center = {
      x: (bounds.minX + bounds.maxX) / 2,
      y: -((bounds.minY + bounds.maxY) / 2),
      z: 0,
    };
    const zSpan = Math.max(plateThickness, layout.planes.at(-1)?.z ?? 0) - Math.min(0, layout.planes[0]?.z ?? 0);
    const extent = Math.max(90, bounds.maxX - bounds.minX, bounds.maxY - bounds.minY, zSpan * 2.4);
    const initialTarget = new THREE.Vector3(center.x, center.y, center.z);
    const initialCamera = new THREE.Vector3(
      center.x + extent * 1.18,
      center.y - extent * 1.22,
      center.z + extent * 1.05,
    );
    const resetCamera = () => {
      camera.position.copy(initialCamera);
      controls.target.copy(initialTarget);
      camera.near = Math.max(0.1, extent / 1_000);
      camera.far = extent * 18;
      camera.updateProjectionMatrix();
      controls.minDistance = extent * 0.28;
      controls.maxDistance = extent * 7;
      controls.update();
    };
    resetViewRef.current = resetCamera;
    resetCamera();

    scene.add(new THREE.HemisphereLight(dark ? 0xd8f6f0 : 0xffffff, dark ? 0x162831 : 0x76918e, 2.25));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.3);
    keyLight.position.set(center.x - extent * 0.7, center.y - extent * 0.8, extent * 1.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1_024, 1_024);
    keyLight.shadow.camera.left = -extent;
    keyLight.shadow.camera.right = extent;
    keyLight.shadow.camera.top = extent;
    keyLight.shadow.camera.bottom = -extent;
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(dark ? 0x69dfd1 : 0x8acfc6, 1.4);
    rimLight.position.set(center.x + extent, center.y + extent * 0.5, -extent * 0.2);
    scene.add(rimLight);

    const lowestPlane = Math.min(...layout.planes.map((plane) => plane.z), 0);
    const grid = new THREE.GridHelper(extent * 2.8, 28, dark ? 0x397d76 : 0x6eaaa4, dark ? 0x263e43 : 0xc5dcda);
    grid.rotation.x = Math.PI / 2;
    grid.position.set(center.x, center.y, lowestPlane - plateThickness * 2.8);
    scene.add(grid);
    if (showAxes) {
      const axes = new THREE.AxesHelper(Math.min(110, extent * 0.42));
      axes.position.set(center.x - extent * 0.52, center.y + extent * 0.36, lowestPlane - plateThickness * 2.1);
      scene.add(axes);
    }

    const restPositions = Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position]));
    const linkNodes: LinkNode[] = [];
    const edgeColor = dark ? 0xc7dcda : 0x142e31;
    for (const plane of layout.planes) {
      const link = document.links.find((item) => item.id === plane.linkId);
      if (!link) continue;
      const restPoints = pointsForLink(link, restPositions, document);
      if (restPoints.length < 2) continue;
      const restFrame = rigidFrame(restPoints);
      const group = new THREE.Group();
      group.name = `link-plane:${link.id}`;
      group.position.z = plane.z;
      const material = new THREE.MeshStandardMaterial({
        color: linkColor(link.color),
        metalness: 0.2,
        roughness: 0.42,
      });
      const drillRadius = Math.max(2.8, Math.min(5.2, link.thickness * 0.21));
      const attached = document.shapes.filter((shape) => shape.linkId === link.id);
      let bodies: THREE.Shape[] = [];
      try {
        bodies = attached.length > 0
          ? customBodies(attached, restFrame, restPoints, drillRadius)
          : generatedBodies(link, restPoints, restFrame, drillRadius);
      } catch {
        bodies = generatedBodies(link, restPoints, restFrame, drillRadius);
      }
      for (const body of bodies) addExtrudedBody(group, body, plane.thickness, material, edgeColor);
      scene.add(group);
      const node = { link, group };
      linkNodes.push(node);
      updateLinkNode(node, document, positionsRef.current);
    }

    const rodMaterial = new THREE.MeshStandardMaterial({ color: 0xb9c8cc, metalness: 0.78, roughness: 0.24 });
    const capMaterial = new THREE.MeshStandardMaterial({ color: 0x7e9299, metalness: 0.86, roughness: 0.2 });
    const spacerMaterial = new THREE.MeshStandardMaterial({ color: dark ? 0x3e6770 : 0x92a9ad, metalness: 0.55, roughness: 0.33 });
    const jointNodes: JointNode[] = [];
    for (const rod of layout.rods) {
      const objects: THREE.Object3D[] = [];
      const rodMesh = zCylinder(3.1, rod.zStart, rod.zEnd, rodMaterial, 24);
      scene.add(rodMesh);
      objects.push(rodMesh);
      const capDepth = Math.max(1.6, plateThickness * 0.34);
      for (const z of [rod.zStart - capDepth / 2, rod.zEnd + capDepth / 2]) {
        const cap = zCylinder(6.1, z - capDepth / 2, z + capDepth / 2, capMaterial, 6);
        scene.add(cap);
        objects.push(cap);
      }
      for (const plane of layout.planes.filter((item) => rod.linkIds.includes(item.linkId))) {
        const washer = zCylinder(7.4, plane.z - plane.thickness / 2 - 0.75, plane.z - plane.thickness / 2 + 0.75, capMaterial, 32);
        scene.add(washer);
        objects.push(washer);
      }
      jointNodes.push({ jointId: rod.jointId, objects });
    }
    for (const spacer of layout.spacers) {
      const spacerMesh = zCylinder(5.4, spacer.zStart, spacer.zEnd, spacerMaterial, 28);
      scene.add(spacerMesh);
      const node = jointNodes.find((item) => item.jointId === spacer.jointId);
      if (node) node.objects.push(spacerMesh);
      else jointNodes.push({ jointId: spacer.jointId, objects: [spacerMesh] });
    }

    if (document.view.showTraces) {
      const topPlane = Math.max(...layout.planes.map((plane) => plane.z), 0) + plateThickness * 1.8;
      for (const jointId of document.traceJointIds) {
        const points = tracePoints(simulation?.samples ?? [], jointId);
        if (points.length < 2) continue;
        const geometry = new THREE.BufferGeometry().setFromPoints(points.map((point) => new THREE.Vector3(point.x, -point.y, topPlane)));
        const material = new THREE.LineBasicMaterial({ color: 0xef8b62, transparent: true, opacity: 0.82 });
        scene.add(new THREE.Line(geometry, material));
      }
    }

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      controls.enableDamping = !motionQuery.matches;
      controls.update();
    };
    motionQuery.addEventListener("change", updateMotionPreference);
    updateMotionPreference();

    const updateMechanism = () => {
      for (const node of linkNodes) updateLinkNode(node, document, positionsRef.current);
      for (const node of jointNodes) {
        const joint = document.joints.find((item) => item.id === node.jointId);
        const point = positionsRef.current[node.jointId] ?? joint?.position;
        if (!point) continue;
        for (const object of node.objects) {
          object.position.x = point.x;
          object.position.y = -point.y;
        }
      }
    };

    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const handleKeyDown = (event: KeyboardEvent) => {
      let next: { x: number; y: number; z: number } | null = null;
      const target = { x: controls.target.x, y: controls.target.y, z: controls.target.z };
      const current = { x: camera.position.x, y: camera.position.y, z: camera.position.z };
      if (event.key === "ArrowLeft") next = orbitPosition(current, target, 0.12, 0);
      else if (event.key === "ArrowRight") next = orbitPosition(current, target, -0.12, 0);
      else if (event.key === "ArrowUp") next = orbitPosition(current, target, 0, -0.1);
      else if (event.key === "ArrowDown") next = orbitPosition(current, target, 0, 0.1);
      else if (event.key === "+" || event.key === "=") next = scaleFromTarget(current, target, 0.88);
      else if (event.key === "-" || event.key === "_") next = scaleFromTarget(current, target, 1.14);
      else if (event.key === "Home" || event.key.toLowerCase() === "r") {
        resetCamera();
        event.preventDefault();
        return;
      }
      if (!next) return;
      camera.position.set(next.x, next.y, next.z);
      controls.update();
      event.preventDefault();
    };
    renderer.domElement.addEventListener("keydown", handleKeyDown);
    const handleContextLost = (event: Event) => {
      event.preventDefault();
      setError("The WebGL context was lost. Switch views and return to retry.");
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost);

    let animationFrame = 0;
    const render = () => {
      updateMechanism();
      controls.update();
      renderer.render(scene, camera);
      animationFrame = requestAnimationFrame(render);
    };
    render();

    return () => {
      cancelAnimationFrame(animationFrame);
      resetViewRef.current = () => undefined;
      observer.disconnect();
      motionQuery.removeEventListener("change", updateMotionPreference);
      renderer.domElement.removeEventListener("keydown", handleKeyDown);
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost);
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      if (renderer.domElement.parentElement === host) host.replaceChildren();
    };
  }, [dark, document, planeGap, plateThickness, showAxes, simulation?.samples]);

  return (
    <main
      className={`parity-view parity-assembly-view ${className}`.trim()}
      data-parity-theme={dark ? "dark" : "light"}
      aria-label={`Three-dimensional assembly preview of ${document.name}`}
    >
      <div ref={hostRef} className="parity-webgl-host" />
      {error ? (
        <div className="parity-webgl-error" role="status">
          <strong>3D preview unavailable</strong>
          <span>{error}</span>
        </div>
      ) : (
        <div className="parity-assembly-help">
          <span>3D assembly</span>
          <strong>Drag to orbit · Scroll to zoom</strong>
          <small>Keyboard: arrows orbit · +/− zoom · Home resets</small>
        </div>
      )}
      {showAxes && (
        <div className="parity-axis-legend" aria-label="Reference axes: X red, Y green, Z blue">
          <span className="is-x">X</span>
          <span className="is-y">Y</span>
          <span className="is-z">Z</span>
        </div>
      )}
      <button type="button" className="parity-reset-camera" onClick={() => resetViewRef.current()} disabled={Boolean(error)}>
        Reset view
      </button>
      <p className="parity-sr-only">
        Links are separated onto individual depth planes and joined by rods and spacers. This is a visualization, not a clearance or collision analysis.
      </p>
    </main>
  );
}
