"use client";

import React, { useEffect, useState } from "react";
import { GeometryDiagram } from "@/components/geometry/GeometryDiagram";
import { getApiBaseUrl } from "@/lib/api";
import { getAuthHeaders, isDevRoutesEnvEnabled } from "@/lib/auth";
import type { AnyDiagramSpec } from "@/lib/geometryTypes";
import { isSolidDiagramSpec } from "@/lib/solidSpec";

type AuditMode = "showcase" | "sheet";
type ViewportMode = "desktop" | "mobile";

interface PresetOption {
  id: string;
  label: string;
}

const CONTACT_SHEET_COUNT = 12;
const QUICK_SEEDS = [1, 7, 42, 101] as const;

const PRESET_OPTIONS: PresetOption[] = [
  { id: "all", label: "All Presets" },
  { id: "cylinder_closed", label: "Closed Cylinder" },
  { id: "cylinder_open_top", label: "Open-Top Cylinder" },
  { id: "cylinder_hollow_tube", label: "Hollow Tube Cylinder" },
  { id: "sphere", label: "Sphere" },
  { id: "cube", label: "Cube" },
  { id: "rectangular_prism", label: "Rectangular Prism" },
  { id: "triangular_prism", label: "Triangular Prism" },
  { id: "square_pyramid", label: "Square Pyramid" },
  { id: "triangular_pyramid", label: "Triangular Pyramid" },
  { id: "cylinder_net", label: "Cylinder Net" },
  { id: "cube_net", label: "Cube Net" },
  { id: "rectangular_prism_net", label: "Rectangular Prism Net" },
  { id: "triangular_prism_net", label: "Triangular Prism Net" },
  { id: "square_pyramid_net", label: "Square Pyramid Net" },
  { id: "triangular_pyramid_net", label: "Triangular Pyramid Net" },
  { id: "scaling_cylinder", label: "Scaling Cylinder" },
  { id: "scaling_prism", label: "Scaling Prism" },
];

interface SolidPreviewItem {
  id: string;
  title: string;
  preset?: string;
  concept_tag?: string;
  scene?: string;
  solid_type?: string;
  seed: number;
  diagram_spec: AnyDiagramSpec;
  validation_errors: string[];
}

interface SolidSheetTelemetry {
  valid_count: number;
  total_count: number;
  unique_fingerprints: number;
}

interface SolidContactSheetResponse {
  preset: string;
  title?: string;
  start_seed: number;
  count: number;
  telemetry: SolidSheetTelemetry;
  diagrams: SolidPreviewItem[];
}

interface ShowcaseFetchState {
  fetchedKey: string | null;
  items: SolidPreviewItem[];
  error: string | null;
}

interface SheetFetchState {
  fetchedKey: string | null;
  data: SolidContactSheetResponse | null;
  error: string | null;
}

function asNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function extractShowcaseItems(payload: unknown): SolidPreviewItem[] {
  if (Array.isArray(payload)) {
    return payload as SolidPreviewItem[];
  }
  if (payload && typeof payload === "object") {
    const typed = payload as Record<string, unknown>;
    for (const key of ["diagrams", "items", "presets", "previews", "figures"]) {
      if (Array.isArray(typed[key])) {
        return typed[key] as SolidPreviewItem[];
      }
    }
  }
  throw new Error("Unexpected response format from /v1/dev/solid-preview.");
}

function extractContactSheetResponse(
  payload: unknown,
  fallbackPreset: string,
  fallbackStartSeed: number
): SolidContactSheetResponse {
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    const diagrams = Array.isArray(record.diagrams)
      ? (record.diagrams as SolidPreviewItem[])
      : Array.isArray(record.items)
        ? (record.items as SolidPreviewItem[])
        : null;

    if (diagrams) {
      const rawTelemetry =
        record.telemetry && typeof record.telemetry === "object"
          ? (record.telemetry as Record<string, unknown>)
          : {};
      const totalCount = asNumber(
        rawTelemetry.total_count ?? record.total_count,
        diagrams.length
      );
      const computedValid = diagrams.filter(
        (d) => (d.validation_errors?.length ?? 0) === 0
      ).length;
      const validCount = asNumber(
        rawTelemetry.valid_count ?? record.valid_count,
        computedValid
      );
      const uniqueFingerprints = asNumber(
        rawTelemetry.unique_fingerprints ??
          rawTelemetry.unique_full_fingerprints ??
          record.unique_fingerprints,
        totalCount
      );

      return {
        preset:
          typeof record.preset === "string" ? record.preset : fallbackPreset,
        title: typeof record.title === "string" ? record.title : undefined,
        start_seed: asNumber(record.start_seed, fallbackStartSeed),
        count: asNumber(record.count, diagrams.length),
        telemetry: {
          valid_count: validCount,
          total_count: totalCount,
          unique_fingerprints: uniqueFingerprints,
        },
        diagrams,
      };
    }
  }
  throw new Error(
    "Unexpected response format from /v1/dev/solid-preview/sheet."
  );
}

interface TelemetryStripProps {
  telemetry: SolidSheetTelemetry;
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
      aria-label="Contact Sheet Telemetry"
      className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Contact Sheet Telemetry &middot; {title}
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

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Validation Pass Rate</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            {telemetry.valid_count}/{telemetry.total_count} Valid
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <div className="text-xs text-slate-500">Unique Fingerprints</div>
          <div className="mt-0.5 text-sm font-semibold text-slate-900">
            {telemetry.unique_fingerprints}/{telemetry.total_count} Unique
          </div>
        </div>
      </div>
    </section>
  );
}

interface SolidAuditCardProps {
  item: SolidPreviewItem;
  heading: string;
  subtitle?: string;
  isMobileViewport: boolean;
}

function SolidAuditCard({
  item,
  heading,
  subtitle,
  isMobileViewport,
}: SolidAuditCardProps) {
  const errors = item.validation_errors ?? [];
  const isValid = errors.length === 0;
  const solidSpec = isSolidDiagramSpec(item.diagram_spec)
    ? item.diagram_spec
    : null;
  const sceneTag = solidSpec?.scene || item.scene || "";
  const solidTypeTag = solidSpec?.solidType || item.solid_type || "";

  return (
    <article
      className={
        isMobileViewport
          ? "mx-auto flex w-full max-w-[360px] flex-col rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-md"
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
            {sceneTag ? (
              <span className="inline-block rounded-md border border-indigo-200/80 bg-indigo-50 px-2 py-0.5 font-mono text-xs text-indigo-700">
                {sceneTag}
              </span>
            ) : null}
            {solidTypeTag && solidTypeTag !== subtitle ? (
              <span className="inline-block rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs text-slate-600">
                {solidTypeTag}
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

export default function SolidPreviewPage() {
  if (!isDevRoutesEnvEnabled()) {
    return (
      <main className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-16 text-slate-900">
        <div className="w-full max-w-md space-y-2 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xs">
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
  return <SolidPreviewWorkbench />;
}

function SolidPreviewWorkbench() {
  const [mode, setMode] = useState<AuditMode>("showcase");
  const [viewportMode, setViewportMode] = useState<ViewportMode>("desktop");

  // Showcase mode state
  const [seed, setSeed] = useState<number>(42);
  const [seedInput, setSeedInput] = useState<string>("42");
  const [showcaseNonce, setShowcaseNonce] = useState<number>(0);
  const [showcaseState, setShowcaseState] = useState<ShowcaseFetchState>({
    fetchedKey: null,
    items: [],
    error: null,
  });

  // 12-seed contact sheet mode state
  const [preset, setPreset] = useState<string>("all");
  const [startSeed, setStartSeed] = useState<number>(1);
  const [startSeedInput, setStartSeedInput] = useState<string>("1");
  const [sheetNonce, setSheetNonce] = useState<number>(0);
  const [sheetState, setSheetState] = useState<SheetFetchState>({
    fetchedKey: null,
    data: null,
    error: null,
  });

  const showcaseRequestKey = `${seed}:${showcaseNonce}`;
  const sheetRequestKey = `${preset}:${startSeed}:${sheetNonce}`;

  const isShowcaseLoading =
    mode === "showcase" && showcaseState.fetchedKey !== showcaseRequestKey;
  const isSheetLoading =
    mode === "sheet" && sheetState.fetchedKey !== sheetRequestKey;
  const isLoading = mode === "showcase" ? isShowcaseLoading : isSheetLoading;

  useEffect(() => {
    if (mode !== "showcase") {
      return;
    }

    const controller = new AbortController();
    const apiBase = getApiBaseUrl();
    const endpoint = `${apiBase}/v1/dev/solid-preview?seed=${encodeURIComponent(String(seed))}`;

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
        const items = extractShowcaseItems(payload);
        if (!controller.signal.aborted) {
          setShowcaseState({
            fetchedKey: showcaseRequestKey,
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
        setShowcaseState({
          fetchedKey: showcaseRequestKey,
          items: [],
          error: `Unable to load solid diagrams from ${endpoint}. Please confirm the Axiom backend server is running. (${detail})`,
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [mode, seed, showcaseRequestKey]);

  useEffect(() => {
    if (mode !== "sheet") {
      return;
    }

    const controller = new AbortController();
    const apiBase = getApiBaseUrl();
    const endpoint = `${apiBase}/v1/dev/solid-preview/sheet?preset=${encodeURIComponent(preset)}&start_seed=${encodeURIComponent(String(startSeed))}&count=${CONTACT_SHEET_COUNT}`;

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
        const data = extractContactSheetResponse(payload, preset, startSeed);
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
          error: `Unable to load solid contact sheet from ${endpoint}. Please confirm the Axiom backend server is running. (${detail})`,
        });
      }
    })();

    return () => {
      controller.abort();
    };
  }, [mode, preset, startSeed, sheetRequestKey]);

  // Showcase handlers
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
    if (mode === "showcase") {
      setShowcaseNonce((n) => n + 1);
    } else {
      setSheetNonce((n) => n + 1);
    }
  };

  const isMobileViewport = viewportMode === "mobile";
  const activeError =
    mode === "showcase" ? showcaseState.error : sheetState.error;

  const showcaseValidCount = showcaseState.items.filter(
    (item) => (item.validation_errors?.length ?? 0) === 0
  ).length;

  const selectedPresetLabel =
    PRESET_OPTIONS.find((option) => option.id === preset)?.label ?? preset;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              3D Solids &amp; Nets Preview
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Visual audit workbench for deterministic 3D solids and 2D nets{" "}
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
                aria-selected={mode === "showcase"}
                onClick={() => setMode("showcase")}
                className={
                  mode === "showcase"
                    ? "rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm transition cursor-pointer"
                    : "rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                }
              >
                {showcaseState.items.length > 0
                  ? `Showcase (${showcaseState.items.length} Presets)`
                  : "Showcase (17 Presets)"}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "sheet"}
                onClick={() => setMode("sheet")}
                className={
                  mode === "sheet"
                    ? "rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white shadow-sm transition cursor-pointer"
                    : "rounded-lg px-3.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                }
              >
                Contact Sheet (12 Seeds)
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
                    ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition cursor-pointer"
                    : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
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
                    ? "rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-medium text-white shadow-sm transition cursor-pointer"
                    : "rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                }
              >
                Mobile (360 px)
              </button>
            </div>
          </div>
        </header>

        {/* Controls Bar */}
        {mode === "showcase" ? (
          <section
            aria-label="Seed Controls"
            className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
          >
            <button
              type="button"
              onClick={() => applySeed(seed - 1)}
              disabled={seed <= 0}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              Previous Seed
            </button>

            <div className="flex items-center gap-2">
              <label
                htmlFor="solid-seed-input"
                className="text-sm font-medium text-slate-700"
              >
                Seed
              </label>
              <input
                id="solid-seed-input"
                type="number"
                min={0}
                step={1}
                value={seedInput}
                onChange={handleSeedInputChange}
                onBlur={handleSeedInputBlur}
                className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <button
              type="button"
              onClick={() => applySeed(seed + 1)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer"
            >
              Next Seed
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-medium text-slate-500">
                Quick Seeds:
              </span>
              {QUICK_SEEDS.map((quickSeed) => (
                <button
                  key={quickSeed}
                  type="button"
                  onClick={() => applySeed(quickSeed)}
                  className={
                    seed === quickSeed
                      ? "rounded-lg border border-indigo-600 bg-indigo-600 px-2.5 py-1.5 font-mono text-xs font-semibold text-white shadow-2xs transition cursor-pointer"
                      : "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                  }
                >
                  {quickSeed}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleRandomiseSeed}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 cursor-pointer"
            >
              Randomise Seed
            </button>

            <div className="ml-auto flex items-center gap-3">
              {isLoading ? (
                <span className="text-sm text-slate-500" role="status">
                  Loading solids...
                </span>
              ) : !showcaseState.error && showcaseState.items.length > 0 ? (
                <span className="text-sm font-medium text-slate-600">
                  Seed {seed} &middot; {showcaseValidCount} of{" "}
                  {showcaseState.items.length} valid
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
                htmlFor="solid-preset-select"
                className="text-sm font-medium text-slate-700"
              >
                Preset
              </label>
              <select
                id="solid-preset-select"
                value={preset}
                onChange={(e) => setPreset(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {PRESET_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="hidden h-6 w-px bg-slate-200 sm:block" />

            <button
              type="button"
              onClick={() => applyStartSeed(startSeed - CONTACT_SHEET_COUNT)}
              disabled={startSeed <= 1}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              Previous 12
            </button>

            <div className="flex items-center gap-2">
              <label
                htmlFor="solid-start-seed-input"
                className="text-sm font-medium text-slate-700"
              >
                Start Seed
              </label>
              <input
                id="solid-start-seed-input"
                type="number"
                min={1}
                step={1}
                value={startSeedInput}
                onChange={handleStartSeedInputChange}
                onBlur={handleStartSeedInputBlur}
                className="w-24 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            <button
              type="button"
              onClick={() => applyStartSeed(startSeed + CONTACT_SHEET_COUNT)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 cursor-pointer"
            >
              Next 12
            </button>

            <button
              type="button"
              onClick={handleRandomiseBatch}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-500/40 cursor-pointer"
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
              className="mt-4 rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-800 transition hover:bg-red-100 cursor-pointer"
            >
              Retry Request
            </button>
          </div>
        ) : null}

        {/* Showcase Mode Content */}
        {mode === "showcase" ? (
          <>
            {isShowcaseLoading && showcaseState.items.length === 0 ? (
              <div
                className={
                  isMobileViewport
                    ? "grid grid-cols-1 gap-6"
                    : "grid grid-cols-1 gap-6 md:grid-cols-2"
                }
              >
                {Array.from({ length: 6 }, (_, idx) => (
                  <div
                    key={`showcase-skeleton-${idx}`}
                    className={
                      isMobileViewport
                        ? "mx-auto w-full max-w-[360px] animate-pulse rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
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

            {!showcaseState.error && showcaseState.items.length > 0 ? (
              <section
                aria-label="Generated 3D Solids and Nets"
                className={`${
                  isMobileViewport
                    ? "grid grid-cols-1 gap-6"
                    : "grid grid-cols-1 gap-6 md:grid-cols-2"
                } transition-opacity ${
                  isShowcaseLoading ? "opacity-60" : "opacity-100"
                }`}
              >
                {showcaseState.items.map((item) => (
                  <SolidAuditCard
                    key={`${item.id}-${item.seed}`}
                    item={item}
                    heading={item.title}
                    subtitle={item.preset || item.concept_tag}
                    isMobileViewport={isMobileViewport}
                  />
                ))}
              </section>
            ) : null}

            {!isShowcaseLoading &&
            !showcaseState.error &&
            showcaseState.items.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                No solid diagrams were returned for seed {seed}.
              </div>
            ) : null}
          </>
        ) : null}

        {/* Contact Sheet Mode Content */}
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
                  title={sheetState.data.title || selectedPresetLabel}
                  startSeed={sheetState.data.start_seed}
                  count={sheetState.data.count}
                />

                {sheetState.data.diagrams.length > 0 ? (
                  <section
                    aria-label="12-Seed Solid Contact Sheet Diagrams"
                    className={
                      isMobileViewport
                        ? "grid grid-cols-1 gap-5"
                        : "grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3"
                    }
                  >
                    {sheetState.data.diagrams.map((item, idx) => (
                      <SolidAuditCard
                        key={`${item.id}-${item.seed}-${idx}`}
                        item={item}
                        heading={
                          item.title
                            ? `${item.title} (Seed ${item.seed})`
                            : `Seed ${item.seed}`
                        }
                        subtitle={item.preset || item.concept_tag}
                        isMobileViewport={isMobileViewport}
                      />
                    ))}
                  </section>
                ) : (
                  <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                    No contact sheet diagrams were returned for{" "}
                    {selectedPresetLabel} starting at seed {startSeed}.
                  </div>
                )}
              </div>
            ) : null}

            {isSheetLoading && !sheetState.data ? (
              <>
                <div className="mb-6 animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  <div className="mb-3 h-5 w-64 rounded bg-slate-200" />
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {Array.from({ length: 2 }, (_, idx) => (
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
                          ? "mx-auto w-full max-w-[360px] animate-pulse rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-sm"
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
