import { Fragment, useId, useMemo, type KeyboardEvent as ReactKeyboardEvent } from "react";
import type { LinkShape, Vec2 } from "@linkagelab/kinematics";
import {
  mechanismViewPoints,
  paddedViewBox,
  pointsForLink,
  polygonSvgPath,
  svgPath,
  tracePoints,
  transformAttachedShape,
} from "./geometry";
import type { SvgMechanismViewProps } from "./types";
import "./parity-views.css";

interface DisplayedShape {
  shape: LinkShape;
  attached: boolean;
}

function screenPoint(point: Vec2): Vec2 {
  return { x: point.x, y: -point.y };
}

function shapePath(shape: LinkShape): string {
  if (shape.type === "circle") return "";
  return polygonSvgPath({
    points: shape.points.map(screenPoint),
    ...(shape.holes ? { holes: shape.holes.map((hole) => hole.map(screenPoint)) } : {}),
  });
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
 * Presentation view for link-local artwork. Attached world-space shapes are
 * rigidly carried by their animated links, while trace paths stay in the
 * mechanism's global coordinate system.
 */
export function FreeformOutlineView({
  document,
  positions,
  simulation,
  dark = false,
  className = "",
  selectedLinkId = null,
  onSelectLink,
  padding = 44,
  showLabels = document.view.showLabels,
}: SvgMechanismViewProps) {
  const titleId = useId();
  const descriptionId = useId();
  const displayedShapes = useMemo<DisplayedShape[]>(() => document.shapes.map((shape) => {
    const link = document.links.find((item) => item.id === shape.linkId);
    return {
      shape: link ? transformAttachedShape(shape, link, document, positions) : shape,
      attached: Boolean(link),
    };
  }), [document, positions]);
  const viewBox = useMemo(() => {
    const points = [
      ...mechanismViewPoints(document, {}, simulation?.samples ?? []),
      ...mechanismViewPoints(document, positions, simulation?.samples ?? []),
    ].map(screenPoint);
    return paddedViewBox(points, padding);
  }, [document, padding, positions, simulation?.samples]);
  const viewBoxValue = `${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}`;
  const attachedShapeCount = displayedShapes.filter(({ attached }) => attached).length;

  return (
    <main
      className={`parity-view parity-freeform-view ${className}`.trim()}
      data-parity-theme={dark ? "dark" : "light"}
      aria-labelledby={titleId}
    >
      <svg
        className="parity-svg"
        viewBox={viewBoxValue}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-labelledby={`${titleId} ${descriptionId}`}
      >
        <title id={titleId}>{`Freeform custom-outline view of ${document.name}`}</title>
        <desc id={descriptionId}>{`${attachedShapeCount} custom outlines attached to ${document.links.length} links.${document.traceJointIds.length > 0 ? ` ${document.traceJointIds.length} joint traces are shown.` : " No joint trace is selected."}`}</desc>

        <g className="parity-trace-layer" aria-label="Joint traces">
          {document.view.showTraces && document.traceJointIds.map((jointId) => {
            const points = tracePoints(simulation?.samples ?? [], jointId).map(screenPoint);
            if (points.length < 2) return null;
            const joint = document.joints.find((item) => item.id === jointId);
            return (
              <path key={jointId} d={svgPath(points)} className="parity-link-trace" vectorEffect="non-scaling-stroke">
                <title>{`${joint?.name ?? jointId} traced motion`}</title>
              </path>
            );
          })}
        </g>

        <g className="parity-freeform-links" aria-label="Custom link bodies">
          {document.links.map((link) => {
            if (link.hidden) return null;
            const points = pointsForLink(link, positions, document).map(screenPoint);
            const shapes = displayedShapes.filter(({ shape, attached }) => attached && shape.linkId === link.id);
            const selected = selectedLinkId === link.id;
            const center = points.length > 0
              ? points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, y: sum.y + point.y / points.length }), { x: 0, y: 0 })
              : null;
            return (
              <g
                key={link.id}
                className={`parity-selectable-link ${selected ? "is-selected" : ""}`}
                role={onSelectLink ? "button" : undefined}
                tabIndex={onSelectLink ? 0 : undefined}
                aria-label={`${link.name}, ${shapes.length > 0 ? `${shapes.length} attached outline${shapes.length === 1 ? "" : "s"}` : "generated link body"}`}
                aria-pressed={onSelectLink ? selected : undefined}
                onClick={onSelectLink ? () => onSelectLink(link.id) : undefined}
                onKeyDown={(event) => activationHandler(event, link.id, onSelectLink)}
              >
                <title>{link.name}</title>
                {points.length > 1 && (
                  <path d={svgPath(points)} className="parity-freeform-selection" strokeWidth={link.thickness + 14} vectorEffect="non-scaling-stroke" />
                )}
                {shapes.length === 0 ? (
                  <path
                    d={svgPath(points)}
                    className="parity-freeform-fallback"
                    stroke={link.color}
                    strokeWidth={Math.max(8, link.thickness)}
                    vectorEffect="non-scaling-stroke"
                  />
                ) : (
                  <Fragment>
                    {shapes.map(({ shape }) => shape.type === "circle" ? (
                      <circle
                        key={shape.id}
                        cx={shape.center.x}
                        cy={-shape.center.y}
                        r={shape.radius}
                        className="parity-custom-shape"
                        fill={shape.fill}
                        vectorEffect="non-scaling-stroke"
                      />
                    ) : (
                      <path
                        key={shape.id}
                        d={shapePath(shape)}
                        className="parity-custom-shape"
                        fill={shape.fill}
                        fillRule="evenodd"
                        clipRule="evenodd"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                    <path d={svgPath(points)} className="parity-link-register" vectorEffect="non-scaling-stroke" />
                  </Fragment>
                )}
                {showLabels && center && <text x={center.x} y={center.y - Math.max(13, link.thickness)} className="parity-view-label">{link.name}</text>}
              </g>
            );
          })}
        </g>

        <g className="parity-unattached-shapes" aria-label="Unattached outlines">
          {displayedShapes.filter(({ attached }) => !attached).map(({ shape }) => shape.type === "circle" ? (
            <circle key={shape.id} cx={shape.center.x} cy={-shape.center.y} r={shape.radius} fill={shape.fill} className="parity-unattached-shape" vectorEffect="non-scaling-stroke">
              <title>{`${shape.name}, not attached to a link`}</title>
            </circle>
          ) : (
            <path key={shape.id} d={shapePath(shape)} fill={shape.fill} fillRule="evenodd" className="parity-unattached-shape" vectorEffect="non-scaling-stroke">
              <title>{`${shape.name}, not attached to a link`}</title>
            </path>
          ))}
        </g>

        <g className="parity-joints" aria-label="Joints">
          {document.joints.map((joint) => {
            const source = positions[joint.id] ?? joint.position;
            const point = screenPoint(source);
            return (
              <g key={joint.id} transform={`translate(${point.x} ${point.y})`}>
                {joint.grounded && <path d="M -11 15 L 0 5 L 11 15 M -15 17 L 15 17" className="parity-ground-mark" vectorEffect="non-scaling-stroke" />}
                {document.traceJointIds.includes(joint.id) && <circle r={12} className="parity-trace-ring" vectorEffect="non-scaling-stroke" />}
                <circle r={5.5} className="parity-freeform-joint" vectorEffect="non-scaling-stroke" />
                {showLabels && <text x={9} y={4} className="parity-joint-label">{joint.name}</text>}
              </g>
            );
          })}
        </g>
      </svg>
      <div className="parity-view-badge" aria-hidden="true">
        <span>Freeform</span>
        <strong>{attachedShapeCount > 0 ? `${attachedShapeCount} attached outline${attachedShapeCount === 1 ? "" : "s"}` : "Attach an outline to a link"}</strong>
      </div>
    </main>
  );
}
