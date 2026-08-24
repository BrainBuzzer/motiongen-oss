import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { createMcpServer } from "./mcp.js";

describe("LinkageLab MCP server", () => {
  it("lists tools and creates, validates, and analyzes a project", async () => {
    const directory = await mkdtemp(join(tmpdir(), "linkagelab-mcp-"));
    const project = join(directory, "arm.linkage.json");
    const server = createMcpServer(project);
    const client = new Client({ name: "linkagelab-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    try {
      await Promise.all([client.connect(clientTransport), server.connect(serverTransport)]);
      const tools = await client.listTools();
      expect(tools.tools.map((tool) => tool.name)).toEqual(expect.arrayContaining([
        "linkagelab_get_project",
        "linkagelab_create_serial_arm",
        "linkagelab_apply_operations",
        "linkagelab_validate_project",
        "linkagelab_analyze_project",
      ]));

      const created = await client.callTool({
        name: "linkagelab_create_serial_arm",
        arguments: { name: "MCP arm", units: "cm", linkLengths: [20, 15, 10], servoSpeedsRpm: [2, -3, 4] },
      });
      expect(created.isError).not.toBe(true);

      const analyzed = await client.callTool({
        name: "linkagelab_analyze_project",
        arguments: { duration: 1, fps: 20, jointIds: ["tool"] },
      });
      expect(analyzed.isError).not.toBe(true);
      const text = analyzed.content.find((item) => item.type === "text");
      expect(text?.type === "text" ? text.text : "").toContain('"convergenceRatio": 1');
    } finally {
      await client.close();
      await server.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
});
