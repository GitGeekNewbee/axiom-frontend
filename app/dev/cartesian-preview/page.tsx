"use client";

import React, { useEffect, useMemo, useState } from "react";
import { CartesianDiagram } from "@/components/geometry/CartesianDiagram";
import { SaLatexMath } from "@/components/LessonPlayer";
import { sanitizeLatexForSaMath } from "@/components/notebook/LessonMarkdownRenderer";
import SketchGateCard, {
  type SketchAnchorValueMap,
} from "@/components/sketch/SketchGateCard";
import { getApiBaseUrl } from "@/lib/api";
import { getAuthHeaders, isDevRoutesEnvEnabled } from "@/lib/auth";
import type { CartesianDiagramSpec } from "@/lib/cartesianSpec";
import type { SketchSelfCheckResponse } from "@/lib/practiceApi";
import { extractCartesianDiagramsFromMarkdown } from "./cartesianMarkdownParser";
import {
  buildOptionBSketchFixtures,
  type OptionBSketchFixture,
} from "./optionBSketchFixtures";
import {
  WAVE6_NODES,
  buildWave6Fixtures,
  type CartesianWorkbenchItem,
  type Wave6NodeId,
} from "./wave6Fixtures";
import {
  buildWave9Fixtures,
  type Wave9WorkbenchItem,
} from "./wave9Fixtures";

type PreviewMode = "live" | "fixtures" | "wave9" | "option_b";
type ViewportMode = "desktop" | "mobile";
type NodeFilter = "all" | Wave6NodeId;

interface LiveNodeFetchResult {
  nodeId: Wave6NodeId;
  ok: boolean;
  diagramCount: number;
  error: string | null;
}

interface LiveFetchState {
  fetchedNonce: number | null;
  items: CartesianWorkbenchItem[];
  nodeResults: LiveNodeFetchResult[];
  backendOffline: boolean;
  offlineDetail: string | null;
}

function collectHighlightIds(spec: CartesianDiagramSpec): string[] {
  const ids = new Set<string>();
  for (const poly of spec.polygons ?? []) {
    if (poly.highlightId) ids.add(poly.highlightId);
  }
  for (const vec of spec.vectors ?? []) {
    if (vec.highlightId) ids.add(vec.highlightId);
  }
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

interface CartesianWorkbenchCardProps {
  item: CartesianWorkbenchItem | Wave9WorkbenchItem;
  viewportMode: ViewportMode;
}

function CartesianWorkbenchCard({
  item,
  viewportMode,
}: CartesianWorkbenchCardProps) {
  const [selectedHighlight, setSelectedHighlight] = useState<string | null>(
    null
  );
  const isMobileViewport = viewportMode === "mobile";
  const highlightOptions = item.spec ? collectHighlightIds(item.spec) : [];
  const isValid = item.spec !== null && item.validationError === null;
  const altText = item.spec?.altText ?? "No altText available";

  return (
    <article
      className={
        isMobileViewport
          ? "mx-auto flex w-full max-w-[360px] flex-col rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-md"
          : "flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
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
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-block rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 font-mono text-xs font-medium text-indigo-700">
              {item.nodeId}
            </span>
            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
              {item.source === "live"
                ? `Diagram ${item.diagramIndex} of ${item.diagramTotal}`
                : "Built-In Fixture"}
            </span>
          </div>
          <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
            {item.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {altText}
          </p>
        </div>

        <span
          className={
            isValid
              ? "shrink-0 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700"
              : "shrink-0 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-xs font-medium text-rose-700"
          }
        >
          {isValid ? "Valid v1.0" : "Invalid Spec"}
        </span>
      </div>

      {item.validationError ? (
        <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          <p className="font-semibold text-rose-900">Validation Issue</p>
          <p className="mt-1">{item.validationError}</p>
        </div>
      ) : null}

      {item.spec ? (
        <div
          className={
            isMobileViewport
              ? "flex flex-1 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-white p-1.5"
              : "flex flex-1 items-center justify-center overflow-hidden rounded-lg border border-slate-100 bg-slate-50/50 p-3"
          }
        >
          <CartesianDiagram
            spec={item.spec}
            activeHighlightIds={
              selectedHighlight ? [selectedHighlight] : undefined
            }
            className="w-full"
          />
        </div>
      ) : null}

      {highlightOptions.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
          <span className="text-xs font-medium text-slate-500">Spotlight:</span>
          <button
            type="button"
            onClick={() => setSelectedHighlight(null)}
            className={`cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition ${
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
              className={`cursor-pointer rounded-md px-2 py-1 text-xs font-medium transition ${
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

      <details className="mt-3 rounded-lg border border-slate-200 bg-slate-50">
        <summary className="cursor-pointer select-none px-3 py-2 text-xs font-medium text-slate-700 hover:text-indigo-700">
          Inspect JSON &amp; Alt Text
        </summary>
        <div className="space-y-2 border-t border-slate-200 p-3">
          <div className="rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-700">
            <span className="font-semibold text-slate-900">altText: </span>
            {altText}
          </div>
          <pre className="max-h-72 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
            {item.rawJson}
          </pre>
        </div>
      </details>
    </article>
  );
}

interface OptionBPreviewCardProps {
  fixture: OptionBSketchFixture;
  viewportMode: ViewportMode;
}

function OptionBPreviewCard({
  fixture,
  viewportMode,
}: OptionBPreviewCardProps) {
  const [values, setValues] = useState<SketchAnchorValueMap>(
    () => fixture.initialValues
  );
  const [selfCheckResult, setSelfCheckResult] =
    useState<SketchSelfCheckResponse | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [resetNonce, setResetNonce] = useState<number>(0);

  const isMobileViewport = viewportMode === "mobile";

  const handleResetFixture = () => {
    setValues(fixture.initialValues);
    setSelfCheckResult(null);
    setPreviewNote(null);
    setResetNonce((n) => n + 1);
  };

  return (
    <article
      data-testid={`option-b-fixture-${fixture.id}`}
      className={
        isMobileViewport
          ? "mx-auto flex w-full max-w-[360px] flex-col rounded-2xl border-2 border-slate-300 bg-white p-3.5 shadow-md"
          : "flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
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

      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <span className="inline-block rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-xs font-medium text-indigo-700">
              {fixture.stageLabel}
            </span>
            <span className="inline-block rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
              {fixture.subVariant}
            </span>
            {fixture.misconceptionBadge ? (
              <span className="inline-block rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-[11px] font-medium text-amber-800">
                {fixture.misconceptionBadge}
              </span>
            ) : null}
          </div>
          <h2 className="text-sm font-semibold text-slate-900 sm:text-base">
            {fixture.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-600">
            {fixture.subtitle}
          </p>
        </div>

        {(selfCheckResult !== null || previewNote !== null) && (
          <button
            type="button"
            onClick={handleResetFixture}
            className="shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            Reset
          </button>
        )}
      </div>

      <div className="mb-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 text-sm font-medium text-slate-900">
        <SaLatexMath content={sanitizeLatexForSaMath(fixture.promptLatex)} />
      </div>

      <SketchGateCard
        key={`${fixture.id}-${resetNonce}`}
        sketchPrompt={fixture.sketchPrompt}
        values={values}
        onChange={setValues}
        onSubmitAnchors={(answers, isSlipRetry) => {
          const summary = answers.map((a) => `(${a.x} ; ${a.y})`).join(", ");
          setPreviewNote(
            `Simulated submit (is_slip_retry=${String(isSlipRetry)}): ${summary}`
          );
        }}
        onSubmitSelfCheck={({ outcome, checkedIds, failedCheckIds }) => {
          setSelfCheckResult({
            session_id: `preview-${fixture.id}`,
            attempt_id: fixture.submitResult?.event_id ?? "preview-attempt",
            outcome,
            checked_ids: checkedIds,
            failed_check_ids: failedCheckIds,
            next_action:
              outcome === "matched" ? "advance" : "spawn_twin_sub_variant",
            recommended_sub_variant:
              outcome === "mismatch" ? fixture.subVariant : null,
            next_problem: null,
          });
        }}
        onAdvanceNext={() =>
          setPreviewNote("Simulated transition: Next problem unlocked.")
        }
        onTrySimilar={() =>
          setPreviewNote(
            `Simulated transition: Loading twin problem (${fixture.subVariant}).`
          )
        }
        onProceedToTwin={() =>
          setPreviewNote(
            `Simulated transition: Spawning twin sketch (${fixture.subVariant}) with fresh numbers.`
          )
        }
        submitResult={fixture.submitResult}
        selfCheckResult={selfCheckResult}
        dark={false}
      />

      {previewNote ? (
        <div
          role="status"
          className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
        >
          {previewNote}
        </div>
      ) : null}
    </article>
  );
}

export default function CartesianPreviewPage() {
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
  return <CartesianPreviewWorkbench />;
}

function CartesianPreviewWorkbench() {
  const [previewMode, setPreviewMode] = useState<PreviewMode>("live");
  const [viewportMode, setViewportMode] = useState<ViewportMode>("desktop");
  const [selectedNode, setSelectedNode] = useState<NodeFilter>("all");
  const [refreshNonce, setRefreshNonce] = useState<number>(0);
  const [liveState, setLiveState] = useState<LiveFetchState>({
    fetchedNonce: null,
    items: [],
    nodeResults: [],
    backendOffline: false,
    offlineDetail: null,
  });

  const fixtureItems = useMemo(() => buildWave6Fixtures(), []);
  const wave9Items = useMemo(() => buildWave9Fixtures(), []);
  const optionBFixtures = useMemo(() => buildOptionBSketchFixtures(), []);

  useEffect(() => {
    if (previewMode !== "live") {
      return;
    }

    const controller = new AbortController();
    const apiBase = getApiBaseUrl();

    (async () => {
      const settled = await Promise.all(
        WAVE6_NODES.map(async (node) => {
          const endpoint = `${apiBase}/v1/curriculum/nodes/${encodeURIComponent(node.id)}/lesson`;
          try {
            const response = await fetch(endpoint, {
              method: "GET",
              headers: getAuthHeaders({ Accept: "application/json" }),
              cache: "no-store",
              signal: controller.signal,
            });
            if (!response.ok) {
              return {
                nodeId: node.id,
                ok: false,
                items: [] as CartesianWorkbenchItem[],
                error: `HTTP ${response.status}${response.statusText ? ` (${response.statusText})` : ""}`,
                networkError: false,
              };
            }
            const payload = (await response.json()) as {
              lesson_markdown?: string | null;
            } | null;
            const markdown = payload?.lesson_markdown ?? "";
            const extracted = extractCartesianDiagramsFromMarkdown(
              node.id,
              markdown
            );
            return {
              nodeId: node.id,
              ok: true,
              items: extracted,
              error: null,
              networkError: false,
            };
          } catch (err: unknown) {
            const detail =
              err instanceof Error ? err.message : "Network request failed.";
            return {
              nodeId: node.id,
              ok: false,
              items: [] as CartesianWorkbenchItem[],
              error: detail,
              networkError: true,
            };
          }
        })
      );

      if (controller.signal.aborted) {
        return;
      }

      const allItems = settled.flatMap((entry) => entry.items);
      const nodeResults: LiveNodeFetchResult[] = settled.map((entry) => ({
        nodeId: entry.nodeId,
        ok: entry.ok,
        diagramCount: entry.items.length,
        error: entry.error,
      }));
      const failedCount = settled.filter((entry) => !entry.ok).length;
      const backendOffline = failedCount === WAVE6_NODES.length;
      const firstError =
        settled.find((entry) => entry.error !== null)?.error ?? null;

      setLiveState({
        fetchedNonce: refreshNonce,
        items: allItems,
        nodeResults,
        backendOffline,
        offlineDetail: firstError
          ? `Could not load live Wave 6 lessons from ${apiBase} (${firstError}).`
          : null,
      });
    })();

    return () => {
      controller.abort();
    };
  }, [previewMode, refreshNonce]);

  const isLoadingLive =
    previewMode === "live" && liveState.fetchedNonce !== refreshNonce;
  const sourceItems = previewMode === "live" ? liveState.items : fixtureItems;

  const filteredItems = useMemo(() => {
    if (selectedNode === "all") {
      return sourceItems;
    }
    return sourceItems.filter((item) => item.nodeId === selectedNode);
  }, [sourceItems, selectedNode]);

  const countsByNode = useMemo(() => {
    const counts: Record<Wave6NodeId, number> = {
      gr9_pfa_014: 0,
      gr9_pfa_015: 0,
      gr9_pfa_016: 0,
      gr9_pfa_017: 0,
      gr9_pfa_018: 0,
      gr9_pfa_019: 0,
    };
    for (const item of sourceItems) {
      counts[item.nodeId] += 1;
    }
    return counts;
  }, [sourceItems]);

  const isMobileViewport = viewportMode === "mobile";
  const failedLiveNodes = liveState.nodeResults.filter((res) => !res.ok);

  return (
    <main className="min-h-screen w-full overflow-x-hidden bg-slate-50 text-slate-900">
      <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 lg:px-8">
        <header className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Cartesian Plane Preview
            </h1>
            <p className="mt-1 text-sm text-slate-600">
              Visual contact-sheet workbench for Wave 6 Grade 9 Linear Graphs (
              <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                gr9_pfa_014
              </code>
              –
              <code className="rounded bg-slate-200/70 px-1.5 py-0.5 font-mono text-xs text-slate-800">
                gr9_pfa_019
              </code>
              ) across Desktop and Mobile (360 px) viewports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Mode Toggle */}
            <div
              role="tablist"
              aria-label="Preview Source Mode"
              className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === "live"}
                onClick={() => setPreviewMode("live")}
                className={
                  previewMode === "live"
                    ? "cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
                }
              >
                Live Wave 6 Lessons (gr9_pfa_014–019)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === "fixtures"}
                onClick={() => setPreviewMode("fixtures")}
                className={
                  previewMode === "fixtures"
                    ? "cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
                }
              >
                Built-In Fixtures
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === "wave9"}
                onClick={() => setPreviewMode("wave9")}
                className={
                  previewMode === "wave9"
                    ? "cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
                }
              >
                Wave 9 Transformations (3)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === "option_b"}
                onClick={() => setPreviewMode("option_b")}
                className={
                  previewMode === "option_b"
                    ? "cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
                }
              >
                Option B Sketching (4 States)
              </button>
            </div>

            {/* Viewport Width Toggle */}
            <div
              role="group"
              aria-label="Viewport Width"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs"
            >
              <button
                type="button"
                aria-pressed={viewportMode === "desktop"}
                onClick={() => setViewportMode("desktop")}
                className={
                  viewportMode === "desktop"
                    ? "cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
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
                    ? "cursor-pointer rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white shadow-xs transition sm:text-sm"
                    : "cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 sm:text-sm"
                }
              >
                Mobile (360 px)
              </button>
            </div>
          </div>
        </header>

        {/* Option B Pen-and-Paper Sketching Workbench (All 4 States) */}
        {previewMode === "option_b" ? (
          <section
            aria-label="Option B Pen-and-Paper Sketching Fixtures"
            className="space-y-5"
          >
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs sm:text-sm">
              Inspecting all 4 Option B learner states (Working, Attempt 1 Retry
              with <code className="font-mono text-slate-800">COORDINATE_SWAP</code>,
              Revealed 3-Point Self-Check, and Retries Exhausted). Toggle{" "}
              <span className="font-semibold text-slate-800">Mobile (360 px)</span>{" "}
              above to audit touch targets and spacing.
            </div>
            <div
              className={
                isMobileViewport
                  ? "grid grid-cols-1 gap-6 lg:grid-cols-2"
                  : "grid grid-cols-1 gap-6 xl:grid-cols-2"
              }
            >
              {optionBFixtures.map((fixture) => (
                <OptionBPreviewCard
                  key={fixture.id}
                  fixture={fixture}
                  viewportMode={viewportMode}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Wave 9 Transformations Workbench (3 Phase 0 Fixtures) */}
        {previewMode === "wave9" ? (
          <section
            aria-label="Wave 9 Transformation Fixtures"
            className="space-y-5"
          >
            <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 shadow-xs sm:text-sm">
              Inspecting all 3 Wave 9 Phase 0 Transformation fixtures
              (Translation with vector arrows, Reflection in{" "}
              <code className="font-mono text-slate-800">y = x</code>, and
              Enlargement from{" "}
              <code className="font-mono text-slate-800">O(0 ; 0)</code> with
              cross centre marker and dashed rays). Toggle{" "}
              <span className="font-semibold text-slate-800">
                Mobile (360 px)
              </span>{" "}
              above to audit legibility and spacing.
            </div>
            <div
              className={
                isMobileViewport
                  ? "grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3"
                  : "grid grid-cols-1 gap-6 md:grid-cols-2"
              }
            >
              {wave9Items.map((item) => (
                <CartesianWorkbenchCard
                  key={`wave9-${item.id}`}
                  item={item}
                  viewportMode={viewportMode}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Node Filter Pills & Live Refresh Bar */}
        {previewMode === "live" || previewMode === "fixtures" ? (
        <>
        <section
          aria-label="Node Filters"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedNode("all")}
              className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-medium transition ${
                selectedNode === "all"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              All ({sourceItems.length})
            </button>
            {WAVE6_NODES.map((node) => {
              const count = countsByNode[node.id];
              const isSelected = selectedNode === node.id;
              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedNode(node.id)}
                  title={node.title}
                  className={`cursor-pointer rounded-full px-3 py-1.5 font-mono text-xs font-medium transition ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {node.id}
                  <span
                    className={`ml-1 font-sans ${
                      isSelected ? "text-indigo-100" : "text-slate-500"
                    }`}
                  >
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          {previewMode === "live" ? (
            <div className="flex items-center gap-2">
              {isLoadingLive ? (
                <span className="text-xs text-slate-500" role="status">
                  Fetching live lessons…
                </span>
              ) : null}
              <button
                type="button"
                onClick={() => setRefreshNonce((n) => n + 1)}
                disabled={isLoadingLive}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Refresh Live Lessons
              </button>
            </div>
          ) : (
            <span className="text-xs font-medium text-slate-500">
              Showing {filteredItems.length} of {fixtureItems.length} Wave 6
              fixtures
            </span>
          )}
        </section>

        {/* Non-blocking Offline Notice in Live Mode */}
        {previewMode === "live" && !isLoadingLive && liveState.backendOffline ? (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900 sm:p-5"
          >
            <h2 className="text-sm font-semibold text-amber-950 sm:text-base">
              Local Backend Offline
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-amber-900 sm:text-sm">
              {liveState.offlineDetail ??
                "Unable to reach the Axiom backend lesson endpoints."}{" "}
              Switch to Built-In Fixtures to inspect all 6 Wave 6 Grade 9 Linear
              Graphs topologies offline.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode("fixtures")}
                className="cursor-pointer rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-amber-800 sm:text-sm"
              >
                Switch to Built-In Fixtures
              </button>
              <button
                type="button"
                onClick={() => setRefreshNonce((n) => n + 1)}
                className="cursor-pointer rounded-lg border border-amber-300 bg-white px-3.5 py-1.5 text-xs font-medium text-amber-900 transition hover:bg-amber-100 sm:text-sm"
              >
                Retry Live Lessons
              </button>
            </div>
          </div>
        ) : null}

        {/* Partial Live Fetch Warning (when backend is reachable but some nodes failed) */}
        {previewMode === "live" &&
        !isLoadingLive &&
        !liveState.backendOffline &&
        failedLiveNodes.length > 0 ? (
          <div
            role="status"
            className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <span className="font-semibold">Some lesson nodes were unavailable: </span>
            {failedLiveNodes
              .map((res) => `${res.nodeId} (${res.error ?? "error"})`)
              .join(", ")}
            .
          </div>
        ) : null}

        {/* Loading Skeleton */}
        {isLoadingLive ? (
          <div
            className={
              isMobileViewport
                ? "grid grid-cols-1 gap-6"
                : "grid grid-cols-1 gap-6 md:grid-cols-2"
            }
          >
            {Array.from({ length: 6 }, (_, idx) => (
              <div
                key={`cartesian-skeleton-${idx}`}
                className={
                  isMobileViewport
                    ? "mx-auto w-full max-w-[360px] animate-pulse rounded-2xl border-2 border-slate-200 bg-white p-4 shadow-xs"
                    : "animate-pulse rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
                }
              >
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div className="h-5 w-36 rounded bg-slate-200" />
                  <div className="h-5 w-16 rounded-full bg-slate-200" />
                </div>
                <div className="h-60 rounded-lg bg-slate-100" />
              </div>
            ))}
          </div>
        ) : null}

        {/* Empty State (Live mode reachable, but selected filter has 0 diagrams) */}
        {!isLoadingLive &&
        !liveState.backendOffline &&
        filteredItems.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900">
              No Cartesian Diagrams Found
            </h2>
            <p className="mt-1 text-xs text-slate-600 sm:text-sm">
              {selectedNode === "all"
                ? "None of the live Wave 6 lessons currently include a fenced cartesian-diagram block."
                : `No fenced cartesian-diagram blocks were found in ${selectedNode}.`}
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {selectedNode !== "all" ? (
                <button
                  type="button"
                  onClick={() => setSelectedNode("all")}
                  className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Show All Nodes
                </button>
              ) : null}
              {previewMode === "live" ? (
                <button
                  type="button"
                  onClick={() => setPreviewMode("fixtures")}
                  className="cursor-pointer rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  Open Built-In Fixtures
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Contact Sheet Grid */}
        {!isLoadingLive && filteredItems.length > 0 ? (
          <section
            aria-label="Cartesian Diagram Contact Sheet"
            className={
              isMobileViewport
                ? "grid grid-cols-1 gap-6 lg:grid-cols-2 xl:grid-cols-3"
                : "grid grid-cols-1 gap-6 md:grid-cols-2"
            }
          >
            {filteredItems.map((item) => (
              <CartesianWorkbenchCard
                key={`${previewMode}-${item.id}`}
                item={item}
                viewportMode={viewportMode}
              />
            ))}
          </section>
        ) : null}
        </>
        ) : null}
      </div>
    </main>
  );
}
