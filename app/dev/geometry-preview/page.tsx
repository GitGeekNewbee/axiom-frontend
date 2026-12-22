"use client";

import React, { useEffect, useState } from "react";
import { GeometryDiagram } from "@/components/geometry/GeometryDiagram";
import { getApiBaseUrl } from "@/lib/api";
import { getAuthHeaders, isDevRoutesEnvEnabled } from "@/lib/auth";
import type {
  GeometryContactSheetResponse,
  GeometryContactSheetTelemetry,
  GeometryPreviewItem,
  GeometryPreviewResponse,
} from "@/lib/geometryTypes";

type AuditMode = "single" | "sheet";
type ViewportMode = "desktop" | "mobile";

interface ConceptOption {
  id: string;
  label: string;
}

const CONTACT_SHEET_COUNT = 12;

const CONCEPT_OPTIONS: ConceptOption[] = [
  { id: "parallel_transversal", label: "Parallel Lines and Transversals" },
  { id: "triangle_exterior_angle", label: "Exterior Angle of a Triangle" },
  { id: "quadrilateral_diagonals", label: "Quadrilaterals and Diagonals" },
  { id: "congruent_triangles", label: "Congruent Triangles" },
  { id: "similar_triangles", label: "Similar Triangles and Scale Factor" },
  { id: "polygon_decomposition", label: "Interior Angles of Polygons" },
];

interface SingleFetchState {
  fetchedKey: string | null;
  items: GeometryPreviewItem[];
  error: string | null;
}

interface SheetFetchState {
  fetchedKey: string | null;
  data: GeometryContactSheetResponse | null;
  error: string | null;
}

function extractPreviewItems(payload: unknown): GeometryPreviewItem[] {
  if (Array.isArray(payload)) {
    return payload as GeometryPreviewItem[];
  }
  if (payload && typeof payload === "object") {
    const typed = payload as Partial<GeometryPreviewResponse> &
      Record<string, unknown>;
    if (Array.isArray(typed.diagrams)) {
      return typed.diagrams;
    }
    for (const key of ["items", "previews", "figures"]) {
      if (Array.isArray(typed[key])) {
        return typed[key] as GeometryPreviewItem[];
      }
    }
  }
  throw new Error(
    "Unexpected response format from /v1/dev/geometry-preview."
  );
}

function extractContactSheetResponse(
  payload: unknown
): GeometryContactSheetResponse {
  if (payload && typeof payload === "object") {
    const record = payload as Partial<GeometryContactSheetResponse>;
    if (
      Array.isArray(record.diagrams) &&
      record.telemetry &&
      typeof record.telemetry === "object"
    ) {
      return record as GeometryContactSheetResponse;
    }
  }
  throw new Error(
    "Unexpected response format from /v1/dev/geometry-preview/sheet."
  );
}

function formatTopologyLabel(topology: string): string {
  return topology
    .split("_")
    .filter((part) => part.length > 0)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

interface TelemetryStripProps {
  telemetry: GeometryContactSheetTelemetry;
  title: string;
  startSeed: number;
  count: number;
}

function TelemetryStrip({
  telemetry,
  title,
  startSeed,
  count,
}: TelemetryStripProps) {
  const allValid = telemetry.valid_count === telemetry.total_count;
  const endSeed = startSeed + Math.max(count - 1, 0);

  return (
    <section
      aria-label="Live Diversity Telemetry"
      className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Live Diversity Telemetry &middot; {title}
          </h2>
          <p className="text-xs text-slate-500">
            Seeds {startSeed} to {endSeed} ({telemetry.total_count} diagrams)
          </p>
        </div>

        <span
          className={
            allValid
              ? "rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
              : "rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700"
          }
        >
          Valid: {telemetry.valid_count}/{telemetry.total_count}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Topologies</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            Topologies: {telemetry.unique_topology_count}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Full Fingerprints</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            Unique Full Fingerprints: {telemetry.unique_full_fingerprints}/
            {telemetry.total_count}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Shape Diversity</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            Label-Agnostic Unique Shapes:{" "}
            {telemetry.label_agnostic_unique_shapes}/{telemetry.total_count}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Rotation Variety</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            Orientation Buckets: {telemetry.orientation_buckets}
          </div>
        </div>
      </div>

      {telemetry.unique_topologies.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-medium text-slate-500">
            Observed Topologies:
          </span>
          {telemetry.unique_topologies.map((topology) => (
            <span
              key={topology}
              className="rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs text-indigo-700"
              title={formatTopologyLabel(topology)}
            >
              {topology}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}

interface DiagramAuditCardProps {
  item: GeometryPreviewItem;
  heading: string;
  subtitle?: string;
  isMobileViewport: boolean;
}

function DiagramAuditCard({
  item,
  heading,
  subtitle,
  isMobileViewport,
}: DiagramAuditCardProps) {
  const errors = item.validation_errors ?? [];
  const isValid = errors.length === 0;
  const topology = item.topology?.trim() ?? "";

  return (
    <article
      className={
        isMobileViewport
          ? "flex w-full max-w-[360px] mx-auto flex-col rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-md"
          : "flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      }
    >
      {isMobileViewport ? (
        <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2 text-[11px] font-medium text-slate-500">
          <span>Mobile Audit Frame</span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
            360 px
          </span>
        </div>
      ) : null}

      <div className="mb-3 flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900">{heading}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {subtitle ? (
              <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-600">
                {subtitle}
              </span>
            ) : null}
            {topology.length > 0 ? (
              <span
                className="inline-block rounded-md border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 font-mono text-xs text-indigo-700"
                title={formatTopologyLabel(topology)}
              >
                {topology}
              </span>
            ) : null}
          </div>
        </div>

        {isValid ? (
          <span className="shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
            Valid
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">
            {errors.length} {errors.length === 1 ? "Error" : "Errors"}
          </span>
        )}
      </div>

      {!isValid ? (
        <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
          <p className="font-semibold text-red-900">Validation Issues</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {errors.map((errMsg, errIdx) => (
              <li key={`${item.id}-${item.seed}-err-${errIdx}`}>{errMsg}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div
        className={
          isMobileViewport
            ? "flex flex-1 items-center justify-center rounded-lg border border-slate-100 bg-slate-50/50 p-2"
            : "flex flex-1 items-center justify-center rounded-lg border border-slate-100 bg-slate-50/50 p-4"
        }
      >
        <GeometryDiagram spec={item.diagram_spec} className="w-full" />
      </div>

      <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50">
        <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-slate-700 hover:text-slate-900">
          Inspect diagram_spec JSON
        </summary>
        <pre className="max-h-72 overflow-auto border-t border-slate-200 bg-slate-900 p-3 font-mono text-xs leading-relaxed text-slate-100">
          {JSON.stringify(item.diagram_spec, null, 2)}
        </pre>
      </details>
    </article>
  );
}

export default function GeometryPreviewPage() {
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
  return <GeometryPreviewWorkbench />;
}

function GeometryPreviewWorkbench() {
  const [mode, setMode] = useState<AuditMode>("single");
  const [viewportMode, setViewportMode] = useState<ViewportMode>("desktop");

  // Single-seed mode state
  const [seed, setSeed] = useState<number>(42);
  const [seedInput, setSeedInput] = useState<string>("42");
  const [singleNonce, setSingleNonce] = useState<number>(0);
  const [singleState, setSingleState] = useState<SingleFetchState>({
    fetchedKey: null,
    items: [],
    error: null,
  });

  // 12-seed contact sheet mode state
  const [conceptId, setConceptId] = useState<string>(CONCEPT_OPTIONS[0].id);
  const [startSeed, setStartSeed] = useState<number>(1);
  const [startSeedInput, setStartSeedInput] = useState<string>("1");
  const [sheetNonce, setSheetNonce] = useState<number>(0);
  const [sheetState, setSheetState] = useState<SheetFetchState>({
    fetchedKey: null,
    data: null,
    error: null,
  });

  const singleRequestKey = `${seed}:${singleNonce}`;
  const sheetRequestKey = `${conceptId}:${startSeed}:${sheetNonce}`;

  const isSingleLoading =
    mode === "single" && singleState.fetchedKey !== singleRequestKey;
  const isSheetLoading =
    mode === "sheet" && sheetState.fetchedKey !== sheetRequestKey;
  const isLoading = mode === "single" ? isSingleLoading : isSheetLoading;

  useEffect(() => {
    if (mode !== "single") {
      return;
    }

    const controller = new AbortController();
    const apiBase = getApiBaseUrl();
    const endpoint = `${apiBase}/v1/dev/geometry-preview?seed=${encodeURIComponent(String(seed))}`;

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
        const items = extractPreviewItems(payload);
        if (!controller.signal.aborted) {
          setSingleState({
            fetchedKey: singleRequestKey,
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
        setSingleState({
          fetchedKey: singleRequestKey,
          items: [],
          error: `Unable to load geometry diagrams from ${endpoint}. Please confirm the Axiom backend server is running. (${detail})`,
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [mode, seed, singleRequestKey]);

  useEffect(() => {
    if (mode !== "sheet") {
      return;
    }

    const controller = new AbortController();
    const apiBase = getApiBaseUrl();
    const endpoint = `${apiBase}/v1/dev/geometry-preview/sheet?concept_id=${encodeURIComponent(conceptId)}&start_seed=${encodeURIComponent(String(startSeed))}&count=${CONTACT_SHEET_COUNT}`;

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
        const data = extractContactSheetResponse(payload);
        if (!controller.signal.aborted) {
          setSheetState({
            fetchedKey: sheetRequestKey,
            data,
            error: null,
          });
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) {
          return;
        }
        const detail =
          err instanceof Error ? err.message : "Unknown network error.";
        setSheetState({
          fetchedKey: sheetRequestKey,
          data: null,
          error: `Unable to load contact sheet from ${endpoint}. Please confirm the Axiom backend server is running. (${detail})`,
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [mode, conceptId, startSeed, sheetRequestKey]);

  // Single-seed handlers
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

  // Contact sheet handlers
  const applyStartSeed = (nextStartSeed: number) => {
    const clamped = Math.max(1, Math.floor(nextStartSeed));
    setStartSeed(clamped);
    setStartSeedInput(String(clamped));
  };

  const handleStartSeedInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const raw = e.target.value;
    setStartSeedInput(raw);
    if (raw.trim() === "") {
      return;
    }
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      setStartSeed(parsed);
    }
  };

  const handleStartSeedInputBlur = () => {
    const parsed = Number.parseInt(startSeedInput, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setStartSeedInput(String(startSeed));
    } else {
      applyStartSeed(parsed);
    }
  };

  const handleRandomiseBatch = () => {
    const randomStart = Math.floor(Math.random() * 999900) + 1;
    applyStartSeed(randomStart);
  };

  const handleRetry = () => {
    if (mode === "single") {
      setSingleNonce((n) => n + 1);
    } else {
      setSheetNonce((n) => n + 1);
    }
  };

  const isMobileViewport = viewportMode === "mobile";
  const activeError = mode === "single" ? singleState.error : sheetState.error;

  const singleValidCount = singleState.items.filter(
    (item) => (item.validation_errors?.length ?? 0) === 0
  ).length;

  const selectedConceptLabel =
    CONCEPT_OPTIONS.find((option) => option.id === conceptId)?.label ??
    conceptId;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Geometry Diagram Preview
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Visual audit workbench for deterministic Euclidean{" "}
              <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                diagram_spec
              </code>{" "}
              rendering across Desktop and Mobile (360 px) viewports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Mode Switcher */}
            <div
              role="tablist"
              aria-label="Preview Mode"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "single"}
                onClick={() => setMode("single")}
                className={
                  mode === "single"
                    ? "rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm transition"
                    : "rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                }
              >
                {singleState.items.length > 0
                  ? `All ${singleState.items.length} Presets (Single Seed)`
                  : "All Presets (Single Seed)"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "sheet"}
                onClick={() => setMode("sheet")}
                className={
                  mode === "sheet"
                    ? "rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm transition"
                    : "rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                }
              >
                12-Seed Contact Sheet
              </button>
            </div>

            {/* Viewport Width Toggle */}
            <div
              role="group"
              aria-label="Viewport Width"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm"
            >
              <button
                type="button"
                aria-pressed={viewportMode === "desktop"}
                onClick={() => setViewportMode("desktop")}
                className={
                  viewportMode === "desktop"
                    ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition"
                    : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                }
              >
                Desktop
              </button>
              <button
                type="button"
                aria-pressed={viewportMode === "mobile"}
                onClick={() => setViewportMode("mobile")}
                className={
                  viewportMode === "mobile"
                    ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition"
                    : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                }
              >
                Mobile (360 px)
              </button>
            </div>
          </div>
        </header>

        {/* Controls Bar */}
        {mode === "single" ? (
          <section
            aria-label="Seed Controls"
            className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <button
              type="button"
              onClick={() => applySeed(seed - 1)}
              disabled={seed <= 0}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous Seed
            </button>

            <div className="flex items-center gap-2">
              <label
                htmlFor="geometry-seed-input"
                className="text-sm font-medium text-slate-700"
              >
                Seed
              </label>
              <input
                id="geometry-seed-input"
                type="number"
                min={0}
                step={1}
                value={seedInput}
                onChange={handleSeedInputChange}
                onBlur={handleSeedInputBlur}
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <button
              type="button"
              onClick={() => applySeed(seed + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Next Seed
            </button>

            <button
              type="button"
              onClick={handleRandomiseSeed}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            >
              Randomise Seed
            </button>

            <div className="ml-auto flex items-center gap-3">
              {isLoading ? (
                <span className="text-sm text-slate-500" role="status">
                  Loading diagrams...
                </span>
              ) : !singleState.error && singleState.items.length > 0 ? (
                <span className="text-sm font-medium text-slate-600">
                  Seed {seed} &middot; {singleValidCount} of{" "}
                  {singleState.items.length} valid
                </span>
              ) : null}
            </div>
          </section>
        ) : (
          <section
            aria-label="Contact Sheet Controls"
            className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <label
                htmlFor="geometry-concept-select"
                className="text-sm font-medium text-slate-700"
              >
                Concept
              </label>
              <select
                id="geometry-concept-select"
                value={conceptId}
                onChange={(e) => setConceptId(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {CONCEPT_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="h-6 w-px bg-slate-200 hidden sm:block" />

            <button
              type="button"
              onClick={() => applyStartSeed(startSeed - CONTACT_SHEET_COUNT)}
              disabled={startSeed <= 1}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Previous 12
            </button>

            <div className="flex items-center gap-2">
              <label
                htmlFor="geometry-start-seed-input"
                className="text-sm font-medium text-slate-700"
              >
                Start Seed
              </label>
              <input
                id="geometry-start-seed-input"
                type="number"
                min={1}
                step={1}
                value={startSeedInput}
                onChange={handleStartSeedInputChange}
                onBlur={handleStartSeedInputBlur}
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <button
              type="button"
              onClick={() => applyStartSeed(startSeed + CONTACT_SHEET_COUNT)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Next 12
            </button>

            <button
              type="button"
              onClick={handleRandomiseBatch}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            >
              Randomise Batch
            </button>

            {isLoading ? (
              <span className="ml-auto text-sm text-slate-500" role="status">
                Loading 12-seed batch...
              </span>
            ) : null}
          </section>
        )}

        {/* Error Banner */}
        {activeError && !isLoading ? (
          <div
            role="alert"
            className="mb-6 rounded-xl border border-red-200 bg-red-50 p-5 text-red-900"
          >
            <h2 className="text-base font-semibold text-red-900">
              Backend Connection Error
            </h2>
            <p className="mt-1 text-sm text-red-800">{activeError}</p>
            <button
              type="button"
              onClick={handleRetry}
              className="mt-4 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-800 transition hover:bg-red-100"
            >
              Retry Request
            </button>
          </div>
        ) : null}

        {/* Single-Seed Mode Content */}
        {mode === "single" ? (
          <>
            {isSingleLoading && singleState.items.length === 0 ? (
              <div
                className={
                  isMobileViewport
                    ? "grid grid-cols-1 gap-6"
                    : "grid grid-cols-1 gap-6 md:grid-cols-2"
                }
              >
                {Array.from({ length: 6 }, (_, idx) => (
                  <div
                    key={`single-skeleton-${idx}`}
                    className={
                      isMobileViewport
                        ? "w-full max-w-[360px] mx-auto animate-pulse rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
                        : "animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                    }
                  >
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div className="h-5 w-44 rounded bg-slate-200" />
                      <div className="h-5 w-16 rounded-full bg-slate-200" />
                    </div>
                    <div className="h-56 rounded-lg bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : null}

            {!singleState.error && singleState.items.length > 0 ? (
              <section
                aria-label="Generated Geometry Diagrams"
                className={`${
                  isMobileViewport
                    ? "grid grid-cols-1 gap-6"
                    : "grid grid-cols-1 gap-6 md:grid-cols-2"
                } transition-opacity ${
                  isSingleLoading ? "opacity-60" : "opacity-100"
                }`}
              >
                {singleState.items.map((item) => (
                  <DiagramAuditCard
                    key={`${item.id}-${item.seed}`}
                    item={item}
                    heading={item.title}
                    subtitle={item.concept_tag}
                    isMobileViewport={isMobileViewport}
                  />
                ))}
              </section>
            ) : null}

            {!isSingleLoading &&
            !singleState.error &&
            singleState.items.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                No geometry diagrams were returned for seed {seed}.
              </div>
            ) : null}
          </>
        ) : null}

        {/* 12-Seed Contact Sheet Content */}
        {mode === "sheet" ? (
          <>
            {!sheetState.error && sheetState.data ? (
              <div
                className={`transition-opacity ${
                  isSheetLoading ? "opacity-60" : "opacity-100"
                }`}
              >
                <TelemetryStrip
                  telemetry={sheetState.data.telemetry}
                  title={sheetState.data.title || selectedConceptLabel}
                  startSeed={sheetState.data.start_seed}
                  count={sheetState.data.count}
                />

                {sheetState.data.diagrams.length > 0 ? (
                  <section
                    aria-label="12-Seed Contact Sheet Diagrams"
                    className={
                      isMobileViewport
                        ? "grid grid-cols-1 gap-5"
                        : "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3"
                    }
                  >
                    {sheetState.data.diagrams.map((item) => (
                      <DiagramAuditCard
                        key={`${item.id}-${item.seed}`}
                        item={item}
                        heading={`Seed ${item.seed}`}
                        isMobileViewport={isMobileViewport}
                      />
                    ))}
                  </section>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                    No contact sheet diagrams were returned for{" "}
                    {selectedConceptLabel} starting at seed {startSeed}.
                  </div>
                )}
              </div>
            ) : null}

            {isSheetLoading && !sheetState.data ? (
              <>
                <div className="mb-6 animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 h-5 w-64 rounded bg-slate-200" />
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                    {Array.from({ length: 4 }, (_, idx) => (
                      <div
                        key={`telemetry-skeleton-${idx}`}
                        className="h-14 rounded-lg bg-slate-100"
                      />
                    ))}
                  </div>
                </div>
                <div
                  className={
                    isMobileViewport
                      ? "grid grid-cols-1 gap-5"
                      : "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3"
                  }
                >
                  {Array.from({ length: CONTACT_SHEET_COUNT }, (_, idx) => (
                    <div
                      key={`sheet-skeleton-${idx}`}
                      className={
                        isMobileViewport
                          ? "w-full max-w-[360px] mx-auto animate-pulse rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
                          : "animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                      }
                    >
                      <div className="mb-4 flex items-center justify-between gap-3">
                        <div className="h-5 w-28 rounded bg-slate-200" />
                        <div className="h-5 w-16 rounded-full bg-slate-200" />
                      </div>
                      <div className="h-52 rounded-lg bg-slate-100" />
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </>
        ) : null}
      </div>
    </main>
  );
}
