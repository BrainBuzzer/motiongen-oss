export type MechanismViewId = "standard" | "kinematic" | "freeform" | "hardware" | "assembly-3d";

export type ViewRendererKind = "editor-2d" | "freeform-2d" | "hardware-2d" | "assembly-3d";

export type ViewIconName = "waypoints" | "activity" | "pen-tool" | "wrench" | "cuboid";

export interface ViewModeMetadata {
  id: MechanismViewId;
  label: string;
  compactLabel: string;
  description: string;
  ariaLabel: string;
  ariaKeyShortcut: string;
  icon: ViewIconName;
  renderer: ViewRendererKind;
  schemaViewMode?: "standard" | "kinematic";
  requiresWebGL: boolean;
}

/**
 * Canonical ordering and accessible copy for every editor view switch.
 * The metadata intentionally carries icon names instead of React components so
 * desktop and web shells can share it without coupling their renderers.
 */
export const VIEW_MODES = [
  {
    id: "standard",
    label: "Standard",
    compactLabel: "2D",
    description: "Edit full-color links, joints, geometry, and artwork on the planar canvas.",
    ariaLabel: "Show standard two-dimensional editor view",
    ariaKeyShortcut: "Alt+1",
    icon: "waypoints",
    renderer: "editor-2d",
    schemaViewMode: "standard",
    requiresWebGL: false,
  },
  {
    id: "kinematic",
    label: "Kinematic",
    compactLabel: "Lines",
    description: "Inspect a simplified line-and-joint diagram for motion analysis.",
    ariaLabel: "Show simplified kinematic diagram",
    ariaKeyShortcut: "Alt+2",
    icon: "activity",
    renderer: "editor-2d",
    schemaViewMode: "kinematic",
    requiresWebGL: false,
  },
  {
    id: "freeform",
    label: "Freeform",
    compactLabel: "Outline",
    description: "Preview custom outlines attached to links together with traced coupler paths.",
    ariaLabel: "Show freeform custom-outline view",
    ariaKeyShortcut: "Alt+3",
    icon: "pen-tool",
    renderer: "freeform-2d",
    requiresWebGL: false,
  },
  {
    id: "hardware",
    label: "Hardware",
    compactLabel: "Kit",
    description: "Preview a generic perforated educational assembly with neutral fasteners.",
    ariaLabel: "Show generic perforated educational hardware view",
    ariaKeyShortcut: "Alt+4",
    icon: "wrench",
    renderer: "hardware-2d",
    requiresWebGL: false,
  },
  {
    id: "assembly-3d",
    label: "3D Assembly",
    compactLabel: "3D",
    description: "Orbit separated link planes with rods, spacers, joint hardware, and reference axes.",
    ariaLabel: "Show interactive three-dimensional assembly preview",
    ariaKeyShortcut: "Alt+5",
    icon: "cuboid",
    renderer: "assembly-3d",
    requiresWebGL: true,
  },
] as const satisfies readonly ViewModeMetadata[];

export function viewModeMetadata(id: MechanismViewId): ViewModeMetadata {
  return VIEW_MODES.find((mode) => mode.id === id) ?? VIEW_MODES[0];
}

export function viewModeButtonA11y(id: MechanismViewId, activeId: MechanismViewId) {
  const mode = viewModeMetadata(id);
  return {
    type: "button" as const,
    title: mode.description,
    "aria-label": mode.ariaLabel,
    "aria-pressed": id === activeId,
    "aria-keyshortcuts": mode.ariaKeyShortcut,
  };
}

export function viewModeFromShortcut(event: Pick<KeyboardEvent, "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "key">): MechanismViewId | null {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return null;
  const index = Number(event.key) - 1;
  return Number.isInteger(index) && index >= 0 && index < VIEW_MODES.length
    ? VIEW_MODES[index]!.id
    : null;
}
