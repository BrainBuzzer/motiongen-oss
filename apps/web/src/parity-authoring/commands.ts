import type { MechanismDocument } from "@linkagelab/kinematics";
import {
  addSlotToLink,
  deleteEntities,
  duplicateSelection,
  reorderSelection,
  resetImageTransform,
  reverseActuator,
  rotateImage,
  setImageOpacity,
  setSelectionColor,
  toggleJointGrounded,
  toggleJointTrace,
  toggleSelectionHidden,
  toggleSelectionLocked,
  transformSelection,
} from "./operations";
import type { AuthoringCommand, EntityRef, OperationResult, SelectionSet } from "./types";

export type AuthoringModeRequest =
  | { type: "add-joint-on-link"; linkId: string }
  | { type: "measure-distance"; seed?: EntityRef }
  | { type: "measure-angle"; seed?: EntityRef };

export type CommandExecution =
  | { kind: "operation"; label: string; result: OperationResult }
  | { kind: "mode"; request: AuthoringModeRequest };

function primary(selection: SelectionSet, type?: EntityRef["type"]): EntityRef | null {
  const candidates = type ? selection.filter((ref) => ref.type === type) : selection;
  return candidates.at(-1) ?? null;
}

/**
 * Maps toolbar intent to pure operations. Mode-producing commands are returned
 * to EditorCanvas because they need the next canvas point(s).
 */
export function executeAuthoringCommand(
  document: MechanismDocument,
  selection: SelectionSet,
  command: AuthoringCommand,
): CommandExecution {
  if (command.type === "delete") return { kind: "operation", label: "Delete selection", result: deleteEntities(document, selection) };
  if (command.type === "duplicate") return { kind: "operation", label: "Duplicate selection", result: duplicateSelection(document, selection) };
  if (command.type === "toggle-hidden") return { kind: "operation", label: "Toggle selection visibility", result: toggleSelectionHidden(document, selection) };
  if (command.type === "toggle-locked") return { kind: "operation", label: "Toggle selection lock", result: toggleSelectionLocked(document, selection) };
  if (command.type === "set-color") return { kind: "operation", label: "Set selection color", result: setSelectionColor(document, selection, command.color) };
  if (command.type === "reorder") return { kind: "operation", label: "Reorder selection", result: reorderSelection(document, selection, command.direction) };
  if (command.type === "transform") return { kind: "operation", label: "Transform selection", result: transformSelection(document, selection, command.spec) };
  if (command.type === "ground-joint") {
    const ref = primary(selection, "joint");
    if (!ref) throw new Error("Select a joint first.");
    return { kind: "operation", label: "Toggle grounded joint", result: toggleJointGrounded(document, ref.id) };
  }
  if (command.type === "toggle-trace") {
    const ref = primary(selection, "joint");
    if (!ref) throw new Error("Select a joint first.");
    return { kind: "operation", label: "Toggle joint trace", result: toggleJointTrace(document, ref.id) };
  }
  if (command.type === "reverse-actuator") {
    const ref = primary(selection, "actuator");
    if (!ref) throw new Error("Select an actuator first.");
    return { kind: "operation", label: "Reverse actuator", result: reverseActuator(document, ref.id) };
  }
  if (command.type === "add-slot") {
    const ref = primary(selection, "link");
    if (!ref) throw new Error("Select a link first.");
    return { kind: "operation", label: "Add slot", result: addSlotToLink(document, ref.id) };
  }
  if (command.type === "set-image-opacity" || command.type === "rotate-image" || command.type === "reset-image-transform") {
    const ref = primary(selection, "image");
    if (!ref) throw new Error("Select an image first.");
    if (command.type === "set-image-opacity") return { kind: "operation", label: "Set image opacity", result: setImageOpacity(document, ref.id, command.opacity) };
    if (command.type === "rotate-image") return { kind: "operation", label: "Rotate image", result: rotateImage(document, ref.id, command.degrees) };
    return { kind: "operation", label: "Reset image transform", result: resetImageTransform(document, ref.id) };
  }
  if (command.type === "begin-add-joint-on-link") {
    const ref = primary(selection, "link");
    if (!ref) throw new Error("Select a link first.");
    return { kind: "mode", request: { type: "add-joint-on-link", linkId: ref.id } };
  }
  const seed = primary(selection) ?? undefined;
  return command.type === "begin-measure-angle"
    ? { kind: "mode", request: { type: "measure-angle", ...(seed ? { seed } : {}) } }
    : { kind: "mode", request: { type: "measure-distance", ...(seed ? { seed } : {}) } };
}
