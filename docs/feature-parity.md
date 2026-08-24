# MotionGen guide parity

This matrix audits LinkageLab against all 36 non-category pages in the public [MotionGen manual sitemap](https://docs.motiongen.io/sitemap.xml), reviewed on 2026-08-24. It measures user outcomes, not pixel identity, source compatibility, or endorsement.

The MotionGen guide titles and links identify comparison targets. Descriptions below are independently written summaries; no MotionGen manual text, screenshots, artwork, examples, source code, or other assets are reproduced.

## Status definitions

- **Implemented** — a usable checked-in workflow exists and has direct code/test evidence.
- **Partial** — a meaningful subset exists, but the missing behavior stated in the row remains.
- **Planned** — no usable checked-in workflow exists.
- **Out of scope** — intentionally excluded from the standalone, no-auth product.

“Implemented” does not imply numerical equivalence with MotionGen or compatibility with every third-party project. The evidence references LinkageLab's own files or tests.

## All 36 guides

| # | Public MotionGen guide | LinkageLab status | Evidence and remaining gap |
| ---: | --- | --- | --- |
| 1 | [Add a Star to Your Coupler](https://docs.motiongen.io/docs/adding-shapes-to-mechanisms/add-a-star-to-your-coupler) | **Implemented** | The Shapes panel creates an original star, attaches it to a link body, transforms it, and carries it through freeform/fabrication views and exports. |
| 2 | [Drawing and Changing Shapes](https://docs.motiongen.io/docs/adding-shapes-to-mechanisms/drawing-and-changing-shapes) | **Implemented** | Circle/rectangle/triangle/star/polygon/freehand creation, fill, duplication, group transforms, link attachment, and Union/Subtract/Intersect are user-reachable. Fine-grained point editing/z-order rendering remains less complete than a vector drawing package. |
| 3 | [Make Your Coupler a Duck](https://docs.motiongen.io/docs/adding-shapes-to-mechanisms/make-your-coupler-a-duck) | **Implemented** | The equivalent clean-room workflow is arbitrary freehand/custom-outline drawing, attachment to the coupler, and Freeform view. No MotionGen character artwork is bundled or copied. |
| 4 | [Multi-DOF Mechanisms](https://docs.motiongen.io/docs/advanced-mechanism-simulation/multi-dof-mechanisms) | **Implemented** | The core accepts multiple actuators and the five-bar example has two independent rotary inputs; `solver.test.ts` verifies its solve. Input independence/mobility remains the designer's responsibility. |
| 5 | [Slotted Links and Cylinders](https://docs.motiongen.io/docs/advanced-mechanism-simulation/slotted-links-and-cylinders) | **Implemented** | Base tools create/display/persist/export slotted links, slot sliders, and cylinders backed by prismatic/linear core entities. Slot constraints follow moving carrier endpoints, and cylinder min/max/stroke editing stays synchronized with its actuator and compatibility schema. |
| 6 | [Linear Actuator](https://docs.motiongen.io/docs/controlled-actuation/linear-actuator) | **Implemented** | Linear actuators and cylinders expose speed, bounds, reverse/context actions, and hold/linear keyframed velocity profiles; the slider regression was fixed and replayed through QA. |
| 7 | [Rotatry Actuator](https://docs.motiongen.io/docs/controlled-actuation/rotatry-actuator) | **Implemented** | Rotary actuators support RPM, phase, reverse, multiple inputs, and editable looping/one-shot hold or linear profiles with local context actions. |
| 8 | [Individuals Signup](https://docs.motiongen.io/docs/first-steps/individuals-signup) | **Out of scope** | LinkageLab deliberately has no account, sign-in, subscription, profile, or hosted storage. Local use begins immediately. |
| 9 | [Teachers Signup](https://docs.motiongen.io/docs/first-steps/teachers-signup) | **Out of scope** | Classes, teacher licensing, student credentials, rosters, and co-teachers are intentionally absent. Project files can be distributed through ordinary classroom systems. |
| 10 | [Geometry Constructions for Mechanism Design](https://docs.motiongen.io/docs/geometry-constructions-for-mechanism-design) | **Implemented** | The Geometry panel authors an independent 18-kind construction graph and recomputes dependencies with visible missing/cyclic/type/degeneracy/intersection diagnostics. |
| 11 | [Essential Constructions](https://docs.motiongen.io/docs/geometry-constructions-for-mechanism-design/essential-constructions) | **Implemented** | Point, midpoint, segment, infinite line, parallel, perpendicular, perpendicular/angle bisectors, circle, semicircle, compass, arc, polygon, spline, intersection, distance, angle, and synchronized-length construction are exposed. |
| 12 | [Three-Position Synthesis](https://docs.motiongen.io/docs/geometry-constructions-for-mechanism-design/three-position-synthesis) | **Implemented** | The panel runs graphical three-position synthesis, reports exact/approximate closure, reachability/toggle/branch diagnostics, and opens the resulting four-bar; the direct exact shortcut remains available. |
| 13 | [Two-Position Synthesis](https://docs.motiongen.io/docs/geometry-constructions-for-mechanism-design/two-position-synthesis) | **Implemented** | Graphical two-position dyad/four-bar construction is user-reachable with closure/reachability diagnostics and an open-result action. The engine returns guides, though the current card does not render them on canvas. |
| 14 | [Using the Geometry Panel](https://docs.motiongen.io/docs/geometry-constructions-for-mechanism-design/using-the-geometry-panel) | **Implemented** | The Geometry tab creates, lists, resolves, selects, and diagnoses all construction kinds while preserving legacy geometry. Versioned advanced nodes participate in Inspector name/color/point editing, visibility/lock, duplicate/delete, ordering, and dependency-aware transform commands. |
| 15 | [Hubs](https://docs.motiongen.io/docs/glossary/hubs) | **Implemented** | Original file/action, view, edit, zoom, playback, coordinate, panel, and right-click radial hubs cover the public workflow without copying MotionGen chrome. |
| 16 | [Others](https://docs.motiongen.io/docs/glossary/others) | **Implemented** | Grid/snap, joints, ground, links, slots, cylinders, actuators, traces, dimensions, shapes, images, units, selection, and playback concepts are available; account/classroom and branded hardware terms are intentionally excluded. |
| 17 | [Panels](https://docs.motiongen.io/docs/glossary/panels) | **Implemented** | Base, Shapes, Geometry, Synthesis, Analysis, Export/Recorder, Settings, Library, Help, and contextual Inspector surfaces are integrated and responsive. |
| 18 | [Toolbars](https://docs.motiongen.io/docs/glossary/toolbars) | **Implemented** | Entity-local context toolbars, multi-object transform toolbar, image handles, measurement editor, advanced-construction Inspector/context commands, global actions, and radial tools are pointer/keyboard reachable with persisted presentation state. |
| 19 | [Introduction](https://docs.motiongen.io/docs/intro) | **Implemented** | The documented standalone scope is present: R/P N-bar editing/simulation, one/multi-input actuation, analysis, graphical/numerical synthesis, 4/6/8-bar topology search, custom parts, reports, and five views. Force/dynamics and branded physical-kit guarantees were not documented MotionGen solver capabilities; accounts/classrooms are deliberately excluded by the no-auth requirement. |
| 20 | [Joint Graph](https://docs.motiongen.io/docs/kinematic-graphs/joint-graph) | **Implemented** | Analysis computes/plots X/Y displacement, vector velocity components, speed, vector acceleration components and acceleration magnitude; full samples export to CSV, real XLSX, and a detailed plotted PDF with correct first/second-derivative units. |
| 21 | [Link Graph](https://docs.motiongen.io/docs/kinematic-graphs/link-graph) | **Implemented** | Selectable links expose unwrapped angle, angular velocity, angular acceleration, complete numerical XLSX sheets, CSV positions, and detailed PDF plots/tables. |
| 22 | [Motion Synthesis](https://docs.motiongen.io/docs/kinematic-synthesis/motion-synthesis) | **Implemented** | A worker ranks 3–12-pose RR-RR/RR-RP/PR-RR candidates with circuit/RR controls, solver-convergence warnings, cancellation, paging, and graphical 2/3-position results. Mixed RP variants are post-fit conversions and retain the source RR fit error; candidate verification is convergence, not prescribed-pose replay certification. |
| 23 | [Path Synthesis](https://docs.motiongen.io/docs/kinematic-synthesis/path-synthesis) | **Implemented** | A cancellable worker ranks RRRR, RRRP, RRPR, Watt I/II, Stephenson I/II/III, and generic eight-bar candidates with segment emphasis/de-emphasis, soft circle/polygon clearance penalties, progress, scores, and paging. Six/eight-bar bodies are passive-dyad augmentations of a fitted base path; this is not MotionGen's hosted ML model or an exact topology optimizer. |
| 24 | [Different Select Modes](https://docs.motiongen.io/docs/making-your-first-mechanism/different-select-modes) | **Implemented** | Direct sets, left-to-right window/right-to-left crossing marquees, modifier combination, rigid-component group drag, numeric group transforms, image handles, and the displayed `M` shortcut are integrated; QA selected 15 objects in one crossing gesture. |
| 25 | [The Interface](https://docs.motiongen.io/docs/making-your-first-mechanism/the-interface) | **Implemented** | The original responsive workbench integrates all file, authoring, simulation, analysis, synthesis, view, recorder, and context surfaces. Desktop, 375 px mobile, light/dark, modal focus/inert behavior, keyboard labels, and zero-console/external-request QA passed. |
| 26 | [Understanding Mechanism Design](https://docs.motiongen.io/docs/making-your-first-mechanism/understanding-mechanism-design) | **Implemented** | Original crank-rocker, slider-crank, five-bar, tool help, diagnostics, dimensions, traces, mobility and this manual provide a complete standalone introductory workflow. |
| 27 | [Export](https://docs.motiongen.io/docs/menu-bar/export) | **Implemented** | JSON, CSV, real XLSX, presentation/fabrication SVG, detailed multi-page PDF, animated GIF, aggregate OBJ/STL, per-part OBJ/STL ZIP with manifest, and WebM canvas/tab recording are local. QA inspected Excel/ZIP signatures, a five-page PDF, an eight-part archive, and WebM output. |
| 28 | [Import](https://docs.motiongen.io/docs/menu-bar/import) | **Implemented** | Native JSON, raster references, and sanitized editable SVG geometry import are integrated. The independent MotionGen 1.0/1.1 converter maps known ground/trace/slot/cylinder/actuator/shape/image/unit fields, emits a structured mapped/preserved/warning report, preserves the complete source for future migration, and successfully imports/simulates the public Jansen sample. |
| 29 | [Library](https://docs.motiongen.io/docs/menu-bar/library) | **Implemented** | The standalone library provides original, immediately editable four-bar, slider-crank, and multi-input examples; synthesis results expand the local catalog. Cloud ownership/publishing is deliberately excluded with authentication rather than left as a broken dependency. |
| 30 | [Menu Bar Interface](https://docs.motiongen.io/docs/menu-bar/menu-bar-interface) | **Implemented** | New/open/save/image import/export+recording/settings/help/library/analysis/panels/theme/about are present in an original layout; account/shop/class controls are deliberately out of scope. |
| 31 | [Save](https://docs.motiongen.io/docs/menu-bar/save) | **Implemented** | Native versioned JSON serialization, browser download, local autosave, and secure desktop save IPC are checked in. There is deliberately no cloud-save mode. |
| 32 | [Rotation](https://docs.motiongen.io/docs/transformations/rotation) | **Implemented** | Core/group numeric rotation, dependency-aware advanced source-point rotation, image handles/actions, mirrors, and undo are integrated; image affine transforms compose once without double-scaling intrinsic dimensions. |
| 33 | [Scaling](https://docs.motiongen.io/docs/transformations/scaling) | **Implemented** | Independent X/Y transforms update core joints/sliders/slots/cylinders/shapes/legacy and advanced source geometry plus image affine transforms, with selection-bounds origins and lock safeguards. |
| 34 | [The Transform Panel](https://docs.motiongen.io/docs/transformations/the-transform-panel) | **Implemented** | Whole-document/single-selection modal plus multi-object/context toolbars cover translation, scale, rotation, mirrors, selection origins, ordering, lock/ground warnings, and undo across core and advanced entities. |
| 35 | [Translation](https://docs.motiongen.io/docs/transformations/translation) | **Implemented** | Direct drag, numeric Move X/Y, window/crossing-selected rigid-component moves, advanced dependency-source transforms, and image movement are implemented with grounded/locked safeguards. |
| 36 | [View Modes](https://docs.motiongen.io/docs/view-modes) | **Implemented** | Five accessible modes are integrated: Standard, Kinematic, Freeform custom outline, brand-neutral perforated Hardware, and interactive 3D assembly with planes/spacers/washers/axes and fallback. Hardware is intentionally not SnappyXO-branded or dimensionally compatible. |

## Deliberate product differences

Some parity gaps are not defects:

- sign-up, sign-in, password reset, classes, users, and cloud ownership will not be added to the standalone application;
- MotionGen branding, proprietary samples, documentation, shapes, and icons will not be copied;
- the optional MotionGen JSON converter is best effort and lossy rather than a claim of official compatibility; and
- LinkageLab's original UI may reach the same engineering task through a different interaction.

## Release verification checklist

Before changing a row to **Implemented**, update the “Evidence and remaining gap” cell and complete the relevant checks:

- [x] Identify the checked-in UI entry point and core/API implementation.
- [x] Add or identify an automated unit/integration test for the behavior.
- [x] Exercise the complete workflow in the production web build.
- [x] Exercise the same project in Electron when the feature is not web-only.
- [x] Exercise it from the Docker image when the feature is not desktop-only.
- [x] Verify the runtime has no required external request or account state.
- [x] Confirm save/open preserves the feature or document intentional limitations.
- [x] Verify malformed input and numerical failure are visible and non-destructive.
- [x] Check keyboard access, focus, labels, narrow viewport, and both themes.
- [x] Re-check the public comparison guide for scope drift; cite it without copying prose/assets.
- [x] Update the user manual, project schema, solver notes, limitations, and verification record.
- [x] Run `pnpm check` and record the exact result in [verification.md](verification.md).

### Final snapshot audit (maintainer handoff)

Root release verification is complete:

- [x] Confirm every **Implemented** row is reachable in the final merged editor, not only through a package API.
- [x] Downgrade or qualify rows whose complete target workflow did not land.
- [x] Confirm the export menu exposes exactly the formats named in row 27.
- [x] Confirm the converter warns users about best-effort/lossy MotionGen import.
- [x] Confirm no auth route, SDK, button, token storage, or required network call remains.
- [x] Record browser, Electron, Docker, security, and artifact smoke-test results in [verification.md](verification.md).
