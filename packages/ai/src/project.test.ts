import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeProject } from "./analysis.js";
import { ProjectStore, applyProjectOperations, createSerialArm } from "./project.js";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("AI-native project operations", () => {
  it("creates and verifies a three-servo serial arm", () => {
    const document = createSerialArm({
      name: "Three-servo arm",
      units: "cm",
      linkLengths: [20, 15, 10],
      initialJointAnglesDeg: [0, 35, -25],
      servoSpeedsRpm: [2, -3, 4],
    });

    expect(document.joints).toHaveLength(4);
    expect(document.links.map((link) => link.jointIds)).toEqual([
      ["base", "joint-1"],
      ["joint-1", "joint-2"],
      ["joint-2", "tool"],
    ]);
    expect(document.actuators).toHaveLength(3);

    const report = analyzeProject(document, { duration: 1, fps: 20, jointIds: ["tool"] });
    expect(report.mobility).toBe(3);
    expect(report.actuatorCount).toBe(3);
    expect(report.simulation).toEqual(expect.objectContaining({ convergedFrames: 21, frameCount: 21 }));
    const links = report.links as Array<{ maxLengthError: number }>;
    expect(Math.max(...links.map((link) => link.maxLengthError))).toBeLessThan(1e-8);
  });

  it("rejects an atomic edit that leaves dangling references", () => {
    const document = createSerialArm({ name: "Arm", units: "mm", linkLengths: [100, 80] });
    expect(() => applyProjectOperations(document, [{ type: "remove_joint", id: "joint-1" }])).toThrow(/missing joint/i);
  });

  it("round-trips a project through an atomic file store", async () => {
    const directory = await mkdtemp(join(tmpdir(), "linkagelab-ai-"));
    temporaryDirectories.push(directory);
    const store = new ProjectStore(join(directory, "arm.linkage.json"));
    const first = await store.write(createSerialArm({ name: "Arm", units: "cm", linkLengths: [20, 15, 10] }));
    const second = await store.read();
    expect(second.revision).toBe(first.revision);
    expect(second.document.name).toBe("Arm");
    expect(second.document.links).toHaveLength(3);
  });
});
