import type { MechanismDocument, SimulationOptions, SimulationResult } from "./types.js";
import { solvePosition } from "./solver.js";

export function simulateMechanism(document: MechanismDocument, options: SimulationOptions): SimulationResult {
  const fps = Math.max(1, Math.round(options.fps));
  const duration = Math.max(0, options.duration);
  const frameCount = Math.max(1, Math.floor(duration * fps) + 1);
  const samples: SimulationResult["samples"] = [];
  let previous;
  let maxResidual = 0;
  let convergedFrames = 0;

  for (let frame = 0; frame < frameCount; frame += 1) {
    const time = frame / fps;
    const result = solvePosition(document, time, previous, options);
    const sample = { ...result, frame };
    samples.push(sample);
    previous = result;
    if (result.converged) convergedFrames += 1;
    if (Number.isFinite(result.residual)) maxResidual = Math.max(maxResidual, result.residual);
  }

  return { samples, duration, fps, convergedFrames, maxResidual };
}
