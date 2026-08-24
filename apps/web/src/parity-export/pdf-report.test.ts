import { describe, expect, it } from "vitest";
import { crankRockerExample, simulateMechanism } from "@linkagelab/kinematics";
import { createDetailedPdfReportBytes } from "./pdf-report";

describe("detailed PDF report", () => {
  it("contains mechanism art, plots, paginated tables, footers, and a valid xref", () => {
    const document = crankRockerExample();
    document.name = "A very long synthesized eight-bar mechanism — alternate circuit with validation details";
    const simulation = simulateMechanism(document, { duration: 0.5, fps: 10 });
    const bytes = createDetailedPdfReportBytes(document, simulation);
    const text = new TextDecoder().decode(bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("Kinematic response");
    expect(text).toContain("Joint table");
    expect(text).toContain("Link table");
    expect(text).toContain("Page 1 of 5");
    expect(text).toContain("Rendered pose at 0.00 s");
    expect(text).not.toContain("? kinematic report");
    expect((text.match(/\/Type \/Page\b/g) ?? []).length).toBe(5);
    const startXref = /startxref\n(\d+)\n%%EOF/.exec(text);
    expect(startXref?.[1]).toBeDefined();
    expect(text.slice(Number(startXref?.[1]), Number(startXref?.[1]) + 4)).toBe("xref");
  });
});
