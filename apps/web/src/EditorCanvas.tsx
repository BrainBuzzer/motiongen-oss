import {
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type SetStateAction,
  type WheelEvent as ReactWheelEvent,
} from "react";
import {
  Anchor,
  CircleDot,
  Hand,
  ImagePlus,
  Link2,
  MousePointer2,
  Pencil,
  Route,
  RotateCw,
} from "lucide-react";
import {
  recomputeConstructionGraph,
  resolveGeometry,
  sampleSpline,
  type GeometryValue,
  type GeometryEntity,
  type MechanismDocument,
  type SimulationResult,
  type SynthesisObstacle,
  type Vec2,
} from "@linkagelab/kinematics";
import { advancedGeometryNodes, ensureAdvancedGeometry, type CommitDocument, type EditorTool, type Selection } from "./editor-types";
import {
  AuthoringFeatureLayer,
  ContextToolbar,
  ImageTransformOverlay,
  MarqueeOverlay,
  addJointOnLink,
  addSliderJointToSlot,
  addSlotToLink,
  combineSelection,
  createAngleMeasurement,
  createDistanceMeasurement,
  createMarquee,
  drawCylinder,
  drawSlottedLink,
  executeAuthoringCommand,
  getAuthoringExtension,
  moveImage,
  moveMechanismSelection,
  resizeImageFromHandle,
  rotateImageFromPointers,
  selectionBounds,
  selectionModeFromModifiers,
  selectInMarquee,
  type AuthoringCommand,
  type EntityRef,
  type ImageTransformGestureStart,
  type MarqueeGesture,
  type OperationResult,
} from "./parity-authoring";

interface EditorCanvasProps {
  document: MechanismDocument;
  positions: Record<string, Vec2>;
  simulation: SimulationResult;
  tool: EditorTool;
  setTool: Dispatch<SetStateAction<EditorTool>>;
  selection: Selection;
  setSelection: Dispatch<SetStateAction<Selection>>;
  selectionSet: EntityRef[];
  setSelectionSet: Dispatch<SetStateAction<EntityRef[]>>;
  commit: CommitDocument;
  onAuthoringResult: (result: OperationResult, message?: string) => void;
  onAuthoringCommand: (command: AuthoringCommand) => void;
  setDocumentRaw: Dispatch<SetStateAction<MechanismDocument>>;
  recordSnapshot: (snapshot: MechanismDocument) => void;
  pathPoints: Vec2[];
  setPathPoints: Dispatch<SetStateAction<Vec2[]>>;
  emphasizedSegments: number[];
  setEmphasizedSegments: Dispatch<SetStateAction<number[]>>;
  deemphasizedSegments: number[];
  setDeemphasizedSegments: Dispatch<SetStateAction<number[]>>;
  obstacles: SynthesisObstacle[];
  setObstacles: Dispatch<SetStateAction<SynthesisObstacle[]>>;
  zoom: number;
  setZoom: Dispatch<SetStateAction<number>>;
  pan: Vec2;
  setPan: Dispatch<SetStateAction<Vec2>>;
  dark: boolean;
  onCursorChange: (point: Vec2) => void;
}

interface DrawStart {
  point: Vec2;
  jointId?: string;
}

interface DragState {
  jointId?: string;
  snapshot: MechanismDocument;
  selection?: EntityRef[];
  start?: Vec2;
  latest?: OperationResult;
}

interface ImageGestureState extends ImageTransformGestureStart {
  snapshot: MechanismDocument;
  imageId: string;
  startWorld: Vec2;
  latest?: OperationResult;
}

interface PanState {
  pointer: Vec2;
  origin: Vec2;
}

interface RadialMenu {
  x: number;
  y: number;
}

const palette = ["#0f9d91", "#5b7cfa", "#e8845b", "#9b72cf", "#3aa981"];

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function uniqueJointName(document: MechanismDocument): string {
  return `J${document.joints.length + 1}`;
}

function worldPath(points: Vec2[], close = false): string {
  if (!points.length) return "";
  return `${points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ")}${close ? " Z" : ""}`;
}

function distanceToSegment(point: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x; const dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const t = denominator <= 1e-12 ? 0 : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / denominator));
  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
}

function nearestPathSegment(point: Vec2, points: Vec2[]): number | null {
  if (points.length < 2) return null;
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < points.length; index += 1) {
    const candidate = distanceToSegment(point, points[index]!, points[(index + 1) % points.length]!);
    if (candidate < distance) { distance = candidate; best = index; }
  }
  return best;
}

function pointOfGeometry(entity: GeometryEntity): Vec2 | null {
  return entity.type === "point" ? entity.position : null;
}

export function EditorCanvas({
  document,
  positions,
  simulation,
  tool,
  setTool,
  selection,
  setSelection,
  selectionSet,
  setSelectionSet,
  commit,
  onAuthoringResult,
  onAuthoringCommand,
  setDocumentRaw,
  recordSnapshot,
  pathPoints,
  setPathPoints,
  emphasizedSegments,
  setEmphasizedSegments,
  deemphasizedSegments,
  setDeemphasizedSegments,
  obstacles,
  setObstacles,
  zoom,
  setZoom,
  pan,
  setPan,
  dark,
  onCursorChange,
}: EditorCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ width: 900, height: 600 });
  const [drawStart, setDrawStart] = useState<DrawStart | null>(null);
  const [motorStart, setMotorStart] = useState<string | null>(null);
  const [geometryStart, setGeometryStart] = useState<DrawStart | null>(null);
  const [geometryDraft, setGeometryDraft] = useState<DrawStart[]>([]);
  const [cursor, setCursor] = useState<Vec2>({ x: 0, y: 0 });
  const [freehand, setFreehand] = useState<Vec2[]>([]);
  const [radial, setRadial] = useState<RadialMenu | null>(null);
  const [marquee, setMarquee] = useState<MarqueeGesture | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const imageGestureRef = useRef<ImageGestureState | null>(null);
  const panRef = useRef<PanState | null>(null);
  const drawPointerRef = useRef<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (box) setSize({ width: box.width, height: box.height });
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    setDrawStart(null);
    setGeometryStart(null);
    setGeometryDraft([]);
    setMotorStart(null);
    setFreehand([]);
    setMarquee(null);
  }, [tool]);

  const resolvedGeometry = useMemo(() => resolveGeometry(document.geometry ?? []).entities, [document.geometry]);
  const geometryPoints = useMemo(
    () => new Map(resolvedGeometry.flatMap((entity) => entity.type === "point" ? [[entity.id, entity.position] as const] : [])),
    [resolvedGeometry],
  );
  const advancedGraph = useMemo(() => recomputeConstructionGraph(advancedGeometryNodes(document)), [document]);

  const selectRef = (ref: EntityRef, modifiers: { shiftKey?: boolean; altKey?: boolean; metaKey?: boolean; ctrlKey?: boolean } = {}) => {
    setSelectionSet((current) => combineSelection(current, [ref], selectionModeFromModifiers(modifiers)));
  };

  const selectedRef = (ref: EntityRef) => selectionSet.some((item) => item.type === ref.type && item.id === ref.id);

  const screenToWorld = (clientX: number, clientY: number): Vec2 => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const raw = {
      x: (clientX - rect.left - rect.width / 2 - pan.x) / zoom,
      y: -(clientY - rect.top - rect.height / 2 - pan.y) / zoom,
    };
    if (!document.view.snapToGrid || tool === "pan") return raw;
    const grid = Math.max(1, document.view.gridSize);
    return { x: Math.round(raw.x / grid) * grid, y: Math.round(raw.y / grid) * grid };
  };

  const ensureJoint = (draft: MechanismDocument, start: DrawStart): string => {
    if (start.jointId && draft.joints.some((joint) => joint.id === start.jointId)) return start.jointId;
    const id = makeId("joint");
    draft.joints.push({ id, name: uniqueJointName(draft), position: start.point, kind: "revolute", grounded: false });
    return id;
  };

  const handleToolPoint = (point: Vec2, existingJointId?: string): void => {
    setRadial(null);
    if (tool === "joint") {
      if (existingJointId) return;
      const id = makeId("joint");
      commit((draft) => draft.joints.push({ id, name: uniqueJointName(draft), position: point, kind: "revolute", grounded: false }));
      setSelection({ type: "joint", id });
      return;
    }
    if (tool === "link") {
      if (!drawStart) {
        setDrawStart({ point, ...(existingJointId ? { jointId: existingJointId } : {}) });
        return;
      }
      let selectedLink = "";
      commit((draft) => {
        const first = ensureJoint(draft, drawStart);
        const second = ensureJoint(draft, { point, ...(existingJointId ? { jointId: existingJointId } : {}) });
        if (first === second) return;
        selectedLink = makeId("link");
        draft.links.push({
          id: selectedLink,
          name: `Link ${draft.links.length + 1}`,
          jointIds: [first, second],
          kind: "rigid",
          color: palette[draft.links.length % palette.length]!,
          thickness: 20,
        });
      });
      if (selectedLink) setSelection({ type: "link", id: selectedLink });
      setDrawStart(null);
      return;
    }
    if (tool === "slotted-link" || tool === "cylinder") {
      if (!drawStart) {
        setDrawStart({ point, ...(existingJointId ? { jointId: existingJointId } : {}) });
        return;
      }
      try {
        const start = { point: drawStart.point, ...(drawStart.jointId ? { jointId: drawStart.jointId } : {}) };
        const end = { point, ...(existingJointId ? { jointId: existingJointId } : {}) };
        onAuthoringResult(tool === "slotted-link" ? drawSlottedLink(document, start, end) : drawCylinder(document, start, end), tool === "slotted-link" ? "Slotted link created." : "Cylinder created.");
      } finally {
        setDrawStart(null);
      }
      return;
    }
    if (tool === "measure-distance" || tool === "measure-angle") {
      if (!existingJointId) return;
      const next = [...geometryDraft, { point, jointId: existingJointId }];
      const needed = tool === "measure-angle" ? 3 : 2;
      if (next.length < needed) { setGeometryDraft(next); return; }
      const ids = next.map((item) => item.jointId!).slice(0, needed);
      onAuthoringResult(tool === "measure-angle" ? createAngleMeasurement(document, ids[0]!, ids[1]!, ids[2]!) : createDistanceMeasurement(document, ids[0]!, ids[1]!), tool === "measure-angle" ? "Angle dimension created." : "Distance dimension created.");
      setGeometryDraft([]);
      return;
    }
    if (tool === "geometry-point") {
      const id = makeId("point");
      commit((draft) => {
        ensureAdvancedGeometry(draft).push({ id, name: `Point ${ensureAdvancedGeometry(draft).length + 1}`, color: "#e8845b", construction: { kind: "point", position: point } });
      });
      setSelection({ type: "geometry", id });
      return;
    }
    if (["geometry-line", "geometry-infinite-line", "geometry-circle", "geometry-semicircle", "geometry-arc"].includes(tool)) {
      const next = [...geometryDraft, { point }];
      const needed = tool === "geometry-arc" ? 3 : 2;
      if (next.length < needed) { setGeometryDraft(next); setGeometryStart(next[0] ?? null); return; }
      const pointIds = next.slice(0, needed).map(() => makeId("point"));
      const entityId = makeId(tool.replace("geometry-", ""));
      commit((draft) => {
        const nodes = ensureAdvancedGeometry(draft);
        next.slice(0, needed).forEach((item, index) => nodes.push({ id: pointIds[index]!, name: "Construction point", color: "#e8845b", construction: { kind: "point", position: item.point } }));
        if (tool === "geometry-circle") nodes.push({ id: entityId, name: "Circle", color: "#5b7cfa", construction: { kind: "circle", centerPointId: pointIds[0]!, radiusPointId: pointIds[1]! } });
        else if (tool === "geometry-semicircle") nodes.push({ id: entityId, name: "Semicircle", color: "#5b7cfa", construction: { kind: "semicircle", pointAId: pointIds[0]!, pointBId: pointIds[1]! } });
        else if (tool === "geometry-arc") nodes.push({ id: entityId, name: "Arc", color: "#5b7cfa", construction: { kind: "arc", centerPointId: pointIds[0]!, startPointId: pointIds[1]!, endPointId: pointIds[2]! } });
        else nodes.push({ id: entityId, name: tool === "geometry-infinite-line" ? "Infinite line" : "Segment", color: "#5b7cfa", construction: { kind: tool === "geometry-infinite-line" ? "line" : "segment", pointAId: pointIds[0]!, pointBId: pointIds[1]! } });
      });
      setSelection({ type: "geometry", id: entityId });
      setGeometryDraft([]);
      setGeometryStart(null);
      return;
    }
  };

  const handleJointPointerDown = (event: ReactPointerEvent<SVGGElement>, jointId: string): void => {
    event.stopPropagation();
    const point = document.joints.find((joint) => joint.id === jointId)?.position;
    if (!point) return;
    if (tool === "ground") {
      commit((draft) => {
        const joint = draft.joints.find((item) => item.id === jointId);
        if (joint) joint.grounded = !joint.grounded;
      });
      setSelection({ type: "joint", id: jointId });
      return;
    }
    if (tool === "trace") {
      commit((draft) => {
        draft.traceJointIds = draft.traceJointIds.includes(jointId)
          ? draft.traceJointIds.filter((id) => id !== jointId)
          : [...draft.traceJointIds, jointId];
      });
      setSelection({ type: "joint", id: jointId });
      return;
    }
    if (tool === "motor") {
      if (!motorStart) {
        setMotorStart(jointId);
      } else if (motorStart !== jointId) {
        const motorId = makeId("motor");
        commit((draft) => {
          const pivot = draft.joints.find((joint) => joint.id === motorStart);
          if (pivot) pivot.grounded = true;
          draft.actuators.push({ id: motorId, name: `Motor ${draft.actuators.length + 1}`, type: "rotary", pivotJointId: motorStart, drivenJointId: jointId, rpm: 6, phaseDeg: 0 });
        });
        setMotorStart(null);
        setSelection({ type: "actuator", id: motorId });
      }
      return;
    }
    if (tool === "link" || tool === "joint" || tool === "slotted-link" || tool === "cylinder" || tool === "measure-distance" || tool === "measure-angle" || tool.startsWith("geometry")) {
      handleToolPoint(point, jointId);
      return;
    }
    if (tool === "select" || tool === "multi-select") {
      const ref: EntityRef = { type: "joint", id: jointId };
      const mode = tool === "multi-select" && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey ? "toggle" : selectionModeFromModifiers(event);
      const nextSelection = combineSelection(selectionSet, [ref], mode);
      setSelectionSet(nextSelection);
      const start = screenToWorld(event.clientX, event.clientY);
      dragRef.current = nextSelection.length > 1 && nextSelection.some((item) => item.type === ref.type && item.id === ref.id)
        ? { snapshot: structuredClone(document), selection: nextSelection, start }
        : { jointId, snapshot: structuredClone(document), start };
      svgRef.current?.setPointerCapture(event.pointerId);
    }
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (event.button === 2) return;
    const point = screenToWorld(event.clientX, event.clientY);
    if (tool === "pan" || event.button === 1 || event.altKey) {
      panRef.current = { pointer: { x: event.clientX, y: event.clientY }, origin: pan };
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "path-emphasis" || tool === "path-deemphasis") {
      const index = nearestPathSegment(point, pathPoints);
      if (index !== null) {
        if (tool === "path-emphasis") {
          setEmphasizedSegments((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index]);
          setDeemphasizedSegments((current) => current.filter((value) => value !== index));
        } else {
          setDeemphasizedSegments((current) => current.includes(index) ? current.filter((value) => value !== index) : [...current, index]);
          setEmphasizedSegments((current) => current.filter((value) => value !== index));
        }
      }
      return;
    }
    if (tool === "slider-joint") {
      const slot = [...selectionSet].reverse().find((ref) => ref.type === "slot");
      if (slot) onAuthoringResult(addSliderJointToSlot(document, slot.id, point), "Slider joint added.");
      return;
    }
    if (tool === "path" || tool === "shape-freehand" || tool === "obstacle-circle" || tool === "obstacle-polygon") {
      drawPointerRef.current = event.pointerId;
      setFreehand([point]);
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    if (tool === "select" || tool === "multi-select") {
      setMarquee(createMarquee(point, point));
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    handleToolPoint(point);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>): void => {
    const point = screenToWorld(event.clientX, event.clientY);
    setCursor(point);
    onCursorChange(point);
    if (panRef.current) {
      const state = panRef.current;
      setPan({ x: state.origin.x + event.clientX - state.pointer.x, y: state.origin.y + event.clientY - state.pointer.y });
      return;
    }
    if (imageGestureRef.current) {
      const state = imageGestureRef.current;
      const delta = { x: point.x - state.startWorld.x, y: point.y - state.startWorld.y };
      const result = state.kind === "move"
        ? moveImage(state.snapshot, state.imageId, delta)
        : state.kind === "rotate"
          ? rotateImageFromPointers(state.snapshot, state.imageId, state.startWorld, point)
          : resizeImageFromHandle(state.snapshot, state.imageId, state.handle!, delta, event.shiftKey);
      state.latest = result;
      setDocumentRaw(result.document);
      return;
    }
    if (dragRef.current) {
      const jointId = dragRef.current.jointId;
      if (dragRef.current.selection && dragRef.current.start) {
        const result = moveMechanismSelection(dragRef.current.snapshot, dragRef.current.selection, { x: point.x - dragRef.current.start.x, y: point.y - dragRef.current.start.y });
        dragRef.current.latest = result;
        setDocumentRaw(result.document);
        return;
      }
      setDocumentRaw((current) => {
        const next = structuredClone(current);
        const joint = next.joints.find((item) => item.id === jointId);
        if (joint && !joint.grounded) joint.position = point;
        return next;
      });
      return;
    }
    if (marquee) {
      setMarquee(createMarquee(marquee.start, point));
      return;
    }
    if (drawPointerRef.current === event.pointerId) {
      setFreehand((points) => {
        const last = points.at(-1);
        return !last || Math.hypot(point.x - last.x, point.y - last.y) > 5 / zoom ? [...points, point] : points;
      });
    }
  };

  const handlePointerUp = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (panRef.current) panRef.current = null;
    if (imageGestureRef.current) {
      recordSnapshot(imageGestureRef.current.snapshot);
      if (imageGestureRef.current.latest) setSelectionSet(imageGestureRef.current.latest.selection);
      imageGestureRef.current = null;
    }
    if (dragRef.current) {
      recordSnapshot(dragRef.current.snapshot);
      if (dragRef.current.latest) setSelectionSet(dragRef.current.latest.selection);
      dragRef.current = null;
    }
    if (marquee) {
      const moved = Math.hypot(marquee.current.x - marquee.start.x, marquee.current.y - marquee.start.y);
      const hits = moved > 2 / zoom ? selectInMarquee(document, marquee, { positions }) : [];
      const mode = tool === "multi-select" ? "toggle" : selectionModeFromModifiers(event);
      setSelectionSet((current) => moved > 2 / zoom ? combineSelection(current, hits, mode) : mode === "replace" ? [] : current);
      setMarquee(null);
    }
    if (drawPointerRef.current === event.pointerId) {
      if (tool === "path" && freehand.length >= 2) setPathPoints((points) => [...points, ...freehand]);
      if (tool === "shape-freehand" && freehand.length >= 3) {
        const id = makeId("shape");
        commit((draft) => draft.shapes.push({ id, name: `Freehand ${draft.shapes.length + 1}`, type: "polygon", linkId: selection?.type === "link" ? selection.id : "unassigned", points: freehand, fill: "#5b7cfa" }));
        setSelection({ type: "shape", id });
      }
      if (tool === "obstacle-circle" && freehand.length >= 2) {
        const center = freehand[0]!; const edge = freehand.at(-1)!;
        const radius = Math.hypot(edge.x - center.x, edge.y - center.y);
        if (radius > 1) setObstacles((current) => [...current, { kind: "circle", id: makeId("obstacle"), center, radius, clearance: 4 }]);
      }
      if (tool === "obstacle-polygon" && freehand.length >= 3) setObstacles((current) => [...current, { kind: "polygon", id: makeId("obstacle"), points: freehand, clearance: 4 }]);
      setFreehand([]);
      drawPointerRef.current = null;
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };

  const handleWheel = (event: ReactWheelEvent<SVGSVGElement>): void => {
    event.preventDefault();
    const factor = event.deltaY > 0 ? 0.9 : 1.1;
    setZoom((value) => Math.min(4, Math.max(0.2, value * factor)));
  };

  const renderGeometry = (entity: GeometryEntity) => {
    if (entity.hidden) return null;
    if (entity.type === "point") {
      return <circle key={entity.id} cx={entity.position.x} cy={entity.position.y} r={5} className={`geometry-point ${selection?.type === "geometry" && selection.id === entity.id ? "selected" : ""}`} vectorEffect="non-scaling-stroke" onPointerDown={(event) => { event.stopPropagation(); setSelection({ type: "geometry", id: entity.id }); }} />;
    }
    if (entity.type === "line" || entity.type === "segment") {
      const a = geometryPoints.get(entity.pointAId);
      const b = geometryPoints.get(entity.pointBId);
      if (!a || !b) return null;
      const extension = entity.type === "line" ? 12 : 1;
      const dx = b.x - a.x; const dy = b.y - a.y;
      const from = { x: a.x - dx * (extension - 1), y: a.y - dy * (extension - 1) };
      const to = { x: b.x + dx * (extension - 1), y: b.y + dy * (extension - 1) };
      return <line key={entity.id} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={entity.color} strokeWidth={entity.width} strokeDasharray={entity.dashed ? "7 5" : undefined} vectorEffect="non-scaling-stroke" className={selection?.type === "geometry" && selection.id === entity.id ? "geometry-selected" : "geometry-entity"} onPointerDown={(event) => { event.stopPropagation(); setSelection({ type: "geometry", id: entity.id }); }} />;
    }
    if (entity.type === "geometry-circle") {
      const center = geometryPoints.get(entity.centerPointId);
      const radiusPoint = entity.radiusPointId ? geometryPoints.get(entity.radiusPointId) : undefined;
      if (!center) return null;
      const radius = radiusPoint ? Math.hypot(radiusPoint.x - center.x, radiusPoint.y - center.y) : entity.radius ?? 0;
      return <circle key={entity.id} cx={center.x} cy={center.y} r={radius} fill="none" stroke={entity.color} strokeWidth={entity.width} strokeDasharray={entity.dashed ? "7 5" : undefined} vectorEffect="non-scaling-stroke" className={selection?.type === "geometry" && selection.id === entity.id ? "geometry-selected" : "geometry-entity"} onPointerDown={(event) => { event.stopPropagation(); setSelection({ type: "geometry", id: entity.id }); }} />;
    }
    if (entity.type === "spline") {
      const points = entity.pointIds.flatMap((id) => geometryPoints.get(id) ? [geometryPoints.get(id)!] : []);
      return <path key={entity.id} d={worldPath(points, entity.closed)} fill="none" stroke={entity.color} strokeWidth={entity.width} vectorEffect="non-scaling-stroke" />;
    }
    return null;
  };

  const renderAdvancedGeometry = (id: string, value: GeometryValue) => {
    const node = advancedGeometryNodes(document).find((item) => item.id === id);
    if (node?.hidden) return null;
    const color = node?.color ?? (value.kind.includes("measurement") ? "#f59e0b" : "#5b7cfa");
    const ref: EntityRef = { type: "geometry", id };
    const common = { className: selectedRef(ref) ? "advanced-geometry is-selected" : "advanced-geometry", onPointerDown: (event: ReactPointerEvent<SVGElement>) => { event.stopPropagation(); selectRef(ref, event); } };
    if (value.kind === "point") return <circle key={id} {...common} cx={value.position.x} cy={value.position.y} r={5} fill="var(--surface-1)" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
    if (value.kind === "segment") return <line key={id} {...common} x1={value.start.x} y1={value.start.y} x2={value.end.x} y2={value.end.y} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
    if (value.kind === "line") return <line key={id} {...common} x1={value.origin.x - value.direction.x * 2_000} y1={value.origin.y - value.direction.y * 2_000} x2={value.origin.x + value.direction.x * 2_000} y2={value.origin.y + value.direction.y * 2_000} stroke={color} strokeWidth={1.5} strokeDasharray="7 5" vectorEffect="non-scaling-stroke" />;
    if (value.kind === "circle") return <circle key={id} {...common} cx={value.center.x} cy={value.center.y} r={value.radius} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
    if (value.kind === "arc" || value.kind === "semicircle") {
      const start = { x: value.center.x + Math.cos(value.startAngle) * value.radius, y: value.center.y + Math.sin(value.startAngle) * value.radius };
      const end = { x: value.center.x + Math.cos(value.endAngle) * value.radius, y: value.center.y + Math.sin(value.endAngle) * value.radius };
      const delta = Math.abs(value.endAngle - value.startAngle);
      return <path key={id} {...common} d={`M ${start.x} ${start.y} A ${value.radius} ${value.radius} 0 ${delta > Math.PI ? 1 : 0} ${value.clockwise ? 0 : 1} ${end.x} ${end.y}`} fill="none" stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
    }
    if (value.kind === "polygon") return <path key={id} {...common} d={worldPath(value.vertices, true)} fill={color} fillOpacity={0.12} stroke={color} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
    if (value.kind === "spline") return <path key={id} {...common} d={worldPath(sampleSpline(value, 60), value.closed)} fill="none" stroke={color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />;
    const definition = node?.construction;
    const ids = definition?.kind === "distance" ? [definition.pointAId, definition.pointBId] : definition?.kind === "angle" ? [definition.pointAId, definition.vertexId, definition.pointBId] : [];
    const points = ids.flatMap((pointId) => {
      const pointValue = advancedGraph.values.get(pointId);
      return pointValue?.kind === "point" ? [pointValue.position] : [];
    });
    const label = points.length ? points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 }) : { x: 0, y: 0 };
    const text = value.kind === "distance-measurement" ? `${value.value.toFixed(2)} ${document.units}` : `${value.degrees.toFixed(1)}°`;
    return <g key={id} {...common} transform={`translate(${label.x} ${label.y}) scale(${1 / zoom} ${-1 / zoom})`}><text className="advanced-measure-label" textAnchor="middle">{text}</text></g>;
  };

  const selectedImage = selection?.type === "image" ? document.images?.find((image) => image.id === selection.id) : undefined;
  const bounds = selectionBounds(document, selectionSet, positions);
  const contextAnchor = bounds ? {
    x: Math.max(70, Math.min(size.width - 250, size.width / 2 + pan.x + ((bounds.minX + bounds.maxX) / 2) * zoom)),
    y: Math.max(60, Math.min(size.height - 70, size.height / 2 + pan.y - bounds.maxY * zoom - 18)),
  } : null;
  const beginImageGesture = (gesture: ImageTransformGestureStart) => {
    if (!selectedImage) return;
    imageGestureRef.current = { ...gesture, snapshot: structuredClone(document), imageId: selectedImage.id, startWorld: screenToWorld(gesture.client.x, gesture.client.y) };
    svgRef.current?.setPointerCapture(gesture.pointerId);
  };

  const toolCursor = tool === "pan" ? "grab" : tool === "select" ? "default" : "crosshair";
  const gridPixels = Math.max(8, document.view.gridSize * zoom);
  const gridStyle = document.view.showGrid
    ? {
        backgroundSize: `${gridPixels}px ${gridPixels}px`,
        backgroundPosition: `${size.width / 2 + pan.x}px ${size.height / 2 + pan.y}px`,
      }
    : undefined;

  return (
    <main
      id="editor-canvas"
      className={`canvas-host ${dark ? "is-dark" : ""}`}
      ref={hostRef}
      style={{ ...gridStyle, cursor: toolCursor }}
      tabIndex={-1}
    >
      <svg
        ref={svgRef}
        className="editor-svg"
        width="100%"
        height="100%"
        role="application"
        aria-label="Mechanism editor canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onContextMenu={(event) => {
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          setRadial({ x: event.clientX - rect.left, y: event.clientY - rect.top });
        }}
      >
        <g transform={`translate(${size.width / 2 + pan.x} ${size.height / 2 + pan.y}) scale(${zoom} ${-zoom})`}>
          <g className="image-layer">
            {(document.images ?? []).map((image) => (
              <image
                key={image.id}
                href={image.dataUrl}
                x={-image.width / 2}
                y={-image.height / 2}
                width={image.width}
                height={image.height}
                opacity={image.opacity}
                transform={`matrix(${image.transform.join(" ")})`}
                pointerEvents="auto"
                className={selectedRef({ type: "image", id: image.id }) ? "canvas-image is-selected" : "canvas-image"}
                onPointerDown={(event) => { event.stopPropagation(); selectRef({ type: "image", id: image.id }, event); }}
              />
            ))}
          </g>

          <g className="shape-layer">
            {document.shapes.map((shape) => shape.type === "circle" ? (
              <circle
                key={shape.id}
                cx={shape.center.x}
                cy={shape.center.y}
                r={shape.radius}
                fill={shape.fill}
                fillOpacity={0.32}
                stroke={shape.fill}
                strokeWidth={selection?.type === "shape" && selection.id === shape.id ? 3 : 1.5}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(event) => { event.stopPropagation(); selectRef({ type: "shape", id: shape.id }, event); }}
              />
            ) : (
              <path
                key={shape.id}
                d={worldPath(shape.points, true)}
                fill={shape.fill}
                fillOpacity={0.32}
                stroke={shape.fill}
                strokeWidth={selection?.type === "shape" && selection.id === shape.id ? 3 : 1.5}
                vectorEffect="non-scaling-stroke"
                onPointerDown={(event) => { event.stopPropagation(); selectRef({ type: "shape", id: shape.id }, event); }}
              />
            ))}
          </g>

          <AuthoringFeatureLayer document={document} positions={positions} selection={selectionSet} zoom={zoom} onSelect={(ref, modifiers) => {
            if (tool === "slider-joint" && ref.type === "slot") {
              onAuthoringResult(addSliderJointToSlot(document, ref.id, cursor), "Slider joint added.");
              return;
            }
            selectRef(ref, modifiers);
          }} />

          <g className="geometry-layer">{resolvedGeometry.map(renderGeometry)}</g>
          <g className="advanced-geometry-layer">{advancedGraph.evaluationOrder.flatMap((id) => {
            const value = advancedGraph.values.get(id);
            return value ? [renderAdvancedGeometry(id, value)] : [];
          })}</g>

          {document.view.showTraces && document.traceJointIds.map((jointId) => (
            <path
              key={jointId}
              d={worldPath(simulation.samples.flatMap((sample) => sample.positions[jointId] ? [sample.positions[jointId]!] : []))}
              fill="none"
              className="coupler-trace"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          ))}

          <g className={`link-layer view-${document.view.viewMode}`}>
            {document.links.map((link) => {
              if (link.hidden) return null;
              const points = link.jointIds.flatMap((id) => positions[id] ? [positions[id]!] : []);
              const selected = selection?.type === "link" && selection.id === link.id;
              return (
                <Fragment key={link.id}>
                  {selected && <path d={worldPath(points)} className="selection-halo" strokeWidth={document.view.viewMode === "kinematic" ? 10 : link.thickness + 12} vectorEffect="non-scaling-stroke" />}
                  <path
                    d={worldPath(points)}
                    fill="none"
                    stroke={document.view.viewMode === "kinematic" ? "var(--canvas-ink)" : link.color}
                    strokeWidth={document.view.viewMode === "kinematic" ? 3 : link.thickness}
                    strokeOpacity={document.view.viewMode === "kinematic" ? 0.78 : 0.65}
                    vectorEffect="non-scaling-stroke"
                    className="mechanism-link"
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      const point = screenToWorld(event.clientX, event.clientY);
                      if (tool === "slot") { onAuthoringResult(addSlotToLink(document, link.id), "Slot added."); return; }
                      if (tool === "slider-joint") {
                        const slot = getAuthoringExtension(document).slots.find((item) => item.linkId === link.id);
                        if (slot) onAuthoringResult(addSliderJointToSlot(document, slot.id, point), "Slider joint added.");
                        return;
                      }
                      if (tool === "joint-on-link") { onAuthoringResult(addJointOnLink(document, link.id, point), "Joint added to link."); return; }
                      if (tool === "select" || tool === "multi-select") {
                        const ref: EntityRef = { type: "link", id: link.id };
                        const mode = tool === "multi-select" && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey ? "toggle" : selectionModeFromModifiers(event);
                        const next = combineSelection(selectionSet, [ref], mode);
                        setSelectionSet(next);
                        if (next.length > 1) {
                          dragRef.current = { snapshot: structuredClone(document), selection: next, start: point };
                          svgRef.current?.setPointerCapture(event.pointerId);
                        }
                      }
                    }}
                  />
                  {document.view.showLabels && points.length > 0 && (() => {
                    const center = points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 });
                    return <g transform={`translate(${center.x} ${center.y}) scale(${1 / zoom} ${-1 / zoom})`}><text className="canvas-label" x={0} y={-10}>{link.name}</text></g>;
                  })()}
                </Fragment>
              );
            })}
          </g>

          <g className="actuator-layer">
            {document.actuators.map((actuator) => {
              if (actuator.type !== "rotary") return null;
              const pivot = positions[actuator.pivotJointId];
              if (!pivot) return null;
              return <g key={actuator.id} transform={`translate(${pivot.x} ${pivot.y})`} className="motor-mark"><circle r={19} fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" /><path d="M -12 -11 A 16 16 0 1 1 -13 9" fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" /><path d="M -17 4 L -13 10 L -7 6" fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" /></g>;
            })}
          </g>

          <g className="joint-layer">
            {document.joints.map((joint) => {
              const point = positions[joint.id] ?? joint.position;
              const selected = selection?.type === "joint" && selection.id === joint.id;
              return (
                <g key={joint.id} transform={`translate(${point.x} ${point.y})`} className={`joint ${selected ? "selected" : ""}`} onPointerDown={(event) => handleJointPointerDown(event, joint.id)}>
                  {joint.grounded && <path d="M -13 -20 L 0 -5 L 13 -20 Z M -17 -21 L 17 -21" className="ground-mark" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
                  {document.traceJointIds.includes(joint.id) && <circle r={15} className="trace-ring" fill="none" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
                  <circle r={selected ? 8 : 6.5} className="joint-pin" strokeWidth={3} vectorEffect="non-scaling-stroke" />
                  {document.view.showLabels && <g transform={`scale(${1 / zoom} ${-1 / zoom})`}><text className="joint-label" x={10} y={4}>{joint.name}</text></g>}
                </g>
              );
            })}
          </g>

          {drawStart && <path d={worldPath([drawStart.point, cursor])} className="draft-line" strokeWidth={3} vectorEffect="non-scaling-stroke" />}
          {geometryStart && <path d={worldPath([geometryStart.point, cursor])} className="draft-geometry" strokeWidth={2} vectorEffect="non-scaling-stroke" />}
          {pathPoints.length > 1 && <g className="synthesis-segments">{pathPoints.map((point, index) => { const next = pathPoints[(index + 1) % pathPoints.length]!; const className = emphasizedSegments.includes(index) ? "synthesis-segment is-emphasized" : deemphasizedSegments.includes(index) ? "synthesis-segment is-deemphasized" : "synthesis-segment"; return <line key={index} x1={point.x} y1={point.y} x2={next.x} y2={next.y} className={className} strokeWidth={3} vectorEffect="non-scaling-stroke" />; })}</g>}
          <g className="synthesis-obstacles">{obstacles.map((obstacle, index) => obstacle.kind === "circle" ? <circle key={obstacle.id ?? index} cx={obstacle.center.x} cy={obstacle.center.y} r={obstacle.radius} /> : <path key={obstacle.id ?? index} d={worldPath([...obstacle.points], true)} />)}</g>
          {freehand.length > 1 && <path d={worldPath(freehand, tool === "obstacle-polygon")} className={tool === "path" ? "synthesis-path" : tool.startsWith("obstacle") ? "draft-obstacle" : "draft-shape"} strokeWidth={3} vectorEffect="non-scaling-stroke" />}
          {marquee && <MarqueeOverlay gesture={marquee} zoom={zoom} />}
          {selectedImage && <ImageTransformOverlay image={selectedImage} zoom={zoom} onGestureStart={beginImageGesture} />}
        </g>
      </svg>

      {contextAnchor && selectionSet.length > 0 && <ContextToolbar document={document} selection={selectionSet} anchor={contextAnchor} onCommand={onAuthoringCommand} />}

      {radial && (
        <div className="radial-menu" style={{ left: radial.x, top: radial.y }} role="menu" aria-label="Canvas shortcut tools">
          {([
            ["select", MousePointer2, "Select"],
            ["link", Link2, "Draw link"],
            ["joint", CircleDot, "Add joint"],
            ["ground", Anchor, "Ground"],
            ["trace", Route, "Trace"],
            ["motor", RotateCw, "Motor"],
            ["pan", Hand, "Pan"],
            ["shape-freehand", Pencil, "Freehand"],
          ] as const).map(([value, Icon, label], index) => (
            <button key={value} type="button" role="menuitem" title={label} aria-label={label} style={{ "--radial-index": index } as CSSProperties} onClick={() => { setTool(value); setRadial(null); }}><Icon size={17} /></button>
          ))}
          <button className="radial-close" type="button" aria-label="Close shortcut menu" onClick={() => setRadial(null)}><ImagePlus size={16} /></button>
        </div>
      )}

      {(drawStart || motorStart || geometryStart || geometryDraft.length > 0) && (
        <div className="canvas-prompt" role="status">
          {motorStart ? "Choose the driven joint" : drawStart ? "Choose the second endpoint" : tool === "measure-angle" ? `Choose angle joint ${geometryDraft.length + 1} of 3` : tool === "measure-distance" ? "Choose the second joint" : tool === "geometry-arc" ? `Choose construction point ${geometryDraft.length + 1} of 3` : "Choose the second construction point"}
          <kbd>Esc</kbd>
        </div>
      )}
    </main>
  );
}
