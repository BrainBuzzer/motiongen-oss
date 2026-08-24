import type { JointAnalysis, LinkAnalysis, MechanismDocument, ScalarSample, SimulationResult } from "./types.js";
import { angleOf, distance } from "./vector.js";

function derivative(samples: ScalarSample[]): ScalarSample[] {
  return samples.map((sample, index) => {
    const before = samples[Math.max(0, index - 1)];
    const after = samples[Math.min(samples.length - 1, index + 1)];
    if (!before || !after || after.time === before.time) return { time: sample.time, value: 0 };
    return { time: sample.time, value: (after.value - before.value) / (after.time - before.time) };
  });
}

function unwrapAngles(values: ScalarSample[]): ScalarSample[] {
  if (values.length === 0) return values;
  const output: ScalarSample[] = [{ ...values[0]! }];
  for (let index = 1; index < values.length; index += 1) {
    const current = values[index]!;
    const previous = output[index - 1]!;
    let value = current.value;
    while (value - previous.value > Math.PI) value -= Math.PI * 2;
    while (value - previous.value < -Math.PI) value += Math.PI * 2;
    output.push({ time: current.time, value });
  }
  return output;
}

export function analyzeJoint(simulation: SimulationResult, jointId: string): JointAnalysis {
  const x = simulation.samples.map((sample) => ({ time: sample.time, value: sample.positions[jointId]?.x ?? 0 }));
  const y = simulation.samples.map((sample) => ({ time: sample.time, value: sample.positions[jointId]?.y ?? 0 }));
  const vx = derivative(x);
  const vy = derivative(y);
  const speed = vx.map((sample, index) => ({
    time: sample.time,
    value: Math.hypot(sample.value, vy[index]?.value ?? 0),
  }));
  const accelerationX = derivative(vx);
  const accelerationY = derivative(vy);
  const acceleration = accelerationX.map((sample, index) => ({
    time: sample.time,
    value: Math.hypot(sample.value, accelerationY[index]?.value ?? 0),
  }));
  return { jointId, x, y, velocityX: vx, velocityY: vy, accelerationX, accelerationY, speed, acceleration };
}

export function analyzeLink(document: MechanismDocument, simulation: SimulationResult, linkId: string): LinkAnalysis {
  const link = document.links.find((item) => item.id === linkId);
  const [aId, bId] = link?.jointIds ?? [];
  const angle = unwrapAngles(simulation.samples.map((sample) => {
    const a = aId ? sample.positions[aId] : undefined;
    const b = bId ? sample.positions[bId] : undefined;
    return { time: sample.time, value: a && b ? angleOf(a, b) : 0 };
  }));
  const angularVelocity = derivative(angle);
  const angularAcceleration = derivative(angularVelocity);
  return { linkId, angle, angularVelocity, angularAcceleration };
}

export function pathLength(simulation: SimulationResult, jointId: string): number {
  let total = 0;
  for (let index = 1; index < simulation.samples.length; index += 1) {
    const a = simulation.samples[index - 1]?.positions[jointId];
    const b = simulation.samples[index]?.positions[jointId];
    if (a && b) total += distance(a, b);
  }
  return total;
}
