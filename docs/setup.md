# Setup and development

This guide runs LinkageLab from source. For an appliance-like web deployment, use [Docker](docker.md); for the desktop host, also read [Electron](electron.md).

## Requirements

- Node.js 22 or newer
- pnpm 10.33 or newer
- Git for normal contribution workflows
- a current Chromium, Firefox, or Safari browser for the web editor

The project does not require Python, a database, Firebase, an identity provider, CUDA, or WebGPU. Core simulation is framework-independent TypeScript running on the CPU.

## Install

From the repository root:

```bash
corepack enable
pnpm install
```

`pnpm-lock.yaml` is authoritative. Do not replace it with npm or Yarn lockfiles.

## Run the web editor

```bash
pnpm dev
```

Vite prints the local URL. By default it is normally `http://localhost:5173`, but the printed address is the source of truth. Files are served only for development; use `pnpm build:web` or Docker for a production build.

## Run the desktop editor

```bash
pnpm dev:desktop
```

The command starts the renderer development server and launches Electron. Closing the desktop window should stop the app; if a child process remains after an abnormal exit, terminate it before starting another dev session so ports are not reused unexpectedly.

## Build and verify

```bash
pnpm typecheck
pnpm test
pnpm build
```

Or run all three in order:

```bash
pnpm check
```

Workspace-specific commands are useful while iterating:

```bash
pnpm --filter @linkagelab/kinematics test
pnpm --filter @linkagelab/web build
pnpm --filter @linkagelab/desktop build
pnpm --filter @linkagelab/ai build
```

The root build compiles every workspace that declares a `build` script. A successful TypeScript build alone is not a solver validation; keep the numerical tests green.

## Development layout

The pnpm workspace includes `apps/*` and `packages/*`:

- `@linkagelab/kinematics` owns the project types, validation, solver, simulation, analysis, synthesis, examples, and serialization.
- `@linkagelab/web` owns browser interaction and presentation.
- `@linkagelab/desktop` owns Electron lifecycle and desktop integration; it should not fork editor behavior.
- `@linkagelab/ai` owns headless project operations, the CLI/MCP adapters, and the opt-in loopback editor bridge.

When changing shared types, build/typecheck the full workspace because TypeScript project outputs can otherwise leave a consumer looking at stale declarations.

## Local data

No development account is created. Saving and opening use browser downloads/uploads or desktop file dialogs, depending on the shell. Browser storage, if used for transient preferences, is origin-local and is not a backup. Keep important `.json` projects in normal versioned or backed-up folders.

## Environment variables

Core operation needs none. Vite variables prefixed with `VITE_` are compiled into client JavaScript and must never contain secrets. If a reverse proxy sets a base path or port, treat that as deployment configuration rather than application authentication.

## Editor and test conventions

- Keep source files UTF-8 and formatting consistent with surrounding code.
- Do not add host-specific absolute paths.
- Numerical tests must set tolerances explicitly when the default is not part of the behavior under test.
- Synthesis tests must use a fixed seed.
- Avoid relying on network access in tests.

See [CONTRIBUTING.md](../CONTRIBUTING.md) for provenance and schema requirements.

## Updating dependencies

Review upstream release notes and licenses, then make the smallest dependency change possible:

```bash
pnpm update --interactive
pnpm check
```

Electron upgrades deserve a separate desktop smoke test. Do not add a dependency merely to reproduce a small utility already present in the platform or kinematics package.
