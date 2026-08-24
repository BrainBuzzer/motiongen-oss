import {
  Anchor,
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Link2,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  RotateCw,
  Route,
  Ruler,
  SendToBack,
  Shapes,
  Trash2,
  Unlock,
  Zap,
} from "lucide-react";
import { useEffect, useId, useMemo, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { ImageOverlay, MechanismDocument, Vec2 } from "@linkagelab/kinematics";
import { angleDegrees, createMarquee, distance, imageCenter, imageCorners, normalizeRect } from "./geometry";
import { measurementValue, type MeasurementPatch } from "./operations";
import { defaultPresentation, getAuthoringExtension } from "./schema";
import type {
  AuthoringCommand,
  EntityRef,
  ImageResizeHandle,
  MarqueeGesture,
  MeasurementFeature,
  SelectionSet,
  TransformSpec,
} from "./types";
import "./authoring.css";

interface ActionButtonProps {
  label: string;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

function ActionButton({ label, children, onClick, danger = false, disabled = false }: ActionButtonProps) {
  return (
    <button
      type="button"
      className={`parity-icon-button${danger ? " is-danger" : ""}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function entityName(document: MechanismDocument, ref: EntityRef): string {
  const extension = getAuthoringExtension(document);
  if (ref.type === "joint") return document.joints.find((item) => item.id === ref.id)?.name ?? "Joint";
  if (ref.type === "link") return document.links.find((item) => item.id === ref.id)?.name ?? "Link";
  if (ref.type === "actuator") return document.actuators.find((item) => item.id === ref.id)?.name ?? "Actuator";
  if (ref.type === "shape") return document.shapes.find((item) => item.id === ref.id)?.name ?? "Shape";
  if (ref.type === "image") return document.images?.find((item) => item.id === ref.id)?.name ?? "Image";
  if (ref.type === "geometry") return document.geometry?.find((item) => item.id === ref.id)?.name ?? "Construction";
  if (ref.type === "slot") return extension.slots.find((item) => item.id === ref.id)?.name ?? "Slot";
  if (ref.type === "cylinder") return extension.cylinders.find((item) => item.id === ref.id)?.name ?? "Cylinder";
  return extension.measurements.find((item) => item.id === ref.id)?.name ?? "Dimension";
}

export interface ContextToolbarProps {
  document: MechanismDocument;
  selection: SelectionSet;
  /** Screen-local position in the same positioned container as the toolbar. */
  anchor: { x: number; y: number };
  onCommand: (command: AuthoringCommand) => void;
  className?: string;
}

export function ContextToolbar({ document, selection, anchor, onCommand, className = "" }: ContextToolbarProps) {
  const refs = selection;
  if (refs.length === 0) return null;
  const primary = refs.at(-1)!;
  const primaryPresentation = defaultPresentation(document, primary);
  const anyVisible = refs.some((ref) => !defaultPresentation(document, ref).hidden);
  const anyUnlocked = refs.some((ref) => !defaultPresentation(document, ref).locked);
  const title = refs.length === 1 ? entityName(document, primary) : `${refs.length} objects`;
  const image = refs.length === 1 && primary.type === "image" ? document.images?.find((item) => item.id === primary.id) : undefined;
  const colorable = refs.some((ref) => ["link", "shape", "geometry", "slot", "cylinder", "measurement"].includes(ref.type));
  return (
    <div
      className={`parity-context-toolbar ${className}`}
      style={{ left: anchor.x, top: anchor.y } as CSSProperties}
      role="toolbar"
      aria-label={`Actions for ${title}`}
    >
      <span className="parity-toolbar-title" title={title}>{title}</span>
      {refs.length === 1 && primary.type === "joint" && (
        <div className="parity-toolbar-group">
          <ActionButton label="Toggle grounded" onClick={() => onCommand({ type: "ground-joint" })}><Anchor size={17} /></ActionButton>
          <ActionButton label="Toggle trace" onClick={() => onCommand({ type: "toggle-trace" })}><Route size={17} /></ActionButton>
          <ActionButton label="Measure from joint" onClick={() => onCommand({ type: "begin-measure-distance" })}><Ruler size={17} /></ActionButton>
        </div>
      )}
      {refs.length === 1 && primary.type === "link" && (
        <div className="parity-toolbar-group">
          <ActionButton label="Add joint on link" onClick={() => onCommand({ type: "begin-add-joint-on-link" })}><Plus size={17} /></ActionButton>
          <ActionButton label="Add slot" onClick={() => onCommand({ type: "add-slot" })}><Link2 size={17} /></ActionButton>
        </div>
      )}
      {refs.length === 1 && primary.type === "actuator" && (
        <div className="parity-toolbar-group">
          <ActionButton label="Reverse actuator" onClick={() => onCommand({ type: "reverse-actuator" })}><Zap size={17} /></ActionButton>
        </div>
      )}
      {image && (
        <div className="parity-toolbar-group">
          <ActionButton label="Rotate image counter-clockwise" onClick={() => onCommand({ type: "rotate-image", degrees: -90 })}><RotateCcw size={17} /></ActionButton>
          <ActionButton label="Rotate image clockwise" onClick={() => onCommand({ type: "rotate-image", degrees: 90 })}><RotateCw size={17} /></ActionButton>
          <ActionButton label="Reset image transform" onClick={() => onCommand({ type: "reset-image-transform" })}><ImageIcon size={17} /></ActionButton>
          <label className="parity-opacity-control">
            <span>Opacity</span>
            <input
              aria-label="Image opacity"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={image.opacity}
              disabled={primaryPresentation.locked}
              onChange={(event) => onCommand({ type: "set-image-opacity", opacity: Number(event.currentTarget.value) })}
            />
          </label>
        </div>
      )}
      <div className="parity-toolbar-group">
        {colorable && (
          <label className="parity-color-control" title="Set color">
            <Palette size={17} aria-hidden="true" />
            <input
              type="color"
              aria-label="Set selection color"
              value={(primaryPresentation.color ?? "#5b7cfa").slice(0, 7)}
              onChange={(event) => onCommand({ type: "set-color", color: event.currentTarget.value })}
            />
          </label>
        )}
        <ActionButton label={anyVisible ? "Hide selection" : "Show selection"} onClick={() => onCommand({ type: "toggle-hidden" })}>
          {anyVisible ? <EyeOff size={17} /> : <Eye size={17} />}
        </ActionButton>
        <ActionButton label={anyUnlocked ? "Lock selection" : "Unlock selection"} onClick={() => onCommand({ type: "toggle-locked" })}>
          {anyUnlocked ? <Lock size={17} /> : <Unlock size={17} />}
        </ActionButton>
        <ActionButton label="Duplicate selection" onClick={() => onCommand({ type: "duplicate" })}><Copy size={17} /></ActionButton>
        <ActionButton label="Delete selection" danger onClick={() => onCommand({ type: "delete" })}><Trash2 size={17} /></ActionButton>
      </div>
    </div>
  );
}

export interface MultiObjectTransformToolbarProps {
  selection: SelectionSet;
  origin: Vec2;
  onCommand: (command: AuthoringCommand) => void;
  units?: string;
}

export function MultiObjectTransformToolbar({ selection, origin, onCommand, units = "mm" }: MultiObjectTransformToolbarProps) {
  const [translation, setTranslation] = useState({ x: 0, y: 0 });
  const [rotation, setRotation] = useState(0);
  const [scale, setScale] = useState({ x: 100, y: 100 });
  const apply = () => onCommand({
    type: "transform",
    spec: { origin, translation, rotationDeg: rotation, scaleX: scale.x / 100, scaleY: scale.y / 100 },
  });
  const reset = () => { setTranslation({ x: 0, y: 0 }); setRotation(0); setScale({ x: 100, y: 100 }); };
  return (
    <section className="parity-transform-toolbar" aria-label={`Transform ${selection.length} selected objects`}>
      <strong>{selection.length} selected</strong>
      <div className="parity-transform-grid">
        <label className="parity-field"><span>X ({units})</span><input type="number" value={translation.x} onChange={(event) => setTranslation((value) => ({ ...value, x: Number(event.currentTarget.value) }))} /></label>
        <label className="parity-field"><span>Y ({units})</span><input type="number" value={translation.y} onChange={(event) => setTranslation((value) => ({ ...value, y: Number(event.currentTarget.value) }))} /></label>
        <label className="parity-field"><span>Rotation (°)</span><input type="number" value={rotation} onChange={(event) => setRotation(Number(event.currentTarget.value))} /></label>
        <label className="parity-field"><span>Scale X (%)</span><input type="number" min="1" value={scale.x} onChange={(event) => setScale((value) => ({ ...value, x: Number(event.currentTarget.value) }))} /></label>
        <label className="parity-field"><span>Scale Y (%)</span><input type="number" min="1" value={scale.y} onChange={(event) => setScale((value) => ({ ...value, y: Number(event.currentTarget.value) }))} /></label>
      </div>
      <div className="parity-transform-actions" role="toolbar" aria-label="Selection ordering and transform">
        <button type="button" className="parity-apply-button" onClick={apply}>Apply transform</button>
        <ActionButton label="Reset transform fields" onClick={reset}><RotateCcw size={17} /></ActionButton>
        <ActionButton label="Bring to front" onClick={() => onCommand({ type: "reorder", direction: "front" })}><ArrowUp size={17} /></ActionButton>
        <ActionButton label="Move forward" onClick={() => onCommand({ type: "reorder", direction: "forward" })}><ArrowUp size={14} /></ActionButton>
        <ActionButton label="Move backward" onClick={() => onCommand({ type: "reorder", direction: "backward" })}><ArrowDown size={14} /></ActionButton>
        <ActionButton label="Send to back" onClick={() => onCommand({ type: "reorder", direction: "back" })}><SendToBack size={17} /></ActionButton>
        <ActionButton label="Duplicate selection" onClick={() => onCommand({ type: "duplicate" })}><Copy size={17} /></ActionButton>
        <ActionButton label="Hide selection" onClick={() => onCommand({ type: "toggle-hidden" })}><EyeOff size={17} /></ActionButton>
        <ActionButton label="Lock selection" onClick={() => onCommand({ type: "toggle-locked" })}><Lock size={17} /></ActionButton>
      </div>
    </section>
  );
}

export interface ImageTransformGestureStart {
  kind: "move" | "resize" | "rotate";
  handle?: ImageResizeHandle;
  pointerId: number;
  client: Vec2;
}

export interface ImageTransformOverlayProps {
  image: ImageOverlay;
  zoom: number;
  onGestureStart: (gesture: ImageTransformGestureStart) => void;
}

export function ImageTransformOverlay({ image, zoom, onGestureStart }: ImageTransformOverlayProps) {
  if (image.locked) return null;
  const corners = imageCorners(image);
  const center = imageCenter(image);
  const midpoint = (a: Vec2, b: Vec2): Vec2 => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const top = midpoint(corners[0], corners[1]);
  const outward = { x: top.x - center.x, y: top.y - center.y };
  const magnitude = Math.max(1e-9, Math.hypot(outward.x, outward.y));
  const rotate = { x: top.x + outward.x / magnitude * 30 / zoom, y: top.y + outward.y / magnitude * 30 / zoom };
  const handles: Array<[ImageResizeHandle, Vec2]> = [
    ["nw", corners[0]], ["n", top], ["ne", corners[1]], ["e", midpoint(corners[1], corners[2])],
    ["se", corners[2]], ["s", midpoint(corners[2], corners[3])], ["sw", corners[3]], ["w", midpoint(corners[3], corners[0])],
  ];
  const start = (event: ReactPointerEvent<SVGElement>, kind: ImageTransformGestureStart["kind"], handle?: ImageResizeHandle) => {
    event.stopPropagation();
    onGestureStart({ kind, ...(handle ? { handle } : {}), pointerId: event.pointerId, client: { x: event.clientX, y: event.clientY } });
  };
  return (
    <g aria-label={`Transform ${image.name}`}>
      <polygon
        className="parity-image-outline"
        points={corners.map((point) => `${point.x},${point.y}`).join(" ")}
        strokeWidth={1.5 / zoom}
        onPointerDown={(event) => start(event, "move")}
      />
      <line className="parity-image-rotate-stem" x1={top.x} y1={top.y} x2={rotate.x} y2={rotate.y} strokeWidth={1.5 / zoom} />
      <circle className="parity-image-rotate-handle" cx={rotate.x} cy={rotate.y} r={6 / zoom} strokeWidth={1.5 / zoom} onPointerDown={(event) => start(event, "rotate")} />
      {handles.map(([handle, point]) => (
        <circle
          key={handle}
          className="parity-image-handle"
          cx={point.x}
          cy={point.y}
          r={5 / zoom}
          strokeWidth={1.5 / zoom}
          onPointerDown={(event) => start(event, "resize", handle)}
        />
      ))}
    </g>
  );
}

export interface MarqueeOverlayProps {
  gesture: MarqueeGesture;
  zoom?: number;
}

export function MarqueeOverlay({ gesture, zoom = 1 }: MarqueeOverlayProps) {
  const normalized = createMarquee(gesture.start, gesture.current);
  const rect = normalizeRect(normalized.start, normalized.current);
  return (
    <rect
      className={normalized.mode === "crossing" ? "parity-marquee-crossing" : "parity-marquee-window"}
      x={rect.minX}
      y={rect.minY}
      width={rect.maxX - rect.minX}
      height={rect.maxY - rect.minY}
      strokeWidth={1.5 / zoom}
      vectorEffect="non-scaling-stroke"
      pointerEvents="none"
    />
  );
}

export interface AuthoringFeatureLayerProps {
  document: MechanismDocument;
  positions?: Record<string, Vec2>;
  selection?: SelectionSet;
  zoom?: number;
  onSelect?: (ref: EntityRef, modifiers: { shiftKey: boolean; altKey: boolean; metaKey: boolean; ctrlKey: boolean }) => void;
}

export function AuthoringFeatureLayer({ document, positions, selection = [], zoom = 1, onSelect }: AuthoringFeatureLayerProps) {
  const extension = getAuthoringExtension(document);
  const pointById = useMemo(() => new Map(document.joints.map((joint) => [joint.id, positions?.[joint.id] ?? joint.position])), [document.joints, positions]);
  const selected = (ref: EntityRef) => selection.some((item) => item.type === ref.type && item.id === ref.id);
  const select = (event: ReactPointerEvent<SVGElement>, ref: EntityRef) => {
    event.stopPropagation();
    onSelect?.(ref, { shiftKey: event.shiftKey, altKey: event.altKey, metaKey: event.metaKey, ctrlKey: event.ctrlKey });
  };
  return (
    <g className="parity-authoring-features">
      <g className="parity-slot-layer">
        {extension.slots.map((slot) => {
          if (slot.hidden) return null;
          const a = pointById.get(slot.endJointIds[0]);
          const b = pointById.get(slot.endJointIds[1]);
          if (!a || !b) return null;
          const ref: EntityRef = { type: "slot", id: slot.id };
          return (
            <g key={slot.id}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={slot.color} strokeWidth={slot.width + (selected(ref) ? 7 : 4)} strokeLinecap="round" vectorEffect="non-scaling-stroke" opacity=".8" />
              <line className="parity-feature-hit" x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--canvas, #0f172a)" strokeWidth={Math.max(2, slot.width - 3)} strokeLinecap="round" vectorEffect="non-scaling-stroke" onPointerDown={(event) => select(event, ref)} />
            </g>
          );
        })}
      </g>
      <g className="parity-cylinder-layer">
        {extension.cylinders.map((cylinder) => {
          if (cylinder.hidden) return null;
          const a = pointById.get(cylinder.jointIds[0]);
          const b = pointById.get(cylinder.jointIds[1]);
          if (!a || !b) return null;
          const bodyEnd = { x: a.x + (b.x - a.x) * .58, y: a.y + (b.y - a.y) * .58 };
          const ref: EntityRef = { type: "cylinder", id: cylinder.id };
          return (
            <g key={cylinder.id} className="parity-feature-hit" onPointerDown={(event) => select(event, ref)}>
              {selected(ref) && <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--accent, #5b7cfa)" strokeWidth={(cylinder.bodyRadius + 5) * 2} opacity=".28" vectorEffect="non-scaling-stroke" />}
              <line x1={bodyEnd.x} y1={bodyEnd.y} x2={b.x} y2={b.y} stroke={cylinder.color} strokeWidth={cylinder.rodRadius * 2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              <line x1={a.x} y1={a.y} x2={bodyEnd.x} y2={bodyEnd.y} stroke={cylinder.color} strokeWidth={cylinder.bodyRadius * 2} strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </g>
      <g className="parity-measurement-layer">
        {extension.measurements.map((measurement) => {
          if (measurement.hidden) return null;
          const points = measurement.jointIds.map((id) => pointById.get(id));
          if (points.some((point) => !point)) return null;
          const ref: EntityRef = { type: "measurement", id: measurement.id };
          if (measurement.type === "distance") {
            const [a, b] = points as [Vec2, Vec2];
            const length = Math.max(1e-9, distance(a, b));
            const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length };
            const da = { x: a.x + normal.x * measurement.offset, y: a.y + normal.y * measurement.offset };
            const db = { x: b.x + normal.x * measurement.offset, y: b.y + normal.y * measurement.offset };
            const center = { x: (da.x + db.x) / 2, y: (da.y + db.y) / 2 };
            const value = measurementValue(document, measurement);
            return (
              <g key={measurement.id} className="parity-feature-hit" stroke={measurement.color} onPointerDown={(event) => select(event, ref)}>
                <line x1={a.x} y1={a.y} x2={da.x} y2={da.y} strokeWidth={1 / zoom} vectorEffect="non-scaling-stroke" />
                <line x1={b.x} y1={b.y} x2={db.x} y2={db.y} strokeWidth={1 / zoom} vectorEffect="non-scaling-stroke" />
                <line x1={da.x} y1={da.y} x2={db.x} y2={db.y} strokeWidth={(selected(ref) ? 2.5 : 1.5) / zoom} vectorEffect="non-scaling-stroke" />
                <g transform={`translate(${center.x} ${center.y}) scale(${1 / zoom} ${-1 / zoom})`}><text textAnchor="middle" y="-5" fill={measurement.color} stroke="none" fontSize="12">{value?.toFixed(measurement.precision) ?? "—"} {document.units}</text></g>
              </g>
            );
          }
          const [start, vertex, end] = points as [Vec2, Vec2, Vec2];
          const radius = Math.max(8, measurement.offset);
          const leftAngle = Math.atan2(start.y - vertex.y, start.x - vertex.x);
          const value = angleDegrees(start, vertex, end);
          const endAngle = leftAngle + value * Math.PI / 180;
          const arcStart = { x: vertex.x + Math.cos(leftAngle) * radius, y: vertex.y + Math.sin(leftAngle) * radius };
          const arcEnd = { x: vertex.x + Math.cos(endAngle) * radius, y: vertex.y + Math.sin(endAngle) * radius };
          const large = Math.abs(value) > 180 ? 1 : 0;
          const sweep = value >= 0 ? 1 : 0;
          const labelAngle = leftAngle + value * Math.PI / 360;
          const label = { x: vertex.x + Math.cos(labelAngle) * (radius + 12 / zoom), y: vertex.y + Math.sin(labelAngle) * (radius + 12 / zoom) };
          return (
            <g key={measurement.id} className="parity-feature-hit" stroke={measurement.color} onPointerDown={(event) => select(event, ref)}>
              <path d={`M ${arcStart.x} ${arcStart.y} A ${radius} ${radius} 0 ${large} ${sweep} ${arcEnd.x} ${arcEnd.y}`} fill="none" strokeWidth={(selected(ref) ? 2.5 : 1.5) / zoom} vectorEffect="non-scaling-stroke" />
              <g transform={`translate(${label.x} ${label.y}) scale(${1 / zoom} ${-1 / zoom})`}><text textAnchor="middle" fill={measurement.color} stroke="none" fontSize="12">{value.toFixed(measurement.precision)}°</text></g>
            </g>
          );
        })}
      </g>
    </g>
  );
}

export interface MeasurementEditorProps {
  document: MechanismDocument;
  measurement: MeasurementFeature;
  onCommit: (patch: MeasurementPatch, value: number | undefined) => void;
}

export function MeasurementEditor({ document, measurement, onCommit }: MeasurementEditorProps) {
  const id = useId();
  const liveValue = measurementValue(document, measurement);
  const [form, setForm] = useState(() => ({
    name: measurement.name,
    driving: measurement.driving,
    hidden: measurement.hidden,
    locked: measurement.locked,
    offset: measurement.offset,
    precision: measurement.precision,
    color: measurement.color,
    value: measurement.type === "distance" ? measurement.value ?? liveValue ?? 0 : measurement.valueDeg ?? liveValue ?? 0,
  }));
  useEffect(() => {
    setForm({
      name: measurement.name,
      driving: measurement.driving,
      hidden: measurement.hidden,
      locked: measurement.locked,
      offset: measurement.offset,
      precision: measurement.precision,
      color: measurement.color,
      value: measurement.type === "distance" ? measurement.value ?? liveValue ?? 0 : measurement.valueDeg ?? liveValue ?? 0,
    });
  }, [liveValue, measurement]);
  return (
    <form
      className="parity-measurement-editor"
      aria-labelledby={`${id}-title`}
      onSubmit={(event) => {
        event.preventDefault();
        onCommit({ name: form.name, driving: form.driving, hidden: form.hidden, locked: form.locked, offset: form.offset, precision: form.precision, color: form.color }, form.value);
      }}
    >
      <strong id={`${id}-title`}>{measurement.type === "distance" ? "Distance dimension" : "Angle dimension"}</strong>
      <label className="parity-field"><span>Name</span><input value={form.name} onChange={(event) => setForm((value) => ({ ...value, name: event.currentTarget.value }))} /></label>
      <div className="parity-transform-grid">
        <label className="parity-field"><span>Value ({measurement.type === "distance" ? document.units : "°"})</span><input type="number" step="any" value={form.value} disabled={form.locked} onChange={(event) => setForm((value) => ({ ...value, value: Number(event.currentTarget.value) }))} /></label>
        <label className="parity-field"><span>Offset</span><input type="number" value={form.offset} onChange={(event) => setForm((value) => ({ ...value, offset: Number(event.currentTarget.value) }))} /></label>
        <label className="parity-field"><span>Precision</span><input type="number" min="0" max="8" value={form.precision} onChange={(event) => setForm((value) => ({ ...value, precision: Number(event.currentTarget.value) }))} /></label>
      </div>
      <label><input type="checkbox" checked={form.driving} onChange={(event) => setForm((value) => ({ ...value, driving: event.currentTarget.checked }))} /> Driving dimension</label>
      <label><input type="checkbox" checked={form.hidden} onChange={(event) => setForm((value) => ({ ...value, hidden: event.currentTarget.checked }))} /> Hidden</label>
      <label><input type="checkbox" checked={form.locked} onChange={(event) => setForm((value) => ({ ...value, locked: event.currentTarget.checked }))} /> Locked</label>
      <label className="parity-field"><span>Color</span><input type="color" value={form.color.slice(0, 7)} onChange={(event) => setForm((value) => ({ ...value, color: event.currentTarget.value }))} /></label>
      <button type="submit" className="parity-apply-button">Apply dimension</button>
    </form>
  );
}

/** A tiny helper for EditorCanvas pointer state; mode is recomputed every move. */
export function marqueeFromPointer(start: Vec2, current: Vec2): MarqueeGesture {
  return createMarquee(start, current);
}

export function defaultTransform(origin: Vec2): TransformSpec {
  return { origin, translation: { x: 0, y: 0 }, rotationDeg: 0, scaleX: 1, scaleY: 1 };
}
