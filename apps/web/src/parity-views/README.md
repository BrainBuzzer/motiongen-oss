# Parity views

This directory contains the isolated renderers needed to complete the documented
view outcomes without changing the persisted `MechanismDocument` schema:

- `FreeformOutlineView` carries world-space custom outlines with their attached
  links and draws selected joint traces from simulation samples.
- `PerforatedHardwareView` presents a brand-neutral educational assembly. Its
  pitch, holes, plate widths, and fasteners are project-relative—not copied from
  a commercial construction system and not fabrication dimensions.
- `AssemblyPreview3D` separates links onto depth planes and adds joint rods,
  calculated spacers, washers, axes, pointer orbit, keyboard orbit, and a WebGL
  fallback. WebGPU is not required.
- `VIEW_MODES` is the shared, accessible ordering/copy/shortcut source for web
  and Electron view switches.

## Shell integration

Keep the selected display mode in shell state because `freeform`, `hardware`,
and `assembly-3d` are presentation choices rather than persisted solver modes.
Continue storing `standard` or `kinematic` in `document.view.viewMode` when those
two modes are selected.

```tsx
import {
  AssemblyPreview3D,
  FreeformOutlineView,
  PerforatedHardwareView,
  type MechanismViewId,
} from "./parity-views";

const common = { document, positions, simulation, dark };

if (viewId === "freeform") return <FreeformOutlineView {...common} />;
if (viewId === "hardware") return <PerforatedHardwareView {...common} />;
if (viewId === "assembly-3d") return <AssemblyPreview3D {...common} />;
return <EditorCanvas {...editorProps} show3d={false} />;
```

Render switches from `VIEW_MODES`, use `viewModeButtonA11y(mode.id, viewId)`,
and map each metadata `icon` name to the shell's existing Lucide icon. An optional
global key handler can call `viewModeFromShortcut(event)` for Alt+1 through Alt+5.

No additional package is required: React, Three.js, Lucide, and Vitest already
exist in the web workspace. Electron consumes the same web bundle.
