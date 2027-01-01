export type CartesianColorRole = "primary" | "secondary" | "accent" | "muted";
export type CartesianLineStyle = "solid" | "dashed";
export type CartesianMarkerStyle = "filled" | "hollow" | "cross" | "ring";
export type CartesianTextAnchor = "start" | "middle" | "end";

export interface CartesianPoint2D {
  x: number;
  y: number;
}

export interface CartesianOffset {
  dx: number;
  dy: number;
}

export interface CartesianViewBox {
  width: number; // default: 360
  height: number; // default: 320
}

export interface CartesianPlotArea {
  x: number; // default: 40
  y: number; // default: 30
  width: number; // default: 282
  height: number; // default: 254
}

export interface CartesianDomain {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  xStep: number;
  yStep: number;
}

export interface CartesianAxesSpec {
  xLabel: string;
  yLabel: string;
  originLabel: string;
  arrows: boolean;
  showGrid: boolean;
  showMinorGrid: boolean;
  showTickLabels: boolean;
  tickLabelHalo: boolean;
  xTickStep?: number;
  yTickStep?: number;
}

export interface CartesianLineSpec {
  id: string;
  slope?: number;
  yIntercept?: number;
  verticalX?: number;
  points: [CartesianPoint2D, CartesianPoint2D];
  label?: string;
  labelPosition?: CartesianPoint2D;
  labelHalo: boolean;
  leaderTo?: CartesianPoint2D;
  style: CartesianLineStyle;
  colorRole: CartesianColorRole;
  arrows: boolean;
  highlightId?: string;
}

export interface CartesianPointSpec {
  id: string;
  x: number;
  y: number;
  label?: string;
  showCoords: boolean;
  marker?: CartesianMarkerStyle;
  colorRole: CartesianColorRole;
  labelOffset?: CartesianOffset;
  labelX?: number;
  labelY?: number;
  leaderTo?: CartesianPoint2D;
  labelHalo: boolean;
  textAnchor?: CartesianTextAnchor;
  pinLabel?: boolean;
  highlightId?: string;
}

export interface CartesianPolygonSpec {
  id: string;
  vertices: CartesianPoint2D[];
  style?: CartesianLineStyle;
  colorRole?: CartesianColorRole;
  fillOpacity?: number;
  strokeWidth?: number;
  label?: string;
  labelPosition?: CartesianPoint2D;
  labelHalo?: boolean;
  highlightId?: string;
}

export interface CartesianVectorSpec {
  id: string;
  fromPoint: CartesianPoint2D;
  toPoint: CartesianPoint2D;
  style?: CartesianLineStyle;
  colorRole?: CartesianColorRole;
  arrowEnd?: boolean;
  strokeWidth?: number;
  label?: string;
  labelHalo?: boolean;
  highlightId?: string;
}

export interface CartesianGradientTriangleAnnotation {
  type: "gradient_triangle";
  id: string;
  fromPoint: CartesianPoint2D;
  toPoint: CartesianPoint2D;
  corner: "horizontal_first" | "vertical_first";
  riseLabel?: string;
  runLabel?: string;
  riseLabelPosition?: CartesianPoint2D;
  runLabelPosition?: CartesianPoint2D;
  labelHalo: boolean;
  showRightAngle: boolean;
  colorRole: CartesianColorRole;
  highlightId?: string;
}

export interface CartesianCalloutAnnotation {
  type: "callout";
  id: string;
  text: string;
  position: CartesianPoint2D;
  anchorMath?: CartesianPoint2D;
  leaderTo?: CartesianPoint2D;
  labelHalo: boolean;
  colorRole: CartesianColorRole;
  highlightId?: string;
}

export type CartesianAnnotationSpec =
  | CartesianGradientTriangleAnnotation
  | CartesianCalloutAnnotation;

export interface CartesianDiagramSpec {
  version: "1.0";
  kind: "cartesian";
  viewBox: CartesianViewBox;
  plotArea: CartesianPlotArea;
  domain: CartesianDomain;
  axes: CartesianAxesSpec;
  lines: CartesianLineSpec[];
  points: CartesianPointSpec[];
  annotations: CartesianAnnotationSpec[];
  polygons?: CartesianPolygonSpec[];
  vectors?: CartesianVectorSpec[];
  altText: string;
  caption?: string;
}

export const DEFAULT_CARTESIAN_VIEWBOX: CartesianViewBox = {
  width: 360,
  height: 320,
};

export const DEFAULT_CARTESIAN_PLOT_AREA: CartesianPlotArea = {
  x: 40,
  y: 30,
  width: 282,
  height: 254,
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPoint2D(value: unknown): value is CartesianPoint2D {
  return (
    isPlainObject(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y)
  );
}

function isCartesianColorRole(value: unknown): value is CartesianColorRole {
  return (
    value === "primary" ||
    value === "secondary" ||
    value === "accent" ||
    value === "muted"
  );
}

function isCartesianLineStyle(value: unknown): value is CartesianLineStyle {
  return value === "solid" || value === "dashed";
}

function isCartesianMarkerStyle(value: unknown): value is CartesianMarkerStyle {
  return (
    value === "filled" ||
    value === "hollow" ||
    value === "cross" ||
    value === "ring"
  );
}

function isCartesianTextAnchor(value: unknown): value is CartesianTextAnchor {
  return value === "start" || value === "middle" || value === "end";
}

/**
 * Runtime type guard identifying a locked `kind: "cartesian"` v1.0 diagram spec.
 */
export function isCartesianDiagramSpec(
  value: unknown
): value is CartesianDiagramSpec {
  if (!isPlainObject(value)) {
    return false;
  }
  if (value.kind !== "cartesian" || value.version !== "1.0") {
    return false;
  }
  const viewBox = value.viewBox;
  const plotArea = value.plotArea;
  const domain = value.domain;
  const axes = value.axes;
  if (
    !isPlainObject(viewBox) ||
    !isFiniteNumber(viewBox.width) ||
    !isFiniteNumber(viewBox.height) ||
    viewBox.width <= 0 ||
    viewBox.height <= 0
  ) {
    return false;
  }
  if (
    !isPlainObject(plotArea) ||
    !isFiniteNumber(plotArea.x) ||
    !isFiniteNumber(plotArea.y) ||
    !isFiniteNumber(plotArea.width) ||
    !isFiniteNumber(plotArea.height) ||
    plotArea.width <= 0 ||
    plotArea.height <= 0
  ) {
    return false;
  }
  if (
    !isPlainObject(domain) ||
    !isFiniteNumber(domain.xMin) ||
    !isFiniteNumber(domain.xMax) ||
    !isFiniteNumber(domain.yMin) ||
    !isFiniteNumber(domain.yMax) ||
    !isFiniteNumber(domain.xStep) ||
    !isFiniteNumber(domain.yStep) ||
    domain.xMin >= domain.xMax ||
    domain.yMin >= domain.yMax ||
    domain.xStep <= 0 ||
    domain.yStep <= 0
  ) {
    return false;
  }
  if (!isPlainObject(axes)) {
    return false;
  }
  if (
    !Array.isArray(value.lines) ||
    !Array.isArray(value.points) ||
    !Array.isArray(value.annotations)
  ) {
    return false;
  }
  if (value.polygons !== undefined && !Array.isArray(value.polygons)) {
    return false;
  }
  if (value.vectors !== undefined && !Array.isArray(value.vectors)) {
    return false;
  }
  return true;
}

export type CartesianDiagramParseResult =
  | { ok: true; spec: CartesianDiagramSpec }
  | { ok: false; error: string };

/**
 * Validate and normalise a parsed object into a `CartesianDiagramSpec` v1.0.
 */
export function validateCartesianDiagramSpec(
  parsed: unknown
): CartesianDiagramParseResult {
  if (!isPlainObject(parsed)) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid specification).",
    };
  }
  if (parsed.version !== "1.0") {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (unsupported version).",
    };
  }
  if (parsed.kind !== "cartesian") {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (unsupported diagram kind).",
    };
  }

  const rawViewBox = parsed.viewBox;
  const viewBox: CartesianViewBox = isPlainObject(rawViewBox)
    ? {
        width: isFiniteNumber(rawViewBox.width)
          ? rawViewBox.width
          : DEFAULT_CARTESIAN_VIEWBOX.width,
        height: isFiniteNumber(rawViewBox.height)
          ? rawViewBox.height
          : DEFAULT_CARTESIAN_VIEWBOX.height,
      }
    : { ...DEFAULT_CARTESIAN_VIEWBOX };

  if (viewBox.width <= 0 || viewBox.height <= 0) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid viewBox).",
    };
  }

  const rawPlotArea = parsed.plotArea;
  const plotArea: CartesianPlotArea = isPlainObject(rawPlotArea)
    ? {
        x: isFiniteNumber(rawPlotArea.x)
          ? rawPlotArea.x
          : DEFAULT_CARTESIAN_PLOT_AREA.x,
        y: isFiniteNumber(rawPlotArea.y)
          ? rawPlotArea.y
          : DEFAULT_CARTESIAN_PLOT_AREA.y,
        width: isFiniteNumber(rawPlotArea.width)
          ? rawPlotArea.width
          : DEFAULT_CARTESIAN_PLOT_AREA.width,
        height: isFiniteNumber(rawPlotArea.height)
          ? rawPlotArea.height
          : DEFAULT_CARTESIAN_PLOT_AREA.height,
      }
    : { ...DEFAULT_CARTESIAN_PLOT_AREA };

  if (plotArea.width <= 0 || plotArea.height <= 0) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid plotArea).",
    };
  }

  const rawDomain = parsed.domain;
  if (
    !isPlainObject(rawDomain) ||
    !isFiniteNumber(rawDomain.xMin) ||
    !isFiniteNumber(rawDomain.xMax) ||
    !isFiniteNumber(rawDomain.yMin) ||
    !isFiniteNumber(rawDomain.yMax)
  ) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid domain).",
    };
  }
  const xStep = isFiniteNumber(rawDomain.xStep) ? rawDomain.xStep : 1;
  const yStep = isFiniteNumber(rawDomain.yStep) ? rawDomain.yStep : 1;
  if (
    rawDomain.xMin >= rawDomain.xMax ||
    rawDomain.yMin >= rawDomain.yMax ||
    xStep <= 0 ||
    yStep <= 0
  ) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid domain bounds).",
    };
  }

  const domain: CartesianDomain = {
    xMin: rawDomain.xMin,
    xMax: rawDomain.xMax,
    yMin: rawDomain.yMin,
    yMax: rawDomain.yMax,
    xStep,
    yStep,
  };

  const rawAxes = isPlainObject(parsed.axes) ? parsed.axes : {};
  const axes: CartesianAxesSpec = {
    xLabel: typeof rawAxes.xLabel === "string" ? rawAxes.xLabel : "x",
    yLabel: typeof rawAxes.yLabel === "string" ? rawAxes.yLabel : "y",
    originLabel:
      typeof rawAxes.originLabel === "string" ? rawAxes.originLabel : "0",
    arrows: rawAxes.arrows !== undefined ? Boolean(rawAxes.arrows) : true,
    showGrid: rawAxes.showGrid !== undefined ? Boolean(rawAxes.showGrid) : true,
    showMinorGrid: Boolean(rawAxes.showMinorGrid),
    showTickLabels:
      rawAxes.showTickLabels !== undefined
        ? Boolean(rawAxes.showTickLabels)
        : true,
    tickLabelHalo:
      rawAxes.tickLabelHalo !== undefined
        ? Boolean(rawAxes.tickLabelHalo)
        : true,
    ...(isFiniteNumber(rawAxes.xTickStep) && rawAxes.xTickStep > 0
      ? { xTickStep: rawAxes.xTickStep }
      : {}),
    ...(isFiniteNumber(rawAxes.yTickStep) && rawAxes.yTickStep > 0
      ? { yTickStep: rawAxes.yTickStep }
      : {}),
  };

  const lines = parsed.lines === undefined ? [] : parsed.lines;
  const points = parsed.points === undefined ? [] : parsed.points;
  const annotations =
    parsed.annotations === undefined ? [] : parsed.annotations;
  if (
    !Array.isArray(lines) ||
    !Array.isArray(points) ||
    !Array.isArray(annotations)
  ) {
    return {
      ok: false,
      error: "Unable to display Cartesian diagram (invalid element arrays).",
    };
  }

  for (const line of lines) {
    if (
      !isPlainObject(line) ||
      typeof line.id !== "string" ||
      !Array.isArray(line.points) ||
      line.points.length !== 2 ||
      !isPoint2D(line.points[0]) ||
      !isPoint2D(line.points[1])
    ) {
      return {
        ok: false,
        error: "Unable to display Cartesian diagram (invalid line entry).",
      };
    }
  }

  for (const pt of points) {
    if (
      !isPlainObject(pt) ||
      typeof pt.id !== "string" ||
      !isFiniteNumber(pt.x) ||
      !isFiniteNumber(pt.y)
    ) {
      return {
        ok: false,
        error: "Unable to display Cartesian diagram (invalid point entry).",
      };
    }
    if (pt.marker !== undefined && !isCartesianMarkerStyle(pt.marker)) {
      return {
        ok: false,
        error: "Unable to display Cartesian diagram (invalid point marker).",
      };
    }
    if (pt.textAnchor !== undefined && !isCartesianTextAnchor(pt.textAnchor)) {
      return {
        ok: false,
        error:
          "Unable to display Cartesian diagram (invalid point textAnchor).",
      };
    }
  }

  let validatedPolygons: CartesianPolygonSpec[] | undefined;
  if (parsed.polygons !== undefined) {
    if (!Array.isArray(parsed.polygons)) {
      return {
        ok: false,
        error: "Unable to display Cartesian diagram (invalid polygons array).",
      };
    }
    const normalizedPolygons: CartesianPolygonSpec[] = [];
    for (const poly of parsed.polygons) {
      if (
        !isPlainObject(poly) ||
        typeof poly.id !== "string" ||
        !Array.isArray(poly.vertices) ||
        poly.vertices.length < 3 ||
        !poly.vertices.every((v) => isPoint2D(v))
      ) {
        return {
          ok: false,
          error: "Unable to display Cartesian diagram (invalid polygon entry).",
        };
      }
      if (poly.style !== undefined && !isCartesianLineStyle(poly.style)) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid polygon style).",
        };
      }
      if (
        poly.colorRole !== undefined &&
        !isCartesianColorRole(poly.colorRole)
      ) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid polygon colorRole).",
        };
      }
      if (
        poly.fillOpacity !== undefined &&
        (!isFiniteNumber(poly.fillOpacity) ||
          poly.fillOpacity < 0 ||
          poly.fillOpacity > 0.5)
      ) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid polygon fillOpacity).",
        };
      }
      if (
        poly.strokeWidth !== undefined &&
        (!isFiniteNumber(poly.strokeWidth) || poly.strokeWidth <= 0)
      ) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid polygon strokeWidth).",
        };
      }
      if (poly.labelPosition !== undefined && !isPoint2D(poly.labelPosition)) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid polygon labelPosition).",
        };
      }
      normalizedPolygons.push({
        id: poly.id,
        vertices: poly.vertices as CartesianPoint2D[],
        style: poly.style ?? "solid",
        colorRole: poly.colorRole ?? "primary",
        fillOpacity: poly.fillOpacity ?? 0.12,
        ...(poly.strokeWidth !== undefined
          ? { strokeWidth: poly.strokeWidth }
          : {}),
        ...(typeof poly.label === "string" ? { label: poly.label } : {}),
        ...(poly.labelPosition !== undefined
          ? { labelPosition: poly.labelPosition }
          : {}),
        labelHalo:
          poly.labelHalo !== undefined ? Boolean(poly.labelHalo) : true,
        ...(typeof poly.highlightId === "string"
          ? { highlightId: poly.highlightId }
          : {}),
      });
    }
    validatedPolygons = normalizedPolygons;
  }

  let validatedVectors: CartesianVectorSpec[] | undefined;
  if (parsed.vectors !== undefined) {
    if (!Array.isArray(parsed.vectors)) {
      return {
        ok: false,
        error: "Unable to display Cartesian diagram (invalid vectors array).",
      };
    }
    const normalizedVectors: CartesianVectorSpec[] = [];
    for (const vec of parsed.vectors) {
      if (
        !isPlainObject(vec) ||
        typeof vec.id !== "string" ||
        !isPoint2D(vec.fromPoint) ||
        !isPoint2D(vec.toPoint)
      ) {
        return {
          ok: false,
          error: "Unable to display Cartesian diagram (invalid vector entry).",
        };
      }
      if (vec.style !== undefined && !isCartesianLineStyle(vec.style)) {
        return {
          ok: false,
          error: "Unable to display Cartesian diagram (invalid vector style).",
        };
      }
      if (
        vec.colorRole !== undefined &&
        !isCartesianColorRole(vec.colorRole)
      ) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid vector colorRole).",
        };
      }
      if (
        vec.strokeWidth !== undefined &&
        (!isFiniteNumber(vec.strokeWidth) || vec.strokeWidth <= 0)
      ) {
        return {
          ok: false,
          error:
            "Unable to display Cartesian diagram (invalid vector strokeWidth).",
        };
      }
      normalizedVectors.push({
        id: vec.id,
        fromPoint: vec.fromPoint,
        toPoint: vec.toPoint,
        style: vec.style ?? "dashed",
        colorRole: vec.colorRole ?? "muted",
        arrowEnd: vec.arrowEnd !== undefined ? Boolean(vec.arrowEnd) : true,
        ...(vec.strokeWidth !== undefined
          ? { strokeWidth: vec.strokeWidth }
          : {}),
        ...(typeof vec.label === "string" ? { label: vec.label } : {}),
        labelHalo: vec.labelHalo !== undefined ? Boolean(vec.labelHalo) : true,
        ...(typeof vec.highlightId === "string"
          ? { highlightId: vec.highlightId }
          : {}),
      });
    }
    validatedVectors = normalizedVectors;
  }

  const altText =
    typeof parsed.altText === "string" && parsed.altText.trim().length > 0
      ? parsed.altText.trim()
      : "Cartesian plane diagram";

  const caption =
    typeof parsed.caption === "string" && parsed.caption.trim().length > 0
      ? parsed.caption.trim()
      : undefined;

  return {
    ok: true,
    spec: {
      version: "1.0",
      kind: "cartesian",
      viewBox,
      plotArea,
      domain,
      axes,
      lines: lines as CartesianLineSpec[],
      points: points as CartesianPointSpec[],
      annotations: annotations as CartesianAnnotationSpec[],
      ...(validatedPolygons !== undefined
        ? { polygons: validatedPolygons }
        : {}),
      ...(validatedVectors !== undefined ? { vectors: validatedVectors } : {}),
      altText,
      ...(caption ? { caption } : {}),
    },
  };
}

/**
 * Format a finite number using strict South African CAPS conventions:
 * - Decimal comma (`,`) instead of Anglo decimal point (`.`).
 * - Space thousands separator for |val| >= 1 000.
 * - Half-away-from-zero rounding (matching Python `ROUND_HALF_UP`).
 * - Never emits `-0`.
 */
export function formatSaNumber(
  value: number,
  maxDecimals = 2,
  stripTrailingZeros = true
): string {
  if (!Number.isFinite(value)) {
    return "0";
  }
  const decimals = Math.max(0, Math.min(6, Math.floor(maxDecimals)));
  const factor = 10 ** decimals;
  const sign = value < 0 ? -1 : 1;
  // Half-away-from-zero rounding to mirror Python Decimal ROUND_HALF_UP.
  const scaled = Math.floor(Math.abs(value) * factor + 0.5 + 1e-12);
  if (scaled === 0) {
    return "0";
  }

  const intVal = Math.floor(scaled / factor);
  const fracVal = scaled % factor;

  let intStr = String(intVal);
  if (intStr.length >= 4) {
    intStr = intStr.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  let fracStr = decimals > 0 ? String(fracVal).padStart(decimals, "0") : "";
  if (stripTrailingZeros && fracStr) {
    fracStr = fracStr.replace(/0+$/, "");
  }

  const prefix = sign < 0 ? "-" : "";
  return fracStr ? `${prefix}${intStr},${fracStr}` : `${prefix}${intStr}`;
}

/**
 * Format a coordinate strictly in South African CAPS `(x ; y)` notation.
 */
export function formatSaCoord(
  x: number,
  y: number,
  prefix = "",
  maxDecimals = 2
): string {
  const xStr = formatSaNumber(x, maxDecimals);
  const yStr = formatSaNumber(y, maxDecimals);
  const cleanPrefix = prefix.trim();
  return `${cleanPrefix}(${xStr} ; ${yStr})`;
}

/**
 * Project a mathematical `(x, y)` coordinate into SVG viewport pixel space.
 */
export function projectMathToSvg(
  x: number,
  y: number,
  domain: CartesianDomain,
  plotArea: CartesianPlotArea = DEFAULT_CARTESIAN_PLOT_AREA
): CartesianPoint2D {
  const svgX =
    plotArea.x + ((x - domain.xMin) / (domain.xMax - domain.xMin)) * plotArea.width;
  const svgY =
    plotArea.y + ((domain.yMax - y) / (domain.yMax - domain.yMin)) * plotArea.height;
  return { x: svgX, y: svgY };
}

/**
 * Return `(axisX, axisY)` in SVG coordinates where the y-axis and x-axis are drawn.
 * Clamps cleanly to the plotting-box edge when `0` is outside the domain.
 */
export function computeAxesSvgCoords(
  domain: CartesianDomain,
  plotArea: CartesianPlotArea = DEFAULT_CARTESIAN_PLOT_AREA
): { axisX: number; axisY: number; originInside: boolean } {
  const xOriginInside = domain.xMin <= 0 && 0 <= domain.xMax;
  const yOriginInside = domain.yMin <= 0 && 0 <= domain.yMax;

  let axisX: number;
  if (xOriginInside) {
    axisX = projectMathToSvg(0, domain.yMin, domain, plotArea).x;
  } else if (domain.xMin > 0) {
    axisX = plotArea.x;
  } else {
    axisX = plotArea.x + plotArea.width;
  }

  let axisY: number;
  if (yOriginInside) {
    axisY = projectMathToSvg(domain.xMin, 0, domain, plotArea).y;
  } else if (domain.yMin > 0) {
    axisY = plotArea.y + plotArea.height;
  } else {
    axisY = plotArea.y;
  }

  return {
    axisX,
    axisY,
    originInside: xOriginInside && yOriginInside,
  };
}

/**
 * Generate exact axis tick values aligned to multiples of `step` within `[low, high]`.
 */
export function generateAxisTicks(
  low: number,
  high: number,
  step: number
): number[] {
  if (
    !Number.isFinite(low) ||
    !Number.isFinite(high) ||
    !Number.isFinite(step) ||
    step <= 0 ||
    low >= high
  ) {
    return [];
  }

  const startK = Math.ceil((low - 1e-9) / step);
  const ticks: number[] = [];
  const maxIters = 200;

  for (let i = 0; i < maxIters; i += 1) {
    const val = (startK + i) * step;
    if (val > high + 1e-9) {
      break;
    }
    if (val >= low - 1e-9) {
      const cleaned = Math.abs(val) < 1e-9 ? 0 : Math.round(val * 1e6) / 1e6;
      ticks.push(Object.is(cleaned, -0) ? 0 : cleaned);
    }
  }
  return ticks;
}
