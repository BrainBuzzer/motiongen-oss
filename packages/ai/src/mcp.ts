import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import * as z from "zod/v4";
import { parseProject, validateMechanism } from "@linkagelab/kinematics";
import { analyzeProject, type AnalysisOptions } from "./analysis.js";
import {
  ProjectStore,
  applyProjectOperations,
  createSerialArm,
  projectSummary,
  type ProjectOperation,
} from "./project.js";

const unitSchema = z.enum(["mm", "cm", "in"]);
const pointSchema = z.object({ x: z.number(), y: z.number() });
const sliderSchema = z.object({ origin: pointSchema, axis: pointSchema, min: z.number().optional(), max: z.number().optional() });
const jointSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  position: pointSchema,
  kind: z.enum(["revolute", "prismatic"]),
  grounded: z.boolean(),
  slider: sliderSchema.optional(),
});
const linkSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  jointIds: z.array(z.string()).min(2),
  kind: z.enum(["rigid", "linear"]),
  color: z.string(),
  thickness: z.number().positive(),
  grounded: z.boolean().optional(),
  hidden: z.boolean().optional(),
  trace: z.number().optional(),
  plane: z.number().optional(),
});
const keyframeSchema = z.object({ time: z.number().nonnegative(), value: z.number(), interpolation: z.enum(["hold", "linear"]) });
const profileSchema = z.object({ duration: z.number().positive(), loop: z.boolean(), keyframes: z.array(keyframeSchema) });
const rotarySchema = z.object({
  id: z.string().min(1), name: z.string(), type: z.literal("rotary"), pivotJointId: z.string(), drivenJointId: z.string(),
  rpm: z.number(), phaseDeg: z.number(), profile: profileSchema.optional(),
});
const linearSchema = z.object({
  id: z.string().min(1), name: z.string(), type: z.literal("linear"), jointAId: z.string(), jointBId: z.string(),
  speed: z.number(), minLength: z.number().nonnegative(), maxLength: z.number().nonnegative(), phase: z.number(), profile: profileSchema.optional(),
});
const actuatorSchema = z.discriminatedUnion("type", [rotarySchema, linearSchema]);
const operationSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("set_metadata"), name: z.string().optional(), description: z.string().optional() }),
  z.object({ type: z.literal("upsert_joint"), joint: jointSchema }),
  z.object({ type: z.literal("upsert_link"), link: linkSchema }),
  z.object({ type: z.literal("upsert_actuator"), actuator: actuatorSchema }),
  z.object({ type: z.literal("remove_joint"), id: z.string() }),
  z.object({ type: z.literal("remove_link"), id: z.string() }),
  z.object({ type: z.literal("remove_actuator"), id: z.string() }),
  z.object({ type: z.literal("set_trace_joints"), jointIds: z.array(z.string()) }),
]);

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

function projectPath(explicit: string | undefined, defaultProject: string | undefined): string {
  const path = explicit ?? defaultProject;
  if (!path) throw new Error("Pass path or configure the MCP server with --project <file>.");
  return path;
}

export function createMcpServer(defaultProject?: string): McpServer {
  const server = new McpServer(
    { name: "linkagelab", version: "0.1.0" },
    { instructions: "Inspect the current project before edits. After every material edit, validate and analyze it. Surface assumptions and do not describe a planar kinematic result as proof of physical safety, servo torque capacity, collision clearance, or 3D feasibility." },
  );

  server.registerTool("linkagelab_get_project", {
    title: "Get LinkageLab project",
    description: "Read the exact current mechanism document and a concise entity summary before planning edits.",
    inputSchema: z.object({ path: z.string().optional() }),
    annotations: { readOnlyHint: true },
  }, async ({ path }) => {
    const stored = await new ProjectStore(projectPath(path, defaultProject)).read();
    return result({ ...stored, summary: projectSummary(stored.document) });
  });

  server.registerTool("linkagelab_create_serial_arm", {
    title: "Create planar serial robot arm",
    description: "Create a complete planar serial arm project. Requires one explicit length per servo/link; do not invent missing dimensions without telling the user.",
    inputSchema: z.object({
      path: z.string().optional(),
      name: z.string().min(1),
      description: z.string().optional(),
      units: unitSchema.default("mm"),
      linkLengths: z.array(z.number().positive()).min(1).max(16),
      initialJointAnglesDeg: z.array(z.number()).optional(),
      servoSpeedsRpm: z.array(z.number()).optional(),
    }),
    annotations: { destructiveHint: true },
  }, async ({ path, name, description, units, linkLengths, initialJointAnglesDeg, servoSpeedsRpm }) => {
    const stored = await new ProjectStore(projectPath(path, defaultProject)).write(createSerialArm({
      name,
      units,
      linkLengths,
      ...(description !== undefined ? { description } : {}),
      ...(initialJointAnglesDeg !== undefined ? { initialJointAnglesDeg } : {}),
      ...(servoSpeedsRpm !== undefined ? { servoSpeedsRpm } : {}),
    }));
    return result({ path: stored.path, revision: stored.revision, summary: projectSummary(stored.document) });
  });

  server.registerTool("linkagelab_apply_operations", {
    title: "Apply LinkageLab operations",
    description: "Atomically upsert/remove core joints, links, and actuators or update metadata/traces. The final project is rejected if it has dangling or structurally invalid references.",
    inputSchema: z.object({ path: z.string().optional(), expectedRevision: z.string().optional(), operations: z.array(operationSchema).min(1) }),
    annotations: { destructiveHint: true },
  }, async ({ path, expectedRevision, operations }) => {
    const store = new ProjectStore(projectPath(path, defaultProject));
    const current = await store.read();
    if (expectedRevision && expectedRevision !== current.revision) throw new Error(`Project revision changed from ${expectedRevision} to ${current.revision}; inspect it again before editing.`);
    const stored = await store.write(applyProjectOperations(current.document, operations as ProjectOperation[]));
    return result({ path: stored.path, revision: stored.revision, summary: projectSummary(stored.document) });
  });

  server.registerTool("linkagelab_replace_project", {
    title: "Replace LinkageLab project",
    description: "Replace the complete native project document after inspecting the current project. Prefer atomic operations for small edits.",
    inputSchema: z.object({ path: z.string().optional(), expectedRevision: z.string().optional(), document: z.unknown() }),
    annotations: { destructiveHint: true },
  }, async ({ path, expectedRevision, document }) => {
    const store = new ProjectStore(projectPath(path, defaultProject));
    if (expectedRevision) {
      const current = await store.read();
      if (expectedRevision !== current.revision) throw new Error(`Project revision changed from ${expectedRevision} to ${current.revision}; inspect it again before editing.`);
    }
    const parsed = parseProject(JSON.stringify(document));
    const stored = await store.write(parsed);
    return result({ path: stored.path, revision: stored.revision, summary: projectSummary(stored.document) });
  });

  server.registerTool("linkagelab_validate_project", {
    title: "Validate LinkageLab project",
    description: "Return structural diagnostics and the exact entity summary without running a simulation.",
    inputSchema: z.object({ path: z.string().optional() }),
    annotations: { readOnlyHint: true },
  }, async ({ path }) => {
    const stored = await new ProjectStore(projectPath(path, defaultProject)).read();
    return result({ path: stored.path, revision: stored.revision, diagnostics: validateMechanism(stored.document), summary: projectSummary(stored.document) });
  });

  server.registerTool("linkagelab_analyze_project", {
    title: "Simulate and analyze LinkageLab project",
    description: "Run the deterministic solver and return convergence, residual, mobility, joint/link extrema, sampled positions, and concrete caveats for review.",
    inputSchema: z.object({
      path: z.string().optional(), duration: z.number().positive().max(120).optional(), fps: z.number().min(1).max(240).optional(),
      tolerance: z.number().positive().optional(), maxIterations: z.number().int().positive().max(2000).optional(),
      jointIds: z.array(z.string()).optional(), linkIds: z.array(z.string()).optional(), includeSamples: z.boolean().optional(), sampleStride: z.number().int().positive().optional(),
    }),
    annotations: { readOnlyHint: true },
  }, async ({ path, duration, fps, tolerance, maxIterations, jointIds, linkIds, includeSamples, sampleStride }) => {
    const stored = await new ProjectStore(projectPath(path, defaultProject)).read();
    const options: AnalysisOptions = {
      ...(duration !== undefined ? { duration } : {}),
      ...(fps !== undefined ? { fps } : {}),
      ...(tolerance !== undefined ? { tolerance } : {}),
      ...(maxIterations !== undefined ? { maxIterations } : {}),
      ...(jointIds !== undefined ? { jointIds } : {}),
      ...(linkIds !== undefined ? { linkIds } : {}),
      ...(includeSamples !== undefined ? { includeSamples } : {}),
      ...(sampleStride !== undefined ? { sampleStride } : {}),
    };
    return result({ path: stored.path, revision: stored.revision, analysis: analyzeProject(stored.document, options) });
  });

  return server;
}

export function serveMcp(defaultProject?: string): void {
  void serveStdio(() => createMcpServer(defaultProject));
  console.error("LinkageLab MCP server running on stdio.");
}
