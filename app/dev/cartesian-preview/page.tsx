"use client";

import React, { useEffect, useState } from "react";
import { CartesianDiagram } from "@/components/geometry/CartesianDiagram";
import { getApiBaseUrl } from "@/lib/api";
import { getAuthHeaders, isDevRoutesEnvEnabled } from "@/lib/auth";
import {
  DEFAULT_CARTESIAN_PLOT_AREA,
  DEFAULT_CARTESIAN_VIEWBOX,
  type CartesianDiagramSpec,
} from "@/lib/cartesianSpec";
import type {
  CartesianPreviewItem,
  CartesianPreviewResponse,
} from "@/lib/geometryTypes";

type ViewportMode = "desktop" | "mobile";
type DataSourceMode = "backend" | "local";

interface FetchState {
  fetchedKey: string | null;
  items: CartesianPreviewItem[];
  error: string | null;
}

function buildLocalSampleTopologies(): CartesianPreviewItem[] {
  const baseViewBox = { ...DEFAULT_CARTESIAN_VIEWBOX };
  const basePlotArea = { ...DEFAULT_CARTESIAN_PLOT_AREA };

  const positiveGradient: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -5, xMax: 5, yMin: -6, yMax: 6, xStep: 1, yStep: 2 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: false,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 2,
    },
    lines: [
      {
        id: "line-main",
        slope: 2,
        yIntercept: -4,
        points: [
          { x: -1, y: -6 },
          { x: 5, y: 6 },
        ],
        label: "y = 2x - 4",
        labelPosition: { x: 266, y: 54 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-main",
      },
    ],
    points: [
      {
        id: "pt-y-int",
        x: 0,
        y: -4,
        label: "(0 ; -4)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 138,
        labelY: 256,
        labelHalo: true,
        highlightId: "y-intercept",
      },
      {
        id: "pt-x-int",
        x: 2,
        y: 0,
        label: "(2 ; 0)",
        showCoords: true,
        marker: "filled",
        colorRole: "secondary",
        labelX: 252,
        labelY: 138,
        labelHalo: true,
        highlightId: "x-intercept",
      },
    ],
    annotations: [
      {
        type: "gradient_triangle",
        id: "grad-tri",
        fromPoint: { x: 0, y: -4 },
        toPoint: { x: 2, y: 0 },
        corner: "horizontal_first",
        riseLabel: "+4",
        runLabel: "+2",
        riseLabelPosition: { x: 252, y: 199 },
        runLabelPosition: { x: 210, y: 256 },
        labelHalo: true,
        showRightAngle: true,
        colorRole: "accent",
        highlightId: "gradient",
      },
    ],
    altText:
      "Cartesian plane showing the straight line y = 2x - 4 with y-intercept (0 ; -4), x-intercept (2 ; 0), and a gradient triangle.",
    caption: "Positive gradient with intercepts and gradient triangle",
  };

  const negativeThroughOrigin: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -4, xMax: 4, yMin: -6, yMax: 6, xStep: 1, yStep: 2 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: false,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 2,
    },
    lines: [
      {
        id: "line-neg",
        slope: -3,
        yIntercept: 0,
        points: [
          { x: -2, y: 6 },
          { x: 2, y: -6 },
        ],
        label: "y = -3x",
        labelPosition: { x: 102, y: 66 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-neg",
      },
    ],
    points: [
      {
        id: "pt-a",
        x: -1,
        y: 3,
        label: "A(-1 ; 3)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 112,
        labelY: 96,
        labelHalo: true,
        highlightId: "pt-a",
      },
      {
        id: "pt-b",
        x: 1,
        y: -3,
        label: "B(1 ; -3)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 252,
        labelY: 222,
        labelHalo: true,
        highlightId: "pt-b",
      },
    ],
    annotations: [],
    altText:
      "Cartesian plane showing y = -3x passing through the origin with points A(-1 ; 3) and B(1 ; -3).",
    caption: "Negative gradient passing through the origin",
  };

  const horizontalAndVertical: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, xStep: 1, yStep: 1 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: false,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 1,
    },
    lines: [
      {
        id: "line-horiz",
        slope: 0,
        yIntercept: 3,
        points: [
          { x: -5, y: 3 },
          { x: 5, y: 3 },
        ],
        label: "y = 3",
        labelPosition: { x: 274, y: 64 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-horiz",
      },
      {
        id: "line-vert",
        verticalX: -2,
        points: [
          { x: -2, y: -5 },
          { x: -2, y: 5 },
        ],
        label: "x = -2",
        labelPosition: { x: 96, y: 244 },
        labelHalo: true,
        style: "dashed",
        colorRole: "secondary",
        arrows: true,
        highlightId: "line-vert",
      },
    ],
    points: [
      {
        id: "pt-cross",
        x: -2,
        y: 3,
        label: "(-2 ; 3)",
        showCoords: true,
        marker: "filled",
        colorRole: "accent",
        labelX: 96,
        labelY: 64,
        labelHalo: true,
        highlightId: "pt-cross",
      },
    ],
    annotations: [],
    altText:
      "Cartesian plane showing the horizontal line y = 3 and vertical line x = -2 intersecting at (-2 ; 3).",
    caption: "Horizontal and vertical lines",
  };

  const intersectingSystem: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -2, xMax: 6, yMin: -2, yMax: 8, xStep: 1, yStep: 2 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: false,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 2,
    },
    lines: [
      {
        id: "line-f",
        slope: 1,
        yIntercept: 1,
        points: [
          { x: -2, y: -1 },
          { x: 6, y: 7 },
        ],
        label: "y = x + 1",
        labelPosition: { x: 274, y: 80 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-f",
      },
      {
        id: "line-g",
        slope: -2,
        yIntercept: 7,
        points: [
          { x: -0.5, y: 8 },
          { x: 4.5, y: -2 },
        ],
        label: "y = -2x + 7",
        labelPosition: { x: 272, y: 204 },
        labelHalo: true,
        style: "solid",
        colorRole: "secondary",
        arrows: true,
        highlightId: "line-g",
      },
    ],
    points: [
      {
        id: "pt-int",
        x: 2,
        y: 3,
        label: "P(2 ; 3)",
        showCoords: true,
        marker: "filled",
        colorRole: "accent",
        labelX: 136,
        labelY: 136,
        labelHalo: true,
        highlightId: "intersection",
      },
    ],
    annotations: [
      {
        type: "callout",
        id: "callout-int",
        text: "Point of intersection",
        position: { x: 244, y: 126 },
        anchorMath: { x: 2, y: 3 },
        labelHalo: true,
        colorRole: "accent",
        highlightId: "intersection",
      },
    ],
    altText:
      "Cartesian plane showing y = x + 1 and y = -2x + 7 intersecting at P(2 ; 3).",
    caption: "Intersecting linear system",
  };

  const decimalCommaIntercepts: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -4, xMax: 4, yMin: -4, yMax: 4, xStep: 1, yStep: 1 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: true,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 1,
    },
    lines: [
      {
        id: "line-dec",
        slope: 1.5,
        yIntercept: -3,
        points: [
          { x: -0.67, y: -4 },
          { x: 4, y: 3 },
        ],
        label: "y = 1,5x - 3",
        labelPosition: { x: 266, y: 102 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-dec",
      },
    ],
    points: [
      {
        id: "pt-dec-1",
        x: 1,
        y: -1.5,
        label: "(1 ; -1,5)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 256,
        labelY: 222,
        labelHalo: true,
        highlightId: "pt-dec-1",
      },
      {
        id: "pt-dec-2",
        x: 2,
        y: 0,
        label: "(2 ; 0)",
        showCoords: true,
        marker: "hollow",
        colorRole: "secondary",
        labelX: 254,
        labelY: 138,
        labelHalo: true,
        highlightId: "pt-dec-2",
      },
    ],
    annotations: [],
    altText:
      "Cartesian plane showing y = 1,5x - 3 with South African decimal comma coordinate (1 ; -1,5) and hollow marker at (2 ; 0).",
    caption: "South African decimal comma and hollow marker",
  };

  const denseTablePlot: CartesianDiagramSpec = {
    version: "1.0",
    kind: "cartesian",
    viewBox: baseViewBox,
    plotArea: basePlotArea,
    domain: { xMin: -4, xMax: 4, yMin: -6, yMax: 6, xStep: 1, yStep: 2 },
    axes: {
      xLabel: "x",
      yLabel: "y",
      originLabel: "0",
      arrows: true,
      showGrid: true,
      showMinorGrid: false,
      showTickLabels: true,
      tickLabelHalo: true,
      xTickStep: 1,
      yTickStep: 2,
    },
    lines: [
      {
        id: "line-table",
        slope: 1,
        yIntercept: 1,
        points: [
          { x: -4, y: -3 },
          { x: 4, y: 5 },
        ],
        label: "y = x + 1",
        labelPosition: { x: 266, y: 48 },
        labelHalo: true,
        style: "solid",
        colorRole: "primary",
        arrows: true,
        highlightId: "line-table",
      },
    ],
    points: [
      {
        id: "t1",
        x: -2,
        y: -1,
        label: "(-2 ; -1)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 98,
        labelY: 204,
        labelHalo: true,
      },
      {
        id: "t2",
        x: -1,
        y: 0,
        label: "(-1 ; 0)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 112,
        labelY: 136,
        labelHalo: true,
      },
      {
        id: "t3",
        x: 0,
        y: 1,
        label: "(0 ; 1)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 214,
        labelY: 122,
        labelHalo: true,
      },
      {
        id: "t4",
        x: 2,
        y: 3,
        label: "(2 ; 3)",
        showCoords: true,
        marker: "filled",
        colorRole: "primary",
        labelX: 274,
        labelY: 108,
        labelHalo: true,
      },
    ],
    annotations: [],
    altText:
      "Cartesian plane showing table-plotted points (-2 ; -1), (-1 ; 0), (0 ; 1), and (2 ; 3) on y = x + 1.",
    caption: "Multi-point table plot",
  };

  return [
    {
      id: "local-positive-gradient",
      title: "Positive Gradient with Intercepts",
      concept_tag: "gr9_linear_graphs_positive",
      seed: 1,
      topology: "positive_gradient_intercepts",
      diagram_spec: positiveGradient,
      validation_errors: [],
    },
    {
      id: "local-negative-origin",
      title: "Negative Gradient Through Origin",
      concept_tag: "gr9_linear_graphs_origin",
      seed: 1,
      topology: "negative_gradient_origin",
      diagram_spec: negativeThroughOrigin,
      validation_errors: [],
    },
    {
      id: "local-horiz-vert",
      title: "Horizontal and Vertical Lines",
      concept_tag: "gr9_linear_graphs_special",
      seed: 1,
      topology: "horizontal_vertical_lines",
      diagram_spec: horizontalAndVertical,
      validation_errors: [],
    },
    {
      id: "local-intersecting",
      title: "Intersecting Linear System",
      concept_tag: "gr9_linear_graphs_intersection",
      seed: 1,
      topology: "intersecting_linear_system",
      diagram_spec: intersectingSystem,
      validation_errors: [],
    },
    {
      id: "local-decimal-comma",
      title: "Decimal Comma and Fractional Intercepts",
      concept_tag: "gr9_linear_graphs_decimals",
      seed: 1,
      topology: "decimal_comma_fractional_intercepts",
      diagram_spec: decimalCommaIntercepts,
      validation_errors: [],
    },
    {
      id: "local-table-plot",
      title: "Dense Multi-Point Table Plot",
      concept_tag: "gr9_linear_graphs_table",
      seed: 1,
      topology: "dense_multi_point_table_plot",
      diagram_spec: denseTablePlot,
      validation_errors: [],
    },
  ];
}

function extractCartesianPreviewItems(payload: unknown): CartesianPreviewItem[] {
  if (Array.isArray(payload)) {
    return payload as CartesianPreviewItem[];
  }
  if (payload && typeof payload === "object") {
    const typed = payload as Partial<CartesianPreviewResponse> &
      Record<string, unknown>;
    if (Array.isArray(typed.diagrams)) {
      return typed.diagrams;
    }
  }
  throw new Error(
    "Unexpected response format from /v1/dev/cartesian-preview."
  );
}

function collectHighlightIds(spec: CartesianDiagramSpec): string[] {
  const ids = new Set<string>();
  for (const line of spec.lines ?? []) {
    if (line.highlightId) ids.add(line.highlightId);
  }
  for (const pt of spec.points ?? []) {
    if (pt.highlightId) ids.add(pt.highlightId);
  }
  for (const ann of spec.annotations ?? []) {
    if (ann.highlightId) ids.add(ann.highlightId);
  }
  return Array.from(ids);
}

interface CartesianPreviewCardProps {
  item: CartesianPreviewItem;
  viewportMode: ViewportMode;
}

function CartesianPreviewCard({
  item,
  viewportMode,
}: CartesianPreviewCardProps) {
  const [selectedHighlight, setSelectedHighlight] = useState<string | null>(
    null
  );
  const highlightOptions = collectHighlightIds(item.diagram_spec);
  const hasErrors = item.validation_errors && item.validation_errors.length > 0;

  return (
    <article className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">{item.title}</h2>
          <p className="text-xs text-slate-500">
            Seed {item.seed}
            {item.topology ? ` · ${item.topology}` : ""}
          </p>
        </div>
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
            hasErrors
              ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
              : "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
          }`}
        >
          {hasErrors
            ? `${item.validation_errors.length} Issues`
            : "Valid v1.0"}
        </span>
      </div>

      <div
        className={`mx-auto w-full overflow-hidden rounded-lg border border-slate-100 bg-white p-2 ${
          viewportMode === "mobile" ? "max-w-[336px]" : "max-w-full"
        }`}
      >
        <CartesianDiagram
          spec={item.diagram_spec}
          activeHighlightIds={
            selectedHighlight ? [selectedHighlight] : undefined
          }
          className="w-full"
        />
      </div>

      {highlightOptions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          <span className="text-xs font-medium text-slate-500">Spotlight:</span>
          <button
            type="button"
            onClick={() => setSelectedHighlight(null)}
            className={`rounded-md px-2 py-1 text-xs font-medium transition cursor-pointer ${
              selectedHighlight === null
                ? "bg-indigo-600 text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            All
          </button>
          {highlightOptions.map((hid) => (
            <button
              key={hid}
              type="button"
              onClick={() => setSelectedHighlight(hid)}
              className={`rounded-md px-2 py-1 text-xs font-medium transition cursor-pointer ${
                selectedHighlight === hid
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              {hid}
            </button>
          ))}
        </div>
      ) : null}

      {hasErrors ? (
        <ul className="mt-3 list-disc space-y-1 rounded-lg bg-rose-50 px-5 py-2 text-xs text-rose-800">
          {item.validation_errors.map((err, idx) => (
            <li key={idx}>{err}</li>
          ))}
        </ul>
      ) : null}

      <details className="mt-3 border-t border-slate-100 pt-2 text-xs text-slate-600">
        <summary className="cursor-pointer font-medium text-slate-700 hover:text-indigo-700">
          Inspect diagram_spec JSON
        </summary>
        <pre className="mt-2 max-h-60 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">
          {JSON.stringify(item.diagram_spec, null, 2)}
        </pre>
      </details>
    </article>
  );
}

export default function CartesianPreviewPage() {
  if (!isDevRoutesEnvEnabled()) {
    return (
      <main className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-16 text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs space-y-2">
          <h1 className="text-lg font-bold text-slate-900">
            Page Not Available
          </h1>
          <p className="text-sm text-slate-600">
            This developer preview page is not enabled in this environment.
          </p>
        </div>
      </main>
    );
  }
  return <CartesianPreviewWorkbench />;
}

function CartesianPreviewWorkbench() {
  const [sourceMode, setSourceMode] = useState<DataSourceMode>("backend");
  const [viewportMode, setViewportMode] = useState<ViewportMode>("mobile");
  const [seed, setSeed] = useState<number>(1);
  const [seedInput, setSeedInput] = useState<string>("1");
  const [nonce, setNonce] = useState<number>(0);
  const [fetchState, setFetchState] = useState<FetchState>({
    fetchedKey: null,
    items: [],
    error: null,
  });

  const localItems = React.useMemo(() => buildLocalSampleTopologies(), []);
  const requestKey = `${seed}-${nonce}`;

  useEffect(() => {
    if (sourceMode !== "backend") {
      return;
    }
    const controller = new AbortController();
    const apiBase = getApiBaseUrl();
    const endpoint = `${apiBase}/v1/dev/cartesian-preview?seed=${encodeURIComponent(String(seed))}`;

    (async () => {
      try {
        const response = await fetch(endpoint, {
          signal: controller.signal,
          headers: getAuthHeaders({ Accept: "application/json" }),
        });
        if (!response.ok) {
          throw new Error(
            `Backend returned HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ""}.`
          );
        }
        const payload: unknown = await response.json();
        const items = extractCartesianPreviewItems(payload);
        if (!controller.signal.aborted) {
          setFetchState({
            fetchedKey: requestKey,
            items,
            error: null,
          });
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          return;
        }
        const detail =
          err instanceof Error ? err.message : "Unknown network error.";
        setFetchState({
          fetchedKey: requestKey,
          items: [],
          error: `Unable to load Cartesian previews from ${endpoint}. Switch to Local Fixtures to inspect sample topologies offline. (${detail})`,
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [sourceMode, seed, requestKey]);

  const applySeed = (nextSeed: number) => {
    const clamped = Math.max(0, Math.floor(nextSeed));
    setSeed(clamped);
    setSeedInput(String(clamped));
  };

  const handleSeedInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    setSeedInput(raw);
    if (raw.trim() === "") {
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 0) {
      setSeed(parsed);
    }
  };

  const handleSeedInputBlur = () => {
    const parsed = Number.parseInt(seedInput, 10);
    if (Number.isNaN(parsed) || parsed < 0) {
      setSeedInput(String(seed));
    } else {
      applySeed(parsed);
    }
  };

  const handleRandomiseSeed = () => {
    const randomSeed = Math.floor(Math.random() * 999999) + 1;
    applySeed(randomSeed);
  };

  const isLoading =
    sourceMode === "backend" && fetchState.fetchedKey !== requestKey;
  const displayedItems =
    sourceMode === "local" ? localItems : fetchState.items;

  return (
    <main className="min-h-screen w-full overflow-x-hidden bg-slate-50 px-3 py-6 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h1 className="text-lg font-bold text-slate-900 sm:text-xl">
                Cartesian Plane Preview Workbench
              </h1>
              <p className="text-xs text-slate-600 sm:text-sm">
                Grade 9 CAPS Linear Graphs · Deterministic{" "}
                <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-indigo-800">
                  kind: &quot;cartesian&quot;
                </code>{" "}
                v1.0 Renderer
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Data Source"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium"
              >
                <button
                  type="button"
                  onClick={() => setSourceMode("backend")}
                  className={`rounded-md px-3 py-1.5 transition cursor-pointer ${
                    sourceMode === "backend"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Live Backend
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode("local")}
                  className={`rounded-md px-3 py-1.5 transition cursor-pointer ${
                    sourceMode === "local"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Local Fixtures
                </button>
              </div>

              <div
                role="group"
                aria-label="Viewport Frame"
                className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium"
              >
                <button
                  type="button"
                  onClick={() => setViewportMode("mobile")}
                  className={`rounded-md px-3 py-1.5 transition cursor-pointer ${
                    viewportMode === "mobile"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  360 px Mobile
                </button>
                <button
                  type="button"
                  onClick={() => setViewportMode("desktop")}
                  className={`rounded-md px-3 py-1.5 transition cursor-pointer ${
                    viewportMode === "desktop"
                      ? "bg-white text-indigo-700 shadow-2xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Desktop
                </button>
              </div>
            </div>
          </div>

          {sourceMode === "backend" ? (
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <label
                htmlFor="cartesian-seed-input"
                className="text-xs font-medium text-slate-700"
              >
                Seed
              </label>
              <button
                type="button"
                onClick={() => applySeed(Math.max(0, seed - 1))}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Prev
              </button>
              <input
                id="cartesian-seed-input"
                type="number"
                min={0}
                value={seedInput}
                onChange={handleSeedInputChange}
                onBlur={handleSeedInputBlur}
                className="w-24 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 tabular-nums focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => applySeed(seed + 1)}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Next
              </button>
              <button
                type="button"
                onClick={handleRandomiseSeed}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
              >
                Randomise Seed
              </button>
              <button
                type="button"
                onClick={() => setNonce((n) => n + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Refresh
              </button>
            </div>
          ) : null}
        </header>

        {sourceMode === "backend" && fetchState.error ? (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 sm:text-sm"
          >
            <p className="font-semibold">Backend Preview Unavailable</p>
            <p className="mt-1">{fetchState.error}</p>
            <button
              type="button"
              onClick={() => setSourceMode("local")}
              className="mt-3 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-800 cursor-pointer"
            >
              Switch to Local Fixtures
            </button>
          </div>
        ) : null}

        {isLoading ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading Cartesian preview topologies for seed {seed}…
          </div>
        ) : (
          <section
            aria-label="Cartesian Diagram Previews"
            className={
              viewportMode === "mobile"
                ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                : "grid grid-cols-1 gap-5 md:grid-cols-2"
            }
          >
            {displayedItems.map((item) => (
              <CartesianPreviewCard
                key={`${sourceMode}-${item.id}-${item.seed}`}
                item={item}
                viewportMode={viewportMode}
              />
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
