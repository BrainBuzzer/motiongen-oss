import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const desktopRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const releaseRoot = path.join(desktopRoot, "release");
const marker = "LINKAGELAB_ELECTRON_SMOKE_OK";

function packagedExecutable() {
  const architecture = process.arch === "arm64" ? "arm64" : "x64";
  const candidates = process.platform === "darwin"
    ? [
        path.join(releaseRoot, `mac-${architecture}`, "LinkageLab.app", "Contents", "MacOS", "LinkageLab"),
        path.join(releaseRoot, "mac", "LinkageLab.app", "Contents", "MacOS", "LinkageLab"),
      ]
    : process.platform === "win32"
      ? [
          path.join(releaseRoot, `win-${architecture}-unpacked`, "LinkageLab.exe"),
          path.join(releaseRoot, "win-unpacked", "LinkageLab.exe"),
        ]
      : [
          path.join(releaseRoot, `linux-${architecture}-unpacked`, "linkagelab"),
          path.join(releaseRoot, "linux-unpacked", "linkagelab"),
        ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

const executable = packagedExecutable();
if (!executable) {
  console.error(`No packaged LinkageLab executable was found under ${releaseRoot}.`);
  process.exit(1);
}

let output = "";
let settled = false;
const { LINKAGELAB_RENDERER_URL: _ignoredDevelopmentUrl, ...cleanEnvironment } = process.env;
const child = spawn(executable, [], {
  cwd: desktopRoot,
  env: {
    ...cleanEnvironment,
    LINKAGELAB_SMOKE_TEST: "1",
  },
  stdio: ["ignore", "pipe", "pipe"],
});

const timeout = setTimeout(() => {
  if (!settled) {
    child.kill("SIGTERM");
  }
}, 30_000);

for (const stream of [child.stdout, child.stderr]) {
  stream.setEncoding("utf8");
  stream.on("data", (chunk) => {
    output += chunk;
    process.stdout.write(chunk);
  });
}

child.on("error", (error) => {
  clearTimeout(timeout);
  console.error(error);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  settled = true;
  clearTimeout(timeout);
  if (code !== 0 || !output.includes(marker)) {
    console.error(`Electron smoke test failed (code=${String(code)}, signal=${String(signal)}).`);
    process.exitCode = 1;
  }
});
