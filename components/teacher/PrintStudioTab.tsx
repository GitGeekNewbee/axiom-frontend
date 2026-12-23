"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  type CompiledBlueprintSummary,
  formatStrandLabel,
  groupBlueprintsByTopic,
  resolveBlueprintTerm,
  resolveBlueprintTitle,
} from "../LearnerDashboard";
import { SaLatexMath } from "../LessonPlayer";
import LessonMarkdownRenderer, {
  RichMarkdownPrompt,
  sanitizeLatexForSaMath,
} from "../notebook/LessonMarkdownRenderer";
import { GeometryDiagram } from "../geometry/GeometryDiagram";
import NotebookDiagram from "../notebook/NotebookDiagram";
import {
  type CurriculumNodePackResponse,
  fetchTeacherCurriculumNodePack,
  formatSaDateLabel,
  formatSaNumber,
  getTodaySastIso,
  type PackQuestionItem,
  toSaDecimalText,
} from "../../lib/teacherApi";

interface PrintStudioTabProps {
  blueprints: CompiledBlueprintSummary[];
  initialNodeId?: string | null;
  initialKp?: number;
  theme: WorkspaceTheme;
}

type StudioMode = "NOTES" | "WORKSHEET_MEMO" | "PRESENTER";
type PrintScope = "BOTH" | "WORKSHEET" | "MEMO";

const KP_LABELS: Record<number, string> = {
  1: "KP 1 — Foundational / Numerical",
  2: "KP 2 — Symbolic / Algebraic",
  3: "KP 3 — Signed Coefficients / Scope",
  4: "KP 4 — Multi-Step Synthesis",
};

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

function wrapIfLatex(text: string): string {
  const cleaned = toSaDecimalText(text.trim());
  if (!cleaned) return "";
  if (cleaned.includes("$")) return cleaned;

  // Plain English text without LaTeX commands or math tokens
  if (!cleaned.includes("\\") && !/[=<>^_{}\d+\-*/°]/.test(cleaned)) {
    return cleaned;
  }

  // Keep trailing same-line geometric reason outside KaTeX so spaces are preserved
  const trailingReasonMatch = cleaned.match(
    /^(.+?)\s+(\([^()\\]*[A-Za-z]{3,}[^()\\]*\))$/
  );
  if (trailingReasonMatch && !cleaned.includes("\\text")) {
    const mathPart = trailingReasonMatch[1].trim();
    const reasonPart = trailingReasonMatch[2].trim();
    if (mathPart && /[=<>^_{}\d\\°]/.test(mathPart)) {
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
    kp: number;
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
  const selectedKp =
    selectionState && selectionState.forTargetKey === initialTargetKey
      ? selectionState.kp
      : initialKp;

  const [questionCount, setQuestionCount] = useState<number>(6);
  const [seed, setSeed] = useState<number>(1);
  const [studioMode, setStudioMode] = useState<StudioMode>("WORKSHEET_MEMO");
  const [showMemoPreview, setShowMemoPreview] = useState<boolean>(true);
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
      kp: selectedKp,
    });
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  const handleKpChange = (nextKp: number) => {
    setSelectionState({
      forTargetKey: initialTargetKey,
      nodeId: selectedNodeId,
      kp: nextKp,
    });
    setPresenterQuestionIdx(0);
    setRevealedStepCount(0);
  };

  useEffect(() => {
    if (!selectedNodeId) return;
    const controller = new AbortController();
    let cancelled = false;

    const loadPack = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTeacherCurriculumNodePack({
          nodeId: selectedNodeId,
          kp: selectedKp,
          count: questionCount,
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
  }, [selectedNodeId, selectedKp, questionCount, seed]);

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
    pack?.term || (activeBlueprint ? resolveBlueprintTerm(activeBlueprint) : 0);
  const resolvedStrand = formatStrandLabel(
    pack?.macro_strand || activeBlueprint?.macro_strand,
    selectedNodeId
  );
  const resolvedCalcPolicy = formatCalculatorPolicy(
    pack?.calculator_policy || activeBlueprint?.calculator_policy
  );

  const handleRegenerateVariants = () => {
    setSeed((prev) => prev + 17);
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

  const currentPresenterQuestion: PackQuestionItem | null =
    pack?.questions[presenterQuestionIdx] ?? pack?.questions[0] ?? null;

  const effectivePresenterSource: "WORKED_EXAMPLE" | "QUESTIONS" =
    presenterSource === "WORKED_EXAMPLE" && Boolean(pack?.worked_example)
      ? "WORKED_EXAMPLE"
      : "QUESTIONS";

  const presenterSteps = useMemo(() => {
    if (effectivePresenterSource === "WORKED_EXAMPLE" && pack?.worked_example) {
      const we = pack.worked_example;
      const list = we.modelled_steps.map((s) => ({
        latex: wrapIfLatex(s.step_latex),
        explanation: s.explanation_short,
      }));
      if (we.faded_step_canonical_answer) {
        list.push({
          latex: wrapIfLatex(we.faded_step_canonical_answer),
          explanation: "Final Answer",
        });
      }
      return list;
    }
    if (!currentPresenterQuestion) return [];
    const rawSteps = currentPresenterQuestion.solution_steps_sa_latex;
    const steps = rawSteps.map((stepTex, idx) => ({
      latex: wrapIfLatex(stepTex),
      explanation: `Step ${idx + 1}`,
    }));

    const finalRaw = (
      currentPresenterQuestion.canonical_answer_sa_latex ||
      currentPresenterQuestion.correct_option_label ||
      currentPresenterQuestion.correct_option_id ||
      ""
    ).trim();
    const lastStepNorm =
      rawSteps.length > 0
        ? normaliseComparableMath(rawSteps[rawSteps.length - 1] || "")
        : "";
    const finalNorm = normaliseComparableMath(finalRaw);
    const alreadyLastStep =
      Boolean(finalNorm) &&
      Boolean(lastStepNorm) &&
      (lastStepNorm === finalNorm || lastStepNorm.endsWith(`=${finalNorm}`));

    if (finalRaw && !alreadyLastStep) {
      const optionPrefix =
        currentPresenterQuestion.correct_option_id &&
        !finalRaw
          .toLowerCase()
          .startsWith(`option ${currentPresenterQuestion.correct_option_id.toLowerCase()}`)
          ? `Option ${currentPresenterQuestion.correct_option_id}: `
          : "";
      const reasonText =
        currentPresenterQuestion.expected_reason_sa ||
        currentPresenterQuestion.expected_reason_code ||
        "";
      const reasonSuffix = reasonText ? ` (${reasonText})` : "";
      steps.push({
        latex: `${optionPrefix}${wrapIfLatex(finalRaw)}${reasonSuffix}`,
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
      return (
        <div className="my-2.5 max-w-md mx-auto bg-white rounded-xl p-2 border border-slate-200">
          <GeometryDiagram spec={q.diagram_spec} />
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
        {q.mc_options && q.mc_options.length > 0 && (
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
                Grade {pack?.grade ?? 9} · KP {selectedKp} · Seed{" "}
                {formatSaNumber(seed)}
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
                  Questions ({pack?.questions.length ?? 0})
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
                <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">
                  Question {presenterQuestionIdx + 1} of{" "}
                  {pack?.questions.length ?? 0}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={presenterQuestionIdx <= 0}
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
                    disabled={
                      !pack || presenterQuestionIdx >= pack.questions.length - 1
                    }
                    onClick={() => {
                      setPresenterQuestionIdx((i) => i + 1);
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
            <div className="max-w-xl mx-auto rounded-2xl border border-slate-200 bg-white p-4">
              <GeometryDiagram spec={activeDiagram} />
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
                    <SaLatexMath
                      content={sanitizeLatexForSaMath(step.latex)}
                    />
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
        className={`no-print rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4 min-w-0 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-end gap-3 min-w-0">
          {/* Blueprint Node Selector Grouped by CAPS Topic / Term */}
          <label className="min-w-0 flex-1 basis-[260px] block space-y-1 text-xs font-semibold">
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

          {/* KP Selector */}
          <label className="min-w-0 flex-1 basis-[210px] sm:max-w-[280px] block space-y-1 text-xs font-semibold">
            <span className={mutedText}>Knowledge Point (KP 1–4)</span>
            <select
              value={selectedKp}
              onChange={(e) => handleKpChange(Number(e.target.value))}
              className={`w-full min-w-0 truncate rounded-lg border px-2.5 py-2 text-xs font-medium focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-900"
              }`}
            >
              {[1, 2, 3, 4].map((kp) => (
                <option key={kp} value={kp}>
                  {KP_LABELS[kp]}
                </option>
              ))}
            </select>
          </label>

          {/* Question Count (1-12) */}
          <label className="w-24 shrink-0 block space-y-1 text-xs font-semibold">
            <span className={mutedText}>Count</span>
            <input
              type="number"
              min={1}
              max={12}
              value={questionCount}
              onChange={(e) => {
                const val = Math.min(12, Math.max(1, Number(e.target.value) || 1));
                setQuestionCount(val);
              }}
              className={`w-full rounded-lg border px-2.5 py-2 text-xs font-mono focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-900"
              }`}
            />
          </label>

          {/* Seed Input */}
          <label className="w-24 shrink-0 block space-y-1 text-xs font-semibold">
            <span className={mutedText}>Seed</span>
            <input
              type="number"
              min={1}
              value={seed}
              onChange={(e) => setSeed(Math.max(1, Number(e.target.value) || 1))}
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

        {/* Mode Switcher + Print Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-current/10 pt-3 min-w-0">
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
            <div className="flex flex-wrap items-center gap-2 min-w-0">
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
                disabled={!pack || pack.questions.length === 0}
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
                disabled={!pack || pack.questions.length === 0}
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
                disabled={!pack || pack.questions.length === 0}
                onClick={() => triggerScopedPrint("BOTH")}
                className="whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:opacity-40"
              >
                Print Both
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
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
            }print-sheet mx-auto max-w-4xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 text-slate-950 shadow-xs space-y-6`}
          >
            <header className="border-b-2 border-slate-900 pb-4 space-y-3">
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
                  {KP_LABELS[pack.kp] || `KP ${pack.kp}`} · Show all working
                  clearly with one equals sign per line. Use decimal commas
                  (e.g. 3,5) and state geometric reasons on the same line where
                  applicable.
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

            {pack.questions.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                No worksheet questions generated for this topic and KP.
              </p>
            ) : (
              <ol className="space-y-6">
                {pack.questions.map((q, idx) => (
                  <li
                    key={`ws-${q.seed}-${idx}`}
                    className="print-question-item print-avoid-break rounded-xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-slate-400 text-xs font-bold text-slate-900">
                        {idx + 1}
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

                    {/* Bookwork space */}
                    {!q.statement_reason_spec && (
                      <div className="pl-8 pt-2 space-y-4" aria-hidden="true">
                        <div className="border-b border-dashed border-slate-300 h-5" />
                        <div className="border-b border-dashed border-slate-300 h-5" />
                        {!(q.mc_options && q.mc_options.length > 0) && (
                          <div className="border-b border-dashed border-slate-300 h-5" />
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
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
                    Grade {pack.grade} · KP {pack.kp} · Seed{" "}
                    {formatSaNumber(pack.seed)}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-950">
                  Memorandum: {resolvedTitle}
                </h1>
                <p className="text-xs text-slate-600">
                  For teacher use only. Steps follow South African CAPS
                  formatting (single equals sign per line, decimal commas, and
                  same-line geometric reasons).
                </p>
              </header>

              <ol className="space-y-4">
                {pack.questions.map((q, idx) => {
                  const reasonDisplay =
                    q.expected_reason_sa || q.expected_reason_code || null;
                  const finalAnswerDisplay =
                    q.canonical_answer_sa_latex ||
                    q.correct_option_label ||
                    q.correct_option_id ||
                    null;

                  return (
                    <li
                      key={`memo-${q.seed}-${idx}`}
                      className="print-question-item print-avoid-break rounded-xl border border-slate-200 p-4 space-y-2.5"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white">
                          {idx + 1}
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
                              {q.solution_steps_sa_latex.map((step, sIdx) => (
                                <div key={sIdx} className="leading-relaxed">
                                  <SaLatexMath
                                    content={sanitizeLatexForSaMath(
                                      wrapIfLatex(step)
                                    )}
                                  />
                                </div>
                              ))}
                            </div>
                          )}

                          {finalAnswerDisplay && (
                            <div className="flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950 pt-0.5">
                              <span>Final Answer:</span>
                              {q.correct_option_id && (
                                <span className="rounded bg-slate-100 border border-slate-300 px-1.5 py-0.5 text-xs font-bold">
                                  Option {q.correct_option_id}
                                </span>
                              )}
                              <SaLatexMath
                                content={sanitizeLatexForSaMath(
                                  wrapIfLatex(finalAnswerDisplay)
                                )}
                              />
                              {reasonDisplay && (
                                <span className="font-normal text-xs text-slate-700">
                                  ({reasonDisplay})
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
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
