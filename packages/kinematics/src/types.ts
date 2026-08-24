export interface Vec2 {
  x: number;
  y: number;
}

export type UnitSystem = "mm" | "cm" | "in";
export type JointKind = "revolute" | "prismatic";
export type LinkKind = "rigid" | "linear";

export interface SliderConstraint {
  origin: Vec2;
  axis: Vec2;
  min?: number;
  max?: number;
}

export interface Joint {
  id: string;
  name: string;
  position: Vec2;
  kind: JointKind;
  grounded: boolean;
  slider?: SliderConstraint;
}

export interface Link {
  id: string;
  name: string;
  jointIds: string[];
  kind: LinkKind;
  color: string;
  thickness: number;
  grounded?: boolean;
  hidden?: boolean;
  trace?: number;
  plane?: number;
}

export interface VelocityKeyframe {
  time: number;
  value: number;
  interpolation: "hold" | "linear";
}

export interface VelocityProfile {
  duration: number;
  loop: boolean;
  keyframes: VelocityKeyframe[];
}

export interface RotaryActuator {
  id: string;
  name: string;
  type: "rotary";
  pivotJointId: string;
  drivenJointId: string;
  rpm: number;
  phaseDeg: number;
  profile?: VelocityProfile;
}

export interface LinearActuator {
  id: string;
  name: string;
  type: "linear";
  jointAId: string;
  jointBId: string;
  speed: number;
  minLength: number;
  maxLength: number;
  phase: number;
  profile?: VelocityProfile;
}

export type Actuator = RotaryActuator | LinearActuator;

export interface PolygonShape {
  id: string;
  name: string;
  type: "polygon";
  linkId: string;
  points: Vec2[];
  holes?: Vec2[][];
  fill: string;
  plane?: number;
}

export interface CircleShape {
  id: string;
  name: string;
  type: "circle";
  linkId: string;
  center: Vec2;
  radius: number;
  fill: string;
  plane?: number;
}

export type LinkShape = PolygonShape | CircleShape;

export interface GeometryPoint {
  id: string;
  name: string;
  type: "point";
  position: Vec2;
  construction?:
    | { kind: "midpoint"; pointAId: string; pointBId: string }
    | { kind: "intersection"; entityAId: string; entityBId: string; branch: 0 | 1 };
  color: string;
  locked: boolean;
  hidden: boolean;
}

export interface GeometryLine {
  id: string;
  name: string;
  type: "segment" | "line";
  pointAId: string;
  pointBId: string;
  construction?:
    | { kind: "parallel"; lineId: string; throughPointId: string }
    | { kind: "perpendicular"; lineId: string; throughPointId: string }
    | { kind: "perpendicular-bisector"; segmentId: string };
  color: string;
  width: number;
  dashed: boolean;
  locked: boolean;
  hidden: boolean;
}

export interface GeometryCircle {
  id: string;
  name: string;
  type: "geometry-circle";
  centerPointId: string;
  radiusPointId?: string;
  radius?: number;
  color: string;
  width: number;
  dashed: boolean;
  locked: boolean;
  hidden: boolean;
}

export interface GeometrySpline {
  id: string;
  name: string;
  type: "spline";
  pointIds: string[];
  closed: boolean;
  color: string;
  width: number;
  locked: boolean;
  hidden: boolean;
}

export type GeometryEntity = GeometryPoint | GeometryLine | GeometryCircle | GeometrySpline;

export interface ImageOverlay {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  transform: [number, number, number, number, number, number];
  opacity: number;
  locked: boolean;
}

export interface SlotEntity {
  id: string;
  name: string;
  endJointIds: [string, string];
  sliderJointIds: string[];
  linkId?: string;
  color: string;
  hidden: boolean;
  locked: boolean;
}

export interface CylinderEntity {
  id: string;
  name: string;
  jointIds: [string, string];
  stroke: number;
  minLength: number;
  maxLength: number;
  color: string;
  hidden: boolean;
  locked: boolean;
}

export interface DistanceMeasurement {
  id: string;
  name: string;
  type: "distance";
  jointIds: [string, string];
  value?: number;
  driving: boolean;
  hidden: boolean;
}

export interface AngleMeasurement {
  id: string;
  name: string;
  type: "angle";
  jointIds: [string, string, string];
  valueDeg?: number;
  driving: boolean;
  hidden: boolean;
}

export type MeasurementEntity = DistanceMeasurement | AngleMeasurement;

export interface ViewSettings {
  gridSize: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showTraces: boolean;
  viewMode: "standard" | "kinematic";
  background: "dark" | "light";
}

export interface MechanismDocument {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  units: UnitSystem;
  joints: Joint[];
  links: Link[];
  actuators: Actuator[];
  shapes: LinkShape[];
  geometry?: GeometryEntity[];
  images?: ImageOverlay[];
  slots?: SlotEntity[];
  cylinders?: CylinderEntity[];
  measurements?: MeasurementEntity[];
  extensions?: Record<string, unknown>;
  traceJointIds: string[];
  view: ViewSettings;
  createdAt: string;
  updatedAt: string;
}

export interface PositionState {
  time: number;
  positions: Record<string, Vec2>;
}

export interface SolveOptions {
  maxIterations?: number;
  tolerance?: number;
  relaxation?: number;
}

export interface SolveResult extends PositionState {
  converged: boolean;
  iterations: number;
  residual: number;
  diagnostics: string[];
}

export interface SimulationOptions extends SolveOptions {
  duration: number;
  fps: number;
}

export interface SimulationSample extends SolveResult {
  frame: number;
}

export interface SimulationResult {
  samples: SimulationSample[];
  duration: number;
  fps: number;
  convergedFrames: number;
  maxResidual: number;
}

export interface Diagnostic {
  severity: "error" | "warning" | "info";
  code: string;
  message: string;
  entityId?: string;
}

export interface Pose {
  x: number;
  y: number;
  angleDeg: number;
}

export interface LineConstraint {
  point: Vec2;
  direction: Vec2;
}

export interface DyadSynthesisConstraint {
  fixedPivot?: Vec2;
  movingPivot?: Vec2;
  fixedPivotLine?: LineConstraint;
  movingPivotLine?: LineConstraint;
}

export interface ScalarSample {
  time: number;
  value: number;
}

export interface JointAnalysis {
  jointId: string;
  x: ScalarSample[];
  y: ScalarSample[];
  velocityX: ScalarSample[];
  velocityY: ScalarSample[];
  accelerationX: ScalarSample[];
  accelerationY: ScalarSample[];
  speed: ScalarSample[];
  acceleration: ScalarSample[];
}

export interface LinkAnalysis {
  linkId: string;
  angle: ScalarSample[];
  angularVelocity: ScalarSample[];
  angularAcceleration: ScalarSample[];
}
