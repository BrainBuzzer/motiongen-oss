import { describe, expect, it } from "vitest";
import { simulateMechanism } from "./simulate.js";
import {
  TOPOLOGY_FAMILIES,
  TopologySynthesisCancelledError,
  synthesizeTopologyPath,
} from "./topology-synthesis.js";
import type { TopologyFamily, TopologyTargetPoint } from "./topology-synthesis.js";
import { validateMechanism } from "./validation.js";

function targetPath(count = 18): TopologyTargetPoint[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = (index / count) * Math.PI * 2;
    return {
      x: Math.cos(angle) * 82 + Math.cos(angle * 2) * 9,
      y: Math.sin(angle) * 47,
      weight: index % 5 === 0 ? 2.5 : 1,
    };
  });
}

describe("advanced topology path synthesis", () => {
  it("constructs and verifies every requested four-, six-, and eight-bar family", () => {
    const results = synthesizeTopologyPath(targetPath(), {
      topologies: TOPOLOGY_FAMILIES,
      resultCount: TOPOLOGY_FAMILIES.length,
      population: 30,
      generations: 2,
      sampleCount: 18,
      verificationSamples: 8,
      verificationTolerance: 0.025,
      seed: 314159,
    });

    expect(new Set(results.map((result) => result.topology))).toEqual(new Set(TOPOLOGY_FAMILIES));
    expect(results.map((result) => result.rank)).toEqual(Array.from({ length: results.length }, (_, index) => index + 1));
    for (const result of results) {
      expect(validateMechanism(result.document).filter((diagnostic) => diagnostic.severity === "error")).toEqual([]);
      expect(result.converged).toBe(true);
      expect(result.convergence.ratio).toBe(1);
      expect(Number.isFinite(result.normalizedPathError)).toBe(true);
      expect(result.document.description).toContain(`Topology: ${result.topology}`);
      expect(result.document.description).toContain(`rank: ${result.rank}`);
      expect(result.document.description).toContain(`branch: ${result.branch}`);
      expect(result.document.description).toContain(`circuit: ${result.circuit}`);
      expect(result.document.description).toContain("normalized path error:");
      expect(result.document.description).toContain("clearance:");
      expect(result.document.description).toContain("convergence:");
      expect(result.document.traceJointIds).toEqual(["p"]);
      const repeatSimulation = simulateMechanism(result.document, { duration: 1, fps: 6, tolerance: 0.025, maxIterations: 280 });
      expect(repeatSimulation.convergedFrames).toBe(repeatSimulation.samples.length);
    }

    const linkCounts = Object.fromEntries(results.map((result) => [result.topology, result.document.links.length]));
    expect(linkCounts.RRRR).toBe(4);
    expect(linkCounts["Watt I"]).toBe(6);
    expect(linkCounts["Watt II"]).toBe(6);
    expect(linkCounts["Stephenson I"]).toBe(6);
    expect(linkCounts["Stephenson II"]).toBe(6);
    expect(linkCounts["Stephenson III"]).toBe(6);
    expect(linkCounts["Generic eight-bar"]).toBe(8);
    for (const topology of ["RRRP", "RRPR"] satisfies TopologyFamily[]) {
      expect(results.find((result) => result.topology === topology)?.document.joints.some((joint) => joint.kind === "prismatic")).toBe(true);
    }
  }, 30_000);

  it("is seeded, ranked, path-diverse, and independent of wall-clock time", () => {
    const options = {
      topologies: ["RRRR"],
      resultCount: 3,
      population: 34,
      generations: 3,
      sampleCount: 20,
      verificationSamples: 7,
      seed: 8080,
    } as const;
    const first = synthesizeTopologyPath(targetPath(), options);
    const second = synthesizeTopologyPath(targetPath(), options);
    expect(second.map((result) => ({
      rank: result.rank,
      id: result.document.id,
      error: result.normalizedPathError,
      path: result.generatedPath,
      joints: result.document.joints,
    }))).toEqual(first.map((result) => ({
      rank: result.rank,
      id: result.document.id,
      error: result.normalizedPathError,
      path: result.generatedPath,
      joints: result.document.joints,
    })));
    expect(new Set(first.map((result) => JSON.stringify(result.generatedPath))).size).toBe(first.length);
  }, 20_000);

  it("combines point and segment emphasis with obstacle clearance scoring", () => {
    const progress: number[] = [];
    const result = synthesizeTopologyPath(targetPath(), {
      topologies: ["watt-1"],
      resultCount: 1,
      population: 28,
      generations: 2,
      sampleCount: 18,
      verificationSamples: 7,
      seed: 99,
      pointWeights: targetPath().map((_, index) => index < 4 ? 3 : 1),
      segmentWeights: targetPath().map(() => 1),
      emphasizedSegments: [0, { startIndex: 1, endIndex: 3, weight: 5 }],
      deemphasizedSegments: [{ startIndex: 9, endIndex: 12 }],
      obstacles: [
        { kind: "circle", id: "remote-keep-out", center: { x: 310, y: 260 }, radius: 25, clearance: 5 },
        {
          kind: "polygon",
          id: "remote-polygon",
          points: [{ x: -360, y: -300 }, { x: -310, y: -300 }, { x: -330, y: -245 }],
          clearance: 4,
        },
      ],
      minimumClearance: 12,
      clearanceWeight: 10,
      onProgress(update) {
        progress.push(update.fraction);
      },
    })[0]!;

    expect(result.topology).toBe("Watt I");
    expect(Number.isFinite(result.clearance)).toBe(true);
    expect(result.clearance).toBeGreaterThan(0);
    expect(Number.isFinite(result.objective)).toBe(true);
    expect(progress.at(-1)).toBe(1);
    expect(progress.every((fraction, index) => index === 0 || fraction >= progress[index - 1]!)).toBe(true);
  }, 15_000);

  it("supports callback and signal cancellation with a specific error", () => {
    expect(() => synthesizeTopologyPath(targetPath(), {
      population: 20,
      generations: 3,
      onProgress: () => false,
    })).toThrow(TopologySynthesisCancelledError);
    expect(() => synthesizeTopologyPath(targetPath(), {
      signal: { aborted: true, reason: "test" },
    })).toThrow(TopologySynthesisCancelledError);
  });

  it("rejects malformed weights, obstacles, and topology names", () => {
    expect(() => synthesizeTopologyPath(targetPath(), { pointWeights: [1] })).toThrow(/pointWeights/);
    expect(() => synthesizeTopologyPath(targetPath(), {
      obstacles: [{ kind: "circle", center: { x: 0, y: 0 }, radius: -1 }],
    })).toThrow(/radius/);
    expect(() => synthesizeTopologyPath(targetPath(), { topologies: ["not-a-linkage"] })).toThrow(/Unsupported topology/);
  });
});
