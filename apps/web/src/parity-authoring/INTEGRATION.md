# Parity authoring integration

Import public APIs from `./parity-authoring`. `components.tsx` imports the
co-located CSS automatically.

## Document lifecycle

Call `migrateAuthoringDocument` for the initial document and after every file
load. It preserves unknown extensions and creates the version-1
`io.linkagelab.motiongen-authoring` namespace. `getAuthoringExtension` reads
slots, cylinders, measurements, and presentation metadata. Operations also
materialize optional `slots`, `cylinders`, and `measurements` compatibility
fields for engine builds that expose them.

Every operation returns `{ document, selection, affected, warnings }`. Feed the
whole returned document into the app's existing single-snapshot commit path;
show `warnings` in the existing toast. Consumers without history can use
`useAuthoringHistory` or the pure reducer helpers in `history.ts`.

## Selection and group move

Use `EntityRef[]` as the multi-selection. The last ref is the primary object
for an inspector/context toolbar. A click can be combined with
`selectionModeFromModifiers` + `combineSelection`.

On empty-canvas pointer-down, store an unsnapped world start point. On move,
store `createMarquee(start, current)`. It automatically selects CAD window mode
left-to-right and crossing mode right-to-left. Render `MarqueeOverlay`. On
pointer-up, call `selectInMarquee(document, gesture, { positions })`, combine
the result, and clear the gesture.

For a group drag, snapshot the document and selected refs on pointer-down.
Preview each move from that original snapshot with
`moveMechanismSelection(snapshot, selection, totalDelta)`. Commit one snapshot
on pointer-up. Its default rigid-component closure moves every joint reachable
through rigid links, so it cannot silently stretch an unselected neighbor; it
blocks grounded/locked closure members and returns a warning.

## Canvas layers and tools

Inside the canvas world transform, after shapes and before selection chrome,
render:

```tsx
<AuthoringFeatureLayer
  document={document}
  positions={positions}
  selection={selection}
  zoom={zoom}
  onSelect={(ref, modifiers) =>
    setSelection((current) =>
      combineSelection(current, [ref], selectionModeFromModifiers(modifiers)))}
/>
```

Add a pointer handler to each existing SVG `<image>` so it selects
`{ type: "image", id }`. For the primary unlocked image, render
`ImageTransformOverlay`. On gesture start, snapshot the document and convert
subsequent client points through `screenToWorld`. Preview from the snapshot
using `moveImage`, `rotateImageFromPointers`, or `resizeImageFromHandle`; commit
once on pointer-up. `ContextToolbar` provides opacity, lock, rotate, and reset
alternatives for keyboard users.

Add editor tool states for slotted link, slot, cylinder, joint-on-link,
distance, and angle. Their completion operations are:

- `drawSlottedLink(startAnchor, endAnchor)`
- `addSlotToLink(linkId)` and optionally `addSliderJointToSlot(slotId, point)`
- `drawCylinder(startAnchor, endAnchor)`
- `addJointOnLink(linkId, point)`
- `createDistanceMeasurement(a, b)` / `createAngleMeasurement(a, vertex, b)`

`JointAnchor` accepts either an existing `jointId` plus its point or a new
point. The operations create solver-compatible core joints/links/actuators and
the richer extension feature in one undoable result.

## Local toolbars

Place `ContextToolbar` in the positioned canvas host, using a screen-space
anchor derived from `selectionBounds`/the primary entity center. Pass commands
to `executeAuthoringCommand`. Immediate commands return an operation result;
mode commands return the canvas interaction to begin. Render
`MultiObjectTransformToolbar` in the inspector for two or more refs, using the
center of `selectionBounds` as `origin`. Render `MeasurementEditor` for a
primary measurement; commit `updateMeasurement` and then `setMeasurementValue`
as one composed document/history entry.
