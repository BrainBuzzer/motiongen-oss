# Release verification

This record describes the final checks run against LinkageLab 0.1 on
2026-08-24. It distinguishes tested artifacts from merely configured targets.

## Workspace checks

`pnpm check` completed successfully after the final code and accessibility
changes:

- TypeScript checks passed for the kinematics, web, and desktop workspaces.
- Kinematics: 42 tests passed across solver/IO/export, moving-carrier slots, transforms, advanced geometry, motion candidates, and topology synthesis.
- Web: 47 tests passed across model/IO, versioned extension migration, editable SVG helpers, authoring, export/recording, and five-view modules.
- Desktop: 4 tests passed.
- Total: 93 tests passed across 17 files.
- The kinematics library, web production bundle, and Electron main/preload
  bundles built successfully.
- `pnpm audit --prod` reported no known vulnerabilities.
- The production dependency license inventory contains only MIT, ISC, and
  Unlicense terms.

The production bundle contains a 531 kB minified main editor (163 kB gzip), a
48 kB synthesis worker, and a separately lazy-loaded 538 kB Three.js assembly
chunk (138 kB gzip). The 3D code is fetched only when that view is opened.

## Browser/editor QA

The final production web bundle was exercised at desktop and 375 px mobile
sizes in both themes. The pass covered:

- two-dimensional playback, scrub, speed, stop, and coupler traces;
- all five Standard/Kinematic/Freeform/Hardware/3D views, including generic hardware playback and lazy WebGL assembly;
- slotted-link, add-slot, moving-carrier slider-in-slot, editable cylinder bounds/stroke, joint-on-link, distance/angle dimension authoring and the corrected slider workflow;
- context toolbars, image handles, undo, and window/crossing marquee selection (15 objects in the QA gesture);
- example library, prismatic slider-crank, and multi-input example presence;
- joint/link analysis charts and numeric table;
- 18-kind versioned dependency geometry with diagnostics, complete Inspector/context commands, persistence migration, and graphical two/three-position synthesis;
- ranked motion candidates with circuit/RR controls and cancellable/paged topology synthesis with weights/obstacles;
- a generated generic eight-bar playing through 181/181 converged frames;
- primitive/freehand shape authoring and polygon intersection;
- browser autosave across reload;
- native project save/open; sanitized editable SVG geometry import/persistence;
  and a real public legacy `.motiongen` Jansen project import with structured
  mapped/preserved warnings followed by full-cycle simulation;
- project JSON, CSV, 1.5 MB valid OOXML/XLSX, presentation/fabrication SVG,
  visually inspected five-page PDF 1.4 after long-title repair, animated GIF89a,
  aggregate OBJ/STL, eight-part STL ZIP, and WebM 3D-canvas recording;
- malformed future-schema input rejecting without replacing the current project;
- full vector velocity/acceleration analysis; modal focus containment, hidden
  file controls, labelled actions, wired `M`/view shortcuts, and visible mobile
  panel escape; and
- console/runtime errors and request traffic.

The request log contained only the application origin and its bundled assets.
FCP and LCP were approximately 100 ms in the local production preview and CLS
was 0. The original favicon resolved successfully after the QA fix.

## Docker artifact

The final source was rebuilt as `linkagelab:local`:

- image ID: `sha256:4d0dfac17da836158efc8934b3c6523a7e90e5bdb05bc7689598543de625d78c`;
- size: 24,568,089 bytes;
- `docker compose config --quiet`: passed;
- `/healthz`: `ok` and container health reached `healthy`;
- editor and generic Hardware view loaded from the container and playback advanced;
- favicon and every runtime request resolved from the container origin;
- runtime identity: UID/GID 101;
- read-only root filesystem: enabled;
- dropped capabilities: `ALL`; and
- CSP, COEP, COOP, CORP, Permissions-Policy, Referrer-Policy,
  `X-Content-Type-Options`, and frame denial were present.

Host port 8080 belonged to an unrelated existing service, so the supported
`LINKAGELAB_PORT=18080` override was used. The validation container/network were
removed afterward; unrelated containers were not changed. The image remains.

## Electron artifact

The final web bundle was packaged into
`apps/desktop/release/mac-arm64/LinkageLab.app` and tested:

- `pnpm --filter @linkagelab/desktop test:smoke` returned
  `LINKAGELAB_ELECTRON_SMOKE_OK`;
- the actual application bundle was launched again with a debugging endpoint,
  its accessibility tree/five-mode surface was inspected, and Hardware playback
  advanced without console errors;
- the packaged renderer assets and MIT license are present;
- `codesign --verify --deep --strict` passed;
- hardened runtime and Developer ID signing are present; and
- the fuse audit confirms run-as-Node, `NODE_OPTIONS`, inspector arguments, and
  file-protocol privileges are disabled while ASAR integrity and ASAR-only load
  are enabled.

Windows and Linux package targets are configured but were not built on this
macOS arm64 host. The macOS artifact was not notarized because notarization
credentials were unavailable; Gatekeeper therefore identifies it as an
unnotarized Developer ID application. A public macOS release still requires the
normal notarize and staple process.

## Standalone and clean-room boundary

A source search found no Firebase, Supabase, OAuth, login, logout, sign-in,
sign-out, token, or cloud-project implementation in application code. No WebGPU
API is used. The runtime requires no identity provider or hosted solver.

MotionGen documentation, papers, public file schemas, and related projects were
used as behavioral, mathematical, and interoperability references. MotionGen
source, branded assets, screenshots, documentation prose, and proprietary
sample projects are not included in the repository.
