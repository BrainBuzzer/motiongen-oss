import type { Diagnostic, MechanismDocument } from "./types.js";
import { length } from "./vector.js";

export function validateMechanism(document: MechanismDocument): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const jointIds = new Set<string>();
  const linkIds = new Set<string>();

  for (const joint of document.joints) {
    if (jointIds.has(joint.id)) {
      diagnostics.push({ severity: "error", code: "duplicate-joint", message: `Joint id ${joint.id} is duplicated.`, entityId: joint.id });
    }
    jointIds.add(joint.id);
    if (!Number.isFinite(joint.position.x) || !Number.isFinite(joint.position.y)) {
      diagnostics.push({ severity: "error", code: "invalid-position", message: `${joint.name} has an invalid position.`, entityId: joint.id });
    }
    if (joint.kind === "prismatic" && (!joint.slider || length(joint.slider.axis) < 1e-9)) {
      diagnostics.push({ severity: "error", code: "invalid-slider", message: `${joint.name} needs a non-zero slider axis.`, entityId: joint.id });
    }
  }

  for (const link of document.links) {
    if (linkIds.has(link.id)) {
      diagnostics.push({ severity: "error", code: "duplicate-link", message: `Link id ${link.id} is duplicated.`, entityId: link.id });
    }
    linkIds.add(link.id);
    const uniqueJointIds = new Set(link.jointIds);
    if (uniqueJointIds.size < 2) {
      diagnostics.push({ severity: "error", code: "short-link", message: `${link.name} needs at least two different joints.`, entityId: link.id });
    }
    for (const jointId of uniqueJointIds) {
      if (!jointIds.has(jointId)) {
        diagnostics.push({ severity: "error", code: "missing-joint", message: `${link.name} references missing joint ${jointId}.`, entityId: link.id });
      }
    }
  }

  for (const actuator of document.actuators) {
    const referenced = actuator.type === "rotary"
      ? [actuator.pivotJointId, actuator.drivenJointId]
      : [actuator.jointAId, actuator.jointBId];
    for (const jointId of referenced) {
      if (!jointIds.has(jointId)) {
        diagnostics.push({ severity: "error", code: "invalid-actuator", message: `${actuator.name} references missing joint ${jointId}.`, entityId: actuator.id });
      }
    }
    if (actuator.type === "rotary") {
      const pivot = document.joints.find((joint) => joint.id === actuator.pivotJointId);
      if (pivot && !pivot.grounded) {
        diagnostics.push({ severity: "warning", code: "floating-motor", message: `${actuator.name} is mounted on a moving joint; its pivot will be treated as kinematic.`, entityId: actuator.id });
      }
    }
  }

  for (const slot of document.slots ?? []) {
    for (const jointId of [...slot.endJointIds, ...slot.sliderJointIds]) {
      if (!jointIds.has(jointId)) diagnostics.push({ severity: "error", code: "invalid-slot", message: `${slot.name} references missing joint ${jointId}.`, entityId: slot.id });
    }
  }
  for (const cylinder of document.cylinders ?? []) {
    for (const jointId of cylinder.jointIds) {
      if (!jointIds.has(jointId)) diagnostics.push({ severity: "error", code: "invalid-cylinder", message: `${cylinder.name} references missing joint ${jointId}.`, entityId: cylinder.id });
    }
  }
  for (const measurement of document.measurements ?? []) {
    for (const jointId of measurement.jointIds) {
      if (!jointIds.has(jointId)) diagnostics.push({ severity: "error", code: "invalid-measurement", message: `${measurement.name} references missing joint ${jointId}.`, entityId: measurement.id });
    }
  }

  if (document.joints.filter((joint) => joint.grounded).length === 0) {
    diagnostics.push({ severity: "warning", code: "no-ground", message: "Ground at least one joint to establish a fixed frame." });
  }
  if (document.actuators.length === 0) {
    diagnostics.push({ severity: "info", code: "no-actuator", message: "Add an actuator to animate this mechanism." });
  }
  return diagnostics;
}

export function estimateMobility(document: MechanismDocument): number {
  const hasExplicitGroundLink = document.links.some((link) => link.grounded);
  const needsVirtualGround = !hasExplicitGroundLink && document.joints.some((joint) => joint.grounded || joint.kind === "prismatic");
  const sliderCarriers = document.joints.filter((joint) => joint.kind === "prismatic" && !joint.grounded).length;
  const linkCount = document.links.length + (needsVirtualGround ? 1 : 0) + sliderCarriers;
  let lowerPairs = 0;
  for (const joint of document.joints) {
    const incidence = document.links.filter((link) => link.jointIds.includes(joint.id)).length;
    if (joint.kind === "prismatic" && !joint.grounded) {
      // The point represents a slider carrier: one revolute attachment per
      // incident link plus the carrier-to-ground prismatic pair.
      lowerPairs += incidence + 1;
    } else {
      const groundIncidence = joint.grounded && !hasExplicitGroundLink ? 1 : 0;
      lowerPairs += Math.max(0, incidence + groundIncidence - 1);
    }
  }
  return Math.max(0, 3 * Math.max(0, linkCount - 1) - 2 * lowerPairs);
}
