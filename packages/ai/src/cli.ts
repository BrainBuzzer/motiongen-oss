#!/usr/bin/env node
import { randomBytes } from "node:crypto";
import { validateMechanism } from "@linkagelab/kinematics";
import { analyzeProject } from "./analysis.js";
import { startProjectBridge } from "./bridge.js";
import { serveMcp } from "./mcp.js";
import { ProjectStore, createSerialArm, projectSummary } from "./project.js";

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

function required(args: string[], name: string): string {
  const value = option(args, name);
  if (!value) throw new Error(`Missing --${name}.`);
  return value;
}

function numbers(value: string | undefined, name: string): number[] | undefined {
  if (value === undefined) return undefined;
  const result = value.split(",").map((item) => Number(item.trim()));
  if (result.some((item) => !Number.isFinite(item))) throw new Error(`--${name} must be a comma-separated list of numbers.`);
  return result;
}

function numberOption(args: string[], name: string): number | undefined {
  const value = option(args, name);
  if (value === undefined) return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) throw new Error(`--${name} must be a number.`);
  return parsed;
}

function print(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function help(): void {
  process.stdout.write(`LinkageLab AI CLI\n\nUsage:\n  linkagelab create-serial-arm --project FILE --name NAME --units cm --link-lengths 20,15,10 [--angles 0,30,-20] [--rpm 2,-3,4]\n  linkagelab inspect --project FILE\n  linkagelab validate --project FILE\n  linkagelab analyze --project FILE [--duration 6] [--fps 30] [--joint tool] [--samples]\n  linkagelab bridge --project FILE [--port 4317] [--token TOKEN]\n  linkagelab mcp [--project FILE]\n\nThe bridge only binds to loopback. Open the local editor with ?aiBridgePort=PORT&aiBridgeToken=TOKEN to synchronize the running document.\n`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0] ?? "help";
  if (command === "help" || command === "--help" || command === "-h") { help(); return; }
  const project = option(args, "project");
  if (command === "mcp") { serveMcp(project); return; }
  if (!project) throw new Error("Missing --project.");
  const store = new ProjectStore(project);

  if (command === "create-serial-arm") {
    const units = option(args, "units") ?? "mm";
    if (units !== "mm" && units !== "cm" && units !== "in") throw new Error("--units must be mm, cm, or in.");
    const document = createSerialArm({
      name: required(args, "name"),
      ...(option(args, "description") ? { description: option(args, "description")! } : {}),
      units,
      linkLengths: numbers(required(args, "link-lengths"), "link-lengths")!,
      ...(numbers(option(args, "angles"), "angles") ? { initialJointAnglesDeg: numbers(option(args, "angles"), "angles")! } : {}),
      ...(numbers(option(args, "rpm"), "rpm") ? { servoSpeedsRpm: numbers(option(args, "rpm"), "rpm")! } : {}),
    });
    const stored = await store.write(document);
    print({ path: stored.path, revision: stored.revision, summary: projectSummary(stored.document) });
    return;
  }
  if (command === "inspect") {
    const stored = await store.read();
    print({ path: stored.path, revision: stored.revision, summary: projectSummary(stored.document), document: stored.document });
    return;
  }
  if (command === "validate") {
    const stored = await store.read();
    print({ path: stored.path, revision: stored.revision, diagnostics: validateMechanism(stored.document), summary: projectSummary(stored.document) });
    return;
  }
  if (command === "analyze") {
    const stored = await store.read();
    const joint = option(args, "joint");
    const link = option(args, "link");
    print(analyzeProject(stored.document, {
      ...(numberOption(args, "duration") !== undefined ? { duration: numberOption(args, "duration")! } : {}),
      ...(numberOption(args, "fps") !== undefined ? { fps: numberOption(args, "fps")! } : {}),
      ...(joint ? { jointIds: [joint] } : {}),
      ...(link ? { linkIds: [link] } : {}),
      includeSamples: args.includes("--samples"),
    }));
    return;
  }
  if (command === "bridge") {
    const token = option(args, "token") ?? randomBytes(24).toString("hex");
    const port = numberOption(args, "port") ?? 4317;
    await startProjectBridge(store, { port, token });
    console.error(`LinkageLab AI bridge listening on http://127.0.0.1:${port}`);
    console.error(`Open the local editor with ?aiBridgePort=${port}&aiBridgeToken=${token}`);
    return;
  }
  throw new Error(`Unknown command ${command}. Run linkagelab help.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
