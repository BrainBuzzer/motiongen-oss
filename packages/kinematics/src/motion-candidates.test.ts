import { describe, expect, it } from "vitest";

import { synthesizeMotionCandidates } from "./motion-candidates.js";

const poses = [
  { x: -35, y: 20, angleDeg: -18 },
  { x: -12, y: -2, angleDeg: -4 },
  { x: 16, y: -7, angleDeg: 12 },
  { x: 42, y: 18, angleDeg: 32 },
];

describe("ranked motion synthesis candidates", () => {
  it("returns deterministic verified RR candidates", () => {
    const first = synthesizeMotionCandidates(poses, { resultCount: 4, seed: 11, iterations: 3, rrOnly: true });
    const second = synthesizeMotionCandidates(poses, { resultCount: 4, seed: 11, iterations: 3, rrOnly: true });
    expect(first.length).toBeGreaterThan(0);
    expect(first.map((candidate) => [candidate.dyadType, candidate.circuit, candidate.normalizedError]))
      .toEqual(second.map((candidate) => [candidate.dyadType, candidate.circuit, candidate.normalizedError]));
    expect(first.every((candidate) => candidate.dyadType === "RR-RR")).toBe(true);
  }, 20_000);

  it("offers mixed revolute/prismatic alternatives when RR-only is disabled", () => {
    const candidates = synthesizeMotionCandidates(poses, { resultCount: 12, seed: 7, iterations: 3, rrOnly: false });
    expect(candidates.some((candidate) => candidate.dyadType === "RR-RP" || candidate.dyadType === "PR-RR")).toBe(true);
    expect(candidates.every((candidate) => candidate.rank > 0 && candidate.totalFrames > 0)).toBe(true);
  }, 20_000);
});
