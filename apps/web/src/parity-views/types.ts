import type { MechanismDocument, SimulationResult, Vec2 } from "@linkagelab/kinematics";

export interface MechanismViewProps {
  document: MechanismDocument;
  positions: Readonly<Record<string, Vec2>>;
  simulation?: Pick<SimulationResult, "samples">;
  dark?: boolean;
  className?: string;
  selectedLinkId?: string | null;
  onSelectLink?: (linkId: string) => void;
}

export interface SvgMechanismViewProps extends MechanismViewProps {
  padding?: number;
  showLabels?: boolean;
}

export interface AssemblyPreview3DProps extends MechanismViewProps {
  planeGap?: number;
  plateThickness?: number;
  showAxes?: boolean;
}
