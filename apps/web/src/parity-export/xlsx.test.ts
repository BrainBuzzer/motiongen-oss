import { describe, expect, it } from "vitest";
import { crankRockerExample, simulateMechanism } from "@linkagelab/kinematics";
import { createAnalysisSheets, createAnalysisXlsxBytes, createAnalysisXlsxJob, createXlsxWorkbook, spreadsheetColumnName } from "./xlsx";
import { readStoredZipEntries } from "./test-helpers";
import { createExportJobContext } from "./job";

describe("OOXML analysis export", () => {
  it("uses Excel column references", () => {
    expect(spreadsheetColumnName(0)).toBe("A");
    expect(spreadsheetColumnName(25)).toBe("Z");
    expect(spreadsheetColumnName(26)).toBe("AA");
    expect(spreadsheetColumnName(701)).toBe("ZZ");
  });

  it("packages joint and link graph numerical tables as a real XLSX", () => {
    const document = crankRockerExample();
    const simulation = simulateMechanism(document, { duration: 0.4, fps: 5 });
    const sheets = createAnalysisSheets(document, simulation);
    expect(sheets.map((sheet) => sheet.name)).toEqual(["Summary", "Joints", "Links", "Joint Graph Data", "Link Graph Data"]);
    expect(sheets[3]?.rows.length).toBe(1 + document.joints.length * simulation.samples.length);
    expect(sheets[4]?.rows.length).toBe(1 + document.links.length * simulation.samples.length);

    const entries = readStoredZipEntries(createAnalysisXlsxBytes(document, simulation));
    expect(entries.has("[Content_Types].xml")).toBe(true);
    expect(entries.has("xl/workbook.xml")).toBe(true);
    expect(entries.has("xl/styles.xml")).toBe(true);
    const workbook = new TextDecoder().decode(entries.get("xl/workbook.xml"));
    expect(workbook).toContain('name="Joint Graph Data"');
    const jointGraph = new TextDecoder().decode(entries.get("xl/worksheets/sheet4.xml"));
    expect(jointGraph).toContain("Speed (");
    expect(jointGraph).toContain('t="n"');
  });

  it("writes formula-looking user text as inert inline strings", () => {
    const entries = readStoredZipEntries(createXlsxWorkbook([{ name: "Unsafe/name", rows: [["Value"], ["=HYPERLINK(\"bad\")"]] }]));
    const workbook = new TextDecoder().decode(entries.get("xl/workbook.xml"));
    const sheet = new TextDecoder().decode(entries.get("xl/worksheets/sheet1.xml"));
    expect(workbook).toContain('name="Unsafe name"');
    expect(sheet).toContain('t="inlineStr"');
    expect(sheet).not.toContain("<f>");
  });

  it("honors cancellation between analysis entities", async () => {
    const document = crankRockerExample();
    const simulation = simulateMechanism(document, { duration: 0.2, fps: 5 });
    const controller = new AbortController();
    const context = createExportJobContext(controller.signal, (progress) => {
      if (progress.phase === "joint-data") controller.abort("test cancellation");
    });
    await expect(createAnalysisXlsxJob(document, simulation, context)).rejects.toMatchObject({ name: "AbortError" });
  });
});
