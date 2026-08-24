# Architecture

LinkageLab separates mathematical behavior from presentation and native hosting. The browser and Electron applications consume one TypeScript kinematics package, so a project has the same solver semantics in both shells.

```text
mechanism JSON / editor gestures
              │
              ▼
      @linkagelab/kinematics
 validate → solve → simulate → analyze
     │        │          │          │
 geometry  authoring  synthesis   export data
 graph     features    workers     and traces
              │                 │
              ▼                 ▼
       sampled positions  charts/XLSX/PDF/meshes
              │
      ┌───────┴────────┐
      ▼                ▼
  browser editor   Electron renderer
  (Docker/static)   (local native host)
```

## Packages and responsibilities

### `packages/kinematics`

This package owns the portable domain contract:

- `types.ts` — versioned mechanism, entity, actuation, solve, simulation, and analysis types;
- `validation.ts` — structural diagnostics and an approximate planar mobility estimate;
- `solver.ts` — constraint assembly, drive targets, fast projection, and damped least-squares fallback;
- `simulate.ts` — time sampling with prior-frame warm starts;
- `analysis.ts` — finite-difference joint/link kinematics and path length;
- `synthesis.ts` — exact three-pose and numerical 3–12-pose RR-dyad fitting plus the compact legacy four-bar path fit;
- `motion-candidates.ts` — deterministic, circuit-filtered RR-RR/RR-RP/PR-RR candidate generation, verification, warnings, diversity, and ranking;
- `topology-synthesis.ts` — weighted/obstacle-aware ranked RRRR/RRRP/RRPR/Watt/Stephenson/generic-eight-bar path synthesis and full-revolution verification;
- `geometry.ts` — compatibility geometry resolution;
- `geometry-advanced.ts` — 18-kind dependency graph, construction diagnostics, reachability/branch/toggle analysis, and graphical two/three-position synthesis;
- `transforms.ts` — selection-aware translation, scale, rotation, and reflection;
- `shapes.ts` — polygon union/difference/intersection and link attachment;
- `export.ts` — core SVG, OBJ, and STL generation;
- `io.ts` — JSON serialization/parsing and CSV export;
- `examples.ts` — original LinkageLab demonstration mechanisms; and
- `vector.ts` — side-effect-free 2D geometry primitives.

The package has no DOM, React, Canvas, Electron, storage, networking, or GPU dependency. Keep it usable in tests and future command-line or worker contexts.

### `apps/web`

The web workspace owns editor state, gestures, panels, rendering, charts, file import/download, and feedback. It calls public kinematics APIs rather than duplicating constraints or calculating a second “UI answer.” Its parity modules are deliberately isolated:

- `parity-authoring/` owns the namespaced authoring extension, slots/cylinders/dimensions, window/crossing selection, rigid group moves, image handles, context toolbars, and history-safe operations;
- `parity-views/` owns Freeform, generic Hardware, and interactive 3D assembly views alongside Standard/Kinematic metadata; and
- `parity-export/` owns cancellable XLSX, detailed PDF, per-part ZIP and MediaRecorder workflows.

`synthesis.worker.ts` moves ranked motion/path searches off the UI thread, returns progress/results, and is terminated for cancellation or replacement runs.

Frame simulation currently runs synchronously in the client process; expensive ranked synthesis runs in a Web Worker. If large playback models become disruptive, move frame batches to a second worker using the same package. WebGPU is intentionally absent: the current workloads are constraint-heavy and CPU-compatible. Any future GPU backend must be optional, deterministic, measured, and retain a tested CPU fallback.

### `apps/desktop`

The desktop workspace owns Electron lifecycle, native menus/dialogs, and narrowly scoped file IPC. It serves the same built renderer through the confined `linkagelab://app/` protocol and does not fork the solver or feature model. Native capabilities belong behind a typed preload bridge; the renderer never receives general Node.js or shell access.

### `packages/ai`

This package exposes deterministic project operations through a `linkagelab` CLI and local stdio MCP server. It reads and writes the same versioned project files as the editor and calls the public kinematics APIs for validation, simulation, and analysis. The AI harness supplies language understanding and planning; this package contains no model provider, prompt parser, API key, telemetry, or hosted dependency.

An optional token-authenticated HTTP bridge binds only to loopback. A local browser or Electron renderer opened with the bridge port/token polls the project file and writes user edits back with revision conflict detection. The file remains the source of truth, so the MCP process and bridge do not need to share memory or lifecycle.

### Docker

The container is a deployment wrapper around the built web assets. It is not an application tier. There is no server-side solver, database, authentication service, or user-data volume.

## State and data flow

1. A new example, blank document, native JSON, or clean-room MotionGen import is normalized into a `MechanismDocument` and authoring extension v1.
2. Editor operations return a whole cloned document, affected selection, warnings, and one undoable history entry. Core compatibility arrays and namespaced extension metadata are materialized together.
3. Validation reports structural errors, warnings, and information. Fatal errors prevent a meaningful solve.
4. `solvePosition(document, time, previous)` assembles current drive targets and constraints, using the preceding frame as a warm start when supplied.
5. `simulateMechanism` samples frames from `t = 0` through the requested duration at a rounded positive FPS.
6. Analysis derives scalar series from the sampled positions. Rendering, traces, CSV, XLSX, detailed PDF, and recording consume the same local state.
7. Synthesis workers receive serializable targets/options and return ranked, solver-verified documents; opening one is an ordinary document replacement with undo history.
8. Save serializes the mechanism, authoring/geometry extensions, presentation planes, and preserved import source—not cached simulation. A reopened project is re-solved locally.

This keeps native projects inspectable and prevents stale analysis from masquerading as authoritative results. Embedded images and a preserved third-party source object can make imported projects materially larger.

## Domain model

The top-level schema is described in [project-format.md](project-format.md). Its essential relationships are:

- a `Joint` has a stable ID, position, joint kind, and optional slider rail;
- a `Link` references two or more joint IDs;
- an `Actuator` references joints that define a rotary input or varying distance;
- a `LinkShape` references a link for presentation/fabrication intent;
- first-class slots/cylinders/measurements materialize solver-compatible core entities while richer width/body/lock/presentation fields live in `io.linkagelab.motiongen-authoring` v1;
- `extensions["io.linkagelab.geometry-advanced"]` v1 stores construction nodes whose IDs form a dependency graph, with migration from the early top-level `geometryAdvanced` shape;
- `plane` fields are preserved for interchange/presentation, while the current 3D assembly derives depth from visible-link order rather than consuming them;
- MotionGen provenance/source retention lives under `extensions.motiongen`, including a structured import report and inert `preservedSource` copy for audit/future migration;
- trace IDs select joints whose sampled positions are displayed; and
- view settings are presentation preferences, not solver constraints.

References are IDs rather than array indexes. Reordering arrays must not change the mechanism.

## Standalone and no-auth design

LinkageLab deliberately omits identity and tenancy. The core data path has no concept of user, organization, role, class, token, subscription, or remote project ID.

| Concern | LinkageLab boundary |
| --- | --- |
| Identity | None; the operator is the local user |
| Persistence | Explicit JSON file save/open; local browser/OS facilities |
| Compute | Local CPU in browser or Electron renderer |
| Sharing | Send a project file through a channel chosen by the user |
| Deployment | Static web files or local desktop assets |
| Telemetry | None required; do not add silently |
| Updates | Rebuild/redeploy web image or install a separately distributed desktop release |

An optional collaboration service could be a future adjacent project, but it must not become necessary for sketching, solving, analysis, synthesis, or export. Project files must remain portable without server-issued identifiers.

## Trust boundaries

### Project and import boundary

Project JSON, SVG, raster images, and future interchange formats are untrusted. Parsing belongs before rendering or solving. Validation should bound collection size, text length, dimensions, numeric magnitude, and recursion; reject `NaN`, infinities, dangling references, executable SVG, and unsupported schema versions.

The current schema parser validates core references and numeric positions but is not yet a hardened hostile-file sandbox. See [limitations](roadmap.md).

### Desktop native boundary

Only Electron's main process may reach unrestricted local files. IPC should use purpose-specific messages such as “choose project to open” and “save bytes to selected destination,” not arbitrary `readFile(path)` or `exec(command)` bridges.

### Supply-chain boundary

Research citations and related repositories are discovery material, not automatic dependencies. Every copied dependency needs compatible permission and provenance. See the [license audit](open-source-landscape.md).

## Rendering and coordinate conventions

The solver uses Cartesian coordinates with positive `x` to the right, positive `y` as the mathematical up direction, angles measured from positive `x`, and positive angles counter-clockwise. A screen renderer may invert `y` at the viewport transform; it must not write that inverted convention back into the document accidentally.

All numeric geometry is JavaScript `number` (IEEE-754 double precision). The declared unit (`mm`, `cm`, or `in`) labels document coordinates; conversion is an editor responsibility and must scale every dimensional field consistently.

The five view modes share solved positions. Standard/Kinematic use the SVG editor; Freeform carries custom outlines; Hardware renders brand-neutral project-relative perforated parts; 3D assembly uses Three.js/WebGL for depth-separated links, rods, spacers, washers and axes. Specialized slot/cylinder/dimension/image/geometry bodies are not reproduced in every preview. None adds collision/force constraints. WebGPU is not used.

## Performance strategy

The current constraint projector is small, transparent, and warm-started. Performance improvements should be measured in this order:

1. avoid redundant simulations and renders;
2. cache topology/rest constraints while geometry is unchanged;
3. move frame batches to a Web Worker (ranked synthesis is already worker-based);
4. cache/reuse verified synthesis samples and topology fixtures;
5. use analytical/dyadic solves for recognized topologies;
6. improve sparse numerical methods for general topology; and
7. consider optional WASM/SIMD or GPU acceleration only after profiling proves the need.

Faster non-convergent results are not an improvement. Track residual, convergence ratio, branch continuity, and deterministic output alongside frame time.

## Architectural invariants

- Web and desktop read the same schema and call the same solver.
- Core use does not require a network or identity.
- Rendering state never becomes an implicit physical constraint.
- Failed validation or solve is visible; it is not replaced by plausible-looking fabricated motion.
- Future schema versions are explicit and migrations are tested.
- Research inspiration is cited, while code and assets remain independently authored.
