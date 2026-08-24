# Troubleshooting

Start with the exact command output and the first error, not the cascade that follows it. Run commands from the repository root unless a section says otherwise.

## Installation and workspace

### `pnpm` is missing or the version is wrong

```bash
node --version
corepack enable
corepack prepare pnpm@10.33.0 --activate
pnpm --version
```

Use Node 22+. Delete neither lockfiles nor user projects to solve a package-manager mismatch.

### Install reports an Electron download failure

The desktop development dependency downloads a platform binary during installation. Check proxy/certificate settings and retry `pnpm install`. The built application can run offline; installation from the public registry cannot unless dependencies are already mirrored/cached.

### Workspace package cannot be found

Run `pnpm install` at the root and confirm `pnpm-workspace.yaml` includes `apps/*` and `packages/*`. Do not install independently inside an app with npm.

### Stale types or build output

```bash
pnpm typecheck
pnpm build
```

If only one package was rebuilt after a shared type change, rebuild all consumers. Avoid manually editing generated `dist` files.

## Web development

### Port 5173 is busy

Stop the earlier Vite/Electron process or run the web workspace with an explicit alternative port. The desktop dev command expects its configured loopback renderer URL, so update both sides rather than pointing Electron to an arbitrary remote host.

### Blank page or module error

Open developer tools, inspect the first failed JavaScript request, and run:

```bash
pnpm --filter @linkagelab/web typecheck
pnpm --filter @linkagelab/web build
```

Confirm the browser is loading the printed dev URL rather than an old Docker/proxy deployment.

### Autosave did not restore

Autosave uses origin-local browser storage. It can be unavailable in private mode, cleared by browser policy, tied to a different hostname/port, or exceed quota. It is a convenience, not a backup. Reopen the last downloaded `.linkage.json` project.

## Docker

### Port 8080 is already allocated

Choose a different host port:

```bash
LINKAGELAB_PORT=8081 docker compose up --build
```

Open `http://localhost:8081`. The container still listens internally on 8080.

### Container is unhealthy

```bash
docker compose ps
docker compose logs
curl --fail http://localhost:8080/healthz
```

The health endpoint should return `ok`. A read-only filesystem, dropped capabilities, and `no-new-privileges` are intentional; do not weaken them merely to make a static server write cache files.

### Browser refresh gives 404

Use the checked-in Nginx configuration, whose fallback serves `index.html` for client-side routes. Confirm a reverse proxy has not replaced that behavior.

### Old application remains after rebuild

Check which container/image is published, rebuild, and hard-refresh the browser. Static hashed assets may be cached for a year while `index.html` is not; both policies must work together.

## Electron

### Desktop window never appears

First run `pnpm dev` and confirm the renderer loads. Then run `pnpm dev:desktop` from the root. The Electron host accepts only an HTTP loopback development URL; this is an intentional security restriction.

### Packaged window is blank

Run:

```bash
pnpm --filter @linkagelab/desktop prepare:renderer
pnpm build:desktop
```

The production host loads bundled `apps/web/dist` assets through the confined `linkagelab://app/` protocol. Inspect the protocol handler, asset base paths, and CSP errors. Do not enable Node integration or broad remote navigation as a workaround.

### Open/save dialog rejects a file

Desktop project input is capped at 20 MiB; export is capped at 100 MiB and MIME types are allowlisted. Use a supported extension, choose a writable directory, and inspect whether another program or sync service locks the target. These limits protect the renderer/native boundary.

### Packaging is unsigned

Local `electron-builder` output is not automatically code-signed or notarized. Do not disable Gatekeeper, SmartScreen, or antivirus globally. Use signed official release artifacts when they exist.

## Mechanism solving

### “Ground at least one joint”

Ground a joint or a ground link to establish a fixed frame. An ungrounded mechanism can translate/rotate as a rigid body and has no unique world pose.

### Motor mounted on a moving joint

The current rotary target approximation is most robust about a grounded pivot. Ground the pivot or remodel the relative actuation. A warning is not proof the result is unusable, but it must be reviewed.

### Solver does not converge

1. Read validation diagnostics.
2. Check duplicate IDs, dangling joint references, coincident link endpoints, zero slider axes, impossible link lengths, and actuator bounds.
3. Pause at the first failing frame rather than inspecting only the end.
4. Check for dead-center/singular geometry or an overconstrained set of inputs.
5. Increase the iteration budget moderately and compare residual; do not simply hide failure with a very loose tolerance.

See [solver.md](solver.md) for settings and numerical limits.

### Mechanism jumps to another configuration

Circle/distance constraints can have multiple assembly branches. Smaller time steps and warm starts help but do not formally prevent circuit/branch changes. Avoid passing exactly through a singular pose and record the failing time/project for a regression issue.

### Velocity or acceleration spikes

Analysis differentiates sampled positions, which amplifies residual and low-FPS discretization. Tighten the position tolerance, increase FPS, and check convergence. Joint “acceleration” currently means rate of scalar speed, not full vector acceleration magnitude.

### Five-bar or multiple inputs fail

Confirm the number and phases of actuators match the mechanism's actual mobility. Multiple valid actuator records can still prescribe incompatible positions.

## Synthesis

### Three-position poses are degenerate

The chosen moving pivot must occupy three non-collinear points so its circumcenter exists. Move or rotate one pose, or change the coupler span.

### Path synthesis asks for more points

Draw at least six ordered points. Current synthesis treats the path as closed and resamples it; an open stroke will be closed automatically and may fit poorly.

### Path result is poor

Use a smooth, consistently ordered closed path and avoid a sharp closure discontinuity. Emphasize only important segments, reduce conflicting keep-out penalties, and compare several families/pages. A candidate can converge yet have poor path error or negative/insufficient clearance; obstacles are soft objectives. Six/eight-bar error is inherited from the fitted base path, so inspect the opened mechanism rather than trusting rank alone.

## Projects and import

### Unsupported schema version

LinkageLab rejects versions other than `1` rather than guessing. Keep the original file and use an explicit migration tool when one exists.

### MotionGen import loses features

The adapter maps major joints/links/actuators, slots/cylinders/measurements, first-path shapes, images, planes, traces, and units, and retains the parsed source in `extensions.preservedSource`. Converted semantics remain best-effort: native geometry/synthesis/profiles, multi-loop shapes, and view details can be approximated. Save as a new LinkageLab file, compare carefully, and never overwrite the source `.motiongen` file.

### Invalid project has no useful detail

Capture a redacted minimal file and the exact error. Do not post confidential mechanism geometry in a public issue. `parseProject` currently reports structural failures; schema hardening and per-field diagnostics are roadmap work.

## Export and 3D

### SVG/PDF looks schematic

Presentation/fabrication SVG remains schematic and omits images, construction graphs, traces, and full CAD/CAM semantics. The detailed PDF is a review report (vector pose, plots, tables, diagnostics), not a dimensioned engineering drawing.

### OBJ/STL is not manufacturing-ready

The exporter triangulates the first attached polygon (including polygon/slot holes) or a capsule derived from the first two link joints. Aggregate and per-part ZIP outputs omit physical-units metadata, materials, joint bores/hardware, multiple attached shapes and force/collision validation; attached shapes can misalign at non-rest poses. Validate in CAD/slicer software.

### Recording is unavailable

Canvas recording requires the active 3D WebGL view; Standard/Kinematic/Freeform/Hardware are not a recordable canvas. Tab recording requires `getDisplayMedia` and is denied by the shipped Docker/Electron display-capture policy. Use 3D **Record canvas**, or a browser deployment whose administrator explicitly permits tab capture.

### Animated GIF is slow or large

GIF creation reads Canvas pixels and quantizes a limited number of frames locally. Reduce simulation duration/FPS or export CSV/SVG for analysis. The encoder uses a small fixed palette and is not intended for photographic output.

### 3D preview fails

The preview uses Three.js/WebGL, not WebGPU. Update graphics drivers/browser, check WebGL availability, and use standard/kinematic view as a fallback. The kinematics solver continues to run on the CPU.

## No sign-in button or cloud project list

This is intentional. LinkageLab is standalone and has no authentication or hosted persistence. Save a project file locally and share/back it up through tools you control.
