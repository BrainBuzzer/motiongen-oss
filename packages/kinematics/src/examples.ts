import type { MechanismDocument, Vec2 } from "./types.js";
import { circleIntersections } from "./vector.js";

const now = "2026-08-23T00:00:00.000Z";

function baseDocument(id: string, name: string, description: string): Omit<MechanismDocument, "joints" | "links" | "actuators"> {
  return {
    schemaVersion: 1,
    id,
    name,
    description,
    units: "mm",
    shapes: [],
    geometry: [],
    images: [],
    slots: [],
    cylinders: [],
    measurements: [],
    traceJointIds: [],
    view: {
      gridSize: 20,
      snapToGrid: true,
      showGrid: true,
      showLabels: true,
      showTraces: true,
      viewMode: "standard",
      background: "dark",
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function crankRockerExample(): MechanismDocument {
  const a: Vec2 = { x: -100, y: 20 };
  const d: Vec2 = { x: 100, y: 20 };
  const angle = (-42 * Math.PI) / 180;
  const b = { x: a.x + 60 * Math.cos(angle), y: a.y + 60 * Math.sin(angle) };
  const intersections = circleIntersections(b, 160, d, 120);
  const c = intersections?.sort((left, right) => left.y - right.y)[0] ?? { x: 60, y: -80 };
  const e = { x: b.x + (c.x - b.x) * 0.54 - (c.y - b.y) * 0.42, y: b.y + (c.y - b.y) * 0.54 + (c.x - b.x) * 0.42 };
  return {
    ...baseDocument("example-crank-rocker", "Crank-rocker", "A Grashof four-bar with a traced coupler point."),
    joints: [
      { id: "a", name: "Ground A", position: a, kind: "revolute", grounded: true },
      { id: "b", name: "Crank pin", position: b, kind: "revolute", grounded: false },
      { id: "c", name: "Rocker pin", position: c, kind: "revolute", grounded: false },
      { id: "d", name: "Ground D", position: d, kind: "revolute", grounded: true },
      { id: "e", name: "Coupler point", position: e, kind: "revolute", grounded: false },
    ],
    links: [
      { id: "ground", name: "Ground", jointIds: ["a", "d"], kind: "rigid", color: "#64748b", thickness: 18, grounded: true },
      { id: "crank", name: "Crank", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 20 },
      { id: "coupler", name: "Coupler", jointIds: ["b", "c", "e"], kind: "rigid", color: "#60a5fa", thickness: 24 },
      { id: "rocker", name: "Rocker", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 20 },
    ],
    actuators: [{ id: "motor-a", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 10, phaseDeg: 0 }],
    traceJointIds: ["e"],
  };
}

export function sliderCrankExample(): MechanismDocument {
  return {
    ...baseDocument("example-slider-crank", "Slider-crank", "A rotary input converted to linear motion."),
    joints: [
      { id: "a", name: "Ground A", position: { x: -120, y: 0 }, kind: "revolute", grounded: true },
      { id: "b", name: "Crank pin", position: { x: -65, y: -24 }, kind: "revolute", grounded: false },
      {
        id: "c",
        name: "Slider",
        position: { x: 95, y: 0 },
        kind: "prismatic",
        grounded: false,
        slider: { origin: { x: -20, y: 0 }, axis: { x: 1, y: 0 }, min: -20, max: 220 },
      },
    ],
    links: [
      { id: "crank", name: "Crank", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 20 },
      { id: "rod", name: "Connecting rod", jointIds: ["b", "c"], kind: "rigid", color: "#38bdf8", thickness: 20 },
    ],
    actuators: [{ id: "motor-a", name: "Input motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 8, phaseDeg: 0 }],
    traceJointIds: ["c"],
  };
}

export function fiveBarExample(): MechanismDocument {
  return {
    ...baseDocument("example-five-bar", "Five-bar robot", "A two-degree-of-freedom parallel mechanism with two inputs."),
    joints: [
      { id: "a", name: "Ground A", position: { x: -120, y: 80 }, kind: "revolute", grounded: true },
      { id: "b", name: "Input B", position: { x: -80, y: 5 }, kind: "revolute", grounded: false },
      { id: "c", name: "Tool point", position: { x: 0, y: -70 }, kind: "revolute", grounded: false },
      { id: "d", name: "Input D", position: { x: 80, y: 5 }, kind: "revolute", grounded: false },
      { id: "e", name: "Ground E", position: { x: 120, y: 80 }, kind: "revolute", grounded: true },
    ],
    links: [
      { id: "left-input", name: "Left input", jointIds: ["a", "b"], kind: "rigid", color: "#fb923c", thickness: 19 },
      { id: "left-arm", name: "Left arm", jointIds: ["b", "c"], kind: "rigid", color: "#60a5fa", thickness: 19 },
      { id: "right-arm", name: "Right arm", jointIds: ["c", "d"], kind: "rigid", color: "#a78bfa", thickness: 19 },
      { id: "right-input", name: "Right input", jointIds: ["d", "e"], kind: "rigid", color: "#34d399", thickness: 19 },
      { id: "ground", name: "Ground", jointIds: ["a", "e"], kind: "rigid", color: "#64748b", thickness: 16, grounded: true },
    ],
    actuators: [
      { id: "motor-a", name: "Left motor", type: "rotary", pivotJointId: "a", drivenJointId: "b", rpm: 5, phaseDeg: 0 },
      { id: "motor-e", name: "Right motor", type: "rotary", pivotJointId: "e", drivenJointId: "d", rpm: -7, phaseDeg: 0 },
    ],
    traceJointIds: ["c"],
  };
}

export function emptyDocument(): MechanismDocument {
  return { ...baseDocument("untitled", "Untitled mechanism", "Start by drawing links on the canvas."), joints: [], links: [], actuators: [] };
}

export const examples = [crankRockerExample(), sliderCrankExample(), fiveBarExample()];
