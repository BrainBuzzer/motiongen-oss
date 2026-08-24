<p align="center">
  <img src="apps/desktop/build/icon.svg" width="104" alt="LinkageLab icon">
</p>

<h1 align="center">LinkageLab</h1>

<p align="center">
  Local-first planar mechanism design, simulation, synthesis, analysis, and AI-assisted authoring.
</p>

<p align="center">
  <a href="https://github.com/BrainBuzzer/motiongen-oss/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/BrainBuzzer/motiongen-oss/actions/workflows/ci.yml/badge.svg"></a>
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-0f9d91.svg"></a>
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-5b7cfa.svg">
  <img alt="Local first" src="https://img.shields.io/badge/local--first-no%20account-e8845b.svg">
</p>

LinkageLab is a standalone, open-source workbench for sketching, simulating, analyzing, synthesizing, and exporting planar linkage mechanisms. It ships as the same local-first application in two forms:

- a web application that runs from source or in Docker; and
- an Electron desktop application for macOS, Windows, and Linux development.

There is no account system, sign-in flow, cloud project store, tracking SDK, or required hosted service. Project files stay on the device unless the operator moves them elsewhere.

## Screenshots

| Mechanism editor | Kinematic analysis |
| --- | --- |
| ![LinkageLab mechanism editor showing a crank-rocker model](docs/screenshots/editor-overview.png) | ![LinkageLab kinematic analysis with displacement, speed, acceleration, and residual results](docs/screenshots/kinematic-analysis.png) |

![Interactive three-dimensional linkage assembly preview](docs/screenshots/assembly-3d.png)

> **Project independence.** LinkageLab is an original clean-room implementation. No MotionGen source code, artwork, documentation text, sample projects, or other proprietary assets are included. MotionGen is a third-party trademark of its respective owner; this project is not affiliated with, endorsed by, or sponsored by MotionGen, Mechanismic Inc., Stony Brook University, or SnappyXO. See [Clean-room and legal boundary](docs/clean-room.md).

## Current capability

The checked-in kinematics core implements:

- revolute and prismatic joints;
- rigid, variable-length, and slotted links; slider-in-slot joints; telescoping cylinders; joints-on-links; and distance/angle dimensions;
- grounded joints and rotary or linear actuation;
- constant and keyframed velocity profiles;
- iterative position solving with damped least-squares fallback, frame simulation, convergence diagnostics, and mobility estimation;
- joint displacement, vector velocity/acceleration and magnitudes, plus link angle/angular-rate analysis;
- graphical two/three-position synthesis and ranked 3–12-pose RR-RR/RR-RP/PR-RR motion candidates with circuit controls;
- worker-based ranked RRRR/RRRP/RRPR/Watt/Stephenson/generic-eight-bar path synthesis with segment weighting, soft obstacles, progress, cancellation, and paging;
- an 18-kind dependent construction graph with diagnostics, crossing/window multi-selection, rigid group transforms, image handles, context toolbars, and polygon shape booleans;
- versioned JSON, sanitized editable SVG import, plus reported/source-preserving best-effort MotionGen 1.x import;
- Standard, Kinematic, Freeform, generic Hardware, and interactive 3D assembly views;
- CSV/XLSX analysis, presentation/fabrication SVG, detailed PDF, GIF, OBJ/STL, per-part ZIP, and local WebM/MP4 recording; and
- crank-rocker, slider-crank, and five-bar examples.

The web and desktop shells expose this functional parity surface through one editor. The [36-guide parity matrix](docs/feature-parity.md) records every applicable guide as **Implemented** and the two authentication/classroom guides as deliberately **Out of scope**. Functional parity does not mean pixel/source/asset identity, official file equivalence, or MotionGen ML/training-data equivalence.

## AI-native authoring

LinkageLab includes a deterministic CLI, a local stdio MCP server, quantitative analysis tools, an authenticated running-editor bridge, and a reusable agent skill. Codex, Claude, or another MCP harness reasons about the user's request; LinkageLab remains responsible for exact project mutations and numerical evidence.

```bash
pnpm --filter @linkagelab/ai build

pnpm ai create-serial-arm \
  --project ./robot-arm.linkage.json \
  --name "Three-servo arm" \
  --units cm \
  --link-lengths 20,15,10 \
  --angles 0,35,-25

pnpm ai validate --project ./robot-arm.linkage.json
pnpm ai analyze --project ./robot-arm.linkage.json --joint tool
pnpm ai mcp --project ./robot-arm.linkage.json
```

AI edits can be synchronized into a running local editor through the token-authenticated loopback bridge. Read [AI-native authoring](docs/ai-native.md) for MCP configuration, supported tools, the agent skill, conflict protection, and the solver's physical boundaries.

## Quick start

Requirements:

- Node.js 22 or newer
- pnpm 10.33 or newer (Corepack is fine)

```bash
corepack enable
pnpm install
pnpm dev
```

Open the URL printed by Vite. To run the desktop shell instead:

```bash
pnpm dev:desktop
```

Build a macOS app, DMG, and ZIP locally with:

```bash
pnpm --filter @linkagelab/desktop package:mac
```

Artifacts are written to `apps/desktop/release`. Developer ID signing is supported; public macOS distribution still requires notarization and ticket stapling. See [Desktop application](docs/electron.md).

Useful repository-wide checks:

```bash
pnpm typecheck
pnpm test
pnpm build
pnpm check
```

See the [setup guide](docs/setup.md) for platform notes and the [contributor guide](CONTRIBUTING.md) before changing the solver or project schema.

## Docker

Build and run the production web application:

```bash
docker compose up --build
```

Then open `http://localhost:8080` (or the port supplied through `LINKAGELAB_PORT`). Stop it with `Ctrl+C`; add `-d` to run detached.

The image contains the static web build and does not add a database, identity provider, or application backend. See [Docker operation](docs/docker.md) for build, health-check, and reverse-proxy guidance.

## First mechanism

1. Start with **Crank-rocker** from the example library.
2. Press **Play** to simulate the rotary input.
3. Select the coupler point to inspect its trajectory and kinematic results.
4. Pause, move a joint or edit a link, and simulate again.
5. Save a LinkageLab JSON project or export the sampled motion as CSV.

For a from-scratch walkthrough, read the [user manual](docs/user-guide.md).

## Repository map

```text
apps/
  web/                 browser editor and production web build
  desktop/             Electron host for the web editor
packages/
  kinematics/          framework-independent TypeScript solver, analysis, IO, synthesis
  ai/                  CLI, MCP tools, project operations, and local editor bridge
skills/
  linkagelab-ai/       reusable prompt-to-mechanism agent workflow
docs/                   architecture, operation, research, parity, and reference material
```

The solver package does not depend on React, Electron, a DOM, a GPU, or a network. The browser UI uses ordinary 2D rendering; WebGPU is not required. The desktop application embeds the same built web assets rather than maintaining a second editor implementation.

## Documentation

- [Setup and development](docs/setup.md)
- [Docker operation](docs/docker.md)
- [Desktop application](docs/electron.md)
- [User manual](docs/user-guide.md)
- [Architecture](docs/architecture.md)
- [Project file format](docs/project-format.md)
- [AI-native authoring](docs/ai-native.md)
- [Solver and numerical model](docs/solver.md)
- [Feature parity](docs/feature-parity.md)
- [Research bibliography](docs/research.md)
- [Open-source landscape and license audit](docs/open-source-landscape.md)
- [Limitations and roadmap](docs/roadmap.md)
- [Troubleshooting](docs/troubleshooting.md)
- [Release verification](docs/verification.md)
- [Security policy](SECURITY.md)

## Scope and non-goals

LinkageLab is a kinematic design tool, not a rigid-body dynamics or finite-element solver. It does not currently model mass, force, friction, collision response, stress, backlash, compliance, manufacturing tolerances, or safety factors. Numerical convergence is not proof that a design is manufacturable or safe.

Authentication and hosted persistence are deliberate non-goals. Features that require a MotionGen account—classes, teachers, cloud projects, or managed libraries—will not be reproduced. A future optional server must remain separable from the standalone editor and may not become a prerequisite for local use.

## License

LinkageLab is released under the [MIT License](LICENSE). Research papers, linked datasets, and third-party repositories retain their own copyrights and licenses; a citation or hyperlink does not import their content or license into this repository.

Contributions are welcome—please read [CONTRIBUTING.md](CONTRIBUTING.md). Report exploitable vulnerabilities through GitHub's private vulnerability reporting flow described in [SECURITY.md](SECURITY.md).
