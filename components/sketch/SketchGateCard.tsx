"use client";

import React, { useMemo, useRef, useState } from "react";
import { CartesianDiagram } from "@/components/geometry/CartesianDiagram";
import {
  SaLatexMath,
  type PracticeSubmitResponse,
} from "@/components/LessonPlayer";
import { sanitizeLatexForSaMath } from "@/components/notebook/LessonMarkdownRenderer";
import { formatSaNumber } from "@/lib/cartesianSpec";
import type {
  SketchAnchorAnswer,
  SketchAnchorPrompt,
  SketchAnchorResult,
  SketchBoundsSpec,
  SketchPromptPayload,
  SketchSelfCheckCategory,
  SketchSelfCheckResponse,
} from "@/lib/practiceApi";

export type SketchAnchorValueMap = Record<string, { x: string; y: string }>;

export function buildInitialSketchAnchorValues(
  sketchPrompt?: SketchPromptPayload | null
): SketchAnchorValueMap {
  const out: SketchAnchorValueMap = {};
  if (!sketchPrompt?.anchors) return out;
  for (const anchor of sketchPrompt.anchors) {
    out[anchor.anchor_id] = {
      x: anchor.x_fixed !== null ? anchor.x_fixed : "",
      y: anchor.y_fixed !== null ? anchor.y_fixed : "",
    };
  }
  return out;
}

export function serializeSketchAnchorAnswers(
  sketchPrompt: SketchPromptPayload,
  values: SketchAnchorValueMap
): SketchAnchorAnswer[] {
  return sketchPrompt.anchors.map((anchor) => {
    const entry = values[anchor.anchor_id];
    const xVal =
      anchor.x_fixed !== null ? anchor.x_fixed : (entry?.x ?? "").trim();
    const yVal =
      anchor.y_fixed !== null ? anchor.y_fixed : (entry?.y ?? "").trim();
    return {
      anchor_id: anchor.anchor_id,
      x: xVal,
      y: yVal,
    };
  });
}

export function formatSketchScaleGuide(gridHint: SketchBoundsSpec): string {
  const xMinStr = formatSaNumber(gridHint.x_min);
  const xMaxStr = formatSaNumber(gridHint.x_max);
  const yMinStr = formatSaNumber(gridHint.y_min);
  const yMaxStr = formatSaNumber(gridHint.y_max);
  const stepStr = formatSaNumber(gridHint.step);
  if (gridHint.x_min === gridHint.y_min && gridHint.x_max === gridHint.y_max) {
    return `Draw axes from ${xMinStr} to ${xMaxStr}, counting in ${stepStr}s`;
  }
  return `Draw x-axis from ${xMinStr} to ${xMaxStr} and y-axis from ${yMinStr} to ${yMaxStr}, counting in ${stepStr}s`;
}

function formatFixedDisplay(value: string): string {
  return value.replace(/(\d)\.(\d)/g, "$1,$2");
}

function toggleLeadingMinus(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "-";
  if (trimmed === "-") return "";
  if (trimmed.startsWith("-") || trimmed.startsWith("−")) {
    return trimmed.slice(1);
  }
  return `-${trimmed}`;
}

const CATEGORY_LABELS: Record<SketchSelfCheckCategory, string> = {
  axes: "Axes",
  points: "Points",
  line: "Line",
  orientation: "Orientation",
  intersection: "Intersection",
};

export interface SketchGateCardProps {
  sketchPrompt: SketchPromptPayload;
  values: SketchAnchorValueMap;
  onChange: (nextValues: SketchAnchorValueMap) => void;
  onSubmitAnchors: (
    answers: SketchAnchorAnswer[],
    isSlipRetry: boolean
  ) => void | Promise<void>;
  onSubmitSelfCheck: (params: {
    outcome: "matched" | "mismatch";
    checkedIds: string[];
    failedCheckIds: string[];
  }) => void | Promise<void>;
  onAdvanceNext?: () => void;
  onTrySimilar?: () => void;
  onProceedToTwin?: () => void;
  advanceButtonLabel?: string;
  submitResult?: PracticeSubmitResponse | null;
  selfCheckResult?: SketchSelfCheckResponse | null;
  fallbackSolutionSteps?: string[] | null;
  isSubmitting?: boolean;
  isSubmittingSelfCheck?: boolean;
  selfCheckError?: string | null;
  networkError?: string | null;
  initialCheckedIds?: string[];
  dark?: boolean;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
}

export const SketchGateCard: React.FC<SketchGateCardProps> = ({
  sketchPrompt,
  values,
  onChange,
  onSubmitAnchors,
  onSubmitSelfCheck,
  onAdvanceNext,
  onTrySimilar,
  onProceedToTwin,
  advanceButtonLabel = "Next problem",
  submitResult = null,
  selfCheckResult = null,
  fallbackSolutionSteps = null,
  isSubmitting = false,
  isSubmittingSelfCheck = false,
  selfCheckError = null,
  networkError = null,
  initialCheckedIds,
  dark = false,
  firstInputRef,
}) => {
  const [checkedIds, setCheckedIds] = useState<string[]>(
    () => initialCheckedIds ?? []
  );
  const [activeField, setActiveField] = useState<{
    anchorId: string;
    axis: "x" | "y";
  } | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const isSubmitCorrect = Boolean(
    submitResult &&
      (submitResult.is_correct === true ||
        submitResult.evaluation_status === "CORRECT")
  );
  const isRevealSketch = Boolean(submitResult?.reveal_sketch);
  const isAttempt1Retry = Boolean(
    submitResult &&
      !isSubmitCorrect &&
      submitResult.retry_fork_active &&
      !isRevealSketch
  );
  const isRetriesExhaustedReveal = Boolean(
    submitResult &&
      !isSubmitCorrect &&
      isRevealSketch &&
      !submitResult.awaiting_self_check
  );
  const isAnchorPassReveal = Boolean(
    submitResult && isSubmitCorrect && isRevealSketch
  );
  const isAnchorsEditableStage =
    !isAnchorPassReveal && !isRetriesExhaustedReveal;

  const anchorResultById = useMemo(() => {
    const map: Record<string, SketchAnchorResult> = {};
    for (const res of submitResult?.anchor_results ?? []) {
      map[res.anchor_id] = res;
    }
    return map;
  }, [submitResult]);

  const isAnchorLockedCorrect = (anchorId: string): boolean =>
    Boolean(isAttempt1Retry && anchorResultById[anchorId]?.is_correct);

  const isAnchorFlaggedIncorrect = (anchorId: string): boolean =>
    Boolean(
      isAttempt1Retry &&
        anchorResultById[anchorId] &&
        !anchorResultById[anchorId].is_correct
    );

  const firstEditableKey = useMemo(() => {
    for (const anchor of sketchPrompt.anchors) {
      const locked = Boolean(
        isAttempt1Retry && anchorResultById[anchor.anchor_id]?.is_correct
      );
      if (locked) continue;
      if (anchor.x_fixed === null) return `${anchor.anchor_id}__x`;
      if (anchor.y_fixed === null) return `${anchor.anchor_id}__y`;
    }
    return null;
  }, [sketchPrompt.anchors, isAttempt1Retry, anchorResultById]);

  const allEditableFieldsFilled = useMemo(() => {
    for (const anchor of sketchPrompt.anchors) {
      const entry = values[anchor.anchor_id];
      if (anchor.x_fixed === null && !(entry?.x ?? "").trim()) {
        return false;
      }
      if (anchor.y_fixed === null && !(entry?.y ?? "").trim()) {
        return false;
      }
    }
    return sketchPrompt.anchors.length > 0;
  }, [sketchPrompt.anchors, values]);

  const scaleGuideText = useMemo(
    () => formatSketchScaleGuide(sketchPrompt.grid_hint),
    [sketchPrompt.grid_hint]
  );

  const selfCheckItems = useMemo(
    () => submitResult?.self_check_items ?? [],
    [submitResult?.self_check_items]
  );
  const checkedIdSet = useMemo(() => new Set(checkedIds), [checkedIds]);
  const allSelfChecksTicked =
    selfCheckItems.length > 0 &&
    selfCheckItems.every((item) => checkedIdSet.has(item.check_id));

  const workedSolutionSteps = useMemo(() => {
    if (!isRetriesExhaustedReveal) return [];
    return (
      submitResult?.solution_steps_sa_latex ?? fallbackSolutionSteps ?? []
    ).filter((s) => typeof s === "string" && s.trim().length > 0);
  }, [isRetriesExhaustedReveal, submitResult, fallbackSolutionSteps]);

  const handleFieldChange = (
    anchorId: string,
    axis: "x" | "y",
    nextVal: string
  ) => {
    const existing = values[anchorId] ?? { x: "", y: "" };
    onChange({
      ...values,
      [anchorId]: {
        ...existing,
        [axis]: nextVal,
      },
    });
  };

  const handleToggleMinusForAnchor = (anchor: SketchAnchorPrompt) => {
    if (!isAnchorsEditableStage || isSubmitting) return;
    if (isAnchorLockedCorrect(anchor.anchor_id)) return;

    const editableAxes: ("x" | "y")[] = [];
    if (anchor.x_fixed === null) editableAxes.push("x");
    if (anchor.y_fixed === null) editableAxes.push("y");
    if (editableAxes.length === 0) return;

    const targetAxis: "x" | "y" =
      activeField &&
      activeField.anchorId === anchor.anchor_id &&
      editableAxes.includes(activeField.axis)
        ? activeField.axis
        : editableAxes[0];

    const current = values[anchor.anchor_id]?.[targetAxis] ?? "";
    const toggled = toggleLeadingMinus(current);
    handleFieldChange(anchor.anchor_id, targetAxis, toggled);
    setActiveField({ anchorId: anchor.anchor_id, axis: targetAxis });

    if (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      const targetEl = inputRefs.current[`${anchor.anchor_id}__${targetAxis}`];
      if (targetEl) {
        setTimeout(() => {
          targetEl.focus();
          targetEl.setSelectionRange(toggled.length, toggled.length);
        }, 0);
      }
    }
  };

  const handleAnchorFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAnchorsEditableStage || !allEditableFieldsFilled || isSubmitting) {
      return;
    }
    const answers = serializeSketchAnchorAnswers(sketchPrompt, values);
    void onSubmitAnchors(answers, isAttempt1Retry);
  };

  const handleToggleCheckItem = (checkId: string) => {
    if (selfCheckResult !== null || isSubmittingSelfCheck) return;
    setCheckedIds((prev) =>
      prev.includes(checkId)
        ? prev.filter((id) => id !== checkId)
        : [...prev, checkId]
    );
  };

  const handleMatchedClick = () => {
    if (!allSelfChecksTicked || isSubmittingSelfCheck || selfCheckResult) {
      return;
    }
    const allIds = selfCheckItems.map((item) => item.check_id);
    void onSubmitSelfCheck({
      outcome: "matched",
      checkedIds: allIds,
      failedCheckIds: [],
    });
  };

  const handleMismatchClick = () => {
    if (isSubmittingSelfCheck || selfCheckResult) return;
    const allIds = selfCheckItems.map((item) => item.check_id);
    const ticked = allIds.filter((id) => checkedIdSet.has(id));
    const unticked = allIds.filter((id) => !checkedIdSet.has(id));
    void onSubmitSelfCheck({
      outcome: "mismatch",
      checkedIds: ticked,
      failedCheckIds: unticked,
    });
  };

  return (
    <div
      data-testid="sketch-gate-card"
      className="space-y-4 min-w-0 max-w-full"
    >
      {/* Stage 1 Header: Subtle Paper-First Badge + Compact Scale Guide */}
      <div
        className={`rounded-xl border px-3.5 py-3 space-y-2 min-w-0 max-w-full ${
          dark
            ? "border-slate-700 bg-slate-800/75 text-slate-100"
            : "border-slate-200/90 bg-slate-50/85 text-slate-800"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="sketch-paper-badge"
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
              dark
                ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-200"
                : "border-indigo-200 bg-indigo-50 text-indigo-800"
            }`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 16 16"
              fill="none"
              className="h-3.5 w-3.5 shrink-0"
            >
              <path
                d="M2.5 13.5h11M3.5 10.5l6.8-6.8a1.1 1.1 0 0 1 1.6 1.6l-6.8 6.8-2.2.6.6-2.2Z"
                stroke="currentColor"
                strokeWidth="1.35"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Sketch on your grid page first
          </span>
        </div>
        <p
          data-testid="sketch-scale-guide"
          className={`text-xs sm:text-sm leading-relaxed break-words ${
            dark ? "text-slate-300" : "text-slate-600"
          }`}
        >
          <span
            className={`font-semibold ${
              dark ? "text-slate-100" : "text-slate-800"
            }`}
          >
            Grid scale:{" "}
          </span>
          {scaleGuideText}
        </p>
      </div>

      {/* Stage 2a: Calm 1-Slip Retry Banner (Graph Remains Hidden) */}
      {isAttempt1Retry && (
        <div
          role="status"
          aria-live="polite"
          data-testid="sketch-retry-banner"
          className={`rounded-xl border px-3.5 py-3 space-y-1 min-w-0 max-w-full ${
            dark
              ? "border-amber-700/70 bg-amber-950/45 text-amber-100"
              : "border-amber-200 bg-amber-50/80 text-amber-950"
          }`}
        >
          <p className="text-xs sm:text-sm font-semibold">
            Check the highlighted key point and try once more
          </p>
          <p
            className={`text-xs leading-relaxed ${
              dark ? "text-amber-200/90" : "text-amber-900/90"
            }`}
          >
            Any correct point is locked in so you do not need to retype it.
          </p>
        </div>
      )}

      {/* Stage 3: Calm Success Banner (Anchor Gate Pass) */}
      {isAnchorPassReveal && (
        <div
          role="status"
          aria-live="polite"
          data-testid="sketch-pass-banner"
          className={`rounded-xl border px-3.5 py-3 min-w-0 max-w-full ${
            dark
              ? "border-emerald-700/80 bg-emerald-950/50 text-emerald-100"
              : "border-emerald-200 bg-emerald-50/85 text-emerald-950"
          }`}
        >
          <p className="text-xs sm:text-sm font-semibold leading-relaxed">
            Your key points match — now compare your paper sketch.
          </p>
        </div>
      )}

      {/* Stage 2b: Calm Retries Exhausted / Reveal Banner */}
      {isRetriesExhaustedReveal && (
        <div
          role="status"
          aria-live="polite"
          data-testid="sketch-exhausted-banner"
          className={`rounded-xl border px-3.5 py-3 space-y-1 min-w-0 max-w-full ${
            dark
              ? "border-amber-700/70 bg-amber-950/40 text-amber-100"
              : "border-amber-200 bg-amber-50/75 text-amber-950"
          }`}
        >
          <p className="text-xs sm:text-sm font-semibold">
            Model sketch and worked steps revealed
          </p>
          <p
            className={`text-xs leading-relaxed ${
              dark ? "text-amber-200/90" : "text-amber-900/90"
            }`}
          >
            Compare your paper sketch with the model graph below, then practise
            a similar problem.
          </p>
        </div>
      )}

      {/* Anchor Coordinate Inputs Section */}
      <form
        onSubmit={handleAnchorFormSubmit}
        className="space-y-3 min-w-0 max-w-full"
      >
        <div className="space-y-2.5 min-w-0 max-w-full">
          {sketchPrompt.anchors.map((anchor) => {
            const entry = values[anchor.anchor_id] ?? { x: "", y: "" };
            const anchorRes = anchorResultById[anchor.anchor_id];
            const lockedCorrect =
              isAnchorLockedCorrect(anchor.anchor_id) ||
              (isAnchorPassReveal && true) ||
              Boolean(isRetriesExhaustedReveal && anchorRes?.is_correct);
            const flaggedIncorrect = isAnchorFlaggedIncorrect(anchor.anchor_id);
            const exhaustedIncorrect = Boolean(
              isRetriesExhaustedReveal && anchorRes && !anchorRes.is_correct
            );
            const anchorEditable =
              isAnchorsEditableStage &&
              !isAnchorLockedCorrect(anchor.anchor_id);
            const hasEditableBox =
              anchorEditable &&
              (anchor.x_fixed === null || anchor.y_fixed === null);

            const xKey = `${anchor.anchor_id}__x`;
            const yKey = `${anchor.anchor_id}__y`;

            const cardBorderClass = lockedCorrect
              ? dark
                ? "border-emerald-700/70 bg-emerald-950/25"
                : "border-emerald-200 bg-emerald-50/40"
              : flaggedIncorrect || exhaustedIncorrect
              ? dark
                ? "border-amber-600/80 bg-amber-950/25"
                : "border-amber-300 bg-amber-50/50"
              : dark
              ? "border-slate-700 bg-slate-900/75"
              : "border-slate-200 bg-white";

            const xInputClass =
              anchor.x_fixed !== null || !anchorEditable
                ? dark
                  ? "border-slate-700 bg-slate-800/80 text-slate-300"
                  : "border-slate-200 bg-slate-100 text-slate-600"
                : flaggedIncorrect
                ? dark
                  ? "border-amber-500/80 bg-slate-950 text-slate-100 focus:border-amber-400 focus:ring-amber-400/20"
                  : "border-amber-400 bg-white text-slate-900 focus:border-amber-500 focus:ring-amber-500/20"
                : dark
                ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20"
                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15";

            const yInputClass =
              anchor.y_fixed !== null || !anchorEditable
                ? dark
                  ? "border-slate-700 bg-slate-800/80 text-slate-300"
                  : "border-slate-200 bg-slate-100 text-slate-600"
                : flaggedIncorrect
                ? dark
                  ? "border-amber-500/80 bg-slate-950 text-slate-100 focus:border-amber-400 focus:ring-amber-400/20"
                  : "border-amber-400 bg-white text-slate-900 focus:border-amber-500 focus:ring-amber-500/20"
                : dark
                ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20"
                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15";

            return (
              <div
                key={anchor.anchor_id}
                data-testid={`sketch-anchor-row-${anchor.anchor_id}`}
                className={`rounded-xl border p-3 sm:p-3.5 space-y-2.5 transition-colors min-w-0 max-w-full ${cardBorderClass}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div
                    className={`text-sm font-medium leading-snug break-words min-w-0 ${
                      dark ? "text-slate-100" : "text-slate-900"
                    }`}
                  >
                    <SaLatexMath
                      content={sanitizeLatexForSaMath(anchor.label_sa_latex)}
                    />
                  </div>

                  {lockedCorrect && (
                    <span
                      data-testid={`sketch-anchor-ok-${anchor.anchor_id}`}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        dark
                          ? "border-emerald-700/80 bg-emerald-950/70 text-emerald-300"
                          : "border-emerald-200 bg-emerald-50 text-emerald-700"
                      }`}
                    >
                      <span aria-hidden="true">✓</span> Correct
                    </span>
                  )}

                  {flaggedIncorrect && (
                    <span
                      data-testid={`sketch-anchor-retry-${anchor.anchor_id}`}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold ${
                        dark
                          ? "border-amber-600/80 bg-amber-950/70 text-amber-200"
                          : "border-amber-300 bg-amber-100/70 text-amber-900"
                      }`}
                    >
                      Check this point
                    </span>
                  )}
                </div>

                {/* Visual Semicolon Coordinate Bracket: ( [ x ] ; [ y ] ) */}
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
                    <span
                      aria-hidden="true"
                      className={`select-none font-mono text-xl font-medium ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`}
                    >
                      (
                    </span>

                    <input
                      ref={(el) => {
                        inputRefs.current[xKey] = el;
                        if (firstInputRef && firstEditableKey === xKey) {
                          firstInputRef.current = el;
                        }
                      }}
                      type="text"
                      inputMode="decimal"
                      aria-label={`x-coordinate for ${anchor.anchor_id}${
                        anchor.x_fixed !== null ? " (fixed)" : ""
                      }`}
                      value={
                        anchor.x_fixed !== null
                          ? formatFixedDisplay(anchor.x_fixed)
                          : entry.x
                      }
                      readOnly={anchor.x_fixed !== null || !anchorEditable}
                      disabled={isSubmitting && anchorEditable}
                      tabIndex={
                        anchor.x_fixed !== null || !anchorEditable ? -1 : 0
                      }
                      placeholder="x"
                      autoComplete="off"
                      spellCheck={false}
                      onFocus={() => {
                        if (anchor.x_fixed === null && anchorEditable) {
                          setActiveField({
                            anchorId: anchor.anchor_id,
                            axis: "x",
                          });
                        }
                      }}
                      onChange={(e) =>
                        handleFieldChange(anchor.anchor_id, "x", e.target.value)
                      }
                      className={`min-h-[44px] w-full min-w-[64px] max-w-[104px] flex-1 rounded-xl border px-2.5 py-2 text-center font-mono text-base font-semibold placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${xInputClass}`}
                    />

                    <span
                      aria-hidden="true"
                      className={`select-none px-0.5 font-mono text-lg font-bold ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`}
                    >
                      ;
                    </span>

                    <input
                      ref={(el) => {
                        inputRefs.current[yKey] = el;
                        if (firstInputRef && firstEditableKey === yKey) {
                          firstInputRef.current = el;
                        }
                      }}
                      type="text"
                      inputMode="decimal"
                      aria-label={`y-coordinate for ${anchor.anchor_id}${
                        anchor.y_fixed !== null ? " (fixed)" : ""
                      }`}
                      value={
                        anchor.y_fixed !== null
                          ? formatFixedDisplay(anchor.y_fixed)
                          : entry.y
                      }
                      readOnly={anchor.y_fixed !== null || !anchorEditable}
                      disabled={isSubmitting && anchorEditable}
                      tabIndex={
                        anchor.y_fixed !== null || !anchorEditable ? -1 : 0
                      }
                      placeholder="y"
                      autoComplete="off"
                      spellCheck={false}
                      onFocus={() => {
                        if (anchor.y_fixed === null && anchorEditable) {
                          setActiveField({
                            anchorId: anchor.anchor_id,
                            axis: "y",
                          });
                        }
                      }}
                      onChange={(e) =>
                        handleFieldChange(anchor.anchor_id, "y", e.target.value)
                      }
                      className={`min-h-[44px] w-full min-w-[64px] max-w-[104px] flex-1 rounded-xl border px-2.5 py-2 text-center font-mono text-base font-semibold placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${yInputClass}`}
                    />

                    <span
                      aria-hidden="true"
                      className={`select-none font-mono text-xl font-medium ${
                        dark ? "text-slate-400" : "text-slate-500"
                      }`}
                    >
                      )
                    </span>
                  </div>

                  {hasEditableBox && (
                    <button
                      type="button"
                      data-testid={`sketch-minus-btn-${anchor.anchor_id}`}
                      aria-label={`Toggle minus sign for ${anchor.anchor_id}`}
                      title="Toggle negative sign (-)"
                      disabled={isSubmitting}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleToggleMinusForAnchor(anchor)}
                      className={`inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border px-2.5 text-base font-bold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
                        dark
                          ? "border-slate-600 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-indigo-950/60"
                          : "border-slate-300 bg-slate-50 text-slate-800 hover:border-indigo-400 hover:bg-indigo-50"
                      }`}
                    >
                      −
                    </button>
                  )}
                </div>

                {/* Targeted Misconception Hint on Attempt 1 Retry */}
                {flaggedIncorrect && anchorRes?.hint_sa_latex && (
                  <div
                    data-testid={`sketch-anchor-hint-${anchor.anchor_id}`}
                    className={`rounded-lg border px-3 py-2 text-xs sm:text-sm leading-relaxed break-words ${
                      dark
                        ? "border-amber-700/70 bg-amber-950/60 text-amber-100"
                        : "border-amber-200 bg-white/95 text-amber-950"
                    }`}
                  >
                    <SaLatexMath
                      content={sanitizeLatexForSaMath(anchorRes.hint_sa_latex)}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Network Error (Anchor Gate) */}
        {networkError && (
          <div
            role="alert"
            className={`rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm ${
              dark
                ? "border-amber-700 bg-amber-950/60 text-amber-100"
                : "border-amber-300 bg-amber-50 text-amber-950"
            }`}
          >
            {networkError}
          </div>
        )}

        {/* Primary Gate Action Button (Stage 1 & Stage 2a only) */}
        {isAnchorsEditableStage && (
          <div className="pt-0.5">
            <button
              type="submit"
              data-testid="sketch-check-points-btn"
              disabled={!allEditableFieldsFilled || isSubmitting}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              {isSubmitting
                ? "Checking key points..."
                : isAttempt1Retry
                ? "Re-check key points"
                : "Check my key points"}
            </button>
          </div>
        )}
      </form>

      {/* Revealed Model Diagram (Strictly Only When reveal_sketch === true) */}
      {isRevealSketch && submitResult?.solution_visual_spec && (
        <div
          data-testid="sketch-revealed-diagram"
          className={`max-w-[420px] mx-auto w-full overflow-hidden rounded-xl border p-2 sm:p-3 text-slate-900 ${
            dark
              ? "border-slate-700 bg-white/95"
              : "border-slate-200 bg-white shadow-2xs"
          }`}
        >
          <CartesianDiagram
            spec={submitResult.solution_visual_spec}
            className="w-full"
          />
        </div>
      )}

      {/* Stage 2b: Worked Solution Steps + Try a Similar Problem */}
      {isRetriesExhaustedReveal && (
        <div className="space-y-3 min-w-0 max-w-full">
          {workedSolutionSteps.length > 0 && (
            <div
              data-testid="sketch-worked-steps"
              className={`rounded-xl border p-3.5 space-y-2 ${
                dark
                  ? "border-slate-700 bg-slate-900/90 text-slate-100"
                  : "border-slate-200 bg-white text-slate-900"
              }`}
            >
              <h3
                className={`text-xs font-bold tracking-wide ${
                  dark ? "text-emerald-300" : "text-emerald-700"
                }`}
              >
                Worked Solution Steps
              </h3>
              <ol className="space-y-1.5 text-xs sm:text-sm">
                {workedSolutionSteps.map((step, idx) => (
                  <li
                    key={idx}
                    className={`flex items-baseline gap-2 border-b border-dashed pb-1.5 last:border-b-0 last:pb-0 ${
                      dark ? "border-slate-800" : "border-slate-200/80"
                    }`}
                  >
                    <span className="shrink-0 font-mono text-[11px] font-bold text-slate-400 tabular-nums">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0 flex-1 overflow-x-auto leading-relaxed">
                      <SaLatexMath content={sanitizeLatexForSaMath(step)} />
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {onTrySimilar && (
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-0.5">
              <p
                className={`text-xs ${
                  dark ? "text-slate-300" : "text-slate-600"
                }`}
              >
                Ready to practise the same sketching method with fresh numbers?
              </p>
              <button
                type="button"
                data-testid="sketch-try-similar-btn"
                onClick={onTrySimilar}
                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 cursor-pointer"
              >
                Try a similar problem
              </button>
            </div>
          )}
        </div>
      )}

      {/* Stage 3: 3-Point Self-Check Checklist + Outcome Actions */}
      {isAnchorPassReveal && (
        <div
          data-testid="sketch-self-check-section"
          className={`rounded-xl border p-3.5 sm:p-4 space-y-3.5 min-w-0 max-w-full ${
            dark
              ? "border-slate-700 bg-slate-900/85 text-slate-100"
              : "border-slate-200 bg-white text-slate-900"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">
              Compare Your Paper Sketch
            </h3>
            {selfCheckItems.length > 0 && (
              <span
                className={`text-xs font-medium tabular-nums ${
                  dark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {checkedIds.length} of {selfCheckItems.length} checked
              </span>
            )}
          </div>

          {selfCheckItems.length > 0 && (
            <div className="space-y-2" role="group" aria-label="Self-check list">
              {selfCheckItems.map((item) => {
                const isChecked = checkedIdSet.has(item.check_id);
                const isLocked =
                  selfCheckResult !== null || isSubmittingSelfCheck;
                return (
                  <label
                    key={item.check_id}
                    data-testid={`sketch-check-row-${item.check_id}`}
                    className={`flex min-h-[44px] items-start gap-3 rounded-xl border px-3 py-2.5 transition ${
                      isLocked ? "cursor-default" : "cursor-pointer"
                    } ${
                      isChecked
                        ? dark
                          ? "border-emerald-700/80 bg-emerald-950/35"
                          : "border-emerald-300 bg-emerald-50/65"
                        : dark
                        ? "border-slate-700 bg-slate-800/70 hover:border-slate-600"
                        : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/30"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={isLocked}
                      onChange={() => handleToggleCheckItem(item.check_id)}
                      className="mt-0.5 h-5 w-5 shrink-0 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer disabled:cursor-default"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="text-xs sm:text-sm leading-relaxed break-words">
                        <SaLatexMath
                          content={sanitizeLatexForSaMath(item.label_sa_latex)}
                        />
                      </div>
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-medium ${
                          dark
                            ? "bg-slate-900/80 text-slate-300"
                            : "bg-white text-slate-600 border border-slate-200/80"
                        }`}
                      >
                        {CATEGORY_LABELS[item.category] ?? "Sketch"}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          )}

          {selfCheckError && (
            <div
              role="alert"
              className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                dark
                  ? "border-amber-700 bg-amber-950/60 text-amber-100"
                  : "border-amber-300 bg-amber-50 text-amber-950"
              }`}
            >
              {selfCheckError}
            </div>
          )}

          {/* Before Self-Check Submitted: Gate Buttons */}
          {selfCheckResult === null && submitResult?.awaiting_self_check ? (
            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                data-testid="sketch-matches-all-btn"
                disabled={!allSelfChecksTicked || isSubmittingSelfCheck}
                onClick={handleMatchedClick}
                className="w-full sm:flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
              >
                {isSubmittingSelfCheck
                  ? "Saving self-check..."
                  : "My sketch matches all 3"}
              </button>
              <button
                type="button"
                data-testid="sketch-mismatch-btn"
                disabled={isSubmittingSelfCheck}
                onClick={handleMismatchClick}
                className={`w-full sm:flex-1 min-h-[44px] inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
                  dark
                    ? "border-slate-600 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-slate-700"
                    : "border-slate-300 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50"
                }`}
              >
                Spot a difference — try another
              </button>
            </div>
          ) : null}

          {/* After Self-Check Outcome: Matched -> Unlock Next Problem */}
          {selfCheckResult?.outcome === "matched" ||
          (isAnchorPassReveal && !submitResult?.awaiting_self_check) ? (
            <div
              data-testid="sketch-matched-complete-bar"
              className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark
                  ? "border-emerald-700/70 bg-emerald-950/40 text-emerald-100"
                  : "border-emerald-200 bg-emerald-50/70 text-emerald-950"
              }`}
            >
              <p className="text-xs sm:text-sm font-medium">
                Self-check complete — your paper sketch matches all 3 points.
              </p>
              {onAdvanceNext && (
                <button
                  type="button"
                  data-testid="sketch-next-problem-btn"
                  onClick={onAdvanceNext}
                  className="w-full sm:w-auto min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 cursor-pointer"
                >
                  {advanceButtonLabel}
                </button>
              )}
            </div>
          ) : null}

          {/* After Self-Check Outcome: Mismatch -> Calm Encouraging Note + Transition */}
          {selfCheckResult?.outcome === "mismatch" ? (
            <div
              role="status"
              aria-live="polite"
              data-testid="sketch-mismatch-complete-bar"
              className={`rounded-xl border p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
                dark
                  ? "border-indigo-700/70 bg-indigo-950/45 text-indigo-100"
                  : "border-indigo-200 bg-indigo-50/70 text-indigo-950"
              }`}
            >
              <p className="text-xs sm:text-sm font-medium">
                Good catch — let&apos;s try one more with fresh numbers.
              </p>
              {onProceedToTwin && (
                <button
                  type="button"
                  data-testid="sketch-proceed-twin-btn"
                  onClick={onProceedToTwin}
                  className="w-full sm:w-auto min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 cursor-pointer"
                >
                  Start fresh sketch
                </button>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
};

export default SketchGateCard;
