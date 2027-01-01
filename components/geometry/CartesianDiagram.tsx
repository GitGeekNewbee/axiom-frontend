import React from "react";
import {
  computeAxesSvgCoords,
  DEFAULT_CARTESIAN_PLOT_AREA,
  formatSaCoord,
  formatSaNumber,
  generateAxisTicks,
  projectMathToSvg,
  type CartesianColorRole,
  type CartesianDiagramSpec,
  type CartesianPoint2D,
  type CartesianTextAnchor,
} from "@/lib/cartesianSpec";

export type { CartesianDiagramSpec };

export interface CartesianDiagramProps {
  spec: CartesianDiagramSpec;
  className?: string;
  activeHighlightIds?: string[];
  theme?: "light" | "slate";
}

interface Vec2 {
  x: number;
  y: number;
}

interface LeaderItem {
  key: string;
  from: Vec2;
  to: Vec2;
  stroke: string;
  strokeWidth: number;
  opacity?: number;
}

interface LabelItem {
  key: string;
  x: number;
  y: number;
  text: string;
  fill: string;
  fontSize: number;
  fontWeight: number;
  fontStyle?: "normal" | "italic";
  halo: boolean;
  pill?: boolean;
  pillBorder?: string;
  textAnchor?: CartesianTextAnchor;
  opacity?: number;
}

// Calibrated font and geometry constants matching axiom-math-engine _cartesian_layout.py.
const CARTESIAN_LABEL_FONT_SIZE = 11.5;
const CARTESIAN_TICK_FONT_SIZE = 10;
const CARTESIAN_AXIS_NAME_FONT_SIZE = 12;
const CARTESIAN_ORIGIN_FONT_SIZE = 9.5;
const CARTESIAN_POINT_DOT_RADIUS = 4.5;
const MUTED_OPACITY = 0.38;
const AXIS_OVERHANG_PX = 6;
const TICK_HALF_LEN_PX = 3.5;

const LABEL_FONT_FAMILY =
  "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

const ROLE_COLORS: Record<
  CartesianColorRole,
  { stroke: string; label: string; pillBorder: string }
> = {
  primary: {
    stroke: "#4f46e5",
    label: "#3730a3",
    pillBorder: "#c7d2fe",
  },
  secondary: {
    stroke: "#0f766e",
    label: "#115e59",
    pillBorder: "#99f6e4",
  },
  accent: {
    stroke: "#d97706",
    label: "#92400e",
    pillBorder: "#fde68a",
  },
  muted: {
    stroke: "#64748b",
    label: "#475569",
    pillBorder: "#cbd5e1",
  },
};

const SPOTLIGHT_STROKE = "#4338ca";
const AXIS_INK = "#1e293b";
const MAJOR_GRID_STROKE = "#e2e8f0";
const MINOR_GRID_STROKE = "#f1f5f9";
const PLOT_BORDER_STROKE = "#cbd5e1";
const TICK_TEXT_FILL = "#334155";
const LEADER_STROKE = "#64748b";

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

function buildArrowheadPoints(
  tip: Vec2,
  dir: Vec2,
  headLen = 8,
  notchLen = 6,
  halfWidth = 3.5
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

function estimateLabelWidth(text: string, fontSize: number): number {
  let width = 0;
  for (const ch of text) {
    if (",.'`:;ilI|!".includes(ch)) {
      width += fontSize * 0.35;
    } else if ("1°()[]-– ".includes(ch)) {
      width += fontSize * 0.48;
    } else if ("WMm+=×÷%@Δ".includes(ch)) {
      width += fontSize * 0.78;
    } else {
      width += fontSize * 0.6;
    }
  }
  return Math.max(fontSize * 0.75, width * 1.1);
}

function clipLeaderToLabelBox(
  labelCenter: Vec2,
  leaderTarget: Vec2,
  labelText: string,
  fontSize: number,
  textAnchor: CartesianTextAnchor = "middle"
): Vec2 | null {
  const halfW = Math.max(10, estimateLabelWidth(labelText, fontSize) / 2 + 3);
  const halfH = fontSize * 0.65 + 2;
  const boxCenterX =
    textAnchor === "start"
      ? labelCenter.x + halfW
      : textAnchor === "end"
        ? labelCenter.x - halfW
        : labelCenter.x;
  const dx = leaderTarget.x - boxCenterX;
  const dy = leaderTarget.y - labelCenter.y;

  if (Math.abs(dx) <= halfW && Math.abs(dy) <= halfH) {
    return null;
  }

  const sx =
    Math.abs(dx) > 1e-6 ? halfW / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const sy =
    Math.abs(dy) > 1e-6 ? halfH / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const scale = Math.min(sx, sy);

  return {
    x: boxCenterX + dx * scale,
    y: labelCenter.y + dy * scale,
  };
}

function resolveRoleColors(role: CartesianColorRole | undefined) {
  return ROLE_COLORS[role ?? "primary"] ?? ROLE_COLORS.primary;
}

export function CartesianDiagram({
  spec,
  className,
  activeHighlightIds,
  theme = "light",
}: CartesianDiagramProps) {
  if (
    !spec ||
    spec.kind !== "cartesian" ||
    !spec.viewBox ||
    !Number.isFinite(spec.viewBox.width) ||
    !Number.isFinite(spec.viewBox.height) ||
    spec.viewBox.width <= 0 ||
    spec.viewBox.height <= 0 ||
    !spec.domain ||
    spec.domain.xMin >= spec.domain.xMax ||
    spec.domain.yMin >= spec.domain.yMax
  ) {
    return null;
  }

  const plotArea = spec.plotArea ?? DEFAULT_CARTESIAN_PLOT_AREA;
  const domain = spec.domain;
  const axes = spec.axes;
  const lines = spec.lines ?? [];
  const points = spec.points ?? [];
  const annotations = spec.annotations ?? [];
  const polygons = spec.polygons ?? [];
  const vectors = spec.vectors ?? [];

  const toSvg = (pt: CartesianPoint2D): Vec2 =>
    projectMathToSvg(pt.x, pt.y, domain, plotArea);

  const { axisX, axisY, originInside } = computeAxesSvgCoords(domain, plotArea);

  const xGridTicks = generateAxisTicks(domain.xMin, domain.xMax, domain.xStep);
  const yGridTicks = generateAxisTicks(domain.yMin, domain.yMax, domain.yStep);

  const xMinorTicks = axes.showMinorGrid
    ? generateAxisTicks(domain.xMin, domain.xMax, domain.xStep / 2)
    : [];
  const yMinorTicks = axes.showMinorGrid
    ? generateAxisTicks(domain.yMin, domain.yMax, domain.yStep / 2)
    : [];

  const xTickStep = axes.xTickStep ?? domain.xStep;
  const yTickStep = axes.yTickStep ?? domain.yStep;
  const xLabelTicks = generateAxisTicks(domain.xMin, domain.xMax, xTickStep);
  const yLabelTicks = generateAxisTicks(domain.yMin, domain.yMax, yTickStep);

  const spotlightSet =
    activeHighlightIds && activeHighlightIds.length > 0
      ? new Set(activeHighlightIds)
      : null;
  const isSpotlightMode = spotlightSet !== null;

  const isHighlightedId = (highlightId?: string, id?: string): boolean => {
    if (!spotlightSet) {
      return false;
    }
    if (highlightId && spotlightSet.has(highlightId)) {
      return true;
    }
    return Boolean(id && spotlightSet.has(id));
  };

  const leaders: LeaderItem[] = [];
  const labels: LabelItem[] = [];

  // Layer 2.5: Polygons (pre-image and image shapes with distinct fill/stroke/dash).
  const polygonElements = polygons.map((poly, idx) => {
    if (!poly.vertices || poly.vertices.length < 3) {
      return null;
    }
    const svgVertices = poly.vertices.map((vertex) => toSvg(vertex));
    const pointsAttr = svgVertices
      .map((vertex) => `${fmt(vertex.x)},${fmt(vertex.y)}`)
      .join(" ");

    const isSpotlighted = isHighlightedId(poly.highlightId, poly.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(poly.colorRole);
    const strokeColor = isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.stroke;
    const baseStrokeWidth =
      typeof poly.strokeWidth === "number" &&
      Number.isFinite(poly.strokeWidth) &&
      poly.strokeWidth > 0
        ? poly.strokeWidth
        : 2.0;
    const strokeWidth = isSpotlighted
      ? Math.max(baseStrokeWidth + 0.7, 2.7)
      : baseStrokeWidth;
    const dashArray = poly.style === "dashed" ? "6 4" : undefined;
    const fillOpacity =
      typeof poly.fillOpacity === "number" && Number.isFinite(poly.fillOpacity)
        ? Math.max(0, Math.min(0.5, poly.fillOpacity))
        : 0.12;

    const polyLabel = poly.label?.trim() ?? "";
    if (polyLabel.length > 0) {
      const centroid = svgVertices.reduce(
        (acc, v) => ({
          x: acc.x + v.x / svgVertices.length,
          y: acc.y + v.y / svgVertices.length,
        }),
        { x: 0, y: 0 }
      );
      const labelPos: Vec2 = poly.labelPosition ?? centroid;
      labels.push({
        key: `poly-label-${poly.id}-${idx}`,
        x: labelPos.x,
        y: labelPos.y,
        text: polyLabel,
        fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: 600,
        halo: poly.labelHalo !== false,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    return (
      <g
        key={`poly-${poly.id}-${idx}`}
        data-polygon-id={poly.id}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        <polygon
          points={pointsAttr}
          fill={strokeColor}
          fillOpacity={fillOpacity}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={dashArray}
          strokeLinejoin="round"
        />
      </g>
    );
  });

  // Layer 3.5: Vectors & enlargement rays (unidirectional segments with single end arrowhead).
  const vectorElements = vectors.map((vecSpec, idx) => {
    const pFrom = toSvg(vecSpec.fromPoint);
    const pTo = toSvg(vecSpec.toPoint);
    const dir = unitVector(pFrom, pTo);
    if (!dir) {
      return null;
    }

    const { u, length } = dir;
    const isSpotlighted = isHighlightedId(vecSpec.highlightId, vecSpec.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(vecSpec.colorRole ?? "muted");
    const strokeColor = isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.stroke;
    const isDashed = (vecSpec.style ?? "dashed") === "dashed";
    const defaultWidth = isDashed ? 1.5 : 2.0;
    const baseWidth =
      typeof vecSpec.strokeWidth === "number" &&
      Number.isFinite(vecSpec.strokeWidth) &&
      vecSpec.strokeWidth > 0
        ? vecSpec.strokeWidth
        : defaultWidth;
    const strokeWidth = isSpotlighted ? baseWidth + 0.6 : baseWidth;
    const dashArray = isDashed ? "5 3.5" : undefined;
    const showArrowEnd = vecSpec.arrowEnd !== false;

    const arrowInset = showArrowEnd && length > 12 ? 5.5 : 0;
    const endPt: Vec2 = {
      x: pTo.x - u.x * arrowInset,
      y: pTo.y - u.y * arrowInset,
    };

    const labelText = vecSpec.label?.trim() ?? "";
    if (labelText.length > 0) {
      const midX = (pFrom.x + pTo.x) / 2;
      const midY = (pFrom.y + pTo.y) / 2;
      let perpX = -u.y;
      let perpY = u.x;
      if (perpY > 1e-6 || (Math.abs(perpY) <= 1e-6 && perpX < 0)) {
        perpX = -perpX;
        perpY = -perpY;
      }
      const labelOffsetPx = 11;
      labels.push({
        key: `vec-label-${vecSpec.id}-${idx}`,
        x: midX + perpX * labelOffsetPx,
        y: midY + perpY * labelOffsetPx,
        text: labelText,
        fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: 600,
        halo: vecSpec.labelHalo !== false,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    return (
      <g
        key={`vec-${vecSpec.id}-${idx}`}
        data-vector-id={vecSpec.id}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        <line
          x1={fmt(pFrom.x)}
          y1={fmt(pFrom.y)}
          x2={fmt(endPt.x)}
          y2={fmt(endPt.y)}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={dashArray}
          strokeLinecap="round"
        />
        {showArrowEnd ? (
          <polygon
            points={buildArrowheadPoints(pTo, u)}
            fill={strokeColor}
          />
        ) : null}
      </g>
    );
  });

  // Layer 3: Gradient triangles (draw dashed legs + right-angle square; queue rise/run labels).
  const gradientTriangleElements = annotations.map((ann, idx) => {
    if (ann.type !== "gradient_triangle") {
      return null;
    }
    const pFrom = toSvg(ann.fromPoint);
    const pTo = toSvg(ann.toPoint);
    const cornerMath: CartesianPoint2D =
      ann.corner === "horizontal_first"
        ? { x: ann.toPoint.x, y: ann.fromPoint.y }
        : { x: ann.fromPoint.x, y: ann.toPoint.y };
    const pCorner = toSvg(cornerMath);

    const isSpotlighted = isHighlightedId(ann.highlightId, ann.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(ann.colorRole);
    const strokeColor = isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.stroke;
    const strokeWidth = isSpotlighted ? 2.2 : 1.55;

    // Right-angle square at pCorner oriented toward pFrom and pTo.
    let rightAnglePath: string | null = null;
    if (ann.showRightAngle) {
      const v1 = unitVector(pCorner, pFrom);
      const v2 = unitVector(pCorner, pTo);
      if (v1 && v2) {
        const sqSize = Math.min(8, v1.length * 0.3, v2.length * 0.3);
        if (sqSize >= 3.5) {
          const c1: Vec2 = {
            x: pCorner.x + v1.u.x * sqSize,
            y: pCorner.y + v1.u.y * sqSize,
          };
          const cMid: Vec2 = {
            x: pCorner.x + (v1.u.x + v2.u.x) * sqSize,
            y: pCorner.y + (v1.u.y + v2.u.y) * sqSize,
          };
          const c2: Vec2 = {
            x: pCorner.x + v2.u.x * sqSize,
            y: pCorner.y + v2.u.y * sqSize,
          };
          rightAnglePath = `M ${fmt(c1.x)} ${fmt(c1.y)} L ${fmt(cMid.x)} ${fmt(cMid.y)} L ${fmt(c2.x)} ${fmt(c2.y)}`;
        }
      }
    }

    // Queue rise and run labels.
    const riseLegStart = ann.corner === "horizontal_first" ? pCorner : pFrom;
    const riseLegEnd = ann.corner === "horizontal_first" ? pTo : pCorner;
    const runLegStart = ann.corner === "horizontal_first" ? pFrom : pCorner;
    const runLegEnd = ann.corner === "horizontal_first" ? pCorner : pTo;

    if (ann.riseLabel && ann.riseLabel.trim().length > 0) {
      const pos = ann.riseLabelPosition ?? {
        x: (riseLegStart.x + riseLegEnd.x) / 2 + 14,
        y: (riseLegStart.y + riseLegEnd.y) / 2,
      };
      labels.push({
        key: `gt-rise-${ann.id}-${idx}`,
        x: pos.x,
        y: pos.y,
        text: ann.riseLabel.trim(),
        fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: 600,
        halo: ann.labelHalo !== false,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    if (ann.runLabel && ann.runLabel.trim().length > 0) {
      const pos = ann.runLabelPosition ?? {
        x: (runLegStart.x + runLegEnd.x) / 2,
        y: (runLegStart.y + runLegEnd.y) / 2 + 13,
      };
      labels.push({
        key: `gt-run-${ann.id}-${idx}`,
        x: pos.x,
        y: pos.y,
        text: ann.runLabel.trim(),
        fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: 600,
        halo: ann.labelHalo !== false,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    return (
      <g
        key={`gt-${ann.id}-${idx}`}
        data-annotation-id={ann.id}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        <line
          x1={fmt(pFrom.x)}
          y1={fmt(pFrom.y)}
          x2={fmt(pCorner.x)}
          y2={fmt(pCorner.y)}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
        <line
          x1={fmt(pCorner.x)}
          y1={fmt(pCorner.y)}
          x2={fmt(pTo.x)}
          y2={fmt(pTo.y)}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray="4 3"
          strokeLinecap="round"
        />
        {rightAnglePath ? (
          <path
            d={rightAnglePath}
            fill="none"
            stroke={strokeColor}
            strokeWidth={1.25}
            strokeLinejoin="miter"
          />
        ) : null}
      </g>
    );
  });

  // Queue callout annotations into the top label layer.
  annotations.forEach((ann, idx) => {
    if (ann.type !== "callout" || !ann.text || !ann.text.trim()) {
      return;
    }
    const isSpotlighted = isHighlightedId(ann.highlightId, ann.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(ann.colorRole);
    const text = ann.text.trim();

    const targetSvg =
      ann.leaderTo ?? (ann.anchorMath ? toSvg(ann.anchorMath) : undefined);

    if (targetSvg) {
      const clippedStart = clipLeaderToLabelBox(
        ann.position,
        targetSvg,
        text,
        CARTESIAN_LABEL_FONT_SIZE
      );
      if (clippedStart) {
        leaders.push({
          key: `callout-leader-${ann.id}-${idx}`,
          from: clippedStart,
          to: targetSvg,
          stroke: isSpotlighted ? SPOTLIGHT_STROKE : LEADER_STROKE,
          strokeWidth: isSpotlighted ? 1.5 : 1.1,
          opacity: isMuted ? MUTED_OPACITY : 0.85,
        });
      }
    }

    labels.push({
      key: `callout-label-${ann.id}-${idx}`,
      x: ann.position.x,
      y: ann.position.y,
      text,
      fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
      fontSize: CARTESIAN_LABEL_FONT_SIZE,
      fontWeight: 600,
      halo: ann.labelHalo !== false,
      pill: ann.labelHalo !== false,
      pillBorder: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.pillBorder,
      opacity: isMuted ? MUTED_OPACITY : undefined,
    });
  });

  // Layer 4: Lines (clipped segments/infinite lines with optional arrowheads & equation labels).
  const lineElements = lines.map((line, idx) => {
    const p1 = toSvg(line.points[0]);
    const p2 = toSvg(line.points[1]);
    const vec = unitVector(p1, p2);
    if (!vec) {
      return null;
    }

    const { u, length } = vec;
    const isSpotlighted = isHighlightedId(line.highlightId, line.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(line.colorRole);
    const strokeColor = isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.stroke;
    const strokeWidth = isSpotlighted ? 2.8 : 2.1;
    const dashArray = line.style === "dashed" ? "6 4" : undefined;

    const arrowInset = line.arrows && length > 20 ? 5.5 : 0;
    const startPt: Vec2 = {
      x: p1.x + u.x * arrowInset,
      y: p1.y + u.y * arrowInset,
    };
    const endPt: Vec2 = {
      x: p2.x - u.x * arrowInset,
      y: p2.y - u.y * arrowInset,
    };

    const labelText = line.label?.trim() ?? "";
    if (labelText.length > 0) {
      const labelPos: Vec2 = line.labelPosition ?? {
        x: (p1.x + p2.x) / 2,
        y: (p1.y + p2.y) / 2 - 12,
      };
      if (line.leaderTo) {
        const clippedStart = clipLeaderToLabelBox(
          labelPos,
          line.leaderTo,
          labelText,
          CARTESIAN_LABEL_FONT_SIZE
        );
        if (clippedStart) {
          leaders.push({
            key: `line-leader-${line.id}-${idx}`,
            from: clippedStart,
            to: line.leaderTo,
            stroke: isSpotlighted ? SPOTLIGHT_STROKE : LEADER_STROKE,
            strokeWidth: isSpotlighted ? 1.5 : 1.1,
            opacity: isMuted ? MUTED_OPACITY : 0.85,
          });
        }
      }
      labels.push({
        key: `line-label-${line.id}-${idx}`,
        x: labelPos.x,
        y: labelPos.y,
        text: labelText,
        fill: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.label,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: 600,
        halo: line.labelHalo !== false,
        pill: line.labelHalo !== false,
        pillBorder: isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.pillBorder,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    return (
      <g
        key={`line-${line.id}-${idx}`}
        data-line-id={line.id}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        <line
          x1={fmt(startPt.x)}
          y1={fmt(startPt.y)}
          x2={fmt(endPt.x)}
          y2={fmt(endPt.y)}
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeDasharray={dashArray}
          strokeLinecap="round"
        />
        {line.arrows ? (
          <>
            <polygon
              points={buildArrowheadPoints(p1, { x: -u.x, y: -u.y })}
              fill={strokeColor}
            />
            <polygon
              points={buildArrowheadPoints(p2, u)}
              fill={strokeColor}
            />
          </>
        ) : null}
      </g>
    );
  });

  // Layer 5: Plotted points and coordinate labels.
  const pointElements = points.map((pt, idx) => {
    const svgPt = toSvg({ x: pt.x, y: pt.y });
    const isSpotlighted = isHighlightedId(pt.highlightId, pt.id);
    const isMuted = isSpotlightMode && !isSpotlighted;
    const rolePalette = resolveRoleColors(pt.colorRole);
    const color = isSpotlighted ? SPOTLIGHT_STROKE : rolePalette.stroke;
    const radius = isSpotlighted
      ? CARTESIAN_POINT_DOT_RADIUS + 0.8
      : CARTESIAN_POINT_DOT_RADIUS;

    const resolvedLabel =
      pt.label && pt.label.trim().length > 0
        ? pt.label.trim()
        : pt.showCoords
          ? formatSaCoord(pt.x, pt.y)
          : "";

    if (resolvedLabel.length > 0) {
      const labelPos: Vec2 =
        typeof pt.labelX === "number" &&
        Number.isFinite(pt.labelX) &&
        typeof pt.labelY === "number" &&
        Number.isFinite(pt.labelY)
          ? { x: pt.labelX, y: pt.labelY }
          : pt.labelOffset
            ? {
                x: svgPt.x + pt.labelOffset.dx,
                y: svgPt.y + pt.labelOffset.dy,
              }
            : { x: svgPt.x + 14, y: svgPt.y - 12 };

      const textAnchor = pt.textAnchor ?? "middle";

      if (pt.leaderTo) {
        const clippedStart = clipLeaderToLabelBox(
          labelPos,
          pt.leaderTo,
          resolvedLabel,
          CARTESIAN_LABEL_FONT_SIZE,
          textAnchor
        );
        if (clippedStart) {
          leaders.push({
            key: `pt-leader-${pt.id}-${idx}`,
            from: clippedStart,
            to: pt.leaderTo,
            stroke: isSpotlighted ? SPOTLIGHT_STROKE : LEADER_STROKE,
            strokeWidth: isSpotlighted ? 1.45 : 1.1,
            opacity: isMuted ? MUTED_OPACITY : 0.85,
          });
        }
      }

      labels.push({
        key: `pt-label-${pt.id}-${idx}`,
        x: labelPos.x,
        y: labelPos.y,
        text: resolvedLabel,
        fill: isSpotlighted ? SPOTLIGHT_STROKE : AXIS_INK,
        fontSize: CARTESIAN_LABEL_FONT_SIZE,
        fontWeight: isSpotlighted ? 700 : 600,
        halo: pt.labelHalo !== false,
        textAnchor,
        opacity: isMuted ? MUTED_OPACITY : undefined,
      });
    }

    const markerStyle = pt.marker ?? "filled";
    const crossArm = isSpotlighted ? 5.5 : 4.8;

    return (
      <g
        key={`pt-${pt.id}-${idx}`}
        data-point-id={pt.id}
        data-point-marker={markerStyle}
        opacity={isMuted ? MUTED_OPACITY : undefined}
      >
        {markerStyle === "cross" ? (
          <>
            <line
              x1={fmt(svgPt.x - crossArm)}
              y1={fmt(svgPt.y - crossArm)}
              x2={fmt(svgPt.x + crossArm)}
              y2={fmt(svgPt.y + crossArm)}
              stroke="#ffffff"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <line
              x1={fmt(svgPt.x - crossArm)}
              y1={fmt(svgPt.y + crossArm)}
              x2={fmt(svgPt.x + crossArm)}
              y2={fmt(svgPt.y - crossArm)}
              stroke="#ffffff"
              strokeWidth={4}
              strokeLinecap="round"
            />
            <line
              x1={fmt(svgPt.x - crossArm)}
              y1={fmt(svgPt.y - crossArm)}
              x2={fmt(svgPt.x + crossArm)}
              y2={fmt(svgPt.y + crossArm)}
              stroke={color}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            <line
              x1={fmt(svgPt.x - crossArm)}
              y1={fmt(svgPt.y + crossArm)}
              x2={fmt(svgPt.x + crossArm)}
              y2={fmt(svgPt.y - crossArm)}
              stroke={color}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
          </>
        ) : markerStyle === "ring" ? (
          <>
            <circle
              cx={fmt(svgPt.x)}
              cy={fmt(svgPt.y)}
              r={fmt(radius + 2.2)}
              fill="#ffffff"
              fillOpacity={0.85}
              stroke={color}
              strokeWidth={1.6}
            />
            <circle
              cx={fmt(svgPt.x)}
              cy={fmt(svgPt.y)}
              r={fmt(radius * 0.55)}
              fill={color}
            />
          </>
        ) : (
          <circle
            cx={fmt(svgPt.x)}
            cy={fmt(svgPt.y)}
            r={fmt(radius)}
            fill={markerStyle === "hollow" ? "#ffffff" : color}
            stroke={markerStyle === "hollow" ? color : "#ffffff"}
            strokeWidth={markerStyle === "hollow" ? 2 : 1.5}
          />
        )}
      </g>
    );
  });

  const maxSvgWidth = Math.max(400, Math.round(spec.viewBox.width));
  const xAxisStart = plotArea.x - (axes.arrows ? AXIS_OVERHANG_PX : 0);
  const xAxisEnd =
    plotArea.x + plotArea.width + (axes.arrows ? AXIS_OVERHANG_PX : 0);
  const yAxisTop = plotArea.y - (axes.arrows ? AXIS_OVERHANG_PX : 0);
  const yAxisBottom =
    plotArea.y + plotArea.height + (axes.arrows ? AXIS_OVERHANG_PX : 0);

  const axisArrowInset = axes.arrows ? 5 : 0;
  const captionClass =
    theme === "slate"
      ? "mt-2 text-center text-xs text-slate-600"
      : "mt-2 text-center text-xs text-slate-600";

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
        data-diagram-kind="cartesian"
        style={{
          maxWidth: `min(100%, ${maxSvgWidth}px)`,
          aspectRatio: `${spec.viewBox.width} / ${spec.viewBox.height}`,
        }}
        className="w-full h-auto max-w-full mx-auto block select-none"
      >
        {/* Layer 1: Gridlines */}
        {axes.showGrid || axes.showMinorGrid ? (
          <g data-layer="grid">
            {axes.showMinorGrid ? (
              <>
                {xMinorTicks.map((val, idx) => {
                  const sx = projectMathToSvg(val, 0, domain, plotArea).x;
                  return (
                    <line
                      key={`minor-gx-${idx}`}
                      x1={fmt(sx)}
                      y1={fmt(plotArea.y)}
                      x2={fmt(sx)}
                      y2={fmt(plotArea.y + plotArea.height)}
                      stroke={MINOR_GRID_STROKE}
                      strokeWidth={0.65}
                    />
                  );
                })}
                {yMinorTicks.map((val, idx) => {
                  const sy = projectMathToSvg(0, val, domain, plotArea).y;
                  return (
                    <line
                      key={`minor-gy-${idx}`}
                      x1={fmt(plotArea.x)}
                      y1={fmt(sy)}
                      x2={fmt(plotArea.x + plotArea.width)}
                      y2={fmt(sy)}
                      stroke={MINOR_GRID_STROKE}
                      strokeWidth={0.65}
                    />
                  );
                })}
              </>
            ) : null}

            {axes.showGrid ? (
              <>
                {xGridTicks.map((val, idx) => {
                  const sx = projectMathToSvg(val, 0, domain, plotArea).x;
                  return (
                    <line
                      key={`gx-${idx}`}
                      x1={fmt(sx)}
                      y1={fmt(plotArea.y)}
                      x2={fmt(sx)}
                      y2={fmt(plotArea.y + plotArea.height)}
                      stroke={MAJOR_GRID_STROKE}
                      strokeWidth={0.9}
                    />
                  );
                })}
                {yGridTicks.map((val, idx) => {
                  const sy = projectMathToSvg(0, val, domain, plotArea).y;
                  return (
                    <line
                      key={`gy-${idx}`}
                      x1={fmt(plotArea.x)}
                      y1={fmt(sy)}
                      x2={fmt(plotArea.x + plotArea.width)}
                      y2={fmt(sy)}
                      stroke={MAJOR_GRID_STROKE}
                      strokeWidth={0.9}
                    />
                  );
                })}
                <rect
                  x={fmt(plotArea.x)}
                  y={fmt(plotArea.y)}
                  width={fmt(plotArea.width)}
                  height={fmt(plotArea.height)}
                  fill="none"
                  stroke={PLOT_BORDER_STROKE}
                  strokeWidth={0.75}
                />
              </>
            ) : null}
          </g>
        ) : null}

        {/* Layer 2: Axes, arrows, tick marks, and axis names */}
        <g data-layer="axes">
          {/* X-axis */}
          <line
            x1={fmt(xAxisStart + axisArrowInset)}
            y1={fmt(axisY)}
            x2={fmt(xAxisEnd - axisArrowInset)}
            y2={fmt(axisY)}
            stroke={AXIS_INK}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
          {/* Y-axis */}
          <line
            x1={fmt(axisX)}
            y1={fmt(yAxisTop + axisArrowInset)}
            x2={fmt(axisX)}
            y2={fmt(yAxisBottom - axisArrowInset)}
            stroke={AXIS_INK}
            strokeWidth={1.6}
            strokeLinecap="round"
          />

          {axes.arrows ? (
            <>
              <polygon
                points={buildArrowheadPoints(
                  { x: xAxisStart, y: axisY },
                  { x: -1, y: 0 },
                  7,
                  5.5,
                  3.2
                )}
                fill={AXIS_INK}
              />
              <polygon
                points={buildArrowheadPoints(
                  { x: xAxisEnd, y: axisY },
                  { x: 1, y: 0 },
                  7,
                  5.5,
                  3.2
                )}
                fill={AXIS_INK}
              />
              <polygon
                points={buildArrowheadPoints(
                  { x: axisX, y: yAxisTop },
                  { x: 0, y: -1 },
                  7,
                  5.5,
                  3.2
                )}
                fill={AXIS_INK}
              />
              <polygon
                points={buildArrowheadPoints(
                  { x: axisX, y: yAxisBottom },
                  { x: 0, y: 1 },
                  7,
                  5.5,
                  3.2
                )}
                fill={AXIS_INK}
              />
            </>
          ) : null}

          {/* X-axis tick marks */}
          {xLabelTicks.map((val, idx) => {
            if (originInside && val === 0) {
              return null;
            }
            const sx = projectMathToSvg(val, 0, domain, plotArea).x;
            return (
              <line
                key={`xtick-${idx}`}
                x1={fmt(sx)}
                y1={fmt(axisY - TICK_HALF_LEN_PX)}
                x2={fmt(sx)}
                y2={fmt(axisY + TICK_HALF_LEN_PX)}
                stroke={AXIS_INK}
                strokeWidth={1.2}
              />
            );
          })}

          {/* Y-axis tick marks */}
          {yLabelTicks.map((val, idx) => {
            if (originInside && val === 0) {
              return null;
            }
            const sy = projectMathToSvg(0, val, domain, plotArea).y;
            return (
              <line
                key={`ytick-${idx}`}
                x1={fmt(axisX - TICK_HALF_LEN_PX)}
                y1={fmt(sy)}
                x2={fmt(axisX + TICK_HALF_LEN_PX)}
                y2={fmt(sy)}
                stroke={AXIS_INK}
                strokeWidth={1.2}
              />
            );
          })}

          {/* Axis labels */}
          {axes.xLabel.trim().length > 0 ? (
            <text
              x={fmt(plotArea.x + plotArea.width + 18)}
              y={fmt(axisY)}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={LABEL_FONT_FAMILY}
              fontSize={CARTESIAN_AXIS_NAME_FONT_SIZE}
              fontWeight={700}
              fontStyle="italic"
              fill={AXIS_INK}
            >
              {axes.xLabel.trim()}
            </text>
          ) : null}

          {axes.yLabel.trim().length > 0 ? (
            <text
              x={fmt(axisX + 12)}
              y={fmt(plotArea.y - 12)}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={LABEL_FONT_FAMILY}
              fontSize={CARTESIAN_AXIS_NAME_FONT_SIZE}
              fontWeight={700}
              fontStyle="italic"
              fill={AXIS_INK}
            >
              {axes.yLabel.trim()}
            </text>
          ) : null}
        </g>

        {/* Layer 2.5: Polygons (Pre-Image and Image Shapes) */}
        {polygons.length > 0 ? (
          <g data-layer="polygons">{polygonElements}</g>
        ) : null}

        {/* Layer 3: Gradient Triangles */}
        <g data-layer="annotations">{gradientTriangleElements}</g>

        {/* Layer 3.5: Vectors & Enlargement Rays */}
        {vectors.length > 0 ? (
          <g data-layer="vectors">{vectorElements}</g>
        ) : null}

        {/* Layer 4: Linear Graphs */}
        <g data-layer="lines">{lineElements}</g>

        {/* Layer 4.5: Axis Tick Labels and Origin Label (above plotted lines, below points/pills) */}
        <g data-layer="axis-labels">
          {axes.showTickLabels
            ? xLabelTicks.map((val, idx) => {
                if (originInside && val === 0) {
                  return null;
                }
                const sx = projectMathToSvg(val, 0, domain, plotArea).x;
                const text = formatSaNumber(val, 2);
                return (
                  <text
                    key={`xtick-label-${idx}`}
                    x={fmt(sx)}
                    y={fmt(axisY + 13.5)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={LABEL_FONT_FAMILY}
                    fontSize={CARTESIAN_TICK_FONT_SIZE}
                    fontWeight={500}
                    fill={TICK_TEXT_FILL}
                    stroke={axes.tickLabelHalo ? "#ffffff" : undefined}
                    strokeWidth={axes.tickLabelHalo ? 3.5 : undefined}
                    strokeLinejoin={axes.tickLabelHalo ? "round" : undefined}
                    style={
                      axes.tickLabelHalo ? { paintOrder: "stroke" } : undefined
                    }
                  >
                    {text}
                  </text>
                );
              })
            : null}

          {axes.showTickLabels
            ? yLabelTicks.map((val, idx) => {
                if (originInside && val === 0) {
                  return null;
                }
                const sy = projectMathToSvg(0, val, domain, plotArea).y;
                const text = formatSaNumber(val, 2);
                return (
                  <text
                    key={`ytick-label-${idx}`}
                    x={fmt(axisX - 7.5)}
                    y={fmt(sy)}
                    textAnchor="end"
                    dominantBaseline="central"
                    fontFamily={LABEL_FONT_FAMILY}
                    fontSize={CARTESIAN_TICK_FONT_SIZE}
                    fontWeight={500}
                    fill={TICK_TEXT_FILL}
                    stroke={axes.tickLabelHalo ? "#ffffff" : undefined}
                    strokeWidth={axes.tickLabelHalo ? 3.5 : undefined}
                    strokeLinejoin={axes.tickLabelHalo ? "round" : undefined}
                    style={
                      axes.tickLabelHalo ? { paintOrder: "stroke" } : undefined
                    }
                  >
                    {text}
                  </text>
                );
              })
            : null}

          {/* Origin label tucked cleanly in bottom-left with crisp default halo */}
          {originInside && axes.originLabel.trim().length > 0 ? (
            <text
              x={fmt(axisX - 8)}
              y={fmt(axisY + 12)}
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily={LABEL_FONT_FAMILY}
              fontSize={CARTESIAN_ORIGIN_FONT_SIZE}
              fontWeight={600}
              fill={TICK_TEXT_FILL}
              stroke="#ffffff"
              strokeWidth={3.5}
              strokeLinejoin="round"
              style={{ paintOrder: "stroke" }}
            >
              {axes.originLabel.trim()}
            </text>
          ) : null}
        </g>

        {/* Layer 5: Plotted Points */}
        <g data-layer="points">{pointElements}</g>

        {/* Layer 6: Leader Lines and Haloed Labels */}
        <g data-layer="labels">
          {leaders.map((leader) => (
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

          {labels.map((lbl) => {
            if (lbl.pill) {
              const padX = 4;
              const padY = 2.5;
              const textW = estimateLabelWidth(lbl.text, lbl.fontSize);
              const rectW = Math.max(18, textW + padX * 2);
              const rectH = lbl.fontSize + padY * 2;
              return (
                <g
                  key={lbl.key}
                  opacity={lbl.opacity}
                  data-label-halo="true"
                >
                  <rect
                    x={fmt(lbl.x - rectW / 2)}
                    y={fmt(lbl.y - rectH / 2)}
                    width={fmt(rectW)}
                    height={fmt(rectH)}
                    rx={4}
                    ry={4}
                    fill="#ffffff"
                    fillOpacity={0.95}
                    stroke={lbl.pillBorder ?? "#e2e8f0"}
                    strokeWidth={0.85}
                  />
                  <text
                    x={fmt(lbl.x)}
                    y={fmt(lbl.y)}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily={LABEL_FONT_FAMILY}
                    fontSize={lbl.fontSize}
                    fontWeight={lbl.fontWeight}
                    fontStyle={lbl.fontStyle ?? "normal"}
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
                textAnchor={lbl.textAnchor ?? "middle"}
                dominantBaseline="central"
                fontFamily={LABEL_FONT_FAMILY}
                fontSize={lbl.fontSize}
                fontWeight={lbl.fontWeight}
                fontStyle={lbl.fontStyle ?? "normal"}
                fill={lbl.fill}
                stroke={lbl.halo ? "#ffffff" : undefined}
                strokeWidth={lbl.halo ? 4 : undefined}
                strokeLinejoin={lbl.halo ? "round" : undefined}
                style={lbl.halo ? { paintOrder: "stroke" } : undefined}
              >
                {lbl.text}
              </text>
            );
          })}
        </g>
      </svg>

      {spec.caption && spec.caption.trim().length > 0 ? (
        <figcaption className={captionClass}>{spec.caption.trim()}</figcaption>
      ) : null}
    </figure>
  );
}

export default CartesianDiagram;
