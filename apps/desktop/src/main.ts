import { promises as fs } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  net,
  protocol,
  type IpcMainInvokeEvent,
  session,
} from "electron";

import {
  DESKTOP_IPC,
  type ExportFileRequest,
  type OpenProjectResult,
  type SaveProjectRequest,
} from "./api";
import {
  decodeExportContent,
  getExportFileSpec,
  MAX_EXPORT_BYTES,
  MAX_PROJECT_BYTES,
  PROJECT_FILE_SPEC,
  sanitizeSuggestedName,
  utf8Size,
} from "./file-policy";

const DEVELOPMENT_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const APP_SCHEME = "linkagelab";
const APP_HOST = "app";
const isSmokeTest = process.env.LINKAGELAB_SMOKE_TEST === "1";

let mainWindow: BrowserWindow | null = null;
let rendererRoot = "";
let developmentOrigin: string | null = null;

function developmentRendererUrl(): string | null {
  if (app.isPackaged) {
    return null;
  }

  const candidate = process.env.LINKAGELAB_RENDERER_URL;
  if (!candidate) {
    return null;
  }

  const parsed = new URL(candidate);
  if (parsed.protocol !== "http:" || !DEVELOPMENT_HOSTS.has(parsed.hostname)) {
    throw new Error("LINKAGELAB_RENDERER_URL must use HTTP on a loopback host.");
  }

  parsed.username = "";
  parsed.password = "";
  parsed.hash = "";
  developmentOrigin = parsed.origin;
  return parsed.toString();
}

function isPathInside(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function productionAssetPath(candidate: string): string | null {
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol !== `${APP_SCHEME}:` ||
      parsed.hostname !== APP_HOST ||
      parsed.username !== "" ||
      parsed.password !== "" ||
      parsed.port !== ""
    ) {
      return null;
    }

    const requestPath = decodeURIComponent(parsed.pathname === "/" ? "/index.html" : parsed.pathname);
    if (requestPath.includes("\0")) {
      return null;
    }

    const resolvedPath = path.resolve(rendererRoot, `.${requestPath}`);
    return isPathInside(rendererRoot, resolvedPath) ? resolvedPath : null;
  } catch {
    return null;
  }
}

function isTrustedRendererUrl(candidate: string): boolean {
  try {
    const parsed = new URL(candidate);
    if (developmentOrigin) {
      return parsed.origin === developmentOrigin;
    }

    return productionAssetPath(candidate) !== null;
  } catch {
    return false;
  }
}

function assertTrustedSender(event: IpcMainInvokeEvent): BrowserWindow {
  const owner = mainWindow;
  const senderFrame = event.senderFrame;
  if (
    !owner ||
    owner.isDestroyed() ||
    event.sender !== owner.webContents ||
    !senderFrame ||
    senderFrame !== event.sender.mainFrame ||
    !isTrustedRendererUrl(senderFrame.url)
  ) {
    throw new Error("Rejected desktop request from an untrusted renderer.");
  }

  return owner;
}

function isSaveProjectRequest(value: unknown): value is SaveProjectRequest {
  if (!value || typeof value !== "object") {
    return false;
  }

  const request = value as Partial<SaveProjectRequest>;
  return typeof request.content === "string" && typeof request.suggestedName === "string";
}

function isExportFileRequest(value: unknown): value is ExportFileRequest {
  if (!isSaveProjectRequest(value)) {
    return false;
  }

  return typeof (value as Partial<ExportFileRequest>).mimeType === "string";
}

async function writeSelectedFile(
  owner: BrowserWindow,
  defaultPath: string,
  filters: Electron.FileFilter[],
  data: string | Buffer,
): Promise<boolean> {
  const result = await dialog.showSaveDialog(owner, {
    title: "Save from LinkageLab",
    defaultPath,
    filters,
    properties: ["createDirectory", "showOverwriteConfirmation"],
  });
  if (result.canceled || !result.filePath) {
    return false;
  }

  const temporaryPath = path.join(
    path.dirname(result.filePath),
    `.${path.basename(result.filePath)}.${process.pid}.${randomUUID()}.tmp`,
  );
  let temporaryExists = false;
  try {
    const handle = await fs.open(temporaryPath, "wx", 0o600);
    temporaryExists = true;
    try {
      await handle.writeFile(data);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await fs.rename(temporaryPath, result.filePath);
    temporaryExists = false;
    return true;
  } finally {
    if (temporaryExists) {
      await fs.unlink(temporaryPath).catch(() => undefined);
    }
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(DESKTOP_IPC.openProject, async (event): Promise<OpenProjectResult | null> => {
    const owner = assertTrustedSender(event);
    const result = await dialog.showOpenDialog(owner, {
      title: "Open LinkageLab project",
      filters: [
        { name: PROJECT_FILE_SPEC.label, extensions: [...PROJECT_FILE_SPEC.extensions] },
      ],
      properties: ["openFile"],
    });
    const filePath = result.filePaths[0];
    if (result.canceled || !filePath) {
      return null;
    }

    const stat = await fs.stat(filePath);
    if (!stat.isFile() || stat.size > MAX_PROJECT_BYTES) {
      throw new Error("The selected project is not a readable file or is larger than 20 MiB.");
    }

    const content = await fs.readFile(filePath, "utf8");
    return { name: path.basename(filePath), content };
  });

  ipcMain.handle(DESKTOP_IPC.saveProject, async (event, value: unknown): Promise<boolean> => {
    const owner = assertTrustedSender(event);
    if (!isSaveProjectRequest(value) || utf8Size(value.content) > MAX_PROJECT_BYTES) {
      throw new Error("Invalid project save request.");
    }

    const suggestedName = sanitizeSuggestedName(
      value.suggestedName,
      "linkagelab-project.json",
      PROJECT_FILE_SPEC.extensions,
    );
    return writeSelectedFile(
      owner,
      suggestedName,
      [{ name: PROJECT_FILE_SPEC.label, extensions: [...PROJECT_FILE_SPEC.extensions] }],
      value.content,
    );
  });

  ipcMain.handle(DESKTOP_IPC.exportFile, async (event, value: unknown): Promise<boolean> => {
    const owner = assertTrustedSender(event);
    if (!isExportFileRequest(value)) {
      throw new Error("Invalid export request.");
    }

    const spec = getExportFileSpec(value.mimeType);
    const decoded = decodeExportContent(value.content, value.mimeType);
    if (!spec || !decoded || decoded.byteLength > MAX_EXPORT_BYTES) {
      throw new Error("Unsupported export format or export larger than 100 MiB.");
    }

    const suggestedName = sanitizeSuggestedName(
      value.suggestedName,
      `linkagelab-export.${spec.extensions[0] ?? "txt"}`,
      spec.extensions,
    );
    return writeSelectedFile(
      owner,
      suggestedName,
      [{ name: spec.label, extensions: [...spec.extensions] }],
      decoded,
    );
  });
}

function installSessionPolicy(): void {
  const allowedConnectSources = developmentOrigin
    ? `'self' ${developmentOrigin} ${developmentOrigin.replace("http:", "ws:")}`
    : "'self'";
  const contentSecurityPolicy = [
    "default-src 'self'",
    "base-uri 'self'",
    `connect-src ${allowedConnectSources}`,
    "font-src 'self' data:",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "frame-src 'none'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "object-src 'none'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "worker-src 'self' blob:",
  ].join("; ");

  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(false);
  });
  session.defaultSession.setDevicePermissionHandler(() => false);
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [contentSecurityPolicy],
        "Cross-Origin-Embedder-Policy": ["require-corp"],
        "Cross-Origin-Opener-Policy": ["same-origin"],
        "Cross-Origin-Resource-Policy": ["same-origin"],
        "Permissions-Policy": [
          "camera=(), display-capture=(), geolocation=(), microphone=(), payment=(), usb=()",
        ],
        "X-Content-Type-Options": ["nosniff"],
      },
    });
  });
}

function installProductionProtocol(): void {
  protocol.handle(APP_SCHEME, (request) => {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    const assetPath = productionAssetPath(request.url);
    if (!assetPath) {
      return new Response("Not found", {
        status: 404,
        headers: { "content-type": "text/plain; charset=utf-8" },
      });
    }

    return net.fetch(pathToFileURL(assetPath).toString(), { method: request.method });
  });
}

function createMainWindow(rendererUrl: string): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 680,
    backgroundColor: "#f4f1ea",
    show: false,
    title: "LinkageLab",
    webPreferences: {
      allowRunningInsecureContent: false,
      contextIsolation: true,
      devTools: developmentOrigin !== null,
      navigateOnDragDrop: false,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      preload: path.join(__dirname, "preload.cjs"),
      safeDialogs: true,
      sandbox: true,
      spellcheck: false,
      webSecurity: true,
      webviewTag: false,
    },
  });

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (!isTrustedRendererUrl(url)) {
      console.warn("Blocked a renderer request to open an external URL.");
    }
    return { action: "deny" };
  });
  window.webContents.on("will-attach-webview", (event) => {
    event.preventDefault();
  });
  window.webContents.on("will-navigate", (event, url) => {
    if (isTrustedRendererUrl(url)) {
      return;
    }

    event.preventDefault();
  });
  window.webContents.on("will-redirect", (event, url) => {
    if (!isTrustedRendererUrl(url)) {
      event.preventDefault();
    }
  });
  window.webContents.once("did-finish-load", () => {
    if (!isSmokeTest) {
      return;
    }

    const probe = `new Promise((resolve) => {
      const deadline = Date.now() + 5000;
      const inspect = () => {
        const bridge = window.linkageLabDesktop;
        const root = document.getElementById("root");
        const bridgeReady = Boolean(
          bridge &&
          typeof bridge.openProject === "function" &&
          typeof bridge.saveProject === "function" &&
          typeof bridge.exportFile === "function"
        );
        if (bridgeReady && root && root.childElementCount > 0) {
          resolve(true);
        } else if (Date.now() >= deadline) {
          resolve(false);
        } else {
          setTimeout(inspect, 50);
        }
      };
      inspect();
    })`;
    void window.webContents.executeJavaScript(probe, true).then((ready: unknown) => {
      if (ready === true) {
        console.log("LINKAGELAB_ELECTRON_SMOKE_OK");
        app.exit(0);
      } else {
        console.error("Renderer or desktop preload API did not become ready.");
        app.exit(1);
      }
    }).catch((error: unknown) => {
      console.error("Unable to probe the renderer during the smoke test.", error);
      app.exit(1);
    });
  });
  window.webContents.on("did-fail-load", (_event, errorCode, errorDescription, _url, isMainFrame) => {
    if (!isMainFrame) {
      return;
    }
    console.error(`Renderer failed to load (${errorCode}): ${errorDescription}`);
    if (isSmokeTest) {
      app.exit(1);
    }
  });
  window.once("ready-to-show", () => {
    if (!isSmokeTest) {
      window.show();
    }
  });
  window.on("closed", () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
  });

  void window.loadURL(rendererUrl);
  return window;
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_SCHEME,
    privileges: {
      codeCache: true,
      corsEnabled: true,
      secure: true,
      standard: true,
      stream: true,
      supportFetchAPI: true,
    },
  },
]);

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) {
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  void app.whenReady().then(() => {
    const developmentUrl = developmentRendererUrl();
    rendererRoot = app.isPackaged
      ? path.join(process.resourcesPath, "web")
      : path.resolve(__dirname, "../../web/dist");
    const rendererUrl = developmentUrl ?? `${APP_SCHEME}://${APP_HOST}/index.html`;

    installSessionPolicy();
    installProductionProtocol();
    registerIpcHandlers();
    mainWindow = createMainWindow(rendererUrl);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createMainWindow(rendererUrl);
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
