import {
  synthesizeMotionCandidates,
  synthesizeTopologyPath,
  type MotionCandidateOptions,
  type Pose,
  type SynthesisObstacle,
  type TopologyFamily,
  type Vec2,
} from "@linkagelab/kinematics";

interface TopologyRequest {
  kind: "topology";
  id: number;
  points: Vec2[];
  options: {
    topologies: TopologyFamily[];
    resultCount: number;
    generations: number;
    population: number;
    emphasizedSegments: number[];
    deemphasizedSegments: number[];
    obstacles: SynthesisObstacle[];
    minimumClearance: number;
    seed: number;
  };
}

interface MotionRequest {
  kind: "motion";
  id: number;
  poses: Pose[];
  options: MotionCandidateOptions;
}

self.addEventListener("message", (event: MessageEvent<TopologyRequest | MotionRequest>) => {
  const request = event.data;
  try {
    if (request.kind === "topology") {
      const results = synthesizeTopologyPath(request.points, {
        ...request.options,
        onProgress: (progress) => {
          self.postMessage({ kind: "progress", id: request.id, progress });
          return true;
        },
      });
      self.postMessage({ kind: "topology-result", id: request.id, results });
    } else {
      const results = synthesizeMotionCandidates(request.poses, request.options);
      self.postMessage({ kind: "motion-result", id: request.id, results });
    }
  } catch (error) {
    self.postMessage({ kind: "error", id: request.id, message: error instanceof Error ? error.message : String(error) });
  }
});

export {};
