import {
  analyzeJoint,
  analyzeLink,
  distance,
  estimateMobility,
  pathLength,
  simulateMechanism,
  validateMechanism,
  type MechanismDocument,
  type ScalarSample,
} from "@linkagelab/kinematics";

export interface AnalysisOptions {
  duration?: number;
  fps?: number;
  tolerance?: number;
  maxIterations?: number;
  jointIds?: string[];
  linkIds?: string[];
  includeSamples?: boolean;
  sampleStride?: number;
}

function range(samples: ScalarSample[]): { min: number; max: number } {
  if (samples.length === 0) return { min: 0, max: 0 };
  return {
    min: Math.min(...samples.map((sample) => sample.value)),
    max: Math.max(...samples.map((sample) => sample.value)),
  };
}

function peak(samples: ScalarSample[]): number {
  return samples.reduce((maximum, sample) => Math.max(maximum, Math.abs(sample.value)), 0);
}

export function analyzeProject(document: MechanismDocument, options: AnalysisOptions = {}): Record<string, unknown> {
  const duration = options.duration ?? 6;
  const fps = options.fps ?? 30;
  const tolerance = options.tolerance ?? 0.002;
  const maxIterations = options.maxIterations ?? 180;
  if (!Number.isFinite(duration) || duration <= 0 || duration > 120) throw new Error("duration must be between 0 and 120 seconds.");
  if (!Number.isFinite(fps) || fps < 1 || fps > 240) throw new Error("fps must be between 1 and 240.");

  const diagnostics = validateMechanism(document);
  const simulation = simulateMechanism(document, { duration, fps, tolerance, maxIterations });
  const convergenceRatio = simulation.samples.length === 0 ? 0 : simulation.convergedFrames / simulation.samples.length;
  const requestedJointIds = options.jointIds?.length ? options.jointIds : document.joints.map((joint) => joint.id);
  const requestedLinkIds = options.linkIds?.length ? options.linkIds : document.links.map((link) => link.id);
  const knownJointIds = new Set(document.joints.map((joint) => joint.id));
  const knownLinkIds = new Set(document.links.map((link) => link.id));
  for (const id of requestedJointIds) if (!knownJointIds.has(id)) throw new Error(`Unknown joint ${id}.`);
  for (const id of requestedLinkIds) if (!knownLinkIds.has(id)) throw new Error(`Unknown link ${id}.`);

  const joints = requestedJointIds.map((jointId) => {
    const analysis = analyzeJoint(simulation, jointId);
    return {
      jointId,
      x: range(analysis.x),
      y: range(analysis.y),
      peakSpeed: peak(analysis.speed),
      peakAcceleration: peak(analysis.acceleration),
      pathLength: pathLength(simulation, jointId),
    };
  });

  const links = requestedLinkIds.map((linkId) => {
    const link = document.links.find((item) => item.id === linkId)!;
    const [firstId, secondId] = link.jointIds;
    const lengths = firstId && secondId ? simulation.samples.flatMap((sample) => {
      const first = sample.positions[firstId];
      const second = sample.positions[secondId];
      return first && second ? [distance(first, second)] : [];
    }) : [];
    const initialLength = firstId && secondId
      ? distance(document.joints.find((joint) => joint.id === firstId)!.position, document.joints.find((joint) => joint.id === secondId)!.position)
      : 0;
    const analysis = analyzeLink(document, simulation, linkId);
    const minimumLength = lengths.length ? Math.min(...lengths) : 0;
    const maximumLength = lengths.length ? Math.max(...lengths) : 0;
    return {
      linkId,
      initialLength,
      lengthRange: { min: minimumLength, max: maximumLength },
      maxLengthError: Math.max(Math.abs(minimumLength - initialLength), Math.abs(maximumLength - initialLength)),
      angleRad: range(analysis.angle),
      peakAngularVelocity: peak(analysis.angularVelocity),
      peakAngularAcceleration: peak(analysis.angularAcceleration),
    };
  });

  const mobility = estimateMobility(document);
  const recommendations: string[] = [];
  const errors = diagnostics.filter((item) => item.severity === "error");
  if (errors.length > 0) recommendations.push("Fix structural validation errors before trusting simulation results.");
  if (convergenceRatio < 0.99) recommendations.push(`Only ${(convergenceRatio * 100).toFixed(1)}% of frames converged; inspect constraints, drive compatibility, and singular configurations.`);
  if (simulation.maxResidual > tolerance) recommendations.push(`Maximum residual ${simulation.maxResidual.toExponential(3)} exceeds tolerance ${tolerance.toExponential(3)}.`);
  if (document.actuators.length < mobility) recommendations.push(`Estimated mobility is ${mobility} but only ${document.actuators.length} actuators are defined; the mechanism may be underactuated.`);
  if (document.actuators.length > mobility && mobility > 0) recommendations.push(`There are ${document.actuators.length} actuators for estimated mobility ${mobility}; confirm that commanded inputs are mutually compatible.`);
  if (document.extensions?.["io.linkagelab.ai"] && document.description.toLowerCase().includes("robot")) {
    recommendations.push("This is a planar kinematic model. Check servo torque, payload, collision, joint limits, backlash, and 3D base rotation outside this solver before building hardware.");
  }
  if (recommendations.length === 0) recommendations.push("The sampled kinematic solve is structurally valid and converged; physical feasibility still requires load, collision, and hardware-limit checks.");

  const result: Record<string, unknown> = {
    project: { id: document.id, name: document.name, units: document.units },
    diagnostics,
    mobility,
    actuatorCount: document.actuators.length,
    simulation: {
      duration: simulation.duration,
      fps: simulation.fps,
      frameCount: simulation.samples.length,
      convergedFrames: simulation.convergedFrames,
      convergenceRatio,
      maxResidual: simulation.maxResidual,
      tolerance,
    },
    joints,
    links,
    recommendations,
  };

  if (options.includeSamples) {
    const stride = Math.max(1, Math.round(options.sampleStride ?? Math.max(1, simulation.samples.length / 60)));
    result.samples = simulation.samples.filter((_, index) => index % stride === 0 || index === simulation.samples.length - 1).map((sample) => ({
      frame: sample.frame,
      time: sample.time,
      converged: sample.converged,
      residual: sample.residual,
      positions: Object.fromEntries(requestedJointIds.map((id) => [id, sample.positions[id]])),
    }));
  }
  return result;
}
