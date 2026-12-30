import React from "react";
import { CartesianDiagram } from "@/components/geometry/CartesianDiagram";
import { SolidDiagram } from "@/components/geometry/SolidDiagram";
import { isCartesianDiagramSpec } from "@/lib/cartesianSpec";
import { isSolidDiagramSpec } from "@/lib/solidSpec";
import type {
  AnyDiagramSpec,
  CartesianDiagramSpec,
  DiagramCaption,
  DiagramDot,
  DiagramPoint,
  DiagramSpec,
  SolidDiagramSpec,
} from "@/lib/geometryTypes";

export type {
  AnyDiagramSpec,
  CartesianDiagramSpec,
  DiagramCaption,
  DiagramDot,
  DiagramPoint,
  DiagramSpec,
  SolidDiagramSpec,
};

export interface GeometryDiagramProps {
  spec: AnyDiagramSpec;
  className?: string;
  activeHighlightIds?: string[];
  theme?: "light" | "slate";
}

interface Vec2 {
  x: number;
  y: number;
}

const DEFAULT_POLYGON_FILL = "rgba(99, 102, 241, 0.06)";
const STROKE_INK = "#0f172a";
const SECONDARY_STROKE_INK = "#334155";
const ANGLE_STANDARD_STROKE = "#475569";
const ANGLE_HIGHLIGHT_STROKE = "#4f46e5";
const ANGLE_HIGHLIGHT_FILL = "rgba(79, 70, 229, 0.12)";
const SPOTLIGHT_STROKE = "#4338ca";
const SPOTLIGHT_FILL = "rgba(67, 56, 202, 0.14)";
const RIGHT_ANGLE_STANDARD_FILL = "rgba(100, 116, 139, 0.08)";
const LEADER_LINE_STROKE = "#64748b";
const DEFAULT_DOT_RADIUS = 5.5;
const DEFAULT_DOT_FILL_LIGHT = "#4f46e5";
const DEFAULT_DOT_STROKE_LIGHT = "#312e81";
const DEFAULT_DOT_FILL_SLATE = "#818cf8";
const DEFAULT_DOT_STROKE_SLATE = "#e0e7ff";
const CAPTION_FILL_LIGHT = "#1e293b";
const CAPTION_FILL_SLATE = "#e2e8f0";
const JOINT_DOT_RADIUS = 2;
const MUTED_OPACITY = 0.45;
const LABEL_TEXT_FONT =
  "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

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

function normalizeDelta(delta: number): number {
  let d = delta;
  while (d <= -Math.PI) d += 2 * Math.PI;
  while (d > Math.PI) d -= 2 * Math.PI;
  return d;
}

function buildArrowheadPoints(tip: Vec2, dir: Vec2): string {
  const perp: Vec2 = { x: -dir.y, y: dir.x };
  const headLen = 9;
  const notchLen = 7;
  const halfWidth = 4;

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

function computeArcRadii(radius: number, arcCount: number): number[] {
  if (arcCount <= 0) {
    return [];
  }
  const count = Math.min(Math.max(Math.round(arcCount), 1), 3);
  if (count === 1) {
    return [radius];
  }
  const maxStep = 4;
  const available = Math.max(radius - 6, 3);
  const step = Math.min(maxStep, available / (count - 1));
  const radii: number[] = [];
  for (let i = 0; i < count; i += 1) {
    radii.push(radius - (count - 1 - i) * step);
  }
  return radii;
}

function estimateSegmentLabelWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (/[\s.,:;!'|il1]/.test(ch)) {
      width += fontSize * 0.36;
    } else if (/[MWmw%@]/.test(ch)) {
      width += fontSize * 0.74;
    } else if (/[A-Z]/.test(ch)) {
      width += fontSize * 0.66;
    } else {
      width += fontSize * 0.58;
    }
  }
  return Math.max(fontSize * 0.7, width);
}

function getTickOffsets(count: number): number[] {
  if (count <= 1) return [0];
  if (count === 2) return [-2.5, 2.5];
  return [-5, 0, 5];
}

function getParallelOffsets(count: number): number[] {
  if (count <= 1) return [0];
  return [-2.75, 2.75];
}

function clipLeaderToLabelBox(
  labelAnchor: Vec2,
  leaderTo: Vec2,
  labelText: string
): Vec2 | null {
  const halfW = Math.max(12, labelText.length * 4.4 + 4);
  const halfH = 10;
  const dx = leaderTo.x - labelAnchor.x;
  const dy = leaderTo.y - labelAnchor.y;

  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
    return null;
  }

  const sx =
    Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const sy =
    Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const s = Math.min(sx, sy);

  return {
    x: labelAnchor.x + dx * s,
    y: labelAnchor.y + dy * s,
  };
}

interface TextLabelItem {
  key: string;
  x: number;
  y: number;
  text: string;
  fill: string;
  fontSize: number;
  fontWeight: number;
  opacity?: number;
  halo?: boolean;
}

interface LeaderLineItem {
  key: string;
  from: Vec2;
  to: Vec2;
  stroke: string;
  strokeWidth: number;
  opacity?: number;
}

export function GeometryDiagram({
  spec,
  className,
  activeHighlightIds,
  theme = "light",
}: GeometryDiagramProps) {
  if (isCartesianDiagramSpec(spec)) {
    return (
      <CartesianDiagram
        spec={spec}
        className={className}
        activeHighlightIds={activeHighlightIds}
        theme={theme}
      />
    );
  }

  if (isSolidDiagramSpec(spec)) {
    return (
      <SolidDiagram
        spec={spec}
        className={className}
        activeHighlightIds={activeHighlightIds}
        theme={theme}
      />
    );
  }

  if (
    !spec ||
    !spec.viewBox ||
    !Number.isFinite(spec.viewBox.width) ||
    !Number.isFinite(spec.viewBox.height) ||
    spec.viewBox.width <= 0 ||
    spec.viewBox.height <= 0
  ) {
    return null;
  }

  const pointsMap: Record<string, DiagramPoint> = spec.points ?? {};
  const polygons = spec.polygons ?? [];
  const angles = spec.angles ?? [];
  const segments = spec.segments ?? [];
  const dots: DiagramDot[] = spec.dots ?? [];
  const captions: DiagramCaption[] = spec.captions ?? [];

  if (
    Object.keys(pointsMap).length === 0 &&
    segments.length === 0 &&
    polygons.length === 0 &&
    angles.length === 0 &&
    dots.length === 0 &&
    captions.length === 0
  ) {
    return null;
  }

  const isSlateCanvas = theme === "slate";
  const defaultDotFill = isSlateCanvas
    ? DEFAULT_DOT_FILL_SLATE
    : DEFAULT_DOT_FILL_LIGHT;
  const defaultDotStroke = isSlateCanvas
    ? DEFAULT_DOT_STROKE_SLATE
    : DEFAULT_DOT_STROKE_LIGHT;
  const captionFill = isSlateCanvas ? CAPTION_FILL_SLATE : CAPTION_FILL_LIGHT;
  const maxSvgWidth = Math.max(420, Math.round(spec.viewBox.width));

  const spotlightSet =
    activeHighlightIds && activeHighlightIds.length > 0
      ? new Set(activeHighlightIds)
      : null;
  const isSpotlightMode = spotlightSet !== null;

  const leaderLines: LeaderLineItem[] = [];
  const angleLabels: TextLabelItem[] = [];
  const segmentLabels: TextLabelItem[] = [];

  const angleElements = angles.map((angle, index) => {
    const vertex = pointsMap[angle.vertex];
    const ray1Pt = pointsMap[angle.ray1];
    const ray2Pt = pointsMap[angle.ray2];
    if (!vertex || !ray1Pt || !ray2Pt) {
      return null;
    }

    const r1 = unitVector(vertex, ray1Pt);
    const r2 = unitVector(vertex, ray2Pt);
    if (!r1 || !r2) {
      return null;
    }

    const a1 = Math.atan2(r1.u.y, r1.u.x);
    const a2 = Math.atan2(r2.u.y, r2.u.x);
    const delta = normalizeDelta(a2 - a1);
    if (Math.abs(delta) < 1e-4) {
      return null;
    }

    const bisectorAngle = a1 + delta / 2;
    const bisector: Vec2 = {
      x: Math.cos(bisectorAngle),
      y: Math.sin(bisectorAngle),
    };

    const isSpotlighted =
      isSpotlightMode && Boolean(angle.id && spotlightSet.has(angle.id));
    const isMuted = isSpotlightMode && !isSpotlighted;
    const isHighlighted = isSpotlightMode
      ? isSpotlighted
      : Boolean(angle.highlight);

    const strokeColor = isSpotlighted
      ? SPOTLIGHT_STROKE
      : isHighlighted
        ? ANGLE_HIGHLIGHT_STROKE
        : ANGLE_STANDARD_STROKE;

    const baseStrokeWidth = !isSpotlightMode && isHighlighted ? 1.75 : 1.5;
    const strokeWidth = isSpotlighted
      ? baseStrokeWidth + 0.7
      : baseStrokeWidth;

    const sectorFill = isSpotlighted
      ? SPOTLIGHT_FILL
      : isHighlighted
        ? ANGLE_HIGHLIGHT_FILL
        : null;

    const isLabelOnlyArc = angle.kind === "arc" && angle.arcCount === 0;

    const labelText = angle.label?.trim() ?? "";
    if (labelText.length > 0) {
      const labelFill = isSpotlighted
        ? SPOTLIGHT_STROKE
        : isHighlighted
          ? "#3730a3"
          : isMuted
            ? ANGLE_STANDARD_STROKE
            : "#1e293b";
      const labelWeight = isSpotlighted || isHighlighted ? 600 : 500;
      const labelOpacity = isMuted ? MUTED_OPACITY : undefined;

      if (angle.labelAnchor) {
        if (angle.leaderTo) {
          const clippedStart = clipLeaderToLabelBox(
            angle.labelAnchor,
            angle.leaderTo,
            labelText
          );
          if (clippedStart) {
            leaderLines.push({
              key: `angle-leader-${index}`,
              from: clippedStart,
              to: angle.leaderTo,
              stroke: isSpotlighted ? SPOTLIGHT_STROKE : LEADER_LINE_STROKE,
              strokeWidth: isSpotlighted ? 1.6 : 1.15,
              opacity: isMuted ? MUTED_OPACITY : 0.85,
            });
          }
        }
        angleLabels.push({
          key: `angle-label-${index}`,
          x: angle.labelAnchor.x,
          y: angle.labelAnchor.y,
          text: labelText,
          fill: labelFill,
          fontSize: 14,
          fontWeight: labelWeight,
          opacity: labelOpacity,
        });
      } else {
        const labelR = isLabelOnlyArc
          ? (angle.labelRadius ?? Math.max(20, angle.radius))
          : (angle.labelRadius ?? angle.radius + 16);
        angleLabels.push({
          key: `angle-label-${index}`,
          x: vertex.x + bisector.x * labelR,
          y: vertex.y + bisector.y * labelR,
          text: labelText,
          fill: labelFill,
          fontSize: 14,
          fontWeight: labelWeight,
          opacity: labelOpacity,
        });
      }
    }

    if (isLabelOnlyArc) {
      return null;
    }

    const markerKind = angle.marker ?? "none";
    const hasMarker = markerKind === "dot" || markerKind === "cross";
    const subLabelText = angle.subLabel?.trim() ?? "";
    const hasSubLabel = subLabelText.length > 0;

    const markerDist = hasSubLabel
      ? Math.max(8, angle.radius * 0.42)
      : angle.radius * 0.58;
    const subLabelDist = hasMarker
      ? Math.max(markerDist + 9, angle.radius * 0.7)
      : Math.max(12, angle.radius * 0.6);

    const markerPos: Vec2 = {
      x: vertex.x + bisector.x * markerDist,
      y: vertex.y + bisector.y * markerDist,
    };
    const subLabelPos: Vec2 = {
      x: vertex.x + bisector.x * subLabelDist,
      y: vertex.y + bisector.y * subLabelDist,
    };

    const crossHalf = 2.75;
    const crossStrokeWidth = isSpotlighted ? 2.3 : 1.6;
    const markerElement = hasMarker ? (
      markerKind === "dot" ? (
        <circle
          cx={fmt(markerPos.x)}
          cy={fmt(markerPos.y)}
          r={2.8}
          fill={strokeColor}
        />
      ) : (
        <g>
          <line
            x1={fmt(markerPos.x - crossHalf)}
            y1={fmt(markerPos.y - crossHalf)}
            x2={fmt(markerPos.x + crossHalf)}
            y2={fmt(markerPos.y + crossHalf)}
            stroke={strokeColor}
            strokeWidth={crossStrokeWidth}
            strokeLinecap="round"
          />
          <line
            x1={fmt(markerPos.x - crossHalf)}
            y1={fmt(markerPos.y + crossHalf)}
            x2={fmt(markerPos.x + crossHalf)}
            y2={fmt(markerPos.y - crossHalf)}
            stroke={strokeColor}
            strokeWidth={crossStrokeWidth}
            strokeLinecap="round"
          />
        </g>
      )
    ) : null;

    const subLabelElement = hasSubLabel ? (
      <text
        x={fmt(subLabelPos.x)}
        y={fmt(subLabelPos.y)}
        textAnchor="middle"
        dominantBaseline="central"
        fontFamily={LABEL_TEXT_FONT}
        fontSize={11.5}
        fontWeight={600}
        fill={isSpotlighted ? SPOTLIGHT_STROKE : "#1e293b"}
        stroke="#ffffff"
        strokeWidth={3}
        strokeLinejoin="round"
        style={{ paintOrder: "stroke" }}
      >
        {subLabelText}
      </text>
    ) : null;

    if (angle.kind === "right") {
      const size = Math.min(angle.radius, 14);
      const c1: Vec2 = {
        x: vertex.x + r1.u.x * size,
        y: vertex.y + r1.u.y * size,
      };
      const corner: Vec2 = {
        x: vertex.x + (r1.u.x + r2.u.x) * size,
        y: vertex.y + (r1.u.y + r2.u.y) * size,
      };
      const c2: Vec2 = {
        x: vertex.x + r2.u.x * size,
        y: vertex.y + r2.u.y * size,
      };

      const squareFillPoints = `${fmt(vertex.x)},${fmt(vertex.y)} ${fmt(c1.x)},${fmt(c1.y)} ${fmt(corner.x)},${fmt(corner.y)} ${fmt(c2.x)},${fmt(c2.y)}`;
      const squareStrokePath = `M ${fmt(c1.x)} ${fmt(c1.y)} L ${fmt(corner.x)} ${fmt(corner.y)} L ${fmt(c2.x)} ${fmt(c2.y)}`;

      return (
        <g
          key={`${angle.id || "angle"}-${index}`}
          opacity={isMuted ? MUTED_OPACITY : undefined}
        >
          <polygon
            points={squareFillPoints}
            fill={sectorFill ?? RIGHT_ANGLE_STANDARD_FILL}
            stroke="none"
          />
          <path
            d={squareStrokePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinejoin="miter"
          />
          {markerElement}
          {subLabelElement}
        </g>
      );
    }

    const sweepFlag = delta >= 0 ? 1 : 0;
    const radii = computeArcRadii(angle.radius, angle.arcCount ?? 1);
    const outerRadius = radii[radii.length - 1];
    const outerStart: Vec2 = {
      x: vertex.x + r1.u.x * outerRadius,
      y: vertex.y + r1.u.y * outerRadius,
    };
    const outerEnd: Vec2 = {
      x: vertex.x + r2.u.x * outerRadius,
      y: vertex.y + r2.u.y * outerRadius,
    };
    const sectorPath = `M ${fmt(vertex.x)} ${fmt(vertex.y)} L ${fmt(outerStart.x)} ${fmt(outerStart.y)} A ${fmt(outerRadius)} ${fmt(outerRadius)} 0 0 ${sweepFlag} ${fmt(outerEnd.x)} ${fmt(outerEnd.y)} Z`;

    return (
      <g
        key={angle.id ?? `angle-${index}`}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        {sectorFill ? (
          <path d={sectorPath} fill={sectorFill} stroke="none" />
        ) : null}
        {radii.map((r, arcIdx) => {
          const sx = vertex.x + r1.u.x * r;
          const sy = vertex.y + r1.u.y * r;
          const ex = vertex.x + r2.u.x * r;
          const ey = vertex.y + r2.u.y * r;
          const arcPath = `M ${fmt(sx)} ${fmt(sy)} A ${fmt(r)} ${fmt(r)} 0 0 ${sweepFlag} ${fmt(ex)} ${fmt(ey)}`;
          return (
            <path
              key={`angle-${index}-arc-${arcIdx}`}
              d={arcPath}
              fill="none"
              stroke={strokeColor}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
            />
          );
        })}
        {markerElement}
        {subLabelElement}
      </g>
    );
  });

  const segmentElements = segments.map((seg, index) => {
    const pFrom = pointsMap[seg.from];
    const pTo = pointsMap[seg.to];
    if (!pFrom || !pTo) {
      return null;
    }

    const vec = unitVector(pFrom, pTo);
    if (!vec) {
      return null;
    }

    const { u, length: baseLength } = vec;
    const perp: Vec2 = { x: -u.y, y: u.x };
    const extStart = seg.extendStart ?? 0;
    const extEnd = seg.extendEnd ?? 0;

    const extStartPt: Vec2 = {
      x: pFrom.x - u.x * extStart,
      y: pFrom.y - u.y * extStart,
    };
    const extEndPt: Vec2 = {
      x: pTo.x + u.x * extEnd,
      y: pTo.y + u.y * extEnd,
    };

    const hasStartArrow = seg.arrows === "start" || seg.arrows === "both";
    const hasEndArrow = seg.arrows === "end" || seg.arrows === "both";
    const totalLength = baseLength + extStart + extEnd;
    const arrowInset = totalLength > 18 ? 6 : 0;

    const lineStart: Vec2 = hasStartArrow
      ? {
          x: extStartPt.x + u.x * arrowInset,
          y: extStartPt.y + u.y * arrowInset,
        }
      : extStartPt;

    const lineEnd: Vec2 = hasEndArrow
      ? {
          x: extEndPt.x - u.x * arrowInset,
          y: extEndPt.y - u.y * arrowInset,
        }
      : extEndPt;

    const mid: Vec2 = {
      x: (pFrom.x + pTo.x) / 2,
      y: (pFrom.y + pTo.y) / 2,
    };

    const parallelCount = Math.min(
      Math.max(Math.round(seg.parallelMarks ?? 0), 0),
      2
    );
    const tickCount = Math.min(Math.max(Math.round(seg.tickMarks ?? 0), 0), 3);
    const explicitParallelT =
      typeof seg.parallelMarkT === "number" &&
      Number.isFinite(seg.parallelMarkT)
        ? seg.parallelMarkT
        : null;
    const explicitTickT =
      typeof seg.tickMarkT === "number" && Number.isFinite(seg.tickMarkT)
        ? seg.tickMarkT
        : null;
    const tParallel = explicitParallelT ?? 0.5;
    const tTick = explicitTickT ?? 0.5;

    const bothMarks = parallelCount > 0 && tickCount > 0;
    const autoSeparate =
      bothMarks && explicitParallelT === null && explicitTickT === null;
    const markSeparation = autoSeparate ? Math.min(10, baseLength * 0.18) : 0;

    const tickBase: Vec2 = {
      x: pFrom.x + (pTo.x - pFrom.x) * tTick,
      y: pFrom.y + (pTo.y - pFrom.y) * tTick,
    };
    const parallelBase: Vec2 = {
      x: pFrom.x + (pTo.x - pFrom.x) * tParallel,
      y: pFrom.y + (pTo.y - pFrom.y) * tParallel,
    };

    const tickCentre: Vec2 = {
      x: tickBase.x - u.x * markSeparation,
      y: tickBase.y - u.y * markSeparation,
    };
    const parallelCentre: Vec2 = {
      x: parallelBase.x + u.x * markSeparation,
      y: parallelBase.y + u.y * markSeparation,
    };

    const isSpotlighted =
      isSpotlightMode && Boolean(seg.id && spotlightSet.has(seg.id));
    const isMuted = isSpotlightMode && !isSpotlighted;

    const isDashed = seg.style === "dashed";
    const isInternal = seg.style === "internal";
    const baseSegStrokeColor =
      isDashed || isInternal ? SECONDARY_STROKE_INK : STROKE_INK;
    const baseSegStrokeWidth = isDashed ? 1.65 : isInternal ? 1.4 : 1.9;
    const segStrokeDasharray = isDashed ? "5 4" : undefined;

    const segStrokeColor = isSpotlighted
      ? SPOTLIGHT_STROKE
      : isMuted
        ? ANGLE_STANDARD_STROKE
        : baseSegStrokeColor;
    const segStrokeWidth = isSpotlighted
      ? baseSegStrokeWidth + 0.7
      : baseSegStrokeWidth;
    const chevronStrokeWidth = isSpotlighted ? 2.45 : 1.85;
    const tickStrokeWidth = isSpotlighted ? 2.45 : 1.75;

    if (seg.label && seg.label.trim().length > 0) {
      segmentLabels.push({
        key: `seg-label-${index}`,
        x: mid.x + (seg.labelOffset?.dx ?? 0),
        y: mid.y + (seg.labelOffset?.dy ?? 0),
        text: seg.label.trim(),
        fill: isSpotlighted
          ? SPOTLIGHT_STROKE
          : isMuted
            ? ANGLE_STANDARD_STROKE
            : "#1e293b",
        fontSize: 14,
        fontWeight: isSpotlighted ? 600 : 500,
        opacity: isMuted ? MUTED_OPACITY : undefined,
        halo: seg.labelHalo === true,
      });
    }

    return (
      <g
        key={`${seg.id || "segment"}-${index}`}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        <line
          x1={fmt(lineStart.x)}
          y1={fmt(lineStart.y)}
          x2={fmt(lineEnd.x)}
          y2={fmt(lineEnd.y)}
          stroke={segStrokeColor}
          strokeWidth={segStrokeWidth}
          strokeLinecap="round"
          strokeDasharray={segStrokeDasharray}
        />

        {hasStartArrow ? (
          <polygon
            points={buildArrowheadPoints(extStartPt, { x: -u.x, y: -u.y })}
            fill={segStrokeColor}
          />
        ) : null}

        {hasEndArrow ? (
          <polygon
            points={buildArrowheadPoints(extEndPt, u)}
            fill={segStrokeColor}
          />
        ) : null}

        {parallelCount > 0
          ? getParallelOffsets(parallelCount).map((offset, markIdx) => {
              const wingLength = 6.5;
              const wingSpread = 4.2;
              const c: Vec2 = {
                x: parallelCentre.x + u.x * offset,
                y: parallelCentre.y + u.y * offset,
              };
              const tip: Vec2 = {
                x: c.x + u.x * (wingLength / 2),
                y: c.y + u.y * (wingLength / 2),
              };
              const bl: Vec2 = {
                x: tip.x - u.x * wingLength + perp.x * wingSpread,
                y: tip.y - u.y * wingLength + perp.y * wingSpread,
              };
              const br: Vec2 = {
                x: tip.x - u.x * wingLength - perp.x * wingSpread,
                y: tip.y - u.y * wingLength - perp.y * wingSpread,
              };
              const d = `M ${fmt(bl.x)} ${fmt(bl.y)} L ${fmt(tip.x)} ${fmt(tip.y)} L ${fmt(br.x)} ${fmt(br.y)}`;
              return (
                <path
                  key={`seg-${index}-parallel-${markIdx}`}
                  d={d}
                  fill="none"
                  stroke={segStrokeColor}
                  strokeWidth={chevronStrokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              );
            })
          : null}

        {tickCount > 0
          ? getTickOffsets(tickCount).map((offset, tickIdx) => {
              const c: Vec2 = {
                x: tickCentre.x + u.x * offset,
                y: tickCentre.y + u.y * offset,
              };
              const halfLen = 5;
              return (
                <line
                  key={`seg-${index}-tick-${tickIdx}`}
                  x1={fmt(c.x - perp.x * halfLen)}
                  y1={fmt(c.y - perp.y * halfLen)}
                  x2={fmt(c.x + perp.x * halfLen)}
                  y2={fmt(c.y + perp.y * halfLen)}
                  stroke={segStrokeColor}
                  strokeWidth={tickStrokeWidth}
                  strokeLinecap="round"
                />
              );
            })
          : null}
      </g>
    );
  });

  const pointEntries = Object.entries(pointsMap);

  return (
    <figure
      className={
        className
          ? `m-0 min-w-0 max-w-full ${className}`
          : "m-0 min-w-0 max-w-full"
      }
    >
      <svg
        viewBox={`0 0 ${spec.viewBox.width} ${spec.viewBox.height}`}
        width="100%"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={spec.altText}
        style={{
          maxWidth: `min(100%, ${maxSvgWidth}px)`,
          aspectRatio: `${spec.viewBox.width} / ${spec.viewBox.height}`,
        }}
        className="w-full h-auto max-w-full mx-auto block select-none"
      >
        {/* Layer 1: Polygons */}
        <g data-layer="polygons">
          {polygons.map((polygon, index) => {
            const pts = polygon.vertices
              .map((vertexId) => pointsMap[vertexId])
              .filter((pt): pt is DiagramPoint => Boolean(pt));
            if (pts.length < 3) {
              return null;
            }
            const pointsAttr = pts
              .map((pt) => `${fmt(pt.x)},${fmt(pt.y)}`)
              .join(" ");
            return (
              <polygon
                key={`polygon-${index}`}
                points={pointsAttr}
                fill={polygon.fill || DEFAULT_POLYGON_FILL}
                stroke="none"
              />
            );
          })}
        </g>

        {/* Layer 2: Angles (sectors, arcs, right-angle squares, markers, subLabels) */}
        <g data-layer="angles">{angleElements}</g>

        {/* Layer 3: Segments (lines, arrows, parallel chevrons, tick marks) */}
        <g data-layer="segments">{segmentElements}</g>

        {/* Layer 4: Points */}
        <g data-layer="points">
          {pointEntries.map(([pointId, point]) => {
            if (!point.showDot) {
              return null;
            }
            if (point.hideLabel === true) {
              return (
                <circle
                  key={`dot-${pointId}`}
                  cx={fmt(point.x)}
                  cy={fmt(point.y)}
                  r={JOINT_DOT_RADIUS}
                  fill={STROKE_INK}
                />
              );
            }
            return (
              <circle
                key={`dot-${pointId}`}
                cx={fmt(point.x)}
                cy={fmt(point.y)}
                r={3.2}
                fill={STROKE_INK}
                stroke="#ffffff"
                strokeWidth={1.25}
              />
            );
          })}
        </g>

        {/* Layer 4b: Pattern Dots */}
        {dots.length > 0 ? (
          <g data-layer="dots">
            {dots.map((dot, index) => {
              const dotFill = dot.fill || defaultDotFill;
              const dotStroke = dot.stroke || defaultDotStroke;
              const dotRadius =
                typeof dot.r === "number" && Number.isFinite(dot.r) && dot.r > 0
                  ? dot.r
                  : DEFAULT_DOT_RADIUS;
              return (
                <circle
                  key={`pattern-dot-${index}`}
                  cx={fmt(dot.x)}
                  cy={fmt(dot.y)}
                  r={fmt(dotRadius)}
                  fill={dotFill}
                  stroke={dotStroke}
                  strokeWidth={dotStroke === "none" ? 0 : 1.25}
                />
              );
            })}
          </g>
        ) : null}

        {/* Layer 5: Leader lines and haloed text labels */}
        <g data-layer="labels">
          {leaderLines.map((leader) => (
            <g key={leader.key} opacity={leader.opacity}>
              <line
                x1={fmt(leader.from.x)}
                y1={fmt(leader.from.y)}
                x2={fmt(leader.to.x)}
                y2={fmt(leader.to.y)}
                stroke={leader.stroke}
                strokeWidth={leader.strokeWidth}
                strokeLinecap="round"
              />
              <circle
                cx={fmt(leader.to.x)}
                cy={fmt(leader.to.y)}
                r={1.8}
                fill={leader.stroke}
              />
            </g>
          ))}

          {angleLabels.map((lbl) => (
            <text
              key={lbl.key}
              x={fmt(lbl.x)}
              y={fmt(lbl.y)}
              opacity={lbl.opacity}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={LABEL_TEXT_FONT}
              fontSize={lbl.fontSize}
              fontWeight={lbl.fontWeight}
              fill={lbl.fill}
              stroke="#ffffff"
              strokeWidth={4}
              strokeLinejoin="round"
              style={{ paintOrder: "stroke" }}
            >
              {lbl.text}
            </text>
          ))}

          {segmentLabels.map((lbl) => {
            if (lbl.halo) {
              const padX = 4;
              const padY = 3;
              const textWidth = estimateSegmentLabelWidth(
                lbl.text,
                lbl.fontSize
              );
              const rectWidth = Math.max(18, textWidth + padX * 2);
              const rectHeight = lbl.fontSize + padY * 2;
              return (
                <g key={lbl.key} opacity={lbl.opacity} data-label-halo="true">
                  <rect
                    x={fmt(lbl.x - rectWidth / 2)}
                    y={fmt(lbl.y - rectHeight / 2)}
                    width={fmt(rectWidth)}
                    height={fmt(rectHeight)}
                    rx={4}
                    ry={4}
                    fill="#ffffff"
                    stroke="#e2e8f0"
                    strokeWidth={0.75}
                  />
                  <text
                    x={fmt(lbl.x)}
                    y={fmt(lbl.y)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={LABEL_TEXT_FONT}
                    fontSize={lbl.fontSize}
                    fontWeight={lbl.fontWeight}
                    fill={lbl.fill}
                  >
                    {lbl.text}
                  </text>
                </g>
              );
            }
            return (
              <text
                key={lbl.key}
                x={fmt(lbl.x)}
                y={fmt(lbl.y)}
                opacity={lbl.opacity}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily={LABEL_TEXT_FONT}
                fontSize={lbl.fontSize}
                fontWeight={lbl.fontWeight}
                fill={lbl.fill}
                stroke="#ffffff"
                strokeWidth={4}
                strokeLinejoin="round"
                style={{ paintOrder: "stroke" }}
              >
                {lbl.text}
              </text>
            );
          })}

          {pointEntries.map(([pointId, point]) => {
            if (
              point.hideLabel === true ||
              !point.label ||
              point.label.trim().length === 0
            ) {
              return null;
            }
            const lx = point.x + (point.labelOffset?.dx ?? 0);
            const ly = point.y + (point.labelOffset?.dy ?? 0);
            return (
              <text
                key={`point-label-${pointId}`}
                x={fmt(lx)}
                y={fmt(ly)}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily={LABEL_TEXT_FONT}
                fontSize={14}
                fontWeight={500}
                fill={STROKE_INK}
                stroke="#ffffff"
                strokeWidth={4}
                strokeLinejoin="round"
                style={{ paintOrder: "stroke" }}
              >
                {point.label}
              </text>
            );
          })}
        </g>

        {/* Layer 6: Pattern Captions */}
        {captions.length > 0 ? (
          <g data-layer="captions">
            {captions.map((cap, index) => {
              const captionText = cap.text?.trim();
              if (!captionText) {
                return null;
              }
              return (
                <text
                  key={`caption-${index}`}
                  x={fmt(cap.x)}
                  y={fmt(cap.y)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily={LABEL_TEXT_FONT}
                  fontSize={cap.fontSize ?? 13}
                  fontWeight={600}
                  fill={captionFill}
                >
                  {captionText}
                </text>
              );
            })}
          </g>
        ) : null}
      </svg>

      {spec.notToScale ? (
        <figcaption className="mt-2 text-center text-xs italic text-slate-500">
          Diagram not drawn to scale.
        </figcaption>
      ) : null}
    </figure>
  );
}

export default GeometryDiagram;
