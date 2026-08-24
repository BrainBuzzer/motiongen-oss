import { describe, expect, it } from "vitest";
import { emptyDocument, type MechanismDocument } from "@linkagelab/kinematics";
import { createMarquee, distance } from "./geometry";
import { commitAuthoringHistory, createAuthoringHistory, redoAuthoringHistory, undoAuthoringHistory } from "./history";
import {
  addJointOnLink,
  addSliderJointToSlot,
  createDistanceMeasurement,
  drawCylinder,
  drawSlottedLink,
  duplicateSelection,
  moveImage,
  moveMechanismSelection,
  resizeImageFromHandle,
  rotateImage,
  setImageOpacity,
  setMeasurementValue,
} from "./operations";
import { getAuthoringExtension, migrateAuthoringDocument } from "./schema";
import { combineSelection, selectInMarquee } from "./selection";
import type { IdFactory } from "./types";

function ids(): IdFactory {
  let index = 0;
  return (prefix) => `${prefix}-test-${++index}`;
}

function linkage(): MechanismDocument {
  const document = emptyDocument();
  document.joints = [
    { id: "a", name: "A", position: { x: -20, y: 0 }, kind: "revolute", grounded: false },
    { id: "b", name: "B", position: { x: 20, y: 0 }, kind: "revolute", grounded: false },
    { id: "c", name: "C", position: { x: 50, y: 0 }, kind: "revolute", grounded: false },
  ];
  document.links = [
    { id: "ab", name: "AB", jointIds: ["a", "b"], kind: "rigid", color: "#123456", thickness: 2 },
    { id: "bc", name: "BC", jointIds: ["b", "c"], kind: "rigid", color: "#654321", thickness: 2 },
  ];
  return document;
}

describe("crossing-window selection", () => {
  it("crossing selects an intersected link while a window requires full containment", () => {
    const document = linkage();
    const crossing = selectInMarquee(document, createMarquee({ x: 5, y: -3 }, { x: -5, y: 3 }), { types: ["link"] });
    const window = selectInMarquee(document, createMarquee({ x: -5, y: -3 }, { x: 5, y: 3 }), { types: ["link"] });
    expect(crossing).toContainEqual({ type: "link", id: "ab" });
    expect(window).not.toContainEqual({ type: "link", id: "ab" });
  });

  it("combines selection sets without duplicate refs", () => {
    const a = { type: "joint", id: "a" } as const;
    const b = { type: "joint", id: "b" } as const;
    expect(combineSelection([a], [a, b], "toggle")).toEqual([b]);
    expect(combineSelection([a], [a, b], "add")).toEqual([a, b]);
  });
});

describe("mechanism-preserving operations", () => {
  it("moves the complete connected rigid component without changing lengths", () => {
    const document = linkage();
    const beforeAB = distance(document.joints[0]!.position, document.joints[1]!.position);
    const beforeBC = distance(document.joints[1]!.position, document.joints[2]!.position);
    const result = moveMechanismSelection(document, [{ type: "link", id: "ab" }], { x: 9, y: -4 });
    expect(result.document.joints.map((joint) => joint.position)).toEqual([
      { x: -11, y: -4 }, { x: 29, y: -4 }, { x: 59, y: -4 },
    ]);
    expect(distance(result.document.joints[0]!.position, result.document.joints[1]!.position)).toBeCloseTo(beforeAB);
    expect(distance(result.document.joints[1]!.position, result.document.joints[2]!.position)).toBeCloseTo(beforeBC);
  });

  it("blocks a rigid-component move when it reaches ground", () => {
    const document = linkage();
    document.joints[2]!.grounded = true;
    const result = moveMechanismSelection(document, [{ type: "link", id: "ab" }], { x: 10, y: 0 });
    expect(result.document.joints[0]!.position).toEqual({ x: -20, y: 0 });
    expect(result.warnings.join(" ")).toMatch(/grounded/i);
  });

  it("duplicates a selected link with an independent translated joint set", () => {
    const document = linkage();
    const result = duplicateSelection(document, [{ type: "link", id: "ab" }], { x: 10, y: 5 }, ids());
    const cloneRef = result.selection[0]!;
    const clone = result.document.links.find((link) => link.id === cloneRef.id)!;
    expect(clone.jointIds).not.toEqual(["a", "b"]);
    const points = clone.jointIds.map((id) => result.document.joints.find((joint) => joint.id === id)!.position);
    expect(points).toEqual([{ x: -10, y: 5 }, { x: 30, y: 5 }]);
  });
});

describe("first-class authoring features", () => {
  it("draws a slotted link and adds a constrained slider joint", () => {
    const makeId = ids();
    const created = drawSlottedLink(emptyDocument(), { point: { x: 0, y: 0 } }, { point: { x: 100, y: 0 } }, { idFactory: makeId });
    const slot = getAuthoringExtension(created.document).slots[0]!;
    const withSlider = addSliderJointToSlot(created.document, slot.id, { x: 45, y: 22 }, makeId);
    const slider = withSlider.document.joints.find((joint) => joint.kind === "prismatic")!;
    expect(slider.position).toEqual({ x: 45, y: 0 });
    expect(slider.slider?.max).toBeCloseTo(100);
    expect(getAuthoringExtension(withSlider.document).slots[0]!.sliderJointIds).toContain(slider.id);
  });

  it("inserts a projected rigid joint into link ordering", () => {
    const document = linkage();
    document.links = [document.links[0]!];
    const result = addJointOnLink(document, "ab", { x: 3, y: 12 }, ids());
    const added = result.document.joints.find((joint) => joint.id === result.selection[0]!.id)!;
    expect(added.position).toEqual({ x: 3, y: 0 });
    expect(result.document.links[0]!.jointIds).toEqual(["a", added.id, "b"]);
  });

  it("draws a cylinder backed by a linear link and actuator", () => {
    const result = drawCylinder(emptyDocument(), { point: { x: 0, y: 0 } }, { point: { x: 80, y: 0 } }, { stroke: 30, idFactory: ids() });
    const cylinder = getAuthoringExtension(result.document).cylinders[0]!;
    expect(result.document.links.find((link) => link.id === cylinder.linkId)?.kind).toBe("linear");
    expect(result.document.actuators.find((actuator) => actuator.id === cylinder.actuatorId)?.type).toBe("linear");
    expect(cylinder.stroke).toBeCloseTo(30);
  });

  it("edits a driving distance dimension", () => {
    const document = linkage();
    document.links = [];
    const created = createDistanceMeasurement(document, "a", "b", { driving: true, idFactory: ids() });
    const measurement = getAuthoringExtension(created.document).measurements[0]!;
    const edited = setMeasurementValue(created.document, measurement.id, 75);
    expect(distance(edited.document.joints[0]!.position, edited.document.joints[1]!.position)).toBeCloseTo(75);
  });
});

describe("images, migration, and history", () => {
  it("moves, rotates, resizes, and changes image opacity", () => {
    const document = emptyDocument();
    document.images = [{ id: "image", name: "Reference", dataUrl: "data:image/png;base64,AA==", width: 100, height: 50, transform: [1, 0, 0, 1, 0, 0], opacity: 1, locked: false }];
    const moved = moveImage(document, "image", { x: 10, y: 20 }).document;
    const rotated = rotateImage(moved, "image", 90).document;
    const resized = resizeImageFromHandle(rotated, "image", "e", { x: 0, y: 50 }).document;
    const faded = setImageOpacity(resized, "image", 0.35).document;
    expect(faded.images?.[0]?.transform[4]).toBeCloseTo(10);
    expect(faded.images?.[0]?.transform[5]).toBeGreaterThan(20);
    expect(faded.images?.[0]?.opacity).toBeCloseTo(0.35);
  });

  it("migrates unversioned compatibility fields into the v1 namespace", () => {
    const document = linkage();
    document.slots = [{ id: "legacy", name: "Legacy", endJointIds: ["a", "b"], sliderJointIds: [], linkId: "ab", color: "#fff", hidden: false, locked: false }];
    const migrated = migrateAuthoringDocument(document);
    expect(getAuthoringExtension(migrated).version).toBe(1);
    expect(getAuthoringExtension(migrated).slots[0]?.id).toBe("legacy");
  });

  it("undoes and redoes a complete operation result", () => {
    const document = linkage();
    const initial = createAuthoringHistory(document);
    const operation = createDistanceMeasurement(document, "a", "b", { idFactory: ids() });
    const committed = commitAuthoringHistory(initial, operation.document, "Add dimension", operation.selection);
    expect(getAuthoringExtension(committed.present.document).measurements).toHaveLength(1);
    const undone = undoAuthoringHistory(committed);
    expect(getAuthoringExtension(undone.present.document).measurements).toHaveLength(0);
    expect(getAuthoringExtension(redoAuthoringHistory(undone).present.document).measurements).toHaveLength(1);
  });
});
