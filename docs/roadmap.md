# Limitations and roadmap

LinkageLab 0.1 now covers the applicable public MotionGen workflows with a clean-room, local implementation. “Functional parity” does not mean source/UI/asset identity, numerical equivalence, official compatibility, or reuse of MotionGen's models/training data. The [36-guide matrix](feature-parity.md) is the per-workflow record.

## Current genuine limits

### Kinematics and analysis

- Planar position kinematics only: no forces/torque, mass/inertia, friction/contact, collision response, compliance, stress, backlash, tolerances, or safety factors.
- Projection plus dense damped refinement can fail or change branch near singular/dead-center poses; no adaptive interval search guarantees that a narrow failure between sampled frames is found.
- Mobility is an approximate lower-pair diagnostic, not a rigidity or actuator-independence proof.
- Joint analysis now exposes vector velocity/acceleration components plus speed and acceleration magnitude; finite-difference derivatives can still amplify solver/sample noise.
- Slot/cylinder body dimensions do not add collision constraints.

### Authoring and geometry

- Advanced construction nodes are versioned and participate in Inspector/context name/color/visibility/lock/duplicate/delete/order and dependency-source transforms; arbitrary dependent-result deformation remains intentionally derived from source nodes.
- Generic presentation ordering is meaningful for authoring/selection layers but does not turn the mechanism canvas into a general-purpose illustration compositor.
- Multi-select is wired to `M`; Alt on empty canvas remains the pan gesture while selection subtraction is available on direct objects.
- Common SVG geometry imports as sanitized editable polygons; unsupported SVG paint servers, text, masks, filters, animation, external resources, and arbitrary CSS are deliberately omitted.
- Only Standard/Kinematic is persisted in `view.viewMode`; Freeform/Hardware/3D is shell-local.

### Synthesis

- Motion mixed-dyad variants are approximate transformations of fitted RR dyads; ranking/convergence does not prove order-defect freedom, collision clearance, or transmission-angle quality.
- Path targets are ordered closed curves; there is no cyclic alignment, DTW, Chamfer, or exact open-path optimizer.
- Obstacles are soft clearance objectives, not hard collision constraints.
- Watt/Stephenson/generic-eight-bar results append passive dyads to a fitted four-bar; displayed path error/path is inherited from that base candidate rather than recomputed for a distinct appended coupler point.
- No MotionGen model, hosted KNN service, exact ML inference, proprietary training corpus, or guaranteed distributional equivalence is included. The cited 3M dataset is not bundled.

### Files, export, and recording

- MotionGen import preserves the source under `extensions.motiongen.preservedSource`, maps major entities, and records a structured import report; converted semantics remain best-effort and there is no `.motiongen` exporter.
- Advanced geometry and authoring state use versioned namespaces; the preserved third-party source/report intentionally follows the source-specific `extensions.motiongen` container rather than a LinkageLab behavioral contract.
- Browser parsing lacks comprehensive size/count/magnitude limits, and arbitrary unknown-field round-trip behavior lacks a dedicated regression test.
- XLSX/PDF/SVG/GIF/OBJ/STL/ZIP are validated artifacts, not manufacturing certification. Materials, loads, tolerances, and production clearances remain external responsibilities.
- Record canvas requires the active 3D WebGL view. Tab capture depends on browser permission and is denied by the shipped Docker/Electron `display-capture` policy.

### Distribution

- The signed macOS arm64 package passed strict code-sign and packaged smoke checks but is not notarized/stapled.
- Windows and Linux targets are configured but have not received native build/install/runtime smoke tests.
- Docker is a hardened static deployment; operators own TLS, proxy policy, image updates, monitoring, and project backups.

## Deliberate non-goals

- sign-in/out, accounts, passwords, subscriptions, roles, classes, teacher/student management, or required identity;
- mandatory cloud persistence, telemetry, hosted synthesis, or remote feature flags;
- copying MotionGen branding, source, assets, UI expression, documentation, samples, models, or data;
- physical-kit, manufacturing, or safety certification; and
- requiring WebGPU. The solver is CPU-based and 3D uses WebGL.

## Roadmap

### Numerical correctness

- Add full vector acceleration, singularity/order/transmission-angle diagnostics, actuator-independence checks, and adaptive failure localization.
- Benchmark original R/P, serial/parallel, Watt/Stephenson/eight-bar fixtures for residual, branch continuity, runtime, and determinism.
- Cache rest constraints and move large frame batches to a Worker.

### Finish editor semantics

- Version/name advanced-construction and import-provenance extensions.
- Bring advanced nodes into Inspector/context transform/delete/style/export.
- Make presentation hide/z-order effective on every layer and wire `M`.
- Add editable, sanitized SVG path conversion and explicit construction/boolean operand selection.

### Improve synthesis fidelity

- Re-measure final solver paths/clearance for every topology and add hard-clearance filtering.
- Add open/cyclic alignment and RMS/maximum/Chamfer/DTW comparisons.
- Optimize passive-dyad parameters and add branch/order/transmission-angle/collision objectives.
- Evaluate only clearly licensed optional datasets/models with model cards; core synthesis remains offline.

### Interchange, fabrication, and release

- Add bounded/fuzzed parsing, migrations, unknown-field tests, and a field-level import-loss report.
- Validate parts in multiple CAD/slicer tools and add explicit unit/material/tolerance metadata.
- Add 2D recording or label canvas capture as 3D-only.
- Notarize macOS and natively build/install/smoke Windows NSIS/ZIP and Linux AppImage/deb.

## Acceptance rule

A roadmap item needs a user workflow, domain/failure tests, persistence/migration behavior, applicable browser/Docker/Electron/offline QA, accessibility review, compatible provenance/license, and updated docs. A function in isolation is not completion.
