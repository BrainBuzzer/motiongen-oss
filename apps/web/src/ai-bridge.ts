import { parseProject, type MechanismDocument } from "@linkagelab/kinematics";

export interface AiBridgeConfig {
  baseUrl: string;
  token: string;
}

export interface BridgedProject {
  path: string;
  revision: string;
  document: MechanismDocument;
}

export function readAiBridgeConfig(location: Location = window.location): AiBridgeConfig | null {
  const parameters = new URLSearchParams(location.search);
  const port = Number(parameters.get("aiBridgePort"));
  const token = parameters.get("aiBridgeToken") ?? "";
  if (!Number.isInteger(port) || port < 1 || port > 65535 || token.length < 16) return null;
  return { baseUrl: `http://127.0.0.1:${port}`, token };
}

function headers(config: AiBridgeConfig): HeadersInit {
  return { authorization: `Bearer ${config.token}` };
}

export async function readBridgedProject(config: AiBridgeConfig): Promise<BridgedProject> {
  const response = await fetch(`${config.baseUrl}/project`, { headers: headers(config), cache: "no-store" });
  const body = await response.json() as { path?: unknown; revision?: unknown; document?: unknown; error?: unknown };
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `AI bridge returned HTTP ${response.status}.`);
  if (typeof body.path !== "string" || typeof body.revision !== "string") throw new Error("AI bridge returned an invalid project envelope.");
  return { path: body.path, revision: body.revision, document: parseProject(JSON.stringify(body.document)) };
}

export async function writeBridgedProject(config: AiBridgeConfig, document: MechanismDocument, revision: string): Promise<BridgedProject> {
  const response = await fetch(`${config.baseUrl}/project`, {
    method: "PUT",
    headers: { ...headers(config), "content-type": "application/json", "if-match": revision },
    body: JSON.stringify({ document }),
  });
  const body = await response.json() as { path?: unknown; revision?: unknown; document?: unknown; error?: unknown };
  if (!response.ok) throw new Error(typeof body.error === "string" ? body.error : `AI bridge returned HTTP ${response.status}.`);
  if (typeof body.path !== "string" || typeof body.revision !== "string") throw new Error("AI bridge returned an invalid project envelope.");
  return { path: body.path, revision: body.revision, document: parseProject(JSON.stringify(body.document)) };
}
