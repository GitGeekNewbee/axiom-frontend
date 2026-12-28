"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  type CompiledBlueprintSummary,
  groupBlueprintsByTopic,
  resolveBlueprintTerm,
  resolveBlueprintTitle,
} from "../LearnerDashboard";
import { SaLatexMath } from "../LessonPlayer";
import LessonMarkdownRenderer, {
  RichMarkdownPrompt,
  sanitizeLatexForSaMath,
} from "../notebook/LessonMarkdownRenderer";
import { CartesianDiagram } from "../geometry/CartesianDiagram";
import { GeometryDiagram } from "../geometry/GeometryDiagram";
import NotebookDiagram from "../notebook/NotebookDiagram";
import {
  type CurriculumNodePackResponse,
  fetchTeacherCurriculumNodePack,
  formatSaDateLabel,
  formatSaNumber,
  getTodaySastIso,
  type KpCountMap,
  type PackQuestionItem,
  toSaDecimalText,
} from "../../lib/teacherApi";
import { formatCapsStrandLabel } from "../../lib/capsStrand";

interface PrintStudioTabProps {
  blueprints: CompiledBlueprintSummary[];
  initialNodeId?: string | null;
  initialKp?: number;
  theme: WorkspaceTheme;
}

type StudioMode = "NOTES" | "WORKSHEET_MEMO" | "PRESENTER";
type PrintScope = "BOTH" | "WORKSHEET" | "MEMO";
type KpLevel = 1 | 2 | 3 | 4;

const KP_LEVELS: readonly KpLevel[] = [1, 2, 3, 4];

const KP_LABELS: Record<number, string> = {
  1: "KP 1 — Foundational / Numerical",
  2: "KP 2 — Symbolic / Algebraic",
  3: "KP 3 — Signed Coefficients / Scope",
  4: "KP 4 — Multi-Step Synthesis",
};

const KP_SECTION_TITLES: Record<number, string> = {
  1: "KP 1: Foundational / Numerical",
  2: "KP 2: Symbolic / Algebraic",
  3: "KP 3: Signed Coefficients / Scope",
  4: "KP 4: Multi-Step Synthesis",
};

const KP_INPUT_META: { level: KpLevel; shortLabel: string }[] = [
  { level: 1, shortLabel: "Foundational" },
  { level: 2, shortLabel: "Symbolic" },
  { level: 3, shortLabel: "Signed / Scope" },
  { level: 4, shortLabel: "Synthesis" },
];

const KP_PRESETS: { label: string; counts: KpCountMap }[] = [
  { label: "Levelled Mix (2-2-2-2)", counts: { 1: 2, 2: 2, 3: 2, 4: 2 } },
  { label: "Test Pack (4-4-4-4)", counts: { 1: 4, 2: 4, 3: 4, 4: 4 } },
  { label: "Reset to KP 1 (6)", counts: { 1: 6, 2: 0, 3: 0, 4: 0 } },
];

function buildDefaultKpCounts(kp: number): KpCountMap {
  const clamped = kp >= 1 && kp <= 4 ? Math.round(kp) : 1;
  return {
    1: clamped === 1 ? 6 : 0,
    2: clamped === 2 ? 6 : 0,
    3: clamped === 3 ? 6 : 0,
    4: clamped === 4 ? 6 : 0,
  };
}

function formatCalculatorPolicy(policy?: string | null): string {
  if (!policy) return "Teacher Discretion";
  const low = policy.toLowerCase();
  if (low.includes("forbid") || low.includes("non") || low === "no") {
    return "Non-Calculator";
  }
  if (low.includes("allow") || low === "yes") {
    return "Calculator Permitted";
  }
  return policy;
}

const MATH_OR_LATEX_SYMBOL_RE = /[\\^_{}=+*/<>√△∠≡°$]/;
const OPTION_PREFIX_RE = /^(Option\s+[A-Za-z0-9]+\s*:\s*)(.+)$/i;
const TRAILING_GEOMETRIC_REASON_RE =
  /\s+(?:\([^()]*[A-Za-z∠△≡∥⊥][^()]*\)|\[[^[\]]*[A-Za-z∠△≡∥⊥][^[\]]*\])$/;

function isRawJsonAnswer(text: string): boolean {
  const trimmed = text.trim();
  return (
    trimmed.startsWith("[{") ||
    trimmed.includes('"row_id":') ||
    /"row_id"\s*:/.test(trimmed)
  );
}

function isPlainTextAnswer(text: string): boolean {
  const cleaned = text.trim();
  if (!cleaned) return true;
  if (MATH_OR_LATEX_SYMBOL_RE.test(cleaned)) return false;
  if (/\d/.test(cleaned)) return false;
  // Distinguish algebraic subtraction/negation ("a - b", "-x") from hyphenated words ("Non-Real")
  if (/(?:^|\s)-\s*[A-Za-z]|\s-\s/.test(cleaned)) return false;
  return true;
}

function isMcqQuestion(q: PackQuestionItem): boolean {
  return (
    q.ui_input_type === "single_select_mcq" &&
    Boolean(q.mc_options && q.mc_options.length > 0)
  );
}

function buildMcqFallbackAnswer(
  optionId?: string | null,
  optionLabel?: string | null
): string {
  const id = (optionId ?? "").trim();
  const label = (optionLabel ?? "").trim();
  if (!id && !label) return "";
  if (!id) return label;
  if (!label) return `Option ${id}`;

  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (
    new RegExp(`^option\\s+${escapedId}(?:\\s*[:.\\-–—]|\\s|$)`, "i").test(
      label
    )
  ) {
    return label;
  }
  const bareIdPrefixRe = new RegExp(`^${escapedId}\\s*[:.)]\\s*`, "i");
  if (bareIdPrefixRe.test(label)) {
    const stripped = label.replace(bareIdPrefixRe, "").trim();
    return stripped ? `Option ${id}: ${stripped}` : `Option ${id}`;
  }
  if (label.toLowerCase() === id.toLowerCase()) {
    return `Option ${id}`;
  }
  return `Option ${id}: ${label}`;
}

function wrapIfLatex(text: string): string {
  const cleaned = toSaDecimalText(text.trim());
  if (!cleaned) return "";
  if (cleaned.includes("$")) return cleaned;

  // Preserve plain-English "Option X: " prefix outside KaTeX math mode
  const optionPrefixMatch = cleaned.match(OPTION_PREFIX_RE);
  if (optionPrefixMatch) {
    const prefix = optionPrefixMatch[1];
    const remainder = optionPrefixMatch[2].trim();
    if (!remainder) return prefix.trim();
    return `${prefix}${wrapIfLatex(remainder)}`;
  }

  // Plain-English answers without LaTeX commands or math symbols stay upright plain text
  if (isPlainTextAnswer(cleaned)) {
    return cleaned;
  }

  // Keep trailing same-line geometric reason outside KaTeX so spaces are preserved
  const trailingReasonMatch = cleaned.match(
    /^(.+?)\s+(\([^()\\+=*/]*[A-Za-z∠△≡∥⊥][^()\\+=*/]*\)|\[[^[\]\\+=*/]*[A-Za-z∠△≡∥⊥][^[\]\\+=*/]*\])$/
  );
  if (trailingReasonMatch && !cleaned.includes("\\text")) {
    const mathPart = trailingReasonMatch[1].trim();
    const reasonPart = trailingReasonMatch[2].trim();
    const reasonInner = reasonPart.slice(1, -1).trim();
    const looksLikeReason =
      /[∠△≡∥⊥]/.test(reasonInner) || /[A-Za-z]{2,}/.test(reasonInner);
    if (
      mathPart &&
      looksLikeReason &&
      !/[+\-*/=<>]$/.test(mathPart) &&
      /[=<>^_{}\d\\°]/.test(mathPart)
    ) {
      return `$${mathPart}$ ${reasonPart}`;
    }
  }

  // Multi-word sentence without LaTeX commands or equals sign
  if (
    !cleaned.includes("\\") &&
    !cleaned.includes("=") &&
    /[A-Za-z]{3,}\s+[A-Za-z]{3,}/.test(cleaned)
  ) {
    return cleaned;
  }

  return `$${cleaned}$`;
}

interface PreparedMemoAnswer {
  isFallbackNote: boolean;
  answerText: string;
  isPlainText: boolean;
  reasonText: string | null;
}

function prepareMemoFinalAnswer(
  q: PackQuestionItem
): PreparedMemoAnswer | null {
  const explicitFinalAnswer = (q.final_answer_sa ?? "").trim();
  let rawAnswer = "";

  if (explicitFinalAnswer) {
    rawAnswer = explicitFinalAnswer;
  } else if (q.ui_input_type === "single_select_mcq") {
    rawAnswer = buildMcqFallbackAnswer(
      q.correct_option_id,
      q.correct_option_label ||
        q.canonical_answer_sa_latex ||
        q.canonical_answers[0]
    );
  } else {
    rawAnswer = (
      q.canonical_answer_sa_latex ||
      q.canonical_answers[0] ||
      ""
    ).trim();
  }

  if (!rawAnswer) return null;

  if (isRawJsonAnswer(rawAnswer)) {
    return {
      isFallbackNote: true,
      answerText: "See worked steps above.",
      isPlainText: true,
      reasonText: null,
    };
  }

  let answerText = toSaDecimalText(rawAnswer);
  let pipeReason: string | null = null;
  const pipeParts = answerText.split("|").map((p) => p.trim());
  if (pipeParts.length === 2 && pipeParts[0] && pipeParts[1]) {
    answerText = pipeParts[0];
    const strippedPipeReason = pipeParts[1]
      .replace(/^\((.+)\)$/, "$1")
      .replace(/^\[(.+)\]$/, "$1")
      .trim();
    pipeReason = strippedPipeReason || null;
  }

  const candidateReason = (
    pipeReason ||
    q.expected_reason_sa ||
    q.expected_reason_code ||
    ""
  )
    .trim()
    .replace(/^\((.+)\)$/, "$1")
    .replace(/^\[(.+)\]$/, "$1")
    .trim();

  let reasonText: string | null = candidateReason || null;
  if (reasonText) {
    const normAnswer = answerText.replace(/\s+/g, " ").toLowerCase();
    const normReason = reasonText.replace(/\s+/g, " ").toLowerCase();
    const alreadyContainsReason =
      normReason.length > 0 && normAnswer.includes(normReason);
    const endsWithGeometricReason =
      TRAILING_GEOMETRIC_REASON_RE.test(answerText);
    if (alreadyContainsReason || endsWithGeometricReason) {
      reasonText = null;
    }
  }

  return {
    isFallbackNote: false,
    answerText,
    isPlainText: isPlainTextAnswer(answerText),
    reasonText,
  };
}

interface NumberedPackQuestion {
  question: PackQuestionItem;
  displayNumber: number;
}

interface KpQuestionSection {
  kp: number;
  letter: string;
  title: string;
  items: NumberedPackQuestion[];
}

function normaliseComparableMath(raw: string): string {
  return toSaDecimalText(raw)
    .replace(/\$/g, "")
    .replace(/\\(?:quad|qquad|;|,|!|:|\s)/g, "")
    .replace(/\\text\{[^}]*\}/g, "")
    .replace(/\([^)]*\)\s*$/g, "")
    .replace(/\s+/g, "")
    .toLowerCase()
    .trim();
}

export const PrintStudioTab: React.FC<PrintStudioTabProps> = ({
  blueprints,
  initialNodeId,
  initialKp = 1,
  theme,
}) => {
  const isSlate = theme === "slate";

  const groupedBlueprints = useMemo(
    () => groupBlueprintsByTopic(blueprints),
    [blueprints]
  );

  const initialTargetKey = `${initialNodeId ?? ""}__${initialKp}`;
  const [selectionState, setSelectionState] = useState<{
    forTargetKey: string;
    nodeId: string;
    kpCounts: KpCountMap;
  } | null>(null);

  const fallbackNodeId =
    initialNodeId || blueprints[0]?.node_id || "gr9_num_001";
  const rawNodeId =
    selectionState && selectionState.forTargetKey === initialTargetKey
      ? selectionState.nodeId
      : fallbackNodeId;
  const selectedNodeId =
    blueprints.length > 0 &&
    !blueprints.some((b) => b.node_id === rawNodeId) &&
    !initialNodeId
      ? blueprints[0].node_id
      : rawNodeId;
  const kpCounts: KpCountMap = useMemo(
    () =>
      selectionState && selectionState.forTargetKey === initialTargetKey
        ? selectionState.kpCounts
        : buildDefaultKpCounts(initialKp),
    [selectionState, initialTargetKey, initialKp]
  );

  const kp1Count = kpCounts[1];
  const kp2Count = kpCounts[2];
  const kp3Count = kpCounts[3];
  const kp4Count = kpCounts[4];
  const totalSelectedQuestions = kp1Count + kp2Count + kp3Count + kp4Count;
  const isInvalidTotal =
    totalSelectedQuestions <= 0 || totalSelectedQuestions > 40;

  const [seed, setSeed] = useState<number>(1);
  const [studioMode, setStudioMode] = useState<StudioMode>("WORKSHEET_MEMO");
  const [showMemoPreview, setShowMemoPreview] = useState<boolean>(true);
  const [includeWriteOnLines, setIncludeWriteOnLines] = useState<boolean>(false);
  const [printScope, setPrintScope] = useState<PrintScope>("BOTH");

  const [pack, setPack] = useState<CurriculumNodePackResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Board Presenter Mode ("I Do") state
  const [presenterFullscreen, setPresenterFullscreen] = useState<boolean>(false);
  const [presenterDarkBoard, setPresenterDarkBoard] = useState<boolean>(false);
  const [presenterSource, setPresenterSource] = useState<
    "WORKED_EXAMPLE" | "QUESTIONS"
  >("QUESTIONS");
  const [presenterQuestionIdx, setPresenterQuestionIdx] = useState<number>(0);
  const [revealedStepCount, setRevealedStepCount] = useState<number>(0);

  const handleNodeChange = (nextNodeId: string) => {
    setSelectionState({
      forTargetKey: initialTargetKey,
      nodeId: nextNodeId,
      kpCounts,
    });
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  const handleKpCountChange = (kpLevel: KpLevel, rawValue: string) => {
    const parsed = rawValue === "" ? 0 : Math.floor(Number(rawValue));
    const clamped = Number.isFinite(parsed)
      ? Math.min(20, Math.max(0, parsed))
      : 0;
    setSelectionState({
      forTargetKey: initialTargetKey,
      nodeId: selectedNodeId,
      kpCounts: {
        ...kpCounts,
        [kpLevel]: clamped,
      },
    });
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  const handleApplyPreset = (presetCounts: KpCountMap) => {
    setSelectionState({
      forTargetKey: initialTargetKey,
      nodeId: selectedNodeId,
      kpCounts: { ...presetCounts },
    });
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  useEffect(() => {
    if (!selectedNodeId || isInvalidTotal) return;
    const controller = new AbortController();
    let cancelled = false;

    const loadPack = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTeacherCurriculumNodePack({
          nodeId: selectedNodeId,
          kpCounts: {
            1: kp1Count,
            2: kp2Count,
            3: kp3Count,
            4: kp4Count,
          },
          seed,
          signal: controller.signal,
        });
        if (!cancelled) {
          setPack(res);
          setPresenterQuestionIdx(0);
          setRevealedStepCount(0);
          setPresenterSource(res.worked_example ? "WORKED_EXAMPLE" : "QUESTIONS");
        }
      } catch (err) {
        if (
          cancelled ||
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error
            ? err.message
            : "Could not load curriculum pack for Print Studio."
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    loadPack();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [
    selectedNodeId,
    kp1Count,
    kp2Count,
    kp3Count,
    kp4Count,
    isInvalidTotal,
    seed,
  ]);

  // Restore print scope after printing
  useEffect(() => {
    const handleAfterPrint = () => {
      setPrintScope("BOTH");
    };
    window.addEventListener("afterprint", handleAfterPrint);
    return () => window.removeEventListener("afterprint", handleAfterPrint);
  }, []);

  // ESC closes fullscreen Board Presenter Mode
  useEffect(() => {
    if (!presenterFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPresenterFullscreen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presenterFullscreen]);

  const activeBlueprint = useMemo(
    () => blueprints.find((b) => b.node_id === selectedNodeId) ?? null,
    [blueprints, selectedNodeId]
  );

  const resolvedTitle =
    pack?.title ||
    (activeBlueprint ? resolveBlueprintTitle(activeBlueprint) : selectedNodeId);
  const resolvedTerm =
    pack?.atp_term ||
    pack?.term ||
    (activeBlueprint ? resolveBlueprintTerm(activeBlueprint) : 0);
  const resolvedStrand = formatCapsStrandLabel(
    pack?.strand || pack?.macro_strand || activeBlueprint?.macro_strand,
    selectedNodeId,
    pack?.grade ?? 9
  );
  const resolvedCalcPolicy = formatCalculatorPolicy(
    pack?.calculator_policy || activeBlueprint?.calculator_policy
  );

  const handleRegenerateVariants = () => {
    setSeed((prev) => prev + 17);
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  const triggerScopedPrint = useCallback((scope: PrintScope) => {
    setPrintScope(scope);
    if (scope === "MEMO" || scope === "BOTH") {
      setShowMemoPreview(true);
    }
    setTimeout(() => {
      window.print();
    }, 60);
  }, []);

  const { kpSections, orderedQuestions } = useMemo<{
    kpSections: KpQuestionSection[];
    orderedQuestions: NumberedPackQuestion[];
  }>(() => {
    const rawQuestions = pack?.questions ?? [];
    if (rawQuestions.length === 0) {
      return { kpSections: [], orderedQuestions: [] };
    }

    const grouped = new Map<number, PackQuestionItem[]>();
    for (const q of rawQuestions) {
      const level = Number.isFinite(q.cognitive_level)
        ? q.cognitive_level
        : pack?.kp ?? 1;
      const bucket = grouped.get(level);
      if (bucket) {
        bucket.push(q);
      } else {
        grouped.set(level, [q]);
      }
    }

    const orderedLevels = [
      ...KP_LEVELS.filter((lvl) => grouped.has(lvl)),
      ...Array.from(grouped.keys())
        .filter((lvl) => !KP_LEVELS.includes(lvl as KpLevel))
        .sort((a, b) => a - b),
    ];

    const sections: KpQuestionSection[] = [];
    const flat: NumberedPackQuestion[] = [];
    let runningNumber = 1;

    orderedLevels.forEach((lvl, sectionIdx) => {
      const bucket = grouped.get(lvl) ?? [];
      if (bucket.length === 0) return;
      const items: NumberedPackQuestion[] = bucket.map((question) => {
        const entry = { question, displayNumber: runningNumber };
        runningNumber += 1;
        flat.push(entry);
        return entry;
      });
      sections.push({
        kp: lvl,
        letter: String.fromCharCode(65 + sectionIdx),
        title: KP_SECTION_TITLES[lvl] ?? `KP ${lvl}`,
        items,
      });
    });

    return { kpSections: sections, orderedQuestions: flat };
  }, [pack]);

  const activeKpSummary = useMemo(() => {
    if (kpSections.length > 1) {
      const parts = kpSections.map(
        (sec) => `KP ${sec.kp} (${sec.items.length})`
      );
      const total = orderedQuestions.length;
      return `${parts.join(" · ")} — ${total} ${
        total === 1 ? "Question" : "Questions"
      }`;
    }
    if (kpSections.length === 1) {
      const onlyKp = kpSections[0].kp;
      return KP_LABELS[onlyKp] || `KP ${onlyKp}`;
    }
    const fallbackKp = pack?.kp ?? 1;
    return KP_LABELS[fallbackKp] || `KP ${fallbackKp}`;
  }, [kpSections, orderedQuestions.length, pack?.kp]);

  const safePresenterIdx =
    orderedQuestions.length > 0
      ? Math.min(presenterQuestionIdx, orderedQuestions.length - 1)
      : 0;

  const currentPresenterQuestion: PackQuestionItem | null =
    orderedQuestions[safePresenterIdx]?.question ?? null;

  const effectivePresenterSource: "WORKED_EXAMPLE" | "QUESTIONS" =
    presenterSource === "WORKED_EXAMPLE" && Boolean(pack?.worked_example)
      ? "WORKED_EXAMPLE"
      : "QUESTIONS";

  const presenterSteps = useMemo(() => {
    if (effectivePresenterSource === "WORKED_EXAMPLE" && pack?.worked_example) {
      const we = pack.worked_example;
      const list = we.modelled_steps.map((s) => ({
        latex: wrapIfLatex(s.step_latex),
        isPlainText: isPlainTextAnswer(s.step_latex),
        explanation: s.explanation_short,
      }));
      if (we.faded_step_canonical_answer) {
        const ans = toSaDecimalText(we.faded_step_canonical_answer.trim());
        list.push({
          latex: isPlainTextAnswer(ans) ? ans : wrapIfLatex(ans),
          isPlainText: isPlainTextAnswer(ans),
          explanation: "Final Answer",
        });
      }
      return list;
    }
    if (!currentPresenterQuestion) return [];
    const rawSteps = currentPresenterQuestion.solution_steps_sa_latex;
    const steps = rawSteps.map((stepTex, idx) => {
      const trimmed = toSaDecimalText(stepTex.trim());
      const plain = isPlainTextAnswer(trimmed);
      return {
        latex: plain ? trimmed : wrapIfLatex(trimmed),
        isPlainText: plain,
        explanation: `Step ${idx + 1}`,
      };
    });

    const preparedAnswer = prepareMemoFinalAnswer(currentPresenterQuestion);
    if (!preparedAnswer) return steps;

    if (preparedAnswer.isFallbackNote) {
      if (rawSteps.length === 0) {
        steps.push({
          latex: preparedAnswer.answerText,
          isPlainText: true,
          explanation: "Final Answer",
        });
      }
      return steps;
    }

    const lastStepNorm =
      rawSteps.length > 0
        ? normaliseComparableMath(rawSteps[rawSteps.length - 1] || "")
        : "";
    const finalNorm = normaliseComparableMath(preparedAnswer.answerText);
    const alreadyLastStep =
      Boolean(finalNorm) &&
      Boolean(lastStepNorm) &&
      (lastStepNorm === finalNorm || lastStepNorm.endsWith(`=${finalNorm}`));

    if (!alreadyLastStep) {
      const reasonSuffix = preparedAnswer.reasonText
        ? ` (${preparedAnswer.reasonText})`
        : "";
      const formattedBody = preparedAnswer.isPlainText
        ? preparedAnswer.answerText
        : wrapIfLatex(preparedAnswer.answerText);
      steps.push({
        latex: `${formattedBody}${reasonSuffix}`,
        isPlainText: preparedAnswer.isPlainText && !formattedBody.includes("$"),
        explanation: "Final Answer",
      });
    }
    return steps;
  }, [effectivePresenterSource, pack, currentPresenterQuestion]);

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";

  const renderQuestionDiagram = (q: PackQuestionItem) => {
    if (q.diagram_spec) {
      const isWideDiagram = q.diagram_spec.viewBox.width > 440;
      return (
        <div
          className={`my-2.5 w-full min-w-0 overflow-hidden ${
            isWideDiagram ? "max-w-2xl" : "max-w-md"
          } mx-auto bg-white text-slate-900 rounded-xl p-2 border border-slate-200`}
        >
          <GeometryDiagram spec={q.diagram_spec} className="w-full max-w-full" />
        </div>
      );
    }
    if (q.visual_payload) {
      return (
        <div className="my-2.5 max-w-md mx-auto">
          <NotebookDiagram visualPayload={q.visual_payload} />
        </div>
      );
    }
    return null;
  };

  const renderQuestionStructuredPrompt = (
    q: PackQuestionItem,
    options: { dark?: boolean; presenter?: boolean } = {}
  ) => {
    const dark = Boolean(options.dark);
    const presenter = Boolean(options.presenter);
    const borderClass = dark ? "border-slate-700" : "border-slate-200";
    const subtleBg = dark
      ? "bg-slate-900/70 text-slate-200"
      : "bg-slate-50 text-slate-800";
    const headerBg = dark
      ? "bg-slate-800 text-slate-200"
      : "bg-slate-100 text-slate-800";

    return (
      <>
        {isMcqQuestion(q) && q.mc_options && (
          <div
            className={`grid grid-cols-1 sm:grid-cols-2 gap-2 ${
              presenter ? "pt-1 text-base sm:text-xl" : "pl-8 pt-1 text-sm"
            }`}
          >
            {q.mc_options.map((opt) => (
              <div
                key={opt.option_id}
                className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 ${borderClass}`}
              >
                <span className="font-bold">{opt.option_id}.</span>
                <SaLatexMath
                  content={sanitizeLatexForSaMath(opt.label_sa_latex)}
                />
              </div>
            ))}
          </div>
        )}

        {q.statement_reason_spec && (
          <div
            className={`${
              presenter ? "space-y-3 pt-1" : "pl-8 pt-1 space-y-2.5"
            }`}
          >
            {q.statement_reason_spec.proof_header_latex && (
              <div
                className={`text-xs sm:text-sm font-semibold ${
                  dark ? "text-slate-200" : "text-slate-800"
                }`}
              >
                <SaLatexMath
                  content={sanitizeLatexForSaMath(
                    wrapIfLatex(q.statement_reason_spec.proof_header_latex)
                  )}
                />
              </div>
            )}

            {q.statement_reason_spec.rows.length > 0 && (
              <div
                className={`overflow-x-auto rounded-lg border ${borderClass}`}
              >
                <table
                  className={`w-full border-collapse ${
                    presenter ? "text-sm sm:text-base" : "text-xs sm:text-sm"
                  }`}
                >
                  <thead>
                    <tr className={`border-b ${borderClass} ${headerBg}`}>
                      <th className="w-3/5 px-3 py-1.5 text-left font-semibold">
                        Statement
                      </th>
                      <th className="w-2/5 px-3 py-1.5 text-left font-semibold border-l border-current/15">
                        Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody className={`divide-y ${dark ? "divide-slate-700" : "divide-slate-200"}`}>
                    {q.statement_reason_spec.rows.map((row, rIdx) => (
                      <tr key={row.row_id || `sr-row-${rIdx}`}>
                        <td className="px-3 py-2.5 align-bottom">
                          <div className="flex flex-wrap items-baseline gap-1.5">
                            {row.statement_prefix_latex && (
                              <SaLatexMath
                                content={sanitizeLatexForSaMath(
                                  wrapIfLatex(row.statement_prefix_latex)
                                )}
                              />
                            )}
                            {row.statement_input_type !== "fixed_statement" && (
                              <span
                                className={`inline-block min-w-[90px] flex-1 border-b border-dashed ${
                                  dark
                                    ? "border-slate-500"
                                    : "border-slate-400"
                                }`}
                              >
                                &nbsp;
                              </span>
                            )}
                            {row.unit_suffix && (
                              <span className="text-xs opacity-80">
                                {row.unit_suffix}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 align-bottom border-l border-current/15">
                          {row.require_reason !== false ? (
                            <span
                              className={`block w-full border-b border-dashed ${
                                dark ? "border-slate-500" : "border-slate-400"
                              }`}
                            >
                              &nbsp;
                            </span>
                          ) : (
                            <span className="text-xs opacity-60">Given</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {q.statement_reason_spec.reason_bank &&
              q.statement_reason_spec.reason_bank.length > 0 && (
                <div
                  className={`rounded-lg border px-3 py-2 text-xs ${borderClass} ${subtleBg}`}
                >
                  <span className="font-semibold">Reason bank: </span>
                  <span>
                    {q.statement_reason_spec.reason_bank.join(" · ")}
                  </span>
                </div>
              )}
          </div>
        )}

        {q.proof_line_prompt && (
          <div
            className={`${
              presenter ? "space-y-2.5 pt-1" : "pl-8 pt-1 space-y-2"
            }`}
          >
            <div
              className={`rounded-lg border px-3 py-2.5 ${borderClass} ${subtleBg}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <div className={presenter ? "text-base sm:text-xl" : "text-sm"}>
                  <span className="font-semibold mr-2">
                    Line {q.proof_line_prompt.line_number}:
                  </span>
                  <SaLatexMath
                    content={sanitizeLatexForSaMath(
                      wrapIfLatex(q.proof_line_prompt.statement_template_latex)
                    )}
                  />
                </div>
                <div className="flex items-baseline gap-1.5 text-xs">
                  <span className="font-semibold">Reason:</span>
                  <span
                    className={`inline-block min-w-[140px] border-b border-dashed ${
                      dark ? "border-slate-500" : "border-slate-400"
                    }`}
                  >
                    &nbsp;
                  </span>
                </div>
              </div>
            </div>
            {q.proof_line_prompt.allowed_reason_bank &&
              q.proof_line_prompt.allowed_reason_bank.length > 0 && (
                <div
                  className={`rounded-lg border px-3 py-1.5 text-xs ${borderClass} ${subtleBg}`}
                >
                  <span className="font-semibold">Reason bank: </span>
                  <span>
                    {q.proof_line_prompt.allowed_reason_bank.join(" · ")}
                  </span>
                </div>
              )}
          </div>
        )}
      </>
    );
  };

  const renderBoardPresenterContent = (fullscreen: boolean) => {
    const darkBoard = presenterDarkBoard;
    const totalSteps = presenterSteps.length;
    const we = pack?.worked_example ?? null;
    const isWorkedExample =
      effectivePresenterSource === "WORKED_EXAMPLE" && Boolean(we);
    const activeDiagram = isWorkedExample
      ? we?.diagram_spec ?? null
      : currentPresenterQuestion?.diagram_spec ?? null;
    const activeVisual = isWorkedExample
      ? null
      : currentPresenterQuestion?.visual_payload ?? null;

    return (
      <div
        className={
          fullscreen
            ? `fixed inset-0 z-50 flex flex-col overflow-y-auto p-6 sm:p-10 ${
                darkBoard
                  ? "bg-slate-950 text-slate-100"
                  : "bg-white text-slate-950"
              }`
            : `rounded-2xl border p-5 sm:p-7 shadow-2xs space-y-5 ${
                darkBoard
                  ? "border-slate-700 bg-slate-950 text-slate-100"
                  : "border-slate-200 bg-white text-slate-950"
              }`
        }
      >
        {/* Presenter Top Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 border-b border-current/15 pb-3.5">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs font-bold text-white">
                Board Presenter Mode (“I Do”)
              </span>
              <span className="text-xs font-semibold opacity-75">
                Grade {pack?.grade ?? 9} · {activeKpSummary} · Seed{" "}
                {formatSaNumber(pack?.seed ?? seed)}
              </span>
            </div>
            <h2 className="text-lg sm:text-xl font-bold">{resolvedTitle}</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {we && (
              <div className="inline-flex rounded-lg border border-current/20 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setPresenterSource("WORKED_EXAMPLE");
                    setRevealedStepCount(0);
                  }}
                  className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                    effectivePresenterSource === "WORKED_EXAMPLE"
                      ? "bg-indigo-600 text-white"
                      : "opacity-75 hover:opacity-100"
                  }`}
                >
                  Worked Example
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPresenterSource("QUESTIONS");
                    setRevealedStepCount(0);
                  }}
                  className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                    effectivePresenterSource === "QUESTIONS"
                      ? "bg-indigo-600 text-white"
                      : "opacity-75 hover:opacity-100"
                  }`}
                >
                  Questions ({orderedQuestions.length})
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleRegenerateVariants}
              className="rounded-lg border border-emerald-500/70 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 cursor-pointer"
            >
              Regenerate Seed
            </button>

            <button
              type="button"
              onClick={() => setPresenterDarkBoard((d) => !d)}
              className="rounded-lg border border-current/20 px-3 py-1.5 text-xs font-semibold transition hover:opacity-90 cursor-pointer"
            >
              {darkBoard ? "Whiteboard Theme" : "Chalkboard Theme"}
            </button>

            <button
              type="button"
              onClick={() => setPresenterFullscreen((f) => !f)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer"
            >
              {fullscreen ? "Exit Full Screen (Esc)" : "Full Screen Projection"}
            </button>
          </div>
        </div>

        {/* Main Projected Problem Area */}
        <div className="flex-1 max-w-5xl mx-auto w-full space-y-6 py-4">
          {isWorkedExample && we ? (
            <>
              {we.rule_summary_sa_latex && (
                <div
                  className={`rounded-2xl border px-5 py-3.5 text-base sm:text-lg ${
                    darkBoard
                      ? "border-indigo-700 bg-indigo-950/40 text-indigo-100"
                      : "border-indigo-200 bg-indigo-50/70 text-indigo-950"
                  }`}
                >
                  <p className="text-xs font-bold opacity-80 mb-1">
                    Key Rule / Method
                  </p>
                  <SaLatexMath
                    content={sanitizeLatexForSaMath(we.rule_summary_sa_latex)}
                  />
                </div>
              )}

              <div className="text-xl sm:text-3xl font-semibold leading-relaxed">
                <RichMarkdownPrompt
                  content={we.example_prompt_sa_latex}
                  dark={darkBoard}
                />
              </div>
            </>
          ) : currentPresenterQuestion ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                    Question {safePresenterIdx + 1} of {orderedQuestions.length}
                  </span>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                      darkBoard
                        ? "border-indigo-700 bg-indigo-900/70 text-indigo-200"
                        : "border-indigo-200 bg-indigo-100 text-indigo-800"
                    }`}
                  >
                    KP {currentPresenterQuestion.cognitive_level}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={safePresenterIdx <= 0}
                    onClick={() => {
                      setPresenterQuestionIdx((i) => Math.max(0, i - 1));
                      setRevealedStepCount(0);
                    }}
                    className="rounded-lg border border-current/20 px-3 py-1 text-xs font-semibold disabled:opacity-35 cursor-pointer"
                  >
                    &larr; Previous Question
                  </button>
                  <button
                    type="button"
                    disabled={safePresenterIdx >= orderedQuestions.length - 1}
                    onClick={() => {
                      setPresenterQuestionIdx((i) =>
                        Math.min(orderedQuestions.length - 1, i + 1)
                      );
                      setRevealedStepCount(0);
                    }}
                    className="rounded-lg border border-current/20 px-3 py-1 text-xs font-semibold disabled:opacity-35 cursor-pointer"
                  >
                    Next Question &rarr;
                  </button>
                </div>
              </div>

              <div className="text-xl sm:text-3xl font-semibold leading-relaxed">
                <RichMarkdownPrompt
                  content={currentPresenterQuestion.prompt_sa_latex}
                  dark={darkBoard}
                />
              </div>

              {renderQuestionStructuredPrompt(currentPresenterQuestion, {
                dark: darkBoard,
                presenter: true,
              })}
            </div>
          ) : (
            <p className="text-sm opacity-70">
              No question loaded for Board Presenter Mode.
            </p>
          )}

          {/* Projected Geometry Diagram */}
          {activeDiagram && (
            <div
              className={`w-full min-w-0 overflow-hidden ${
                activeDiagram.viewBox.width > 440 ? "max-w-2xl" : "max-w-xl"
              } mx-auto rounded-2xl border border-slate-200 bg-white text-slate-900 p-4`}
            >
              <GeometryDiagram spec={activeDiagram} className="w-full max-w-full" />
            </div>
          )}
          {!activeDiagram && activeVisual && (
            <div className="max-w-xl mx-auto">
              <NotebookDiagram visualPayload={activeVisual} />
            </div>
          )}

          {/* Step-by-Step Reveal Controls */}
          <div className="no-print flex flex-wrap items-center gap-2.5 pt-2">
            <button
              type="button"
              disabled={revealedStepCount >= totalSteps}
              onClick={() =>
                setRevealedStepCount((c) => Math.min(totalSteps, c + 1))
              }
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:opacity-40 cursor-pointer"
            >
              Reveal Next Step ({revealedStepCount}/{totalSteps})
            </button>
            <button
              type="button"
              disabled={revealedStepCount >= totalSteps}
              onClick={() => setRevealedStepCount(totalSteps)}
              className="rounded-xl border border-current/25 px-4 py-2 text-sm font-semibold transition hover:opacity-85 disabled:opacity-40 cursor-pointer"
            >
              Reveal All Steps
            </button>
            <button
              type="button"
              disabled={revealedStepCount === 0}
              onClick={() => setRevealedStepCount(0)}
              className="rounded-xl border border-current/25 px-4 py-2 text-sm font-semibold transition hover:opacity-85 disabled:opacity-40 cursor-pointer"
            >
              Hide Steps
            </button>
          </div>

          {/* Revealed Steps */}
          {revealedStepCount > 0 && (
            <ol className="space-y-3 pt-2">
              {presenterSteps.slice(0, revealedStepCount).map((step, idx) => (
                <li
                  key={idx}
                  className={`rounded-2xl border px-5 py-3.5 text-lg sm:text-2xl ${
                    darkBoard
                      ? "border-slate-700 bg-slate-900"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  {step.explanation && (
                    <p className="text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400 mb-1">
                      {idx + 1}. {step.explanation}
                    </p>
                  )}
                  <div className="overflow-x-auto">
                    {step.isPlainText ? (
                      <span className="font-semibold not-italic">
                        {step.latex}
                      </span>
                    ) : (
                      <SaLatexMath
                        content={sanitizeLatexForSaMath(step.latex)}
                      />
                    )}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Studio Configuration Toolbar (Hidden on Print) */}
      <div
        className={`no-print rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4 min-w-0 max-w-full ${cardSurface}`}
      >
        {/* Row 1: Topic + Seed + Regenerate Variants */}
        <div className="flex flex-wrap items-end gap-3 min-w-0 max-w-full">
          {/* Blueprint Node Selector Grouped by CAPS Topic / Term */}
          <label className="min-w-0 flex-1 basis-[280px] block space-y-1 text-xs font-semibold">
            <span className={mutedText}>CAPS Topic (Grade 9 Spine)</span>
            <select
              value={selectedNodeId}
              onChange={(e) => handleNodeChange(e.target.value)}
              className={`w-full min-w-0 truncate rounded-lg border px-2.5 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-900"
              }`}
            >
              {groupedBlueprints.map((group) => {
                const terms = Array.from(
                  new Set(
                    group.nodes
                      .map((n) => resolveBlueprintTerm(n))
                      .filter((t) => t > 0)
                  )
                ).sort((a, b) => a - b);
                const termPrefix =
                  terms.length > 0 ? `Term ${terms.join("/")} · ` : "";
                return (
                  <optgroup
                    key={group.topic}
                    label={`${termPrefix}${group.topic} (${group.nodes.length})`}
                  >
                    {group.nodes.map((bp) => (
                      <option key={bp.node_id} value={bp.node_id}>
                        {resolveBlueprintTitle(bp)} ({bp.node_id})
                      </option>
                    ))}
                  </optgroup>
                );
              })}
            </select>
          </label>

          {/* Seed Input */}
          <label className="w-24 shrink-0 block space-y-1 text-xs font-semibold">
            <span className={mutedText}>Seed</span>
            <input
              type="number"
              min={1}
              value={seed}
              onChange={(e) => {
                setSeed(Math.max(1, Number(e.target.value) || 1));
                setPresenterQuestionIdx(0);
                setRevealedStepCount(0);
              }}
              className={`w-full rounded-lg border px-2.5 py-2 text-xs font-mono focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-900"
              }`}
            />
          </label>

          {/* Regenerate Variants Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={handleRegenerateVariants}
              className="whitespace-nowrap rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 cursor-pointer"
            >
              Regenerate Variants
            </button>
          </div>
        </div>

        {/* Row 2: Multi-KP Question Mix Controls */}
        <div
          className={`rounded-xl border p-3 space-y-2.5 min-w-0 max-w-full ${
            isSlate
              ? "border-slate-700/80 bg-slate-800/60"
              : "border-slate-200 bg-slate-50/80"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 max-w-full">
            <span className="text-xs font-bold">
              Question Mix by KP (Max 40)
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
                totalSelectedQuestions === 0
                  ? isSlate
                    ? "border-amber-700 bg-amber-950/60 text-amber-200"
                    : "border-amber-300 bg-amber-50 text-amber-800"
                  : totalSelectedQuestions > 40
                  ? isSlate
                    ? "border-rose-700 bg-rose-950/60 text-rose-200"
                    : "border-rose-300 bg-rose-50 text-rose-800"
                  : isSlate
                  ? "border-indigo-700 bg-indigo-950/60 text-indigo-200"
                  : "border-indigo-200 bg-indigo-50 text-indigo-800"
              }`}
            >
              Total: {totalSelectedQuestions} / 40 questions
            </span>
          </div>

          <div className="flex flex-wrap items-end gap-2.5 min-w-0 max-w-full">
            {KP_INPUT_META.map(({ level, shortLabel }) => (
              <label
                key={level}
                className="min-w-0 flex-1 basis-[120px] max-w-[170px] block space-y-1 text-xs font-semibold"
              >
                <span className="block truncate">
                  <span>KP {level}</span>{" "}
                  <span className={`font-normal ${mutedText}`}>
                    ({shortLabel})
                  </span>
                </span>
                <input
                  type="number"
                  min={0}
                  max={20}
                  value={kpCounts[level]}
                  onChange={(e) => handleKpCountChange(level, e.target.value)}
                  className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-mono focus:border-indigo-500 focus:outline-hidden ${
                    isSlate
                      ? "border-slate-700 bg-slate-900 text-slate-100"
                      : "border-slate-300 bg-white text-slate-900"
                  }`}
                />
              </label>
            ))}

            <div className="flex flex-wrap items-center gap-1.5 min-w-0 max-w-full pt-1">
              {KP_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplyPreset(preset.counts)}
                  className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    isSlate
                      ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400 hover:text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/50 hover:text-slate-950"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {isInvalidTotal && (
            <p
              className={`text-xs font-medium ${
                totalSelectedQuestions > 40
                  ? isSlate
                    ? "text-rose-300"
                    : "text-rose-700"
                  : isSlate
                  ? "text-amber-300"
                  : "text-amber-800"
              }`}
            >
              {totalSelectedQuestions === 0
                ? "Please choose between 1 and 40 questions total to generate a worksheet and teacher memo."
                : `You have selected ${totalSelectedQuestions} questions. Please choose between 1 and 40 questions total to generate a worksheet and teacher memo.`}
            </p>
          )}
        </div>

        {/* Mode Switcher + Print Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-3 min-w-0 max-w-full">
          <div
            className={`flex flex-wrap items-center gap-1 rounded-xl border p-1 min-w-0 max-w-full ${
              isSlate
                ? "border-slate-700 bg-slate-800"
                : "border-slate-200 bg-slate-100"
            }`}
            role="tablist"
            aria-label="Print Studio mode"
          >
            {(
              [
                ["NOTES", "Classroom Notes (A4 Print)"],
                ["WORKSHEET_MEMO", "Worksheet & Teacher Memo (A4 Print)"],
                ["PRESENTER", "Board Presenter Mode (“I Do”)"],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="tab"
                aria-selected={studioMode === mode}
                onClick={() => setStudioMode(mode)}
                className={`whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                  studioMode === mode
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : isSlate
                    ? "text-slate-300 hover:text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {studioMode === "NOTES" && (
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <button
                type="button"
                disabled={!pack?.lesson_markdown}
                onClick={() => window.print()}
                className="whitespace-nowrap rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:opacity-40"
              >
                Print Notes
              </button>
            </div>
          )}

          {studioMode === "WORKSHEET_MEMO" && (
            <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
              <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap mr-1">
                <input
                  type="checkbox"
                  checked={includeWriteOnLines}
                  onChange={(e) => setIncludeWriteOnLines(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Include write-on lines</span>
              </label>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer whitespace-nowrap mr-1">
                <input
                  type="checkbox"
                  checked={showMemoPreview}
                  onChange={(e) => setShowMemoPreview(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Show Memo Preview</span>
              </label>

              <button
                type="button"
                disabled={isInvalidTotal || !pack || orderedQuestions.length === 0}
                onClick={() => triggerScopedPrint("WORKSHEET")}
                className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                  isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                Print Worksheet Only
              </button>
              <button
                type="button"
                disabled={isInvalidTotal || !pack || orderedQuestions.length === 0}
                onClick={() => triggerScopedPrint("MEMO")}
                className={`whitespace-nowrap rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                  isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400"
                    : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
                }`}
              >
                Print Memo Only
              </button>
              <button
                type="button"
                disabled={isInvalidTotal || !pack || orderedQuestions.length === 0}
                onClick={() => triggerScopedPrint("BOTH")}
                className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:opacity-40"
              >
                Print Both
              </button>
            </div>
          )}
        </div>
      </div>

      {isInvalidTotal && studioMode !== "NOTES" ? (
        <div
          className={`no-print rounded-2xl border p-8 text-center text-sm space-y-2 ${cardSurface}`}
        >
          <p className="font-semibold">
            Choose between 1 and 40 questions total
          </p>
          <p className={`text-xs ${mutedText}`}>
            Adjust the KP 1–4 question counts above or pick a quick preset to
            load your worksheet, teacher memo, and board presenter questions.
          </p>
        </div>
      ) : !isInvalidTotal && loading ? (
        <div
          className={`no-print rounded-2xl border p-12 text-center text-sm ${cardSurface} ${mutedText}`}
        >
          Preparing CAPS curriculum pack for {resolvedTitle}...
        </div>
      ) : error ? (
        <div
          className={`no-print rounded-2xl border p-6 text-sm space-y-2 ${
            isSlate
              ? "border-rose-800 bg-rose-950/50 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="font-bold">Could not load curriculum pack</p>
          <p className="text-xs">{error}</p>
        </div>
      ) : !pack ? null : studioMode === "NOTES" ? (
        /* ===================================================================
           MODE 1: CLASSROOM NOTES (A4 PRINT)
           =================================================================== */
        <article className="print-sheet mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 text-slate-950 shadow-xs space-y-5">
          <header className="border-b-2 border-slate-900 pb-3.5 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span className="font-bold text-slate-900">
                Harvest Combined School · Grade {pack.grade} CAPS Mathematics
              </span>
              <span>
                {resolvedTerm > 0 ? `Term ${resolvedTerm} · ` : ""}
                {resolvedStrand}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-950">
              Classroom Notes: {resolvedTitle}
            </h1>
            <p className="text-xs text-slate-600">
              Policy: {resolvedCalcPolicy} · Prepared{" "}
              {formatSaDateLabel(getTodaySastIso())} · South African CAPS
              Notation (decimal commas &amp; space thousands separators)
            </p>
          </header>

          {pack.lesson_markdown ? (
            <LessonMarkdownRenderer
              markdown={pack.lesson_markdown}
              dark={false}
              forceFullPage
            />
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
              Full lesson notes are not yet compiled for this topic. Use
              Worksheet &amp; Teacher Memo or Board Presenter Mode instead.
            </div>
          )}
        </article>
      ) : studioMode === "WORKSHEET_MEMO" ? (
        /* ===================================================================
           MODE 2: WORKSHEET & TEACHER MEMO (A4 PRINT)
           =================================================================== */
        <div className="space-y-6">
          {/* Classroom Worksheet (Answer-Free) */}
          <article
            className={`${
              printScope === "MEMO" ? "no-print " : ""
            }${
              !includeWriteOnLines ? "print-workbook-mode " : ""
            }print-sheet mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white ${
              includeWriteOnLines
                ? "p-6 sm:p-10 space-y-6"
                : "p-5 sm:p-8 space-y-4"
            } text-slate-950 shadow-xs`}
          >
            <header
              className={`border-b-2 border-slate-900 ${
                includeWriteOnLines ? "pb-4 space-y-3" : "pb-3 space-y-2"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <span className="font-bold text-slate-950">
                  Harvest Combined School · Grade {pack.grade} CAPS Mathematics
                </span>
                <span>
                  {resolvedTerm > 0 ? `Term ${resolvedTerm} · ` : ""}
                  {resolvedCalcPolicy} · Variant Seed {formatSaNumber(pack.seed)}
                </span>
              </div>

              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-950">
                  Classroom Worksheet: {resolvedTitle}
                </h1>
                <p className="mt-0.5 text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {activeKpSummary}
                  </span>{" "}
                  ·{" "}
                  {includeWriteOnLines
                    ? "Show all working clearly in the spaces provided with one equals sign per line. Use decimal commas (e.g. 3,5) and state geometric reasons on the same line where applicable."
                    : "Answer all questions in your mathematics workbook. Show all working clearly."}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                <div className="border-b border-slate-400 pb-1">
                  Learner Name:
                </div>
                <div className="border-b border-slate-400 pb-1">Class:</div>
                <div className="border-b border-slate-400 pb-1">Date:</div>
              </div>
            </header>

            {orderedQuestions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No worksheet questions generated for this topic and KP mix.
              </p>
            ) : (
              <div className={includeWriteOnLines ? "space-y-6" : "space-y-3.5"}>
                {kpSections.map((section) => (
                  <div
                    key={`ws-section-${section.kp}`}
                    className={includeWriteOnLines ? "space-y-4" : "space-y-2"}
                  >
                    {kpSections.length > 1 && (
                      <h2
                        style={{
                          breakAfter: "avoid",
                          pageBreakAfter: "avoid",
                        }}
                        className="break-after-avoid border-b border-slate-300 pb-1 pt-0.5 text-sm font-bold text-slate-800"
                      >
                        Section {section.letter} — {section.title}
                      </h2>
                    )}
                    <ol
                      className={
                        includeWriteOnLines ? "space-y-6" : "space-y-2.5"
                      }
                    >
                      {section.items.map(({ question: q, displayNumber }) => (
                        <li
                          key={`ws-${q.cognitive_level}-${q.seed}-${displayNumber}`}
                          className={`print-question-item print-avoid-break rounded-xl border border-slate-200 ${
                            includeWriteOnLines
                              ? "p-4 space-y-3"
                              : "px-3.5 py-2.5 space-y-2"
                          }`}
                        >
                          <div className="flex items-start gap-2.5">
                            <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-400 text-xs font-bold text-slate-900">
                              {displayNumber}
                            </span>
                            <div className="min-w-0 flex-1 text-sm sm:text-base text-slate-950">
                              <RichMarkdownPrompt
                                content={q.prompt_sa_latex}
                                dark={false}
                              />
                            </div>
                          </div>

                          {renderQuestionDiagram(q)}

                          {renderQuestionStructuredPrompt(q, {
                            dark: false,
                            presenter: false,
                          })}

                          {/* Optional write-on working lines (off by default — Workbook Mode) */}
                          {includeWriteOnLines && !q.statement_reason_spec && (
                            <div
                              className="pl-8 pt-2 space-y-4"
                              aria-hidden="true"
                            >
                              <div className="border-b border-dashed border-slate-300 h-5" />
                              <div className="border-b border-dashed border-slate-300 h-5" />
                              {!isMcqQuestion(q) && (
                                <div className="border-b border-dashed border-slate-300 h-5" />
                              )}
                            </div>
                          )}
                        </li>
                      ))}
                    </ol>
                  </div>
                ))}
              </div>
            )}
          </article>

          {/* Teacher Memo / Worked Solutions (New Printed Page) */}
          {(showMemoPreview || printScope === "MEMO") && (
            <article
              className={`${
                printScope === "WORKSHEET"
                  ? "no-print "
                  : printScope === "BOTH"
                  ? "print-page-break "
                  : ""
              }print-sheet mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 text-slate-950 shadow-xs space-y-6`}
            >
              <header className="border-b-2 border-slate-900 pb-3.5 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                  <span className="font-bold text-slate-950">
                    Harvest Combined School · Teacher Memo / Worked Solutions
                  </span>
                  <span>
                    Grade {pack.grade} · Seed {formatSaNumber(pack.seed)}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-950">
                  Memorandum: {resolvedTitle}
                </h1>
                <p className="text-xs text-slate-600">
                  <span className="font-semibold text-slate-800">
                    {activeKpSummary}
                  </span>{" "}
                  · For teacher use only. Steps follow South African CAPS
                  formatting (single equals sign per line, decimal commas, and
                  same-line geometric reasons).
                </p>
              </header>

              <div className="space-y-5">
                {kpSections.map((section) => (
                  <div key={`memo-section-${section.kp}`} className="space-y-3.5">
                    {kpSections.length > 1 && (
                      <h2
                        style={{
                          breakAfter: "avoid",
                          pageBreakAfter: "avoid",
                        }}
                        className="break-after-avoid border-b border-slate-300 pb-1.5 pt-1 text-sm font-bold text-slate-800"
                      >
                        Section {section.letter} — {section.title}
                      </h2>
                    )}
                    <ol className="space-y-4">
                      {section.items.map(({ question: q, displayNumber }) => {
                        const preparedAnswer = prepareMemoFinalAnswer(q);

                        return (
                          <li
                            key={`memo-${q.cognitive_level}-${q.seed}-${displayNumber}`}
                            className="print-question-item print-avoid-break rounded-xl border border-slate-200 p-4 space-y-2.5"
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                                {displayNumber}
                              </span>
                              <div className="min-w-0 flex-1 space-y-2">
                                <div className="text-xs text-slate-600">
                                  <RichMarkdownPrompt
                                    content={q.prompt_sa_latex}
                                    dark={false}
                                  />
                                </div>

                                {q.solution_steps_sa_latex.length > 0 && (
                                  <div className="space-y-1 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm">
                                    {q.solution_steps_sa_latex.map(
                                      (step, sIdx) => {
                                        const cleanedStep = toSaDecimalText(
                                          step.trim()
                                        );
                                        const plainStep =
                                          isPlainTextAnswer(cleanedStep);
                                        return (
                                          <div
                                            key={sIdx}
                                            className="leading-relaxed"
                                          >
                                            {plainStep ? (
                                              <span className="font-medium not-italic">
                                                {cleanedStep}
                                              </span>
                                            ) : (
                                              <SaLatexMath
                                                content={sanitizeLatexForSaMath(
                                                  wrapIfLatex(cleanedStep)
                                                )}
                                              />
                                            )}
                                          </div>
                                        );
                                      }
                                    )}
                                  </div>
                                )}

                                {preparedAnswer && (
                                  <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950 pt-0.5">
                                    <span>Final Answer:</span>
                                    {preparedAnswer.isFallbackNote ||
                                    preparedAnswer.isPlainText ? (
                                      <span className="font-semibold not-italic text-slate-950">
                                        {preparedAnswer.answerText}
                                      </span>
                                    ) : (
                                      <SaLatexMath
                                        content={sanitizeLatexForSaMath(
                                          wrapIfLatex(preparedAnswer.answerText)
                                        )}
                                      />
                                    )}
                                    {preparedAnswer.reasonText && (
                                      <span className="font-normal text-xs text-slate-700">
                                        ({preparedAnswer.reasonText})
                                      </span>
                                    )}
                                  </div>
                                )}

                                {q.solution_visual_spec && (
                                  <div
                                    data-print-avoid-break="true"
                                    className="print-avoid-break break-inside-avoid mt-2 w-full max-w-[340px] overflow-hidden rounded-xl border border-slate-200 bg-white p-2 text-slate-900"
                                  >
                                    <CartesianDiagram
                                      spec={q.solution_visual_spec}
                                      className="w-full max-w-full"
                                      theme="light"
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ol>
                  </div>
                ))}
              </div>
            </article>
          )}
        </div>
      ) : (
        /* ===================================================================
           MODE 3: BOARD PRESENTER MODE ("I Do")
           =================================================================== */
        renderBoardPresenterContent(presenterFullscreen)
      )}
    </div>
  );
};

export default PrintStudioTab;
