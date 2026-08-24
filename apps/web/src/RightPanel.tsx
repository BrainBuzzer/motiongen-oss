import type { Dispatch, SetStateAction } from "react";
import {
  Anchor,
  BoxSelect,
  Circle,
  CircleDot,
  CircleDashed,
  Combine,
  Crosshair,
  DraftingCompass,
  Eye,
  Gauge,
  Grid3X3,
  Hand,
  ImagePlus,
  Link2,
  Magnet,
  MousePointer2,
  Pencil,
  Pentagon,
  Plus,
  RectangleHorizontal,
  Route,
  RotateCw,
  Ruler,
  Shapes,
  Sparkles,
  Star,
  Triangle,
  Waves,
  X,
} from "lucide-react";
import {
  TOPOLOGY_FAMILIES,
  attachShapeToLink,
  booleanPolygonShapes,
  recomputeConstructionGraph,
  synthesizeThreePositionGraphicalFourBar,
  synthesizeTwoPositionFourBar,
  type FourBarSynthesisResult,
  type ConstructionDefinition,
  type MechanismDocument,
  type MotionCircuitPreference,
  type MotionSynthesisCandidate,
  type Pose,
  type ShapeBooleanOperation,
  type SynthesisObstacle,
  type TopologyFamily,
  type TopologyPathSynthesisResult,
  type TopologySynthesisProgress,
} from "@linkagelab/kinematics";
import { advancedGeometryNodes, ensureAdvancedGeometry, type CommitDocument, type EditorTool, type Selection } from "./editor-types";
import { Field, Toggle } from "./ui";
import {
  MeasurementEditor,
  MultiObjectTransformToolbar,
  AUTHORING_EXTENSION_KEY,
  getAuthoringExtension,
  selectionBounds,
  type AuthoringCommand,
  type EntityRef,
  type MeasurementPatch,
  type AuthoringExtensionV1,
} from "./parity-authoring";

export type RightTab = "base" | "shapes" | "geometry" | "synthesis";

interface RightPanelProps {
  document: MechanismDocument;
  selection: Selection;
  setSelection: Dispatch<SetStateAction<Selection>>;
  selectionSet: EntityRef[];
  setSelectionSet: Dispatch<SetStateAction<EntityRef[]>>;
  onAuthoringCommand: (command: AuthoringCommand) => void;
  onMeasurementCommit: (measurementId: string, patch: MeasurementPatch, value: number | undefined) => void;
  tool: EditorTool;
  setTool: Dispatch<SetStateAction<EditorTool>>;
  commit: CommitDocument;
  tab: RightTab;
  setTab: Dispatch<SetStateAction<RightTab>>;
  onClose: () => void;
  onAddShape: (kind: "circle" | "rectangle" | "triangle" | "star" | "polygon") => void;
  onImportBackground: () => void;
  onTransform: () => void;
  onAddLinearActuator: () => void;
  poses: Pose[];
  setPoses: Dispatch<SetStateAction<Pose[]>>;
  pathPointCount: number;
  emphasizedSegments: number[];
  deemphasizedSegments: number[];
  obstacles: SynthesisObstacle[];
  selectedTopologies: TopologyFamily[];
  setSelectedTopologies: Dispatch<SetStateAction<TopologyFamily[]>>;
  topologyResults: TopologyPathSynthesisResult[];
  topologyProgress: TopologySynthesisProgress | null;
  topologyPage: number;
  setTopologyPage: Dispatch<SetStateAction<number>>;
  motionCandidates: MotionSynthesisCandidate[];
  motionPage: number;
  setMotionPage: Dispatch<SetStateAction<number>>;
  motionCircuit: MotionCircuitPreference;
  setMotionCircuit: Dispatch<SetStateAction<MotionCircuitPreference>>;
  motionRrOnly: boolean;
  setMotionRrOnly: Dispatch<SetStateAction<boolean>>;
  graphicalResult: FourBarSynthesisResult | null;
  onClearPath: () => void;
  onClearPathMetadata: () => void;
  onExactSynthesis: () => void;
  onMotionSynthesis: () => void;
  onPathSynthesis: () => void;
  onCancelSynthesis: () => void;
  onUseTopologyCandidate: (candidate: TopologyPathSynthesisResult) => void;
  onUseMotionCandidate: (candidate: MotionSynthesisCandidate) => void;
  onGraphicalSynthesis: (kind: "two" | "three") => void;
  onUseGraphicalSynthesis: () => void;
  synthesisBusy: boolean;
}

const baseTools = [
  ["select", MousePointer2, "Select", "V"],
  ["multi-select", BoxSelect, "Multi-select", "M"],
  ["pan", Hand, "Pan", "H"],
  ["link", Link2, "Draw link", "L"],
  ["joint", CircleDot, "Add joint", "J"],
  ["ground", Anchor, "Ground joint", "G"],
  ["trace", Route, "Trace joint", "T"],
  ["motor", RotateCw, "Rotary motor", "R"],
  ["slotted-link", CircleDashed, "Slotted link", ""],
  ["slot", CircleDashed, "Add slot", ""],
  ["slider-joint", CircleDot, "Slider in slot", ""],
  ["cylinder", Waves, "Draw cylinder", ""],
  ["joint-on-link", Plus, "Joint on link", ""],
  ["measure-distance", Ruler, "Distance", ""],
  ["measure-angle", DraftingCompass, "Angle", ""],
] as const;

function Inspector({ document, selection, commit, selectionSet, onAuthoringCommand, onMeasurementCommit }: Pick<RightPanelProps, "document" | "selection" | "commit" | "selectionSet" | "onAuthoringCommand" | "onMeasurementCommit">) {
  if (!selection) {
    return (
      <div className="panel-empty">
        <Crosshair size={25} />
        <strong>Nothing selected</strong>
        <p>Select a joint, link, shape, construction, or actuator to edit its properties.</p>
      </div>
    );
  }
  if (selection.type === "joint") {
    const joint = document.joints.find((item) => item.id === selection.id);
    if (!joint) return null;
    const traced = document.traceJointIds.includes(joint.id);
    return (
      <div className="inspector-fields">
        <div className="inspector-title"><CircleDot size={17} /><strong>{joint.name}</strong><span>Joint</span></div>
        <Field label="Name"><input value={joint.name} onChange={(event) => commit((draft) => { const item = draft.joints.find((value) => value.id === joint.id); if (item) item.name = event.target.value; })} /></Field>
        <div className="field-pair">
          <Field label={`X (${document.units})`}><input type="number" value={joint.position.x} onChange={(event) => commit((draft) => { const item = draft.joints.find((value) => value.id === joint.id); if (item) item.position.x = Number(event.target.value); })} /></Field>
          <Field label={`Y (${document.units})`}><input type="number" value={joint.position.y} onChange={(event) => commit((draft) => { const item = draft.joints.find((value) => value.id === joint.id); if (item) item.position.y = Number(event.target.value); })} /></Field>
        </div>
        <Field label="Joint type"><select value={joint.kind} onChange={(event) => commit((draft) => { const item = draft.joints.find((value) => value.id === joint.id); if (!item) return; item.kind = event.target.value === "prismatic" ? "prismatic" : "revolute"; if (item.kind === "prismatic" && !item.slider) item.slider = { origin: { ...item.position }, axis: { x: 1, y: 0 }, min: -200, max: 200 }; })}><option value="revolute">Revolute</option><option value="prismatic">Prismatic</option></select></Field>
        <Toggle label="Grounded" checked={joint.grounded} onChange={(value) => commit((draft) => { const item = draft.joints.find((entry) => entry.id === joint.id); if (item) item.grounded = value; })} />
        <Toggle label="Coupler trace" checked={traced} onChange={(value) => commit((draft) => { draft.traceJointIds = value ? [...new Set([...draft.traceJointIds, joint.id])] : draft.traceJointIds.filter((id) => id !== joint.id); })} />
      </div>
    );
  }
  if (selection.type === "link") {
    const link = document.links.find((item) => item.id === selection.id);
    if (!link) return null;
    return (
      <div className="inspector-fields">
        <div className="inspector-title"><Link2 size={17} /><strong>{link.name}</strong><span>Rigid link</span></div>
        <Field label="Name"><input value={link.name} onChange={(event) => commit((draft) => { const item = draft.links.find((value) => value.id === link.id); if (item) item.name = event.target.value; })} /></Field>
        <div className="field-pair">
          <Field label="Color"><input type="color" value={link.color.slice(0, 7)} onChange={(event) => commit((draft) => { const item = draft.links.find((value) => value.id === link.id); if (item) item.color = event.target.value; })} /></Field>
          <Field label={`Width (${document.units})`}><input type="number" min="4" max="80" value={link.thickness} onChange={(event) => commit((draft) => { const item = draft.links.find((value) => value.id === link.id); if (item) item.thickness = Math.max(4, Number(event.target.value)); })} /></Field>
        </div>
        <Toggle label="Ground link" checked={Boolean(link.grounded)} onChange={(value) => commit((draft) => {
          const item = draft.links.find((entry) => entry.id === link.id);
          if (!item) return;
          item.grounded = value;
          for (const jointId of item.jointIds) {
            const joint = draft.joints.find((entry) => entry.id === jointId);
            if (!joint) continue;
            const sharedGround = draft.links.some((entry) => entry.id !== item.id && entry.grounded && entry.jointIds.includes(jointId));
            joint.grounded = value || sharedGround;
          }
        })} />
        <Toggle label="Visible" checked={!link.hidden} onChange={(value) => commit((draft) => { const item = draft.links.find((entry) => entry.id === link.id); if (item) item.hidden = !value; })} />
        <button type="button" className="secondary-button full" onClick={() => document.joints.length && commit((draft) => { const source = draft.links.find((item) => item.id === link.id); if (!source) return; const next = structuredClone(source); next.id = `link-${Date.now()}`; next.name = `${source.name} copy`; next.jointIds = [...source.jointIds]; draft.links.push(next); })}>Duplicate link</button>
      </div>
    );
  }
  if (selection.type === "shape") {
    const shape = document.shapes.find((item) => item.id === selection.id);
    if (!shape) return null;
    return (
      <div className="inspector-fields">
        <div className="inspector-title"><Shapes size={17} /><strong>{shape.name}</strong><span>{shape.type}</span></div>
        <Field label="Name"><input value={shape.name} onChange={(event) => commit((draft) => { const item = draft.shapes.find((value) => value.id === shape.id); if (item) item.name = event.target.value; })} /></Field>
        <Field label="Fill"><input type="color" value={shape.fill.slice(0, 7)} onChange={(event) => commit((draft) => { const item = draft.shapes.find((value) => value.id === shape.id); if (item) item.fill = event.target.value; })} /></Field>
        <Field label="Merge with link" hint="Attached shapes are included in fabrication exports."><select value={shape.linkId} onChange={(event) => commit((draft) => {
          const index = draft.shapes.findIndex((value) => value.id === shape.id);
          const item = draft.shapes[index];
          if (!item) return;
          if (item.type === "polygon" && event.target.value !== "unassigned") {
            const attached = attachShapeToLink(item, event.target.value);
            draft.shapes[index] = { ...attached, id: item.id, name: item.name };
          } else item.linkId = event.target.value;
        })}><option value="unassigned">Not attached</option>{document.links.map((link) => <option key={link.id} value={link.id}>{link.name}</option>)}</select></Field>
      </div>
    );
  }
  if (selection.type === "actuator") {
    const actuator = document.actuators.find((item) => item.id === selection.id);
    if (!actuator) return null;
    const profile = actuator.profile;
    return (
      <div className="inspector-fields">
        <div className="inspector-title"><Gauge size={17} /><strong>{actuator.name}</strong><span>{actuator.type} actuator</span></div>
        <Field label="Name"><input value={actuator.name} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item) item.name = event.target.value; })} /></Field>
        {actuator.type === "rotary" ? (
          <div className="field-pair"><Field label="Speed (rpm)"><input type="number" value={actuator.rpm} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item?.type === "rotary") item.rpm = Number(event.target.value); })} /></Field><Field label="Phase (deg)"><input type="number" value={actuator.phaseDeg} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item?.type === "rotary") item.phaseDeg = Number(event.target.value); })} /></Field></div>
        ) : (
          <><Field label="Speed"><input type="number" value={actuator.speed} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item?.type === "linear") item.speed = Number(event.target.value); })} /></Field><div className="field-pair"><Field label="Min length"><input type="number" value={actuator.minLength} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item?.type === "linear") item.minLength = Number(event.target.value); })} /></Field><Field label="Max length"><input type="number" value={actuator.maxLength} onChange={(event) => commit((draft) => { const item = draft.actuators.find((value) => value.id === actuator.id); if (item?.type === "linear") item.maxLength = Number(event.target.value); })} /></Field></div></>
        )}
        <Toggle label="Velocity profile" checked={Boolean(profile)} onChange={(value) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (!item) return; if (value) item.profile = { duration: 6, loop: true, keyframes: [{ time: 0, value: item.type === "rotary" ? item.rpm : item.speed, interpolation: "linear" }, { time: 3, value: item.type === "rotary" ? -item.rpm : -item.speed, interpolation: "linear" }, { time: 6, value: item.type === "rotary" ? item.rpm : item.speed, interpolation: "linear" }] }; else delete item.profile; })} />
        {profile && (
          <div className="profile-editor">
            <div className="field-pair"><Field label="Duration"><input type="number" min="0.1" step="0.1" value={profile.duration} onChange={(event) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (item?.profile) item.profile.duration = Math.max(0.1, Number(event.target.value)); })} /></Field><Toggle label="Loop" checked={profile.loop} onChange={(value) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (item?.profile) item.profile.loop = value; })} /></div>
            <div className="keyframe-head"><span>Time</span><span>Value</span><span>Curve</span></div>
            {profile.keyframes.map((keyframe, index) => (
              <div className="keyframe-row" key={`${keyframe.time}-${index}`}>
                <input aria-label={`Keyframe ${index + 1} time`} type="number" min="0" step="0.1" value={keyframe.time} onChange={(event) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (item?.profile?.keyframes[index]) item.profile.keyframes[index]!.time = Number(event.target.value); })} />
                <input aria-label={`Keyframe ${index + 1} value`} type="number" step="0.1" value={keyframe.value} onChange={(event) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (item?.profile?.keyframes[index]) item.profile.keyframes[index]!.value = Number(event.target.value); })} />
                <select aria-label={`Keyframe ${index + 1} interpolation`} value={keyframe.interpolation} onChange={(event) => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); const frame = item?.profile?.keyframes[index]; if (frame) frame.interpolation = event.target.value === "hold" ? "hold" : "linear"; })}><option value="linear">Linear</option><option value="hold">Hold</option></select>
              </div>
            ))}
            <button type="button" className="secondary-button full" onClick={() => commit((draft) => { const item = draft.actuators.find((entry) => entry.id === actuator.id); if (item?.profile) item.profile.keyframes.push({ time: item.profile.duration, value: 0, interpolation: "linear" }); })}><Plus size={15} /> Add keyframe</button>
          </div>
        )}
      </div>
    );
  }
  if (selection.type === "geometry") {
    const geometry = document.geometry?.find((item) => item.id === selection.id);
    const advanced = advancedGeometryNodes(document).find((item) => item.id === selection.id);
    if (!geometry && !advanced) return null;
    if (advanced) {
      return (
        <div className="inspector-fields">
          <div className="inspector-title"><DraftingCompass size={17} /><strong>{advanced.name ?? advanced.construction.kind}</strong><span>{advanced.construction.kind}</span></div>
          <Field label="Name"><input value={advanced.name ?? ""} onChange={(event) => commit((draft) => { const item = advancedGeometryNodes(draft).find((value) => value.id === advanced.id); if (item) item.name = event.target.value; })} /></Field>
          <Field label="Color"><input type="color" value={(advanced.color ?? "#5b7cfa").slice(0, 7)} onChange={(event) => commit((draft) => { const item = advancedGeometryNodes(draft).find((value) => value.id === advanced.id); if (item) item.color = event.target.value; })} /></Field>
          {advanced.construction.kind === "point" && <div className="field-pair"><Field label={`X (${document.units})`}><input type="number" value={advanced.construction.position.x} disabled={advanced.locked} onChange={(event) => commit((draft) => { const item = advancedGeometryNodes(draft).find((value) => value.id === advanced.id); if (item?.construction.kind === "point") item.construction.position.x = Number(event.target.value); })} /></Field><Field label={`Y (${document.units})`}><input type="number" value={advanced.construction.position.y} disabled={advanced.locked} onChange={(event) => commit((draft) => { const item = advancedGeometryNodes(draft).find((value) => value.id === advanced.id); if (item?.construction.kind === "point") item.construction.position.y = Number(event.target.value); })} /></Field></div>}
          <Toggle label="Visible" checked={!advanced.hidden} onChange={(value) => commit((draft) => { const item = advancedGeometryNodes(draft).find((entry) => entry.id === advanced.id); if (item) item.hidden = !value; })} />
          <Toggle label="Locked" checked={Boolean(advanced.locked)} onChange={(value) => commit((draft) => { const item = advancedGeometryNodes(draft).find((entry) => entry.id === advanced.id); if (item) item.locked = value; })} />
          <div className="inline-actions"><button type="button" className="secondary-button grow" onClick={() => commit((draft) => { const source = advancedGeometryNodes(draft).find((item) => item.id === advanced.id); if (!source) return; ensureAdvancedGeometry(draft).push({ ...structuredClone(source), id: `${source.id}-copy-${Date.now().toString(36)}`, name: `${source.name ?? source.construction.kind} copy` }); })}>Duplicate</button><button type="button" className="secondary-button grow danger-action" onClick={() => commit((draft) => { const nodes = ensureAdvancedGeometry(draft); const index = nodes.findIndex((item) => item.id === advanced.id); if (index >= 0) nodes.splice(index, 1); })}>Delete</button></div>
        </div>
      );
    }
    return (
      <div className="inspector-fields">
        <div className="inspector-title"><DraftingCompass size={17} /><strong>{geometry!.name}</strong><span>{geometry!.type}</span></div>
        <Field label="Name"><input value={geometry!.name} onChange={(event) => commit((draft) => { const item = draft.geometry?.find((value) => value.id === geometry!.id); if (item) item.name = event.target.value; })} /></Field>
        <Field label="Color"><input type="color" value={geometry!.color.slice(0, 7)} onChange={(event) => commit((draft) => { const item = draft.geometry?.find((value) => value.id === geometry!.id); if (item) item.color = event.target.value; })} /></Field>
        <Toggle label="Visible" checked={!geometry!.hidden} onChange={(value) => commit((draft) => { const item = draft.geometry?.find((entry) => entry.id === geometry!.id); if (item) item.hidden = !value; })} />
        <Toggle label="Locked" checked={geometry!.locked} onChange={(value) => commit((draft) => { const item = draft.geometry?.find((entry) => entry.id === geometry!.id); if (item) item.locked = value; })} />
      </div>
    );
  }
  if (selection.type === "image") {
    const image = document.images?.find((item) => item.id === selection.id);
    if (!image) return null;
    return <div className="inspector-fields"><div className="inspector-title"><ImagePlus size={17} /><strong>{image.name}</strong><span>Image overlay</span></div><Field label="Opacity"><input type="range" min="0" max="1" step="0.01" value={image.opacity} onChange={(event) => onAuthoringCommand({ type: "set-image-opacity", opacity: Number(event.currentTarget.value) })} /></Field><Toggle label="Locked" checked={image.locked} onChange={() => onAuthoringCommand({ type: "toggle-locked" })} /><button type="button" className="secondary-button full" onClick={() => onAuthoringCommand({ type: "reset-image-transform" })}>Reset transform</button></div>;
  }
  const extension = getAuthoringExtension(document);
  if (selection.type === "measurement") {
    const measurement = extension.measurements.find((item) => item.id === selection.id);
    return measurement ? <MeasurementEditor document={document} measurement={measurement} onCommit={(patch, value) => onMeasurementCommit(measurement.id, patch, value)} /> : null;
  }
  if (selection.type === "slot" || selection.type === "cylinder") {
    const feature = selection.type === "slot" ? extension.slots.find((item) => item.id === selection.id) : extension.cylinders.find((item) => item.id === selection.id);
    if (!feature) return null;
    const updateCylinder = (patch: Partial<{ minLength: number; maxLength: number; stroke: number }>) => commit((draft) => {
      const authoring = draft.extensions?.[AUTHORING_EXTENSION_KEY] as AuthoringExtensionV1 | undefined;
      const cylinder = authoring?.cylinders.find((item) => item.id === feature.id);
      if (!cylinder) return;
      if (patch.minLength !== undefined) cylinder.minLength = Math.max(0, patch.minLength);
      if (patch.maxLength !== undefined) cylinder.maxLength = Math.max(cylinder.minLength + 1e-6, patch.maxLength);
      if (patch.stroke !== undefined) cylinder.maxLength = cylinder.minLength + Math.max(1e-6, patch.stroke);
      cylinder.stroke = cylinder.maxLength - cylinder.minLength;
      const actuator = draft.actuators.find((item) => item.id === cylinder.actuatorId);
      if (actuator?.type === "linear") { actuator.minLength = cylinder.minLength; actuator.maxLength = cylinder.maxLength; }
      const compatibility = draft.cylinders?.find((item) => item.id === cylinder.id);
      if (compatibility) { compatibility.minLength = cylinder.minLength; compatibility.maxLength = cylinder.maxLength; compatibility.stroke = cylinder.stroke; }
    });
    return <div className="inspector-fields"><div className="inspector-title"><CircleDashed size={17} /><strong>{feature.name}</strong><span>{selection.type}</span></div><Field label="Color"><input type="color" value={feature.color.slice(0, 7)} onChange={(event) => onAuthoringCommand({ type: "set-color", color: event.currentTarget.value })} /></Field>{selection.type === "cylinder" && "minLength" in feature && <><div className="field-pair"><Field label={`Min length (${document.units})`}><input type="number" min="0" value={feature.minLength} disabled={feature.locked} onChange={(event) => updateCylinder({ minLength: Number(event.target.value) })} /></Field><Field label={`Max length (${document.units})`}><input type="number" min={feature.minLength} value={feature.maxLength} disabled={feature.locked} onChange={(event) => updateCylinder({ maxLength: Number(event.target.value) })} /></Field></div><Field label={`Stroke (${document.units})`}><input type="number" min="0" value={feature.stroke} disabled={feature.locked} onChange={(event) => updateCylinder({ stroke: Number(event.target.value) })} /></Field></>}<Toggle label="Visible" checked={!feature.hidden} onChange={() => onAuthoringCommand({ type: "toggle-hidden" })} /><Toggle label="Locked" checked={feature.locked} onChange={() => onAuthoringCommand({ type: "toggle-locked" })} /></div>;
  }
  if (selectionSet.length > 1) return <div className="panel-callout"><Combine size={18} /><div><strong>{selectionSet.length} objects selected</strong><p>Use the transform controls above to move, rotate, scale, order, duplicate, hide, or lock the group.</p></div></div>;
  return null;
}

export function RightPanel(props: RightPanelProps) {
  const { document, tab, setTab, onClose, tool, setTool, commit } = props;
  const authoring = getAuthoringExtension(document);
  const advancedGraph = recomputeConstructionGraph(advancedGeometryNodes(document));
  const advancedValueIds = (kinds: readonly string[]) => advancedGraph.evaluationOrder.filter((id) => {
    const value = advancedGraph.values.get(id);
    return Boolean(value && kinds.includes(value.kind));
  });
  const pointIds = advancedValueIds(["point"]);
  const segmentIds = advancedValueIds(["segment"]);
  const lineIds = advancedValueIds(["segment", "line"]);
  const intersectableIds = advancedValueIds(["segment", "line", "circle"]);
  const addAdvanced = (construction: ConstructionDefinition, name: string, color = "#5b7cfa") => commit((draft) => {
    const nodes = ensureAdvancedGeometry(draft);
    nodes.push({ id: `construction-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name, color, construction });
  });
  const last = (values: string[], offset = 1) => values.at(-offset);
  const quickConstruction = (kind: ConstructionDefinition["kind"]) => {
    const a = last(pointIds, 3); const b = last(pointIds, 2); const c = last(pointIds);
    const line = last(lineIds); const segment = last(segmentIds); const otherSegment = last(segmentIds, 2);
    const firstEntity = last(intersectableIds, 2); const secondEntity = last(intersectableIds);
    if (kind === "midpoint" && b && c) addAdvanced({ kind, pointAId: b, pointBId: c }, "Midpoint", "#e8845b");
    else if (kind === "parallel" && line && c) addAdvanced({ kind, lineId: line, throughPointId: c }, "Parallel line");
    else if (kind === "perpendicular" && line && c) addAdvanced({ kind, lineId: line, throughPointId: c }, "Perpendicular line");
    else if (kind === "perpendicular-bisector" && segment) addAdvanced({ kind, segmentId: segment }, "Perpendicular bisector", "#9b72cf");
    else if (kind === "angle-bisector" && a && b && c) addAdvanced({ kind, pointAId: a, vertexId: b, pointBId: c }, "Angle bisector", "#9b72cf");
    else if (kind === "compass" && segment && c) addAdvanced({ kind, centerPointId: c, sourceSegmentId: segment }, "Compass circle");
    else if (kind === "polygon" && pointIds.length >= 3) addAdvanced({ kind, pointIds: pointIds.slice(-Math.min(6, pointIds.length)) }, "Construction polygon", "#3aa981");
    else if (kind === "spline" && pointIds.length >= 3) addAdvanced({ kind, pointIds: pointIds.slice(-Math.min(8, pointIds.length)), mode: "catmull-rom", tension: 0.15 }, "Construction spline", "#e8845b");
    else if (kind === "intersection" && firstEntity && secondEntity) addAdvanced({ kind, entityAId: firstEntity, entityBId: secondEntity, branch: 0 }, "Intersection", "#e8845b");
    else if (kind === "distance" && b && c) addAdvanced({ kind, pointAId: b, pointBId: c }, "Distance measure", "#f59e0b");
    else if (kind === "angle" && a && b && c) addAdvanced({ kind, pointAId: a, vertexId: b, pointBId: c }, "Angle measure", "#f59e0b");
    else if (kind === "synchronized-segment" && otherSegment && segment) addAdvanced({ kind, targetSegmentId: otherSegment, sourceSegmentId: segment, anchor: "start" }, "Synchronized segment", "#0f9d91");
  };
  const groupBounds = selectionBounds(document, props.selectionSet);
  const groupOrigin = groupBounds ? { x: (groupBounds.minX + groupBounds.maxX) / 2, y: (groupBounds.minY + groupBounds.maxY) / 2 } : { x: 0, y: 0 };
  const addMidpoint = () => commit((draft) => {
    draft.geometry ??= [];
    const points = draft.geometry.filter((entity) => entity.type === "point");
    const a = points.at(-2); const b = points.at(-1);
    if (!a || !b) return;
    draft.geometry.push({ id: `midpoint-${Date.now()}`, name: "Midpoint", type: "point", position: { x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2 }, construction: { kind: "midpoint", pointAId: a.id, pointBId: b.id }, color: "#e8845b", locked: false, hidden: false });
  });
  const addBisector = () => commit((draft) => {
    draft.geometry ??= [];
    const source = draft.geometry.find((entity) => entity.type === "segment");
    if (!source || source.type !== "segment") return;
    const a = draft.geometry.find((entity) => entity.type === "point" && entity.id === source.pointAId);
    const b = draft.geometry.find((entity) => entity.type === "point" && entity.id === source.pointBId);
    if (!a || a.type !== "point" || !b || b.type !== "point") return;
    const startId = `bisector-a-${Date.now()}`; const endId = `bisector-b-${Date.now()}`;
    draft.geometry.push(
      { id: startId, name: "Bisector start", type: "point", position: { x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2 - 80 }, color: "#e8845b", locked: false, hidden: true },
      { id: endId, name: "Bisector end", type: "point", position: { x: (a.position.x + b.position.x) / 2, y: (a.position.y + b.position.y) / 2 + 80 }, color: "#e8845b", locked: false, hidden: true },
      { id: `bisector-${Date.now()}`, name: "Perpendicular bisector", type: "line", pointAId: startId, pointBId: endId, construction: { kind: "perpendicular-bisector", segmentId: source.id }, color: "#9b72cf", width: 2, dashed: true, locked: false, hidden: false },
    );
  });
  const polygonShapes = document.shapes.filter((shape) => shape.type === "polygon");
  const applyBoolean = (operation: ShapeBooleanOperation) => {
    const selected = props.selection?.type === "shape" ? polygonShapes.find((shape) => shape.id === props.selection?.id) : undefined;
    const first = selected ?? polygonShapes.at(-2);
    const second = [...polygonShapes].reverse().find((shape) => shape.id !== first?.id);
    if (!first || !second) return;
    const results = booleanPolygonShapes(first, second, operation);
    commit((draft) => {
      draft.shapes = [...draft.shapes.filter((shape) => shape.id !== first.id && shape.id !== second.id), ...results];
    });
    if (results[0]) props.setSelection({ type: "shape", id: results[0].id });
  };
  const pageSize = 3;
  const motionPageCount = Math.max(1, Math.ceil(props.motionCandidates.length / pageSize));
  const topologyPageCount = Math.max(1, Math.ceil(props.topologyResults.length / pageSize));
  const visibleMotionCandidates = props.motionCandidates.slice(props.motionPage * pageSize, props.motionPage * pageSize + pageSize);
  const visibleTopologyCandidates = props.topologyResults.slice(props.topologyPage * pageSize, props.topologyPage * pageSize + pageSize);

  return (
    <aside className="right-panel" aria-label="Editor panels">
      <div className="panel-tabs" role="tablist" aria-label="Tool panels">
        {(["base", "shapes", "geometry", "synthesis"] as const).map((value) => (
          <button key={value} type="button" role="tab" aria-selected={tab === value} className={tab === value ? "is-active" : ""} onClick={() => setTab(value)}>{value === "base" ? "Base" : value === "shapes" ? "Shapes" : value === "geometry" ? "Geometry" : "Synthesis"}</button>
        ))}
        <button type="button" className="panel-close" aria-label="Close panels" onClick={onClose}><X size={17} /></button>
      </div>
      <div className="panel-scroll">
        {tab === "base" && (
          <>
            <section className="panel-section">
              <div className="section-heading"><div><span className="eyebrow">Create</span><h3>Mechanism tools</h3></div><span className="count-chip">{document.links.length} links</span></div>
              <div className="tool-grid">
                {baseTools.map(([value, Icon, label, shortcut]) => <button key={value} type="button" className={tool === value ? "tool-tile is-active" : "tool-tile"} aria-pressed={tool === value} onClick={() => setTool(value)}><Icon size={19} /><span>{label}</span>{shortcut && <kbd>{shortcut}</kbd>}</button>)}
              </div>
              <button type="button" className="secondary-button full" onClick={props.onAddLinearActuator}><Gauge size={16} /> Add linear actuator</button>
            </section>
            <section className="panel-section">
              <div className="section-heading"><div><span className="eyebrow">View</span><h3>Canvas behavior</h3></div></div>
              <Toggle label="Show grid" checked={document.view.showGrid} onChange={(value) => commit((draft) => { draft.view.showGrid = value; })} />
              <Toggle label="Snap to grid" checked={document.view.snapToGrid} onChange={(value) => commit((draft) => { draft.view.snapToGrid = value; })} />
              <Toggle label="Labels" checked={document.view.showLabels} onChange={(value) => commit((draft) => { draft.view.showLabels = value; })} />
              <Toggle label="Coupler traces" checked={document.view.showTraces} onChange={(value) => commit((draft) => { draft.view.showTraces = value; })} />
              <Field label="Grid spacing"><div className="input-with-unit"><input type="number" min="1" value={document.view.gridSize} onChange={(event) => commit((draft) => { draft.view.gridSize = Math.max(1, Number(event.target.value)); })} /><span>{document.units}</span></div></Field>
            </section>
            {(document.actuators.length > 0 || authoring.slots.length > 0 || authoring.cylinders.length > 0 || authoring.measurements.length > 0) && <section className="panel-section"><div className="section-heading"><div><span className="eyebrow">Features</span><h3>Actuators and authoring</h3></div></div><div className="entity-list">{document.actuators.map((actuator) => <button type="button" key={actuator.id} className={props.selection?.type === "actuator" && props.selection.id === actuator.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "actuator", id: actuator.id })}><Gauge size={15} /><span><strong>{actuator.name}</strong><small>{actuator.type === "rotary" ? `${actuator.rpm} rpm` : `${actuator.speed} ${document.units}/s`}</small></span></button>)}{authoring.slots.map((slot) => <button type="button" key={slot.id} className={props.selection?.type === "slot" && props.selection.id === slot.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "slot", id: slot.id })}><CircleDashed size={15} /><span><strong>{slot.name}</strong><small>{slot.sliderJointIds.length} sliders</small></span></button>)}{authoring.cylinders.map((cylinder) => <button type="button" key={cylinder.id} className={props.selection?.type === "cylinder" && props.selection.id === cylinder.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "cylinder", id: cylinder.id })}><Waves size={15} /><span><strong>{cylinder.name}</strong><small>{cylinder.stroke.toFixed(1)} stroke</small></span></button>)}{authoring.measurements.map((measurement) => <button type="button" key={measurement.id} className={props.selection?.type === "measurement" && props.selection.id === measurement.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "measurement", id: measurement.id })}><Ruler size={15} /><span><strong>{measurement.name}</strong><small>{measurement.type}</small></span></button>)}</div></section>}
            {props.selectionSet.length > 1 && <section className="panel-section"><MultiObjectTransformToolbar selection={props.selectionSet} origin={groupOrigin} units={document.units} onCommand={props.onAuthoringCommand} /></section>}
            <section className="panel-section inspector"><div className="section-heading"><div><span className="eyebrow">Selection</span><h3>Inspector</h3></div></div><Inspector document={document} selection={props.selection} selectionSet={props.selectionSet} commit={commit} onAuthoringCommand={props.onAuthoringCommand} onMeasurementCommit={props.onMeasurementCommit} /></section>
          </>
        )}

        {tab === "shapes" && (
          <section className="panel-section">
            <div className="section-heading"><div><span className="eyebrow">Shapes</span><h3>Link artwork</h3></div><span className="count-chip">{document.shapes.length}</span></div>
            <p className="section-copy">Create vector silhouettes, then attach them to links for fabrication exports.</p>
            <div className="shape-grid">
              <button type="button" onClick={() => props.onAddShape("circle")}><Circle size={22} /><span>Circle</span></button>
              <button type="button" onClick={() => props.onAddShape("rectangle")}><RectangleHorizontal size={22} /><span>Rectangle</span></button>
              <button type="button" onClick={() => props.onAddShape("triangle")}><Triangle size={22} /><span>Triangle</span></button>
              <button type="button" onClick={() => props.onAddShape("star")}><Star size={22} /><span>Star</span></button>
              <button type="button" onClick={() => props.onAddShape("polygon")}><Pentagon size={22} /><span>Polygon</span></button>
              <button type="button" className={tool === "shape-freehand" ? "is-active" : ""} onClick={() => setTool("shape-freehand")}><Pencil size={22} /><span>Freehand</span></button>
            </div>
            <button type="button" className="secondary-button full" onClick={props.onImportBackground}><ImagePlus size={16} /> Import image or SVG</button>
            <button type="button" className="secondary-button full" onClick={props.onTransform}><Combine size={16} /> Transform selected</button>
            <div className="shape-boolean-group" aria-label="Shape boolean operations">
              <span>Selected shape + previous polygon</span>
              <div><button type="button" disabled={polygonShapes.length < 2} onClick={() => applyBoolean("union")}>Union</button><button type="button" disabled={polygonShapes.length < 2} onClick={() => applyBoolean("difference")}>Subtract</button><button type="button" disabled={polygonShapes.length < 2} onClick={() => applyBoolean("intersection")}>Intersect</button></div>
            </div>
            {document.shapes.length > 0 && <div className="entity-list spaced">{document.shapes.map((shape) => <button type="button" key={shape.id} className={props.selection?.type === "shape" && props.selection.id === shape.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "shape", id: shape.id })}><Shapes size={15} /><span><strong>{shape.name}</strong><small>{shape.linkId === "unassigned" ? "Not attached" : document.links.find((link) => link.id === shape.linkId)?.name ?? "Attached"}</small></span></button>)}</div>}
            <div className="panel-callout"><Combine size={18} /><div><strong>Merge to link</strong><p>Select a shape and choose its link in the Inspector.</p></div></div>
          </section>
        )}

        {tab === "geometry" && (
          <section className="panel-section">
            <div className="section-heading"><div><span className="eyebrow">Construction graph</span><h3>Advanced geometry</h3></div><span className="count-chip">{advancedGraph.values.size} solved</span></div>
            <p className="section-copy">Create source geometry on canvas, then build dependent straightedge-and-compass constructions from the latest compatible entities.</p>
            <div className="tool-grid geometry-tools">
              <button type="button" className={tool === "geometry-point" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-point")}><CircleDot size={18} /><span>Point</span></button>
              <button type="button" className={tool === "geometry-line" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-line")}><Link2 size={18} /><span>Segment</span></button>
              <button type="button" className={tool === "geometry-infinite-line" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-infinite-line")}><Link2 size={18} /><span>Infinite line</span></button>
              <button type="button" className={tool === "geometry-circle" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-circle")}><Circle size={18} /><span>Circle</span></button>
              <button type="button" className={tool === "geometry-semicircle" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-semicircle")}><CircleDashed size={18} /><span>Semicircle</span></button>
              <button type="button" className={tool === "geometry-arc" ? "tool-tile is-active" : "tool-tile"} onClick={() => setTool("geometry-arc")}><CircleDashed size={18} /><span>Arc</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 2} onClick={() => quickConstruction("midpoint")}><Crosshair size={18} /><span>Midpoint</span></button>
              <button type="button" className="tool-tile" disabled={!lineIds.length || !pointIds.length} onClick={() => quickConstruction("parallel")}><DraftingCompass size={18} /><span>Parallel</span></button>
              <button type="button" className="tool-tile" disabled={!lineIds.length || !pointIds.length} onClick={() => quickConstruction("perpendicular")}><DraftingCompass size={18} /><span>Perpendicular</span></button>
              <button type="button" className="tool-tile" disabled={!segmentIds.length} onClick={() => quickConstruction("perpendicular-bisector")}><DraftingCompass size={18} /><span>Perp. bisector</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 3} onClick={() => quickConstruction("angle-bisector")}><DraftingCompass size={18} /><span>Angle bisector</span></button>
              <button type="button" className="tool-tile" disabled={!segmentIds.length || !pointIds.length} onClick={() => quickConstruction("compass")}><Circle size={18} /><span>Compass</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 3} onClick={() => quickConstruction("polygon")}><Pentagon size={18} /><span>Polygon</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 3} onClick={() => quickConstruction("spline")}><Waves size={18} /><span>Spline</span></button>
              <button type="button" className="tool-tile" disabled={intersectableIds.length < 2} onClick={() => quickConstruction("intersection")}><Crosshair size={18} /><span>Intersection</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 2} onClick={() => quickConstruction("distance")}><Ruler size={18} /><span>Measure distance</span></button>
              <button type="button" className="tool-tile" disabled={pointIds.length < 3} onClick={() => quickConstruction("angle")}><DraftingCompass size={18} /><span>Measure angle</span></button>
              <button type="button" className="tool-tile" disabled={segmentIds.length < 2} onClick={() => quickConstruction("synchronized-segment")}><Combine size={18} /><span>Sync length</span></button>
            </div>
            {advancedGraph.diagnostics.length > 0 && <div className="geometry-diagnostics" role="status">{advancedGraph.diagnostics.map((diagnostic) => <p key={`${diagnostic.code}-${diagnostic.nodeId}`}><strong>{diagnostic.code}</strong>{diagnostic.message}</p>)}</div>}
            {advancedGeometryNodes(document).length > 0 && <div className="entity-list spaced">{advancedGeometryNodes(document).map((node) => <button type="button" key={node.id} className={props.selection?.type === "geometry" && props.selection.id === node.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "geometry", id: node.id })}><DraftingCompass size={15} /><span><strong>{node.name ?? node.construction.kind}</strong><small>{node.construction.kind}{advancedGraph.values.has(node.id) ? " · solved" : " · unresolved"}</small></span></button>)}</div>}
            {(document.geometry?.length ?? 0) > 0 && <details className="legacy-geometry-list"><summary>Legacy geometry ({document.geometry?.length ?? 0})</summary><div className="entity-list spaced">{document.geometry?.map((entity) => <button type="button" key={entity.id} className={props.selection?.type === "geometry" && props.selection.id === entity.id ? "entity-row is-selected" : "entity-row"} onClick={() => props.setSelection({ type: "geometry", id: entity.id })}><DraftingCompass size={15} /><span><strong>{entity.name}</strong><small>{entity.type}</small></span>{entity.hidden ? <Eye size={14} /> : null}</button>)}</div></details>}
          </section>
        )}

        {tab === "synthesis" && (
          <>
            <section className="panel-section">
              <div className="section-heading"><div><span className="eyebrow">Motion synthesis</span><h3>Prescribed poses</h3></div><Sparkles size={18} /></div>
              <p className="section-copy">Construct exact graphical dyads or rank numerical open/crossed and mixed-joint candidates.</p>
              <div className="pose-table">
                <div className="pose-head"><span>Pose</span><span>X</span><span>Y</span><span>Angle</span></div>
                {props.poses.map((pose, index) => <div className="pose-row" key={index}><strong>{index + 1}</strong>{(["x", "y", "angleDeg"] as const).map((field) => <input key={field} aria-label={`Pose ${index + 1} ${field}`} type="number" value={pose[field]} onChange={(event) => props.setPoses((poses) => poses.map((item, poseIndex) => poseIndex === index ? { ...item, [field]: Number(event.target.value) } : item))} />)}</div>)}
              </div>
              <div className="inline-actions"><button type="button" className="secondary-button" disabled={props.poses.length >= 12} onClick={() => props.setPoses((poses) => [...poses, { x: (poses.at(-1)?.x ?? 0) + 35, y: poses.at(-1)?.y ?? 0, angleDeg: (poses.at(-1)?.angleDeg ?? 0) + 15 }])}><Plus size={15} /> Pose</button><button type="button" className="secondary-button" disabled={props.poses.length <= 3} onClick={() => props.setPoses((poses) => poses.slice(0, -1))}>Remove</button></div>
              <div className="synthesis-options"><Field label="Circuit"><select value={props.motionCircuit} onChange={(event) => props.setMotionCircuit(event.currentTarget.value as MotionCircuitPreference)}><option value="both">Open and crossed</option><option value="open">Open only</option><option value="crossed">Crossed only</option></select></Field><Toggle label="RR dyads only" checked={props.motionRrOnly} onChange={props.setMotionRrOnly} /></div>
              <button type="button" className="primary-button full" disabled={props.synthesisBusy} onClick={props.onMotionSynthesis}><Sparkles size={16} /> {props.synthesisBusy ? "Ranking candidates…" : `Rank ${props.poses.length}-pose candidates`}</button>
              {props.synthesisBusy && <button type="button" className="secondary-button full" onClick={props.onCancelSynthesis}>Cancel synthesis</button>}
              <div className="graphical-actions"><button type="button" disabled={props.poses.length < 2} onClick={() => props.onGraphicalSynthesis("two")}>Two-position graphical</button><button type="button" disabled={props.poses.length < 3} onClick={() => props.onGraphicalSynthesis("three")}>Three-position graphical</button>{props.poses.length === 3 && <button type="button" onClick={props.onExactSynthesis}>Exact mechanism shortcut</button>}</div>
              {props.graphicalResult && <div className={`synthesis-diagnostics ${props.graphicalResult.ok ? "is-ok" : "has-errors"}`}><strong>{props.graphicalResult.kind} · {props.graphicalResult.exact ? "exact" : "approximate"}</strong><span>{props.graphicalResult.reachability?.classification ?? "unresolved"} · max closure {props.graphicalResult.maximumClosureError.toExponential(2)}</span>{props.graphicalResult.diagnostics.map((diagnostic) => <p key={`${diagnostic.code}-${diagnostic.poseIndex}`}>{diagnostic.severity}: {diagnostic.message}</p>)}<button type="button" className="secondary-button full" disabled={!props.graphicalResult.mechanism} onClick={props.onUseGraphicalSynthesis}>Open graphical result</button></div>}
              {visibleMotionCandidates.length > 0 && <div className="candidate-list">{visibleMotionCandidates.map((candidate) => <article key={`${candidate.rank}-${candidate.document.id}`} className="candidate-card"><header><strong>#{candidate.rank} {candidate.dyadType}</strong><span>{candidate.circuit}</span></header><dl><div><dt>Error</dt><dd>{(candidate.normalizedError * 100).toFixed(2)}%</dd></div><div><dt>Convergence</dt><dd>{Math.round(candidate.convergenceRatio * 100)}%</dd></div></dl>{candidate.warnings.map((warning) => <p key={warning}>{warning}</p>)}<button type="button" onClick={() => props.onUseMotionCandidate(candidate)}>Open candidate</button></article>)}</div>}
              {props.motionCandidates.length > pageSize && <div className="candidate-pager"><button type="button" disabled={props.motionPage <= 0} onClick={() => props.setMotionPage((page) => page - 1)}>Previous</button><span>{props.motionPage + 1}/{motionPageCount}</span><button type="button" disabled={props.motionPage >= motionPageCount - 1} onClick={() => props.setMotionPage((page) => page + 1)}>Next</button></div>}
            </section>
            <section className="panel-section">
              <div className="section-heading"><div><span className="eyebrow">Topology search</span><h3>Weighted path synthesis</h3></div><span className="count-chip">{props.pathPointCount} pts</span></div>
              <p className="section-copy">Sketch a closed path, mark priority segments and keep-out regions, then rank four-, six-, and eight-bar families.</p>
              <div className="path-authoring-tools"><button type="button" className={tool === "path" ? "is-active" : ""} onClick={() => setTool("path")}><Pencil size={15} /> Path</button><button type="button" className={tool === "path-emphasis" ? "is-active" : ""} onClick={() => setTool("path-emphasis")}>Emphasize</button><button type="button" className={tool === "path-deemphasis" ? "is-active" : ""} onClick={() => setTool("path-deemphasis")}>De-emphasize</button><button type="button" className={tool === "obstacle-circle" ? "is-active" : ""} onClick={() => setTool("obstacle-circle")}><Circle size={15} /> Keep-out</button><button type="button" className={tool === "obstacle-polygon" ? "is-active" : ""} onClick={() => setTool("obstacle-polygon")}><Pentagon size={15} /> Polygon</button></div>
              <div className="path-meta"><span>{props.emphasizedSegments.length} emphasized</span><span>{props.deemphasizedSegments.length} de-emphasized</span><span>{props.obstacles.length} obstacles</span></div>
              <fieldset className="topology-picker"><legend>Topology families</legend>{(["Four-bar", "Six-bar", "Eight-bar"] as const).map((group, groupIndex) => <div key={group}><strong>{group}</strong>{TOPOLOGY_FAMILIES.filter((family) => groupIndex === 0 ? ["RRRR", "RRRP", "RRPR"].includes(family) : groupIndex === 1 ? family.startsWith("Watt") || family.startsWith("Stephenson") : family === "Generic eight-bar").map((family) => <label key={family}><input type="checkbox" checked={props.selectedTopologies.includes(family)} onChange={(event) => props.setSelectedTopologies((current) => event.currentTarget.checked ? [...new Set([...current, family])] : current.filter((item) => item !== family))} />{family}</label>)}</div>)}</fieldset>
              {props.topologyProgress && props.synthesisBusy && <div className="synthesis-progress" role="status"><div><strong>{props.topologyProgress.stage.replaceAll("-", " ")}</strong><span>{Math.round(props.topologyProgress.fraction * 100)}%</span></div><progress value={props.topologyProgress.fraction} max="1" />{props.topologyProgress.topology && <small>{props.topologyProgress.topology} · best {((props.topologyProgress.bestNormalizedPathError ?? 0) * 100).toFixed(2)}%</small>}</div>}
              <div className="inline-actions"><button type="button" className="primary-button grow" disabled={props.pathPointCount < 6 || props.synthesisBusy || props.selectedTopologies.length === 0} onClick={props.onPathSynthesis}><Sparkles size={16} /> {props.synthesisBusy ? "Searching…" : "Rank mechanisms"}</button>{props.synthesisBusy ? <button type="button" className="secondary-button" onClick={props.onCancelSynthesis}>Cancel</button> : <button type="button" className="secondary-button" disabled={!props.pathPointCount} onClick={props.onClearPath}>Clear path</button>}</div>
              <button type="button" className="text-button full" disabled={!props.emphasizedSegments.length && !props.deemphasizedSegments.length && !props.obstacles.length} onClick={props.onClearPathMetadata}>Clear weights and obstacles</button>
              {visibleTopologyCandidates.length > 0 && <div className="candidate-list">{visibleTopologyCandidates.map((candidate) => <article key={`${candidate.rank}-${candidate.document.id}`} className="candidate-card"><header><strong>#{candidate.rank} {candidate.topology}</strong><span>{candidate.branch}</span></header><dl><div><dt>Error</dt><dd>{(candidate.normalizedPathError * 100).toFixed(2)}%</dd></div><div><dt>Clearance</dt><dd>{Number.isFinite(candidate.clearance) ? candidate.clearance.toFixed(1) : "∞"}</dd></div><div><dt>Convergence</dt><dd>{Math.round(candidate.convergence.ratio * 100)}%</dd></div></dl><small>{candidate.circuit}</small><button type="button" onClick={() => props.onUseTopologyCandidate(candidate)}>Open candidate</button></article>)}</div>}
              {props.topologyResults.length > pageSize && <div className="candidate-pager"><button type="button" disabled={props.topologyPage <= 0} onClick={() => props.setTopologyPage((page) => page - 1)}>Previous</button><span>{props.topologyPage + 1}/{topologyPageCount}</span><button type="button" disabled={props.topologyPage >= topologyPageCount - 1} onClick={() => props.setTopologyPage((page) => page + 1)}>Next</button></div>}
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
