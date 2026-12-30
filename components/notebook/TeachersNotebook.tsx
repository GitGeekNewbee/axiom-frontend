"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  rawInputToPreviewLatex,
  SaLatexMath,
  type VisualPayload,
} from "../LessonPlayer";
import DecimalHopVisual, { detectDecimalHopSpec } from "./DecimalHopVisual";
import LessonMarkdownRenderer, {
  RichInline,
  RichMarkdownPrompt,
  sanitizeLatexForSaMath,
} from "./LessonMarkdownRenderer";
import NotebookDiagram from "./NotebookDiagram";
import { GeometryDiagram } from "../geometry/GeometryDiagram";
import type { WorkspaceTheme } from "./theme";
import { getApiBaseUrl } from "../../lib/api";
import { getAuthHeaders, handleUnauthorizedResponse } from "../../lib/auth";
import type { AnyDiagramSpec } from "../../lib/geometryTypes";
import {
  adaptLatexColorsForTheme,
  type DecimalHopSpec,
  type EalTokenDef,
  type MarginBadge,
  type NotebookExample,
  type NotebookPhase,
  type NotebookSource,
  parseRuleBullets,
  toNotebookExample,
} from "./types";

interface TeachersNotebookProps {
  nodeId: string;
  activeKp: number;
  highestUnlockedKp?: number;
  phase: NotebookPhase;
  topicTitle: string;
  apiBaseUrl?: string;
  seed?: number;
  theme?: WorkspaceTheme;
  /** Worked example (faded-step example) for the active KP. */
  workedExample?: NotebookSource | null;
  /** Twin worked example (same KP, different numbers). */
  twinExample?: NotebookSource | null;
  /** Full Markdown lesson content from /v1/practice/next or /v1/curriculum/nodes/{node_id}/lesson. */
  lessonMarkdown?: string | null;
  /** True when the node has a compiled blueprint lesson.md available on the backend. */
  hasBlueprintLesson?: boolean;
  visualPayload?: VisualPayload | null;
  /** Tap-to-define term currently opened from the practice prompt. */
  glossaryToken?: EalTokenDef | null;
  onCloseGlossary?: () => void;
  /** Mobile drawer: show [ Notebook Example ] [ Diagram ] tabs. */
  compactTabs?: boolean;
  /** Reveal every step of the active example (4th-tier hint). */
  forceRevealAll?: boolean;
  /** Optional collapse handler tucked into the notebook header. */
  onCollapse?: () => void;
  /** Full-stage lesson mode vs docked practice split. */
  stageMode?: "lesson" | "practice";
  /** Exit full-stage lesson into docked practice. */
  onExitLesson?: () => void;
  /** Label for the lesson-exit button in the playhead bar. */
  exitLessonLabel?: string;
  /** Re-open full-stage lesson from docked practice header. */
  onReviewLesson?: () => void;
  /** Controlled active Example tab (1..4). When provided with onSelectKp, the parent owns tab selection & fetching. */
  selectedKp?: number;
  /** Callback when the learner clicks an Example 1..4 tab. */
  onSelectKp?: (kp: number) => void;
  /** Controlled loading state for the currently selected Example tab. */
  isLoadingExample?: boolean;
  /** Controlled error state for the currently selected Example tab. */
  exampleError?: string | null;
  /** Explicit override for hiding the completed final answer line (defaults to phase === "I_DO"). */
  hideFinalAnswer?: boolean;
  /** Additional Example tab KPs cached by the parent for the current node + seed. */
  cachedKps?: number[];
}

interface CachedKp {
  main?: NotebookExample;
  twin?: NotebookExample;
}

interface DisplayStep {
  latex: string;
  explanationShort?: string | null;
  badge?: MarginBadge | null;
  diagramAnchor?: string | null;
  hopVisual?: DecimalHopSpec | null;
  activeHighlightIds?: string[] | null;
  isFinalAnswer: boolean;
  revealMs: number;
}

const emptySubscribe = () => () => {};
const getTodayLabel = () =>
  new Date().toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function formatNotebookStepLabel(
  explanationShort: string | null | undefined,
  badgeText: string | null | undefined,
  stepLatex: string,
  idx: number
): string {
  const raw = (explanationShort || "").trim();
  const isBoilerplate =
    !raw ||
    /^step\s+\d+\s*:\s*follow the worked calculation\.?$/i.test(raw) ||
    /^apply this step\.?$/i.test(raw);
  if (!isBoilerplate) {
    // Strip redundant leading "Step N:" since the ordered list already prints "N."
    return raw.replace(/^Step\s+\d+\s*:\s*/i, "");
  }
  if (badgeText && !/^follow the worked/i.test(badgeText)) {
    return badgeText;
  }
  const low = stepLatex.toLowerCase();
  if (/^\([a-d]\)/.test(low)) return `Part ${stepLatex.slice(0, 3)}`;
  if (low.includes("simplify") || low.includes("\\dfrac") || low.includes("\\frac")) {
    return "Simplify";
  }
  if (low.includes("\\sqrt")) return "Evaluate root";
  if (low.includes("\\times")) return "Multiply";
  if (low.includes("=")) return idx === 0 ? "Set up" : "Calculate";
  return `Step ${idx + 1}`;
}

function formatCompletedFadedToken(rawToken: string): string {
  const trimmed = rawToken.trim().replace(/^\$+|\$+$/g, "").trim();
  if (!trimmed) return "";
  const isPlainProse =
    !/[0-9=<>+\-*/^_\\{}()[\]|!]/.test(trimmed) &&
    /^[A-Za-z]{3,}(?:[\s,.;:–—'-]+[A-Za-z]+)*$/.test(trimmed);
  if (/^-?\d{4,}$/.test(trimmed)) {
    return trimmed.replace(/\B(?=(\d{3})+(?!\d))/g, "\\,");
  }
  if (isPlainProse) {
    return `\\text{${trimmed}}`;
  }
  return rawInputToPreviewLatex(trimmed);
}

function splitDualOrMultiFadedTokens(raw: string): string[] {
  const cleaned = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore|therefore)\s*/i, "")
    .trim();
  if (!cleaned) return [];
  const orSplit = cleaned.split(/\s*(?:\\text\{\s*or\s*\}|\bor\b)\s*/i).map((s) => s.trim()).filter(Boolean);
  if (orSplit.length >= 2) return orSplit;
  const semiSplit = cleaned.split(";").map((s) => s.trim()).filter(Boolean);
  if (semiSplit.length >= 2) return semiSplit;
  return [cleaned];
}

function stripVarAssignmentForSquare(token: string): string {
  const cleaned = token
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore|therefore)\s*/i, "")
    .trim();
  const lead = cleaned.match(/^[a-zA-Z]\s*=\s*(.+)$/);
  if (lead) return lead[1].trim();
  const trail = cleaned.match(/^(.+?)\s*=\s*[a-zA-Z]$/);
  if (trail) return trail[1].trim();
  return cleaned;
}

function buildCompletedFinalStepLatex(
  fadedPrompt: string,
  rawAnswer: string,
  dark: boolean,
  fadedOptions?: { option_id: string; label_sa_latex: string }[] | null
): string {
  let trimmed = rawAnswer.trim().replace(/^\$+|\$+$/g, "").trim();
  if (!trimmed) return fadedPrompt;
  if (fadedOptions && fadedOptions.length > 0) {
    const matchedOpt = fadedOptions.find(
      (o) => o.option_id.trim().toUpperCase() === trimmed.toUpperCase()
    );
    if (matchedOpt) {
      trimmed = matchedOpt.label_sa_latex
        .trim()
        .replace(/^\$+|\$+$/g, "")
        .trim();
    }
  }
  const color = dark ? "#34d399" : "#047857";
  const squareMatches = fadedPrompt.match(/\\square/g) || [];

  // Multi-box templates (e.g. `$\therefore x = \square \text{ or } x = \square$`)
  if (squareMatches.length > 1) {
    const tokens = splitDualOrMultiFadedTokens(trimmed);
    const hasVarBeforeSquare = /[a-zA-Z]\s*=\s*\\square/.test(fadedPrompt);
    let idx = 0;
    return fadedPrompt.replace(/\\square/g, () => {
      const part = tokens[idx] ?? "";
      idx++;
      if (!part) return "\\square";
      const effective = hasVarBeforeSquare
        ? stripVarAssignmentForSquare(part)
        : part;
      const ansTex = formatCompletedFadedToken(effective);
      return ansTex
        ? `\\underline{\\textcolor{${color}}{\\mathbf{${ansTex}}}}`
        : "\\square";
    });
  }

  // Strip duplicate leading ∴ / \therefore if prompt already includes it
  if (/\\therefore|∴/.test(fadedPrompt)) {
    trimmed = trimmed.replace(/^(?:∴|\\therefore|therefore)\s*/i, "").trim();
  }

  // Avoid duplicate `x = x = ...` when prompt already ends in `x = \square`
  if (/[a-zA-Z]\s*=\s*\\square/.test(fadedPrompt)) {
    const orParts = trimmed.split(/\s*(?:\\text\{\s*or\s*\}|\bor\b)\s*/i);
    if (orParts.length >= 2) {
      const firstRoot = stripVarAssignmentForSquare(orParts[0]);
      const rest = orParts.slice(1).map((p) => p.trim()).join(" or ");
      trimmed = `${firstRoot} or ${rest}`;
    } else {
      trimmed = stripVarAssignmentForSquare(trimmed);
    }
  }

  const ansTex = formatCompletedFadedToken(trimmed);
  if (!ansTex) return fadedPrompt;
  return fadedPrompt.replace(
    /\\square/g,
    `\\underline{\\textcolor{${color}}{\\mathbf{${ansTex}}}}`
  );
}

export const TeachersNotebook: React.FC<TeachersNotebookProps> = ({
  nodeId,
  activeKp,
  highestUnlockedKp = activeKp,
  phase,
  topicTitle,
  apiBaseUrl,
  seed = 1,
  theme = "light",
  workedExample,
  twinExample,
  lessonMarkdown,
  hasBlueprintLesson = false,
  visualPayload,
  glossaryToken,
  onCloseGlossary,
  compactTabs = false,
  forceRevealAll = false,
  onCollapse,
  stageMode = "practice",
  onExitLesson,
  exitLessonLabel,
  onReviewLesson,
  selectedKp: selectedKpProp,
  onSelectKp,
  isLoadingExample = false,
  exampleError = null,
  hideFinalAnswer: hideFinalAnswerProp,
  cachedKps,
}) => {
  const dateLabel = useSyncExternalStore(emptySubscribe, getTodayLabel, () => "");

  const isControlledTabs =
    selectedKpProp !== undefined && onSelectKp !== undefined;
  const activeContextKey = `${nodeId}__${activeKp}__${seed}`;
  const [tabOverride, setTabOverride] = useState<{
    forKey: string;
    kp: number;
  } | null>(null);
  const selectedKp = isControlledTabs
    ? selectedKpProp
    : tabOverride && tabOverride.forKey === activeContextKey
    ? tabOverride.kp
    : activeKp;

  const [cache, setCache] = useState<Record<string, CachedKp>>({});
  const [loadingTabKey, setLoadingTabKey] = useState<string | null>(null);
  const [tabError, setTabError] = useState<string | null>(null);
  const [shownByKey, setShownByKey] = useState<Record<string, number>>({});
  const [selectedStepState, setSelectedStepState] = useState<{
    forKey: string;
    index: number;
  } | null>(null);
  const [hoveredStepState, setHoveredStepState] = useState<{
    forKey: string;
    index: number;
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<"EXAMPLE" | "DIAGRAM">("EXAMPLE");
  const [fetchedLessons, setFetchedLessons] = useState<
    Record<string, string | null>
  >({});
  const [notebookViewOverride, setNotebookViewOverride] = useState<{
    forKey: string;
    view: "LESSON_MD" | "WORKED_EXAMPLE";
  } | null>(null);

  const fetchedLessonKeysRef = useRef<Set<string>>(new Set());
  const tabFetchAbortRef = useRef<AbortController | null>(null);
  const tabFetchSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (tabFetchAbortRef.current) {
        tabFetchAbortRef.current.abort();
        tabFetchAbortRef.current = null;
      }
      tabFetchSeqRef.current += 1;
    };
  }, [activeContextKey]);

  const isLoadingLesson =
    !lessonMarkdown && hasBlueprintLesson && !(nodeId in fetchedLessons);

  // Fetch /v1/curriculum/nodes/{node_id}/lesson on-demand if lessonMarkdown was not
  // already returned inline by /v1/practice/next.
  useEffect(() => {
    if (lessonMarkdown || !hasBlueprintLesson) return;
    const fetchedKeys = fetchedLessonKeysRef.current;
    if (fetchedKeys.has(nodeId)) return;
    const controller = new AbortController();
    let settled = false;
    fetchedKeys.add(nodeId);
    const resolvedApiBase = apiBaseUrl || getApiBaseUrl();
    fetch(
      `${resolvedApiBase}/v1/curriculum/nodes/${encodeURIComponent(nodeId)}/lesson`,
      {
        method: "GET",
        headers: getAuthHeaders({ Accept: "application/json" }),
        cache: "no-store",
        signal: controller.signal,
      }
    )
      .then((res) => {
        if (handleUnauthorizedResponse(res.status)) return null;
        return res.ok ? res.json() : null;
      })
      .then((data: { lesson_markdown?: string } | null) => {
        settled = true;
        if (controller.signal.aborted) return;
        setFetchedLessons((prev) => ({
          ...prev,
          [nodeId]: data?.lesson_markdown ?? null,
        }));
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        settled = true;
        setFetchedLessons((prev) => ({ ...prev, [nodeId]: null }));
      });
    return () => {
      controller.abort();
      if (!settled) {
        fetchedKeys.delete(nodeId);
      }
    };
  }, [nodeId, lessonMarkdown, hasBlueprintLesson, apiBaseUrl]);

  const effectiveLessonMarkdown =
    lessonMarkdown ?? fetchedLessons[nodeId] ?? null;
  const hasLessonMarkdown = Boolean(effectiveLessonMarkdown?.trim());
  const viewKey = `${nodeId}__${stageMode}`;
  const defaultNotebookView: "LESSON_MD" | "WORKED_EXAMPLE" =
    stageMode === "lesson" && hasLessonMarkdown
      ? "LESSON_MD"
      : "WORKED_EXAMPLE";
  const activeNotebookView: "LESSON_MD" | "WORKED_EXAMPLE" =
    hasLessonMarkdown &&
    notebookViewOverride &&
    notebookViewOverride.forKey === viewKey
      ? notebookViewOverride.view
      : hasLessonMarkdown && !workedExample && !twinExample && !isLoadingExample
      ? "LESSON_MD"
      : defaultNotebookView;

  const syncKey = [
    isControlledTabs ? "CTRL" : "UNCTRL",
    nodeId,
    activeKp,
    seed,
    workedExample?.example_prompt_sa_latex ?? "",
    workedExample?.faded_step_prompt_latex ?? "",
    workedExample?.faded_step_canonical_answer ?? "",
    workedExample?.diagram_spec?.altText ?? "",
    twinExample?.example_prompt_sa_latex ?? "",
    twinExample?.faded_step_prompt_latex ?? "",
    twinExample?.faded_step_canonical_answer ?? "",
    twinExample?.diagram_spec?.altText ?? "",
  ].join("__");
  const [prevSyncKey, setPrevSyncKey] = useState<string>("");
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (!isControlledTabs) {
      const k = `${nodeId}__${activeKp}__seed_${seed}`;
      setCache((prev) => ({
        ...prev,
        [k]: {
          main: workedExample
            ? toNotebookExample(workedExample, activeKp, topicTitle)
            : undefined,
          twin: twinExample
            ? toNotebookExample(twinExample, activeKp, topicTitle)
            : undefined,
        },
      }));
    }
  }

  const key = `${nodeId}__${selectedKp}__seed_${seed}`;
  const propEntry: CachedKp | undefined = useMemo(() => {
    if ((!isControlledTabs && selectedKp !== activeKp) || (!workedExample && !twinExample)) {
      return undefined;
    }
    return {
      main: workedExample
        ? toNotebookExample(workedExample, selectedKp, topicTitle)
        : undefined,
      twin: twinExample
        ? toNotebookExample(twinExample, selectedKp, topicTitle)
        : undefined,
    };
  }, [isControlledTabs, selectedKp, activeKp, workedExample, twinExample, topicTitle]);

  // Controlled tabs ALWAYS read directly from the parent-provided worked/twin props
  // for the active Example tab (zero stale cache drift). In uncontrolled mode,
  // fresh props for activeKp always take precedence over any cached entry.
  const entry = isControlledTabs
    ? propEntry
    : selectedKp === activeKp
    ? propEntry ?? cache[key]
    : cache[key];
  // I Do shows the exact worked example the right-hand faded step belongs to;
  // We/You Do pins the twin example.
  const example =
    phase === "I_DO"
      ? entry?.main ?? entry?.twin
      : entry?.twin ?? entry?.main;

  const dark = theme === "slate";
  const isLesson = stageMode === "lesson";
  const hideFinalAnswer =
    hideFinalAnswerProp !== undefined ? hideFinalAnswerProp : phase === "I_DO";

  const displaySteps: DisplayStep[] = useMemo(() => {
    if (!example) return [];
    const hasExplicitFinal = example.steps.some(
      (s) => s.margin_badge?.text?.toLowerCase() === "final answer"
    );
    const list: DisplayStep[] = [];
    for (const s of example.steps) {
      const isFinal = s.margin_badge?.text?.toLowerCase() === "final answer";
      if (hideFinalAnswer && isFinal) continue;
      list.push({
        latex: adaptLatexColorsForTheme(s.step_latex, dark),
        explanationShort: s.explanation_short,
        badge: s.margin_badge,
        diagramAnchor: s.diagram_anchor,
        hopVisual: detectDecimalHopSpec({
          nodeId,
          promptLatex: example.prompt_latex,
          step: s,
          isFinalAnswer: isFinal,
        }),
        activeHighlightIds: s.active_highlight_ids ?? null,
        isFinalAnswer: isFinal,
        revealMs: s.reveal_ms ?? (isFinal ? 1400 : 1500),
      });
    }
    if (
      !hideFinalAnswer &&
      !hasExplicitFinal &&
      example.faded_prompt_latex &&
      example.faded_answer_raw
    ) {
      list.push({
        latex: buildCompletedFinalStepLatex(
          example.faded_prompt_latex,
          example.faded_answer_raw,
          dark,
          example.faded_options
        ),
        explanationShort: "Write the final answer neatly.",
        badge: { text: "Final answer", tone: "green" },
        isFinalAnswer: true,
        revealMs: 1400,
      });
    }
    return list;
  }, [example, dark, hideFinalAnswer, nodeId]);

  const totalSteps = displaySteps.length;
  const playheadKey = `${nodeId}__${selectedKp}__seed_${seed}__${hideFinalAnswer ? "IDO" : "TWIN"}__${example?.prompt_latex ?? ""}`;
  const isShowAll = forceRevealAll;
  const shown =
    totalSteps === 0
      ? 0
      : isShowAll
      ? totalSteps
      : Math.min(totalSteps, Math.max(1, shownByKey[playheadKey] ?? 1));
  const activeStep = shown > 0 ? displaySteps[shown - 1] : undefined;
  const hasDiagramSpec = Boolean(example?.diagram_spec);
  const hasAnyStepHighlights = useMemo(
    () =>
      displaySteps.some(
        (s) => Boolean(s.activeHighlightIds && s.activeHighlightIds.length > 0)
      ),
    [displaySteps]
  );
  const hoveredStepIdx =
    hoveredStepState &&
    hoveredStepState.forKey === playheadKey &&
    hoveredStepState.index < shown
      ? hoveredStepState.index
      : null;
  const selectedStepIdx =
    selectedStepState &&
    selectedStepState.forKey === playheadKey &&
    selectedStepState.index < shown
      ? selectedStepState.index
      : null;
  const spotlightStepIdx =
    hoveredStepIdx !== null
      ? hoveredStepIdx
      : selectedStepIdx !== null
      ? selectedStepIdx
      : shown > 0
      ? shown - 1
      : -1;
  const activeHighlightIds =
    spotlightStepIdx >= 0
      ? displaySteps[spotlightStepIdx]?.activeHighlightIds ?? undefined
      : undefined;

  const parsedRule = useMemo(
    () => (example ? parseRuleBullets(example.rule_latex) : { bullets: [] }),
    [example]
  );

  const handleNextStep = () => {
    setSelectedStepState(null);
    setShownByKey((p) => ({
      ...p,
      [playheadKey]: Math.min(totalSteps, shown + 1),
    }));
  };

  const maxReachableKp = Math.max(activeKp, highestUnlockedKp);

  const handleTabClick = async (k: number) => {
    if (isControlledTabs) {
      onSelectKp(k);
      return;
    }

    setTabOverride({ forKey: activeContextKey, kp: k });
    setTabError(null);
    const tabKey = `${nodeId}__${k}__seed_${seed}`;
    const alreadyCached = Boolean(cache[tabKey]?.main || cache[tabKey]?.twin);
    if (alreadyCached || (k === activeKp && (workedExample || twinExample))) {
      if (tabFetchAbortRef.current) {
        tabFetchAbortRef.current.abort();
        tabFetchAbortRef.current = null;
      }
      tabFetchSeqRef.current += 1;
      setLoadingTabKey(null);
      return;
    }

    if (tabFetchAbortRef.current) {
      tabFetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    tabFetchAbortRef.current = controller;
    const seq = ++tabFetchSeqRef.current;

    setLoadingTabKey(tabKey);
    try {
      const params = new URLSearchParams({
        node_id: nodeId,
        cognitive_level: String(k),
        seed: String(seed),
      });
      const resolvedApiBase = apiBaseUrl || getApiBaseUrl();
      const res = await fetch(
        `${resolvedApiBase}/v1/practice/example?${params.toString()}`,
        {
          method: "GET",
          headers: getAuthHeaders({ Accept: "application/json" }),
          cache: "no-store",
          signal: controller.signal,
        }
      );
      if (handleUnauthorizedResponse(res.status)) {
        return;
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data: {
        topic_title?: string;
        worked_example?: NotebookSource | null;
        twin_example?: NotebookSource | null;
        diagram_spec?: AnyDiagramSpec | null;
        lesson_markdown?: string | null;
      } = await res.json();
      if (controller.signal.aborted || seq !== tabFetchSeqRef.current) {
        return;
      }
      const titleForTab = data.topic_title || topicTitle;
      if (data.lesson_markdown) {
        fetchedLessonKeysRef.current.add(nodeId);
        setFetchedLessons((prev) => ({
          ...prev,
          [nodeId]: data.lesson_markdown ?? null,
        }));
      }
      const mainSource = data.worked_example
        ? {
            ...data.worked_example,
            diagram_spec:
              data.worked_example.diagram_spec ?? data.diagram_spec ?? null,
          }
        : null;
      const twinSource = data.twin_example
        ? {
            ...data.twin_example,
            diagram_spec:
              data.twin_example.diagram_spec ?? data.diagram_spec ?? null,
          }
        : null;
      setCache((prev) => ({
        ...prev,
        [tabKey]: {
          main: mainSource
            ? toNotebookExample(mainSource, k, titleForTab)
            : undefined,
          twin: twinSource
            ? toNotebookExample(twinSource, k, titleForTab)
            : undefined,
        },
      }));
    } catch (err) {
      if (
        controller.signal.aborted ||
        seq !== tabFetchSeqRef.current ||
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      setTabError("Could not load that stage's example.");
    } finally {
      if (tabFetchAbortRef.current === controller) {
        tabFetchAbortRef.current = null;
      }
      setLoadingTabKey((cur) => (cur === tabKey ? null : cur));
    }
  };

  const isLoadingCurrentTab = isControlledTabs
    ? isLoadingExample
    : loadingTabKey === key;
  const currentTabError = isControlledTabs ? exampleError : tabError;

  const paper = dark
    ? "bg-slate-900 text-slate-100 border-slate-700"
    : "bg-[#fffef7] text-slate-900 border-slate-300";
  const gridLine = dark ? "rgba(148,163,184,0.12)" : "rgba(59,130,246,0.14)";
  const showDiagram = Boolean(visualPayload) && !hasDiagramSpec;
  const showTabs =
    Boolean(example) || isLoadingCurrentTab || loadingTabKey !== null || maxReachableKp > 1;

  return (
    <aside
      aria-label="Teacher's Notebook"
      className={`min-w-0 max-w-full rounded-2xl border shadow-xs ${paper}`}
      style={{
        backgroundImage: `linear-gradient(${gridLine} 1px, transparent 1px), linear-gradient(90deg, ${gridLine} 1px, transparent 1px)`,
        backgroundSize: "24px 24px",
      }}
    >
      {/* Header: topic (left, underlined) + review/date/collapse (right) */}
      <div className="flex items-start justify-between gap-3 rounded-t-2xl border-b border-current/10 px-4 pt-3.5 pb-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <h2 className="text-base sm:text-lg font-bold leading-snug underline decoration-2 underline-offset-4 decoration-rose-400">
            {example?.title || topicTitle}
          </h2>
          {isLesson && (
            <span
              className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                dark
                  ? "border-indigo-700/70 bg-indigo-950/70 text-indigo-200"
                  : "border-indigo-200 bg-indigo-50 text-indigo-700"
              }`}
            >
              Guided Lesson
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!isLesson && onReviewLesson && (
            <button
              type="button"
              onClick={onReviewLesson}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                dark
                  ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-200 hover:bg-indigo-900/70"
                  : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
              }`}
            >
              ← Review Lesson
            </button>
          )}
          <span
            className={`text-xs font-medium italic opacity-80 ${
              isLesson ? "" : "hidden sm:inline"
            }`}
            suppressHydrationWarning
          >
            {dateLabel}
          </span>
          {!isLesson && onCollapse && (
            <button
              type="button"
              onClick={onCollapse}
              className="rounded-md border border-current/20 px-2 py-0.5 text-[11px] font-semibold opacity-80 hover:opacity-100 cursor-pointer"
            >
              Collapse
            </button>
          )}
        </div>
      </div>

      {/* Lesson Notes vs Worked Example view toggle (for compiled blueprint nodes) */}
      {(hasLessonMarkdown || isLoadingLesson) && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-3 pt-2"
          role="tablist"
          aria-label="Notebook view"
        >
          <div className="inline-flex gap-1">
            <button
              type="button"
              role="tab"
              aria-selected={activeNotebookView === "LESSON_MD"}
              onClick={() =>
                setNotebookViewOverride({ forKey: viewKey, view: "LESSON_MD" })
              }
              className={`inline-flex min-h-[42px] sm:min-h-0 items-center justify-center rounded-lg px-3 py-2 sm:py-1 text-xs font-semibold transition cursor-pointer ${
                activeNotebookView === "LESSON_MD"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : dark
                  ? "border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white"
                  : "border border-slate-300/80 bg-white/80 text-slate-700 hover:bg-indigo-50"
              }`}
            >
              Full Lesson Notes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeNotebookView === "WORKED_EXAMPLE"}
              onClick={() =>
                setNotebookViewOverride({
                  forKey: viewKey,
                  view: "WORKED_EXAMPLE",
                })
              }
              className={`inline-flex min-h-[42px] sm:min-h-0 items-center justify-center rounded-lg px-3 py-2 sm:py-1 text-xs font-semibold transition cursor-pointer ${
                activeNotebookView === "WORKED_EXAMPLE"
                  ? "bg-indigo-600 text-white shadow-2xs"
                  : dark
                  ? "border border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white"
                  : "border border-slate-300/80 bg-white/80 text-slate-700 hover:bg-indigo-50"
              }`}
            >
              Worked Example
            </button>
          </div>
          {isLesson && activeNotebookView === "LESSON_MD" && onExitLesson && (
            <button
              type="button"
              onClick={onExitLesson}
              className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center rounded-lg bg-emerald-600 px-3.5 py-2 sm:px-3 sm:py-1 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-500 cursor-pointer"
            >
              {exitLessonLabel ?? "Start Practice →"}
            </button>
          )}
        </div>
      )}

      {/* Mobile tabs */}
      {compactTabs && showDiagram && activeNotebookView === "WORKED_EXAMPLE" && (
        <div className="flex gap-1 px-3 pt-2">
          {(["EXAMPLE", "DIAGRAM"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setMobileTab(t)}
              className={`rounded-md px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                mobileTab === t
                  ? "bg-indigo-600 text-white"
                  : "border border-current/20 opacity-80"
              }`}
            >
              {t === "EXAMPLE" ? "Notebook Example" : "Diagram"}
            </button>
          ))}
        </div>
      )}

      {/* KP-synced example tabs */}
      {showTabs && activeNotebookView === "WORKED_EXAMPLE" && (
        <div className="flex flex-wrap gap-1 px-3 pt-2" role="tablist">
          {[1, 2, 3, 4].map((k) => {
            const tabKey = `${nodeId}__${k}__seed_${seed}`;
            const reachable =
              k <= maxReachableKp ||
              (cachedKps ? cachedKps.includes(k) : false) ||
              Boolean(cache[tabKey]?.main || cache[tabKey]?.twin);
            return (
              <button
                key={k}
                role="tab"
                aria-selected={selectedKp === k}
                type="button"
                disabled={!reachable}
                onClick={() => handleTabClick(k)}
                className={`rounded-t-lg px-3 py-1 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-30 ${
                  selectedKp === k
                    ? "bg-rose-500 text-white"
                    : "border border-current/20 opacity-85 hover:opacity-100"
                }`}
              >
                Example {k}
              </button>
            );
          })}
        </div>
      )}

      <div className="px-4 py-3 space-y-3 min-h-[160px]">
        {glossaryToken && (
          <div
            className={`rounded-lg border px-3 py-2 text-xs space-y-1 ${
              dark
                ? "border-indigo-700/70 bg-indigo-950/70 text-indigo-100"
                : "border-indigo-300 bg-indigo-50 text-indigo-950"
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <span>
                <strong className="underline">{glossaryToken.term}</strong>
                {" — "}
                {glossaryToken.definition}
              </span>
              <button
                type="button"
                onClick={onCloseGlossary}
                aria-label="Close definition"
                className="font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
            {glossaryToken.visual_cue_latex && (
              <div className="text-sm">
                <SaLatexMath content={glossaryToken.visual_cue_latex} />
              </div>
            )}
          </div>
        )}

        {activeNotebookView === "LESSON_MD" && hasLessonMarkdown ? (
          <div className="space-y-4">
            <LessonMarkdownRenderer
              markdown={effectiveLessonMarkdown!}
              dark={dark}
            />
            {isLesson && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-3">
                {Boolean(example) ? (
                  <button
                    type="button"
                    onClick={() =>
                      setNotebookViewOverride({
                        forKey: viewKey,
                        view: "WORKED_EXAMPLE",
                      })
                    }
                    className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      dark
                        ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-200 hover:bg-indigo-900/70"
                        : "border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100"
                    }`}
                  >
                    Step Through Worked Example →
                  </button>
                ) : (
                  <span />
                )}
                {onExitLesson && (
                  <button
                    type="button"
                    onClick={onExitLesson}
                    className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center rounded-lg bg-emerald-600 px-3.5 py-2 sm:py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-500 cursor-pointer"
                  >
                    {exitLessonLabel ?? "Start Practice →"}
                  </button>
                )}
              </div>
            )}
          </div>
        ) : activeNotebookView === "LESSON_MD" && isLoadingLesson ? (
          <p className="text-sm italic opacity-75">Loading full lesson notes...</p>
        ) : compactTabs && mobileTab === "DIAGRAM" && showDiagram ? (
          <NotebookDiagram
            visualPayload={visualPayload}
            activeAnchor={activeStep?.diagramAnchor}
            calloutText={activeStep?.badge?.text}
          />
        ) : isLoadingCurrentTab ? (
          <p className="text-sm italic opacity-75">
            Loading Example {selectedKp}...
          </p>
        ) : currentTabError && !example ? (
          <p className="text-xs text-rose-500 font-medium">{currentTabError}</p>
        ) : !example ? (
          showDiagram ? (
            <NotebookDiagram visualPayload={visualPayload} />
          ) : (
            <p className="text-sm italic opacity-70">
              No example is available for this stage yet.
            </p>
          )
        ) : (
          <>
            {/* Concise Key Rule Bullets */}
            <div
              className={`rounded-lg border px-3 py-2 text-xs sm:text-sm space-y-1 overflow-x-auto overflow-y-hidden max-w-full ${
                dark
                  ? "border-amber-700/60 bg-amber-950/50 text-amber-100"
                  : "border-amber-300/70 bg-amber-50/80 text-amber-950"
              }`}
            >
              <div className="flex flex-wrap items-baseline gap-1.5">
                <span className="text-[11px] font-bold tracking-wide">
                  Key Rule
                </span>
                {parsedRule.heading && (
                  <span className="text-[11px] font-semibold opacity-80">
                    · <RichInline text={parsedRule.heading} dark={dark} />
                  </span>
                )}
              </div>
              <ul className="space-y-0.5 pl-3.5 list-disc">
                {parsedRule.bullets.map((bullet, bi) => (
                  <li key={bi} className="leading-snug">
                    <RichInline text={bullet} dark={dark} />
                  </li>
                ))}
              </ul>
            </div>

            <div className="text-base font-semibold max-w-full py-1">
              <RichMarkdownPrompt content={example.prompt_latex} dark={dark} />
            </div>

            {example.diagram_spec ? (
              <div
                data-testid="notebook-geometry-diagram"
                className={`w-full max-w-full overflow-hidden rounded-xl border p-2.5 sm:p-3 ${
                  dark
                    ? "border-slate-700 bg-white/95 text-slate-900"
                    : "border-slate-200/90 bg-white text-slate-900"
                }`}
              >
                <GeometryDiagram
                  spec={example.diagram_spec}
                  activeHighlightIds={activeHighlightIds}
                  className="w-full max-w-full"
                />
                {hasAnyStepHighlights && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px] text-slate-600">
                    <span>
                      {spotlightStepIdx >= 0 &&
                      activeHighlightIds &&
                      activeHighlightIds.length > 0
                        ? `Spotlighting Step ${spotlightStepIdx + 1} — tap any step to focus`
                        : "Tap any step below to spotlight it on the diagram"}
                    </span>
                    {activeHighlightIds && activeHighlightIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedStepState({
                            forKey: playheadKey,
                            index: -1,
                          })
                        }
                        className="font-semibold text-indigo-700 hover:text-indigo-900 underline underline-offset-2 cursor-pointer"
                      >
                        Show Full Diagram
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
              !compactTabs && showDiagram && (
                <NotebookDiagram
                  visualPayload={visualPayload}
                  activeAnchor={activeStep?.diagramAnchor}
                  calloutText={activeStep?.badge?.text}
                />
              )
            )}

            {/* Two-Column Workbook Working Lines: Black Pen (Left) + Blue Pen (Right) */}
            {displaySteps.length > 0 && (
              <div>
                <div
                  className={`hidden md:grid md:grid-cols-[minmax(0,38fr)_minmax(0,62fr)] border-b pb-1.5 mb-2 text-[11px] font-bold tracking-wide ${
                    dark ? "border-slate-700/80" : "border-slate-300/70"
                  }`}
                >
                  <span
                    className={`${isLesson ? "md:pr-4" : "md:pr-2.5"} ${
                      dark ? "text-slate-300" : "text-slate-600"
                    }`}
                  >
                    Steps to Follow
                  </span>
                  <span
                    className={`${isLesson ? "md:pl-5" : "md:pl-3"} ${
                      dark ? "text-[#60A5FA]" : "text-[#1D4ED8]"
                    }`}
                  >
                    What You Write
                  </span>
                </div>

                <ol className="space-y-2.5">
                  {displaySteps.slice(0, shown).map((step, idx) => {
                    const isActive = idx === shown - 1 && !isShowAll;
                    const stepHasHighlights = Boolean(
                      step.activeHighlightIds && step.activeHighlightIds.length > 0
                    );
                    const isInteractiveSpotlight =
                      hasDiagramSpec && hasAnyStepHighlights;
                    const isSpotlightedRow =
                      isInteractiveSpotlight &&
                      spotlightStepIdx === idx &&
                      stepHasHighlights;
                    const rowTone = step.isFinalAnswer
                      ? dark
                        ? "rounded-lg border px-2.5 py-2 bg-emerald-950/50 border-emerald-700/60"
                        : "rounded-lg border px-2.5 py-2 bg-emerald-50/75 border-emerald-200/80"
                      : isSpotlightedRow
                      ? dark
                        ? "rounded-lg border-b border-dashed border-current/15 pb-2 pl-2 pr-1.5 pt-1 border-l-2 border-l-indigo-400 bg-indigo-950/40"
                        : "rounded-lg border-b border-dashed border-current/15 pb-2 pl-2 pr-1.5 pt-1 border-l-2 border-l-indigo-500 bg-indigo-50/60"
                      : isActive
                      ? dark
                        ? "border-b border-dashed border-current/15 pb-2 pl-2 border-l-2 border-l-indigo-400"
                        : "border-b border-dashed border-current/15 pb-2 pl-2 border-l-2 border-l-indigo-500"
                      : "border-b border-dashed border-current/15 pb-2";

                    const handleToggleStepSpotlight = () => {
                      if (!isInteractiveSpotlight) return;
                      setSelectedStepState((prev) => {
                        if (
                          prev &&
                          prev.forKey === playheadKey &&
                          prev.index === idx
                        ) {
                          return { forKey: playheadKey, index: -1 };
                        }
                        return { forKey: playheadKey, index: idx };
                      });
                    };

                    const stepRenderKey = `${playheadKey}-${idx}`;
                    const leftText = formatNotebookStepLabel(
                      step.explanationShort,
                      step.badge?.text,
                      step.latex,
                      idx
                    );
                    const sanitizedStepLatex = sanitizeLatexForSaMath(
                      step.latex
                    );
                    const penDotColor = dark ? "#60A5FA" : "#1D4ED8";
                    const penDotRing = dark
                      ? "rgba(96, 165, 250, 0.28)"
                      : "rgba(29, 78, 216, 0.22)";
                    const penDotGlow = dark
                      ? "rgba(96, 165, 250, 0.65)"
                      : "rgba(29, 78, 216, 0.55)";

                    return (
                      <li
                        key={stepRenderKey}
                        onClick={
                          isInteractiveSpotlight
                            ? handleToggleStepSpotlight
                            : undefined
                        }
                        onMouseEnter={
                          isInteractiveSpotlight
                            ? () =>
                                setHoveredStepState({
                                  forKey: playheadKey,
                                  index: idx,
                                })
                            : undefined
                        }
                        onMouseLeave={
                          isInteractiveSpotlight
                            ? () => setHoveredStepState(null)
                            : undefined
                        }
                        onKeyDown={
                          isInteractiveSpotlight
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  handleToggleStepSpotlight();
                                }
                              }
                            : undefined
                        }
                        role={isInteractiveSpotlight ? "button" : undefined}
                        tabIndex={isInteractiveSpotlight ? 0 : undefined}
                        aria-pressed={
                          isInteractiveSpotlight ? isSpotlightedRow : undefined
                        }
                        className={`grid grid-cols-1 md:grid-cols-[minmax(0,38fr)_minmax(0,62fr)] ${
                          isLesson ? "gap-2 md:gap-0" : "gap-1.5 md:gap-0"
                        } ${
                          isInteractiveSpotlight
                            ? "cursor-pointer focus:outline-hidden focus:ring-2 focus:ring-indigo-400/60"
                            : ""
                        } transition-colors ${rowTone}`}
                      >
                        {/* Left Column (~38%): Black Pen Steps to Follow */}
                        <div
                          className={`min-w-0 font-sans leading-snug ${
                            isLesson ? "text-[13px] sm:text-sm md:pr-4" : "text-xs md:pr-2.5"
                          } ${dark ? "text-[#F1F5F9]" : "text-[#0F172A]"} md:border-r ${
                            dark ? "md:border-slate-700/80" : "md:border-rose-300/60"
                          } ${isActive ? "axiom-step-enter" : ""}`}
                        >
                          <div className="flex items-start gap-1.5">
                            <span className="shrink-0 font-bold opacity-60 tabular-nums">
                              {idx + 1}.
                            </span>
                            <p className="min-w-0">
                              <RichInline text={leftText} dark={dark} />
                            </p>
                          </div>
                        </div>

                        {/* Right Column (~62%): Blue Pen Student Working */}
                        <div
                          className={`min-w-0 overflow-x-auto overflow-y-hidden space-y-2 ${
                            isLesson ? "md:pl-5" : "md:pl-3"
                          } ${dark ? "text-[#60A5FA]" : "text-[#1D4ED8]"}`}
                        >
                          <div
                            className={`px-1.5 break-words leading-normal ${
                              isLesson ? "text-base sm:text-lg" : "text-sm"
                            } ${step.isFinalAnswer ? "font-semibold py-1.5" : "font-medium py-1"}`}
                          >
                            {isActive ? (
                              <span
                                className="axiom-ink-stage"
                                style={
                                  {
                                    "--ink-ms": `${step.revealMs}ms`,
                                    "--ink-delay": "120ms",
                                    "--pen-dot-color": penDotColor,
                                    "--pen-dot-ring": penDotRing,
                                    "--pen-dot-glow": penDotGlow,
                                  } as React.CSSProperties
                                }
                              >
                                <span className="axiom-ink-write">
                                  <SaLatexMath content={sanitizedStepLatex} />
                                </span>
                                <span aria-hidden className="axiom-ink-cursor" />
                              </span>
                            ) : (
                              <SaLatexMath content={sanitizedStepLatex} />
                            )}
                          </div>

                          {step.hopVisual && (
                            <div className="px-1.5">
                              <DecimalHopVisual
                                numberStr={step.hopVisual.numberStr}
                                direction={step.hopVisual.direction}
                                hops={step.hopVisual.hops}
                                dark={dark}
                                instant={!isActive}
                                startDelayMs={250}
                              />
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </div>
            )}

            {/* Simplified Playhead Bar */}
            {totalSteps > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-current/10 pt-2.5">
                <div className="flex items-center gap-2">
                  {shown < totalSteps && (
                    <button
                      type="button"
                      onClick={handleNextStep}
                      className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                    >
                      Next Step ▶
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <span className="text-[11px] opacity-65 tabular-nums">
                    Step {shown} of {totalSteps}
                  </span>
                  {shown >= totalSteps && isLesson && onExitLesson && (
                    <button
                      type="button"
                      onClick={onExitLesson}
                      className="inline-flex min-h-[42px] sm:min-h-0 items-center justify-center rounded-lg bg-emerald-600 px-3.5 py-2 sm:px-3 sm:py-1 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-500 cursor-pointer"
                    >
                      {exitLessonLabel ?? "Start Practice →"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};

export default TeachersNotebook;
