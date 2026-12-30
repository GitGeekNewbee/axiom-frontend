import React from "react";
import type {
  SolidDiagramSpec,
  SolidEdgeSpec,
  SolidEdgeStyle,
  SolidFillRole,
  SolidLabelRole,
  SolidLabelSpec,
  SolidMarkerSpec,
  SolidPoint2D,
  SolidStrokeRole,
} from "@/lib/solidSpec";

export type { SolidDiagramSpec };

export interface SolidDiagramProps {
  spec: SolidDiagramSpec;
  className?: string;
  activeHighlightIds?: string[];
  theme?: "light" | "slate";
}

interface Vec2 {
  x: number;
  y: number;
}

const LABEL_FONT_FAMILY =
  "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const FILL_ROLE_MAP: Record<SolidFillRole, string> = {
  front: "rgba(99,102,241,0.07)",
  top: "rgba(99,102,241,0.13)",
  side: "rgba(79,70,229,0.11)",
  base: "rgba(148,163,184,0.12)",
  accent: "rgba(217,119,6,0.12)",
  open: "rgba(241,245,249,0.85)",
  net: "rgba(99,102,241,0.06)",
  none: "none",
};

const STROKE_ROLE_MAP: Record<SolidStrokeRole, string> = {
  primary: "#0f172a",
  muted: "#64748b",
  accent: "#4f46e5",
};

const LABEL_ROLE_STYLE: Record<
  SolidLabelRole,
  { fontSize: number; fontWeight: number; fill: string }
> = {
  title: { fontSize: 13.5, fontWeight: 700, fill: "#0f172a" },
  dimension: { fontSize: 13.5, fontWeight: 500, fill: "#0f172a" },
  part: { fontSize: 12.5, fontWeight: 500, fill: "#334155" },
  caption: { fontSize: 12, fontWeight: 400, fill: "#475569" },
};

const SPOTLIGHT_STROKE = "#4338ca";
const SPOTLIGHT_FILL = "rgba(67,56,202,0.18)";
const LEADER_STROKE = "#64748b";
const MUTED_OPACITY = 0.4;

function fmt(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function unitVector(from: Vec2, to: Vec2): { u: Vec2; length: number } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-6) {
    return null;
  }
  return {
    u: { x: dx / length, y: dy / length },
    length,
  };
}

function normalizeDirection(dx: number, dy: number): Vec2 | null {
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length) || length < 1e-6) {
    return null;
  }
  return { x: dx / length, y: dy / length };
}

function buildArrowheadPoints(
  tip: Vec2,
  dir: Vec2,
  headLen = 8.5,
  notchLen = 6.5,
  halfWidth = 3.6
): string {
  const perp: Vec2 = { x: -dir.y, y: dir.x };
  const left: Vec2 = {
    x: tip.x - dir.x * headLen + perp.x * halfWidth,
    y: tip.y - dir.y * headLen + perp.y * halfWidth,
  };
  const notch: Vec2 = {
    x: tip.x - dir.x * notchLen,
    y: tip.y - dir.y * notchLen,
  };
  const right: Vec2 = {
    x: tip.x - dir.x * headLen - perp.x * halfWidth,
    y: tip.y - dir.y * headLen - perp.y * halfWidth,
  };
  return `${fmt(tip.x)},${fmt(tip.y)} ${fmt(left.x)},${fmt(left.y)} ${fmt(notch.x)},${fmt(notch.y)} ${fmt(right.x)},${fmt(right.y)}`;
}

function getTickOffsets(count: number): number[] {
  if (count <= 1) return [0];
  if (count === 2) return [-2.6, 2.6];
  return [-5.2, 0, 5.2];
}

function estimateTextWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (/[\s.,:;!'|ilI1]/.test(ch)) {
      width += fontSize * 0.36;
    } else if (/[MWmw%@×÷+=]/.test(ch)) {
      width += fontSize * 0.76;
    } else if (/[A-Z]/.test(ch)) {
      width += fontSize * 0.66;
    } else if (/[²³°]/.test(ch)) {
      width += fontSize * 0.44;
    } else {
      width += fontSize * 0.58;
    }
  }
  return Math.max(fontSize * 0.75, width);
}

function resolveFill(fillRole: SolidFillRole | undefined): string {
  if (!fillRole) {
    return "none";
  }
  return FILL_ROLE_MAP[fillRole] ?? "none";
}

function resolveStroke(strokeRole: SolidStrokeRole | undefined): string {
  if (!strokeRole) {
    return STROKE_ROLE_MAP.primary;
  }
  return STROKE_ROLE_MAP[strokeRole] ?? STROKE_ROLE_MAP.primary;
}

function resolveEdgeEndpoints(
  edge: SolidEdgeSpec
): { p1: Vec2; p2: Vec2 } | null {
  if (
    typeof edge.x1 === "number" &&
    Number.isFinite(edge.x1) &&
    typeof edge.y1 === "number" &&
    Number.isFinite(edge.y1) &&
    typeof edge.x2 === "number" &&
    Number.isFinite(edge.x2) &&
    typeof edge.y2 === "number" &&
    Number.isFinite(edge.y2)
  ) {
    return { p1: { x: edge.x1, y: edge.y1 }, p2: { x: edge.x2, y: edge.y2 } };
  }
  if (edge.from && edge.to) {
    return { p1: edge.from, p2: edge.to };
  }
  if (edge.start && edge.end) {
    return { p1: edge.start, p2: edge.end };
  }
  if (edge.p1 && edge.p2) {
    return { p1: edge.p1, p2: edge.p2 };
  }
  return null;
}

function resolveMarkerAnchor(marker: SolidMarkerSpec): Vec2 | null {
  if (
    typeof marker.x === "number" &&
    Number.isFinite(marker.x) &&
    typeof marker.y === "number" &&
    Number.isFinite(marker.y)
  ) {
    return { x: marker.x, y: marker.y };
  }
  if (marker.at) return marker.at;
  if (marker.position) return marker.position;
  if (marker.vertex) return marker.vertex;
  return null;
}

function resolveLabelAnchor(label: SolidLabelSpec): Vec2 | null {
  if (
    typeof label.x === "number" &&
    Number.isFinite(label.x) &&
    typeof label.y === "number" &&
    Number.isFinite(label.y)
  ) {
    return { x: label.x, y: label.y };
  }
  if (label.position) return label.position;
  return null;
}

function clipLeaderToBox(
  center: Vec2,
  target: SolidPoint2D,
  halfW: number,
  halfH: number
): Vec2 | null {
  const dx = target.x - center.x;
  const dy = target.y - center.y;
  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
    return null;
  }
  const sx =
    Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const sy =
    Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const scale = Math.min(sx, sy);
  return {
    x: center.x + dx * scale,
    y: center.y + dy * scale,
  };
}

function resolveEdgeStyleDefaults(
  style: SolidEdgeStyle | undefined,
  strokeRole: SolidStrokeRole | undefined
): {
  stroke: string;
  strokeWidth: number;
  strokeDasharray?: string;
  opacity?: number;
} {
  switch (style) {
    case "dashed":
      return {
        stroke: strokeRole ? resolveStroke(strokeRole) : "#0f172a",
        strokeWidth: 1.5,
        strokeDasharray: "5 4",
        opacity: 0.75,
      };
    case "fold":
      return {
        stroke: strokeRole ? resolveStroke(strokeRole) : "#475569",
        strokeWidth: 1.4,
        strokeDasharray: "4 3",
      };
    case "dimension":
      return {
        stroke: strokeRole ? resolveStroke(strokeRole) : "#475569",
        strokeWidth: 1.3,
      };
    case "aux":
      return {
        stroke: strokeRole ? resolveStroke(strokeRole) : "#4f46e5",
        strokeWidth: 1.4,
        strokeDasharray: "4 3",
      };
    case "solid":
    default:
      return {
        stroke: strokeRole ? resolveStroke(strokeRole) : "#0f172a",
        strokeWidth: 1.9,
      };
  }
}

export function SolidDiagram({
  spec,
  className,
  activeHighlightIds,
}: SolidDiagramProps) {
  if (
    !spec ||
    spec.kind !== "solid" ||
    !spec.viewBox ||
    !Number.isFinite(spec.viewBox.width) ||
    !Number.isFinite(spec.viewBox.height) ||
    spec.viewBox.width <= 0 ||
    spec.viewBox.height <= 0
  ) {
    return null;
  }

  const w = spec.viewBox.width;
  const h = spec.viewBox.height;
  const maxSvgWidth = Math.max(420, Math.round(w));

  const faces = spec.faces ?? [];
  const ellipses = spec.ellipses ?? [];
  const edges = spec.edges ?? [];
  const markers = spec.markers ?? [];
  const labels = spec.labels ?? [];

  const spotlightSet =
    activeHighlightIds && activeHighlightIds.length > 0
      ? new Set(activeHighlightIds)
      : null;
  const isSpotlightMode = spotlightSet !== null;

  const isHighlighted = (highlightId?: string, id?: string): boolean => {
    if (!spotlightSet) return false;
    if (highlightId && spotlightSet.has(highlightId)) return true;
    return Boolean(id && spotlightSet.has(id));
  };

  return (
    <figure
      className={
        className
          ? `m-0 min-w-0 max-w-full ${className}`
          : "m-0 min-w-0 max-w-full"
      }
    >
      <svg
        viewBox={`0 0 ${w} ${h}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={spec.altText}
        data-diagram-kind="solid"
        data-solid-type={spec.solidType}
        data-solid-scene={spec.scene}
        style={{
          maxWidth: `min(100%, ${maxSvgWidth}px)`,
          aspectRatio: `${w} / ${h}`,
        }}
        className="w-full h-auto max-w-full mx-auto block select-none"
      >
        {/* Layer 1: Faces */}
        <g data-layer="faces">
          {faces.map((face, idx) => {
            if (!face.points || face.points.length < 3) {
              return null;
            }
            const highlighted = isHighlighted(face.highlightId, face.id);
            const muted = isSpotlightMode && !highlighted;
            const fill = highlighted
              ? SPOTLIGHT_FILL
              : resolveFill(face.fillRole);
            const pointsAttr = face.points
              .map((pt) => `${fmt(pt.x)},${fmt(pt.y)}`)
              .join(" ");
            const baseOpacity =
              typeof face.opacity === "number" && Number.isFinite(face.opacity)
                ? face.opacity
                : undefined;
            const finalOpacity = muted
              ? (baseOpacity ?? 1) * MUTED_OPACITY
              : baseOpacity;

            return (
              <polygon
                key={face.id ?? `face-${idx}`}
                points={pointsAttr}
                fill={fill}
                fillOpacity={finalOpacity}
                stroke="none"
              />
            );
          })}
        </g>

        {/* Layer 2: Ellipses */}
        <g data-layer="ellipses">
          {ellipses.map((ellipse, idx) => {
            const { cx, cy, rx, ry } = ellipse;
            if (
              !Number.isFinite(cx) ||
              !Number.isFinite(cy) ||
              !Number.isFinite(rx) ||
              !Number.isFinite(ry) ||
              rx <= 0 ||
              ry <= 0
            ) {
              return null;
            }
            const highlighted = isHighlighted(ellipse.highlightId, ellipse.id);
            const muted = isSpotlightMode && !highlighted;
            const fill = highlighted
              ? SPOTLIGHT_FILL
              : resolveFill(ellipse.fillRole);
            const stroke = highlighted
              ? SPOTLIGHT_STROKE
              : resolveStroke(ellipse.strokeRole);
            const style = ellipse.strokeStyle ?? "solid";
            const baseOpacity =
              typeof ellipse.opacity === "number" &&
              Number.isFinite(ellipse.opacity)
                ? ellipse.opacity
                : undefined;
            const groupOpacity = muted
              ? (baseOpacity ?? 1) * MUTED_OPACITY
              : baseOpacity;

            if (style === "front_solid_back_dashed") {
              const backArc = `M ${fmt(cx - rx)} ${fmt(cy)} A ${fmt(rx)} ${fmt(ry)} 0 0 1 ${fmt(cx + rx)} ${fmt(cy)}`;
              const frontArc = `M ${fmt(cx - rx)} ${fmt(cy)} A ${fmt(rx)} ${fmt(ry)} 0 0 0 ${fmt(cx + rx)} ${fmt(cy)}`;

              return (
                <g
                  key={ellipse.id ?? `ellipse-${idx}`}
                  opacity={groupOpacity}
                >
                  {fill !== "none" ? (
                    <ellipse
                      cx={fmt(cx)}
                      cy={fmt(cy)}
                      rx={fmt(rx)}
                      ry={fmt(ry)}
                      fill={fill}
                      stroke="none"
                    />
                  ) : null}
                  <path
                    d={backArc}
                    fill="none"
                    stroke={stroke}
                    strokeDasharray="5 4"
                    strokeWidth={highlighted ? 2.1 : 1.6}
                    opacity={0.75}
                    strokeLinecap="round"
                  />
                  <path
                    d={frontArc}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={highlighted ? 2.4 : 1.9}
                    strokeLinecap="round"
                  />
                </g>
              );
            }

            const isDashed = style === "dashed";
            return (
              <ellipse
                key={ellipse.id ?? `ellipse-${idx}`}
                cx={fmt(cx)}
                cy={fmt(cy)}
                rx={fmt(rx)}
                ry={fmt(ry)}
                fill={fill}
                stroke={stroke}
                strokeWidth={
                  highlighted
                    ? isDashed
                      ? 2.1
                      : 2.4
                    : isDashed
                      ? 1.6
                      : 1.9
                }
                strokeDasharray={isDashed ? "5 4" : undefined}
                opacity={
                  groupOpacity ?? (isDashed ? 0.75 : undefined)
                }
              />
            );
          })}
        </g>

        {/* Layer 3: Edges */}
        <g data-layer="edges">
          {edges.map((edge, idx) => {
            const endpoints = resolveEdgeEndpoints(edge);
            if (!endpoints) {
              return null;
            }
            const { p1, p2 } = endpoints;
            const vec = unitVector(p1, p2);
            if (!vec) {
              return null;
            }
            const { u, length } = vec;
            const perp: Vec2 = { x: -u.y, y: u.x };

            const highlighted = isHighlighted(edge.highlightId, edge.id);
            const muted = isSpotlightMode && !highlighted;
            const defaults = resolveEdgeStyleDefaults(
              edge.style,
              edge.strokeRole
            );

            const strokeColor = highlighted
              ? SPOTLIGHT_STROKE
              : defaults.stroke;
            const strokeWidth = highlighted
              ? defaults.strokeWidth + 0.6
              : defaults.strokeWidth;
            const baseOpacity =
              typeof edge.opacity === "number" && Number.isFinite(edge.opacity)
                ? edge.opacity
                : defaults.opacity;
            const groupOpacity = muted
              ? (baseOpacity ?? 1) * MUTED_OPACITY
              : baseOpacity;

            const hasStartArrow =
              edge.arrows === "start" || edge.arrows === "both";
            const hasEndArrow =
              edge.arrows === "end" || edge.arrows === "both";
            const arrowInset = length > 16 ? 5.5 : 0;

            const lineStart: Vec2 = hasStartArrow
              ? {
                  x: p1.x + u.x * arrowInset,
                  y: p1.y + u.y * arrowInset,
                }
              : p1;
            const lineEnd: Vec2 = hasEndArrow
              ? {
                  x: p2.x - u.x * arrowInset,
                  y: p2.y - u.y * arrowInset,
                }
              : p2;

            const tickCount = Math.min(
              Math.max(Math.round(edge.tickMarks ?? 0), 0),
              3
            );
            const mid: Vec2 = {
              x: (p1.x + p2.x) / 2,
              y: (p1.y + p2.y) / 2,
            };

            return (
              <g
                key={edge.id ?? `edge-${idx}`}
                opacity={groupOpacity}
              >
                <line
                  x1={fmt(lineStart.x)}
                  y1={fmt(lineStart.y)}
                  x2={fmt(lineEnd.x)}
                  y2={fmt(lineEnd.y)}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  strokeDasharray={defaults.strokeDasharray}
                  strokeLinecap="round"
                />

                {hasStartArrow ? (
                  <polygon
                    points={buildArrowheadPoints(
                      p1,
                      { x: -u.x, y: -u.y },
                      edge.style === "dimension" ? 7.5 : 8.5,
                      edge.style === "dimension" ? 5.8 : 6.5,
                      edge.style === "dimension" ? 3.2 : 3.6
                    )}
                    fill={strokeColor}
                  />
                ) : null}

                {hasEndArrow ? (
                  <polygon
                    points={buildArrowheadPoints(
                      p2,
                      u,
                      edge.style === "dimension" ? 7.5 : 8.5,
                      edge.style === "dimension" ? 5.8 : 6.5,
                      edge.style === "dimension" ? 3.2 : 3.6
                    )}
                    fill={strokeColor}
                  />
                ) : null}

                {tickCount > 0
                  ? getTickOffsets(tickCount).map((offset, tickIdx) => {
                      const c: Vec2 = {
                        x: mid.x + u.x * offset,
                        y: mid.y + u.y * offset,
                      };
                      const halfLen = 4.8;
                      return (
                        <line
                          key={`edge-${idx}-tick-${tickIdx}`}
                          x1={fmt(c.x - perp.x * halfLen)}
                          y1={fmt(c.y - perp.y * halfLen)}
                          x2={fmt(c.x + perp.x * halfLen)}
                          y2={fmt(c.y + perp.y * halfLen)}
                          stroke={strokeColor}
                          strokeWidth={highlighted ? 2.1 : 1.65}
                          strokeLinecap="round"
                        />
                      );
                    })
                  : null}
              </g>
            );
          })}
        </g>

        {/* Layer 4: Markers */}
        <g data-layer="markers">
          {markers.map((marker, idx) => {
            const anchor = resolveMarkerAnchor(marker);
            if (!anchor) {
              return null;
            }
            const highlighted = isHighlighted(marker.highlightId, marker.id);
            const muted = isSpotlightMode && !highlighted;
            const strokeColor = highlighted
              ? SPOTLIGHT_STROKE
              : marker.strokeRole
                ? resolveStroke(marker.strokeRole)
                : "#0f172a";

            if (marker.kind === "dot") {
              const r =
                typeof marker.r === "number" &&
                Number.isFinite(marker.r) &&
                marker.r > 0
                  ? marker.r
                  : 3.2;
              return (
                <circle
                  key={marker.id ?? `marker-${idx}`}
                  cx={fmt(anchor.x)}
                  cy={fmt(anchor.y)}
                  r={fmt(r)}
                  fill={highlighted ? SPOTLIGHT_STROKE : "#0f172a"}
                  stroke="#ffffff"
                  strokeWidth={1.25}
                  opacity={muted ? MUTED_OPACITY : undefined}
                />
              );
            }

            if (marker.kind === "right_angle") {
              const u1 = normalizeDirection(
                marker.dx1 ?? 0,
                marker.dy1 ?? 0
              );
              const u2 = normalizeDirection(
                marker.dx2 ?? 0,
                marker.dy2 ?? 0
              );
              if (!u1 || !u2) {
                return null;
              }
              const size =
                typeof marker.size === "number" &&
                Number.isFinite(marker.size) &&
                marker.size > 0
                  ? marker.size
                  : 9;
              const p1: Vec2 = {
                x: anchor.x + u1.x * size,
                y: anchor.y + u1.y * size,
              };
              const corner: Vec2 = {
                x: anchor.x + (u1.x + u2.x) * size,
                y: anchor.y + (u1.y + u2.y) * size,
              };
              const p2: Vec2 = {
                x: anchor.x + u2.x * size,
                y: anchor.y + u2.y * size,
              };
              return (
                <polyline
                  key={marker.id ?? `marker-${idx}`}
                  points={`${fmt(p1.x)},${fmt(p1.y)} ${fmt(corner.x)},${fmt(corner.y)} ${fmt(p2.x)},${fmt(p2.y)}`}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={highlighted ? 2 : 1.4}
                  strokeLinejoin="miter"
                  opacity={muted ? MUTED_OPACITY : undefined}
                />
              );
            }

            return null;
          })}
        </g>

        {/* Layer 5: Labels */}
        <g data-layer="labels">
          {labels.map((label, idx) => {
            const anchor = resolveLabelAnchor(label);
            const mainText = label.text?.trim() ?? "";
            if (!anchor || mainText.length === 0) {
              return null;
            }

            const subText = label.subText?.trim() ?? "";
            const hasSubText = subText.length > 0;
            const role: SolidLabelRole = label.role ?? "dimension";
            const roleStyle =
              LABEL_ROLE_STYLE[role] ?? LABEL_ROLE_STYLE.dimension;
            const subFontSize = Math.max(10.5, roleStyle.fontSize - 1.5);
            const highlighted = isHighlighted(label.highlightId, label.id);
            const muted = isSpotlightMode && !highlighted;
            const showHalo = label.labelHalo !== false;
            const textAnchor = label.align ?? "middle";

            const mainWidth = estimateTextWidth(mainText, roleStyle.fontSize);
            const subWidth = hasSubText
              ? estimateTextWidth(subText, subFontSize)
              : 0;
            const padX = 5;
            const padY = 3;
            const lineGap = hasSubText ? roleStyle.fontSize + 2 : 0;
            const pillW = Math.max(20, Math.max(mainWidth, subWidth) + padX * 2);
            const pillH = hasSubText
              ? roleStyle.fontSize + subFontSize + padY * 2 + 3
              : roleStyle.fontSize + padY * 2;

            const pillCenterX =
              textAnchor === "start"
                ? anchor.x + pillW / 2 - padX
                : textAnchor === "end"
                  ? anchor.x - pillW / 2 + padX
                  : anchor.x;

            const leaderStart = label.leaderTo
              ? clipLeaderToBox(
                  { x: pillCenterX, y: anchor.y },
                  label.leaderTo,
                  pillW / 2 + 1,
                  pillH / 2 + 1
                )
              : null;

            const mainY = hasSubText ? anchor.y - lineGap * 0.45 : anchor.y;
            const subY = hasSubText ? anchor.y + lineGap * 0.52 : anchor.y;

            return (
              <g
                key={label.id ?? `label-${idx}`}
                opacity={muted ? MUTED_OPACITY : undefined}
              >
                {label.leaderTo && leaderStart ? (
                  <g>
                    <line
                      x1={fmt(leaderStart.x)}
                      y1={fmt(leaderStart.y)}
                      x2={fmt(label.leaderTo.x)}
                      y2={fmt(label.leaderTo.y)}
                      stroke={highlighted ? SPOTLIGHT_STROKE : LEADER_STROKE}
                      strokeWidth={1.1}
                      strokeDasharray="3 2"
                      strokeLinecap="round"
                    />
                    <circle
                      cx={fmt(label.leaderTo.x)}
                      cy={fmt(label.leaderTo.y)}
                      r={1.8}
                      fill={highlighted ? SPOTLIGHT_STROKE : LEADER_STROKE}
                    />
                  </g>
                ) : null}

                {showHalo ? (
                  <rect
                    x={fmt(pillCenterX - pillW / 2)}
                    y={fmt(anchor.y - pillH / 2)}
                    width={fmt(pillW)}
                    height={fmt(pillH)}
                    rx={4}
                    ry={4}
                    fill="#ffffff"
                    stroke={highlighted ? SPOTLIGHT_STROKE : "#e2e8f0"}
                    strokeWidth={0.8}
                    data-label-halo="true"
                  />
                ) : null}

                <text
                  x={fmt(anchor.x)}
                  y={fmt(mainY)}
                  textAnchor={textAnchor}
                  dominantBaseline="central"
                  fontFamily={LABEL_FONT_FAMILY}
                  fontSize={roleStyle.fontSize}
                  fontWeight={highlighted ? 700 : roleStyle.fontWeight}
                  fill={highlighted ? SPOTLIGHT_STROKE : roleStyle.fill}
                  stroke="#ffffff"
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  style={{ paintOrder: "stroke" }}
                >
                  {mainText}
                </text>

                {hasSubText ? (
                  <text
                    x={fmt(anchor.x)}
                    y={fmt(subY)}
                    textAnchor={textAnchor}
                    dominantBaseline="central"
                    fontFamily={LABEL_FONT_FAMILY}
                    fontSize={subFontSize}
                    fontWeight={400}
                    fill={highlighted ? SPOTLIGHT_STROKE : "#475569"}
                    stroke="#ffffff"
                    strokeWidth={3.5}
                    strokeLinejoin="round"
                    style={{ paintOrder: "stroke" }}
                  >
                    {subText}
                  </text>
                ) : null}
              </g>
            );
          })}
        </g>
      </svg>

      {spec.notToScale ? (
        <p className="mt-1 text-right text-[11px] italic text-slate-500">
          Not to scale
        </p>
      ) : null}

      {spec.caption && spec.caption.trim().length > 0 ? (
        <figcaption className="mt-1.5 text-center text-xs text-slate-600">
          {spec.caption.trim()}
        </figcaption>
      ) : null}
    </figure>
  );
}

export default SolidDiagram;
