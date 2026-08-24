import { useId, useMemo, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { Vec2 } from "@linkagelab/kinematics";
import { paddedViewBox, pointsForLink, polylinePerforations, svgPath } from "./geometry";
import type { SvgMechanismViewProps } from "./types";
import "./parity-views.css";

function screenPoint(point: Vec2): Vec2 {
  return { x: point.x, y: -point.y };
}

function hexagonPoints(radius: number): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = Math.PI / 6 + (index / 6) * Math.PI * 2;
    return `${Math.cos(angle) * radius},${Math.sin(angle) * radius}`;
  }).join(" ");
}

function activationHandler(
  event: ReactKeyboardEvent<SVGGElement>,
  linkId: string,
  onSelectLink: ((linkId: string) => void) | undefined,
): void {
  if (!onSelectLink || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  onSelectLink(linkId);
}

/**
 * Brand-neutral construction-kit visualization. It deliberately derives pitch,
 * hole, plate, and fastener sizes from each project link rather than copying a
 * commercial product's dimensions or visual assets.
 */
export function PerforatedHardwareView({
  document,
  positions,
  dark = false,
  className = "",
  selectedLinkId = null,
  onSelectLink,
  padding = 54,
  showLabels = document.view.showLabels,
}: SvgMechanismViewProps) {
  const titleId = useId();
  const descriptionId = useId();
  const filterId = useId().replaceAll(":", "");
  const currentPoints = useMemo(() => [
    ...document.joints.map((joint) => joint.position),
    ...document.links.flatMap((link) => pointsForLink(link, positions, document)),
  ], [document, positions]);
  const screenPoints = useMemo(() => currentPoints.map(screenPoint), [currentPoints]);
  const viewBox = useMemo(() => paddedViewBox(screenPoints, padding), [padding, screenPoints]);
  const viewBoxValue = `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`;

  return (
    <main
      className={`parity-view parity-hardware-view ${className}`.trim()}
      data-parity-theme={dark ? "dark" : "light"}
      aria-labelledby={titleId}
    >
      <svg className="parity-svg" viewBox={viewBoxValue} preserveAspectRatio="xMidYMid meet" role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
        <title id={titleId}>{`Generic perforated hardware view of ${document.name}`}</title>
        <desc id={descriptionId}>{`A non-branded educational assembly preview with ${document.links.filter((link) => !link.hidden).length} perforated plates, ${document.joints.length} neutral fastener stacks, and project-relative sizing.`}</desc>
        <defs>
          <filter id={filterId} x="-20%" y="-30%" width="140%" height="170%" colorInterpolationFilters="sRGB">
            <feDropShadow dx="0" dy="2" stdDeviation="2.2" floodColor="#07151a" floodOpacity={dark ? 0.54 : 0.22} />
          </filter>
        </defs>

        <g className="parity-hardware-links" filter={`url(#${filterId})`} aria-label="Perforated plates">
          {document.links.map((link, linkIndex) => {
            if (link.hidden) return null;
            const worldPoints = pointsForLink(link, positions, document);
            const points = worldPoints.map(screenPoint);
            if (points.length < 2) return null;
            const plateWidth = Math.max(14, link.thickness);
            const pitch = Math.max(13, plateWidth * 1.3);
            const endpointInset = Math.max(9, plateWidth * 0.72);
            const holeRadius = Math.max(2.5, Math.min(4.5, plateWidth * 0.2));
            const perforations = polylinePerforations(worldPoints, pitch, endpointInset).map(screenPoint);
            const selected = selectedLinkId === link.id;
            const center = points.reduce((sum, point) => ({
              x: sum.x + point.x / points.length,
              y: sum.y + point.y / points.length,
            }), { x: 0, y: 0 });
            return (
              <g
                key={link.id}
                className={`parity-selectable-link parity-hardware-link ${selected ? "is-selected" : ""}`}
                role={onSelectLink ? "button" : undefined}
                tabIndex={onSelectLink ? 0 : undefined}
                aria-label={`${link.name}, generic perforated plate, layer ${linkIndex + 1}`}
                aria-pressed={onSelectLink ? selected : undefined}
                onClick={onSelectLink ? () => onSelectLink(link.id) : undefined}
                onKeyDown={(event) => activationHandler(event, link.id, onSelectLink)}
              >
                <title>{`${link.name}, generic perforated plate`}</title>
                <path d={svgPath(points)} className="parity-hardware-selection" strokeWidth={plateWidth + 13} />
                <path d={svgPath(points)} className="parity-plate-edge" strokeWidth={plateWidth + 4} />
                <path d={svgPath(points)} className="parity-plate-face" stroke={link.color} strokeWidth={plateWidth} />
                <path d={svgPath(points)} className="parity-plate-highlight" strokeWidth={Math.max(1, plateWidth * 0.1)} />
                {perforations.map((point, index) => (
                  <g key={`${link.id}-perforation-${index}`} transform={`translate(${point.x} ${point.y})`} aria-hidden="true">
                    <circle r={holeRadius + 1.4} className="parity-hole-bevel" />
                    <circle r={holeRadius} className="parity-plate-hole" />
                  </g>
                ))}
                {points.map((point, index) => (
                  <g key={`${link.id}-joint-hole-${link.jointIds[index] ?? index}`} transform={`translate(${point.x} ${point.y})`} aria-hidden="true">
                    <circle r={holeRadius + 1.7} className="parity-hole-bevel" />
                    <circle r={holeRadius + 0.3} className="parity-plate-hole" />
                  </g>
                ))}
                {showLabels && <text x={center.x} y={center.y - plateWidth} className="parity-hardware-label">{link.name}</text>}
              </g>
            );
          })}
        </g>

        <g className="parity-fastener-layer" aria-label="Neutral fasteners">
          {document.joints.map((joint) => {
            const source = positions[joint.id] ?? joint.position;
            const point = screenPoint(source);
            const connectedCount = document.links.filter((link) => !link.hidden && link.jointIds.includes(joint.id)).length;
            const washerRadius = 8 + Math.min(3, connectedCount);
            return (
              <g key={joint.id} transform={`translate(${point.x} ${point.y})`}>
                {joint.grounded && (
                  <g className="parity-hardware-ground" aria-hidden="true">
                    <path d="M -18 22 L -12 10 L 12 10 L 18 22 Z" />
                    <path d="M -23 23 L 23 23" />
                  </g>
                )}
                <circle r={washerRadius + 2.4} className="parity-washer-shadow" />
                <circle r={washerRadius} className="parity-washer" />
                <polygon points={hexagonPoints(Math.max(5.2, washerRadius * 0.65))} className="parity-bolt-head" />
                <circle r={1.5} className="parity-bolt-center" />
                {showLabels && <text x={washerRadius + 7} y={4} className="parity-joint-label">{joint.name}</text>}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="parity-view-badge" aria-hidden="true">
        <span>Hardware</span>
        <strong>Generic educational assembly</strong>
      </div>
      <p className="parity-view-note">Concept preview · verify clearances before fabrication</p>
    </main>
  );
}
