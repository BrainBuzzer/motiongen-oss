import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { crankRockerExample, type SimulationResult } from "@linkagelab/kinematics";
import { AssemblyPreview3D } from "./AssemblyPreview3D";
import { FreeformOutlineView } from "./FreeformOutlineView";
import { PerforatedHardwareView } from "./PerforatedHardwareView";

function fixture() {
  const document = crankRockerExample();
  const coupler = document.links.find((link) => link.id === "coupler")!;
  const points = coupler.jointIds.map((jointId) => document.joints.find((joint) => joint.id === jointId)!.position);
  document.shapes.push({
    id: "coupler-outline",
    name: "Coupler outline",
    type: "polygon",
    linkId: coupler.id,
    points,
    fill: coupler.color,
  });
  const positions = Object.fromEntries(document.joints.map((joint) => [joint.id, joint.position]));
  const simulation: SimulationResult = {
    duration: 1,
    fps: 2,
    convergedFrames: 2,
    maxResidual: 0,
    samples: [
      { frame: 0, time: 0, positions, converged: true, iterations: 0, residual: 0, diagnostics: [] },
      {
        frame: 1,
        time: 0.5,
        positions: { ...positions, e: { x: positions.e!.x + 8, y: positions.e!.y + 4 } },
        converged: true,
        iterations: 1,
        residual: 0,
        diagnostics: [],
      },
    ],
  };
  return { document, positions, simulation };
}

describe("parity view markup", () => {
  it("renders attached outlines and trace semantics", () => {
    const props = fixture();
    const markup = renderToStaticMarkup(<FreeformOutlineView {...props} onSelectLink={() => undefined} />);
    expect(markup).toContain("Freeform custom-outline view");
    expect(markup).toContain("parity-custom-shape");
    expect(markup).toContain("parity-link-trace");
    expect(markup).toContain("role=\"button\"");
  });

  it("renders a clearly generic educational hardware assembly", () => {
    const props = fixture();
    const markup = renderToStaticMarkup(<PerforatedHardwareView {...props} />);
    expect(markup).toContain("Generic perforated hardware view");
    expect(markup).toContain("Generic educational assembly");
    expect(markup).toContain("parity-plate-hole");
    expect(markup.toLowerCase()).not.toContain("snappyxo");
  });

  it("server-renders an accessible 3D fallback shell before WebGL mounts", () => {
    const props = fixture();
    const markup = renderToStaticMarkup(<AssemblyPreview3D {...props} />);
    expect(markup).toContain("Three-dimensional assembly preview");
    expect(markup).toContain("Reset view");
    expect(markup).toContain("Reference axes: X red, Y green, Z blue");
  });
});
