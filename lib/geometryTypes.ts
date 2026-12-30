import type { CartesianDiagramSpec } from "./cartesianSpec";
import type { SolidDiagramSpec } from "./solidSpec";

export type { CartesianDiagramSpec, SolidDiagramSpec };

export interface DiagramViewBox {
  width: number;
  height: number;
}

export interface DiagramOffset {
  dx: number;
  dy: number;
}

export interface DiagramCoord {
  x: number;
  y: number;
}

export interface DiagramPoint {
  x: number;
  y: number;
  label?: string;
  labelOffset?: DiagramOffset;
  showDot?: boolean;
  hideLabel?: boolean;
}

export interface DiagramDot {
  x: number;
  y: number;
  r?: number;
  fill?: string;
  stroke?: string;
}

export interface DiagramCaption {
  x: number;
  y: number;
  text: string;
  fontSize?: number;
}

export type DiagramSegmentStyle = "solid" | "dashed" | "internal";

export type DiagramSegmentArrows = "none" | "start" | "end" | "both";

export interface DiagramSegment {
  id?: string;
  from: string;
  to: string;
  style?: DiagramSegmentStyle;
  arrows?: DiagramSegmentArrows;
  parallelMarks?: 0 | 1 | 2;
  tickMarks?: 0 | 1 | 2 | 3;
  parallelMarkT?: number;
  tickMarkT?: number;
  extendStart?: number;
  extendEnd?: number;
  label?: string | null;
  labelOffset?: DiagramOffset | null;
  labelHalo?: boolean | null;
}

export interface DiagramPolygon {
  vertices: string[];
  fill?: string | null;
}

export type DiagramAngleKind = "arc" | "right";

export type DiagramAngleMarker = "none" | "dot" | "cross";

export interface DiagramAngle {
  id?: string;
  vertex: string;
  ray1: string;
  ray2: string;
  kind: DiagramAngleKind;
  arcCount?: 0 | 1 | 2 | 3;
  equalGroup?: string | null;
  radius: number;
  label?: string | null;
  labelRadius?: number | null;
  highlight?: boolean;
  marker?: DiagramAngleMarker;
  subLabel?: string | null;
  labelAnchor?: DiagramCoord | null;
  leaderTo?: DiagramCoord | null;
}

export interface DiagramSpec {
  version: "1.0" | "1.1";
  kind?: "euclidean" | "pattern" | string;
  viewBox: DiagramViewBox;
  notToScale?: boolean;
  altText: string;
  points?: Record<string, DiagramPoint>;
  segments?: DiagramSegment[];
  polygons?: DiagramPolygon[];
  angles?: DiagramAngle[];
  dots?: DiagramDot[];
  captions?: DiagramCaption[];
}

export type AnyDiagramSpec =
  | DiagramSpec
  | CartesianDiagramSpec
  | SolidDiagramSpec;

export interface GeometryPreviewItem {
  id: string;
  title: string;
  concept_tag: string;
  seed: number;
  topology?: string;
  diagram_spec: AnyDiagramSpec;
  validation_errors: string[];
}

export interface GeometryPreviewResponse {
  seed: number;
  diagrams: GeometryPreviewItem[];
}

export interface CartesianPreviewItem {
  id: string;
  title: string;
  concept_tag: string;
  seed: number;
  topology?: string;
  diagram_spec: CartesianDiagramSpec;
  validation_errors: string[];
}

export interface CartesianPreviewResponse {
  seed: number;
  diagrams: CartesianPreviewItem[];
}

export interface GeometryContactSheetTelemetry {
  valid_count: number;
  total_count: number;
  unique_topologies: string[];
  unique_topology_count: number;
  unique_full_fingerprints: number;
  label_agnostic_unique_shapes: number;
  orientation_buckets: number;
}

export interface GeometryContactSheetResponse {
  concept_id: string;
  title: string;
  start_seed: number;
  count: number;
  telemetry: GeometryContactSheetTelemetry;
  diagrams: GeometryPreviewItem[];
}
