# LinkageLab user manual

LinkageLab is a local planar mechanism workbench. The browser, Docker, and Electron builds use the same project model and solver. No account, sign-in, cloud project, or hosted compute is involved.

This manual describes the current checked-in workflow. Advanced gaps are labeled in [feature-parity.md](feature-parity.md), and numerical caveats are in [solver.md](solver.md).

## Start and orient yourself

Run the web editor with `pnpm dev`, Electron with `pnpm dev:desktop`, or Docker with `docker compose up --build` and open `http://localhost:8080`.

The workbench has five main regions:

- **Top bar:** New, Open, Save, Import image or SVG, Export/Recorder, Settings, Help, Example library, Analysis, panel/theme/About controls, and a convergence frame count.
- **Canvas:** mechanism, slots, cylinders, dimensions, shapes, construction geometry, editable reference images, synthesis targets/obstacles, traces, and current simulated pose.
- **Left/Base tools:** Select, Multi-select, Pan, Draw link, Add joint, Ground, Trace, Rotary motor, Slotted link, Add slot, Slider in slot, Draw cylinder, Joint on link, Distance, Angle, and image import.
- **Right panels:** Base, Shapes, Geometry, and Synthesis, plus the property Inspector.
- **Floating controls:** Standard/Kinematic/Freeform/Hardware/3D views, fit/undo/redo/delete, zoom, time scrubber, playback, speed, context toolbars, and cursor coordinates.

The editor starts from the last browser autosave when one can be restored; otherwise it opens the original **Crank-rocker** example.

## Learn from an example

Choose **Example library** and open one of:

- **Crank-rocker** — one grounded rotary input and a traced coupler point;
- **Slider-crank** — revolute input driving a bounded prismatic joint; or
- **Five-bar robot** — two independently driven inputs and a tool-point trace.

Press **Play** or `Space`. Use the time slider to inspect a pose. The frame count at the upper right shows `converged frames / total frames`; open **Analysis** before trusting a motion with failed frames.

Opening an example replaces the active project but leaves the prior project in undo history. Download important work before experimenting.

## Create a mechanism from scratch

### 1. Create a blank project

Choose **New project** and confirm. The current work has a local autosave, but that autosave is not a durable backup. Use **Save project** first when needed.

In **Settings**, set the project name, description, units, grid spacing, duration, and frame rate. Changing the unit selector changes the document label; it does **not** rescale existing coordinates in version 0.1.

### 2. Draw links and joints

Choose **Draw link** (`L`), then choose two canvas locations. Either endpoint can be an existing joint; clicking empty space creates a revolute joint. Repeat to build a chain.

Choose **Add joint** (`J`) to create an unattached revolute joint. Select it later and use **Joint type** in the Inspector to change it to **Prismatic**. A new prismatic joint receives a horizontal rail through its position with default bounds; rail editing is not yet exposed in the Inspector, so inspect/edit JSON for advanced rails.

To change a free joint's rest position, choose **Select** (`V`) and drag it. Grounded joints do not drag. The joint Inspector edits name, X/Y, revolute/prismatic kind, grounded state, and coupler trace.

### 3. Establish ground

Choose **Ground joint** (`G`) and click each fixed pivot. Click again to unground it. Alternatively select a joint and toggle **Grounded** in the Inspector.

A unique mechanism pose generally needs a fixed frame. The solver warns when no joint is grounded. Toggling **Ground link** in the link Inspector grounds/ungrounds its member joints (while preserving a joint used by another grounded link), so link grounding has direct solver effect.

### 4. Add a rotary motor

Choose **Rotary motor** (`R`):

1. click the pivot joint;
2. click the driven joint.

The editor grounds the chosen pivot, creates a 6 RPM rotary actuator, and opens it for inspection. Edit **Speed (rpm)** and **Phase (deg)**. Negative speed reverses the input.

Enable **Velocity profile** to replace the constant input with a looping three-keyframe starter profile. Edit duration, loop, each time/value, and **Linear** or **Hold** interpolation; add keyframes with **Add keyframe**. Rotary values are RPM.

### 5. Add a linear actuator

Create at least two joints, optionally select the joint you want as the first endpoint, then choose **Add linear actuator** in **Base**. The current UI pairs the selected joint with the first other joint; with no joint selected it uses the first two document joints. Verify the endpoints in the saved project because endpoint reassignment is not yet exposed.

The generated actuator starts at 15 document units/s with bounds around its initial length. Edit speed, minimum length, maximum length, and optional velocity profile in the Inspector. Linear profile values are document units per second. Bounds produce reciprocating motion.

### 6. Trace an output

Choose **Trace joint** (`T`) and click the output/coupler point. The ring indicates that tracing is enabled. **Base → Canvas behavior → Coupler traces** controls global visibility.

### 7. Create slots, cylinders, joints-on-links, and dimensions

The extended Base tools create solver-compatible geometry and its richer presentation metadata in one undoable action:

- **Slotted link:** choose two locations or existing joints. The result is a rigid link with a visible slot feature.
- **Add slot:** select an existing link, then use the tool or its context toolbar action.
- **Slider in slot:** select a slot, choose the tool, then click the desired rail position. The created prismatic joint is projected against the slot's live endpoints, so its rail follows a moving carrier link during projection and damped refinement.
- **Draw cylinder:** choose two endpoints. LinkageLab creates a telescoping cylinder body, a linear link, and its matching linear actuator/bounds. Select the cylinder to edit minimum length, maximum length, and stroke; those values stay synchronized with the actuator and compatibility fields.
- **Joint on link:** select a link, choose the tool/context action, then click its body to insert the joint while keeping the link rigid.
- **Distance:** click two joints. **Angle:** click start, vertex, and end joints.

Select a dimension to edit its name, precision/offset/color, hidden/locked state, and numeric value. When **Driving dimension** is enabled, applying a distance or angle performs a one-time rest-geometry move; it is not a persistent solver equation. A stored non-driving value does not override the live label, and animated distance labels can still reflect rest-position placement. Simulate afterward.

## Select, edit, transform, and delete

Choose **Select** and click a joint, link, shape, construction, or actuator. The Inspector adapts to the entity:

- **Joint:** name, X/Y, type, ground, trace.
- **Link:** name, color, width, ground intent, visibility, duplicate.
- **Shape:** name, fill, attached link.
- **Actuator:** scalar drive settings and optional velocity profile.
- **Geometry:** name, color, visibility, lock.

Drag a selected ungrounded joint to change its rest position. **Delete selection** or `Delete`/`Backspace` removes it. Deleting a joint also removes its actuator references, removes it from links, removes links left with fewer than two joints, and clears its trace. Undo is available.

Choose **Multi-select** from Base or press `M` to toggle clicked entities. Drag a marquee left-to-right for CAD window selection (objects must be contained) or right-to-left for crossing selection (touching the rectangle is enough). Shift toggles clicked hits, Ctrl/Cmd adds, and Alt subtracts on direct object clicks; Alt on empty canvas remains the Pan gesture. The last selected entity is primary.

Dragging a selected group expands through connected rigid components so an unselected neighbor is not silently stretched. Grounded or locked closure members block an unsafe move and produce a warning. Contextual toolbars expose entity actions, and joint/link/actuator/image/slot/cylinder/dimension operations are integrated. Generic presentation hide/z-order metadata is not yet honored by every legacy SVG layer, so verify the canvas after using those two generic commands.

### Transform

Select one or more authoring entities, then use the context/multi-object transform toolbar. **Shapes → Transform selected** remains available for one supported entity or the whole document. Advanced construction results transform through their independent source-point dependencies rather than by deforming a derived result directly.

The modal offers:

- Move X/Y;
- rotation in degrees;
- independent X/Y scale; and
- mirror left/right or up/down.

The group toolbar uses the selection bounds as its origin; the whole-document modal uses world `(0, 0)`. Selecting a link expands to its joints. Transforms update compatible slider, slot, cylinder, shape, and construction data. Always simulate and inspect constraints after nonuniform scaling or a large rotation.

### Undo and redo

Use the floating controls, `Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`, or `Cmd/Ctrl+Y`. The in-memory history is capped and is not stored inside the project file. Opening/reloading the app starts a new history.

## Navigate and configure the canvas

- Scroll over the canvas to zoom from 20% to 400%.
- Choose **Pan** (`H`), hold `Alt`, or use the middle pointer button to pan.
- Press `0` or choose **Fit view** to reset pan and zoom.
- Press `+`/`-` or use the zoom controls.
- Right-click the canvas for the radial shortcuts: Select, Draw link, Add joint, Ground, Trace, Motor, Pan, and Freehand.
- Use **Base → Canvas behavior** for grid, snap, labels, traces, and grid spacing.
- The lower-right coordinate readout uses the document unit.

Snap affects new/dragged canvas positions but not numerical Inspector input.

## Add shapes and a reference image

Open **Shapes**. Circle, rectangle, triangle, star, and polygon create an original primitive centered near the viewport. Select a link before creation to attach it immediately, or choose **Merge with link** in the shape Inspector afterward. The shape becomes the link's associated body for fabrication mesh export; this association does not automatically union the shape with the default capsule.

Choose **Freehand**, then drag a closed-looking silhouette on the canvas. A stroke with at least three sampled points becomes a polygon. Edit its fill and link association in the Inspector.

With two polygon shapes present, use **Union**, **Subtract**, or **Intersect**. The selected polygon is the first operand; the most recent different polygon is the second. With no selected polygon the last two are used. The operation removes both source shapes and inserts its result(s), so use Undo if the operand order/result is wrong. Interior rings are retained in the project model, although not every exporter currently preserves them.

Choose **Import image or SVG** (up to 8 MiB). Raster files become portable reference overlays, scaled to about 520 display pixels, placed at the origin at 55% opacity, and initially locked. Select/unlock one for move, eight resize handles (Shift preserves aspect), free rotation, opacity, ±90°, reset, duplicate, delete, and lock actions. SVG is parsed as inert XML: scripts/external resources are removed, and supported paths, polygons, polylines, rectangles, circles, ellipses, and lines become editable polygon shapes. Unsupported SVG text, filters, masks, animation, CSS/paint servers, and external images are omitted rather than executed.

## Use construction geometry

Open **Geometry** to author the complete construction catalog:

- source geometry: Point, Segment, Infinite line, Circle, Semicircle, Arc;
- dependent straightedge/compass operations: Midpoint, Parallel, Perpendicular, Perpendicular bisector, Angle bisector, Compass, Intersection;
- derived drawing: Polygon and Spline;
- numerical construction values: Measure distance and Measure angle; and
- derived segment-length synchronization: **Sync length** makes a target follow a source segment (with anchor/direction/scale options in the data model); editing the target does not drive the source.

Canvas-created source entities use one, two, or three clicks as their labels imply. Quick dependent operations choose the latest compatible points/lines/segments; inspect the resulting entity list to confirm the intended parents.

The 18-kind graph resolves in dependency order and recomputes descendants. The panel shows solved/unresolved state and explicit duplicate-ID, missing-dependency, cyclic-dependency, type-mismatch, degenerate-construction, and no-intersection diagnostics. Advanced nodes can be selected/listed, but they do not yet use the legacy Inspector/context transform/delete/style pipeline. Construction geometry guides design and does not silently become a mechanism constraint unless a dedicated driving dimension/authoring operation applies it.

## Simulate

LinkageLab re-simulates the requested duration when the document, duration, or FPS changes. Configure **Settings → Simulation duration** (0.5–60 s in the UI) and **Frame rate** (5–120 FPS).

Playback controls:

- **Play/Pause** or `Space` loops through the computed samples.
- **Stop** pauses and returns to `t = 0`.
- **Return to start** moves to `t = 0` without changing play state.
- Drag the time slider to pause and inspect a sample.
- Choose 0.25×, 0.5×, 1×, 2×, or 4× display speed. Speed changes playback, not the simulated actuator/time data.

A visually smooth result is not enough: check convergence and residual. The editor currently simulates on the UI thread, so large projects/high FPS can pause interaction.

## Analyze

Choose **Analysis** or the convergence counter. Select a joint or link.

For a joint, LinkageLab shows:

- X/Y displacement;
- X/Y velocity components and scalar speed; and
- X/Y acceleration components plus full vector acceleration magnitude.

For a link, it shows:

- unwrapped angle;
- angular velocity; and
- angular acceleration.

The modal also reports mobility estimate, convergence percentage, maximum residual, and a small sampled table. Export offers:

- **Analysis CSV** for every frame's time, convergence flag, residual, and joint X/Y positions;
- **Analysis workbook** (`.xlsx`) with summary, joint/link inventory, and complete joint/link graph numerical samples; and
- **Detailed PDF report** with the current mechanism, four plots, paginated tables, validation findings, and page numbers.

Important: joint “acceleration” is not yet full vector acceleration magnitude, and the combined chart's displayed unit is simplified. Numerical derivatives amplify solver jitter. See [solver.md](solver.md) before interpreting peaks.

## Synthesize mechanisms

Synthesis replaces the active mechanism with the result and records the previous document in undo history. Save first if the current work matters.

### Graphical two/three-position synthesis

Open **Synthesis → Prescribed poses** and edit X, Y, and Angle. Choose **Two-position graphical** or **Three-position graphical**. The engine computes classical guide geometry, but the current result card displays exact/approximate closure error, reachability classification, toggle/near-toggle/branch diagnostics and—when assemblable—**Open graphical result**; it does not yet draw those guides on the canvas.

For exactly three poses, **Exact mechanism shortcut** remains available. If the positions are degenerate, change at least one translation/rotation so each moving pivot follows a non-collinear arc.

### Ranked 3–12-pose motion synthesis

Use **+ Pose** up to 12 poses. Choose **Open and crossed**, **Open only**, or **Crossed only**, and toggle **RR dyads only**. Then choose **Rank N-pose candidates**.

The local synthesis worker generates, verifies, deduplicates, and ranks up to 12 RR-RR candidates; when RR-only is off it also returns approximate RR-RP and PR-RR variants. Candidate cards show rank, dyad type, circuit, normalized error, convergence ratio, and warnings. Page through them and choose **Open candidate**. **Cancel synthesis** terminates the active worker run.

Every candidate is simulated for verification, but warnings still require engineering review. Ranking does not certify order-defect freedom, collision clearance, transmission angle, or manufacturability.

### Weighted multi-topology path synthesis

1. In **Synthesis → Weighted path synthesis**, choose **Path** and drag one smooth ordered stroke with at least six sampled points.
2. Choose **Emphasize** or **De-emphasize**, then click target segments to change their fitting weight.
3. Optionally draw a circular **Keep-out** or polygon obstacle. Each receives local clearance metadata used as a soft scoring penalty.
4. Select one or more topology families: RRRR, RRRP, RRPR, Watt I/II, Stephenson I/II/III, or Generic eight-bar.
5. Choose **Rank topology candidates**.

The worker reports search/verification progress and current best error. It can be cancelled without replacing the project. Results are paged; cards show topology, open/crossed branch, clockwise/counter-clockwise circuit, weighted normalized path error, measured obstacle clearance, and full-revolution convergence. A clearance below the requested value is penalized rather than categorically rejected, so inspect that number. Choose **Open candidate** to replace the active mechanism. **Clear weights and obstacles** retains the path but removes its metadata; **Clear path** removes the target.

Open paths are closed automatically; sharp closure discontinuities can fit poorly. Six/eight-bar families are clean-room constructions assembled from a fitted four-bar path and compatible passive dyads, then solver-verified. Their displayed target error/generated path is inherited from the fitted base candidate rather than re-estimated from a new coupler point after passive augmentation. They are not replicas of MotionGen's ML retrieval or training distribution. There is no hosted service, bundled training dataset, or required network.

## Change the view

- **Standard:** thick translucent colored links and joints.
- **Kinematic:** skeletal line representation.
- **Freeform:** attached custom outlines, link colors, and traces; it is a selectable preview rather than a full editor.
- **Hardware:** brand-neutral perforated educational plates, holes, joints, and fasteners; it is a preview, and pitch/dimensions are project-relative rather than SnappyXO compatibility claims.
- **3D assembly:** Three.js/WebGL depth-separated links, rods, calculated spacers, washers, axes, pointer/keyboard orbit, and zoom. It uses visible-link order rather than persisted `link.plane` for depth and has no object selection.

Use `Alt+1` through `Alt+5` to switch in that order. The 3D renderer has a fallback when WebGL cannot initialize. These modes visualize kinematics; they do not provide collision/force analysis or certify a fabrication assembly. WebGPU is not used or required.

## Save, open, import, and recover

### Save

Choose **Save project** or `Cmd/Ctrl+S`. The browser downloads `<project>.linkage.json`; Electron opens a native save dialog. The file contains the design, slots, cylinders, dimensions, shapes, construction graphs, presentation metadata, images, traces, compatibility extensions, and view preferences, but not cached simulation/analysis.

The editor also writes a browser-origin autosave about 450 ms after a document change and displays its time in the top bar. This is not backup: it can be cleared, quota-limited, or tied to a different origin/port.

### Open LinkageLab JSON

Choose **Open project** or `Cmd/Ctrl+O`, select `.linkage.json`/JSON, and keep the original if validation fails. Electron caps project input at 20 MiB.

### Import a MotionGen file

Choose **Open project** and select a user-owned `.motiongen` JSON file. The independent best-effort importer recognizes common MotionGen 1.0/1.1 records and maps joints, links/planes, ground/trace/visibility, first-class slots and cylinders, measurements, basic actuators, shapes/planes, images, and units (coordinates are normalized to millimeters).

The complete parsed source object is retained under `extensions.preservedSource`, while LinkageLab's independently authored entities drive editing/simulation. That retention prevents unknown fields from being discarded on a native LinkageLab save; it does not make the conversion lossless or create a MotionGen exporter. Preserve the original file, save under a new LinkageLab filename, verify dimensions/topology/actuator endpoints, and simulate through a full cycle. Native geometry/synthesis/profile semantics and multi-loop shape behavior may still be approximated.

## Export

Choose **Export project**. All generation is local.

| Choice | Output | Current meaning |
| --- | --- | --- |
| LinkageLab JSON | `.linkage.json` | Editable native source |
| Analysis CSV | `.csv` | All simulated joint coordinates and convergence data |
| Analysis workbook | `.xlsx` | Real OOXML workbook: summary, inventories, complete joint/link graph samples |
| Presentation SVG | `.svg` | Current pose, grid, labels, colored shapes/links/joints |
| Fabrication SVG | `.svg` | Schematic stroke/fill link and slot cut intent; inspect closure/colors before CAM |
| Detailed PDF report | `.pdf` | Vector pose, four analysis plots, paginated tables, validation, page numbers |
| Animated GIF | `.gif` | 480×360 local animation, sampled to at most 24 frames and a small palette |
| Wavefront OBJ | `.obj` | Aggregate extruded link/attached-polygon meshes |
| Printable STL | `.stl` | Aggregate ASCII extruded mesh |
| OBJ parts archive | `.zip` | One OBJ per visible link plus machine-readable manifest |
| STL parts archive | `.zip` | One STL per visible link plus machine-readable manifest |

Browser builds download the result; Electron uses a native save dialog with an extension/MIME allowlist and a 100 MiB cap.

Large XLSX/PDF/ZIP jobs show progress, support cancellation, and prevent stale job results from overwriting a newer run. QA verified the workbook as valid OOXML/Excel ZIP, visually inspected a five-page report, and inspected an eight-link/eight-part archive.

### Record motion

The same modal contains **Record this tab** and **Record canvas** controls with request/preparing/recording/stopping/ready/error states. Tab recording uses the browser's mandatory sharing picker where display capture is permitted. The shipped Docker and Electron security policies deny `display-capture`, so use canvas recording there. **Record canvas** currently requires the active 3D WebGL assembly view; the ordinary 2D editor is SVG and does not expose a recordable canvas. Stop, download, or clear the artifact; the browser chooses a supported WebM or MP4 codec, and Electron routes a ready canvas artifact through its typed native save dialog. QA produced and inspected a WebM 3D-canvas recording.

SVG/OBJ/STL/ZIP outputs are not manufacturing-certified. Generated parts still omit material, tolerance, collision/load validation, and production fastener/clearance guarantees. Validate in proper CAD/CAM software.

## Keyboard reference

| Key | Action |
| --- | --- |
| `V` | Select |
| `M` | Displayed on Multi-select tile, but not currently wired; click the tile |
| `H` | Pan |
| `L` | Draw link |
| `J` | Add joint |
| `G` | Ground joint |
| `T` | Trace joint |
| `R` | Rotary motor |
| `Space` | Play/pause |
| `Delete` / `Backspace` | Delete selection |
| `Esc` | Select tool, clear selection, close modal |
| `Cmd/Ctrl+O` | Open project |
| `Cmd/Ctrl+S` | Save project |
| `Cmd/Ctrl+Z` | Undo |
| `Cmd/Ctrl+Shift+Z` or `Cmd/Ctrl+Y` | Redo |
| `0` | Reset pan/zoom |
| `+` / `-` | Zoom in/out |
| `Alt+1` … `Alt+5` | Standard, Kinematic, Freeform, Hardware, 3D assembly |

Shortcuts are ignored while typing in an input, select, textarea, or editable field.

## Desktop differences

Electron uses the same renderer and solver but replaces browser download/upload with typed native open/save/export dialogs. It does not add accounts, cloud persistence, telemetry, or a native solver. See [electron.md](electron.md) for packaging/security details.

## Before relying on a result

- Confirm every required pivot is grounded/constrained correctly.
- Check mobility against the intended independent inputs.
- Inspect convergence count and maximum residual through the full cycle.
- Check assembly branch, singularities, link collisions, and actuator feasibility manually.
- Verify unit meaning after import or unit-label changes.
- Export/save a durable project and retain the source.
- Validate fabrication geometry, material, loads, clearances, and safety outside LinkageLab.
