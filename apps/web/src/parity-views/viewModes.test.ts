import { describe, expect, it } from "vitest";
import { VIEW_MODES, viewModeButtonA11y, viewModeFromShortcut } from "./viewModes";

describe("view switch metadata", () => {
  it("provides unique accessible names and shortcuts for every view", () => {
    expect(new Set(VIEW_MODES.map((mode) => mode.id)).size).toBe(VIEW_MODES.length);
    expect(new Set(VIEW_MODES.map((mode) => mode.ariaLabel)).size).toBe(VIEW_MODES.length);
    expect(new Set(VIEW_MODES.map((mode) => mode.ariaKeyShortcut)).size).toBe(VIEW_MODES.length);
    expect(VIEW_MODES.every((mode) => mode.description.length > 20)).toBe(true);
  });

  it("maps Alt+number shortcuts without stealing modified system shortcuts", () => {
    expect(viewModeFromShortcut({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: "3" })).toBe("freeform");
    expect(viewModeFromShortcut({ altKey: true, ctrlKey: true, metaKey: false, shiftKey: false, key: "3" })).toBeNull();
    expect(viewModeFromShortcut({ altKey: true, ctrlKey: false, metaKey: false, shiftKey: false, key: "9" })).toBeNull();
  });

  it("marks only the active switch as pressed", () => {
    expect(viewModeButtonA11y("hardware", "hardware")["aria-pressed"]).toBe(true);
    expect(viewModeButtonA11y("assembly-3d", "hardware")["aria-pressed"]).toBe(false);
  });
});
