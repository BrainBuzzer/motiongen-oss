# LinkageLab project format

LinkageLab projects are UTF-8 JSON documents described by `MechanismDocument` in `packages/kinematics/src/types.ts`. The current `schemaVersion` is `1`.

This is LinkageLab's native format, not MotionGen's `.motiongen` format. The shared kinematics package includes an independently authored best-effort importer for recognized MotionGen 1.x JSON; there is no MotionGen exporter or claim of bidirectional/lossless compatibility.

## Minimal example

```json
{
  "schemaVersion": 1,
  "id": "simple-crank",
  "name": "Simple crank",
  "description": "One driven link about a fixed pivot.",
  "units": "mm",
  "joints": [
    {
      "id": "ground",
      "name": "Ground",
      "position": { "x": 0, "y": 0 },
      "kind": "revolute",
      "grounded": true
    },
    {
      "id": "pin",
      "name": "Crank pin",
      "position": { "x": 50, "y": 0 },
      "kind": "revolute",
      "grounded": false
    }
  ],
  "links": [
    {
      "id": "crank",
      "name": "Crank",
      "jointIds": ["ground", "pin"],
      "kind": "rigid",
      "color": "#fb923c",
      "thickness": 20
    }
  ],
  "actuators": [
    {
      "id": "motor",
      "name": "Input motor",
      "type": "rotary",
      "pivotJointId": "ground",
      "drivenJointId": "pin",
      "rpm": 10,
      "phaseDeg": 0
    }
  ],
  "shapes": [],
  "traceJointIds": ["pin"],
  "view": {
    "gridSize": 20,
    "snapToGrid": true,
    "showGrid": true,
    "showLabels": true,
    "showTraces": true,
    "viewMode": "standard",
    "background": "dark"
  },
  "createdAt": "2026-08-23T00:00:00.000Z",
  "updatedAt": "2026-08-23T00:00:00.000Z"
}
```

## Top-level fields

| Field | Type | Meaning |
| --- | --- | --- |
| `schemaVersion` | literal `1` | File contract version; other values are rejected |
| `id` | string | Stable project identifier local to the file |
| `name` | string | Human-readable title |
| `description` | string | Human-readable notes |
| `units` | `mm \| cm \| in` | Coordinate/dimensional unit label |
| `joints` | `Joint[]` | Revolute and prismatic joints |
| `links` | `Link[]` | Rigid or variable-length joint groups |
| `actuators` | `Actuator[]` | Rotary and linear drive definitions |
| `shapes` | `LinkShape[]` | Optional visual shapes associated with links |
| `geometry` | `GeometryEntity[]` (optional) | Independent/dependent construction geometry |
| `images` | `ImageOverlay[]` (optional) | Embedded raster/SVG reference overlays |
| `slots` | `SlotEntity[]` (optional) | Solver/export-compatible slot records |
| `cylinders` | `CylinderEntity[]` (optional) | Telescoping presentation records paired with linear core entities |
| `measurements` | `MeasurementEntity[]` (optional) | Distance/angle dimensions and driving values |
| `extensions` | object (optional) | Namespaced authoring state plus preserved import provenance/source |
| `traceJointIds` | `string[]` | Joints whose paths should be displayed/exported |
| `view` | `ViewSettings` | Grid, label, trace, mode, and theme preferences |
| `createdAt` | string | ISO-8601 creation timestamp by convention |
| `updatedAt` | string | ISO-8601 save timestamp by convention |

`serializeProject` writes two-space-indented JSON and replaces `updatedAt` with the current timestamp. Simulations and analyses are intentionally not persisted.

## Joints

Common fields:

```ts
interface Joint {
  id: string;
  name: string;
  position: { x: number; y: number };
  kind: "revolute" | "prismatic";
  grounded: boolean;
  slider?: SliderConstraint;
}
```

A prismatic joint needs a non-zero `slider.axis`. Its position is projected onto the infinite rail through `slider.origin`, or clamped between optional scalar `min` and `max` distances along the normalized axis.

```json
{
  "id": "slider",
  "name": "Slider",
  "position": { "x": 80, "y": 0 },
  "kind": "prismatic",
  "grounded": false,
  "slider": {
    "origin": { "x": 0, "y": 0 },
    "axis": { "x": 1, "y": 0 },
    "min": 0,
    "max": 160
  }
}
```

`min`/`max` are rail parameters in document units, not world-coordinate bounds.

## Links

```ts
interface Link {
  id: string;
  name: string;
  jointIds: string[];
  kind: "rigid" | "linear";
  color: string;
  thickness: number;
  grounded?: boolean;
  hidden?: boolean;
  trace?: number;
  plane?: number;
}
```

A link must reference at least two distinct existing joints. A rigid link with more than two joints preserves the rest distance of every joint pair, making it a rigid cluster. A `linear` link is intended for a driven variable separation; absent a matching linear actuator it does not add the normal rest-distance constraint for that pair.

`color` is a CSS-style presentation string by convention and `thickness` is a display dimension. `hidden` suppresses display/export without removing the constraint. `trace` is retained for import/interchange metadata; joint paths are selected by `traceJointIds`. `plane` is preserved interchange/presentation metadata; the current 3D view orders visible links rather than consuming it. These fields do not change position constraints.

## Actuators

### Rotary

```json
{
  "id": "motor-a",
  "name": "Input motor",
  "type": "rotary",
  "pivotJointId": "a",
  "drivenJointId": "b",
  "rpm": 8,
  "phaseDeg": 0
}
```

The initial pivot-to-driven distance is the crank radius. `rpm` may be negative. `phaseDeg` offsets the rest angle.

### Linear

```json
{
  "id": "cylinder",
  "name": "Lift",
  "type": "linear",
  "jointAId": "base",
  "jointBId": "rod",
  "speed": 12,
  "minLength": 80,
  "maxLength": 140,
  "phase": 0
}
```

The solver folds linear travel between `minLength` and `maxLength` to produce reciprocating motion. Speed uses document units per second.

Either actuator may include a velocity profile:

```json
{
  "duration": 4,
  "loop": true,
  "keyframes": [
    { "time": 0, "value": 0, "interpolation": "linear" },
    { "time": 1, "value": 12, "interpolation": "hold" },
    { "time": 3, "value": -6, "interpolation": "linear" }
  ]
}
```

Keyframe time is seconds. For rotary profiles, values integrate as RPM; for linear profiles, values integrate as document units per second. `hold` keeps the current value until the next keyframe; `linear` interpolates to it. A looping profile integrates complete cycles plus the current partial cycle.

## Slots, cylinders, and dimensions

The portable core exposes compact compatibility records:

```ts
interface SlotEntity {
  id: string;
  name: string;
  endJointIds: [string, string];
  sliderJointIds: string[];
  linkId?: string;
  color: string;
  hidden: boolean;
  locked: boolean;
}

interface CylinderEntity {
  id: string;
  name: string;
  jointIds: [string, string];
  stroke: number;
  minLength: number;
  maxLength: number;
  color: string;
  hidden: boolean;
  locked: boolean;
}

type MeasurementEntity =
  | { id: string; name: string; type: "distance"; jointIds: [string, string]; value?: number; driving: boolean; hidden: boolean }
  | { id: string; name: string; type: "angle"; jointIds: [string, string, string]; valueDeg?: number; driving: boolean; hidden: boolean };
```

A slotted-link operation also creates the rigid link/end joints; each `sliderJointId` is a prismatic joint whose rail matches the slot. A cylinder operation creates matching linear-link and linear-actuator records, so the solver uses those core constraints rather than the presentation body alone. Driving dimensions modify selected rest positions when applied; they are editor operations, not continuously enforced equations during every frame.

Richer authoring data is stored under `extensions["io.linkagelab.motiongen-authoring"]` version 1. It adds entity z-order/hidden/locked/color overrides, slot width, cylinder link/actuator IDs and body/rod radii, and dimension offset/precision/color/lock fields. The authoring namespace is the rich source of truth; operations materialize `slots`, `cylinders`, and `measurements` for engine/export compatibility.

Current normalization does not materialize namespace-only features automatically: it initializes missing top-level compatibility arrays to empty. A third-party native file containing only the authoring namespace can display those features in the editor but omit them from core SVG/mesh export until an authoring operation rematerializes the arrays. Portable producers should write both forms for version 1.

## Shapes

Two shape records exist:

```ts
type LinkShape =
  | { id: string; name: string; type: "polygon"; linkId: string; points: Vec2[]; holes?: Vec2[][]; fill: string; plane?: number }
  | { id: string; name: string; type: "circle"; linkId: string; center: Vec2; radius: number; fill: string; plane?: number };
```

They express display/fabrication intent attached to a link. Polygon holes preserve interior rings from boolean operations. The core and Shapes panel can union, subtract, or intersect two closed polygons and attach a result to a link; the mesh exporter extrudes an attached polygon in preference to its link capsule. Arbitrary SVG paths, z-order, extrusion metadata, and manufacturing clearances are not part of schema version 1.

## Construction geometry

`geometry` is the original compatibility array separate from mechanism constraints. Supported entities are:

- free or dependent point;
- finite segment or displayed infinite line referencing two point IDs;
- circle referencing a center plus radius point, or a scalar radius; and
- polyline/spline referencing ordered point IDs.

A point can depend on a midpoint or an intersection branch. A line can depend on a parallel-through-point, perpendicular-through-point, or perpendicular-bisector construction. `resolveGeometry` recomputes dependent entities without changing the mechanism solve.

Every entity has `id`, `name`, `color`, `locked`, and `hidden`; lines/circles also carry width/dash presentation. A representative midpoint is:

```json
{
  "id": "midpoint-ab",
  "name": "Midpoint AB",
  "type": "point",
  "position": { "x": 50, "y": 0 },
  "construction": {
    "kind": "midpoint",
    "pointAId": "geometry-a",
    "pointBId": "geometry-b"
  },
  "color": "#e8845b",
  "locked": false,
  "hidden": false
}
```

The current editor preserves and migrates this legacy array into the versioned advanced-geometry extension.

### Advanced construction graph

`extensions["io.linkagelab.geometry-advanced"]` is a version-1 object containing `{ version: 1, nodes }`; each node is `{ id, construction, name?, color?, hidden?, locked? }`. Its `construction.kind` is one of:

```text
point, midpoint, segment, line, parallel, perpendicular,
perpendicular-bisector, angle-bisector, circle, semicircle,
compass, arc, polygon, spline, intersection, distance, angle,
synchronized-segment
```

References are node IDs, forming a dependency graph. Resolution records evaluation order, values, unresolved IDs, and diagnostics for duplicate IDs, missing/cyclic dependencies, type mismatch, degenerate geometry, and missing intersections. Spline nodes also record closed/mode/tension options; synchronized segments record source/target, anchor, direction and scale.

The web normalizer creates this extension when absent and migrates the early top-level `geometryAdvanced` array into it. New work is written only to the versioned namespace. Native JSON serialization preserves both supported extension namespaces and unknown extension keys.

## Image overlays

```ts
interface ImageOverlay {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  transform: [number, number, number, number, number, number];
  opacity: number;
  locked: boolean;
}
```

`transform` is a 2D affine matrix `[a, b, c, d, e, f]`. Raster references are embedded as data URLs so a local project remains portable; move/rotate/resize/opacity operations update this record. This can make JSON large; desktop input is capped at 20 MiB. SVG input is parsed as inert XML, active/external content is stripped, and supported paths/polygons/polylines/rectangles/circles/ellipses/lines become editable polygon shapes rather than executable SVG content.

## View settings

```ts
interface ViewSettings {
  gridSize: number;
  snapToGrid: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showTraces: boolean;
  viewMode: "standard" | "kinematic";
  background: "dark" | "light";
}
```

View settings must never alter solver output. Screen pan/zoom is not persisted in schema version 1. Only Standard/Kinematic are stored in `viewMode`; Freeform, Hardware, and 3D assembly are current-shell presentation choices and reopen through the persisted Standard/Kinematic fallback.

## Extensions and preservation

Current extension keys have different maturity levels:

| Location | Contract |
| --- | --- |
| `extensions["io.linkagelab.motiongen-authoring"]` | Versioned (`version: 1`) authoring/presentation contract with migration from early internal shapes |
| `extensions["io.linkagelab.geometry-advanced"]` | Versioned (`version: 1`) 18-kind construction graph with top-level legacy migration |
| `extensions.motiongen` | MotionGen import provenance, mapped/preserved/warning report, and a deep copy of the parsed source object |

`extensions.motiongen.preservedSource` prevents unsupported MotionGen fields from being discarded when the converted project is saved as LinkageLab JSON. `importReport` records mapped counts, preserved-only sections, and explicit warnings. The source copy is reference material only; LinkageLab does not execute it, write it back as `.motiongen`, or use it instead of converted entities. It can duplicate large image/content fields and must be treated as untrusted input.

The native parser currently casts a validated top-level object and serialization spreads it, so unknown JSON fields normally round-trip structurally. There is not yet a dedicated arbitrary-unknown-field round-trip regression test; consumers should rely only on documented/versioned fields for semantics.

## Validation behavior

`parseProject` currently performs these hard checks:

- top-level value is an object;
- `schemaVersion` is exactly `1`;
- `joints`, `links`, and `actuators` are arrays;
- joint IDs and link IDs are unique;
- joint coordinates are finite;
- prismatic axes are non-zero;
- every link contains at least two distinct known joints; and
- actuator joint references exist;
- slot endpoint/slider references exist;
- cylinder joint references exist; and
- measurement joint references exist.

It also produces nonfatal diagnostics for a rotary actuator mounted on a moving pivot, no grounded joint, and no actuator.

The browser parser does not yet comprehensively bound file size, strings, array lengths, color syntax, timestamps, every numeric field, shape/geometry/extension/image references and payload size, or all view values. Electron separately caps selected project files at 20 MiB. Do not treat successful parsing as proof that a hostile file is safe; hardening is tracked in the [roadmap](roadmap.md).

## Compatibility policy

- Readers must reject unknown future versions instead of guessing.
- Writers emit only the current version.
- Optional additive fields may be introduced in version 1 only when older readers can safely ignore them and defaults preserve meaning.
- Any required field, unit semantic, coordinate convention, or entity relationship change requires a new schema version and a tested migration.
- A failed import must not overwrite the original file or current project.
- IDs are opaque strings; consumers may not infer type or array position from them.

## MotionGen files

The kinematics package provides `importMotionGenProject`, invoked by `parseProject` only when top-level `name` is exactly `motiongen` or legacy `motiongen-pro`. The version is recorded, not used as a strict gate. The clean-room mappings cover:

- joint IDs, names, positions, ground state, and basic slider records;
- link joint references, name, rigid/linear kind, color, thickness, ground/hidden/trace state, and plane;
- basic rotary or linear actuator references and scalar settings;
- first-class slot/cylinder records plus their bounded prismatic/linear solver equivalents;
- first shape paths plus affine transforms and plane;
- embedded image records and opacity;
- ground, hidden, link/joint trace metadata; and
- common metric/imperial unit labels, normalized to millimeters by the core importer.

It generates fresh LinkageLab metadata and stores provenance plus a deep clone of the parsed source under `extensions.preservedSource`. Converted native semantics can still be lossy: multi-loop shapes, MotionGen geometry/synthesis setup, velocity-profile detail, some selection/locking state, fabrication outlines, actuator-reference nuances, and view state may be omitted or approximated even though their raw source fields are retained.

The adapter does not include or fetch MotionGen samples, source, cloud data, or services. Always preserve the original `.motiongen` file, save the converted result under a new LinkageLab filename, inspect topology/units/actuation, and compare simulated behavior. See [clean-room.md](clean-room.md).
