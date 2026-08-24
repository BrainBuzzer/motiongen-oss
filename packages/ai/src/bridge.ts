import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { parseProject } from "@linkagelab/kinematics";
import { ProjectStore } from "./project.js";

export interface BridgeOptions {
  port?: number;
  token: string;
  host?: string;
}

const MAX_PROJECT_BYTES = 20 * 1024 * 1024;

function allowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (origin === "null") return true;
  try {
    const url = new URL(origin);
    return url.protocol === "linkagelab:" || ((url.hostname === "127.0.0.1" || url.hostname === "localhost") && (url.protocol === "http:" || url.protocol === "https:"));
  } catch {
    return false;
  }
}

function setCors(request: IncomingMessage, response: ServerResponse): boolean {
  const origin = request.headers.origin;
  if (!allowedOrigin(origin)) return false;
  if (origin) response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Vary", "Origin");
  response.setHeader("Access-Control-Allow-Headers", "authorization, content-type, if-match");
  response.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
  return true;
}

function authorized(request: IncomingMessage, token: string): boolean {
  const supplied = request.headers.authorization?.replace(/^Bearer\s+/i, "") ?? "";
  const expectedBytes = Buffer.from(token);
  const suppliedBytes = Buffer.from(supplied);
  return expectedBytes.length === suppliedBytes.length && timingSafeEqual(expectedBytes, suppliedBytes);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const content = JSON.stringify(body);
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "content-length": Buffer.byteLength(content) });
  response.end(content);
}

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buffer.length;
    if (size > MAX_PROJECT_BYTES) throw new Error("Project payload exceeds 20 MiB.");
    chunks.push(buffer);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function startProjectBridge(store: ProjectStore, options: BridgeOptions): Promise<ReturnType<typeof createServer>> {
  if (options.token.length < 16) throw new Error("Bridge token must contain at least 16 characters.");
  const port = options.port ?? 4317;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Bridge port must be an integer between 1 and 65535.");
  const host = options.host ?? "127.0.0.1";
  if (host !== "127.0.0.1" && host !== "::1") throw new Error("The AI bridge may only bind to a loopback address.");

  const server = createServer(async (request, response) => {
    if (!setCors(request, response)) {
      sendJson(response, 403, { error: "Origin is not allowed." });
      return;
    }
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    if (!authorized(request, options.token)) {
      sendJson(response, 401, { error: "A valid bridge bearer token is required." });
      return;
    }

    const url = new URL(request.url ?? "/", `http://${host}:${port}`);
    try {
      if (request.method === "GET" && url.pathname === "/health") {
        const stored = await store.read();
        sendJson(response, 200, { ok: true, path: stored.path, revision: stored.revision });
        return;
      }
      if (request.method === "GET" && url.pathname === "/project") {
        const stored = await store.read();
        response.setHeader("ETag", `\"${stored.revision}\"`);
        sendJson(response, 200, stored);
        return;
      }
      if (request.method === "PUT" && url.pathname === "/project") {
        const current = await store.read();
        const expected = request.headers["if-match"]?.replaceAll("\"", "");
        if (expected && expected !== current.revision) {
          sendJson(response, 409, { error: "Project changed since the editor loaded it.", revision: current.revision });
          return;
        }
        const body = JSON.parse(await readBody(request)) as { document?: unknown };
        const document = parseProject(JSON.stringify(body.document));
        const stored = await store.write(document);
        response.setHeader("ETag", `\"${stored.revision}\"`);
        sendJson(response, 200, stored);
        return;
      }
      sendJson(response, 404, { error: "Not found." });
    } catch (error) {
      sendJson(response, 400, { error: error instanceof Error ? error.message : "Bridge request failed." });
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve();
    });
  });
  return server;
}
