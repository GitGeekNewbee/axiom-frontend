export type SolidScene = "3d" | "net" | "comparison" | string;

export type SolidFillRole =
  | "front"
  | "top"
  | "side"
  | "base"
  | "accent"
  | "open"
  | "net"
  | "none";

export type SolidStrokeRole = "primary" | "muted" | "accent";

export type SolidEllipseStrokeStyle =
  | "solid"
  | "dashed"
  | "front_solid_back_dashed";

export type SolidEdgeStyle = "solid" | "dashed" | "fold" | "dimension" | "aux";

export type SolidEdgeArrows = "none" | "start" | "end" | "both";

export type SolidMarkerKind = "dot" | "right_angle";

export type SolidLabelRole = "title" | "dimension" | "part" | "caption";

export interface SolidPoint2D {
  x: number;
  y: number;
}

export interface SolidViewBox {
  width: number;
  height: number;
}

export interface SolidFaceSpec {
  id?: string;
  points: SolidPoint2D[];
  fillRole?: SolidFillRole;
  opacity?: number;
  highlightId?: string;
}

export interface SolidEllipseSpec {
  id?: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  fillRole?: SolidFillRole;
  strokeRole?: SolidStrokeRole;
  strokeStyle?: SolidEllipseStrokeStyle;
  opacity?: number;
  highlightId?: string;
}

export interface SolidEdgeSpec {
  id?: string;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  from?: SolidPoint2D;
  to?: SolidPoint2D;
  start?: SolidPoint2D;
  end?: SolidPoint2D;
  p1?: SolidPoint2D;
  p2?: SolidPoint2D;
  style?: SolidEdgeStyle;
  strokeRole?: SolidStrokeRole;
  arrows?: SolidEdgeArrows;
  tickMarks?: 0 | 1 | 2 | 3;
  opacity?: number;
  highlightId?: string;
}

export interface SolidMarkerSpec {
  id?: string;
  kind: SolidMarkerKind;
  x?: number;
  y?: number;
  at?: SolidPoint2D;
  position?: SolidPoint2D;
  vertex?: SolidPoint2D;
  dx1?: number;
  dy1?: number;
  dx2?: number;
  dy2?: number;
  size?: number;
  r?: number;
  strokeRole?: SolidStrokeRole;
  highlightId?: string;
}

export interface SolidLabelSpec {
  id?: string;
  text: string;
  subText?: string | null;
  x?: number;
  y?: number;
  position?: SolidPoint2D;
  role?: SolidLabelRole;
  labelHalo?: boolean;
  leaderTo?: SolidPoint2D | null;
  align?: "start" | "middle" | "end";
  highlightId?: string;
}

export interface SolidDiagramSpec {
  version: "1.0";
  kind: "solid";
  viewBox: SolidViewBox;
  scene: SolidScene;
  solidType: string;
  notToScale: boolean;
  faces: SolidFaceSpec[];
  ellipses: SolidEllipseSpec[];
  edges: SolidEdgeSpec[];
  markers: SolidMarkerSpec[];
  labels: SolidLabelSpec[];
  altText: string;
  caption?: string;
}

export const DEFAULT_SOLID_VIEWBOX: SolidViewBox = {
  width: 360,
  height: 280,
};

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isPoint2D(value: unknown): value is SolidPoint2D {
  return (
    isPlainObject(value) &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y)
  );
}

function isValidViewBox(value: unknown): value is SolidViewBox {
  return (
    isPlainObject(value) &&
    isFiniteNumber(value.width) &&
    isFiniteNumber(value.height) &&
    value.width > 0 &&
    value.height > 0
  );
}

function hasEdgeEndpoints(edge: Record<string, unknown>): boolean {
  if (
    isFiniteNumber(edge.x1) &&
    isFiniteNumber(edge.y1) &&
    isFiniteNumber(edge.x2) &&
    isFiniteNumber(edge.y2)
  ) {
    return true;
  }
  if (isPoint2D(edge.from) && isPoint2D(edge.to)) {
    return true;
  }
  if (isPoint2D(edge.start) && isPoint2D(edge.end)) {
    return true;
  }
  if (isPoint2D(edge.p1) && isPoint2D(edge.p2)) {
    return true;
  }
  return false;
}

function hasAnchorPoint(obj: Record<string, unknown>): boolean {
  if (isFiniteNumber(obj.x) && isFiniteNumber(obj.y)) {
    return true;
  }
  return (
    isPoint2D(obj.position) ||
    isPoint2D(obj.at) ||
    isPoint2D(obj.vertex)
  );
}

/**
 * Runtime type guard identifying a `kind: "solid"` v1.0 diagram specification.
 */
export function isSolidDiagramSpec(spec: unknown): spec is SolidDiagramSpec {
  if (!isPlainObject(spec)) {
    return false;
  }
  if (spec.version !== "1.0" || spec.kind !== "solid") {
    return false;
  }
  if (!isValidViewBox(spec.viewBox)) {
    return false;
  }
  if (typeof spec.scene !== "string" || typeof spec.solidType !== "string") {
    return false;
  }
  if (
    !Array.isArray(spec.faces) ||
    !Array.isArray(spec.ellipses) ||
    !Array.isArray(spec.edges) ||
    !Array.isArray(spec.markers) ||
    !Array.isArray(spec.labels)
  ) {
    return false;
  }
  if (typeof spec.altText !== "string") {
    return false;
  }
  return true;
}

/**
 * Validate and normalise a parsed object into a `SolidDiagramSpec` v1.0 without throwing.
 * Returns `null` if any required top-level field or array shape is invalid.
 */
export function validateSolidDiagramSpec(
  spec: unknown
): SolidDiagramSpec | null {
  if (!isPlainObject(spec)) {
    return null;
  }
  if (spec.version !== "1.0" || spec.kind !== "solid") {
    return null;
  }
  if (!isValidViewBox(spec.viewBox)) {
    return null;
  }

  const scene =
    typeof spec.scene === "string" && spec.scene.trim().length > 0
      ? spec.scene.trim()
      : null;
  const solidType =
    typeof spec.solidType === "string" && spec.solidType.trim().length > 0
      ? spec.solidType.trim()
      : null;
  if (!scene || !solidType) {
    return null;
  }

  const rawFaces = spec.faces === undefined ? [] : spec.faces;
  const rawEllipses = spec.ellipses === undefined ? [] : spec.ellipses;
  const rawEdges = spec.edges === undefined ? [] : spec.edges;
  const rawMarkers = spec.markers === undefined ? [] : spec.markers;
  const rawLabels = spec.labels === undefined ? [] : spec.labels;

  if (
    !Array.isArray(rawFaces) ||
    !Array.isArray(rawEllipses) ||
    !Array.isArray(rawEdges) ||
    !Array.isArray(rawMarkers) ||
    !Array.isArray(rawLabels)
  ) {
    return null;
  }

  for (const face of rawFaces) {
    if (
      !isPlainObject(face) ||
      !Array.isArray(face.points) ||
      face.points.length < 3 ||
      !face.points.every((pt) => isPoint2D(pt))
    ) {
      return null;
    }
  }

  for (const ellipse of rawEllipses) {
    if (
      !isPlainObject(ellipse) ||
      !isFiniteNumber(ellipse.cx) ||
      !isFiniteNumber(ellipse.cy) ||
      !isFiniteNumber(ellipse.rx) ||
      !isFiniteNumber(ellipse.ry) ||
      ellipse.rx <= 0 ||
      ellipse.ry <= 0
    ) {
      return null;
    }
  }

  for (const edge of rawEdges) {
    if (!isPlainObject(edge) || !hasEdgeEndpoints(edge)) {
      return null;
    }
  }

  for (const marker of rawMarkers) {
    if (!isPlainObject(marker) || !hasAnchorPoint(marker)) {
      return null;
    }
    const markerKind = marker.kind ?? marker.type;
    if (markerKind !== "dot" && markerKind !== "right_angle") {
      return null;
    }
    if (
      markerKind === "right_angle" &&
      (!isFiniteNumber(marker.dx1) ||
        !isFiniteNumber(marker.dy1) ||
        !isFiniteNumber(marker.dx2) ||
        !isFiniteNumber(marker.dy2))
    ) {
      return null;
    }
  }

  for (const label of rawLabels) {
    if (
      !isPlainObject(label) ||
      typeof label.text !== "string" ||
      label.text.trim().length === 0 ||
      !hasAnchorPoint(label)
    ) {
      return null;
    }
    if (
      label.leaderTo !== undefined &&
      label.leaderTo !== null &&
      !isPoint2D(label.leaderTo)
    ) {
      return null;
    }
  }

  if (spec.altText !== undefined && typeof spec.altText !== "string") {
    return null;
  }
  const altText =
    typeof spec.altText === "string" && spec.altText.trim().length > 0
      ? spec.altText.trim()
      : "3D solid diagram";

  if (
    spec.caption !== undefined &&
    spec.caption !== null &&
    typeof spec.caption !== "string"
  ) {
    return null;
  }
  const caption =
    typeof spec.caption === "string" && spec.caption.trim().length > 0
      ? spec.caption.trim()
      : undefined;

  return {
    version: "1.0",
    kind: "solid",
    viewBox: {
      width: spec.viewBox.width,
      height: spec.viewBox.height,
    },
    scene,
    solidType,
    notToScale: Boolean(spec.notToScale),
    faces: rawFaces as SolidFaceSpec[],
    ellipses: rawEllipses as SolidEllipseSpec[],
    edges: rawEdges as SolidEdgeSpec[],
    markers: rawMarkers.map((m) => {
      const rec = m as Record<string, unknown>;
      return {
        ...(rec as unknown as SolidMarkerSpec),
        kind: (rec.kind ?? rec.type) as SolidMarkerKind,
      };
    }),
    labels: rawLabels as SolidLabelSpec[],
    altText,
    ...(caption ? { caption } : {}),
  };
}
