"use client";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import TeachersNotebook from "./notebook/TeachersNotebook";
import {
  RichMarkdownPrompt,
  sanitizeLatexForSaMath,
} from "./notebook/LessonMarkdownRenderer";
import { EalPrompt } from "./notebook/EalToken";
import type { WorkspaceTheme } from "./notebook/theme";
import { getApiBaseUrl } from "../lib/api";
import { getAuthHeaders, handleUnauthorizedResponse } from "../lib/auth";
import {
  DEFAULT_SLIP_RETRY_BANNER,
  normalisePracticeSubmitResponse,
  submitPracticeRetryChoice,
  submitSketchSelfCheck,
  type CanonicalSketchAnchor,
  type PracticeRetryChoiceRequest,
  type PracticeRetryChoiceResponse,
  type PracticeRetryMode,
  type PracticeSubmitRequest,
  type SketchAnchorAnswer,
  type SketchAnchorResult,
  type SketchPromptPayload,
  type SketchSelfCheckItem,
  type SketchSelfCheckResponse,
} from "../lib/practiceApi";
import { fetchTeacherGodModeAnswer } from "../lib/teacherApi";
import { formatCapsStrandLabel } from "../lib/capsStrand";
import type { CartesianDiagramSpec } from "../lib/cartesianSpec";

export type {
  PracticeRetryChoiceRequest,
  PracticeRetryChoiceResponse,
  PracticeRetryMode,
  PracticeSubmitRequest,
};
import type { AnyDiagramSpec } from "../lib/geometryTypes";
import { GeometryDiagram } from "./geometry/GeometryDiagram";
import SketchGateCard, {
  buildInitialSketchAnchorValues,
  type SketchAnchorValueMap,
} from "./sketch/SketchGateCard";
import StatementReasonPicker, {
  buildFallbackRetryWorkingPrompt,
  buildInitialRetryWorkingSteps,
  buildInitialStatementReasonValues,
  parseCanonicalStatementReasonAnswer,
  serializeRetryWorkingSteps,
  serializeStatementReasonValues,
  type RetryWorkingStepItem,
  type StatementReasonValueMap,
} from "./geometry/StatementReasonPicker";
import {
  STAGE_LABELS,
  type EalTokenDef,
  type NotebookPhase,
  type NotebookStep,
  toNotebookExample,
} from "./notebook/types";

// ---------------------------------------------------------------------------
// TypeScript Contracts (Mirroring FastAPI Pydantic Schemas)
// ---------------------------------------------------------------------------

export interface WorkedExampleStep {
  step_latex: string;
  explanation_short: string;
  active_highlight_ids?: string[] | null;
}

export interface InteractiveWorkedExample {
  rule_summary_sa_latex: string;
  example_prompt_sa_latex: string;
  modelled_steps: WorkedExampleStep[];
  faded_step_prompt_latex: string;
  faded_step_canonical_answer: string;
  faded_step_choices?: string[] | null;
  faded_step_input_type?: "numeric" | "coordinate" | "equation" | "mcq" | null;
  faded_step_options?: MultipleChoiceOption[] | null;
  /** Optional rich notebook metadata (falls back to modelled_steps). */
  notebook_title?: string | null;
  notebook_steps?: NotebookStep[] | null;
  diagram_spec?: AnyDiagramSpec | null;
}

export interface MultipleChoiceOption {
  option_id: string;
  label_sa_latex: string;
}

export interface EuclideanProofLinePrompt {
  line_number: number;
  statement_template_latex: string;
  allowed_reason_bank: string[];
}

export interface CartesianGraphPayload {
  visual_type: "CARTESIAN_GRAPH";
  x_domain: [number, number];
  y_range: [number, number];
  functions_latex: string[];
  labelled_points_sa: string[];
}

export interface EuclideanSVGPayload {
  visual_type: "EUCLIDEAN_SVG";
  diagram_type: string;
  vertices: Record<string, [number, number]>;
  segments: [string, string][];
  angle_labels_sa: Record<string, string>;
  given_facts_sa: string[];
}

export interface StatisticsChartPayload {
  visual_type: "STATISTICS_CHART";
  chart_kind: "BAR" | "HISTOGRAM" | "PIE" | "SCATTER" | "BOX_AND_WHISKER";
  categories: string[];
  values_sa: string[];
}

export type VisualPayload =
  | CartesianGraphPayload
  | EuclideanSVGPayload
  | StatisticsChartPayload;

export interface StatementReasonRowPrompt {
  row_id: string;
  part?: number;
  statement_prefix_latex?: string;
  statement_placeholder?: string;
  statement_input_type?: "math_input" | "fixed_statement" | "select_statement";
  statement_options?: string[] | null;
  require_reason?: boolean;
  unit_suffix?: string | null;
}

export interface StatementReasonSpec {
  mode?: "single_step_reason" | "multi_step_reason" | "two_part_proof";
  proof_header_latex?: string | null;
  reason_bank: string[];
  rows: StatementReasonRowPrompt[];
}

export type UiInputType =
  | "math_input"
  | "multi_select_chips"
  | "two_box_bounds"
  | "single_select_mcq"
  | "multi_part_inputs"
  | "multi_line_steps"
  | "statement_reason_picker"
  | "sketch_with_self_check";

export interface GeneratedProblemBundle {
  problem_instance_id?: string | null;
  node_id: string;
  node_uuid?: string | null;
  macro_strand?: string | null;
  strand?: string | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  cognitive_level: number;
  fsm_state?: string;
  prompt_sa_latex: string;
  response_type?: string | null;
  sketch_prompt?: SketchPromptPayload | null;
  solution_visual_spec?: CartesianDiagramSpec | null;
  required_ast_form?: string;
  expected_arity?: number;
  expect_integer?: boolean;
  visual_payload?: VisualPayload | null;
  diagram_spec?: AnyDiagramSpec | null;
  statement_reason_spec?: StatementReasonSpec | null;
  proof_line_prompt?: EuclideanProofLinePrompt | null;
  mc_options?: MultipleChoiceOption[] | null;
  worked_example?: InteractiveWorkedExample | null;
  /** Same concept & KP, different numbers (backend seed + 500). */
  twin_example?: InteractiveWorkedExample | null;
  eal_tokens?: EalTokenDef[] | null;
  /** Wave 1+ compiled blueprint metadata (additive, optional). */
  lesson_markdown?: string | null;
  ui_input_type?: UiInputType | string | null;
  grading_mode?: string | null;
  working_mode?: string | null;
  calculator_policy?: "allowed" | "forbidden" | string | null;
  mastery_streak_required?: number | null;
  streak_reset_policy?: "hard_reset" | "soft_decrement" | string | null;
  task_id?: string | null;
  sub_variant?: string | null;
  part_grading_modes?: string[] | null;
  part_labels?: string[] | null;
  variable_ledger?: string[] | null;
  solution_steps_sa_latex?: string[] | null;
  allow_direct_final_answer?: boolean;
  task_type?: "LESSON" | "REVIEW" | "REMEDIATION" | string;
  is_spaced_repetition_review?: boolean;
  /** Class-Level Teacher Unlock metadata from GET /v1/practice/next. */
  teacher_unlocked?: boolean;
  has_incomplete_prerequisites?: boolean;
  incomplete_prerequisite_ids?: string[];
  /** Capped 1-Slip Retry Fork metadata when resuming an active session. */
  retry_fork_active?: boolean;
  slip_retry_available?: boolean;
  used_slip_retry?: boolean;
  slip_retry_banner?: string | null;
}

export interface LineDiagnosticResponse {
  line_index: number;
  step_number: number;
  submitted_line: string;
  status: "correct" | "incorrect" | "carry_through" | "incomplete" | string;
  feedback_sa_latex: string;
  error_category?: string | null;
}

export type EvaluationStatus = "CORRECT" | "INCORRECT" | "FORMAT_INTERCEPT";

export type FSMState =
  | "S0_ACTIVE"
  | "S1_SOCRATIC_RETRY"
  | "S2_SOCRATIC_GUIDED"
  | "S3_TRANSFER_PROBLEM"
  | "S4_DOWNGRADE_L1"
  | "S5_PREREQ_REGRESS"
  | "COMPLETED";

export interface RetryWorkingStepPrompt {
  row_id: string;
  step_index: number;
  label: string;
  statement_prefix_latex?: string;
  statement_placeholder?: string;
  require_equation?: boolean;
  require_reason?: boolean;
  unit_suffix?: string | null;
}

export interface RetryWorkingPrompt {
  mode?: string;
  steps?: RetryWorkingStepPrompt[];
  reason_bank?: string[] | null;
  min_rows?: number;
  prompt_hint?: string;
}

export interface PracticeSubmitResponse {
  event_id: string;
  evaluation_status: EvaluationStatus;
  is_correct?: boolean;
  fsm_state: FSMState;
  feedback_sa_latex: string;
  socratic_prompt?: string | null;
  next_problem?: GeneratedProblemBundle | null;
  xp_delta: number;
  total_xp: number;
  counted_for_mastery?: boolean;
  sub_step_verified?: boolean;
  node_mastered?: boolean;
  trap_diagnostic_triggered?: boolean;
  solution_steps_sa_latex?: string[] | null;
  retry_working_prompt?: RetryWorkingPrompt | null;
  line_diagnostics?: LineDiagnosticResponse[] | null;
  error_category?: string | null;
  diagnostic_code?:
    | "MISSING_DEGREE_SYMBOL"
    | "WORKING_STEPS_REQUIRED"
    | string
    | null;
  retry_fork_active: boolean;
  slip_retry_available: boolean;
  used_slip_retry: boolean;
  slip_retry_banner: string | null;
  /** Wave 6 Option B Pen-and-Paper Sketching fields. */
  awaiting_self_check?: boolean;
  reveal_sketch?: boolean;
  solution_visual_spec?: CartesianDiagramSpec | null;
  self_check_items?: SketchSelfCheckItem[];
  anchor_results?: SketchAnchorResult[];
  sub_variant?: string | null;
}

export type LessonStage =
  | "STAGE_1_RULE_AND_MODEL"
  | "STAGE_2_FADED_STEP"
  | "STAGE_3_PRACTICE";

type StageMode = "lesson" | "practice";

// ---------------------------------------------------------------------------
// Formatting Helpers (Title Case Only — Never Forced All-Caps)
// ---------------------------------------------------------------------------

function formatMacroStrand(raw?: string | null, nodeId?: string): string {
  return formatCapsStrandLabel(raw, nodeId, 9);
}

function isDesktopFinePointer(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: fine)").matches
  );
}

function focusDesktopOnly(
  el: HTMLElement | null | undefined,
  preventScroll: boolean = false
): void {
  if (!el || !isDesktopFinePointer()) return;
  el.focus(preventScroll ? { preventScroll: true } : undefined);
}

function formatFsmState(fsm: FSMState | string): string {
  const map: Record<string, string> = {
    S0_ACTIVE: "Active Practice",
    S1_SOCRATIC_RETRY: "Guided Retry — Step 1",
    S2_SOCRATIC_GUIDED: "Guided Breakdown — Step 2",
    S3_TRANSFER_PROBLEM: "Transfer Verification",
    S4_DOWNGRADE_L1: "Foundational Builder",
    S5_PREREQ_REGRESS: "Step-by-Step Foundation Builder",
    COMPLETED: "Completed",
  };
  return map[fsm] || "Guided Practice";
}

function wrapDollar(tex: string): string {
  if (!tex) return "";
  return tex.includes("$") ? tex : `$${tex}$`;
}

const KP_TITLES: Record<number, string> = {
  1: "Foundational",
  2: "Standard",
  3: "Extended",
  4: "Synthesis",
};

// ---------------------------------------------------------------------------
// Student Keyboard Input -> Textbook KaTeX Live Preview Converter
// ---------------------------------------------------------------------------

function findMatchingCloseParen(str: string, openIdx: number): number {
  if (str[openIdx] !== "(") return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === "(") depth++;
    else if (str[i] === ")") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingOpenParen(str: string, closeIdx: number): number {
  if (str[closeIdx] !== ")") return -1;
  let depth = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (str[i] === ")") depth++;
    else if (str[i] === "(") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingCloseBrace(str: string, openIdx: number): number {
  if (str[openIdx] !== "{") return -1;
  let depth = 0;
  for (let i = openIdx; i < str.length; i++) {
    if (str[i] === "{") depth++;
    else if (str[i] === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingOpenBrace(str: string, closeIdx: number): number {
  if (str[closeIdx] !== "}") return -1;
  let depth = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (str[i] === "}") depth++;
    else if (str[i] === "{") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findMatchingOpenBracket(str: string, closeIdx: number): number {
  if (str[closeIdx] !== "]") return -1;
  let depth = 0;
  for (let i = closeIdx; i >= 0; i--) {
    if (str[i] === "]") depth++;
    else if (str[i] === "[") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function hasMatchingOuterParens(str: string): boolean {
  if (!str.startsWith("(") || !str.endsWith(")")) return false;
  return findMatchingCloseParen(str, 0) === str.length - 1;
}

function hasTopLevelAddSub(str: string): boolean {
  let depth = 0;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "{" || ch === "[") depth++;
    else if (ch === ")" || ch === "}" || ch === "]") {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && i > 0 && (ch === "+" || ch === "-")) {
      return true;
    }
  }
  return false;
}

function hasTopLevelAddSubBeforeSlash(str: string, slashIdx: number): boolean {
  let depth = 0;
  for (let i = 0; i < slashIdx; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "{" || ch === "[") depth++;
    else if (ch === ")" || ch === "}" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === "+" || (ch === "-" && i > 0))) {
      return true;
    }
  }
  return false;
}

function hasTopLevelBinaryOpAfterSlash(str: string, slashIdx: number): boolean {
  let depth = 0;
  const after = str.slice(slashIdx + 1).trim();
  // Detect adjacent top-level bracket groups not wrapped in outer parens,
  // e.g. "(5x + 1)/(x + 2)(x - 1)" so Live Math Preview shows only (x + 2)
  // in the denominator unless the learner wraps ((x + 2)(x - 1)).
  if (after.startsWith("(")) {
    const closeIdx = findMatchingCloseParen(after, 0);
    if (closeIdx !== -1 && closeIdx < after.length - 1) {
      let rest = after.slice(closeIdx + 1).trim();
      if (rest.startsWith("^{")) {
        const expClose = findMatchingCloseBrace(rest, 1);
        if (expClose !== -1) {
          rest = rest.slice(expClose + 1).trim();
        }
      }
      if (rest.length > 0) {
        return true;
      }
    }
  }

  for (let i = slashIdx + 1; i < str.length; i++) {
    const ch = str[i];
    if (ch === "(" || ch === "{" || ch === "[") depth++;
    else if (ch === ")" || ch === "}" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0) {
      if (
        ch === "+" ||
        ch === "*" ||
        (ch === "-" &&
          i > slashIdx + 1 &&
          !/^\s*$/.test(str.slice(slashIdx + 1, i)))
      ) {
        return true;
      }
      if (
        ch === "\\" &&
        /^\\(?:times|div|cdot)\b/.test(str.slice(i))
      ) {
        return true;
      }
    }
  }
  return false;
}

function convertBalancedInlineFractions(expr: string, depth: number = 0): string {
  if (depth > 8 || !expr.includes("/")) return expr;
  let cur = expr;
  let searchFrom = 0;
  let iter = 0;

  while (iter < 24) {
    iter++;
    const slashIdx = cur.indexOf("/", searchFrom);
    if (slashIdx === -1) break;

    // 1. Parse denominator operand to the right of '/'
    let denStart = slashIdx + 1;
    while (denStart < cur.length && /\s/.test(cur[denStart])) denStart++;
    if (denStart >= cur.length) {
      searchFrom = slashIdx + 1;
      continue;
    }

    let denEnd = -1;
    let denContent = "";

    if (cur[denStart] === "(") {
      const closeIdx = findMatchingCloseParen(cur, denStart);
      if (closeIdx === -1) {
        searchFrom = slashIdx + 1;
        continue;
      }
      if (cur.startsWith("^{", closeIdx + 1)) {
        const expClose = findMatchingCloseBrace(cur, closeIdx + 2);
        if (expClose !== -1) {
          denEnd = expClose + 1;
          denContent = cur.slice(denStart, denEnd).trim();
        }
      }
      if (denEnd === -1) {
        denEnd = closeIdx + 1;
        denContent = cur.slice(denStart + 1, closeIdx).trim();
      }
    } else if (cur.startsWith("\\sqrt", denStart)) {
      const m = cur
        .slice(denStart)
        .match(/^\\sqrt(?:\[\d+\])?\{[^{}]+\}(?:\^\{[^}]+\})?/);
      if (!m) {
        searchFrom = slashIdx + 1;
        continue;
      }
      denEnd = denStart + m[0].length;
      denContent = m[0];
    } else {
      const m = cur
        .slice(denStart)
        .match(/^(\d+(?:,\d+)?(?:\^\{[^}]+\})?|(?:[a-zA-Z](?:\^\{[^}]+\})?)+)/);
      if (!m) {
        searchFrom = slashIdx + 1;
        continue;
      }
      denEnd = denStart + m[0].length;
      denContent = m[0];
    }

    // 2. Parse numerator operand to the left of '/'
    let numEnd = slashIdx;
    while (numEnd > 0 && /\s/.test(cur[numEnd - 1])) numEnd--;
    let pos = numEnd - 1;

    while (pos >= 0) {
      const ch = cur[pos];
      if (ch === ")") {
        const openIdx = findMatchingOpenParen(cur, pos);
        if (openIdx === -1) break;
        pos = openIdx - 1;
        continue;
      }
      if (ch === "]") {
        const openIdx = findMatchingOpenBracket(cur, pos);
        if (openIdx === -1) break;
        pos = openIdx - 1;
        continue;
      }
      if (ch === "}") {
        const openBrace = findMatchingOpenBrace(cur, pos);
        if (openBrace === -1) break;
        if (
          openBrace > 0 &&
          (cur[openBrace - 1] === "^" || cur[openBrace - 1] === "_")
        ) {
          pos = openBrace - 2;
          continue;
        }
        // Check for \sqrt{...} or \sqrt[n]{...}
        const beforeBrace = cur.slice(0, openBrace);
        const sqrtMatch = beforeBrace.match(/\\sqrt(?:\[\d+\])?$/);
        if (sqrtMatch) {
          pos = openBrace - sqrtMatch[0].length - 1;
          continue;
        }
        // Check for \dfrac{...}{...}
        const dfracPrevClose = openBrace - 1;
        if (dfracPrevClose >= 0 && cur[dfracPrevClose] === "}") {
          const prevOpen = findMatchingOpenBrace(cur, dfracPrevClose);
          if (
            prevOpen !== -1 &&
            /\\d?frac$/.test(cur.slice(0, prevOpen))
          ) {
            const fracMatch = cur.slice(0, prevOpen).match(/\\d?frac$/)!;
            pos = prevOpen - fracMatch[0].length - 1;
            continue;
          }
        }
        break;
      }
      if (/[a-zA-Z0-9,]/.test(ch)) {
        // Check if this letter sequence is a LaTeX operator command (e.g. \times, \div, \cdot)
        let wordStart = pos;
        while (wordStart > 0 && /[a-zA-Z]/.test(cur[wordStart - 1])) {
          wordStart--;
        }
        if (wordStart > 0 && cur[wordStart - 1] === "\\") {
          const cmd = cur.slice(wordStart - 1, pos + 1);
          if (cmd === "\\pi") {
            pos = wordStart - 2;
            continue;
          }
          break;
        }
        pos--;
        continue;
      }
      break;
    }

    const numStart = pos + 1;
    let numContent = cur.slice(numStart, numEnd).trim();
    if (!numContent) {
      searchFrom = slashIdx + 1;
      continue;
    }
    let leadingMinus = false;
    if (hasMatchingOuterParens(numContent)) {
      numContent = numContent.slice(1, -1).trim();
    }
    if (
      numContent.startsWith("-") &&
      (hasMatchingOuterParens(numContent.slice(1).trim()) ||
        !hasTopLevelAddSub(numContent))
    ) {
      leadingMinus = true;
      numContent = numContent.slice(1).trim();
      if (hasMatchingOuterParens(numContent)) {
        numContent = numContent.slice(1, -1).trim();
      }
    }

    const convNum = numContent.includes("/")
      ? convertBalancedInlineFractions(numContent, depth + 1)
      : numContent;
    const convDen = denContent.includes("/")
      ? convertBalancedInlineFractions(denContent, depth + 1)
      : denContent;

    const replacement = `${leadingMinus ? "-" : ""}\\dfrac{${convNum}}{${convDen || "\\square"}}`;
    cur = cur.slice(0, numStart) + replacement + cur.slice(denEnd);
    searchFrom = numStart + replacement.length;
  }

  return cur;
}

function formatSaDecimalInput(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\*\*/g, "^")
    .replace(/\{,\}/g, ",")
    .replace(/(\d)\.(?=\d)/g, "$1,");
}

function convertDegreeSymbolsToLatex(input: string): string {
  if (!input) return "";
  let out = input
    .replace(/\\degree\b/g, "°")
    .replace(/\^\s*\{\s*\\circ\s*\}/g, "°")
    .replace(/\^\s*\\circ\b/g, "°");
  out = out.replace(/°/g, (_match, offset: number, full: string) => {
    const prev = offset > 0 ? full[offset - 1] : "";
    if (!prev || /[\s=<>+\-*/(\[,;°^_{}]/.test(prev)) {
      return "{}^{\\circ}";
    }
    return "^{\\circ}";
  });
  return out;
}

function convertExpressionToLatex(seg: string): string {
  let s = seg.trim();
  if (!s) return "";

  s = s.replace(/\*\*/g, "^");
  // Support ± / +- shorthand for domain restrictions (e.g. x != +-3, x != ±2)
  s = s.replace(/±/g, "\\pm ");
  s = s.replace(/(^|\s)\+\-(?=\s*[a-zA-Z0-9])/g, "$1\\pm ");
  // Support Euclidean geometry symbols inside math preview without mutating raw state
  s = s.replace(/∠/g, "\\angle ");
  s = s.replace(/△|∆/g, "\\triangle ");
  s = s.replace(/⊥/g, "\\perp ");
  s = s.replace(/∥/g, "\\parallel ");
  s = s.replace(/≡/g, "\\equiv ");
  // Normalize numeric decimals (e.g. 6.9 -> 6,9) so Live Math Preview always renders SA decimal commas.
  s = s.replace(/(\d)\.(?=\d)/g, "$1,");
  s = s.replace(/(\d)\s+(?=\d{3}(?:\b|\D))/g, "$1\\,");

  // Support scientific notation shorthand: 4,5 * 10^5, 4,5 x 10^5, 4,5 × 10^-3
  s = s.replace(/(?:\*|×)\s*10\s*\^/g, " \\times 10^");
  s = s.replace(/(\d)\s*[xX]\s*(?=10\s*\^)/g, "$1 \\times ");
  s = s.replace(/(\d)\s*\*\s*(\d)/g, "$1 \\times $2");
  s = s.replace(/×/g, " \\times ");
  s = s.replace(/÷/g, " \\div ");

  // Support nth roots like sqrt[3](x^6) and square roots sqrt(...)
  let guard = 0;
  while (/sqrt\s*\[(\d+)\]\s*\(([^()]*)\)/i.test(s) && guard < 10) {
    s = s.replace(/sqrt\s*\[(\d+)\]\s*\(([^()]*)\)/gi, "\\sqrt[$1]{$2}");
    guard++;
  }
  guard = 0;
  while (/sqrt\s*\(([^()]*)\)/i.test(s) && guard < 10) {
    s = s.replace(/sqrt\s*\(([^()]*)\)/gi, "\\sqrt{$1}");
    guard++;
  }
  s = s.replace(/sqrt\s*(-?\d+(?:,\d+)?|[a-zA-Z])/gi, "\\sqrt{$1}");

  s = s.replace(/\^\s*\(([^()]+)\)/g, "^{$1}");
  s = s.replace(/\^\s*(-?\d+(?:,\d+)?|[a-zA-Z])/g, "^{$1}");
  s = s.replace(/\^\s*$/g, "^{\\square}");

  // Convert every ° / \degree / ^\circ on any term to KaTeX-safe ^{\circ}
  // before inline fraction parsing so expressions like 2x + 20° = 60°,
  // 3(2x + 20°) = 180°, x + 48° + 66° = 180°, and 180°/3 render accurately.
  s = convertDegreeSymbolsToLatex(s);

  // Support multi-character subscripts like T_n, T_10, T_(n+1)
  s = s.replace(/_\s*\(([^()]+)\)/g, "_{$1}");
  s = s.replace(/_\s*(-?\d+|[a-zA-Z])/g, "_{$1}");

  const slashIdx = s.indexOf("/");
  if (
    slashIdx > 0 &&
    s.indexOf("/", slashIdx + 1) === -1 &&
    !hasTopLevelAddSubBeforeSlash(s, slashIdx) &&
    !hasTopLevelBinaryOpAfterSlash(s, slashIdx)
  ) {
    let num = s.slice(0, slashIdx).trim();
    let den = s.slice(slashIdx + 1).trim();
    let leadingMinus = false;
    if (hasMatchingOuterParens(num)) {
      num = num.slice(1, -1).trim();
    }
    if (
      num.startsWith("-") &&
      (hasMatchingOuterParens(num.slice(1).trim()) || !hasTopLevelAddSub(num))
    ) {
      leadingMinus = true;
      num = num.slice(1).trim();
    }
    if (hasMatchingOuterParens(num)) {
      num = num.slice(1, -1).trim();
    }
    if (hasMatchingOuterParens(den)) {
      den = den.slice(1, -1).trim();
    }
    if (num) {
      s = `${leadingMinus ? "-" : ""}\\dfrac{${num}}{${den || "\\square"}}`;
    }
  } else if (slashIdx > 0) {
    // Balanced-parenthesis inline & multi-fraction converter supporting nested
    // rational expressions such as ((x + 2)(x - 2))/(x + 2) * 3/(x - 2),
    // (2(x - 2))/((x + 1)(x - 2)) + (3(x + 1))/((x + 1)(x - 2)), and 1/2x - 4.
    s = convertBalancedInlineFractions(s);
  }

  // Normalize any explicit LaTeX negative monomial fraction `\frac{-5}{2}` -> `-\dfrac{5}{2}`
  s = s.replace(/\\d?frac\{\s*-([^{}+-]+)\s*\}\{/g, "-\\dfrac{$1}{");

  s = s.replace(/\*/g, " \\cdot ");
  s = s.replace(/\bpi\b/g, "\\pi");
  s = s.replace(/(\d),(?=\d)/g, "$1{,}");

  return s;
}

const RELATION_OPERATOR_SPLIT_RE =
  /(!=|≠|\\neq|\\ne(?![a-zA-Z])|<=|>=|≤|≥|\\leq|\\geq|\\le(?![a-zA-Z])|\\ge(?![a-zA-Z])|[=<>])/;

function formatRelationOperatorLatex(op: string): string {
  switch (op) {
    case "!=":
    case "≠":
    case "\\ne":
    case "\\neq":
      return "\\neq";
    case "<=":
    case "≤":
    case "\\le":
    case "\\leq":
      return "\\le";
    case ">=":
    case "≥":
    case "\\ge":
    case "\\geq":
      return "\\ge";
    case "<":
      return "<";
    case ">":
      return ">";
    case "=":
    default:
      return "=";
  }
}

function convertSingleSegmentToLatex(seg: string): string {
  let s = seg.trim();
  if (!s) return "";

  let prefix = "";
  const thereforeMatch = s.match(/^(?:∴|\\therefore\b|therefore\b)\s*/i);
  if (thereforeMatch) {
    prefix = "\\therefore\\; ";
    s = s.slice(thereforeMatch[0].length).trim();
    if (!s) return "\\therefore";
  }

  // Split same-line SA quadratic or compound restriction clauses joined by "or" / "and"
  // e.g. "2x + 1 = 0 or x - 3 = 0", "∴ x = -1/2 or x = 3", "x ≠ 2 and x ≠ -3"
  const logicalSplit = s.split(
    /(?:\s*\\text\{\s*(or|and)\s*\}\s*|\s+\b(or|and)\b\s+)/i
  );
  if (logicalSplit.length > 1) {
    const renderedParts: string[] = [];
    for (let i = 0; i < logicalSplit.length; i += 3) {
      const clause = (logicalSplit[i] || "").trim();
      if (clause) {
        renderedParts.push(convertSingleSegmentToLatex(clause));
      }
      const conj = (logicalSplit[i + 1] || logicalSplit[i + 2] || "").toLowerCase();
      if (conj) {
        renderedParts.push(`\\;\\text{${conj}}\\;`);
      }
    }
    return `${prefix}${renderedParts.join(" ").trim()}`;
  }

  // Split equations and inequalities on relation operators (=, !=, ≠, <=, >=, ≤, ≥, <, >)
  // so each operand converts cleanly (e.g. 3^x = 1/3^2, 9<sqrt(98)<10, x<=5, x>=3/2, x≠2)
  // without swallowing relation symbols into fractions.
  const parts = s.split(RELATION_OPERATOR_SPLIT_RE);
  if (parts.length > 1) {
    return (
      prefix +
      parts
        .map((part, idx) =>
          idx % 2 === 1
            ? formatRelationOperatorLatex(part)
            : convertExpressionToLatex(part)
        )
        .filter((piece) => piece.length > 0)
        .join(" ")
    );
  }
  return prefix + convertExpressionToLatex(s);
}

export function rawInputToPreviewLatex(raw: string): string {
  const trimmed = raw.trim().replace(/^\$+|\$+$/g, "");
  if (!trimmed) return "";

  if (trimmed.includes("\n")) {
    return trimmed
      .split(/\r?\n/)
      .map((line) => convertSingleSegmentToLatex(line))
      .filter(Boolean)
      .join(" \\\\ ");
  }

  const parts = trimmed.split(";");
  return parts
    .map((p) => convertSingleSegmentToLatex(p))
    .filter(Boolean)
    .join(" \\; ; \\; ");
}

function escapeLatexTextContent(raw: string): string {
  return raw
    .replace(/\\/g, "\\textbackslash ")
    .replace(/([#%&_{}])/g, "\\$1");
}

function buildDynamicFadedPromptLatex(
  templateLatex: string,
  studentInput: string,
  fadedStatus: "IDLE" | "CORRECT" | "INCORRECT",
  canonicalAnswer: string,
  isChoiceSelection: boolean = false
): string {
  let effectiveRaw = (
    fadedStatus === "CORRECT" ? studentInput || canonicalAnswer : studentInput
  ).trim();
  if (!effectiveRaw) {
    return templateLatex;
  }

  const colorHex = fadedStatus === "CORRECT" ? "#047857" : "#4f46e5";

  if (isChoiceSelection) {
    let previewTex: string;
    if (/^\$[^$]+\$$/.test(effectiveRaw)) {
      previewTex = effectiveRaw.slice(1, -1).trim();
    } else if (effectiveRaw.includes("$")) {
      previewTex = effectiveRaw
        .split(/(\$[^$]+\$)/g)
        .filter((seg) => seg.length > 0)
        .map((seg) =>
          seg.startsWith("$") && seg.endsWith("$") && seg.length > 2
            ? seg.slice(1, -1).trim()
            : `\\textbf{${escapeLatexTextContent(seg)}}`
        )
        .join("");
    } else if (/\\[a-zA-Z]+/.test(effectiveRaw)) {
      previewTex = effectiveRaw;
    } else {
      previewTex = `\\textbf{${escapeLatexTextContent(effectiveRaw)}}`;
    }
    if (!previewTex) {
      return templateLatex;
    }
    return templateLatex.replace(
      /\\square/g,
      `\\textcolor{${colorHex}}{${previewTex}}`
    );
  }
  const squareMatches = templateLatex.match(/\\square/g) || [];
  const stripVarAssign = (raw: string) => {
    const cleaned = raw
      .trim()
      .replace(/^\$+|\$+$/g, "")
      .replace(/^(?:∴|\\therefore|therefore)\s*/i, "")
      .trim();
    const leadMatch = cleaned.match(/^[a-zA-Z]\s*=\s*(.+)$/);
    if (leadMatch) return leadMatch[1].trim();
    const trailMatch = cleaned.match(/^(.+?)\s*=\s*[a-zA-Z]$/);
    if (trailMatch) return trailMatch[1].trim();
    return cleaned;
  };

  // Multi-box templates (e.g. `$\therefore x = \square \text{ or } x = \square$`)
  if (squareMatches.length > 1) {
    const cleaned = effectiveRaw
      .replace(/^\$+|\$+$/g, "")
      .replace(/^(?:∴|\\therefore|therefore)\s*/i, "")
      .trim();
    const orParts = cleaned
      .split(/\s*(?:\\text\{\s*or\s*\}|\bor\b)\s*/i)
      .map((p) => p.trim())
      .filter(Boolean);
    const parts =
      orParts.length >= 2
        ? orParts
        : cleaned.includes(";")
        ? cleaned
            .split(";")
            .map((p) => p.trim())
            .filter(Boolean)
        : [cleaned];
    const hasVarEqBeforeSquare = /[a-zA-Z]\s*=\s*\\square/.test(templateLatex);
    let idx = 0;
    return templateLatex.replace(/\\square/g, () => {
      const part = parts[idx] ?? "";
      idx++;
      if (!part) return "\\square";
      const normalized = hasVarEqBeforeSquare ? stripVarAssign(part) : part;
      const tex = isPlainProseToken(normalized)
        ? `\\text{${normalized}}`
        : rawInputToPreviewLatex(normalized);
      return tex ? `\\textcolor{${colorHex}}{\\mathbf{${tex}}}` : "\\square";
    });
  }

  if (/\\therefore|∴/.test(templateLatex)) {
    effectiveRaw = effectiveRaw
      .replace(/^(?:∴|\\therefore|therefore)\s*/i, "")
      .trim();
  }

  // Avoid duplicate "x = x = 4" preview when template already has "x = \square"
  if (/[a-zA-Z]\s*=\s*\\square/.test(templateLatex)) {
    const orParts = effectiveRaw.split(/\s*(?:\\text\{\s*or\s*\}|\bor\b)\s*/i);
    if (orParts.length >= 2) {
      const firstRoot = stripVarAssign(orParts[0]);
      const rest = orParts
        .slice(1)
        .map((p) => p.trim())
        .join(" or ");
      effectiveRaw = `${firstRoot} or ${rest}`;
    } else {
      effectiveRaw = stripVarAssign(effectiveRaw);
    }
  }

  const previewTex = isPlainProseToken(effectiveRaw)
    ? `\\text{${effectiveRaw}}`
    : rawInputToPreviewLatex(effectiveRaw);

  if (!previewTex) {
    return templateLatex;
  }

  return templateLatex.replace(
    /\\square/g,
    `\\textcolor{${colorHex}}{\\mathbf{${previewTex}}}`
  );
}

// ---------------------------------------------------------------------------
// South African Inline $...$ KaTeX + Bold Text Renderer (HTML-only)
// ---------------------------------------------------------------------------

function renderPlainTextWithBold(text: string): React.ReactNode {
  if (!text.includes("**")) return text;
  const boldParts = text.split(/(\*\*[^*]+\*\*)/g);
  return boldParts.map((chunk, i) => {
    if (chunk.startsWith("**") && chunk.endsWith("**") && chunk.length > 4) {
      return (
        <strong key={i} className="font-semibold text-slate-900">
          {chunk.slice(2, -2)}
        </strong>
      );
    }
    return <span key={i}>{chunk}</span>;
  });
}

interface SaLatexMathProps {
  content: string;
  className?: string;
  displayMode?: boolean;
}

const KATEX_SHARED_MACROS: Record<string, string> = {
  "\\cancelto": "\\cancel{#2}^{#1}",
};

export const SaLatexMath: React.FC<SaLatexMathProps> = ({
  content,
  className = "",
  displayMode = false,
}) => {
  const renderedSegments = useMemo(() => {
    if (!content) return [];

    const pattern = /(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g;
    const parts = content.split(pattern);

    return parts.map((part, idx) => {
      const isDisplay = part.startsWith("$$") && part.endsWith("$$");
      const isInline = !isDisplay && part.startsWith("$") && part.endsWith("$");

      if (isDisplay || isInline) {
        const rawTex = convertDegreeSymbolsToLatex(
          (isDisplay ? part.slice(2, -2) : part.slice(1, -1)).replace(
            /(\d),(\d)/g,
            "$1{,}$2"
          )
        );
        try {
          const html = katex.renderToString(rawTex, {
            displayMode: isDisplay || displayMode,
            output: "html",
            throwOnError: false,
            strict: "ignore",
            trust: true,
            macros: { ...KATEX_SHARED_MACROS },
          });
          return {
            key: idx,
            isMath: true,
            html,
          };
        } catch {
          return {
            key: idx,
            isMath: false,
            text: part,
          };
        }
      }

      return {
        key: idx,
        isMath: false,
        text: part,
      };
    });
  }, [content, displayMode]);

  return (
    <span className={`leading-relaxed ${className}`}>
      <style>{`
        .katex .frac-line {
          border-bottom-style: solid !important;
          border-bottom-width: 0.06em !important;
          border-bottom-color: currentColor !important;
          min-height: 1px !important;
        }
        .katex .sqrt > .vlist-t .vlist-r .vlist > span > .sqrt-line {
          border-bottom-style: solid !important;
          border-bottom-width: 0.06em !important;
          border-bottom-color: currentColor !important;
          min-height: 1px !important;
        }
      `}</style>
      {renderedSegments.map((seg) =>
        seg.isMath ? (
          <span
            key={seg.key}
            suppressHydrationWarning
            className="inline align-baseline"
            dangerouslySetInnerHTML={{ __html: seg.html! }}
          />
        ) : (
          <span key={seg.key}>
            {renderPlainTextWithBold(seg.text || "")}
          </span>
        )
      )}
    </span>
  );
};

// ---------------------------------------------------------------------------
// Quick-Insert Math Toolbar + Live Typeset Preview Bar
// ---------------------------------------------------------------------------

type MultiLineStepMode =
  | "equation_x"
  | "equation_n"
  | "quadratic_steps"
  | "pattern_rule"
  | "inverse_ops"
  | "algebraic_steps"
  | "factorisation_steps"
  | "algebraic_fraction_steps";

interface MathToolbarProps {
  disabled?: boolean;
  dark?: boolean;
  showEquationTools?: boolean;
  equationMode?: MultiLineStepMode;
  targetVar?: string;
  onInsertSnippet: (snippet: string, cursorOffset?: number) => void;
}

const MathInputToolbar: React.FC<MathToolbarProps> = ({
  disabled = false,
  dark = false,
  showEquationTools = false,
  equationMode = "equation_x",
  targetVar = "x",
  onInsertSnippet,
}) => {
  const equationButtons: {
    labelLatex: string;
    ariaLabel: string;
    title: string;
    snippet: string;
    offset?: number;
  }[] =
    equationMode === "pattern_rule"
      ? [
          {
            labelLatex: "$=$",
            ariaLabel: "Insert Equals Sign",
            title: "Insert Equals Sign (=)",
            snippet: " = ",
            offset: 3,
          },
          {
            labelLatex: "$d =$",
            ariaLabel: "Insert Constant Difference",
            title: "Insert Constant Difference (d = )",
            snippet: "d = ",
            offset: 4,
          },
          {
            labelLatex: "$c =$",
            ariaLabel: "Insert Constant Term",
            title: "Insert Constant Term (c = )",
            snippet: "c = ",
            offset: 4,
          },
          {
            labelLatex: "$T_n =$",
            ariaLabel: "Insert General Term Prefix",
            title: "Insert General Term Prefix (T_n = )",
            snippet: "T_n = ",
            offset: 6,
          },
        ]
      : equationMode === "algebraic_fraction_steps"
      ? [
          {
            labelLatex: "$=$",
            ariaLabel: "Insert Equals Sign",
            title: "Insert Equals Sign (=)",
            snippet: "= ",
            offset: 2,
          },
          {
            labelLatex: "$\\dfrac{(\\ )}{(\\ )}$",
            ariaLabel: "Insert Bracketed Fraction",
            title: "Insert Bracketed Fraction ( )/ ( )",
            snippet: "()/()",
            offset: 1,
          },
        ]
      : equationMode === "quadratic_steps"
      ? [
          {
            labelLatex: "$=$",
            ariaLabel: "Insert Equals Sign",
            title: "Insert Equals Sign (=)",
            snippet: " = ",
            offset: 3,
          },
          {
            labelLatex: `$${targetVar} =$`,
            ariaLabel: `Insert Root Prefix ${targetVar} equals`,
            title: `Insert Root Prefix (${targetVar} = )`,
            snippet: `${targetVar} = `,
            offset: targetVar.length + 3,
          },
          {
            labelLatex: "$\\text{or}$",
            ariaLabel: "Insert or",
            title: "Insert 'or' between quadratic equations/roots",
            snippet: " or ",
            offset: 4,
          },
          {
            labelLatex: "$\\therefore$",
            ariaLabel: "Insert Therefore (∴)",
            title: "Insert Therefore symbol (∴)",
            snippet: "∴ ",
            offset: 2,
          },
        ]
      : equationMode === "algebraic_steps" ||
        equationMode === "factorisation_steps"
      ? [
          {
            labelLatex: "$=$",
            ariaLabel: "Insert Equals Sign",
            title: "Insert Equals Sign (=)",
            snippet: "= ",
            offset: 2,
          },
        ]
      : [
          {
            labelLatex: "$=$",
            ariaLabel: "Insert Equals Sign",
            title: "Insert Equals Sign (=)",
            snippet: " = ",
            offset: 3,
          },
          {
            labelLatex: `$${targetVar} =$`,
            ariaLabel: `Insert Final Line Prefix ${targetVar} equals`,
            title: `Insert Final Line Prefix (${targetVar} = )`,
            snippet: `${targetVar} = `,
            offset: targetVar.length + 3,
          },
        ];

  const buttons: {
    labelLatex: string;
    ariaLabel: string;
    title: string;
    snippet: string;
    offset?: number;
  }[] = [
    {
      labelLatex: "°",
      ariaLabel: "Insert degree symbol",
      title: "Insert Degree Symbol (°)",
      snippet: "°",
      offset: 1,
    },
    {
      labelLatex: "$x^{\\square}$",
      ariaLabel: "Insert Exponent",
      title: "Insert Exponent (^)",
      snippet: "^",
      offset: 1,
    },
    {
      labelLatex: "$\\dfrac{a}{b}$",
      ariaLabel: "Insert Fraction",
      title: "Insert Fraction (/)",
      snippet: "/",
      offset: 1,
    },
    {
      labelLatex: "$(\\ \\ )$",
      ariaLabel: "Insert Brackets",
      title: "Insert Brackets ( )",
      snippet: "()",
      offset: 1,
    },
    {
      labelLatex: "$\\sqrt{\\square}$",
      ariaLabel: "Insert Square Root",
      title: "Insert Square Root",
      snippet: "sqrt()",
      offset: 5,
    },
    {
      labelLatex: "$\\times$",
      ariaLabel: "Insert Multiplication",
      title: "Insert Multiplication (*)",
      snippet: "*",
      offset: 1,
    },
    ...(showEquationTools
      ? equationButtons
      : [
          {
            labelLatex: "$;$",
            ariaLabel: "Separate Multiple Values",
            title: "Separate Multiple Values (;)",
            snippet: "; ",
            offset: 2,
          },
        ]),
    {
      labelLatex: "$<$",
      ariaLabel: "Insert Less Than (<)",
      title: "Insert Less Than (<)",
      snippet: "<",
      offset: 1,
    },
    {
      labelLatex: "$>$",
      ariaLabel: "Insert Greater Than (>)",
      title: "Insert Greater Than (>)",
      snippet: ">",
      offset: 1,
    },
    {
      labelLatex: "$\\le$",
      ariaLabel: "Insert Less Than or Equal To (<=)",
      title: "Insert Less Than or Equal To (<=)",
      snippet: "<=",
      offset: 2,
    },
    {
      labelLatex: "$\\ge$",
      ariaLabel: "Insert Greater Than or Equal To (>=)",
      title: "Insert Greater Than or Equal To (>=)",
      snippet: ">=",
      offset: 2,
    },
    {
      labelLatex: "$\\neq$",
      ariaLabel: "Insert Not Equal To (≠)",
      title: "Insert Not Equal To (≠)",
      snippet: "≠",
      offset: 1,
    },
  ];

  return (
    <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible md:pb-0 w-full max-w-full min-w-0">
      <span className="shrink-0 text-[11px] font-medium text-slate-400 mr-1">
        Maths Symbols:
      </span>
      {buttons.map((btn, idx) => (
        <button
          key={idx}
          type="button"
          disabled={disabled}
          aria-label={btn.ariaLabel}
          title={btn.title}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onInsertSnippet(btn.snippet, btn.offset)}
          className={`shrink-0 inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border px-2 text-xs font-medium shadow-2xs transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
            btn.snippet === "°"
              ? dark
                ? "border-indigo-500/80 bg-indigo-950/70 text-indigo-100 hover:border-indigo-400 hover:bg-indigo-900/70 text-sm font-bold"
                : "border-indigo-300 bg-indigo-50/80 text-indigo-900 hover:border-indigo-400 hover:bg-indigo-100/80 text-sm font-bold"
              : dark
              ? "border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-indigo-950/60 hover:text-indigo-200"
              : "border-slate-200 bg-slate-50/80 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-900"
          }`}
        >
          <SaLatexMath content={btn.labelLatex} />
        </button>
      ))}
    </div>
  );
};

export function getLineBracketIssue(line: string): string | null {
  const stripped = line.replace(/\\(?:left|right)\b/g, "");
  let parenDepth = 0;
  let squareDepth = 0;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === "(") {
      parenDepth++;
    } else if (ch === ")") {
      parenDepth--;
      if (parenDepth < 0) {
        return "extra ')' — missing '('";
      }
    } else if (ch === "[") {
      squareDepth++;
    } else if (ch === "]") {
      squareDepth--;
      if (squareDepth < 0) {
        return "extra ']' — missing '['";
      }
    }
  }
  if (parenDepth > 0) {
    return parenDepth === 1
      ? "missing ')'"
      : `missing ${parenDepth} ')' brackets`;
  }
  if (squareDepth > 0) {
    return squareDepth === 1
      ? "missing ']'"
      : `missing ${squareDepth} ']' brackets`;
  }
  return null;
}

interface LiveMathPreviewBadgeProps {
  rawInput: string;
  dark?: boolean;
  compact?: boolean;
  testId?: string;
}

const LiveMathPreviewBadge: React.FC<LiveMathPreviewBadgeProps> = ({
  rawInput,
  dark = false,
  compact = false,
  testId,
}) => {
  const bracketIssue = useMemo(
    () => (rawInput.trim() ? getLineBracketIssue(rawInput) : null),
    [rawInput]
  );

  const previewLatex = useMemo(
    () => rawInputToPreviewLatex(rawInput),
    [rawInput]
  );

  const rendered = useMemo(() => {
    if (!previewLatex) return null;
    const tex = previewLatex.replace(/(\d)[.,](?=\d)/g, "$1{,}");
    try {
      const html = katex.renderToString(tex, {
        displayMode: false,
        output: "html",
        throwOnError: true,
        strict: "ignore",
        trust: true,
        macros: { ...KATEX_SHARED_MACROS },
      });
      return { ok: true as const, html };
    } catch {
      return { ok: false as const };
    }
  }, [previewLatex]);

  if (!rendered && !bracketIssue) return null;

  return (
    <div
      data-testid={testId}
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border ${
        compact ? "px-2.5 py-1 text-xs" : "px-3 py-1.5 text-sm"
      } ${
        bracketIssue
          ? dark
            ? "border-rose-600/80 bg-rose-950/45"
            : "border-rose-300 bg-rose-50/70"
          : dark
          ? "border-indigo-700/60 bg-indigo-950/50"
          : "border-indigo-100 bg-indigo-50/40"
      }`}
    >
      <span
        className={`${
          compact ? "text-[11px]" : "text-xs"
        } font-semibold tracking-wide shrink-0 ${
          bracketIssue
            ? dark
              ? "text-rose-300"
              : "text-rose-700"
            : dark
            ? "text-indigo-300"
            : "text-indigo-700"
        }`}
      >
        {compact ? "Preview:" : "Live Math Preview:"}
      </span>
      <div
        className={`min-w-0 max-w-full overflow-x-auto overflow-y-hidden py-2 leading-normal whitespace-nowrap font-medium px-1.5 ${
          compact ? "text-sm" : "text-base"
        } ${dark ? "text-slate-100" : "text-slate-900"}`}
      >
        {rendered?.ok ? (
          <span
            suppressHydrationWarning
            className="inline align-baseline"
            dangerouslySetInnerHTML={{ __html: rendered.html }}
          />
        ) : (
          <span
            className={`text-xs font-medium ${
              dark ? "text-amber-300" : "text-amber-700"
            }`}
          >
            Check your symbols (use &times; for multiply)
          </span>
        )}
      </div>
      {bracketIssue && (
        <span
          role="alert"
          data-testid="singleline-bracket-warning"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
            dark
              ? "border-rose-600/80 bg-rose-950/80 text-rose-200"
              : "border-rose-300 bg-white text-rose-700"
          }`}
        >
          <span aria-hidden>⚠</span> Unmatched bracket ({bracketIssue})
        </span>
      )}
    </div>
  );
};

interface LiveMultiLineMathPreviewProps {
  rawInput: string;
  expectedSteps: number;
  minSteps?: number;
  maxSteps?: number;
  mode?: MultiLineStepMode;
  targetVar?: string;
  acceptBareFinal?: boolean;
  dark?: boolean;
}

function isSolvedVarAssignment(expr: string, targetVar: string): boolean {
  const cleaned = expr.trim();
  const eqIdx = cleaned.indexOf("=");
  if (eqIdx === -1 || cleaned.indexOf("=", eqIdx + 1) !== -1) return false;
  const lhs = cleaned.slice(0, eqIdx).trim();
  const rhs = cleaned.slice(eqIdx + 1).trim();
  if (!lhs || !rhs) return false;
  const varRe = new RegExp(`^[a-zA-Z]$`);
  const hasVarIn = (side: string, v: string) =>
    new RegExp(`(?<![a-zA-Z\\\\])${v}(?![a-zA-Z])`, "i").test(
      side.replace(/\\(?:sqrt|pi|frac|dfrac|text\{[^}]*\})/gi, "")
    );
  if (varRe.test(lhs) && (!targetVar || lhs.toLowerCase() === targetVar.toLowerCase())) {
    return !hasVarIn(rhs, lhs);
  }
  if (varRe.test(rhs) && (!targetVar || rhs.toLowerCase() === targetVar.toLowerCase())) {
    return !hasVarIn(lhs, rhs);
  }
  return false;
}

const LiveMultiLineMathPreview: React.FC<LiveMultiLineMathPreviewProps> = ({
  rawInput,
  expectedSteps,
  minSteps,
  maxSteps,
  mode = "equation_x",
  targetVar = "x",
  acceptBareFinal = false,
  dark = false,
}) => {
  const resolvedMin = Math.max(2, minSteps ?? expectedSteps);
  const resolvedMax = Math.max(resolvedMin + 2, maxSteps ?? expectedSteps + 2);

  const parsedLines = useMemo(() => {
    const rawLines = rawInput
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const finalVar = targetVar || (mode === "equation_n" ? "n" : "x");

    return rawLines.map((line, idx) => {
      const cleaned = line.replace(/^\$+|\$+$/g, "").trim();
      const cleanedNoTherefore = cleaned
        .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
        .trim();
      const isLastLine = idx === rawLines.length - 1;
      const isRestrictionLine = /(!=|≠|\\neq|\\ne(?![a-zA-Z]))/.test(
        cleanedNoTherefore
      );
      const orBranches = cleanedNoTherefore
        .split(/(?:\s*\\text\{\s*or\s*\}\s*|\s+\bor\b\s+)/i)
        .map((b) => b.trim())
        .filter(Boolean);
      const isOrLine = orBranches.length >= 2;
      const eqCount = (cleanedNoTherefore.match(/(?<![<>!=])=(?!=)/g) || [])
        .length;
      const maxBranchEqCount = isOrLine
        ? Math.max(
            ...orBranches.map(
              (b) => (b.match(/(?<![<>!=])=(?!=)/g) || []).length
            )
          )
        : eqCount;

      const hasSolvedSingleVarEq =
        !isOrLine &&
        !isRestrictionLine &&
        isSolvedVarAssignment(cleanedNoTherefore, finalVar);
      const hasSolvedDualRoots =
        isOrLine &&
        orBranches.every((b) => isSolvedVarAssignment(b, finalVar));
      const isBareRationalFinal =
        /^-?(?:\(\s*-?\d+(?:[.,]\d+)?\s*\)|\d+(?:[.,]\d+)?)(?:\s*\/\s*-?(?:\(\s*-?\d+\s*\)|\d+))?$/.test(
          cleanedNoTherefore
        );

      const isEquationLikeMode =
        mode === "equation_x" ||
        mode === "equation_n" ||
        mode === "inverse_ops" ||
        mode === "quadratic_steps";

      const isFinalPosition = isEquationLikeMode
        ? isLastLine &&
          (hasSolvedDualRoots ||
            hasSolvedSingleVarEq ||
            (acceptBareFinal &&
              isBareRationalFinal &&
              rawLines.length >= resolvedMin))
        : rawLines.length >= resolvedMin && isLastLine;

      const tex = convertSingleSegmentToLatex(cleaned).replace(
        /(\d)[.,](?=\d)/g,
        "$1{,}"
      );

      let html: string | null = null;
      let ok = false;
      if (tex) {
        try {
          html = katex.renderToString(tex, {
            displayMode: false,
            output: "html",
            throwOnError: true,
            strict: "ignore",
            trust: true,
            macros: { ...KATEX_SHARED_MACROS },
          });
          ok = true;
        } catch {
          ok = false;
        }
      }

      const bracketIssue = getLineBracketIssue(cleaned);

      let note: { text: string; tone: "warn" | "ok" | "error" } | null = null;
      if (bracketIssue) {
        note = {
          text: `Unmatched bracket on Line ${idx + 1} (${bracketIssue})`,
          tone: "error",
        };
      } else if (maxBranchEqCount > 1) {
        note = {
          text: isOrLine
            ? "Keep strictly one = in each 'or' branch"
            : "Keep strictly one = per line",
          tone: "warn",
        };
      } else if (isRestrictionLine && isEquationLikeMode) {
        note = { text: "Domain restriction", tone: "ok" };
      } else if (mode === "algebraic_fraction_steps") {
        if (isFinalPosition) {
          note = { text: "Final simplified fraction", tone: "ok" };
        }
      } else if (mode === "factorisation_steps") {
        if (isFinalPosition) {
          note = { text: "Final factorised product", tone: "ok" };
        }
      } else if (mode === "algebraic_steps") {
        if (isFinalPosition) {
          note = { text: "Final expression", tone: "ok" };
        }
      } else if (mode === "pattern_rule") {
        if (isFinalPosition) {
          note = { text: "Final rule", tone: "ok" };
        } else if (idx === 0) {
          if (/^d\s*=\s*.+$/i.test(cleanedNoTherefore)) {
            note = { text: "Constant diff (d)", tone: "ok" };
          } else if (eqCount === 0) {
            note = { text: "Write as d = ...", tone: "warn" };
          }
        } else if (idx === 1) {
          if (/^c\s*=\s*.+$/i.test(cleanedNoTherefore)) {
            note = { text: "Constant term (c)", tone: "ok" };
          } else if (eqCount === 0) {
            note = { text: "Write as c = ...", tone: "warn" };
          }
        } else if (eqCount === 0) {
          note = { text: "Write as an equation (LHS = RHS)", tone: "warn" };
        }
      } else if (isOrLine) {
        const allBranchesHaveEq = orBranches.every(
          (b) => (b.match(/(?<![<>!=])=(?!=)/g) || []).length === 1
        );
        if (hasSolvedDualRoots) {
          note = { text: "Final roots", tone: "ok" };
        } else if (allBranchesHaveEq) {
          note = { text: "Split equations", tone: "ok" };
        } else {
          note = {
            text: "Write an equation on each side of 'or'",
            tone: "warn",
          };
        }
      } else {
        if (isFinalPosition && hasSolvedSingleVarEq) {
          note = { text: `Final ${finalVar} = ...`, tone: "ok" };
        } else if (isFinalPosition && acceptBareFinal && isBareRationalFinal) {
          note = { text: "Final value accepted", tone: "ok" };
        } else if (eqCount === 0 && !isBareRationalFinal) {
          note = { text: "Write as an equation (LHS = RHS)", tone: "warn" };
        }
      }

      return {
        idx,
        isFinalPosition,
        isRestrictionLine,
        bracketIssue,
        ok,
        html,
        note,
      };
    });
  }, [rawInput, resolvedMin, mode, targetVar, acceptBareFinal]);

  if (parsedLines.length === 0) return null;

  return (
    <div
      data-testid="live-multiline-math-preview"
      className={`rounded-xl border px-3 py-2.5 space-y-2 ${
        dark
          ? "border-indigo-700/60 bg-indigo-950/45"
          : "border-indigo-100 bg-indigo-50/40"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold tracking-wide ${
            dark ? "text-indigo-300" : "text-indigo-700"
          }`}
        >
          Live Multi-Step Preview:
        </span>
        <span className="text-[11px] font-medium text-slate-400 tabular-nums">
          {parsedLines.length} {parsedLines.length === 1 ? "line" : "lines"} ·{" "}
          {resolvedMin}–{resolvedMax} lines typical
        </span>
      </div>

      <ol className="space-y-1.5">
        {parsedLines.map((row) => (
          <li
            key={row.idx}
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 ${
              row.bracketIssue
                ? dark
                  ? "border-rose-500/80 bg-rose-950/40 text-slate-100"
                  : "border-rose-300 bg-rose-50/75 text-slate-900"
                : dark
                ? "border-slate-700/80 bg-slate-900/80 text-slate-100"
                : "border-slate-200/80 bg-white/90 text-slate-900"
            }`}
          >
            <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto overflow-y-hidden max-w-full py-1.5 leading-normal">
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                  row.bracketIssue
                    ? dark
                      ? "bg-rose-950 text-rose-200 border border-rose-600/80"
                      : "bg-rose-100 text-rose-800 border border-rose-300"
                    : row.isFinalPosition
                    ? dark
                      ? "bg-emerald-950 text-emerald-300 border border-emerald-700/70"
                      : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : row.isRestrictionLine
                    ? dark
                      ? "bg-sky-950 text-sky-300 border border-sky-700/70"
                      : "bg-sky-50 text-sky-700 border border-sky-200"
                    : dark
                    ? "bg-slate-800 text-indigo-300"
                    : "bg-indigo-50 text-indigo-700"
                }`}
              >
                {row.isFinalPosition
                  ? "Final"
                  : row.isRestrictionLine
                  ? "Restriction"
                  : `Step ${row.idx + 1}`}
              </span>
              <div className="min-w-0 text-sm sm:text-base font-medium whitespace-nowrap">
                {row.ok && row.html ? (
                  <span
                    suppressHydrationWarning
                    className="inline align-baseline"
                    dangerouslySetInnerHTML={{ __html: row.html }}
                  />
                ) : (
                  <span
                    className={`text-xs font-medium ${
                      dark ? "text-amber-300" : "text-amber-700"
                    }`}
                  >
                    Check syntax on this line
                  </span>
                )}
              </div>
            </div>

            {row.note && (
              <span
                role={row.note.tone === "error" ? "alert" : undefined}
                data-testid={
                  row.note.tone === "error"
                    ? `multiline-bracket-warning-${row.idx + 1}`
                    : undefined
                }
                className={`shrink-0 text-[10px] font-semibold ${
                  row.note.tone === "error"
                    ? dark
                      ? "inline-flex items-center gap-1 rounded-md border border-rose-600/80 bg-rose-950/80 px-2 py-0.5 text-rose-200"
                      : "inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2 py-0.5 text-rose-700"
                    : row.note.tone === "ok"
                    ? dark
                      ? "text-emerald-300"
                      : "text-emerald-700"
                    : dark
                    ? "text-amber-300"
                    : "text-amber-700"
                }`}
              >
                {row.note.tone === "error" && <span aria-hidden>⚠</span>}
                {row.note.text}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Parametric Visual / Geometry Canvas Component
// ---------------------------------------------------------------------------

export interface GeometryCanvasProps {
  visualPayload?: VisualPayload | null;
  dark?: boolean;
}

export const GeometryCanvas: React.FC<GeometryCanvasProps> = ({
  visualPayload,
  dark = false,
}) => {
  if (!visualPayload) return null;

  const boxClass = dark
    ? "rounded-xl border border-slate-700 bg-slate-800/70 p-4"
    : "rounded-xl border border-slate-200/90 bg-slate-50/60 p-4";

  if (visualPayload.visual_type === "EUCLIDEAN_SVG") {
    const { vertices, segments, angle_labels_sa, given_facts_sa } =
      visualPayload;
    const entries = Object.entries(vertices);

    const xs = entries.map(([, [x]]) => x);
    const ys = entries.map(([, [, y]]) => y);
    const minX = xs.length ? Math.min(...xs) - 45 : 0;
    const maxX = xs.length ? Math.max(...xs) + 45 : 320;
    const minY = ys.length ? Math.min(...ys) - 45 : 0;
    const maxY = ys.length ? Math.max(...ys) + 45 : 240;
    const width = Math.max(240, maxX - minX);
    const height = Math.max(180, maxY - minY);

    const centroidX =
      xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : width / 2;
    const centroidY =
      ys.length > 0 ? ys.reduce((a, b) => a + b, 0) / ys.length : height / 2;

    return (
      <div className={`${boxClass} space-y-3`}>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold tracking-wide text-slate-500">
            Euclidean Geometry Figure ({visualPayload.diagram_type})
          </span>
        </div>

        <div className="flex justify-center">
          <svg
            viewBox={`${minX} ${minY} ${width} ${height}`}
            className="w-full max-w-md h-auto overflow-visible"
            role="img"
            aria-label={`Euclidean diagram ${visualPayload.diagram_type}`}
          >
            {segments.map(([fromKey, toKey], idx) => {
              const p1 = vertices[fromKey];
              const p2 = vertices[toKey];
              if (!p1 || !p2) return null;
              return (
                <line
                  key={`${fromKey}-${toKey}-${idx}`}
                  x1={p1[0]}
                  y1={p1[1]}
                  x2={p2[0]}
                  y2={p2[1]}
                  stroke="#0f172a"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
              );
            })}

            {entries.map(([vertexName, [vx, vy]]) => {
              const dx = vx - centroidX;
              const dy = vy - centroidY;
              const dist = Math.hypot(dx, dy) || 1;
              const labelX = vx + (dx / dist) * 18;
              const labelY = vy + (dy / dist) * 18;

              return (
                <g key={vertexName}>
                  <circle cx={vx} cy={vy} r={3.5} fill="#0f172a" />
                  <text
                    x={labelX}
                    y={labelY}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="fill-slate-800 text-xs font-semibold select-none"
                  >
                    {vertexName}
                  </text>
                </g>
              );
            })}

            {Object.entries(angle_labels_sa).map(([anchorKey, latexLabel]) => {
              const baseVertexKey = anchorKey.replace(/[^A-Za-z]/g, "");
              const anchorCoords =
                vertices[anchorKey] || vertices[baseVertexKey];
              if (!anchorCoords) return null;

              const [vx, vy] = anchorCoords;
              const dx = centroidX - vx;
              const dy = centroidY - vy;
              const dist = Math.hypot(dx, dy) || 1;
              const offsetX = vx + (dx / dist) * 26 - 36;
              const offsetY = vy + (dy / dist) * 26 - 16;

              const mathContent = wrapDollar(latexLabel);

              return (
                <foreignObject
                  key={anchorKey}
                  x={offsetX}
                  y={offsetY}
                  width={72}
                  height={34}
                  className="overflow-visible pointer-events-none"
                >
                  <div className="flex items-center justify-center rounded bg-white/85 px-1 py-0.5 text-xs font-medium text-indigo-950 shadow-2xs border border-slate-200/70">
                    <SaLatexMath content={mathContent} />
                  </div>
                </foreignObject>
              );
            })}
          </svg>
        </div>

        {given_facts_sa && given_facts_sa.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-slate-200/70 pt-2.5 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Given:</span>
            {given_facts_sa.map((fact, idx) => (
              <span
                key={idx}
                className="inline-flex items-center rounded-md bg-white px-2 py-0.5 border border-slate-200/80"
              >
                <SaLatexMath content={fact} />
              </span>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (visualPayload.visual_type === "CARTESIAN_GRAPH") {
    return (
      <div className={`${boxClass} space-y-2.5`}>
        <div className="flex items-center justify-between text-xs font-semibold tracking-wide text-slate-500">
          <span>Cartesian Plane</span>
          <span className="font-mono">
            x ∈ [{visualPayload.x_domain[0]}; {visualPayload.x_domain[1]}], y ∈
            [{visualPayload.y_range[0]}; {visualPayload.y_range[1]}]
          </span>
        </div>
        <div className="flex flex-wrap gap-2 text-sm text-slate-800">
          {visualPayload.functions_latex.map((fn, idx) => {
            const fnMath = wrapDollar(fn);
            return (
              <span
                key={idx}
                className="rounded-lg bg-white border border-slate-200 px-3 py-1.5"
              >
                <SaLatexMath content={fnMath} />
              </span>
            );
          })}
        </div>
        {visualPayload.labelled_points_sa.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Points:</span>
            {visualPayload.labelled_points_sa.map((pt, idx) => {
              const ptMath = wrapDollar(pt);
              return (
                <span
                  key={idx}
                  className="rounded bg-white px-2 py-0.5 border border-slate-200"
                >
                  <SaLatexMath content={ptMath} />
                </span>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (visualPayload.visual_type === "STATISTICS_CHART") {
    return (
      <div className={`${boxClass} space-y-2.5`}>
        <span className="text-xs font-semibold tracking-wide text-slate-500">
          Statistics Chart ({visualPayload.chart_kind})
        </span>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {visualPayload.categories.map((cat, idx) => {
            const valMath = visualPayload.values_sa[idx] || "";
            return (
              <div
                key={idx}
                className="rounded-lg bg-white border border-slate-200 px-3 py-2 text-center"
              >
                <div className="text-xs font-medium text-slate-500">{cat}</div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  <SaLatexMath content={valMath} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return null;
};

// ---------------------------------------------------------------------------
// Canonical Mathematical Input Normalization (Faded Step Verification)
// ---------------------------------------------------------------------------

export function normalizeMathExpression(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\*\*/g, "^")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/\\d?frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1/$2")
    .replace(/\\neq|≠|\\ne(?![a-zA-Z])/g, "!=")
    .replace(/\\pm|±/g, "+-")
    .replace(/\\leq|≤|\\le(?![a-zA-Z])/g, "<=")
    .replace(/\\geq|≥|\\ge(?![a-zA-Z])/g, ">=")
    .replace(/\\sqrt/g, "sqrt")
    .replace(/(\d)\s*[xX×]\s*(?=10\s*\^)/g, "$1")
    .replace(/\\cdot|\\times|×|\*/g, "")
    .replace(/\\,/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/(\d)\.(\d)/g, "$1,$2")
    .replace(/\{([^{}]+)\}/g, "$1")
    .replace(/[()]/g, "")
    .replace(/\\\s+/g, "")
    .replace(/\s+/g, "")
    .toLowerCase();
}

const SET_TOKEN_ALIASES: Record<string, string> = {
  n: "N",
  "\\mathbb{n}": "N",
  natural: "N",
  n0: "N0",
  n_0: "N0",
  "\\mathbb{n}_0": "N0",
  "\\mathbb{n}_{0}": "N0",
  whole: "N0",
  z: "Z",
  "\\mathbb{z}": "Z",
  integer: "Z",
  integers: "Z",
  q: "Q",
  "\\mathbb{q}": "Q",
  rational: "Q",
  "q'": "Q'",
  "q’": "Q'",
  "\\mathbb{q}'": "Q'",
  "\\mathbb{q}^{\\prime}": "Q'",
  irrational: "Q'",
  r: "R",
  "\\mathbb{r}": "R",
  real: "R",
  "non-real": "Non-Real",
  nonreal: "Non-Real",
  "non real": "Non-Real",
  undefined: "Undefined",
};

function normalizeSetTokens(raw: string): Set<string> {
  const out = new Set<string>();
  const cleaned = raw.trim().replace(/^\[|\]$/g, "");
  for (const part of cleaned.split(/[;,]/)) {
    const tok = part.trim().replace(/^\$+|\$+$/g, "").trim();
    if (!tok) continue;
    out.add(SET_TOKEN_ALIASES[tok.toLowerCase()] ?? tok);
  }
  return out;
}

function parseSaNumericScalar(raw: string): number | null {
  let s = raw.trim().replace(/^\$+|\$+$/g, "").trim();
  // Strip leading currency symbols/labels (R, USD, EUR, GBP, $, €, £)
  s = s.replace(
    /^\s*(?:\\text\{\s*(?:R|USD|EUR|GBP)\s*\}|\\\$|R|\$|€|£|USD|EUR|GBP)\s*/i,
    ""
  );
  // Strip trailing units (°, %, km/h, km, kPa, hours, min, litres, etc.)
  s = s.replace(
    /\s*(?:\^?\{\\circ\}|\^?\\circ|°|degrees|degree|deg|%|km\/h|km|kpa|min|minutes|hours|hrs|hr|h|years|year|yrs|yr|days|day|litres|litre|l|ml|m\\ell|\\ell|rands|rand|usd|eur|gbp)\s*$/i,
    ""
  );
  // Remove SA thousands spaces & thin spaces
  s = s.replace(/\\,/g, "").replace(/\\\s/g, "").replace(/\s+/g, "");
  s = s.replace(/\{,\}/g, ".");
  if (!s) return null;
  if (s.includes(",") && s.includes(".")) {
    s = s.replace(/,/g, "");
  } else if (s.includes(",")) {
    s = s.replace(/,/g, ".");
  }
  if (!/^-?\d+(?:\.\d+)?$/.test(s)) {
    const fracMatch = s.match(/^(-?\d+)\/(-?\d+)$/);
    if (fracMatch) {
      const den = Number(fracMatch[2]);
      if (den !== 0) {
        const ratio = Number(fracMatch[1]) / den;
        return Number.isFinite(ratio) ? ratio : null;
      }
    }
    return null;
  }
  const val = Number(s);
  return Number.isFinite(val) ? val : null;
}

function normalizeChoiceLabel(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\(?:text|textrm|mathrm)\{([^{}]*)\}/g, "$1")
    .replace(/\\dfrac/g, "\\frac")
    .replace(/\\leq|≤|\\le(?![a-zA-Z])/g, "<=")
    .replace(/\\geq|≥|\\ge(?![a-zA-Z])/g, ">=")
    .replace(/\{,\}/g, ",")
    .replace(/(\d)\.(\d)/g, "$1,$2")
    .replace(/\s+/g, " ")
    .replace(/-\s+(\d)/g, "-$1")
    .replace(/\s*(<=|>=|[<>])\s*/g, " $1 ")
    .trim()
    .toLowerCase();
}

function isPlainProseToken(inner: string): boolean {
  const s = inner.trim();
  if (!s) return false;
  if (/[0-9=<>+\-*/^_\\{}()[\]|!]/.test(s)) return false;
  // Multi-word English prose (e.g. "No Solution") or single English word >= 3 chars (e.g. "Undefined")
  return /^[A-Za-z]{3,}(?:[\s,.;:–—'-]+[A-Za-z]+)*$/.test(s);
}

/**
 * Formats single-select MCQ option labels so plain prose like "No Solution"
 * (even if wrapped in `$No Solution$` or `$\text{No Solution}$`) renders as
 * normal upright UI text, while mathematical labels like "$x = 4$" render via KaTeX.
 */
export function formatMcqOptionLabel(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  if (trimmed.includes("$")) {
    const cleaned = trimmed.replace(/\$([^$]+)\$/g, (full, inner: string) => {
      const innerTrim = inner.trim();
      const pureTextCmd = innerTrim.match(
        /^\\(?:text|textrm|mathrm)\{([^{}]*)\}$/
      );
      if (pureTextCmd) {
        return pureTextCmd[1].trim();
      }
      if (isPlainProseToken(innerTrim)) {
        return innerTrim;
      }
      return full;
    });
    return sanitizeLatexForSaMath(cleaned);
  }

  // No `$` delimiters present: keep plain prose untouched, wrap genuine math expressions.
  if (isPlainProseToken(trimmed)) {
    return trimmed;
  }
  if (/\\[a-zA-Z]+/.test(trimmed)) {
    return sanitizeLatexForSaMath(`$${trimmed}$`);
  }
  if (
    /[=<>^_]/.test(trimmed) ||
    /^-?\d+\s*\/\s*-?\d+$/.test(trimmed) ||
    /!=|<=|>=|≠|≤|≥/.test(trimmed)
  ) {
    const tex = convertSingleSegmentToLatex(trimmed);
    return tex ? sanitizeLatexForSaMath(`$${tex}$`) : trimmed;
  }
  return trimmed;
}

function cleanFactorInput(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\*\*/g, "^")
    .replace(/\^\{([^{}]+)\}/g, "^$1")
    .replace(/\\cdot|\\times|×/g, "*")
    .replace(/\\,/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/\s+/g, "")
    .toLowerCase();
}

function canonicalizeMonomialBody(rawBody: string): string {
  const s = rawBody.replace(/\*/g, "");
  if (!s) return "";
  const numMatch = s.match(/^(\d+(?:[.,]\d+)?)/);
  const coeffRaw = numMatch ? numMatch[1].replace(".", ",") : "";
  const rest = numMatch ? s.slice(numMatch[0].length) : s;
  if (!rest) return coeffRaw;

  const varPowers: Record<string, number> = {};
  let idx = 0;
  while (idx < rest.length) {
    const ch = rest[idx];
    if (ch >= "a" && ch <= "z") {
      idx++;
      let exp = 1;
      if (rest[idx] === "^") {
        const expMatch = rest.slice(idx + 1).match(/^(\d+)/);
        if (!expMatch) return s;
        exp = Number(expMatch[1]);
        idx += 1 + expMatch[1].length;
      }
      varPowers[ch] = (varPowers[ch] || 0) + exp;
    } else {
      return s;
    }
  }

  const varStr = Object.keys(varPowers)
    .sort()
    .map((v) => (varPowers[v] === 1 ? v : `${v}^${varPowers[v]}`))
    .join("");
  const effectiveCoeff = coeffRaw === "1" && varStr ? "" : coeffRaw;
  return `${effectiveCoeff}${varStr}`;
}

function canonicalizeBracketFactor(
  inner: string
): { key: string; flipSign: boolean } | null {
  if (!inner || inner.includes("(") || inner.includes(")")) return null;
  const terms: { sign: 1 | -1; body: string }[] = [];
  let i = 0;
  while (i < inner.length) {
    let sign: 1 | -1 = 1;
    if (inner[i] === "+") {
      i++;
    } else if (inner[i] === "-") {
      sign = -1;
      i++;
    }
    const start = i;
    while (i < inner.length && inner[i] !== "+" && inner[i] !== "-") {
      i++;
    }
    const rawTerm = inner.slice(start, i);
    if (!rawTerm) return null;
    const body = canonicalizeMonomialBody(rawTerm);
    if (!body) return null;
    terms.push({ sign, body });
  }
  if (terms.length === 0) return null;

  const posKey = terms
    .map((t) => `${t.sign > 0 ? "+" : "-"}${t.body}`)
    .sort()
    .join("|");
  const negKey = terms
    .map((t) => `${t.sign > 0 ? "-" : "+"}${t.body}`)
    .sort()
    .join("|");
  if (negKey < posKey) {
    return { key: negKey, flipSign: true };
  }
  return { key: posKey, flipSign: false };
}

function parseFactoredProductCanonical(raw: string): string | null {
  const s = cleanFactorInput(raw);
  if (!s || !s.includes("(") || !s.includes(")")) return null;

  let sign: 1 | -1 = 1;
  let i = 0;
  if (s[i] === "+") {
    i++;
  } else if (s[i] === "-") {
    sign = -1;
    i++;
  }

  let coeff = 1;
  const varPowers: Record<string, number> = {};
  const bracketFactors: string[] = [];

  while (i < s.length) {
    if (s[i] === "*") {
      i++;
      if (i >= s.length) return null;
      continue;
    }
    if (s[i] === "(") {
      const closeIdx = s.indexOf(")", i + 1);
      if (closeIdx === -1) return null;
      const inner = s.slice(i + 1, closeIdx);
      const parsedBracket = canonicalizeBracketFactor(inner);
      if (!parsedBracket) return null;
      i = closeIdx + 1;
      let exp = 1;
      if (s[i] === "^") {
        const expMatch = s.slice(i + 1).match(/^(\d+)/);
        if (!expMatch) return null;
        exp = Number(expMatch[1]);
        if (!Number.isInteger(exp) || exp < 1 || exp > 10) return null;
        i += 1 + expMatch[1].length;
      }
      if (parsedBracket.flipSign && exp % 2 === 1) {
        sign = sign === 1 ? -1 : 1;
      }
      for (let k = 0; k < exp; k++) {
        bracketFactors.push(parsedBracket.key);
      }
      continue;
    }

    const start = i;
    while (i < s.length && s[i] !== "(" && s[i] !== "*") {
      if (s[i] === "+" || s[i] === "-" || s[i] === ")") {
        return null;
      }
      i++;
    }
    const chunk = s.slice(start, i);
    if (!chunk) return null;

    const numMatch = chunk.match(/^(\d+(?:[.,]\d+)?)/);
    let rest = chunk;
    if (numMatch) {
      const numVal = Number(numMatch[1].replace(",", "."));
      if (!Number.isFinite(numVal)) return null;
      coeff *= numVal;
      rest = chunk.slice(numMatch[0].length);
    }

    let j = 0;
    while (j < rest.length) {
      const ch = rest[j];
      if (ch >= "a" && ch <= "z") {
        j++;
        let exp = 1;
        if (rest[j] === "^") {
          const expMatch = rest.slice(j + 1).match(/^(\d+)/);
          if (!expMatch) return null;
          exp = Number(expMatch[1]);
          j += 1 + expMatch[1].length;
        }
        varPowers[ch] = (varPowers[ch] || 0) + exp;
      } else {
        return null;
      }
    }
  }

  if (bracketFactors.length === 0) return null;
  bracketFactors.sort();
  const varStr = Object.keys(varPowers)
    .sort()
    .map((v) => (varPowers[v] === 1 ? v : `${v}^${varPowers[v]}`))
    .join("");
  const coeffStr = coeff === 1 ? "" : String(coeff);
  return `${sign < 0 ? "-" : "+"}${coeffStr}${varStr}::${bracketFactors.join("*")}`;
}

function expandLatexFractionsToSlash(raw: string): string {
  let out = raw;
  let guard = 0;
  while (/\\d?frac\s*\{/.test(out) && guard < 12) {
    guard++;
    const match = out.match(/\\d?frac\s*\{/);
    if (!match || match.index === undefined) break;
    const numOpen = match.index + match[0].length - 1;
    const numClose = findMatchingCloseBrace(out, numOpen);
    if (numClose === -1) break;
    let denOpen = numClose + 1;
    while (denOpen < out.length && /\s/.test(out[denOpen])) denOpen++;
    if (out[denOpen] !== "{") break;
    const denClose = findMatchingCloseBrace(out, denOpen);
    if (denClose === -1) break;
    const num = out.slice(numOpen + 1, numClose).trim();
    const den = out.slice(denOpen + 1, denClose).trim();
    out = `${out.slice(0, match.index)}(${num})/(${den})${out.slice(denClose + 1)}`;
  }
  return out;
}

function canonicalizeRationalPart(
  rawPart: string
): { sign: 1 | -1; body: string } | null {
  let s = cleanFactorInput(rawPart);
  if (!s) return null;
  while (hasMatchingOuterParens(s)) {
    s = s.slice(1, -1);
  }
  if (!s) return null;

  if (s.includes("(") || s.includes(")")) {
    const factored = parseFactoredProductCanonical(s);
    if (!factored) return null;
    const sign: 1 | -1 = factored.startsWith("-") ? -1 : 1;
    const rest = factored.slice(1);
    // Unify single-bracket coeff=1 no-var form (e.g. -(x + 3)) with unbracketed -x - 3
    if (rest.startsWith("::") && !rest.slice(2).includes("*")) {
      return { sign, body: rest.slice(2) };
    }
    return { sign, body: rest };
  }

  const poly = canonicalizeBracketFactor(s);
  if (!poly) return null;
  return { sign: poly.flipSign ? -1 : 1, body: poly.key };
}

function parseRationalCanonical(raw: string): string | null {
  const expanded = expandLatexFractionsToSlash(
    raw.trim().replace(/^\$+|\$+$/g, "")
  );
  let s = cleanFactorInput(expanded);
  if (!s || !s.includes("/")) return null;

  let outerSign: 1 | -1 = 1;
  let unwrapGuard = 0;
  while (unwrapGuard < 6) {
    unwrapGuard++;
    if (hasMatchingOuterParens(s)) {
      s = s.slice(1, -1);
      continue;
    }
    if (s.startsWith("-") && hasMatchingOuterParens(s.slice(1))) {
      outerSign = outerSign === 1 ? -1 : 1;
      s = s.slice(2, -1);
      continue;
    }
    if (s.startsWith("+") && hasMatchingOuterParens(s.slice(1))) {
      s = s.slice(2, -1);
      continue;
    }
    break;
  }
  if (!s || !s.includes("/")) return null;

  let topSlashIdx = -1;
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0 && ch === "/") {
      if (topSlashIdx !== -1) return null;
      topSlashIdx = i;
    } else if (depth === 0 && (ch === "+" || (ch === "-" && i > 0 && i !== topSlashIdx + 1))) {
      return null;
    }
  }
  if (depth !== 0 || topSlashIdx <= 0 || topSlashIdx >= s.length - 1) {
    return null;
  }

  const numRaw = s.slice(0, topSlashIdx);
  const denRaw = s.slice(topSlashIdx + 1);
  const numPart = canonicalizeRationalPart(numRaw);
  const denPart = canonicalizeRationalPart(denRaw);
  if (!numPart || !denPart) return null;

  const combinedSign = outerSign * numPart.sign * denPart.sign;
  return `${combinedSign < 0 ? "-" : "+"}${numPart.body}///${denPart.body}`;
}

function extractDualRootTokens(raw: string): [string, string] | null {
  const cleaned = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
    .trim();
  if (!cleaned) return null;
  const orSplit = cleaned
    .split(/\s*(?:\\text\{\s*or\s*\}|\bor\b)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (orSplit.length === 2) {
    return [orSplit[0], orSplit[1]];
  }
  const semiSplit = cleaned
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean);
  if (semiSplit.length === 2) {
    return [semiSplit[0], semiSplit[1]];
  }
  return null;
}

function isSaCoordinatePairCanonical(raw: string): boolean {
  const cleaned = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left\(/g, "(")
    .replace(/\\right\)/g, ")")
    .replace(/\\[;,]/g, " ")
    .trim();
  const m = cleaned.match(/^\(\s*([^;()]+?)\s*;\s*([^;()]+?)\s*\)$/);
  if (!m) return false;
  const xPart = m[1].trim();
  const yPart = m[2].trim();
  if (!xPart || !yPart) return false;
  if (/[A-Za-z]{2,}/.test((xPart + " " + yPart).replace(/\\[a-zA-Z]+/g, ""))) {
    return false;
  }
  return true;
}

function parseSaScalarOrFraction(raw: string, allowDecimalPoint = false): number | null {
  let s = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/\\,|\\ /g, "")
    .trim();
  if (!s) return null;
  if (!allowDecimalPoint && /\d+\.\d+/.test(s)) return null;
  s = expandLatexFractionsToSlash(s);
  s = s.replace(/\s+/g, "");
  while (hasMatchingOuterParens(s)) {
    s = s.slice(1, -1);
  }
  const fracMatch = s.match(/^([+-]?\d+(?:[.,]\d+)?)\/([+-]?\d+(?:[.,]\d+)?)$/);
  if (fracMatch) {
    const num = Number(fracMatch[1].replace(",", "."));
    const den = Number(fracMatch[2].replace(",", "."));
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) {
      return num / den;
    }
    return null;
  }
  const direct = Number(s.replace(",", "."));
  return Number.isFinite(direct) ? direct : null;
}

function parseSaCoordinatePair(
  raw: string,
  allowDecimalPoint = false
): [number, number] | null {
  let s = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left\(/g, "(")
    .replace(/\\right\)/g, ")")
    .replace(/\\[;,]/g, " ")
    .replace(/\{,\}/g, ",")
    .trim();
  if (!s) return null;
  if (s.startsWith("(") && s.endsWith(")")) {
    s = s.slice(1, -1).trim();
  }
  const parts = s.split(";").map((p) => p.trim());
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const xVal = parseSaScalarOrFraction(parts[0], allowDecimalPoint);
  const yVal = parseSaScalarOrFraction(parts[1], allowDecimalPoint);
  if (xVal === null || yVal === null) return null;
  return [xVal, yVal];
}

function parseLinearSideCoeffs(
  rawSide: string,
  allowDecimalPoint = false
): [number, number, number] | null {
  let s = rawSide
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\left|\\right/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/\\cdot|\\times|×/g, "*")
    .trim();
  if (!s) return null;
  if (!allowDecimalPoint && /\d+\.\d+/.test(s)) return null;
  s = expandLatexFractionsToSlash(s);
  // Normalize "(a/b)*x", "(a/b)x", "a/bx", "x/b"
  s = s.replace(/\s+/g, "");
  s = s.replace(/\(([+-]?\d+(?:,\d+)?)\/(\d+(?:,\d+)?)\)\*?([xy])/gi, "$1/$2*$3");
  s = s.replace(/([+-]?\d+(?:,\d+)?)\/(\d+(?:,\d+)?)\*?([xy])/gi, "$1/$2*$3");
  s = s.replace(/([+-]?)([xy])\/(\d+(?:,\d+)?)/gi, "$11/$3*$2");

  // Split into top-level additive terms
  const terms: string[] = [];
  let cur = "";
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    else if (depth === 0 && (ch === "+" || ch === "-") && i > 0) {
      if (cur) terms.push(cur);
      cur = ch;
      continue;
    }
    cur += ch;
  }
  if (cur) terms.push(cur);
  if (depth !== 0 || terms.length === 0) return null;

  let ax = 0;
  let by = 0;
  let c = 0;
  for (let t of terms) {
    t = t.replace(/^\+/, "");
    if (!t) return null;
    const varMatch = t.match(/^(.*?)\*?([xy])$/i);
    if (varMatch) {
      const coeffRaw = varMatch[1];
      const v = varMatch[2].toLowerCase();
      let coeffVal: number | null;
      if (coeffRaw === "" || coeffRaw === "+") coeffVal = 1;
      else if (coeffRaw === "-") coeffVal = -1;
      else coeffVal = parseSaScalarOrFraction(coeffRaw, allowDecimalPoint);
      if (coeffVal === null) return null;
      if (v === "x") ax += coeffVal;
      else by += coeffVal;
    } else {
      const numVal = parseSaScalarOrFraction(t, allowDecimalPoint);
      if (numVal === null) return null;
      c += numVal;
    }
  }
  return [ax, by, c];
}

function parseLinearEquationCoeffs(
  raw: string,
  allowDecimalPoint = false
): [number, number, number] | null {
  const cleaned = raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
    .trim();
  if (!cleaned || !cleaned.includes("=")) return null;
  if (/(?:\\text\{\s*or\s*\}|\bor\b)/i.test(cleaned)) return null;
  const parts = cleaned.split("=");
  if (parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) return null;
  const lhs = parseLinearSideCoeffs(parts[0], allowDecimalPoint);
  const rhs = parseLinearSideCoeffs(parts[1], allowDecimalPoint);
  if (!lhs || !rhs) return null;
  const ax = lhs[0] - rhs[0];
  const by = lhs[1] - rhs[1];
  const c = lhs[2] - rhs[2];
  if (Math.abs(ax) < 1e-9 && Math.abs(by) < 1e-9) return null;
  return [ax, by, c];
}

function areLinearEquationsEquivalent(
  a: [number, number, number],
  b: [number, number, number]
): boolean {
  const [a1, b1, c1] = a;
  const [a2, b2, c2] = b;
  const eps = 1e-6;
  const scale =
    Math.abs(b2) > eps
      ? b1 / b2
      : Math.abs(a2) > eps
      ? a1 / a2
      : 0;
  if (Math.abs(scale) <= eps) return false;
  return (
    Math.abs(a1 - scale * a2) <= eps &&
    Math.abs(b1 - scale * b2) <= eps &&
    Math.abs(c1 - scale * c2) <= eps
  );
}

function normalizeMcqLabelCompare(raw: string): string {
  return (raw || "")
    .trim()
    .replace(/\$/g, "")
    .replace(/\\(?:text|textrm|mathrm)\{([^{}]*)\}/g, "$1")
    .replace(/\\dfrac/g, "\\frac")
    .replace(/\{,\}/g, ",")
    .replace(/\\[;,]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function isFadedStepAnswerCorrect(
  studentInput: string,
  canonicalAnswer: string,
  opts?: {
    gradingMode?: string | null;
    uiInputType?: string | null;
    hasChoices?: boolean;
    fadedStepInputType?: string | null;
    fadedStepOptions?: MultipleChoiceOption[] | null;
    fadedStepChoices?: string[] | null;
  }
): boolean {
  const sTrim = studentInput.trim();
  const cTrim = canonicalAnswer.trim();
  if (!sTrim || !cTrim) return false;

  const explicitType = (opts?.fadedStepInputType || "").trim().toLowerCase();

  if (
    explicitType === "mcq" ||
    opts?.hasChoices ||
    (opts?.fadedStepOptions && opts.fadedStepOptions.length >= 2)
  ) {
    const optionsList: MultipleChoiceOption[] =
      opts?.fadedStepOptions && opts.fadedStepOptions.length >= 2
        ? opts.fadedStepOptions
        : (opts?.fadedStepChoices ?? []).map((lbl, idx) => ({
            option_id: String.fromCharCode(65 + idx),
            label_sa_latex: lbl,
          }));
    if (optionsList.length > 0) {
      const matchedCorrect = optionsList.find(
        (o) =>
          o.option_id.trim().toUpperCase() === cTrim.toUpperCase() ||
          normalizeMcqLabelCompare(o.label_sa_latex) ===
            normalizeMcqLabelCompare(cTrim)
      );
      if (matchedCorrect) {
        if (sTrim.toUpperCase() === matchedCorrect.option_id.trim().toUpperCase()) {
          return true;
        }
        return (
          normalizeMcqLabelCompare(sTrim) ===
          normalizeMcqLabelCompare(matchedCorrect.label_sa_latex)
        );
      }
    }
    return (
      sTrim.toLowerCase() === cTrim.toLowerCase() ||
      normalizeMcqLabelCompare(sTrim) === normalizeMcqLabelCompare(cTrim)
    );
  }

  // 0a. Coordinate pair (x ; y)
  if (explicitType === "coordinate" || isSaCoordinatePairCanonical(cTrim)) {
    const tPair = parseSaCoordinatePair(cTrim, true);
    const sPair = parseSaCoordinatePair(sTrim, false);
    if (!tPair || !sPair) return false;
    return (
      Math.abs(sPair[0] - tPair[0]) <= 1e-6 &&
      Math.abs(sPair[1] - tPair[1]) <= 1e-6
    );
  }

  // 0b. Straight-line equation (y = mx + c, y = mx, y = c, x = k)
  const targetLineCoeffs = parseLinearEquationCoeffs(cTrim, true);
  if (
    explicitType === "equation" ||
    (targetLineCoeffs !== null &&
      (Math.abs(targetLineCoeffs[0]) > 1e-9 ||
        Math.abs(targetLineCoeffs[1]) > 1e-9) &&
      (cTrim.includes("=") &&
        (Math.abs(targetLineCoeffs[0]) > 1e-9 && Math.abs(targetLineCoeffs[1]) > 1e-9
          ? true
          : sTrim.includes("="))))
  ) {
    if (!targetLineCoeffs) return false;
    const studentLineCoeffs = parseLinearEquationCoeffs(sTrim, false);
    if (!studentLineCoeffs) return false;
    return areLinearEquationsEquivalent(studentLineCoeffs, targetLineCoeffs);
  }

  if (sTrim === cTrim) return true;

  const mode = (opts?.gradingMode || "").toLowerCase();
  const ui = (opts?.uiInputType || "").toLowerCase();

  // 1. Set classification (order-independent set equality)
  if (mode === "set_classification" || ui === "multi_select_chips") {
    const sSet = normalizeSetTokens(sTrim);
    const cSet = normalizeSetTokens(cTrim);
    if (sSet.size === 0 || sSet.size !== cSet.size) return false;
    for (const item of cSet) {
      if (!sSet.has(item)) return false;
    }
    return true;
  }

  // 2. Integer bounds (two_box_bounds)
  if (mode === "integer_bounds" || ui === "two_box_bounds") {
    const sParts = sTrim.split(/[;,\s]+/).filter(Boolean);
    const cParts = cTrim.split(/[;,\s]+/).filter(Boolean);
    if (sParts.length === 2 && cParts.length === 2) {
      return (
        parseSaNumericScalar(sParts[0]) === parseSaNumericScalar(cParts[0]) &&
        parseSaNumericScalar(sParts[1]) === parseSaNumericScalar(cParts[1])
      );
    }
    return false;
  }

  // 2b. Dual-root quadratic faded step (order-independent `x = -5/2 or x = 4`, optional `∴`)
  const cCleanedForOr = cTrim
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
    .trim();
  if (/(?:\\text\{\s*or\s*\}|\bor\b)/i.test(cCleanedForOr)) {
    const cRoots = extractDualRootTokens(cTrim);
    const sRoots = extractDualRootTokens(sTrim);
    if (cRoots && sRoots) {
      const directMatch =
        isFadedStepAnswerCorrect(sRoots[0], cRoots[0], opts) &&
        isFadedStepAnswerCorrect(sRoots[1], cRoots[1], opts);
      const swappedMatch =
        isFadedStepAnswerCorrect(sRoots[0], cRoots[1], opts) &&
        isFadedStepAnswerCorrect(sRoots[1], cRoots[0], opts);
      return directMatch || swappedMatch;
    }
    return false;
  }

  // 3. Multi-part semicolon-separated faded answers (per_task / multi_part_inputs)
  if (cTrim.includes(";")) {
    const cParts = cTrim.split(";").map((p) => p.trim()).filter(Boolean);
    const sParts = sTrim.split(";").map((p) => p.trim()).filter(Boolean);
    if (cParts.length > 1 && sParts.length === cParts.length) {
      return cParts.every((cp, idx) =>
        isFadedStepAnswerCorrect(sParts[idx], cp, opts)
      );
    }
  }

  // Strip optional leading ∴ / \therefore and variable wrappers ("x = ", "= x")
  let effectiveCanonical = cTrim
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
    .trim();
  let effectiveStudent = sTrim
    .replace(/^\$+|\$+$/g, "")
    .replace(/^(?:∴|\\therefore\b|therefore\b)\s*/i, "")
    .trim();
  if (!effectiveCanonical.includes("=")) {
    if (/^(?:T_\{?[a-zA-Z0-9]+\}?|[a-zA-Z])?\s*=\s*(.+)$/i.test(effectiveStudent)) {
      effectiveStudent = effectiveStudent
        .replace(/^(?:T_\{?[a-zA-Z0-9]+\}?|[a-zA-Z])?\s*=\s*/i, "")
        .trim();
    } else if (/^(.+?)\s*=\s*[a-zA-Z]$/i.test(effectiveStudent)) {
      effectiveStudent = effectiveStudent
        .replace(/\s*=\s*[a-zA-Z]$/i, "")
        .trim();
    }
  } else {
    // Canonical is "x = k" (e.g. "$x = -3/2$"): strip matching variable wrapper on both sides
    const canonStripped = effectiveCanonical.replace(/^\$+|\$+$/g, "").trim();
    const canonVarMatch = canonStripped.match(/^[a-zA-Z]\s*=\s*(.+)$/);
    if (canonVarMatch) {
      effectiveCanonical = canonVarMatch[1].trim();
      const stuStripped = effectiveStudent.replace(/^\$+|\$+$/g, "").trim();
      if (/^[a-zA-Z]\s*=\s*(.+)$/.test(stuStripped)) {
        effectiveStudent = stuStripped.replace(/^[a-zA-Z]\s*=\s*/, "").trim();
      } else if (/^(.+?)\s*=\s*[a-zA-Z]$/.test(stuStripped)) {
        effectiveStudent = stuStripped.replace(/\s*=\s*[a-zA-Z]$/, "").trim();
      }
    }
  }

  // 4. Currency / numeric rounded (strips R, spaces, trailing ,00 / .00, accepts , or .)
  const sNum = parseSaNumericScalar(effectiveStudent);
  const cNum = parseSaNumericScalar(effectiveCanonical);
  if (sNum !== null && cNum !== null) {
    const tol =
      mode === "currency_rounded"
        ? 0.02 + 1e-9
        : mode === "numeric_rounded"
        ? 0.01 + 1e-9
        : 1e-6;
    if (Math.abs(sNum - cNum) <= tol) return true;
  }

  // 5. Single-select MCQ / conceptual choice labels (also handles text classifications across tabs)
  if (
    ui === "single_select_mcq" ||
    normalizeChoiceLabel(effectiveStudent) === normalizeChoiceLabel(effectiveCanonical)
  ) {
    if (normalizeChoiceLabel(sTrim) === normalizeChoiceLabel(cTrim)) {
      return true;
    }
    if (
      normalizeChoiceLabel(effectiveStudent) ===
      normalizeChoiceLabel(effectiveCanonical)
    ) {
      return true;
    }
  }

  // 6. Commutative factored-product equivalence (Wave 3D: HCF, grouping, DOTS, trinomials)
  const canonicalFactored = parseFactoredProductCanonical(effectiveCanonical);
  if (canonicalFactored !== null) {
    const studentFactored = parseFactoredProductCanonical(effectiveStudent);
    if (studentFactored !== null && studentFactored === canonicalFactored) {
      return true;
    }
    if (
      /[a-zA-Z]/.test(effectiveCanonical) &&
      /\([^()]*[+-][^()]*\)/.test(effectiveCanonical)
    ) {
      return false;
    }
  }

  // 6b. Commutative & sign-normalized rational/fraction equivalence (Wave 3E & Wave 4A)
  const canonicalRational = parseRationalCanonical(effectiveCanonical);
  if (canonicalRational !== null) {
    const studentRational = parseRationalCanonical(effectiveStudent);
    if (studentRational !== null && studentRational === canonicalRational) {
      return true;
    }
    if (/[a-zA-Z]/.test(effectiveCanonical)) {
      return false;
    }
  }

  return (
    normalizeMathExpression(effectiveStudent) ===
    normalizeMathExpression(effectiveCanonical)
  );
}

function isSetClassificationCanonical(canonical: string): boolean {
  const parts = canonical
    .trim()
    .replace(/^\[|\]$/g, "")
    .split(/[;,]/)
    .map((p) => p.trim().replace(/^\$+|\$+$/g, "").trim())
    .filter(Boolean);
  return (
    parts.length > 0 &&
    parts.every((tok) => tok.toLowerCase() in SET_TOKEN_ALIASES)
  );
}

function isTwoBoxBoundsCanonical(
  canonical: string,
  examplePrompt: string
): boolean {
  const parts = canonical.trim().split(/[;,\s]+/).filter(Boolean);
  return (
    parts.length === 2 &&
    parseSaNumericScalar(parts[0]) !== null &&
    parseSaNumericScalar(parts[1]) !== null &&
    /\\sqrt/.test(examplePrompt)
  );
}

interface FetchedExampleTabEntry {
  workedExample: InteractiveWorkedExample | null;
  twinExample: InteractiveWorkedExample | null;
  topicTitle?: string | null;
  lessonMarkdown?: string | null;
  uiInputType?: UiInputType | string | null;
  gradingMode?: string | null;
}

// ---------------------------------------------------------------------------
// Wave 1+ Input Widget Metadata, Calculator Badge, Variable Ledger & Solutions
// ---------------------------------------------------------------------------

const NUMBER_SET_CHIPS: {
  value: string;
  latex: string;
  subtitle: string;
}[] = [
  { value: "N", latex: "$\\mathbb{N}$", subtitle: "Natural" },
  { value: "N0", latex: "$\\mathbb{N}_0$", subtitle: "Whole" },
  { value: "Z", latex: "$\\mathbb{Z}$", subtitle: "Integers" },
  { value: "Q", latex: "$\\mathbb{Q}$", subtitle: "Rational" },
  { value: "Q'", latex: "$\\mathbb{Q}'$", subtitle: "Irrational" },
  { value: "R", latex: "$\\mathbb{R}$", subtitle: "Real" },
  { value: "Non-Real", latex: "Non-Real", subtitle: "Even root of −" },
  { value: "Undefined", latex: "Undefined", subtitle: "Divide by 0" },
];

function resolveUiInputType(bundle: GeneratedProblemBundle): UiInputType {
  const rawResponseType = (bundle.response_type || "").toLowerCase();
  const raw = (bundle.ui_input_type || "").toLowerCase();
  if (
    rawResponseType === "sketch_with_self_check" ||
    raw === "sketch_with_self_check"
  ) {
    return "sketch_with_self_check";
  }
  if (
    raw === "multi_select_chips" ||
    raw === "two_box_bounds" ||
    raw === "single_select_mcq" ||
    raw === "multi_part_inputs" ||
    raw === "multi_line_steps" ||
    raw === "statement_reason_picker" ||
    raw === "math_input"
  ) {
    return raw;
  }
  if (raw === "mcq" || raw === "multiple_choice") {
    return "single_select_mcq";
  }
  if (
    !raw &&
    bundle.sketch_prompt &&
    bundle.sketch_prompt.anchors.length > 0
  ) {
    return "sketch_with_self_check";
  }
  if (
    !raw &&
    bundle.statement_reason_spec &&
    bundle.statement_reason_spec.rows.length > 0
  ) {
    return "statement_reason_picker";
  }
  if (bundle.mc_options && bundle.mc_options.length > 0) {
    return "single_select_mcq";
  }
  return "math_input";
}

interface MultiLineStepGuide {
  expectedSteps: number;
  minSteps?: number;
  maxSteps?: number;
  mode: MultiLineStepMode;
  targetVar: string;
  acceptBareFinal?: boolean;
  instructionLabel: string;
  hints: string[];
  placeholder: string;
}

function extractEquationMathSpans(prompt: string): string[] {
  if (!prompt) return [];
  const mathSpans: string[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(prompt)) !== null) {
    const inner = (match[1] ?? match[2] ?? "").trim();
    if (inner) mathSpans.push(inner);
  }
  if (mathSpans.length === 0) {
    return [prompt];
  }
  const eqSpans = mathSpans.filter((span) => span.includes("="));
  return eqSpans.length > 0 ? eqSpans : mathSpans;
}

function deriveMultiLineStepGuide(
  bundle: GeneratedProblemBundle
): MultiLineStepGuide {
  const expectedSteps = Math.max(2, bundle.expected_arity || 3);

  // Wave 3B: Numeric Patterns general rule (d = ..., c = ..., dn + c) & equation steps
  if (bundle.node_id === "gr9_pat_002") {
    const lowPrompt = (bundle.prompt_sa_latex || "").toLowerCase();
    const lowTask = (bundle.task_id || "").toLowerCase();
    const isSolveForN =
      lowTask.includes("solve") ||
      lowTask.includes("position") ||
      lowTask.includes("find_n") ||
      lowTask.includes("term_num") ||
      /\bwhich term\b|\bterm number\b|\bvalue of \$?n\$?|\bfind \$?n\$?|\bposition\b/.test(
        lowPrompt
      );
    const steps = bundle.expected_arity || 3;
    if (isSolveForN) {
      return {
        expectedSteps: steps,
        mode: "equation_n",
        targetVar: "n",
        instructionLabel: "strictly one = per line, ending with n = ...",
        hints: [
          "Line 1: Set up equation (dn + c = Tₙ)",
          "Line 2: Isolate the n-term",
          "Line 3: Final n = ...",
        ],
        placeholder: "e.g.\n4n - 1 = 59\n4n = 60\nn = 15",
      };
    }
    return {
      expectedSteps: steps,
      mode: "pattern_rule",
      targetVar: "n",
      instructionLabel:
        "Line 1: d = ..., Line 2: c = ..., Line 3: general rule (dn + c)",
      hints: [
        "Line 1: d = constant difference",
        "Line 2: c = T₁ − d",
        "Line 3: General rule (dn + c)",
      ],
      placeholder: "e.g.\nd = 4\nc = -1\n4n - 1",
    };
  }

  // Wave 3B: Functions & Relationships inverse-operation steps
  if (bundle.node_id === "gr9_fnc_001") {
    const lowPrompt = (bundle.prompt_sa_latex || "").toLowerCase();
    const lowTask = (bundle.task_id || "").toLowerCase();
    const isForwardY =
      lowTask.includes("output") ||
      lowTask.includes("forward") ||
      (/\bfind (?:the )?(?:output|\$?y\$?)\b/.test(lowPrompt) &&
        !/\binput\b|\bfind \$?x\$?/.test(lowPrompt));
    const steps = bundle.expected_arity || 3;
    if (isForwardY) {
      return {
        expectedSteps: steps,
        mode: "inverse_ops",
        targetVar: "y",
        instructionLabel: "strictly one = per line, ending with y = ...",
        hints: [
          "Line 1: Substitute the input value",
          "Line 2: Simplify multiplication / brackets",
          "Line 3: Final y = ...",
        ],
        placeholder: "e.g.\ny = 3(4) - 5\ny = 12 - 5\ny = 7",
      };
    }
    return {
      expectedSteps: steps,
      mode: "inverse_ops",
      targetVar: "x",
      instructionLabel:
        "strictly one = per line (inverse operations), ending with x = ...",
      hints: [
        "Line 1: Set function rule equal to output",
        "Line 2: Apply inverse operation (+ / −)",
        "Line 3: Divide / multiply to get x = ...",
      ],
      placeholder: "e.g.\n3x - 5 = 16\n3x = 21\nx = 7",
    };
  }

  // Wave 3C: Algebraic Expressions multi-step expansion, simplification & polynomial division
  if (bundle.node_id === "gr9_alg_002") {
    const taskId = bundle.task_id || "";
    const lowPrompt = (bundle.prompt_sa_latex || "").toLowerCase();
    const isNestedBracket =
      taskId === "alg_nested_bracket_minus_trap" ||
      lowPrompt.includes("nested brackets");
    if (isNestedBracket) {
      const steps = Math.max(3, bundle.expected_arity || 3);
      return {
        expectedSteps: steps,
        mode: "algebraic_steps",
        targetVar: "",
        instructionLabel:
          "one simplification step per line (at most one = per line)",
        hints: [
          "Line 1: Expand the inner bracket",
          "Line 2: Collect like terms inside the bracket",
          "Line 3: Multiply by the outside monomial (final expression)",
        ],
        placeholder: "e.g.\n2x[3x - x - 5]\n2x(2x - 5)\n4x^2 - 10x",
      };
    }
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_steps",
      targetVar: "",
      instructionLabel:
        "one simplification step per line (at most one = per line)",
      hints:
        steps === 2
          ? [
              "Line 1: Expand all brackets / products",
              "Line 2: Collect like terms (final expression)",
            ]
          : [
              "Line 1: Apply distributive law / expand products",
              "Line 2: Simplify signs and group like terms",
              "Final line: Simplified algebraic expression",
            ],
      placeholder: "e.g.\n2a^2b + 3ab - a^2b + ab\na^2b + 4ab",
    };
  }

  if (bundle.node_id === "gr9_alg_003") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_steps",
      targetVar: "",
      instructionLabel:
        "one simplification step per line (at most one = per line)",
      hints:
        steps === 2
          ? [
              "Line 1: Expand each product carefully (watch negative signs)",
              "Line 2: Collect like terms (final expression)",
            ]
          : [
              "Line 1: Expand each bracket / binomial product",
              "Line 2: Distribute any negative signs and group like terms",
              "Final line: Simplified algebraic expression",
            ],
      placeholder: "e.g.\nx^2 - 4x + 3x - 12\nx^2 - x - 12",
    };
  }

  if (bundle.node_id === "gr9_alg_005") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_steps",
      targetVar: "",
      instructionLabel:
        "one simplification step per line (at most one = per line)",
      hints:
        steps === 2
          ? [
              "Line 1: Split each numerator term over the denominator",
              "Line 2: Simplify each term (positive exponents)",
            ]
          : [
              "Line 1: Split each numerator term over the denominator",
              "Line 2: Divide coefficients and subtract exponents",
              "Final line: Simplified expression (positive exponents)",
            ],
      placeholder: "e.g.\n4x^3/x^2 - 6x^2/x^2 - 2/x^2\n4x - 6 - 2/x^2",
    };
  }

  // Wave 3D: Grade 9 Factorisation multi-step working (grouping, DOTS, trinomials)
  if (bundle.node_id === "gr9_alg_007") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    const taskId = bundle.task_id || "";
    if (taskId === "grp_sign_change_bracket") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Apply the sign-change rule to match the brackets",
          "Line 2: Extract the common bracket (final completely factorised product)",
        ],
        placeholder: "e.g.\n3a(x - 4) - 5b(x - 4)\n(x - 4)(3a - 5b)",
      };
    }
    if (taskId === "grp_four_terms_in_pairs") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Mini-factorise each pair to expose the common bracket",
          "Line 2: Extract the common bracket (final completely factorised product)",
        ],
        placeholder: "e.g.\n2x(x + 3) - 3(x + 3)\n(x + 3)(2x - 3)",
      };
    }
    if (taskId === "grp_commutative_addition_trap") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Rewrite (b + a) as (a + b) — no outside sign change",
          "Line 2: Extract the common bracket (final completely factorised product)",
        ],
        placeholder: "e.g.\n5m(a + b) - 3(a + b)\n(a + b)(5m - 3)",
      };
    }
    return {
      expectedSteps: steps,
      mode: "factorisation_steps",
      targetVar: "",
      instructionLabel:
        "one factorisation step per line (at most one = per line)",
      hints: [
        "Line 1: Intermediate grouping or sign-change step",
        "Line 2: Final completely factorised product",
      ],
      placeholder: "e.g.\n2x(x + 3) - 3(x + 3)\n(x + 3)(2x - 3)",
    };
  }

  if (bundle.node_id === "gr9_alg_008") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    const taskId = bundle.task_id || "";
    if (taskId === "dots_hcf_first_steps") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Extract the HCF first",
          "Line 2: Apply Difference of Two Squares (final completely factorised product)",
        ],
        placeholder: "e.g.\n3(x^2 - 9)\n3(x + 3)(x - 3)",
      };
    }
    if (taskId === "dots_repeated_fourth_power") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Apply Difference of Two Squares once",
          "Line 2: Keep sum of squares & factorise difference again (final product)",
        ],
        placeholder: "e.g.\n(x^2 + 4)(x^2 - 4)\n(x^2 + 4)(x + 2)(x - 2)",
      };
    }
    return {
      expectedSteps: steps,
      mode: "factorisation_steps",
      targetVar: "",
      instructionLabel:
        "one factorisation step per line (at most one = per line)",
      hints: [
        "Line 1: Extract HCF or first Difference of Two Squares step",
        "Line 2: Final completely factorised product",
      ],
      placeholder: "e.g.\n3(x^2 - 9)\n3(x + 3)(x - 3)",
    };
  }

  if (bundle.node_id === "gr9_alg_009") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    const taskId = bundle.task_id || "";
    if (taskId === "tri_hcf_first_monic") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Extract the numerical HCF first",
          "Line 2: Factorise the monic trinomial & keep HCF outside (final product)",
        ],
        placeholder: "e.g.\n2(x^2 + 5x + 6)\n2(x + 3)(x + 2)",
      };
    }
    if (taskId === "tri_neg_leading_reordered") {
      return {
        expectedSteps: steps,
        mode: "factorisation_steps",
        targetVar: "",
        instructionLabel:
          "one factorisation step per line (at most one = per line)",
        hints: [
          "Line 1: Reorder in descending powers & extract -1",
          "Line 2: Factorise the monic trinomial & keep the minus sign outside",
        ],
        placeholder: "e.g.\n-(x^2 - 2x - 15)\n-(x - 5)(x + 3)",
      };
    }
    return {
      expectedSteps: steps,
      mode: "factorisation_steps",
      targetVar: "",
      instructionLabel:
        "one factorisation step per line (at most one = per line)",
      hints: [
        "Line 1: Extract HCF (or -1) to reveal a monic trinomial",
        "Line 2: Final completely factorised product",
      ],
      placeholder: "e.g.\n2(x^2 + 5x + 6)\n2(x + 3)(x + 2)",
    };
  }

  // Wave 3E: Grade 9 Algebraic Fractions multi-step working (simplify, multiply/divide, monomial & binomial LCD)
  if (bundle.node_id === "gr9_alg_010") {
    const taskId = bundle.task_id || "";
    if (taskId === "simp_hcf_over_monomial") {
      return {
        expectedSteps: 2,
        minSteps: 2,
        maxSteps: 3,
        mode: "algebraic_fraction_steps",
        targetVar: "",
        instructionLabel:
          "one simplification step per line (factor out the monomial HCF first, then cancel)",
        hints: [
          "Line 1: Factor out the monomial HCF from the numerator (e.g. (3x(x - 2))/(3x))",
          "Line 2: Cancel the common monomial factor (final simplified expression)",
        ],
        placeholder: "e.g.\n(3x(x - 2))/(3x)\nx - 2",
      };
    }
    if (taskId === "simp_hcf_trinomial_over_hcf_dots") {
      return {
        expectedSteps: 2,
        minSteps: 2,
        maxSteps: 4,
        mode: "algebraic_fraction_steps",
        targetVar: "",
        instructionLabel:
          "one simplification step per line (intermediate HCF & DOTS factorisation lines are accepted)",
        hints: [
          "Line 1: Extract the HCF from numerator and denominator (or factorise fully)",
          "Line 2: Factorise the remaining trinomial and Difference of Two Squares",
          "Final line: Cancel common factors (final simplified fraction)",
        ],
        placeholder:
          "e.g.\n(4(x + 3)(x - 5))/(8(x^2 - 25))\n(4(x + 3)(x - 5))/(8(x + 5)(x - 5))\n(x + 3)/(2(x + 5))",
      };
    }
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      minSteps: 2,
      maxSteps: Math.max(4, steps + 2),
      mode: "algebraic_fraction_steps",
      targetVar: "",
      instructionLabel:
        "one simplification step per line (use brackets around numerators and denominators)",
      hints:
        steps >= 3
          ? [
              "Line 1: Extract HCF or apply the sign-change rule",
              "Line 2: Factorise numerator and denominator completely",
              "Line 3: Cancel common factors (final simplified fraction)",
            ]
          : [
              "Line 1: Factorise numerator and denominator completely",
              "Line 2: Cancel common factors (final simplified fraction)",
            ],
      placeholder:
        steps >= 3
          ? "e.g.\n2(x^2 - 9)/(2(x - 3))\n(2(x + 3)(x - 3))/(2(x - 3))\nx + 3"
          : "e.g.\n((x + 3)(x - 2))/((x - 2)(x + 1))\n(x + 3)/(x + 1)",
    };
  }

  if (bundle.node_id === "gr9_alg_011") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    const taskId = (bundle.task_id || "").toLowerCase();
    const lowPrompt = (bundle.prompt_sa_latex || "").toLowerCase();
    const isDivision =
      taskId.includes("div") ||
      lowPrompt.includes("\\div") ||
      lowPrompt.includes("÷") ||
      lowPrompt.includes("divide");
    if (isDivision) {
      return {
        expectedSteps: steps,
        mode: "algebraic_fraction_steps",
        targetVar: "",
        instructionLabel:
          "one step per line (invert and multiply, factorise, then cancel)",
        hints:
          steps >= 3
            ? [
                "Line 1: Invert the second fraction and change ÷ to ×",
                "Line 2: Factorise all numerators and denominators completely",
                "Line 3: Cancel common factors (final simplified fraction)",
              ]
            : [
                "Line 1: Invert the second fraction, change ÷ to ×, and factorise",
                "Line 2: Cancel common factors (final simplified fraction)",
              ],
        placeholder:
          steps >= 3
            ? "e.g.\n(x^2 - 4)/(3x) * (6x^2)/(x + 2)\n((x + 2)(x - 2))/(3x) * (6x^2)/(x + 2)\n2x(x - 2)"
            : "e.g.\n((x + 2)(x - 2))/(3x) * (6x^2)/(x + 2)\n2x(x - 2)",
      };
    }
    return {
      expectedSteps: steps,
      mode: "algebraic_fraction_steps",
      targetVar: "",
      instructionLabel:
        "one step per line (factorise completely before cancelling common factors)",
      hints:
        steps >= 3
          ? [
              "Line 1: Factorise all numerators and denominators completely",
              "Line 2: Cancel common factors across numerators and denominators",
              "Line 3: Write the final simplified fraction",
            ]
          : [
              "Line 1: Factorise all numerators and denominators completely",
              "Line 2: Cancel common factors (final simplified fraction)",
            ],
      placeholder:
        "e.g.\n((x + 2)(x - 2))/(2x) * (4x)/(x - 2)\n2(x + 2)",
    };
  }

  if (bundle.node_id === "gr9_alg_012") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_fraction_steps",
      targetVar: "",
      instructionLabel:
        "one step per line (rewrite over the LCD, combine numerators, simplify)",
      hints:
        steps >= 3
          ? [
              "Line 1: Rewrite each fraction over the Lowest Common Denominator (LCD)",
              "Line 2: Combine numerators over the LCD (watch negative signs)",
              "Line 3: Expand, collect like terms, and simplify (final fraction)",
            ]
          : [
              "Line 1: Combine numerators over the Lowest Common Denominator (LCD)",
              "Line 2: Collect like terms and simplify (final fraction)",
            ],
      placeholder:
        steps >= 3
          ? "e.g.\n(3(x + 1))/(6x) - (2(x - 2))/(6x)\n(3x + 3 - 2x + 4)/(6x)\n(x + 7)/(6x)"
          : "e.g.\n(3(x + 1) - 2(x - 2))/(6x)\n(x + 7)/(6x)",
    };
  }

  if (bundle.node_id === "gr9_alg_013") {
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_fraction_steps",
      targetVar: "",
      instructionLabel:
        "one step per line (use outer brackets around factored denominators, e.g. ((x + 2)(x - 1)))",
      hints:
        steps >= 3
          ? [
              "Line 1: Combine numerators over the binomial LCD",
              "Line 2: Expand the numerator carefully (watch minus signs)",
              "Line 3: Collect like terms and keep the denominator factorised",
            ]
          : [
              "Line 1: Combine numerators over the binomial LCD",
              "Line 2: Expand, collect like terms (keep denominator factorised)",
            ],
      placeholder:
        steps >= 3
          ? "e.g.\n(2(x - 1) + 3(x + 2))/((x + 2)(x - 1))\n(2x - 2 + 3x + 6)/((x + 2)(x - 1))\n(5x + 4)/((x + 2)(x - 1))"
          : "e.g.\n(2(x - 1) + 3(x + 2))/((x + 2)(x - 1))\n(5x + 4)/((x + 2)(x - 1))",
    };
  }

  if (bundle.node_id.startsWith("gr9_alg_")) {
    const steps = Math.max(2, bundle.expected_arity || 2);
    return {
      expectedSteps: steps,
      mode: "algebraic_steps",
      targetVar: "",
      instructionLabel:
        "one simplification step per line (at most one = per line)",
      hints: [
        `Write ${steps} simplification steps (one per line)`,
        "At most one '=' sign per line",
        "End with the simplified expression",
      ],
      placeholder: "e.g.\n3a^2b - 2ab + a^2b\n4a^2b - 2ab",
    };
  }

  // Wave 4A: Grade 9 Algebraic Equations multi-step linear & variable-denominator solving
  if (bundle.node_id === "gr9_equ_001") {
    const taskId = (bundle.task_id || "").toLowerCase();
    const rawPrompt = bundle.prompt_sa_latex || "";
    const lowPrompt = rawPrompt.toLowerCase();
    const equationSpans = extractEquationMathSpans(rawPrompt);
    const equationHasSquareBrackets = equationSpans.some((span) =>
      span.includes("[")
    );
    const equationHasBrackets =
      equationSpans.length > 0
        ? equationSpans.some(
            (span) => span.includes("(") || span.includes("[")
          )
        : taskId.includes("bracket");
    const isNestedBrackets =
      taskId === "solve_linear_nested_brackets" ||
      lowPrompt.includes("nested brackets") ||
      equationHasSquareBrackets;

    if (isNestedBrackets) {
      const steps = Math.max(4, bundle.expected_arity || 4);
      return {
        expectedSteps: steps,
        mode: "equation_x",
        targetVar: "x",
        acceptBareFinal: true,
        instructionLabel:
          "one equation step per line (square [...] and round (...) brackets are interchangeable; final line accepts x = k, k = x, or k)",
        hints: [
          "Line 1: Expand the inner bracket inside [...] or (...)",
          "Line 2: Collect like terms inside the outer bracket",
          "Line 3: Expand the outer bracket and collect x-terms & constants",
          "Line 4: Final solution (x = k, k = x, or bare k)",
        ],
        placeholder:
          "e.g.\n2[3x - x - 4] = 12\n2(2x - 4) = 12\n4x = 20\nx = 5",
      };
    }

    const steps = Math.max(2, bundle.expected_arity || 3);
    return {
      expectedSteps: steps,
      mode: "equation_x",
      targetVar: "x",
      acceptBareFinal: true,
      instructionLabel:
        "strictly one = per line (final line accepts x = k, k = x, or k)",
      hints: !equationHasBrackets
        ? steps === 2
          ? [
              "Line 1: Collect x-terms on one side and constants on the other",
              "Line 2: Final solution (x = k, k = x, or bare k)",
            ]
          : [
              "Line 1: Group x-terms on one side and constants on the other",
              "Line 2: Collect like terms on both sides",
              "Line 3: Final solution (x = k, k = x, or bare k)",
            ]
        : steps === 2
        ? [
            "Line 1: Expand brackets carefully (watch minus signs)",
            "Line 2: Final solution (x = k, k = x, or bare k)",
          ]
        : steps === 3
        ? [
            "Line 1: Expand brackets carefully (watch minus signs)",
            "Line 2: Collect x-terms on one side and constants on the other",
            "Line 3: Final solution (x = k, k = x, or bare k)",
          ]
        : [
            "Line 1: Expand inner brackets ([...] and (...) interchangeable)",
            "Line 2: Simplify inside brackets or expand remaining brackets",
            "Line 3: Collect x-terms on one side and constants on the other",
            "Line 4: Final solution (x = k, k = x, or bare k)",
          ],
      placeholder: !equationHasBrackets
        ? steps === 2
          ? "e.g.\n3x = 12\nx = 4"
          : "e.g.\n5x - 2x = 9 + 6\n3x = 15\nx = 5"
        : steps === 2
        ? "e.g.\n2x + 6 = 10\nx = 2"
        : steps === 3
        ? "e.g.\n2x + 6 = 5x - 9\n-3x = -15\nx = 5"
        : "e.g.\n2[3x - x - 4] = 12\n2(2x - 4) = 12\n4x = 20\nx = 5",
    };
  }

  if (bundle.node_id === "gr9_equ_002") {
    const steps = Math.max(2, bundle.expected_arity || 3);
    return {
      expectedSteps: steps,
      mode: "equation_x",
      targetVar: "x",
      acceptBareFinal: true,
      instructionLabel:
        "strictly one = per line (multiply every term by the LCD; final line accepts x = k, k = x, or k)",
      hints:
        steps === 2
          ? [
              "Line 1: Multiply every term by the LCD to clear fractions",
              "Line 2: Final solution (x = k, k = x, or bare k)",
            ]
          : steps === 3
          ? [
              "Line 1: Multiply every term by the LCD (bracket numerators)",
              "Line 2: Expand brackets and collect x-terms & constants",
              "Line 3: Final solution (x = k, k = x, or bare k)",
            ]
          : [
              "Line 1: Multiply every term by the LCD (including whole numbers)",
              "Line 2: Expand brackets carefully (watch minus signs)",
              "Line 3: Collect x-terms on one side and constants on the other",
              "Line 4: Final solution (x = k, k = x, or bare k)",
            ],
      placeholder:
        steps === 2
          ? "e.g.\n3x + 4 = 19\nx = 5"
          : steps === 3
          ? "e.g.\n3(x + 2) - 2(x - 1) = 12\nx + 8 = 12\nx = 4"
          : "e.g.\n3(x + 2) - 2(x - 1) = 12\n3x + 6 - 2x + 2 = 12\nx + 8 = 12\nx = 4",
    };
  }

  if (bundle.node_id === "gr9_equ_003") {
    const steps = Math.max(3, bundle.expected_arity || 3);
    return {
      expectedSteps: steps,
      minSteps: Math.max(3, steps),
      maxSteps: Math.max(5, steps + 2),
      mode: "equation_x",
      targetVar: "x",
      acceptBareFinal: true,
      instructionLabel:
        "state the restriction on Line 1 (x ≠ ...), then one equation per line (final line accepts x = k, k = x, or k)",
      hints:
        steps <= 3
          ? [
              "Line 1: State the domain restriction (e.g. x ≠ 2)",
              "Line 2: Multiply both sides by the variable LCD to clear denominators",
              "Final line: Solve for x (x = k, k = x, or bare k; verify against restriction)",
            ]
          : [
              "Line 1: State the domain restriction (e.g. x ≠ 2)",
              "Line 2: Multiply every term by the variable LCD",
              "Line 3: Expand and collect x-terms & constants",
              "Final line: Solve for x (x = k, k = x, or bare k; verify against restriction)",
            ],
      placeholder:
        steps <= 3
          ? "e.g.\nx ≠ 2\n3(x - 2) = 12\nx = 6"
          : "e.g.\nx ≠ 1\n2(x + 3) = 5(x - 1) - 1\n2x + 6 = 5x - 6\nx = 4",
    };
  }

  if (bundle.node_id === "gr9_equ_004") {
    const steps = Math.max(3, bundle.expected_arity || 4);
    return {
      expectedSteps: steps,
      minSteps: Math.max(3, steps - 1),
      maxSteps: Math.max(6, steps + 2),
      mode: "quadratic_steps",
      targetVar: "x",
      acceptBareFinal: false,
      instructionLabel:
        "write standard/factored form = 0, then split factors with 'or' on the same line (e.g. 2x + 1 = 0 or x - 3 = 0)",
      hints: [
        "Line 1: Standard form = 0 (rearrange if needed)",
        "Line 2: Factorise completely (e.g. (2x + 1)(x - 3) = 0)",
        "Line 3: Zero-product rule (e.g. 2x + 1 = 0 or x - 3 = 0)",
        "Final line: Both roots (e.g. ∴ x = -1/2 or x = 3)",
      ],
      placeholder:
        "e.g.\n(2x + 1)(x - 3) = 0\n2x + 1 = 0 or x - 3 = 0\n∴ 2x = -1 or x = 3\n∴ x = -1/2 or x = 3",
    };
  }

  if (bundle.node_id.startsWith("gr9_equ_")) {
    const steps = Math.max(2, bundle.expected_arity || 3);
    return {
      expectedSteps: steps,
      mode: "equation_x",
      targetVar: "x",
      acceptBareFinal: true,
      instructionLabel:
        "strictly one = per line (final line accepts x = k, k = x, or k)",
      hints: [
        `Write ${steps} equation steps (one per line)`,
        "Strictly one '=' sign per line",
        "End with x = k, k = x, or bare k",
      ],
      placeholder: "e.g.\n2x + 4 = 10\n2x = 6\nx = 3",
    };
  }

  switch (bundle.task_id) {
    case "exp_eq_basic_or_linear_exponent":
      if (expectedSteps === 2) {
        return {
          expectedSteps,
          mode: "equation_x",
          targetVar: "x",
          instructionLabel: "strictly one = per line, ending with x = ...",
          hints: [
            "Line 1: Match the bases",
            "Line 2: Equate the exponents (Final x = ...)",
          ],
          placeholder: "e.g.\n3^x = 3^5\nx = 5",
        };
      }
      return {
        expectedSteps,
        mode: "equation_x",
        targetVar: "x",
        instructionLabel: "strictly one = per line, ending with x = ...",
        hints: [
          "Line 1: Match the bases",
          "Line 2: Equate the exponents",
          "Line 3: Final x = ...",
        ],
        placeholder: "e.g.\n2^(x + 1) = 2^4\nx + 1 = 4\nx = 3",
      };
    case "exp_eq_fraction_negative_exponent":
      if (expectedSteps === 2) {
        return {
          expectedSteps,
          mode: "equation_x",
          targetVar: "x",
          instructionLabel: "strictly one = per line, ending with x = ...",
          hints: [
            "Line 1: Match the bases",
            "Line 2: Equate the exponents (Final x = ...)",
          ],
          placeholder: "e.g.\n3^x = 3^(-2)\nx = -2",
        };
      }
      return {
        expectedSteps,
        mode: "equation_x",
        targetVar: "x",
        instructionLabel: "strictly one = per line, ending with x = ...",
        hints: [
          "Line 1: Write denominator as power (1/a^k)",
          "Line 2: Rewrite with negative exponent (a^-k)",
          "Line 3: Final x = ...",
        ],
        placeholder: "e.g.\n5^x = 1/5^3\n5^x = 5^-3\nx = -3",
      };
    case "exp_eq_with_coefficient":
      if (expectedSteps === 3) {
        return {
          expectedSteps,
          mode: "equation_x",
          targetVar: "x",
          instructionLabel: "strictly one = per line, ending with x = ...",
          hints: [
            "Line 1: Divide both sides by the coefficient",
            "Line 2: Match the bases",
            "Line 3: Equate the exponents (Final x = ...)",
          ],
          placeholder: "e.g.\n5^x = 125\n5^x = 5^3\nx = 3",
        };
      }
      return {
        expectedSteps,
        mode: "equation_x",
        targetVar: "x",
        instructionLabel: "strictly one = per line, ending with x = ...",
        hints: [
          "Line 1: Divide both sides by the coefficient",
          "Line 2: Match the bases",
          "Line 3: Equate the exponents",
          "Line 4: Final x = ...",
        ],
        placeholder: "e.g.\n5^(x + 1) = 125\n5^(x + 1) = 5^3\nx + 1 = 3\nx = 2",
      };
    case "exp_eq_change_both_bases":
      return {
        expectedSteps,
        mode: "equation_x",
        targetVar: "x",
        instructionLabel: "strictly one = per line, ending with x = ...",
        hints: [
          "Line 1: Rewrite both bases as prime powers",
          "Line 2: Multiply the exponents",
          "Line 3: Equate exponents",
          "Line 4: Final x = ...",
        ],
        placeholder:
          "e.g.\n(2^2)^(x + 1) = 2^5\n2^(2x + 2) = 2^5\n2x + 2 = 5\nx = 3/2",
      };
    default:
      return {
        expectedSteps,
        mode: "equation_x",
        targetVar: "x",
        instructionLabel: "strictly one = per line, ending with x = ...",
        hints: [
          `Write ${expectedSteps} steps (one per line)`,
          "One '=' sign per line",
          "End with x = ...",
        ],
        placeholder:
          "Write one equation step per line (strictly one '=' per line)\nEnd with x = ...",
      };
  }
}

function deriveGeneralMathStepGuide(
  bundle: GeneratedProblemBundle
): MultiLineStepGuide {
  if (
    bundle.task_id === "state_restriction_value" ||
    (bundle.node_id === "gr9_equ_003" && bundle.expect_integer)
  ) {
    return {
      expectedSteps: 2,
      minSteps: 2,
      maxSteps: 4,
      mode: "equation_x",
      targetVar: "x",
      acceptBareFinal: true,
      instructionLabel:
        "set the denominator equal to 0, then state the excluded value of x",
      hints: [
        "Line 1: Set the denominator equal to 0 (e.g. x - 3 = 0)",
        "Line 2: State the excluded value of x (e.g. x ≠ 3 or 3)",
      ],
      placeholder: "e.g.\nx - 3 = 0\n3",
    };
  }

  if (
    bundle.node_id.startsWith("gr9_equ_") ||
    bundle.node_id.startsWith("gr9_alg_") ||
    bundle.node_id === "gr9_exp_004" ||
    bundle.node_id === "gr9_pat_002" ||
    bundle.node_id === "gr9_fnc_001" ||
    bundle.node_id === "gr8_pfa_009" ||
    bundle.node_id === "gr9_pfa_014"
  ) {
    return deriveMultiLineStepGuide(bundle);
  }

  const expectedSteps = Math.max(2, bundle.expected_arity || 3);
  return {
    expectedSteps,
    minSteps: 2,
    maxSteps: Math.max(4, expectedSteps + 2),
    mode: "algebraic_steps",
    targetVar: "",
    acceptBareFinal: true,
    instructionLabel:
      "write each working step on its own line, ending with your final answer",
    hints: [
      "Line 1: Substitute values or apply the first rule",
      "Line 2: Simplify step by step",
      "Final line: Write your final answer",
    ],
    placeholder: "Write one step per line\nEnd with your final answer",
  };
}

function extractSurdLatexFromPrompt(prompt: string): string {
  const match = prompt.match(/\$\\sqrt(?:\[\d+\])?\{[^}]+\}\$/);
  if (match) return match[0];
  const bare = prompt.match(/\\sqrt(?:\[\d+\])?\{[^}]+\}/);
  if (bare) return `$${bare[0]}$`;
  return "$\\sqrt{n}$";
}

interface MultiPartFieldMeta {
  letter: string;
  label: string;
  placeholder: string;
  helperText?: string;
  multiline?: boolean;
  rows?: number;
  expectedSteps?: number;
  minSteps?: number;
  maxSteps?: number;
  quickChoices?: string[];
  currencyPrefix?: boolean;
  unitHint?: string;
  showMathPreview?: boolean;
}

function resolveMultiPartArity(bundle: GeneratedProblemBundle): number {
  if (bundle.expected_arity && bundle.expected_arity >= 2) {
    return bundle.expected_arity;
  }
  if (bundle.part_grading_modes && bundle.part_grading_modes.length >= 2) {
    return bundle.part_grading_modes.length;
  }
  return 2;
}

/**
 * Extracts explicit `(a) ... (b) ...` clauses outside `$...$` math spans so
 * parenthetical notes like `(... = 0)` or `$(x - 2)(x + 3) = 0$` are preserved.
 */
function extractPromptSubPartClauses(prompt: string): Record<string, string> {
  const markers: { letter: string; start: number; contentStart: number }[] = [];
  let inMath = false;
  let mathDouble = false;

  for (let i = 0; i < prompt.length; i++) {
    const ch = prompt[i];
    if (ch === "$" && prompt[i - 1] !== "\\") {
      if (!inMath) {
        inMath = true;
        mathDouble = prompt[i + 1] === "$";
        if (mathDouble) i++;
      } else if (mathDouble && prompt[i + 1] === "$") {
        inMath = false;
        mathDouble = false;
        i++;
      } else if (!mathDouble) {
        inMath = false;
      }
      continue;
    }
    if (inMath) continue;

    if (
      (ch === "(" || (ch === "*" && prompt.startsWith("**(", i))) &&
      (i === 0 || /[\s.;:,\n-]/.test(prompt[i - 1]))
    ) {
      const slice = prompt.slice(i);
      const m = slice.match(/^(?:\*\*)?\(([a-f])\)(?:\*\*)?\s+/i);
      if (m) {
        const letter = m[1].toLowerCase();
        if (!markers.some((existing) => existing.letter === letter)) {
          markers.push({
            letter,
            start: i,
            contentStart: i + m[0].length,
          });
        }
        i += m[0].length - 1;
      }
    }
  }

  const out: Record<string, string> = {};
  for (let idx = 0; idx < markers.length; idx++) {
    const cur = markers[idx];
    const nextStart =
      idx + 1 < markers.length ? markers[idx + 1].start : prompt.length;
    const rawSlice = prompt.slice(cur.contentStart, nextStart);
    const cleaned = rawSlice
      .replace(/\r?\n+/g, " ")
      .replace(/^[,\s:;]+|[,\s.:;]+$/g, "")
      .replace(/\band\s*$/i, "")
      .replace(/^[,\s:;]+|[,\s.:;]+$/g, "")
      .trim();
    if (cleaned) {
      out[cur.letter] = cleaned;
    }
  }
  return out;
}

function detectWordProblemUnitHint(
  label: string,
  prompt: string,
  ledger: string[]
): string | undefined {
  const lowLabel = label.toLowerCase();
  const context = `${label} ${prompt} ${ledger.join(" ")}`.toLowerCase();

  // Explicit unit in the part label itself
  if (/\bcm\b|centimetre|centimeter/.test(lowLabel)) return "cm";
  if (/\bmm\b|millimetre|millimeter/.test(lowLabel)) return "mm";
  if (/\bkm\b|kilometre|kilometer/.test(lowLabel)) return "km";
  if (/\byears?\b|\byrs?\b|\bage\b|\bold\b/.test(lowLabel)) return "years";
  if (/\bmetres?\b|\bmeters?\b|\(\s*m\s*\)/.test(lowLabel)) return "m";

  // Infer from dimension / age keywords combined with prompt/ledger unit context
  if (
    /\b(?:width|length|breadth|height|base|side|perimeter|radius|diameter)\b/.test(
      lowLabel
    )
  ) {
    if (/\bcm\b|centimetre|centimeter/.test(context)) return "cm";
    if (/\bmm\b|millimetre|millimeter/.test(context)) return "mm";
    if (/\bmetres?\b|\bmeters?\b|\d\s*\\text\{\s*m\s*\}/.test(context)) {
      return "m";
    }
  }

  if (/\b(?:age|older|younger|now|years?)\b/.test(lowLabel)) {
    if (/\byears?\b|\byrs?\b|\bage\b/.test(context)) return "years";
  }

  return undefined;
}

function resolveWordProblemFinalLabels(
  bundle: GeneratedProblemBundle,
  finalCount: number,
  ledgerUnknowns: string[]
): string[] {
  const taskId = (bundle.task_id || "").toLowerCase();
  const prompt = bundle.prompt_sa_latex || "";
  const ledger = bundle.variable_ledger || [];
  const context = `${taskId} ${prompt} ${ledger.join(" ")}`.toLowerCase();

  const nonEqLedgerUnknowns = ledgerUnknowns.filter(
    (u) => !/\bequation\b|\bworking\b|\bsteps?\b/i.test(u)
  );

  // 1. Consecutive integers word problem
  if (/consecutive|three\s+(?:consecutive\s+)?integers|all\s+three\s+integers/.test(context)) {
    if (finalCount === 1) {
      return ["All Three Integers (in full)"];
    }
    const defaults = [
      "First Integer",
      "Second Integer",
      "Third Integer",
    ];
    return Array.from(
      { length: finalCount },
      (_, i) => nonEqLedgerUnknowns[i] || defaults[i] || `Integer ${i + 1}`
    );
  }

  // 2. Rectangle / perimeter / dimension word problem
  if (/rectangle|perimeter|breadth|\bwidth\b|\blength\b/.test(context)) {
    const unit =
      /\bmm\b|millimetre|millimeter/.test(context)
        ? "mm"
        : /\bmetres?\b|\bmeters?\b|\d\s*\\text\{\s*m\s*\}/.test(context)
        ? "m"
        : "cm";
    if (finalCount === 1) {
      if (/\blength\b/.test(context) && !/\bwidth\b|\bbreadth\b/.test(context)) {
        return [`Length (${unit})`];
      }
      return [`Width (${unit})`];
    }
    return [`Width (${unit})`, `Length (${unit})`];
  }

  // 3. Age word problem
  if (/\bage\b|\bages\b|parent|child|mother|father|son|daughter|years?\s+old/.test(context)) {
    if (finalCount === 1) {
      return ["Child's Current Age (years)"];
    }
    return ["Child's Current Age (years)", "Parent's Current Age (years)"];
  }

  // 4. Number word problem
  if (/\bthe\s+number\b|\bunknown\s+number\b|\bnumber\b/.test(context) && finalCount === 1) {
    return ["The Number"];
  }

  // 5. Contextual variable ledger unknowns (never generic "First Value" / "Second Value")
  if (nonEqLedgerUnknowns.length >= finalCount) {
    return nonEqLedgerUnknowns.slice(nonEqLedgerUnknowns.length - finalCount);
  }

  return finalCount === 1
    ? ["The Number"]
    : Array.from(
        { length: finalCount },
        (_, i) => nonEqLedgerUnknowns[i] || `Final Answer ${i + 1}`
      );
}

function deriveMultiPartMeta(
  bundle: GeneratedProblemBundle
): MultiPartFieldMeta[] {
  const count = resolveMultiPartArity(bundle);
  const prompt = bundle.prompt_sa_latex || "";
  const ledger = bundle.variable_ledger || [];
  const partModes = bundle.part_grading_modes || [];
  const explicitPartLabels = bundle.part_labels || [];

  // 1. Extract explicit "(a) ... (b) ..." clauses outside $...$ math spans.
  const promptClauses = extractPromptSubPartClauses(prompt);

  // 2. Extract unknown ("= ?" or "-> ?") labels from the variable ledger.
  const ledgerUnknowns = ledger
    .filter((line) => /=\s*\?|->\s*\?/.test(line))
    .map((line) => line.replace(/\s*(?:=|->)\s*\?.*$/, "").trim())
    .filter(Boolean);

  const useLedgerDirectly =
    Object.keys(promptClauses).length < count &&
    ledgerUnknowns.length >= count;
  const ledgerTail = useLedgerDirectly
    ? ledgerUnknowns.slice(ledgerUnknowns.length - count)
    : [];

  const isWordProblemNode = bundle.node_id === "gr9_equ_005";
  const isWordProblemThreeStage = isWordProblemNode && count >= 3;
  const wordFinalLabels = isWordProblemNode
    ? resolveWordProblemFinalLabels(
        bundle,
        isWordProblemThreeStage ? Math.max(1, count - 2) : Math.max(1, count - 1),
        ledgerUnknowns
      )
    : [];

  return Array.from({ length: count }, (_, idx) => {
    const letter = String.fromCharCode(97 + idx); // a, b, c, d...
    const mode = partModes[idx] || bundle.grading_mode || "numeric_rounded";
    const lowerMode = mode.toLowerCase();

    const fallbackLabel =
      bundle.node_id === "gr9_rat_001"
        ? `Share ${idx + 1}`
        : `Part (${letter})`;

    let rawLabel: string;
    if (explicitPartLabels[idx]?.trim()) {
      rawLabel = explicitPartLabels[idx].trim();
    } else if (isWordProblemNode) {
      if (idx === 0) {
        rawLabel = "Set Up the Equation";
      } else if (isWordProblemThreeStage && idx === 1) {
        rawLabel = "Solve Step by Step";
      } else {
        const finalIdx = isWordProblemThreeStage ? idx - 2 : idx - 1;
        const hasFullPromptClauses =
          Object.keys(promptClauses).length >= count &&
          Boolean(promptClauses[letter]);
        rawLabel =
          (hasFullPromptClauses ? promptClauses[letter] : undefined) ||
          wordFinalLabels[finalIdx] ||
          ledgerTail[idx] ||
          fallbackLabel;
      }
    } else {
      rawLabel = promptClauses[letter] || ledgerTail[idx] || fallbackLabel;
    }

    const lowerLabel = rawLabel.toLowerCase();

    const isCurrency =
      mode === "currency_rounded" ||
      (!partModes[idx] &&
        bundle.grading_mode === "currency_rounded" &&
        !lowerLabel.includes("convert") &&
        !lowerLabel.includes("litres") &&
        !lowerLabel.includes("millilitres"));

    let quickChoices: string[] | undefined;
    let placeholder = isCurrency
      ? "e.g. 1 250,00"
      : "Enter value (use , for decimals)";
    let unitHint: string | undefined;
    let helperText: string | undefined;
    let multiline =
      lowerMode.includes("multi_line") ||
      lowerMode.includes("equation_steps") ||
      lowerMode.includes("working_steps");
    let rows: number | undefined;
    let expectedSteps: number | undefined;
    let minSteps: number | undefined;
    let maxSteps: number | undefined;
    let showMathPreview = false;

    if (isWordProblemNode) {
      if (idx === 0) {
        helperText = "Write a single equation in x that models the problem";
        placeholder = "e.g. 2(x + 4) + 2x = 36";
        showMathPreview = true;
      } else if (
        (isWordProblemThreeStage && idx === 1) ||
        multiline ||
        lowerLabel.includes("step by step") ||
        lowerLabel.includes("show your working")
      ) {
        multiline = true;
        rows = 4;
        expectedSteps = 3;
        minSteps = 2;
        maxSteps = 5;
        helperText =
          "Write each balancing step on its own line (end with x = ...)";
        placeholder =
          "e.g.\n2x + 8 + 2x = 36\n4x + 8 = 36\n4x = 28\nx = 7";
        showMathPreview = false;
      } else if (
        lowerLabel.includes("all three integers") ||
        lowerLabel.includes("integers (in full)")
      ) {
        placeholder = "e.g. 14, 16, 18";
        showMathPreview = false;
      } else {
        unitHint = detectWordProblemUnitHint(rawLabel, prompt, ledger);
        placeholder = unitHint
          ? `Enter numeric value (e.g. 12 — ${unitHint} optional)`
          : "Enter numeric value (e.g. 12)";
        showMathPreview = true;
      }
    } else if (
      lowerLabel.includes("surplus") ||
      lowerLabel.includes("deficit") ||
      (bundle.task_id === "fin_budget_income_expenses_surplus" &&
        idx === count - 1)
    ) {
      quickChoices = ["Surplus", "Deficit"];
      placeholder = "Type Surplus or Deficit";
    } else if (
      lowerLabel.includes("graph") ||
      lowerLabel.includes("shape") ||
      (bundle.task_id === "direct_prop_unit_conversion_and_graph" &&
        idx === count - 1) ||
      (bundle.task_id === "indirect_prop_decimal_pressure_and_graph" &&
        idx === count - 1)
    ) {
      quickChoices = ["Straight line", "Hyperbola"];
      placeholder = "e.g. Straight line or Hyperbola";
    }

    return {
      letter,
      label: rawLabel,
      placeholder,
      helperText,
      multiline,
      rows,
      expectedSteps,
      minSteps,
      maxSteps,
      quickChoices,
      currencyPrefix: isCurrency && !quickChoices && !multiline,
      unitHint,
      showMathPreview: !quickChoices && !multiline && showMathPreview,
    };
  });
}

function isMissingDegreeDiagnostic(
  result: PracticeSubmitResponse | null
): boolean {
  if (!result || result.evaluation_status !== "INCORRECT") return false;
  if (result.diagnostic_code === "MISSING_DEGREE_SYMBOL") return true;
  return /include the degree symbol \(°\)/i.test(result.feedback_sa_latex || "");
}

function isWorkingStepsRequiredDiagnostic(
  result: PracticeSubmitResponse | null
): boolean {
  if (!result || result.evaluation_status !== "INCORRECT") return false;
  if (result.diagnostic_code === "WORKING_STEPS_REQUIRED") return true;
  const msg = result.feedback_sa_latex || "";
  return (
    /show your working step by step/i.test(msg) ||
    /write the geometric equation \(with '='\)/i.test(msg)
  );
}

function isTrapDiagnosticFeedback(
  result: PracticeSubmitResponse | null
): boolean {
  if (!result || result.evaluation_status !== "INCORRECT") return false;
  if (typeof result.trap_diagnostic_triggered === "boolean") {
    return result.trap_diagnostic_triggered;
  }
  const msg = (result.feedback_sa_latex || "").trim();
  if (!msg) return false;
  const genericPrefixes = [
    "Not quite —",
    "No problem —",
    "That choice does not match",
    "Your selected number sets do not match",
    "Those consecutive integers do not bracket",
    "Numeric value is outside",
    "Currency amount is outside",
    "Ratio does not match",
    "Check your symbols —",
    "Step ",
    "Expected ",
    "Please enter",
    "Write your answer",
    "Leave your answer",
  ];
  return !genericPrefixes.some((p) => msg.startsWith(p));
}

const CalculatorPolicyBadge: React.FC<{
  policy?: string | null;
  dark?: boolean;
}> = ({ policy, dark = false }) => {
  if (!policy) return null;
  const isAllowed = policy.toLowerCase() === "allowed";
  const isForbidden = policy.toLowerCase() === "forbidden";
  if (!isAllowed && !isForbidden) return null;

  return (
    <span
      data-testid="calculator-policy-badge"
      title={
        isAllowed
          ? "A scientific calculator is allowed for this topic."
          : "Solve without a calculator — mental & written methods only."
      }
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tracking-tight ${
        isAllowed
          ? dark
            ? "border-emerald-700/80 bg-emerald-950/60 text-emerald-300"
            : "border-emerald-300 bg-emerald-50 text-emerald-800"
          : dark
          ? "border-rose-700/80 bg-rose-950/60 text-rose-300"
          : "border-rose-300 bg-rose-50 text-rose-800"
      }`}
    >
      <span aria-hidden>{isAllowed ? "🖩" : "⊘"}</span>
      {isAllowed ? "Calculator Allowed" : "No Calculator"}
    </span>
  );
};

function splitVariableLedgerEntry(
  line: string
): { lhs: string; rhs: string } | null {
  let inMath = false;
  let mathDouble = false;
  let colonIdx = -1;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === "$" && line[i - 1] !== "\\") {
      if (!inMath) {
        inMath = true;
        mathDouble = line[i + 1] === "$";
        if (mathDouble) i++;
      } else if (mathDouble && line[i + 1] === "$") {
        inMath = false;
        mathDouble = false;
        i++;
      } else if (!mathDouble) {
        inMath = false;
      }
      continue;
    }
    if (inMath) continue;

    if (line.startsWith("->", i)) {
      const lhs = line.slice(0, i).trim();
      const rhs = line.slice(i + 2).trim();
      if (lhs && rhs) return { lhs, rhs };
    }
    if (ch === "=") {
      const lhs = line.slice(0, i).trim();
      const rhs = line.slice(i + 1).trim();
      if (lhs && rhs) return { lhs, rhs };
    }
    if (ch === ":" && colonIdx === -1) {
      colonIdx = i;
    }
  }

  if (colonIdx !== -1) {
    const lhs = line.slice(0, colonIdx).trim();
    const rhs = line.slice(colonIdx + 1).trim();
    if (lhs && rhs) return { lhs, rhs };
  }
  return null;
}

const VariableLedgerCard: React.FC<{
  entries: string[];
  dark?: boolean;
  className?: string;
}> = ({ entries, dark = false, className = "" }) => {
  if (!entries || entries.length === 0) return null;

  return (
    <aside
      aria-label="Variable Ledger"
      data-testid="variable-ledger"
      className={`rounded-xl border p-3.5 space-y-2 ${
        dark
          ? "border-indigo-800/70 bg-slate-800/75 text-slate-100"
          : "border-indigo-200/80 bg-indigo-50/40 text-slate-900"
      } ${className}`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-current/10 pb-1.5">
        <span
          className={`text-xs font-bold tracking-wide ${
            dark ? "text-indigo-300" : "text-indigo-700"
          }`}
        >
          Variable Ledger
        </span>
        <span className="text-[10px] font-medium text-slate-400">
          Given &amp; Unknowns
        </span>
      </div>
      <dl className="divide-y divide-current/10 text-xs">
        {entries.map((rawLine, idx) => {
          const line = sanitizeLatexForSaMath(rawLine);
          const split = splitVariableLedgerEntry(line);
          if (!split) {
            return (
              <div key={idx} className="py-1.5">
                <SaLatexMath content={line} />
              </div>
            );
          }
          const { lhs, rhs } = split;
          const isUnknown = rhs.includes("?");
          const plainRhs = rhs.replace(/\$+/g, "").replace(/\\text\{[^}]*\}/g, "").trim();
          const keepRhsNoWrap = plainRhs.length <= 28;
          const plainLhs = lhs.replace(/\$+/g, "").trim();
          const keepLhsNoWrap = plainLhs.length <= 10;
          return (
            <div
              key={idx}
              className="flex items-baseline justify-between gap-3 py-1.5"
            >
              <dt
                className={`min-w-0 font-semibold ${
                  keepLhsNoWrap ? "whitespace-nowrap" : ""
                } ${dark ? "text-slate-300" : "text-slate-600"}`}
              >
                <SaLatexMath content={lhs} />
              </dt>
              <dd
                className={`text-right font-semibold ${
                  keepRhsNoWrap ? "shrink-0 whitespace-nowrap" : "min-w-0"
                } ${
                  isUnknown
                    ? dark
                      ? "rounded bg-amber-950/70 px-1.5 py-0.5 font-mono text-amber-300 border border-amber-700/60"
                      : "rounded bg-amber-100/80 px-1.5 py-0.5 font-mono text-amber-900 border border-amber-300/70"
                    : dark
                    ? "text-indigo-200"
                    : "text-indigo-950"
                }`}
              >
                <SaLatexMath content={rhs} />
              </dd>
            </div>
          );
        })}
      </dl>
    </aside>
  );
};

const WorkedSolutionStepsCard: React.FC<{
  steps: string[];
  dark?: boolean;
}> = ({ steps, dark = false }) => {
  if (!steps || steps.length === 0) return null;

  return (
    <div
      data-testid="worked-solution-steps"
      className={`mt-2 rounded-lg border p-3 space-y-1.5 ${
        dark
          ? "border-slate-700 bg-slate-900/90 text-slate-100"
          : "border-slate-200/90 bg-white/95 text-slate-900"
      }`}
    >
      <span
        className={`block text-xs font-bold tracking-wide ${
          dark ? "text-emerald-300" : "text-emerald-700"
        }`}
      >
        Worked Solution (Step-by-Step)
      </span>
      <ol className="space-y-1.5 text-xs sm:text-sm">
        {steps.map((step, idx) => (
          <li
            key={idx}
            className={`flex items-baseline gap-2 border-b border-dashed pb-1 last:border-b-0 last:pb-0 ${
              dark ? "border-slate-800" : "border-slate-200/80"
            }`}
          >
            <span className="shrink-0 font-mono text-[11px] font-bold text-slate-400 tabular-nums">
              {idx + 1}.
            </span>
            <div className="min-w-0 flex-1 leading-relaxed overflow-x-auto">
              <SaLatexMath content={sanitizeLatexForSaMath(step)} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Dynamic Segmented Node Progress Header Component
// ---------------------------------------------------------------------------

const NARROW_QUERY = "(max-width: 767px)";
function subscribeNarrow(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function getNarrowSnapshot(): boolean {
  return typeof window !== "undefined" && window.matchMedia(NARROW_QUERY).matches;
}
function getNarrowServerSnapshot(): boolean {
  return false;
}

const BELOW_LG_QUERY = "(max-width: 1023px)";
function subscribeBelowLg(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const mq = window.matchMedia(BELOW_LG_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
function getBelowLgSnapshot(): boolean {
  return (
    typeof window !== "undefined" && window.matchMedia(BELOW_LG_QUERY).matches
  );
}
function getBelowLgServerSnapshot(): boolean {
  return false;
}

function computeNodeProgressStats(params: {
  activeKp: number;
  highestUnlockedKp: number;
  kpPassesByKp?: Record<number, number>;
  kpQuestionsCompleted: number;
  kpQuestionsTarget: number;
  stage: LessonStage;
  fadedStatus: "IDLE" | "CORRECT" | "INCORRECT";
  currentRoundCorrect: boolean;
  inspector: boolean;
}) {
  const {
    activeKp,
    highestUnlockedKp,
    kpPassesByKp,
    kpQuestionsCompleted,
    kpQuestionsTarget,
    stage,
    fadedStatus,
    currentRoundCorrect,
    inspector,
  } = params;

  const effectiveHighest = Math.max(highestUnlockedKp, activeKp);
  const currentExampleDone =
    stage === "STAGE_3_PRACTICE" ||
    fadedStatus === "CORRECT" ||
    kpQuestionsCompleted > 0 ||
    (kpPassesByKp?.[activeKp] ?? 0) > 0
      ? 1
      : 0;

  const stepsPerKp = 1 + kpQuestionsTarget;
  const totalMicroSteps = 4 * stepsPerKp;

  let completedMicroSteps = 0;
  for (const kp of [1, 2, 3, 4]) {
    const storedPasses = kpPassesByKp?.[kp];
    if (kp < effectiveHighest && inspector) {
      completedMicroSteps += stepsPerKp;
    } else if (kp === activeKp) {
      const base = storedPasses ?? kpQuestionsCompleted;
      const eff = Math.min(
        kpQuestionsTarget,
        base + (currentRoundCorrect ? 1 : 0)
      );
      completedMicroSteps += currentExampleDone + eff;
    } else {
      const passes = Math.min(kpQuestionsTarget, storedPasses ?? 0);
      const ex = passes > 0 || kp < effectiveHighest ? 1 : 0;
      completedMicroSteps += ex + passes;
    }
  }
  completedMicroSteps = Math.min(totalMicroSteps, completedMicroSteps);
  const completionPct = Math.round(
    (completedMicroSteps / Math.max(1, totalMicroSteps)) * 100
  );
  return {
    effectiveHighest,
    currentExampleDone,
    completedMicroSteps,
    totalMicroSteps,
    stepsPerKp,
    completionPct,
  };
}

interface NodeProgressHeaderProps {
  nodeId: string;
  macroStrand?: string | null;
  strand?: string | null;
  activeKp: number;
  highestUnlockedKp: number;
  kpPassesByKp?: Record<number, number>;
  reviewReturnKp?: number | null;
  onSelectKpForReview?: (kp: number) => void;
  stage: LessonStage;
  fadedStatus: "IDLE" | "CORRECT" | "INCORRECT";
  kpQuestionsCompleted: number;
  kpQuestionsTarget: number;
  streakResetPolicy?: string | null;
  calculatorPolicy?: string | null;
  taskType?: "LESSON" | "REVIEW" | "REMEDIATION" | string;
  isSpacedRepetitionReview?: boolean;
  currentRoundCorrect: boolean;
  isTransferProblem: boolean;
  inspector: boolean;
  dark: boolean;
}

const NodeProgressHeader: React.FC<NodeProgressHeaderProps> = ({
  nodeId,
  macroStrand,
  strand,
  activeKp,
  highestUnlockedKp,
  kpPassesByKp,
  reviewReturnKp,
  onSelectKpForReview,
  stage,
  fadedStatus,
  kpQuestionsCompleted,
  kpQuestionsTarget,
  streakResetPolicy,
  calculatorPolicy,
  taskType,
  isSpacedRepetitionReview,
  currentRoundCorrect,
  isTransferProblem,
  inspector,
  dark,
}) => {
  const {
    effectiveHighest,
    currentExampleDone,
    completedMicroSteps,
    totalMicroSteps,
    stepsPerKp,
    completionPct,
  } = computeNodeProgressStats({
    activeKp,
    highestUnlockedKp,
    kpPassesByKp,
    kpQuestionsCompleted,
    kpQuestionsTarget,
    stage,
    fadedStatus,
    currentRoundCorrect,
    inspector,
  });

  const qNum = Math.min(kpQuestionsTarget, kpQuestionsCompleted + 1);
  const effectiveStreakNow = Math.min(
    kpQuestionsTarget,
    kpQuestionsCompleted + (currentRoundCorrect ? 1 : 0)
  );

  const resolvedStrandLabel = formatMacroStrand(
    strand || macroStrand,
    nodeId
  );

  return (
    <header
      className={`rounded-2xl border shadow-2xs px-3.5 py-2.5 sm:px-4 sm:py-3 space-y-2 ${
        dark
          ? "bg-slate-900 border-slate-700 text-slate-100"
          : "bg-white border-slate-200/90 text-slate-900"
      }`}
    >
      {/* Mobile Compact Single-Line Progress Strip (< md) */}
      <div className="md:hidden space-y-1.5" data-testid="mobile-stage-strip">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0 truncate">
            <span
              className={`font-bold ${
                dark ? "text-indigo-300" : "text-indigo-700"
              }`}
            >
              {inspector ? `KP ${activeKp}` : `Stage ${activeKp}`}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-semibold truncate">
              {stage === "STAGE_2_FADED_STEP"
                ? "Example"
                : `Q${qNum} of ${kpQuestionsTarget}`}
            </span>
            <span className="text-slate-400">·</span>
            <span
              className={`font-bold tabular-nums ${
                dark ? "text-indigo-300" : "text-indigo-600"
              }`}
            >
              {completionPct}%
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CalculatorPolicyBadge policy={calculatorPolicy} dark={dark} />
          </div>
        </div>
        <div
          className={`h-1.5 w-full rounded-full overflow-hidden ${
            dark ? "bg-slate-800" : "bg-slate-200"
          }`}
        >
          <div
            className="h-full rounded-full bg-indigo-600 transition-all duration-300"
            style={{ width: `${completionPct}%` }}
          />
        </div>
      </div>

      {/* Desktop Header Metadata Row (md+) */}
      <div className="hidden md:flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {inspector && (
            <span
              className={`inline-flex items-center rounded-lg px-2.5 py-0.5 text-xs font-semibold tracking-wide ${
                dark ? "bg-indigo-600 text-white" : "bg-slate-900 text-white"
              }`}
            >
              {nodeId}
            </span>
          )}
          {resolvedStrandLabel && (
            <span
              className={`text-xs font-medium ${
                dark ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {resolvedStrandLabel}
            </span>
          )}
          <span
            className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-semibold ${
              dark
                ? "bg-indigo-950/70 border-indigo-700/70 text-indigo-200"
                : "bg-indigo-50 border-indigo-200/70 text-indigo-700"
            }`}
          >
            {(() => {
              const tag = inspector
                ? `KP ${activeKp}`
                : STAGE_LABELS[activeKp] || `Stage ${activeKp}`;
              return stage === "STAGE_2_FADED_STEP"
                ? `${tag}: Concept & Worked Example`
                : isTransferProblem && inspector
                ? `${tag}: Transfer Verification (Question ${qNum} of ${kpQuestionsTarget})`
                : `${tag}: Practice Question ${qNum} of ${kpQuestionsTarget}`;
            })()}
          </span>
          {(taskType === "REVIEW" || isSpacedRepetitionReview === true) ? (
            <span
              data-testid="task-type-badge"
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                dark
                  ? "border-sky-700/70 bg-sky-950/60 text-sky-200"
                  : "border-sky-200 bg-sky-50 text-sky-800"
              }`}
            >
              Spaced Review
            </span>
          ) : taskType === "REMEDIATION" ? (
            <span
              data-testid="task-type-badge"
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                dark
                  ? "border-amber-700/70 bg-amber-950/60 text-amber-200"
                  : "border-amber-200 bg-amber-50 text-amber-800"
              }`}
            >
              Guided Practice
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <CalculatorPolicyBadge policy={calculatorPolicy} dark={dark} />
          <span
            data-testid="mastery-streak-indicator"
            title={
              streakResetPolicy === "soft_decrement"
                ? `Complete ${kpQuestionsTarget} multi-part scenarios in a row (soft decrement: −1 on miss instead of resetting to 0).`
                : `Complete ${kpQuestionsTarget} consecutive unassisted questions to master this stage.`
            }
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
              dark
                ? "border-slate-700 bg-slate-800 text-indigo-300"
                : "border-slate-200 bg-slate-50 text-indigo-700"
            }`}
          >
            <span>
              Streak: {effectiveStreakNow} / {kpQuestionsTarget}
            </span>
            {streakResetPolicy === "soft_decrement" && (
              <span
                className={`font-semibold ${
                  dark ? "text-emerald-300" : "text-emerald-700"
                }`}
              >
                · Soft (−1)
              </span>
            )}
          </span>
          <span
            className={`text-xs font-semibold ${
              dark ? "text-slate-200" : "text-slate-700"
            }`}
          >
            Node Progress:{" "}
            <span
              className={`font-bold ${
                dark ? "text-indigo-400" : "text-indigo-600"
              }`}
            >
              {completionPct}%
            </span>
          </span>
          <span className="hidden sm:inline-block text-[11px] text-slate-400">
            ({completedMicroSteps} / {totalMicroSteps} steps)
          </span>
        </div>
      </div>

      {/* 4-KP Segmented Progress Bar (Desktop md+ only) */}
      <div className="hidden md:grid md:grid-cols-4 gap-2">
        {[1, 2, 3, 4].map((kpNum) => {
          const isCurrentKp = kpNum === activeKp;
          const storedPasses = kpPassesByKp?.[kpNum];
          const isPastImplicit = kpNum < effectiveHighest && inspector;
          const kpPassesDone = isCurrentKp
            ? Math.min(
                kpQuestionsTarget,
                (storedPasses ?? kpQuestionsCompleted) +
                  (currentRoundCorrect ? 1 : 0)
              )
            : isPastImplicit
            ? kpQuestionsTarget
            : Math.min(kpQuestionsTarget, storedPasses ?? 0);

          const isCompletedKp =
            kpPassesDone >= kpQuestionsTarget || kpNum < effectiveHighest;
          const isClickable =
            Boolean(onSelectKpForReview) &&
            ((isCompletedKp && kpNum !== activeKp) ||
              (reviewReturnKp !== null &&
                reviewReturnKp !== undefined &&
                kpNum === reviewReturnKp &&
                kpNum !== activeKp));

          const cardClass = isCurrentKp
            ? dark
              ? "border-indigo-500/80 bg-indigo-950/50 shadow-2xs"
              : "border-indigo-300 bg-indigo-50/35 shadow-2xs"
            : isCompletedKp
            ? dark
              ? "border-emerald-700/70 bg-emerald-950/35"
              : "border-emerald-200/80 bg-emerald-50/25"
            : dark
            ? "border-slate-700/80 bg-slate-800/50 opacity-65"
            : "border-slate-200/70 bg-slate-50/50 opacity-65";

          const inner = (
            <>
              <div className="flex items-center justify-between mb-1">
                <span
                  className={`text-[11px] font-semibold tracking-tight truncate ${
                    isCurrentKp
                      ? dark
                        ? "text-indigo-200"
                        : "text-indigo-900"
                      : isCompletedKp
                      ? dark
                        ? "text-emerald-300"
                        : "text-emerald-800"
                      : dark
                      ? "text-slate-400"
                      : "text-slate-500"
                  }`}
                >
                  {inspector ? (
                    <>
                      KP {kpNum}
                      <span className="font-normal opacity-80">
                        {" "}
                        · {KP_TITLES[kpNum]}
                      </span>
                    </>
                  ) : (
                    STAGE_LABELS[kpNum]
                  )}
                </span>
                {isCompletedKp && (
                  <span
                    className={`text-[10px] font-bold ${
                      dark ? "text-emerald-400" : "text-emerald-600"
                    }`}
                  >
                    &#10003;
                  </span>
                )}
              </div>

              <div
                className="grid gap-1"
                style={{
                  gridTemplateColumns: `repeat(${stepsPerKp}, minmax(0, 1fr))`,
                }}
              >
                {Array.from({ length: stepsPerKp }, (_, stepIdx) => {
                  let segmentState: "DONE" | "ACTIVE" | "PENDING" = "PENDING";

                  if (isCurrentKp) {
                    if (stepIdx === 0) {
                      segmentState =
                        currentExampleDone === 1 ? "DONE" : "ACTIVE";
                    } else if (stepIdx <= kpPassesDone) {
                      segmentState = "DONE";
                    } else if (
                      stage === "STAGE_3_PRACTICE" &&
                      stepIdx === kpPassesDone + 1
                    ) {
                      segmentState = "ACTIVE";
                    }
                  } else if (isCompletedKp) {
                    segmentState = "DONE";
                  } else if (stepIdx === 0 && kpPassesDone > 0) {
                    segmentState = "DONE";
                  } else if (stepIdx > 0 && stepIdx <= kpPassesDone) {
                    segmentState = "DONE";
                  }

                  const stepTitle =
                    stepIdx === 0
                      ? `${inspector ? `KP ${kpNum}` : STAGE_LABELS[kpNum]}: Rule & Worked Example`
                      : `${inspector ? `KP ${kpNum}` : STAGE_LABELS[kpNum]}: Practice Question ${stepIdx}`;

                  return (
                    <div
                      key={stepIdx}
                      title={stepTitle}
                      className={`h-1.5 rounded-full transition-all ${
                        segmentState === "DONE"
                          ? "bg-emerald-500"
                          : segmentState === "ACTIVE"
                          ? "bg-indigo-600 ring-2 ring-indigo-300/70 animate-pulse"
                          : dark
                          ? "bg-slate-700"
                          : "bg-slate-200"
                      }`}
                    />
                  );
                })}
              </div>
            </>
          );

          if (isClickable) {
            const label = inspector ? `KP ${kpNum}` : STAGE_LABELS[kpNum];
            const tip =
              reviewReturnKp !== null &&
              reviewReturnKp !== undefined &&
              kpNum === reviewReturnKp
                ? `Return to ${label}`
                : `Click to review ${label}`;
            return (
              <button
                key={kpNum}
                type="button"
                title={tip}
                onClick={() => onSelectKpForReview?.(kpNum)}
                className={`text-left rounded-xl border px-2.5 py-1.5 transition-all cursor-pointer hover:ring-2 hover:ring-indigo-400/50 ${cardClass}`}
              >
                {inner}
              </button>
            );
          }

          return (
            <div
              key={kpNum}
              className={`rounded-xl border px-2.5 py-1.5 transition-all ${cardClass}`}
            >
              {inner}
            </div>
          );
        })}
      </div>
    </header>
  );
};

// ---------------------------------------------------------------------------
// Interactive Lesson Player Component
// ---------------------------------------------------------------------------

export interface LessonPlayerProps {
  bundle: GeneratedProblemBundle;
  learnerId: string;
  apiBaseUrl?: string;
  kpQuestionsCompleted?: number;
  kpQuestionsTarget?: number;
  kpPassesByKp?: Record<number, number>;
  highestUnlockedKp?: number;
  reviewReturnKp?: number | null;
  onSelectKpForReview?: (kp: number) => void;
  onExitReviewMode?: () => void;
  onCompleteLesson?: (response: PracticeSubmitResponse) => void;
  onKeepPracticing?: () => void;
  onReturnToDashboard?: () => void;
  onStartNextLesson?: (nodeId: string) => void;
  nextUnlockedLesson?: { node_id: string; topic_title: string } | null;
  totalXp?: number;
  streakDays?: number;
  streakFreezeActive?: boolean;
  theme?: WorkspaceTheme;
  onProblemCompleted?: (response: PracticeSubmitResponse) => void;
  onSketchTwinTransition?: (
    nextProblem: GeneratedProblemBundle | null,
    recommendedSubVariant: string | null
  ) => void;
  onSubmissionEvaluated?: (
    response: PracticeSubmitResponse,
    rawInput: string
  ) => void;
  /** Inspector On shows node IDs, seeds and KP taxonomy; Off shows learner-friendly stages. */
  inspector?: boolean;
  /** Production-safe Teacher God Mode (strictly authenticated teacher/admin only). */
  teacherGodMode?: boolean;
  seed?: number;
  /** Underlined notebook heading, e.g. "Scientific Notation — Large Numbers". */
  topicTitle?: string;
  /** Fallback calculator policy from /v1/curriculum/blueprints when absent on bundle. */
  calculatorPolicy?: string | null;
  /** Fallback streak reset policy ("hard_reset" | "soft_decrement"). */
  streakResetPolicy?: string | null;
  /** True if this node has a compiled blueprint lesson.md available via /v1/curriculum/nodes/{id}/lesson. */
  hasBlueprintLesson?: boolean;
  /** Inspector / Teacher God Mode actions (only surfaced when inspector or teacherGodMode is true). */
  hasTopBar?: boolean;
  onSkipQuestion?: () => void;
  onJumpToStage?: (kp: number) => void;
  onInstantMasterNode?: () => Promise<void> | void;
  /** Fallback Class-Level Teacher Unlock flags when absent on bundle. */
  teacherUnlocked?: boolean;
  hasIncompletePrerequisites?: boolean;
  incompletePrerequisiteIds?: string[];
}

// Persist seen lesson intros & completed KP worked examples across transient
// LessonPlayer remounts (e.g. when a parent loading spinner briefly unmounts
// the player after a retry or streak reset).
const SEEN_LESSON_NODE_KEYS = new Set<string>();
const COMPLETED_KP_KEYS = new Set<string>();

type RetryForkPhase = "NONE" | "FORK_DECISION" | "SLIP_RETRY_ENTRY";

function isMcqProblemBundle(
  bundle: GeneratedProblemBundle,
  resolvedUiInputType: UiInputType
): boolean {
  const rawUi = (bundle.ui_input_type || "").toLowerCase();
  const rawGrading = (bundle.grading_mode || "").toUpperCase();
  const rawAst = (bundle.required_ast_form || "").toUpperCase();
  const rawWorking = (bundle.working_mode || "").toUpperCase();
  return (
    resolvedUiInputType === "single_select_mcq" ||
    resolvedUiInputType === "multi_select_chips" ||
    rawUi === "single_select_mcq" ||
    rawUi === "multi_select_chips" ||
    rawUi === "conceptual_mc" ||
    rawGrading === "CONCEPTUAL_MC" ||
    rawAst === "CONCEPTUAL_MC" ||
    rawWorking === "CONCEPTUAL_MC" ||
    (!rawUi && Boolean(bundle.mc_options && bundle.mc_options.length > 0))
  );
}

function isRetryOrTwinFsmState(fsmState?: string | null): boolean {
  return (
    fsmState === "S1_SOCRATIC_RETRY" ||
    fsmState === "S2_SOCRATIC_GUIDED" ||
    fsmState === "S3_TRANSFER_PROBLEM" ||
    fsmState === "S4_DOWNGRADE_L1"
  );
}

export const LessonPlayer: React.FC<LessonPlayerProps> = ({
  bundle,
  learnerId,
  apiBaseUrl,
  kpQuestionsCompleted = 0,
  kpQuestionsTarget = 3,
  kpPassesByKp,
  highestUnlockedKp = bundle.cognitive_level,
  reviewReturnKp = null,
  onSelectKpForReview,
  onExitReviewMode,
  onCompleteLesson,
  onKeepPracticing,
  onReturnToDashboard,
  onStartNextLesson,
  nextUnlockedLesson = null,
  totalXp,
  streakDays,
  streakFreezeActive = false,
  theme = "light",
  onProblemCompleted,
  onSketchTwinTransition,
  onSubmissionEvaluated,
  inspector = false,
  teacherGodMode = false,
  hasTopBar = false,
  seed,
  topicTitle: topicTitleProp,
  calculatorPolicy: calculatorPolicyProp,
  streakResetPolicy: streakResetPolicyProp,
  hasBlueprintLesson = false,
  onSkipQuestion,
  onJumpToStage,
  onInstantMasterNode,
  teacherUnlocked: teacherUnlockedProp,
  hasIncompletePrerequisites: hasIncompletePrerequisitesProp,
  incompletePrerequisiteIds: incompletePrerequisiteIdsProp,
}) => {
  const isSlate = theme === "slate";
  const effectiveKpTarget =
    bundle.mastery_streak_required && bundle.mastery_streak_required > 0
      ? bundle.mastery_streak_required
      : kpQuestionsTarget;
  const effectiveCalculatorPolicy =
    bundle.calculator_policy ?? calculatorPolicyProp ?? null;
  const effectiveStreakResetPolicy =
    bundle.streak_reset_policy ?? streakResetPolicyProp ?? null;
  const uiInputType = resolveUiInputType(bundle);
  const isSketchProblem = uiInputType === "sketch_with_self_check";
  const isMcqProblem = isMcqProblemBundle(bundle, uiInputType);
  const initialForkActive = Boolean(
    !isMcqProblem &&
      !isSketchProblem &&
      bundle.retry_fork_active &&
      bundle.slip_retry_available &&
      !bundle.used_slip_retry
  );
  const isTeacherUnlockedNode =
    bundle.teacher_unlocked !== undefined
      ? Boolean(bundle.teacher_unlocked)
      : Boolean(teacherUnlockedProp);
  const effectiveIncompletePrereqIds =
    bundle.incomplete_prerequisite_ids &&
    bundle.incomplete_prerequisite_ids.length > 0
      ? bundle.incomplete_prerequisite_ids
      : incompletePrerequisiteIdsProp ?? [];
  const hasIncompletePrereqs =
    bundle.has_incomplete_prerequisites !== undefined
      ? Boolean(bundle.has_incomplete_prerequisites)
      : Boolean(
          hasIncompletePrerequisitesProp ||
            effectiveIncompletePrereqIds.length > 0
        );
  const showTeacherUnlockReminder =
    isTeacherUnlockedNode && hasIncompletePrereqs;
  const isStepByStepEligibleInput =
    uiInputType === "multi_line_steps" ||
    uiInputType === "math_input" ||
    (uiInputType === "statement_reason_picker" && !bundle.statement_reason_spec);
  const multiPartFields = useMemo(
    () => (uiInputType === "multi_part_inputs" ? deriveMultiPartMeta(bundle) : []),
    [uiInputType, bundle]
  );
  const multiLineGuide = useMemo(
    () =>
      uiInputType === "multi_line_steps"
        ? deriveMultiLineStepGuide(bundle)
        : isStepByStepEligibleInput
        ? deriveGeneralMathStepGuide(bundle)
        : null,
    [uiInputType, isStepByStepEligibleInput, bundle]
  );
  const hasWorkedExample = Boolean(bundle.worked_example);
  const hasLessonContent = Boolean(bundle.lesson_markdown) || hasBlueprintLesson;
  const kpKey = `${learnerId}__${bundle.node_id}__kp_${bundle.cognitive_level}`;
  const nodeLessonKey = `${learnerId}__${bundle.node_id}`;
  const isRetryOrTwinBundle =
    isRetryOrTwinFsmState(bundle.fsm_state) || initialForkActive;

  const [completedKpKeys, setCompletedKpKeys] = useState<string[]>(() =>
    COMPLETED_KP_KEYS.has(kpKey) || kpQuestionsCompleted > 0 || isRetryOrTwinBundle
      ? [kpKey]
      : []
  );
  const [seenLessonNodeKeys, setSeenLessonNodeKeys] = useState<string[]>(() => {
    const alreadySeen =
      SEEN_LESSON_NODE_KEYS.has(nodeLessonKey) ||
      COMPLETED_KP_KEYS.has(kpKey) ||
      kpQuestionsCompleted > 0 ||
      isRetryOrTwinBundle;
    const autoShow =
      bundle.cognitive_level === 1 &&
      !alreadySeen &&
      (hasLessonContent || hasWorkedExample);
    return alreadySeen || autoShow ? [nodeLessonKey] : [];
  });
  const [stageMode, setStageMode] = useState<StageMode>(() => {
    const alreadySeen =
      SEEN_LESSON_NODE_KEYS.has(nodeLessonKey) ||
      COMPLETED_KP_KEYS.has(kpKey) ||
      kpQuestionsCompleted > 0 ||
      isRetryOrTwinBundle;
    const autoShow =
      bundle.cognitive_level === 1 &&
      !alreadySeen &&
      (hasLessonContent || hasWorkedExample);
    return autoShow ? "lesson" : "practice";
  });
  const [stage, setStage] = useState<LessonStage>(() => {
    const alreadyCompleted =
      COMPLETED_KP_KEYS.has(kpKey) ||
      kpQuestionsCompleted > 0 ||
      isRetryOrTwinBundle;
    return hasWorkedExample && !alreadyCompleted
      ? "STAGE_2_FADED_STEP"
      : "STAGE_3_PRACTICE";
  });
  const [isNotebookCollapsed, setIsNotebookCollapsed] =
    useState<boolean>(false);
  const [isMobilePracticeNotebookOpen, setIsMobilePracticeNotebookOpen] =
    useState<boolean>(false);
  const isNarrow = useSyncExternalStore(
    subscribeNarrow,
    getNarrowSnapshot,
    getNarrowServerSnapshot
  );
  const isBelowLg = useSyncExternalStore(
    subscribeBelowLg,
    getBelowLgSnapshot,
    getBelowLgServerSnapshot
  );
  const [glossaryToken, setGlossaryToken] = useState<EalTokenDef | null>(null);
  const [hintTier, setHintTier] = useState<number>(0); // 0..4 revealed tiers
  const [reasonQuery, setReasonQuery] = useState<string>("");
  const [showMasterySummary, setShowMasterySummary] = useState<boolean>(false);
  const [extraRepsMode, setExtraRepsMode] = useState<boolean>(false);

  const [fadedInput, setFadedInput] = useState("");
  const [fadedChips, setFadedChips] = useState<string[]>([]);
  const [fadedLowerBound, setFadedLowerBound] = useState("");
  const [fadedUpperBound, setFadedUpperBound] = useState("");
  const [fadedMultiPartValues, setFadedMultiPartValues] = useState<string[]>([]);
  const [fadedStatus, setFadedStatus] = useState<
    "IDLE" | "CORRECT" | "INCORRECT"
  >(hasWorkedExample && kpQuestionsCompleted > 0 ? "CORRECT" : "IDLE");

  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [isRevealingAnswer, setIsRevealingAnswer] = useState(false);
  const [isMasteringNode, setIsMasteringNode] = useState(false);
  const [godModeNotice, setGodModeNotice] = useState<string | null>(null);

  const [practiceInput, setPracticeInput] = useState("");
  const [selectedChips, setSelectedChips] = useState<string[]>([]);
  const [lowerBound, setLowerBound] = useState("");
  const [upperBound, setUpperBound] = useState("");
  const [selectedMcqOptionId, setSelectedMcqOptionId] = useState("");
  const [selectedMcqLabel, setSelectedMcqLabel] = useState("");
  const [multiPartValues, setMultiPartValues] = useState<string[]>(() =>
    Array(resolveMultiPartArity(bundle)).fill("")
  );
  const [activeMultiPartIdx, setActiveMultiPartIdx] = useState<number>(0);
  const [statementReasonValues, setStatementReasonValues] =
    useState<StatementReasonValueMap>(() =>
      buildInitialStatementReasonValues(bundle.statement_reason_spec)
    );
  const [sketchAnchorValues, setSketchAnchorValues] =
    useState<SketchAnchorValueMap>(() =>
      buildInitialSketchAnchorValues(bundle.sketch_prompt)
    );
  const [sketchSubmitEventId, setSketchSubmitEventId] = useState<string | null>(
    null
  );
  const [sketchSelfCheckResult, setSketchSelfCheckResult] =
    useState<SketchSelfCheckResponse | null>(null);
  const [isSubmittingSelfCheck, setIsSubmittingSelfCheck] =
    useState<boolean>(false);
  const [sketchSelfCheckError, setSketchSelfCheckError] = useState<
    string | null
  >(null);
  const [activeRetryWorkingPrompt, setActiveRetryWorkingPrompt] =
    useState<RetryWorkingPrompt | null>(null);
  const [activeMultiLineRetryHint, setActiveMultiLineRetryHint] = useState<
    string | null
  >(null);
  const [retryForkPhase, setRetryForkPhase] = useState<RetryForkPhase>(() =>
    initialForkActive ? "FORK_DECISION" : "NONE"
  );
  const [slipRetryAvailable, setSlipRetryAvailable] = useState<boolean>(() =>
    Boolean(!isMcqProblem && bundle.slip_retry_available)
  );
  const [usedSlipRetry, setUsedSlipRetry] = useState<boolean>(() =>
    Boolean(bundle.used_slip_retry)
  );
  const [slipRetryBanner, setSlipRetryBanner] = useState<string | null>(() =>
    initialForkActive
      ? bundle.slip_retry_banner || DEFAULT_SLIP_RETRY_BANNER
      : null
  );
  const [isChoosingStepByStep, setIsChoosingStepByStep] =
    useState<boolean>(false);
  const isBundleMultiLineRetry =
    (isStepByStepEligibleInput || uiInputType === "multi_part_inputs") &&
    !initialForkActive &&
    (bundle.fsm_state === "S1_SOCRATIC_RETRY" ||
      bundle.fsm_state === "S2_SOCRATIC_GUIDED");
  const [showAttempt1Steps, setShowAttempt1Steps] = useState<boolean>(
    isBundleMultiLineRetry
  );
  const [hintAssistedForProblem, setHintAssistedForProblem] =
    useState<boolean>(false);
  const [retryWorkingSteps, setRetryWorkingSteps] = useState<
    RetryWorkingStepItem[]
  >([]);
  const [selectedReasonCode, setSelectedReasonCode] = useState<string>("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitResult, setSubmitResult] =
    useState<PracticeSubmitResponse | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState<number>(0);
  const [feedbackFlash, setFeedbackFlash] = useState<boolean>(false);
  const feedbackFlashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const [networkError, setNetworkError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (feedbackFlashTimerRef.current !== null) {
        clearTimeout(feedbackFlashTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (seenLessonNodeKeys.includes(nodeLessonKey) || stageMode === "practice") {
      SEEN_LESSON_NODE_KEYS.add(nodeLessonKey);
    }
    if (completedKpKeys.includes(kpKey) || stage === "STAGE_3_PRACTICE") {
      COMPLETED_KP_KEYS.add(kpKey);
      SEEN_LESSON_NODE_KEYS.add(nodeLessonKey);
    }
  }, [seenLessonNodeKeys, completedKpKeys, nodeLessonKey, kpKey, stageMode, stage]);

  const effectiveSeed = seed ?? 1;
  const exampleContextKey = `${learnerId}__${bundle.node_id}__${bundle.cognitive_level}__${bundle.problem_instance_id ?? ""}__${effectiveSeed}`;
  const [exampleTabOverride, setExampleTabOverride] = useState<{
    forKey: string;
    kp: number;
  } | null>(null);
  const activeExampleKp =
    exampleTabOverride && exampleTabOverride.forKey === exampleContextKey
      ? exampleTabOverride.kp
      : bundle.cognitive_level;

  const [fetchedExamples, setFetchedExamples] = useState<
    Record<string, FetchedExampleTabEntry>
  >({});
  const [loadingExampleKey, setLoadingExampleKey] = useState<string | null>(
    null
  );
  const [exampleTabError, setExampleTabError] = useState<string | null>(null);
  const exampleFetchAbortRef = useRef<AbortController | null>(null);
  const exampleFetchSeqRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (exampleFetchAbortRef.current) {
        exampleFetchAbortRef.current.abort();
        exampleFetchAbortRef.current = null;
      }
      exampleFetchSeqRef.current += 1;
    };
  }, [exampleContextKey]);

  const problemStartTimeRef = useRef<number | null>(null);
  const timedProblemKeyRef = useRef<string | null>(null);
  const scrolledProblemKeyRef = useRef<string | null>(null);
  const practiceCardRef = useRef<HTMLElement | null>(null);
  const fadedInputRef = useRef<HTMLInputElement | null>(null);
  const startPracticeBtnRef = useRef<HTMLButtonElement | null>(null);
  const practiceInputRef = useRef<HTMLInputElement | null>(null);
  const practiceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const lowerBoundInputRef = useRef<HTMLInputElement | null>(null);
  const firstMultiPartRef = useRef<
    HTMLInputElement | HTMLTextAreaElement | null
  >(null);
  const multiPartInputRefs = useRef<
    (HTMLInputElement | HTMLTextAreaElement | null)[]
  >([]);
  const firstStatementReasonInputRef = useRef<HTMLInputElement | null>(null);
  const firstSketchInputRef = useRef<HTMLInputElement | null>(null);
  const nextProblemBtnRef = useRef<HTMLButtonElement | null>(null);

  const problemKey = [
    learnerId,
    bundle.problem_instance_id ?? "",
    bundle.node_id,
    bundle.task_id ?? "",
    bundle.sub_variant ?? "",
    uiInputType,
    bundle.expected_arity ?? "",
    bundle.cognitive_level,
    effectiveSeed,
    bundle.prompt_sa_latex,
    bundle.worked_example?.example_prompt_sa_latex ?? "",
    bundle.worked_example?.faded_step_prompt_latex ?? "",
    bundle.worked_example?.faded_step_canonical_answer ?? "",
  ].join("__");
  const [prevProblemKey, setPrevProblemKey] = useState<string>(problemKey);
  const currentProblemInstanceKey = bundle.problem_instance_id ?? problemKey;
  const [prevProblemInstanceKey, setPrevProblemInstanceKey] = useState<string>(
    currentProblemInstanceKey
  );
  const [prevNodeId, setPrevNodeId] = useState<string>(bundle.node_id);

  if (bundle.node_id !== prevNodeId) {
    setPrevNodeId(bundle.node_id);
    setShowMasterySummary(false);
    setExtraRepsMode(false);
  }

  if (currentProblemInstanceKey !== prevProblemInstanceKey) {
    setPrevProblemInstanceKey(currentProblemInstanceKey);
    setShowAttempt1Steps(isBundleMultiLineRetry);
  } else if (isBundleMultiLineRetry && !showAttempt1Steps) {
    setShowAttempt1Steps(true);
  }

  if (problemKey !== prevProblemKey) {
    setPrevProblemKey(problemKey);
    const withWe = Boolean(bundle.worked_example);
    const withLesson =
      withWe || Boolean(bundle.lesson_markdown) || hasBlueprintLesson;
    const isRetryOrTwinNext = isRetryOrTwinFsmState(bundle.fsm_state);
    const alreadyCompletedThisKp =
      completedKpKeys.includes(kpKey) ||
      COMPLETED_KP_KEYS.has(kpKey) ||
      kpQuestionsCompleted > 0 ||
      isRetryOrTwinNext;
    const alreadySeenNodeLesson =
      seenLessonNodeKeys.includes(nodeLessonKey) ||
      SEEN_LESSON_NODE_KEYS.has(nodeLessonKey) ||
      alreadyCompletedThisKp;

    // Always clear faded-step inputs, feedback, and Example tab override on problem/node/KP/seed changes.
    setExampleTabOverride(null);
    setLoadingExampleKey(null);
    setExampleTabError(null);
    setFadedInput("");
    setFadedChips([]);
    setFadedLowerBound("");
    setFadedUpperBound("");
    setFadedMultiPartValues([]);

    if (withWe && alreadyCompletedThisKp) {
      if (!completedKpKeys.includes(kpKey)) {
        setCompletedKpKeys((prev) => [...prev, kpKey]);
      }
      if (!seenLessonNodeKeys.includes(nodeLessonKey)) {
        setSeenLessonNodeKeys((prev) => [...prev, nodeLessonKey]);
      }
      setStage("STAGE_3_PRACTICE");
      setFadedStatus("CORRECT");
    } else if (withWe) {
      setStage("STAGE_2_FADED_STEP");
      setFadedStatus("IDLE");
    } else {
      setStage("STAGE_3_PRACTICE");
      setFadedStatus("IDLE");
    }

    // Show Study Cards / Full Lesson Notes automatically at the start of Stage 1 ONLY.
    // Advancing to Stage 2, 3, or 4, or continuing after a retry/twin problem, stays in Practice mode.
    if (withLesson && bundle.cognitive_level === 1 && !alreadySeenNodeLesson) {
      setSeenLessonNodeKeys((prev) =>
        prev.includes(nodeLessonKey) ? prev : [...prev, nodeLessonKey]
      );
      setStageMode("lesson");
      setIsNotebookCollapsed(false);
      setIsMobilePracticeNotebookOpen(false);
    } else {
      if (!seenLessonNodeKeys.includes(nodeLessonKey)) {
        setSeenLessonNodeKeys((prev) => [...prev, nodeLessonKey]);
      }
      setStageMode("practice");
      setIsMobilePracticeNotebookOpen(false);
    }

    setHintTier(0);
    setHintAssistedForProblem(false);
    setActiveMultiLineRetryHint(null);
    setShowAttempt1Steps(isBundleMultiLineRetry);
    setGlossaryToken(null);
    setPracticeInput("");
    setSelectedChips([]);
    setLowerBound("");
    setUpperBound("");
    setSelectedMcqOptionId("");
    setSelectedMcqLabel("");
    setMultiPartValues(Array(resolveMultiPartArity(bundle)).fill(""));
    setActiveMultiPartIdx(0);
    setStatementReasonValues(
      buildInitialStatementReasonValues(bundle.statement_reason_spec)
    );
    setSketchAnchorValues(buildInitialSketchAnchorValues(bundle.sketch_prompt));
    setSketchSubmitEventId(null);
    setSketchSelfCheckResult(null);
    setIsSubmittingSelfCheck(false);
    setSketchSelfCheckError(null);
    setActiveRetryWorkingPrompt(null);
    setRetryWorkingSteps([]);
    setRetryForkPhase(initialForkActive ? "FORK_DECISION" : "NONE");
    setSlipRetryAvailable(Boolean(!isMcqProblem && bundle.slip_retry_available));
    setUsedSlipRetry(Boolean(bundle.used_slip_retry));
    setSlipRetryBanner(
      initialForkActive
        ? bundle.slip_retry_banner || DEFAULT_SLIP_RETRY_BANNER
        : null
    );
    setIsChoosingStepByStep(false);
    setSelectedReasonCode("");
    setReasonQuery("");
    setSubmitResult(null);
    setFeedbackSeq(0);
    setFeedbackFlash(false);
    setNetworkError(null);
    setGodModeNotice(null);
  }

  // Single source of truth for the currently displayed Example tab (1..4).
  // Active KP ALWAYS reads directly from fresh bundle props; non-active tabs
  // read from the node+KP+seed-keyed /v1/practice/example cache.
  const isViewingBundleKp = activeExampleKp === bundle.cognitive_level;
  const activeExampleCacheKey = `${bundle.node_id}__kp_${activeExampleKp}__seed_${effectiveSeed}`;
  const fetchedForActiveTab = isViewingBundleKp
    ? undefined
    : fetchedExamples[activeExampleCacheKey];

  const activeTabWorkedExample: InteractiveWorkedExample | null =
    isViewingBundleKp
      ? bundle.worked_example ?? null
      : fetchedForActiveTab?.workedExample ?? null;
  const activeTabTwinExample: InteractiveWorkedExample | null =
    isViewingBundleKp
      ? bundle.twin_example ?? null
      : fetchedForActiveTab?.twinExample ?? null;

  // The exact worked example shown in the left notebook during Stage 2 (I_DO),
  // and used by the right-hand faded-step prompt, Check Step validator, and Auto-Fill.
  const activeDisplayedWorkedExample: InteractiveWorkedExample | null =
    activeTabWorkedExample ?? activeTabTwinExample ?? null;

  const fadedChoiceItems: MultipleChoiceOption[] = useMemo(() => {
    const opts = activeDisplayedWorkedExample?.faded_step_options;
    if (Array.isArray(opts) && opts.length >= 2) {
      return opts;
    }
    const choices = activeDisplayedWorkedExample?.faded_step_choices;
    if (Array.isArray(choices) && choices.length >= 2) {
      return choices.map((choice, idx) => ({
        option_id: String.fromCharCode(65 + idx),
        label_sa_latex: choice,
      }));
    }
    return [];
  }, [activeDisplayedWorkedExample]);

  const hasStructuredFadedOptions =
    Array.isArray(activeDisplayedWorkedExample?.faded_step_options) &&
    activeDisplayedWorkedExample.faded_step_options.length >= 2;

  const hasFadedChoices = fadedChoiceItems.length >= 2;

  const activeFadedSemanticType = useMemo(() => {
    const explicit = activeDisplayedWorkedExample?.faded_step_input_type;
    if (explicit) return explicit;
    if (hasFadedChoices) return "mcq";
    const canon = activeDisplayedWorkedExample?.faded_step_canonical_answer || "";
    if (isSaCoordinatePairCanonical(canon)) return "coordinate";
    if (parseLinearEquationCoeffs(canon, true) !== null) return "equation";
    return "numeric";
  }, [activeDisplayedWorkedExample, hasFadedChoices]);

  const isLoadingActiveExample =
    !isViewingBundleKp && loadingExampleKey === activeExampleCacheKey;
  const activeExampleError = !isViewingBundleKp ? exampleTabError : null;

  const cachedExampleKps = useMemo(() => {
    return [1, 2, 3, 4].filter((k) => {
      if (k === bundle.cognitive_level) {
        return Boolean(bundle.worked_example || bundle.twin_example);
      }
      const entry =
        fetchedExamples[`${bundle.node_id}__kp_${k}__seed_${effectiveSeed}`];
      return Boolean(entry?.workedExample || entry?.twinExample);
    });
  }, [
    bundle.cognitive_level,
    bundle.node_id,
    bundle.worked_example,
    bundle.twin_example,
    effectiveSeed,
    fetchedExamples,
  ]);

  const activeFadedUiInputType: UiInputType = useMemo(() => {
    const rawType = isViewingBundleKp
      ? uiInputType
      : fetchedForActiveTab?.uiInputType
      ? resolveUiInputType({
          ...bundle,
          ui_input_type: fetchedForActiveTab.uiInputType,
          mc_options: null,
        })
      : uiInputType;
    const canon =
      activeDisplayedWorkedExample?.faded_step_canonical_answer || "";
    const exPrompt =
      activeDisplayedWorkedExample?.example_prompt_sa_latex || "";

    if (
      rawType === "multi_select_chips" &&
      !isSetClassificationCanonical(canon)
    ) {
      return "math_input";
    }
    if (
      rawType === "two_box_bounds" &&
      !isTwoBoxBoundsCanonical(canon, exPrompt)
    ) {
      return "math_input";
    }
    return rawType;
  }, [
    isViewingBundleKp,
    uiInputType,
    fetchedForActiveTab,
    bundle,
    activeDisplayedWorkedExample,
  ]);

  const activeFadedGradingMode: string | null = useMemo(() => {
    const rawMode = isViewingBundleKp
      ? bundle.grading_mode ?? null
      : fetchedForActiveTab?.gradingMode ?? bundle.grading_mode ?? null;
    const canon =
      activeDisplayedWorkedExample?.faded_step_canonical_answer || "";
    const exPrompt =
      activeDisplayedWorkedExample?.example_prompt_sa_latex || "";

    if (
      rawMode?.toLowerCase() === "set_classification" &&
      !isSetClassificationCanonical(canon)
    ) {
      return null;
    }
    if (
      rawMode?.toLowerCase() === "integer_bounds" &&
      !isTwoBoxBoundsCanonical(canon, exPrompt)
    ) {
      return null;
    }
    return rawMode;
  }, [
    isViewingBundleKp,
    bundle.grading_mode,
    fetchedForActiveTab,
    activeDisplayedWorkedExample,
  ]);

  const prevPhaseViewRef = useRef<string>(
    `${stageMode}__${stage}__${showMasterySummary ? "mastery" : "active"}`
  );

  useEffect(() => {
    const nextPhaseView = `${stageMode}__${stage}__${
      showMasterySummary ? "mastery" : "active"
    }`;
    if (prevPhaseViewRef.current !== nextPhaseView) {
      prevPhaseViewRef.current = nextPhaseView;
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "auto" });
      }
    }
  }, [stageMode, stage, showMasterySummary]);

  useEffect(() => {
    if (stageMode !== "practice") return;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    if (
      stage === "STAGE_2_FADED_STEP" &&
      fadedStatus === "IDLE" &&
      !isLoadingActiveExample &&
      Boolean(activeDisplayedWorkedExample) &&
      !hasFadedChoices
    ) {
      if (isDesktopFinePointer()) {
        timerId = setTimeout(() => {
          focusDesktopOnly(fadedInputRef.current, true);
        }, 60);
      }
    } else if (stage === "STAGE_3_PRACTICE") {
      const isFreshProblem = timedProblemKeyRef.current !== problemKey;
      if (isFreshProblem) {
        timedProblemKeyRef.current = problemKey;
        problemStartTimeRef.current = Date.now();
      }
      if (isDesktopFinePointer()) {
        timerId = setTimeout(() => {
          if (uiInputType === "two_box_bounds") {
            focusDesktopOnly(lowerBoundInputRef.current, true);
          } else if (uiInputType === "multi_part_inputs") {
            focusDesktopOnly(firstMultiPartRef.current, true);
          } else if (uiInputType === "multi_line_steps") {
            focusDesktopOnly(
              practiceTextareaRef.current ?? practiceInputRef.current,
              true
            );
          } else if (uiInputType === "statement_reason_picker") {
            focusDesktopOnly(firstStatementReasonInputRef.current, true);
          } else if (uiInputType === "sketch_with_self_check") {
            focusDesktopOnly(firstSketchInputRef.current, true);
          } else if (uiInputType === "math_input") {
            focusDesktopOnly(
              practiceTextareaRef.current ?? practiceInputRef.current,
              true
            );
          }
        }, 60);
      } else if (
        !hasTopBar &&
        !inspector &&
        !teacherGodMode &&
        scrolledProblemKeyRef.current !== problemKey
      ) {
        scrolledProblemKeyRef.current = problemKey;
        timerId = setTimeout(() => {
          practiceCardRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        }, 60);
      }
    }
    return () => {
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [
    stageMode,
    stage,
    fadedStatus,
    problemKey,
    uiInputType,
    activeExampleKp,
    isLoadingActiveExample,
    activeDisplayedWorkedExample,
    hasFadedChoices,
    hasTopBar,
    inspector,
    teacherGodMode,
  ]);

  const insertIntoInput = (
    inputRef: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>,
    currentVal: string,
    setVal: React.Dispatch<React.SetStateAction<string>>,
    snippet: string,
    cursorOffset: number = snippet.length
  ) => {
    const el = inputRef.current;
    if (!el) {
      setVal(currentVal + snippet);
      return;
    }

    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const selectedText = currentVal.slice(start, end);

    let nextValue: string;
    let nextCursorPos: number;

    if (selectedText && snippet === "()") {
      nextValue =
        currentVal.slice(0, start) +
        `(${selectedText})` +
        currentVal.slice(end);
      nextCursorPos = start + selectedText.length + 2;
    } else if (selectedText && snippet === "sqrt()") {
      nextValue =
        currentVal.slice(0, start) +
        `sqrt(${selectedText})` +
        currentVal.slice(end);
      nextCursorPos = start + selectedText.length + 6;
    } else {
      nextValue =
        currentVal.slice(0, start) + snippet + currentVal.slice(end);
      nextCursorPos = start + cursorOffset;
    }

    setVal(nextValue);
    if (isDesktopFinePointer()) {
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }, 0);
    }
  };

  const handleSelectExampleTab = async (k: number) => {
    const isTabChanged = k !== activeExampleKp;
    setExampleTabOverride(
      k === bundle.cognitive_level
        ? null
        : { forKey: exampleContextKey, kp: k }
    );
    setExampleTabError(null);

    if (isTabChanged || !isPracticeStage) {
      setFadedInput("");
      setFadedChips([]);
      setFadedLowerBound("");
      setFadedUpperBound("");
      setFadedMultiPartValues([]);
      if (!isPracticeStage) {
        setFadedStatus("IDLE");
      }
    }

    if (k === bundle.cognitive_level) {
      if (exampleFetchAbortRef.current) {
        exampleFetchAbortRef.current.abort();
        exampleFetchAbortRef.current = null;
      }
      exampleFetchSeqRef.current += 1;
      setLoadingExampleKey(null);
      return;
    }

    const tabCacheKey = `${bundle.node_id}__kp_${k}__seed_${effectiveSeed}`;
    const cached = fetchedExamples[tabCacheKey];
    if (cached && (cached.workedExample || cached.twinExample)) {
      if (exampleFetchAbortRef.current) {
        exampleFetchAbortRef.current.abort();
        exampleFetchAbortRef.current = null;
      }
      exampleFetchSeqRef.current += 1;
      setLoadingExampleKey(null);
      return;
    }

    if (exampleFetchAbortRef.current) {
      exampleFetchAbortRef.current.abort();
    }
    const controller = new AbortController();
    exampleFetchAbortRef.current = controller;
    const seq = ++exampleFetchSeqRef.current;

    setLoadingExampleKey(tabCacheKey);
    try {
      const params = new URLSearchParams({
        node_id: bundle.node_id,
        cognitive_level: String(k),
        seed: String(effectiveSeed),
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
        worked_example?: InteractiveWorkedExample | null;
        twin_example?: InteractiveWorkedExample | null;
        diagram_spec?: AnyDiagramSpec | null;
        lesson_markdown?: string | null;
        ui_input_type?: UiInputType | string | null;
        grading_mode?: string | null;
      } = await res.json();

      if (controller.signal.aborted || seq !== exampleFetchSeqRef.current) {
        return;
      }

      const workedEx = data.worked_example
        ? {
            ...data.worked_example,
            diagram_spec:
              data.worked_example.diagram_spec ?? data.diagram_spec ?? null,
          }
        : null;
      const twinEx = data.twin_example
        ? {
            ...data.twin_example,
            diagram_spec:
              data.twin_example.diagram_spec ?? data.diagram_spec ?? null,
          }
        : null;

      setFetchedExamples((prev) => ({
        ...prev,
        [tabCacheKey]: {
          workedExample: workedEx,
          twinExample: twinEx,
          topicTitle: data.topic_title ?? null,
          lessonMarkdown: data.lesson_markdown ?? null,
          uiInputType: data.ui_input_type ?? null,
          gradingMode: data.grading_mode ?? null,
        },
      }));
    } catch (err) {
      if (
        controller.signal.aborted ||
        seq !== exampleFetchSeqRef.current ||
        (err instanceof DOMException && err.name === "AbortError") ||
        (err instanceof Error && err.name === "AbortError")
      ) {
        return;
      }
      setExampleTabError("Could not load that stage's example.");
    } finally {
      if (exampleFetchAbortRef.current === controller) {
        exampleFetchAbortRef.current = null;
      }
      setLoadingExampleKey((cur) => (cur === tabCacheKey ? null : cur));
    }
  };

  const markKpExampleDone = () => {
    COMPLETED_KP_KEYS.add(kpKey);
    SEEN_LESSON_NODE_KEYS.add(nodeLessonKey);
    setCompletedKpKeys((prev) => (prev.includes(kpKey) ? prev : [...prev, kpKey]));
    setSeenLessonNodeKeys((prev) =>
      prev.includes(nodeLessonKey) ? prev : [...prev, nodeLessonKey]
    );
  };

  const handleProceedToPractice = () => {
    markKpExampleDone();
    setFadedStatus("CORRECT");
    setStage("STAGE_3_PRACTICE");
    setIsMobilePracticeNotebookOpen(false);
  };

  const fadedMultiPartCount = useMemo(() => {
    const ans =
      activeDisplayedWorkedExample?.faded_step_canonical_answer || "";
    if (activeFadedUiInputType !== "multi_part_inputs" || !ans.includes(";")) {
      return 0;
    }
    return ans.split(";").map((s) => s.trim()).filter(Boolean).length;
  }, [activeDisplayedWorkedExample, activeFadedUiInputType]);

  const getSerializedFadedInput = (): string => {
    if (hasFadedChoices) {
      return fadedInput.trim();
    }
    if (activeFadedUiInputType === "multi_select_chips") {
      return NUMBER_SET_CHIPS.map((c) => c.value)
        .filter((v) => fadedChips.includes(v))
        .join("; ");
    }
    if (activeFadedUiInputType === "two_box_bounds") {
      const lo = fadedLowerBound.trim();
      const hi = fadedUpperBound.trim();
      return lo && hi ? `${lo}; ${hi}` : "";
    }
    if (
      activeFadedUiInputType === "multi_part_inputs" &&
      fadedMultiPartCount > 1
    ) {
      const vals = Array.from(
        { length: fadedMultiPartCount },
        (_, i) => (fadedMultiPartValues[i] ?? "").trim()
      );
      return vals.every((v) => v.length > 0) ? vals.join("; ") : "";
    }
    return fadedInput.trim();
  };

  const handleFadedStepSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoadingActiveExample) return;
    if (!activeDisplayedWorkedExample) {
      if (isViewingBundleKp && !bundle.worked_example) {
        handleProceedToPractice();
      }
      return;
    }
    if (fadedStatus === "CORRECT") {
      if (isViewingBundleKp) {
        handleProceedToPractice();
      } else {
        void handleSelectExampleTab(bundle.cognitive_level);
      }
      return;
    }

    const submittedFaded = getSerializedFadedInput();
    const isMatch = isFadedStepAnswerCorrect(
      submittedFaded,
      activeDisplayedWorkedExample.faded_step_canonical_answer,
      {
        gradingMode: activeFadedGradingMode,
        uiInputType: activeFadedUiInputType,
        hasChoices: hasFadedChoices,
        fadedStepInputType: activeDisplayedWorkedExample.faded_step_input_type,
        fadedStepOptions: activeDisplayedWorkedExample.faded_step_options,
        fadedStepChoices: activeDisplayedWorkedExample.faded_step_choices,
      }
    );

    if (isMatch) {
      if (isViewingBundleKp) {
        markKpExampleDone();
      }
      setFadedStatus("CORRECT");
      setTimeout(() => {
        focusDesktopOnly(startPracticeBtnRef.current);
      }, 50);
    } else {
      setFadedStatus("INCORRECT");
    }
  };

  const handleInspectorAutoFill = async () => {
    if (isAutoFilling) return;
    setGodModeNotice(null);

    // If currently in Full Lesson mode, drop straight into practice/faded step so the filled input is visible.
    if (stageMode === "lesson") {
      setStageMode("practice");
    }

    // Stage 2 (Faded Step): populate directly from the currently displayed worked example's canonical answer
    if (
      !isPracticeStage &&
      !isLoadingActiveExample &&
      activeDisplayedWorkedExample &&
      fadedStatus !== "CORRECT"
    ) {
      if (hasFadedChoices) {
        const rawCanon = (
          activeDisplayedWorkedExample.faded_step_canonical_answer || ""
        ).trim();
        const matchedOpt = fadedChoiceItems.find(
          (o) =>
            o.option_id.trim().toUpperCase() === rawCanon.toUpperCase() ||
            normalizeMcqLabelCompare(o.label_sa_latex) ===
              normalizeMcqLabelCompare(rawCanon)
        );
        const fillVal = matchedOpt
          ? hasStructuredFadedOptions
            ? matchedOpt.option_id
            : matchedOpt.label_sa_latex
          : rawCanon;
        setFadedInput(fillVal);
        setFadedStatus("IDLE");
        setGodModeNotice("Auto-filled Worked Example step.");
        return;
      }
      const canon = formatSaDecimalInput(
        activeDisplayedWorkedExample.faded_step_canonical_answer
      );
      setFadedInput(canon);
      if (activeFadedUiInputType === "multi_select_chips") {
        setFadedChips(Array.from(normalizeSetTokens(canon)));
      } else if (activeFadedUiInputType === "two_box_bounds") {
        const parts = canon.split(/[;,\s]+/).filter(Boolean);
        setFadedLowerBound(parts[0] ?? "");
        setFadedUpperBound(parts[1] ?? "");
      } else if (
        activeFadedUiInputType === "multi_part_inputs" &&
        fadedMultiPartCount > 1
      ) {
        const parts = canon.split(";").map((s) => s.trim());
        setFadedMultiPartValues(parts);
      }
      setFadedStatus("IDLE");
      setGodModeNotice("Auto-filled Worked Example step.");
      return;
    }

    if (!bundle.problem_instance_id) return;
    setIsAutoFilling(true);
    try {
      let data: {
        ui_input_type?: string;
        canonical_answers: string[];
        raw_input: string;
        correct_option_id?: string | null;
        correct_option_label?: string | null;
        expected_reason_code?: string | null;
        canonical_anchors?: CanonicalSketchAnchor[] | null;
        solution_visual_spec?: CartesianDiagramSpec | null;
      };
      if (teacherGodMode) {
        data = await fetchTeacherGodModeAnswer({
          problemInstanceId: bundle.problem_instance_id,
        });
      } else {
        const resolvedApiBase = apiBaseUrl || getApiBaseUrl();
        const res = await fetch(
          `${resolvedApiBase}/v1/practice/inspector/answer?problem_instance_id=${encodeURIComponent(
            bundle.problem_instance_id
          )}`,
          {
            method: "GET",
            headers: getAuthHeaders({ Accept: "application/json" }),
            cache: "no-store",
          }
        );
        if (handleUnauthorizedResponse(res.status)) {
          return;
        }
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        data = await res.json();
      }

      let filledDisplay = formatSaDecimalInput(data.raw_input || "");
      if (uiInputType === "multi_select_chips") {
        setSelectedChips(
          Array.from(normalizeSetTokens(data.canonical_answers.join("; ")))
        );
      } else if (uiInputType === "two_box_bounds") {
        setLowerBound(data.canonical_answers[0] ?? "");
        setUpperBound(data.canonical_answers[1] ?? "");
      } else if (uiInputType === "single_select_mcq") {
        const opts = bundle.mc_options || [];
        const candidateLabel = data.correct_option_label || data.raw_input || "";
        const matched =
          opts.find(
            (o) =>
              data.correct_option_id &&
              o.option_id.toUpperCase() === data.correct_option_id.toUpperCase()
          ) ||
          opts.find(
            (o) =>
              normalizeChoiceLabel(o.label_sa_latex) ===
              normalizeChoiceLabel(candidateLabel)
          ) ||
          opts.find(
            (o) =>
              normalizeMathExpression(o.label_sa_latex) ===
              normalizeMathExpression(candidateLabel)
          );
        if (matched) {
          setSelectedMcqOptionId(matched.option_id);
          setSelectedMcqLabel(matched.label_sa_latex);
          filledDisplay = matched.label_sa_latex;
        } else {
          const fallbackLabel = data.correct_option_label || data.raw_input;
          setSelectedMcqLabel(fallbackLabel);
          filledDisplay = fallbackLabel;
        }
      } else if (uiInputType === "multi_part_inputs") {
        let sourceParts = data.canonical_answers || [];
        if (sourceParts.length === 1 && sourceParts[0].includes(";")) {
          sourceParts = sourceParts[0].split(";");
        } else if (
          sourceParts.length < multiPartFields.length &&
          (data.raw_input || "").includes(";")
        ) {
          sourceParts = (data.raw_input || "").split(";");
        }
        const expectedLen = Math.max(multiPartFields.length, sourceParts.length);
        const allowMultiPartStepLines =
          !isForkDecisionPending &&
          !isSlipRetryEntryActive &&
          (isActiveRetryState || isBundleMultiLineRetry || showAttempt1Steps);
        const formattedParts = Array.from({ length: expectedLen }, (_, idx) => {
          const rawPart = sourceParts[idx] ?? "";
          if (multiPartFields[idx]?.multiline) {
            const cleanedLines = rawPart
              .replace(/\r\n/g, "\n")
              .split("\n")
              .map((line) => formatSaDecimalInput(line))
              .filter(Boolean);
            if (!allowMultiPartStepLines && cleanedLines.length > 0) {
              return cleanedLines[cleanedLines.length - 1];
            }
            return cleanedLines.join("\n");
          }
          return formatSaDecimalInput(rawPart);
        });
        setMultiPartValues(formattedParts);
        filledDisplay = formattedParts
          .map((p) => p.replace(/\n/g, " / "))
          .join("; ");
      } else if (uiInputType === "multi_line_steps") {
        let rawSourceLines =
          data.canonical_answers && data.canonical_answers.length > 1
            ? data.canonical_answers
            : (data.raw_input || data.canonical_answers?.[0] || "")
                .replace(/\r\n/g, "\n")
                .split("\n");
        if (
          rawSourceLines.length <= 1 &&
          (rawSourceLines[0] || "").includes(";")
        ) {
          rawSourceLines = rawSourceLines[0].split(";");
        }
        const expectedCount = Math.max(
          multiLineGuide?.expectedSteps || 0,
          bundle.expected_arity || 0,
          data.canonical_answers?.length || 0
        );
        const lines = rawSourceLines
          .map((s) => formatSaDecimalInput(s))
          .filter(Boolean)
          .slice(0, expectedCount > 0 ? expectedCount : undefined);
        if (
          lines.length > 0 &&
          multiLineGuide?.mode !== "pattern_rule" &&
          multiLineGuide?.mode !== "algebraic_steps" &&
          multiLineGuide?.mode !== "factorisation_steps" &&
          multiLineGuide?.mode !== "algebraic_fraction_steps"
        ) {
          const last = lines[lines.length - 1];
          const isBareConstant = /^-?\d+(?:,\d+)?(?:\/-?\d+)?$/.test(last);
          if (!last.includes("=") && isBareConstant) {
            const targetVar = multiLineGuide?.targetVar || "x";
            lines[lines.length - 1] = `${targetVar} = ${last}`;
          }
        }
        if (isBookFirstDirectAttempt) {
          const finalAnswerLine =
            lines[lines.length - 1] ??
            formatSaDecimalInput(
              data.raw_input || data.canonical_answers?.[0] || ""
            );
          filledDisplay = finalAnswerLine;
          setPracticeInput(finalAnswerLine);
        } else {
          filledDisplay = lines.join("; ");
          setPracticeInput(lines.join("\n"));
        }
      } else if (
        uiInputType === "statement_reason_picker" &&
        bundle.statement_reason_spec
      ) {
        const parsed = parseCanonicalStatementReasonAnswer(
          bundle.statement_reason_spec,
          data
        );
        setStatementReasonValues(parsed.values);
        filledDisplay = parsed.display || filledDisplay;
      } else if (
        uiInputType === "sketch_with_self_check" &&
        bundle.sketch_prompt
      ) {
        const anchors = bundle.sketch_prompt.anchors;
        const canonicalList = data.canonical_anchors ?? [];
        const nextValues = buildInitialSketchAnchorValues(bundle.sketch_prompt);
        const filledPairs: string[] = [];
        anchors.forEach((anchor, idx) => {
          const matchedCanon =
            canonicalList.find((c) => c.anchor_id === anchor.anchor_id) ??
            canonicalList[idx];
          if (matchedCanon) {
            const xVal =
              anchor.x_fixed !== null
                ? anchor.x_fixed
                : formatSaDecimalInput(String(matchedCanon.canonical_x ?? ""));
            const yVal =
              anchor.y_fixed !== null
                ? anchor.y_fixed
                : formatSaDecimalInput(String(matchedCanon.canonical_y ?? ""));
            nextValues[anchor.anchor_id] = { x: xVal, y: yVal };
            filledPairs.push(`(${xVal} ; ${yVal})`);
          }
        });
        setSketchAnchorValues(nextValues);
        filledDisplay = filledPairs.join(", ") || filledDisplay;
      } else {
        const rawSource =
          data.raw_input ||
          (data.canonical_answers ? data.canonical_answers.join("; ") : "");
        const formatted = formatSaDecimalInput(rawSource);
        filledDisplay = formatted;
        setPracticeInput(formatted);
      }
      if (data.expected_reason_code) {
        setSelectedReasonCode(data.expected_reason_code);
      }
      setGodModeNotice(`Auto-filled: ${filledDisplay}`);
    } catch {
      setGodModeNotice("Could not fetch canonical answer from backend.");
    } finally {
      setIsAutoFilling(false);
    }
  };

  const handleRevealCanonicalAnswer = async () => {
    if (isRevealingAnswer) return;
    setGodModeNotice(null);

    if (
      !isPracticeStage &&
      !isLoadingActiveExample &&
      activeDisplayedWorkedExample
    ) {
      const canon = formatSaDecimalInput(
        activeDisplayedWorkedExample.faded_step_canonical_answer
      );
      setGodModeNotice(`Canonical answer: ${canon}`);
      return;
    }

    if (!bundle.problem_instance_id) {
      setGodModeNotice("No problem instance is available for answer reveal.");
      return;
    }

    setIsRevealingAnswer(true);
    try {
      const data = await fetchTeacherGodModeAnswer({
        problemInstanceId: bundle.problem_instance_id,
      });
      const sketchAnchorDisplay =
        data.canonical_anchors && data.canonical_anchors.length > 0
          ? data.canonical_anchors
              .map(
                (a) =>
                  `(${formatSaDecimalInput(String(a.canonical_x ?? ""))} ; ${formatSaDecimalInput(String(a.canonical_y ?? ""))})`
              )
              .join(", ")
          : "";
      const display =
        sketchAnchorDisplay ||
        data.correct_option_label ||
        formatSaDecimalInput(
          data.raw_input || (data.canonical_answers || []).join("; ")
        );
      setGodModeNotice(
        display
          ? `Canonical answer: ${display}`
          : "Canonical answer returned empty."
      );
    } catch (err) {
      setGodModeNotice(
        err instanceof Error && err.message
          ? `Could not reveal answer (${err.message}).`
          : "Could not reveal canonical answer."
      );
    } finally {
      setIsRevealingAnswer(false);
    }
  };

  const handleInspectorMasterClick = async () => {
    if (!onInstantMasterNode || isMasteringNode) return;
    setIsMasteringNode(true);
    setGodModeNotice(null);
    try {
      await onInstantMasterNode();
      setGodModeNotice(`Mastered ${bundle.node_id} & unlocked successors.`);
    } catch (err) {
      setGodModeNotice(
        err instanceof Error && err.message
          ? `Could not master node (${err.message}).`
          : "Could not master node."
      );
    } finally {
      setIsMasteringNode(false);
    }
  };

  const handleSketchAnchorSubmit = async (
    anchorAnswers: SketchAnchorAnswer[],
    isSlipRetryAttempt: boolean
  ) => {
    if (isSubmitting || !bundle.problem_instance_id) return;

    setIsSubmitting(true);
    setNetworkError(null);
    setSketchSelfCheckError(null);

    const nowMs = Date.now();
    const rawElapsed =
      problemStartTimeRef.current !== null
        ? nowMs - problemStartTimeRef.current
        : 0;
    const responseTimeMs = Math.max(0, Math.round(rawElapsed));
    const eventId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "00000000-0000-4000-8000-" +
          Math.random().toString(16).substring(2, 14).padEnd(12, "0");

    try {
      const resolvedApiBase = apiBaseUrl || getApiBaseUrl();
      const submitBody: PracticeSubmitRequest = {
        learner_id: learnerId,
        problem_instance_id: bundle.problem_instance_id,
        raw_input: "",
        anchor_answers: anchorAnswers,
        is_slip_retry: isSlipRetryAttempt,
        response_time_ms: responseTimeMs,
        event_id: eventId,
        client_timestamp: new Date().toISOString(),
        hint_assisted: hintAssistedForProblem || hintTier > 0,
      };
      const res = await fetch(`${resolvedApiBase}/v1/practice/submit`, {
        method: "POST",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify(submitBody),
      });

      if (handleUnauthorizedResponse(res.status)) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.detail || `Server responded with status ${res.status}`
        );
      }

      const data = normalisePracticeSubmitResponse(await res.json());
      markKpExampleDone();
      setSubmitResult(data);
      setSketchSubmitEventId(data.event_id || eventId);
      setSketchSelfCheckResult(null);
      setFeedbackSeq((prev) => prev + 1);
      problemStartTimeRef.current = Date.now();

      if (data.evaluation_status === "CORRECT" || data.is_correct) {
        setFadedStatus("CORRECT");
      }

      if (onSubmissionEvaluated) {
        const summary = anchorAnswers
          .map((a) => `(${a.x} ; ${a.y})`)
          .join("; ");
        onSubmissionEvaluated(data, summary);
      }
    } catch (err) {
      setNetworkError(
        err instanceof Error
          ? err.message
          : "Unable to reach the Axiom grading server."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSketchSelfCheck = async (params: {
    outcome: "matched" | "mismatch";
    checkedIds: string[];
    failedCheckIds: string[];
  }) => {
    if (isSubmittingSelfCheck || !bundle.problem_instance_id) return;
    const attemptId = submitResult?.event_id || sketchSubmitEventId || "";
    if (!attemptId) {
      setSketchSelfCheckError(
        "Missing attempt reference. Please try submitting again."
      );
      return;
    }

    setIsSubmittingSelfCheck(true);
    setSketchSelfCheckError(null);
    try {
      const res = await submitSketchSelfCheck({
        sessionId: bundle.problem_instance_id,
        attemptId,
        outcome: params.outcome,
        checkedIds: params.checkedIds,
        failedCheckIds: params.failedCheckIds,
        learnerId,
        apiBaseUrl,
      });
      setSketchSelfCheckResult(res);
    } catch (err) {
      setSketchSelfCheckError(
        err instanceof Error
          ? err.message
          : "Could not save your self-check. Please try again."
      );
    } finally {
      setIsSubmittingSelfCheck(false);
    }
  };

  const submitPracticePayload = async (rawInputValue: string) => {
    if (!rawInputValue.trim() || isSubmitting || isChoosingStepByStep) return;

    const isSlipRetryAttempt = Boolean(
      !isMcqProblem &&
        retryForkPhase === "SLIP_RETRY_ENTRY" &&
        slipRetryAvailable &&
        !usedSlipRetry
    );
    const isStepByStepRetry = Boolean(
      isBundleMultiLineRetry ||
        Boolean(activeRetryWorkingPrompt) ||
        (submitResult &&
          (submitResult.fsm_state === "S1_SOCRATIC_RETRY" ||
            submitResult.fsm_state === "S2_SOCRATIC_GUIDED"))
    );
    const retryMode: PracticeRetryMode = isSlipRetryAttempt
      ? "slip_retry"
      : isStepByStepRetry
      ? "step_by_step"
      : "default";

    setIsSubmitting(true);
    setNetworkError(null);

    const nowMs = Date.now();
    const rawElapsed =
      problemStartTimeRef.current !== null
        ? nowMs - problemStartTimeRef.current
        : 0;
    const responseTimeMs = Math.max(0, Math.round(rawElapsed));
    const eventId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : "00000000-0000-4000-8000-" +
          Math.random().toString(16).substring(2, 14).padEnd(12, "0");

    try {
      const resolvedApiBase = apiBaseUrl || getApiBaseUrl();
      const submitBody: PracticeSubmitRequest = {
        learner_id: learnerId,
        problem_instance_id: bundle.problem_instance_id,
        raw_input: rawInputValue.trim(),
        reason_code: selectedReasonCode || null,
        response_time_ms: responseTimeMs,
        event_id: eventId,
        client_timestamp: new Date().toISOString(),
        hint_assisted: hintAssistedForProblem || hintTier > 0,
        is_slip_retry: isSlipRetryAttempt,
        retry_mode: retryMode,
      };
      const res = await fetch(`${resolvedApiBase}/v1/practice/submit`, {
        method: "POST",
        headers: getAuthHeaders({
          "Content-Type": "application/json",
        }),
        body: JSON.stringify(submitBody),
      });

      if (handleUnauthorizedResponse(res.status)) {
        throw new Error("Your session has expired. Please sign in again.");
      }

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody.detail || `Server responded with status ${res.status}`
        );
      }

      const data = normalisePracticeSubmitResponse(await res.json());
      markKpExampleDone();
      setSubmitResult(data);
      setFeedbackSeq((prev) => prev + 1);
      setFeedbackFlash(true);
      if (feedbackFlashTimerRef.current !== null) {
        clearTimeout(feedbackFlashTimerRef.current);
      }
      feedbackFlashTimerRef.current = setTimeout(() => {
        setFeedbackFlash(false);
      }, 650);
      problemStartTimeRef.current = Date.now();

      if (onSubmissionEvaluated) {
        onSubmissionEvaluated(data, rawInputValue.trim());
      }

      const isFormatIntercept = data.evaluation_status === "FORMAT_INTERCEPT";
      const isSlipForkResponse = Boolean(
        !isMcqProblem &&
          data.evaluation_status === "INCORRECT" &&
          data.retry_fork_active &&
          data.slip_retry_available &&
          !data.used_slip_retry &&
          !isSlipRetryAttempt
      );
      const revealedSolutionAndLocked =
        !isSlipForkResponse &&
        data.evaluation_status === "INCORRECT" &&
        (Boolean(data.next_problem) ||
          Boolean(
            data.solution_steps_sa_latex &&
              data.solution_steps_sa_latex.length > 0
          ));
      const shouldOpenSlipFork = isSlipForkResponse;

      if (data.evaluation_status === "CORRECT") {
        setRetryForkPhase("NONE");
        setSlipRetryAvailable(false);
        setUsedSlipRetry(data.used_slip_retry || isSlipRetryAttempt);
        setSlipRetryBanner(null);
      } else if (isFormatIntercept) {
        // Zero-penalty FORMAT_INTERCEPT: preserve slip_retry_available cleanly
        // without consuming the 1-slip retry or locking into S1_SOCRATIC_RETRY.
        const preservedSlipAvailable = Boolean(
          !isMcqProblem &&
            !data.used_slip_retry &&
            (data.slip_retry_available ||
              slipRetryAvailable ||
              isSlipRetryAttempt)
        );
        setSlipRetryAvailable(preservedSlipAvailable);
        setUsedSlipRetry(data.used_slip_retry);
        if (isSlipRetryAttempt && preservedSlipAvailable) {
          setRetryForkPhase("SLIP_RETRY_ENTRY");
          setSlipRetryBanner(
            data.slip_retry_banner ?? slipRetryBanner ?? DEFAULT_SLIP_RETRY_BANNER
          );
        } else if (
          !isMcqProblem &&
          data.retry_fork_active &&
          preservedSlipAvailable
        ) {
          setRetryForkPhase("FORK_DECISION");
          setSlipRetryBanner(
            data.slip_retry_banner || slipRetryBanner || DEFAULT_SLIP_RETRY_BANNER
          );
        }
      } else if (shouldOpenSlipFork) {
        setRetryForkPhase("FORK_DECISION");
        setSlipRetryAvailable(true);
        setUsedSlipRetry(false);
        setSlipRetryBanner(
          data.slip_retry_banner || DEFAULT_SLIP_RETRY_BANNER
        );
      } else {
        // Incorrect outside the fork (MCQ, failed 1-slip retry, or direct S1/S2):
        // close the fork immediately with no option for a second slip.
        setRetryForkPhase("NONE");
        setSlipRetryAvailable(false);
        setUsedSlipRetry(data.used_slip_retry || isSlipRetryAttempt);
        setSlipRetryBanner(null);
      }

      const isMultiLineRetryPrompt =
        data.retry_working_prompt?.mode === "multi_line_steps" ||
        uiInputType === "multi_line_steps";
      const isSlipProtectedFormatIntercept =
        isFormatIntercept &&
        (isSlipRetryAttempt || (!isMcqProblem && data.retry_fork_active));
      const enteredSocraticRetry =
        !shouldOpenSlipFork &&
        !isSlipProtectedFormatIntercept &&
        !revealedSolutionAndLocked &&
        !isFormatIntercept &&
        (data.fsm_state === "S1_SOCRATIC_RETRY" ||
          data.fsm_state === "S2_SOCRATIC_GUIDED");

      const isGeometryRetryGuidedState =
        !shouldOpenSlipFork &&
        !isSlipProtectedFormatIntercept &&
        !isMultiLineRetryPrompt &&
        (data.evaluation_status === "INCORRECT" ||
          data.evaluation_status === "FORMAT_INTERCEPT") &&
        !revealedSolutionAndLocked &&
        (data.fsm_state === "S1_SOCRATIC_RETRY" ||
          data.fsm_state === "S2_SOCRATIC_GUIDED");

      const nextRetryPrompt: RetryWorkingPrompt | null =
        isGeometryRetryGuidedState
          ? data.retry_working_prompt ??
            (isWorkingStepsRequiredDiagnostic(data)
              ? buildFallbackRetryWorkingPrompt(bundle.statement_reason_spec)
              : null)
          : null;

      if (
        nextRetryPrompt &&
        nextRetryPrompt.mode !== "multi_line_steps" &&
        !activeRetryWorkingPrompt
      ) {
        setActiveRetryWorkingPrompt(nextRetryPrompt);
        setRetryWorkingSteps(
          buildInitialRetryWorkingSteps(
            nextRetryPrompt,
            statementReasonValues,
            bundle.statement_reason_spec,
            practiceInput
          )
        );
      } else if (
        enteredSocraticRetry &&
        (isStepByStepEligibleInput || uiInputType === "multi_part_inputs") &&
        !activeRetryWorkingPrompt
      ) {
        setActiveMultiLineRetryHint(
          data.retry_working_prompt?.prompt_hint ?? null
        );
        setShowAttempt1Steps(true);
      }

      if (data.evaluation_status === "CORRECT") {
        setFadedStatus("CORRECT");
        setTimeout(() => {
          focusDesktopOnly(nextProblemBtnRef.current);
        }, 60);
      } else if (revealedSolutionAndLocked) {
        setTimeout(() => {
          focusDesktopOnly(nextProblemBtnRef.current);
        }, 60);
      } else if (shouldOpenSlipFork) {
        // Keep the learner's previous input visible while they pick Path A or Path B.
      } else if (
        nextRetryPrompt ||
        (activeRetryWorkingPrompt &&
          activeRetryWorkingPrompt.mode !== "multi_line_steps" &&
          uiInputType !== "multi_line_steps")
      ) {
        setTimeout(() => {
          focusDesktopOnly(firstStatementReasonInputRef.current);
        }, 60);
      } else if (data.sub_step_verified) {
        if (uiInputType !== "statement_reason_picker") {
          setPracticeInput("");
        }
        setTimeout(() => {
          if (isStepByStepEligibleInput) {
            focusDesktopOnly(
              practiceTextareaRef.current ?? practiceInputRef.current
            );
          } else if (uiInputType === "statement_reason_picker") {
            focusDesktopOnly(firstStatementReasonInputRef.current);
          } else {
            focusDesktopOnly(practiceInputRef.current);
          }
        }, 60);
      } else if (uiInputType === "statement_reason_picker") {
        // Preserve entered statement(s) and selected reason(s) across S1/S2 retries
        // so learners can fix just the mismatched piece (REASON_MISMATCH or STATEMENT_MISMATCH).
        setTimeout(() => {
          focusDesktopOnly(firstStatementReasonInputRef.current);
        }, 60);
      } else if (isStepByStepEligibleInput) {
        // Preserve multi-line or direct working so the learner can inspect and edit in place.
        setTimeout(() => {
          focusDesktopOnly(
            practiceTextareaRef.current ?? practiceInputRef.current
          );
        }, 60);
      }
    } catch (err) {
      setNetworkError(
        err instanceof Error
          ? err.message
          : "Unable to reach the Axiom grading server."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleChooseStepByStep = async () => {
    if (isChoosingStepByStep || isSubmitting || !bundle.problem_instance_id) {
      return;
    }
    setIsChoosingStepByStep(true);
    setNetworkError(null);
    try {
      const choiceRes = await submitPracticeRetryChoice({
        learnerId,
        problemInstanceId: bundle.problem_instance_id,
        choice: "step_by_step",
        apiBaseUrl,
      });

      setRetryForkPhase("NONE");
      setSlipRetryAvailable(choiceRes.slip_retry_available);
      setUsedSlipRetry(choiceRes.used_slip_retry);
      setSlipRetryBanner(choiceRes.slip_retry_banner);
      problemStartTimeRef.current = Date.now();

      setSubmitResult((prev) => {
        const base: PracticeSubmitResponse = prev ?? {
          event_id: `retry-choice-${Date.now()}`,
          evaluation_status: "INCORRECT",
          fsm_state: choiceRes.fsm_state,
          feedback_sa_latex: "",
          xp_delta: 0,
          total_xp: totalXp ?? 0,
          retry_fork_active: choiceRes.retry_fork_active,
          slip_retry_available: choiceRes.slip_retry_available,
          used_slip_retry: choiceRes.used_slip_retry,
          slip_retry_banner: choiceRes.slip_retry_banner,
        };
        return {
          ...base,
          fsm_state: choiceRes.fsm_state,
          retry_fork_active: choiceRes.retry_fork_active,
          slip_retry_available: choiceRes.slip_retry_available,
          used_slip_retry: choiceRes.used_slip_retry,
          slip_retry_banner: choiceRes.slip_retry_banner,
          socratic_prompt:
            choiceRes.socratic_prompt ?? base.socratic_prompt ?? null,
          retry_working_prompt:
            choiceRes.retry_working_prompt ?? base.retry_working_prompt ?? null,
        };
      });

      const nextWorkingPrompt = choiceRes.retry_working_prompt;
      const isGeometryGuidedPrompt = Boolean(
        nextWorkingPrompt &&
          nextWorkingPrompt.mode !== "multi_line_steps" &&
          uiInputType !== "multi_line_steps"
      );

      if (isGeometryGuidedPrompt && nextWorkingPrompt) {
        setActiveRetryWorkingPrompt(nextWorkingPrompt);
        setRetryWorkingSteps(
          buildInitialRetryWorkingSteps(
            nextWorkingPrompt,
            statementReasonValues,
            bundle.statement_reason_spec,
            practiceInput
          )
        );
        setTimeout(() => {
          focusDesktopOnly(firstStatementReasonInputRef.current);
        }, 60);
      } else if (isStepByStepEligibleInput) {
        setActiveMultiLineRetryHint(nextWorkingPrompt?.prompt_hint ?? null);
        setShowAttempt1Steps(true);
        setTimeout(() => {
          focusDesktopOnly(
            practiceTextareaRef.current ?? practiceInputRef.current
          );
        }, 60);
      } else if (uiInputType === "multi_part_inputs") {
        setShowAttempt1Steps(true);
        setTimeout(() => {
          const multilinePartIdx = multiPartFields.findIndex((f) => f.multiline);
          if (multilinePartIdx >= 0) {
            focusDesktopOnly(multiPartInputRefs.current[multilinePartIdx]);
          } else {
            focusDesktopOnly(firstMultiPartRef.current);
          }
        }, 60);
      } else {
        setTimeout(() => {
          if (uiInputType === "two_box_bounds") {
            focusDesktopOnly(lowerBoundInputRef.current);
          } else if (uiInputType === "statement_reason_picker") {
            focusDesktopOnly(firstStatementReasonInputRef.current);
          } else {
            focusDesktopOnly(practiceInputRef.current);
          }
        }, 60);
      }
    } catch (err) {
      setNetworkError(
        err instanceof Error
          ? err.message
          : "Could not switch to step-by-step guidance. Please try again."
      );
    } finally {
      setIsChoosingStepByStep(false);
    }
  };

  const handleChooseSlipRetry = () => {
    if (
      isChoosingStepByStep ||
      isSubmitting ||
      isMcqProblem ||
      !slipRetryAvailable ||
      usedSlipRetry
    ) {
      return;
    }
    setRetryForkPhase("SLIP_RETRY_ENTRY");
    setShowAttempt1Steps(false);
    setNetworkError(null);
    if (isStepByStepEligibleInput && practiceInput.includes("\n")) {
      const nonEmptyLines = practiceInput
        .replace(/\r\n/g, "\n")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      setPracticeInput(
        nonEmptyLines.length > 0 ? nonEmptyLines[nonEmptyLines.length - 1] : ""
      );
    } else if (uiInputType === "multi_part_inputs") {
      setMultiPartValues((prev) =>
        prev.map((val, idx) => {
          if (!multiPartFields[idx]?.multiline || !val.includes("\n")) {
            return val;
          }
          const nonEmptyLines = val
            .replace(/\r\n/g, "\n")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          return nonEmptyLines.length > 0
            ? nonEmptyLines[nonEmptyLines.length - 1]
            : "";
        })
      );
    }
    problemStartTimeRef.current = Date.now();
    setTimeout(() => {
      if (uiInputType === "two_box_bounds") {
        focusDesktopOnly(lowerBoundInputRef.current);
      } else if (uiInputType === "multi_part_inputs") {
        focusDesktopOnly(firstMultiPartRef.current);
      } else if (uiInputType === "statement_reason_picker") {
        focusDesktopOnly(firstStatementReasonInputRef.current);
      } else {
        focusDesktopOnly(practiceInputRef.current);
      }
    }, 40);
  };

  const isRetryGuidedWorkingActive = Boolean(
    activeRetryWorkingPrompt &&
      activeRetryWorkingPrompt.mode !== "multi_line_steps" &&
      uiInputType !== "multi_line_steps" &&
      retryWorkingSteps.length >= 1
  );

  const getSerializedPracticeInput = (): string => {
    if (isRetryGuidedWorkingActive) {
      return serializeRetryWorkingSteps(retryWorkingSteps);
    }
    switch (uiInputType) {
      case "multi_select_chips": {
        const ordered = NUMBER_SET_CHIPS.map((c) => c.value).filter((v) =>
          selectedChips.includes(v)
        );
        return ordered.join("; ");
      }
      case "two_box_bounds": {
        const lo = lowerBound.trim();
        const hi = upperBound.trim();
        return lo && hi ? `${lo}; ${hi}` : "";
      }
      case "single_select_mcq":
        return (selectedMcqOptionId || selectedMcqLabel).trim();
      case "multi_part_inputs": {
        const expectedCount = multiPartFields.length;
        const vals = Array.from({ length: expectedCount }, (_, idx) => {
          const raw = multiPartValues[idx] ?? "";
          if (multiPartFields[idx]?.multiline) {
            return raw
              .replace(/\r\n/g, "\n")
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean)
              .join("\n");
          }
          return raw.trim();
        });
        return vals.every((v) => v.length > 0) ? vals.join("; ") : "";
      }
      case "multi_line_steps": {
        const lines = practiceInput
          .replace(/\r\n/g, "\n")
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        return lines.join("\n");
      }
      case "statement_reason_picker": {
        if (bundle.statement_reason_spec) {
          return serializeStatementReasonValues(
            bundle.statement_reason_spec,
            statementReasonValues
          );
        }
        return practiceInput.trim();
      }
      case "math_input":
      default: {
        if (practiceInput.includes("\n")) {
          const lines = practiceInput
            .replace(/\r\n/g, "\n")
            .split("\n")
            .map((line) => line.trim())
            .filter(Boolean);
          return lines.join("\n");
        }
        return practiceInput.trim();
      }
    }
  };

  const canSubmitPractice = Boolean(getSerializedPracticeInput());

  const handlePracticeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isPracticeInputDisabled) return;
    const serialized = getSerializedPracticeInput();
    if (!serialized) return;
    await submitPracticePayload(serialized);
  };

  const handleSkipDiagnostic = async () => {
    if (isPracticeInputDisabled) return;
    await submitPracticePayload("SKIPPED_DIAGNOSTIC");
  };

  const workedExample = bundle.worked_example;
  const isPracticeStage = stage === "STAGE_3_PRACTICE";
  const hasActiveSlipForkInResult = Boolean(
    !isMcqProblem &&
      !isSketchProblem &&
      submitResult &&
      submitResult.evaluation_status === "INCORRECT" &&
      submitResult.retry_fork_active &&
      submitResult.slip_retry_available &&
      !submitResult.used_slip_retry
  );
  const isSolutionRevealedAndLocked = Boolean(
    submitResult &&
      !hasActiveSlipForkInResult &&
      retryForkPhase === "NONE" &&
      submitResult.evaluation_status === "INCORRECT" &&
      (Boolean(submitResult.next_problem) ||
        Boolean(
          submitResult.solution_steps_sa_latex &&
            submitResult.solution_steps_sa_latex.length > 0
        ))
  );
  const isForkDecisionPending = Boolean(
    !isMcqProblem &&
      retryForkPhase === "FORK_DECISION" &&
      slipRetryAvailable &&
      !usedSlipRetry &&
      !isSolutionRevealedAndLocked
  );
  const isSlipRetryEntryActive = Boolean(
    !isMcqProblem &&
      retryForkPhase === "SLIP_RETRY_ENTRY" &&
      slipRetryAvailable &&
      !usedSlipRetry &&
      !isSolutionRevealedAndLocked
  );
  const isActiveRetryState = Boolean(
    submitResult &&
      !isSolutionRevealedAndLocked &&
      !isForkDecisionPending &&
      !isSlipRetryEntryActive &&
      (submitResult.fsm_state === "S1_SOCRATIC_RETRY" ||
        submitResult.fsm_state === "S2_SOCRATIC_GUIDED")
  );
  const isPracticeInputDisabled =
    isSubmitting ||
    isChoosingStepByStep ||
    isForkDecisionPending ||
    submitResult?.evaluation_status === "CORRECT" ||
    isSolutionRevealedAndLocked;
  const isBookFirstDirectAttempt = Boolean(
    isStepByStepEligibleInput &&
      !isRetryGuidedWorkingActive &&
      (isForkDecisionPending ||
        isSlipRetryEntryActive ||
        (!isActiveRetryState &&
          !isBundleMultiLineRetry &&
          !showAttempt1Steps))
  );
  const isMultiLineWorkingTextareaOpen = Boolean(
    isStepByStepEligibleInput &&
      !isRetryGuidedWorkingActive &&
      !isBookFirstDirectAttempt
  );

  const resolvedFadedPreviewInput = useMemo(() => {
    if (!hasFadedChoices || !fadedInput.trim()) return fadedInput;
    const matched = fadedChoiceItems.find(
      (o) =>
        o.option_id.trim().toUpperCase() === fadedInput.trim().toUpperCase() ||
        normalizeMcqLabelCompare(o.label_sa_latex) ===
          normalizeMcqLabelCompare(fadedInput)
    );
    return matched ? matched.label_sa_latex : fadedInput;
  }, [hasFadedChoices, fadedInput, fadedChoiceItems]);

  const resolvedFadedPreviewCanonical = useMemo(() => {
    const rawCanon =
      activeDisplayedWorkedExample?.faded_step_canonical_answer || "";
    if (!hasFadedChoices || !rawCanon) return rawCanon;
    const matched = fadedChoiceItems.find(
      (o) =>
        o.option_id.trim().toUpperCase() === rawCanon.trim().toUpperCase() ||
        normalizeMcqLabelCompare(o.label_sa_latex) ===
          normalizeMcqLabelCompare(rawCanon)
    );
    return matched ? matched.label_sa_latex : rawCanon;
  }, [hasFadedChoices, activeDisplayedWorkedExample, fadedChoiceItems]);

  const fadedEquationLatex =
    !isLoadingActiveExample && activeDisplayedWorkedExample
      ? buildDynamicFadedPromptLatex(
          activeDisplayedWorkedExample.faded_step_prompt_latex,
          resolvedFadedPreviewInput,
          fadedStatus,
          resolvedFadedPreviewCanonical,
          hasFadedChoices
        )
      : "";

  const handleFadedToolbarInsert = (snippet: string, offset?: number) => {
    insertIntoInput(
      fadedInputRef,
      fadedInput,
      setFadedInput,
      snippet,
      offset
    );
    if (fadedStatus === "INCORRECT") {
      setFadedStatus("IDLE");
    }
  };

  const handlePracticeToolbarInsert = (snippet: string, offset?: number) => {
    const targetRef = isMultiLineWorkingTextareaOpen
      ? practiceTextareaRef
      : practiceInputRef;
    insertIntoInput(
      targetRef,
      practiceInput,
      setPracticeInput,
      snippet,
      offset
    );
  };

  const handleQuickInsertDegree = () => {
    if (isPracticeInputDisabled) return;

    if (isRetryGuidedWorkingActive) {
      setRetryWorkingSteps((prev) => {
        if (prev.length === 0) return prev;
        const copy = [...prev];
        let targetIdx = copy.length - 1;
        for (let i = copy.length - 1; i >= 0; i--) {
          if (copy[i].statement.trim().length > 0) {
            targetIdx = i;
            break;
          }
        }
        const cur = copy[targetIdx].statement;
        if (!cur.trim().endsWith("°")) {
          copy[targetIdx] = {
            ...copy[targetIdx],
            statement: `${cur.trimEnd()}°`,
          };
        }
        return copy;
      });
      return;
    }

    if (
      uiInputType === "statement_reason_picker" &&
      bundle.statement_reason_spec
    ) {
      const editableRows = (bundle.statement_reason_spec.rows || []).filter(
        (r) => (r.statement_input_type ?? "math_input") === "math_input"
      );
      const targetRow =
        editableRows.find((r) => {
          const val = (statementReasonValues[r.row_id]?.statement || "").trim();
          return val.length > 0 && !val.includes("°");
        }) ?? editableRows[editableRows.length - 1];
      if (targetRow) {
        setStatementReasonValues((prev) => {
          const existing = prev[targetRow.row_id] ?? {
            statement: "",
            reason: "",
          };
          const trimmedEnd = existing.statement.trimEnd();
          if (trimmedEnd.endsWith("°")) return prev;
          return {
            ...prev,
            [targetRow.row_id]: {
              ...existing,
              statement: `${trimmedEnd}°`,
            },
          };
        });
        setTimeout(() => {
          focusDesktopOnly(firstStatementReasonInputRef.current);
        }, 0);
        return;
      }
    }

    const trimmedEnd = practiceInput.trimEnd();
    if (!trimmedEnd.endsWith("°")) {
      setPracticeInput(`${trimmedEnd}°`);
    }
    if (isDesktopFinePointer()) {
      setTimeout(() => {
        const el = isMultiLineWorkingTextareaOpen
          ? practiceTextareaRef.current
          : practiceInputRef.current;
        if (el) {
          el.focus();
          const pos = `${trimmedEnd}°`.length;
          el.setSelectionRange(pos, pos);
        }
      }, 0);
    }
  };

  const handleMultiPartToolbarInsert = (
    snippet: string,
    offset: number = snippet.length
  ) => {
    const targetIdx = Math.min(
      Math.max(0, activeMultiPartIdx),
      Math.max(0, multiPartFields.length - 1)
    );
    const el = multiPartInputRefs.current[targetIdx] ?? null;
    const currentVal = multiPartValues[targetIdx] ?? "";

    const start = el?.selectionStart ?? currentVal.length;
    const end = el?.selectionEnd ?? currentVal.length;
    const selectedText = currentVal.slice(start, end);

    let nextValue: string;
    let nextCursorPos: number;
    if (selectedText && snippet === "()") {
      nextValue =
        currentVal.slice(0, start) +
        `(${selectedText})` +
        currentVal.slice(end);
      nextCursorPos = start + selectedText.length + 2;
    } else if (selectedText && snippet === "sqrt()") {
      nextValue =
        currentVal.slice(0, start) +
        `sqrt(${selectedText})` +
        currentVal.slice(end);
      nextCursorPos = start + selectedText.length + 6;
    } else {
      nextValue =
        currentVal.slice(0, start) + snippet + currentVal.slice(end);
      nextCursorPos = start + offset;
    }

    setMultiPartValues((prev) => {
      const copy = Array.from(
        { length: multiPartFields.length },
        (_, i) => prev[i] ?? ""
      );
      copy[targetIdx] = nextValue;
      return copy;
    });

    if (el && isDesktopFinePointer()) {
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }, 0);
    }
  };

  const currentRoundCorrect = Boolean(
    submitResult?.evaluation_status === "CORRECT" &&
      submitResult?.counted_for_mastery &&
      (!submitResult?.awaiting_self_check ||
        sketchSelfCheckResult?.outcome === "matched")
  );

  const progressFadedStatus: "IDLE" | "CORRECT" | "INCORRECT" =
    isViewingBundleKp
      ? fadedStatus
      : completedKpKeys.includes(kpKey)
      ? "CORRECT"
      : "IDLE";

  const isTransferProblem = bundle.fsm_state === "S3_TRANSFER_PROBLEM";
  const activeQNum = Math.min(effectiveKpTarget, kpQuestionsCompleted + 1);

  const { completedMicroSteps, totalMicroSteps } = computeNodeProgressStats({
    activeKp: bundle.cognitive_level,
    highestUnlockedKp,
    kpPassesByKp,
    kpQuestionsCompleted,
    kpQuestionsTarget: effectiveKpTarget,
    stage,
    fadedStatus: progressFadedStatus,
    currentRoundCorrect,
    inspector,
  });

  const isReviewMode = reviewReturnKp !== null && reviewReturnKp !== undefined;
  const isNodeMasteredNow =
    !extraRepsMode &&
    !isReviewMode &&
    (Boolean(submitResult?.node_mastered) ||
      (bundle.cognitive_level === 4 && completedMicroSteps >= totalMicroSteps));

  // --- Teacher's Notebook wiring -------------------------------------------
  const twinExample = bundle.twin_example ?? null;
  const effectiveLessonMarkdown =
    bundle.lesson_markdown ?? fetchedForActiveTab?.lessonMarkdown ?? null;
  const hasNotebook = Boolean(
    workedExample ||
      twinExample ||
      activeDisplayedWorkedExample ||
      bundle.visual_payload ||
      effectiveLessonMarkdown ||
      hasBlueprintLesson
  );
  const phase: NotebookPhase = !isPracticeStage
    ? "I_DO"
    : kpQuestionsCompleted === 0 && !submitResult
    ? "WE_DO"
    : "YOU_DO";
  const topicTitle =
    activeTabWorkedExample?.notebook_title ||
    fetchedForActiveTab?.topicTitle ||
    workedExample?.notebook_title ||
    topicTitleProp ||
    (workedExample || activeDisplayedWorkedExample ? "Worked Examples" : "Diagram");
  const isLessonMode = stageMode === "lesson" && hasNotebook;
  const notebookCols = "42fr 58fr";

  // 4-tier elastic scaffolding. Hint 1 is action-oriented (never repeats Key Rule).
  // Prefer the practice prompt's own non-spoiler worked_example so the left notebook
  // and scaffolding hints stay aligned with the active task/concept.
  const isWorkedExampleSafeForPractice = Boolean(
    activeTabWorkedExample &&
      normalizeMathExpression(
        activeTabWorkedExample.example_prompt_sa_latex
      ) !== normalizeMathExpression(bundle.prompt_sa_latex)
  );
  const alignedPracticeNotebookExample: InteractiveWorkedExample | null =
    isViewingBundleKp && isWorkedExampleSafeForPractice
      ? activeTabWorkedExample
      : activeTabTwinExample ?? activeTabWorkedExample;
  const pinnedSource =
    (isViewingBundleKp && isWorkedExampleSafeForPractice
      ? activeTabWorkedExample
      : null) ??
    workedExample ??
    twinExample ??
    null;
  const pinnedNotebookEx = pinnedSource
    ? toNotebookExample(pinnedSource, bundle.cognitive_level, topicTitle)
    : null;
  const firstStep: NotebookStep | undefined = pinnedNotebookEx?.steps[0];
  const hintTexts: string[] = [
    firstStep?.margin_badge
      ? `Start with Step 1 of the notebook example: ${firstStep.margin_badge.text} — apply that first move to your numbers.`
      : "Look at Step 1 in the Teacher's Notebook and apply that same first operation to your question's numbers.",
    submitResult?.socratic_prompt ||
      firstStep?.explanation_short ||
      "Write down the intermediate expression before simplifying to your final answer.",
    firstStep
      ? `Mirror Step 1 from the pinned example: ${firstStep.step_latex}`
      : "Match each piece of your question to the pinned worked example line by line.",
    "Every step of the pinned worked example is now open on the left (including the final answer format). Follow the same steps with your numbers.",
  ];

  const handleNextHint = () => {
    const next = Math.min(4, hintTier + 1);
    setHintTier(next);
    setHintAssistedForProblem(true);
    if (next === 4) {
      setIsNotebookCollapsed(false);
      setIsMobilePracticeNotebookOpen(true);
    }
  };

  const proseTokens = bundle.eal_tokens ?? null;

  const hideNotebookForMastery =
    showMasterySummary && isPracticeStage && !isLessonMode;
  const isMobilePracticeCollapsible =
    hasNotebook && !hideNotebookForMastery && !isLessonMode && isPracticeStage;
  const desktopNotebookVisible =
    hasNotebook &&
    !hideNotebookForMastery &&
    (isLessonMode || !isNotebookCollapsed);
  const notebookShouldRender = isMobilePracticeCollapsible
    ? desktopNotebookVisible || isMobilePracticeNotebookOpen
    : desktopNotebookVisible;
  const notebookVisibilityClass = isMobilePracticeCollapsible
    ? desktopNotebookVisible
      ? isMobilePracticeNotebookOpen
        ? "block"
        : "hidden lg:block"
      : isMobilePracticeNotebookOpen
      ? "block lg:hidden"
      : "hidden"
    : "";
  const gridStyle = {
    "--nb-cols": desktopNotebookVisible ? notebookCols : "1fr",
  } as React.CSSProperties;
  const gridClass =
    "grid grid-cols-1 gap-4 items-start lg:[grid-template-columns:var(--nb-cols)] lg:transition-[grid-template-columns] lg:duration-300";

  const notebookStickyClass = teacherGodMode
    ? "lg:sticky lg:top-36 lg:max-h-[calc(100vh-9.5rem)]"
    : hasTopBar || inspector
    ? "lg:sticky lg:top-28 lg:max-h-[calc(100vh-7.5rem)]"
    : "lg:sticky lg:top-16 lg:max-h-[calc(100vh-4.5rem)]";

  const notebookEl = notebookShouldRender ? (
    <div
      id={isMobilePracticeCollapsible ? "mobile-practice-notebook" : undefined}
      className={
        isLessonMode
          ? "w-full min-w-0 rounded-2xl"
          : `${notebookVisibilityClass} min-w-0 rounded-2xl pt-0.5 ${notebookStickyClass} lg:overflow-y-auto lg:scroll-pt-3`
      }
    >
      <TeachersNotebook
        nodeId={bundle.node_id}
        activeKp={bundle.cognitive_level}
        highestUnlockedKp={inspector ? 4 : highestUnlockedKp}
        selectedKp={activeExampleKp}
        onSelectKp={(k) => {
          void handleSelectExampleTab(k);
        }}
        isLoadingExample={isLoadingActiveExample}
        exampleError={activeExampleError}
        hideFinalAnswer={phase === "I_DO" && fadedStatus !== "CORRECT"}
        cachedKps={cachedExampleKps}
        phase={phase}
        topicTitle={topicTitle}
        apiBaseUrl={apiBaseUrl}
        seed={effectiveSeed}
        theme={theme}
        workedExample={activeTabWorkedExample}
        twinExample={alignedPracticeNotebookExample}
        lessonMarkdown={effectiveLessonMarkdown}
        hasBlueprintLesson={hasBlueprintLesson || Boolean(effectiveLessonMarkdown)}
        visualPayload={bundle.visual_payload}
        glossaryToken={glossaryToken}
        onCloseGlossary={() => setGlossaryToken(null)}
        compactTabs={isNarrow}
        forceRevealAll={hintTier >= 4 || (!isLessonMode && !isPracticeStage)}
        stageMode={isLessonMode ? "lesson" : "practice"}
        onExitLesson={
          isLessonMode
            ? () => {
                SEEN_LESSON_NODE_KEYS.add(nodeLessonKey);
                setSeenLessonNodeKeys((prev) =>
                  prev.includes(nodeLessonKey) ? prev : [...prev, nodeLessonKey]
                );
                setStageMode("practice");
                setIsMobilePracticeNotebookOpen(false);
              }
            : undefined
        }
        exitLessonLabel={
          !isPracticeStage ? "Try Final Step →" : "Start Practice →"
        }
        onReviewLesson={
          !isLessonMode && (hasWorkedExample || hasLessonContent)
            ? () => {
                setIsNotebookCollapsed(false);
                setStageMode("lesson");
              }
            : undefined
        }
        onCollapse={
          !isLessonMode
            ? () => {
                if (isMobilePracticeCollapsible && isBelowLg) {
                  setIsMobilePracticeNotebookOpen(false);
                } else {
                  setIsNotebookCollapsed(true);
                }
              }
            : undefined
        }
      />
    </div>
  ) : null;

  const isNotebookCurrentlyCollapsed =
    isMobilePracticeCollapsible && isBelowLg
      ? !isMobilePracticeNotebookOpen
      : isNotebookCollapsed;
  const expandBtn = (
    <button
      type="button"
      onClick={() => {
        if (isMobilePracticeCollapsible && isBelowLg) {
          setIsMobilePracticeNotebookOpen((open) => !open);
        } else {
          setIsNotebookCollapsed((c) => !c);
        }
      }}
      aria-expanded={!isNotebookCurrentlyCollapsed}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
        isSlate
          ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-400 hover:text-white"
          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-200 hover:bg-indigo-50/60 hover:text-indigo-800"
      }`}
    >
      {isNotebookCurrentlyCollapsed ? "Expand Notebook" : "Collapse Notebook"}
    </button>
  );
  const showPracticeGodModeActions =
    !isLessonMode && isPracticeStage && !showMasterySummary;

  const earnedXpTotal = submitResult?.total_xp ?? totalXp ?? 0;

  return (
    <div
      className={`antialiased selection:bg-indigo-100 selection:text-indigo-900 py-3 px-4 sm:px-6 ${
        isSlate
          ? "bg-slate-950 text-slate-100"
          : "bg-[#FAFAFA] text-slate-900"
      }`}
    >
      <div
        className={`mx-auto space-y-3 transition-all duration-200 ${
          isLessonMode
            ? "max-w-4xl"
            : desktopNotebookVisible
            ? "max-w-7xl"
            : !isPracticeStage
            ? "max-w-5xl"
            : "max-w-2xl"
        }`}
      >
        {/* Dynamic Segmented Node Progress Header */}
        <NodeProgressHeader
          nodeId={bundle.node_id}
          macroStrand={bundle.macro_strand}
          strand={bundle.strand}
          activeKp={bundle.cognitive_level}
          highestUnlockedKp={highestUnlockedKp}
          kpPassesByKp={kpPassesByKp}
          reviewReturnKp={reviewReturnKp}
          onSelectKpForReview={onSelectKpForReview}
          stage={stage}
          fadedStatus={progressFadedStatus}
          kpQuestionsCompleted={kpQuestionsCompleted}
          kpQuestionsTarget={effectiveKpTarget}
          streakResetPolicy={effectiveStreakResetPolicy}
          calculatorPolicy={effectiveCalculatorPolicy}
          taskType={bundle.task_type}
          isSpacedRepetitionReview={bundle.is_spaced_repetition_review}
          currentRoundCorrect={currentRoundCorrect}
          isTransferProblem={isTransferProblem}
          inspector={inspector}
          dark={isSlate}
        />

        {/* Quiet Non-Blocking Reminder for Class-Level Teacher Unlock */}
        {showTeacherUnlockReminder && (
          <div
            role="note"
            data-testid="teacher-unlock-reminder-banner"
            className={`rounded-xl border px-3.5 py-2 text-xs leading-relaxed ${
              isSlate
                ? "border-slate-700/80 bg-slate-900/80 text-slate-300"
                : "border-slate-200/90 bg-slate-50/90 text-slate-600"
            }`}
          >
            Unlocked by your teacher — earlier topic still needs practice
          </div>
        )}

        {(inspector || teacherGodMode) && (
          <div
            data-testid="inspector-god-mode-bar"
            className={`no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
              isSlate
                ? "border-indigo-700/60 bg-slate-900/90 text-slate-200"
                : "border-indigo-200/80 bg-indigo-50/55 text-slate-800"
            }`}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold tracking-wide ${
                  teacherGodMode
                    ? "bg-amber-600 text-white"
                    : "bg-indigo-600 text-white"
                }`}
              >
                {teacherGodMode ? "Teacher God Mode" : "God Mode"}
              </span>

              {onJumpToStage && (
                <div
                  className="inline-flex items-center gap-1 ml-0.5"
                  role="group"
                  aria-label="Jump to stage"
                >
                  <span className="text-[11px] text-slate-400">Stage:</span>
                  {[1, 2, 3, 4].map((sNum) => (
                    <button
                      key={sNum}
                      type="button"
                      onClick={() => onJumpToStage(sNum)}
                      className={`rounded-md border px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                        bundle.cognitive_level === sNum
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : isSlate
                          ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                          : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300"
                      }`}
                    >
                      S{sNum}
                    </button>
                  ))}
                </div>
              )}

              {onInstantMasterNode && (
                <button
                  type="button"
                  disabled={isMasteringNode}
                  onClick={handleInspectorMasterClick}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                    isSlate
                      ? "border-amber-700 bg-amber-950/70 text-amber-200 hover:bg-amber-900/80"
                      : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  }`}
                >
                  {isMasteringNode ? "Mastering..." : "Mark Mastered"}
                </button>
              )}

              {showPracticeGodModeActions && teacherGodMode && (
                <button
                  type="button"
                  disabled={isRevealingAnswer || isSubmitting}
                  onClick={handleRevealCanonicalAnswer}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                    isSlate
                      ? "border-indigo-600 bg-indigo-950/70 text-indigo-200 hover:bg-indigo-900/80"
                      : "border-indigo-300 bg-white text-indigo-900 hover:bg-indigo-50"
                  }`}
                >
                  {isRevealingAnswer ? "Revealing..." : "Reveal Answer"}
                </button>
              )}

              {showPracticeGodModeActions && (
                <button
                  type="button"
                  disabled={
                    isAutoFilling ||
                    isSubmitting ||
                    isPracticeInputDisabled
                  }
                  onClick={handleInspectorAutoFill}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-40 ${
                    isSlate
                      ? "border-emerald-700 bg-emerald-950/70 text-emerald-200 hover:bg-emerald-900/80"
                      : "border-emerald-300 bg-emerald-50 text-emerald-900 hover:bg-emerald-100"
                  }`}
                >
                  {isAutoFilling ? "Filling..." : "Auto-Fill Answer"}
                </button>
              )}

              {showPracticeGodModeActions && onSkipQuestion && (
                <button
                  type="button"
                  onClick={onSkipQuestion}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    isSlate
                      ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-400"
                      : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                  }`}
                >
                  Skip Question &rarr;
                </button>
              )}
            </div>

            {godModeNotice && (
              <div className="flex items-center gap-2">
                <span
                  className={`text-[11px] font-medium ${
                    isSlate ? "text-emerald-300" : "text-emerald-700"
                  }`}
                >
                  <SaLatexMath content={sanitizeLatexForSaMath(godModeNotice)} />
                </span>
              </div>
            )}
          </div>
        )}

        {isReviewMode && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold ${
              isSlate
                ? "border-amber-700/70 bg-amber-950/50 text-amber-200"
                : "border-amber-200 bg-amber-50 text-amber-900"
            }`}
          >
            <span>
              Reviewing{" "}
              {inspector
                ? `KP ${bundle.cognitive_level} (Stage ${bundle.cognitive_level})`
                : STAGE_LABELS[bundle.cognitive_level] ||
                  `Stage ${bundle.cognitive_level}`}
            </span>
            <button
              type="button"
              onClick={() => onExitReviewMode?.()}
              className={`rounded-lg px-2.5 py-1 text-xs font-bold transition cursor-pointer ${
                isSlate
                  ? "bg-amber-600 text-white hover:bg-amber-500"
                  : "bg-amber-900 text-white hover:bg-amber-800"
              }`}
            >
              Return to Current Stage &rarr;
            </button>
          </div>
        )}

        {/* ===================================================================
            PHASE 1: FULL-STAGE GUIDED LESSON (CENTERED NOTEBOOK)
           =================================================================== */}
        {isLessonMode && (
          <section aria-label="Guided Lesson" className="w-full">
            {notebookEl}
          </section>
        )}

        {/* ===================================================================
            MODE A: SIDE-BY-SIDE CONCEPT & FADED WORKED EXAMPLE STAGE (STAGE 2)
           =================================================================== */}
        {!isLessonMode &&
          !isPracticeStage &&
          (workedExample || activeDisplayedWorkedExample || isLoadingActiveExample) && (
          <section
            aria-label="Concept and Faded Worked Example"
            className={gridClass}
            style={gridStyle}
          >
            {/* Left: persistent Teacher's Notebook (I Do — expanded) */}
            {notebookEl}

            {/* Right: Interactive "Your Turn" Faded Step Box */}
            <div
              className={`min-w-0 rounded-2xl border p-4 sm:p-5 transition-all shadow-xs ${
                fadedStatus === "CORRECT"
                  ? isSlate
                    ? "bg-emerald-950/40 border-emerald-700"
                    : "bg-emerald-50/60 border-emerald-300"
                  : fadedStatus === "INCORRECT"
                  ? isSlate
                    ? "bg-amber-950/40 border-amber-700"
                    : "bg-amber-50/50 border-amber-200"
                  : isSlate
                  ? "bg-slate-900 border-slate-700"
                  : "bg-white border-indigo-200"
              }`}
            >
              <div
                className={`flex flex-wrap items-center justify-between gap-2 border-b pb-2.5 mb-3 ${
                  isSlate ? "border-slate-800" : "border-slate-100"
                }`}
              >
                <span
                  className={`text-xs font-bold tracking-wide ${
                    isSlate ? "text-indigo-300" : "text-indigo-700"
                  }`}
                >
                  Your Turn: Complete the Final Step
                  {!isViewingBundleKp ? ` (Example ${activeExampleKp})` : ""}
                </span>
                <div className="flex items-center gap-2">
                  {isNotebookCollapsed &&
                    hasNotebook &&
                    !isLessonMode &&
                    !hideNotebookForMastery &&
                    expandBtn}
                  {fadedStatus === "CORRECT" ? (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        isSlate
                          ? "bg-emerald-900 text-emerald-200"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      &#10003; Step Verified
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={handleProceedToPractice}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        isSlate
                          ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-500 hover:text-white"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700"
                      }`}
                    >
                      Skip to Practice &rarr;
                    </button>
                  )}
                </div>
              </div>

              {isLoadingActiveExample ? (
                <div
                  className={`rounded-xl border px-4 py-6 text-sm italic ${
                    isSlate
                      ? "bg-slate-800/60 border-slate-700 text-slate-300"
                      : "bg-slate-50/80 border-slate-200/70 text-slate-500"
                  }`}
                >
                  Loading Example {activeExampleKp} faded step...
                </div>
              ) : !activeDisplayedWorkedExample ? (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-rose-500">
                    {activeExampleError ||
                      `No worked example step is available for Example ${activeExampleKp}.`}
                  </p>
                  {!isViewingBundleKp && (
                    <button
                      type="button"
                      onClick={() => {
                        void handleSelectExampleTab(bundle.cognitive_level);
                      }}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
                    >
                      Return to Example {bundle.cognitive_level}
                    </button>
                  )}
                </div>
              ) : (
                <>
              <div
                className={`rounded-xl border px-4 py-3.5 text-base sm:text-lg font-medium mb-3 overflow-x-auto overflow-y-hidden leading-normal max-w-full ${
                  isSlate
                    ? "bg-slate-800/80 border-slate-700 text-slate-100"
                    : "bg-slate-50/80 border-slate-200/70 text-slate-900"
                }`}
              >
                <SaLatexMath content={sanitizeLatexForSaMath(fadedEquationLatex)} />
              </div>

              {fadedStatus !== "CORRECT" ? (
                <form onSubmit={handleFadedStepSubmit} className="space-y-2.5">
                  {hasFadedChoices ? (
                    <div
                      className="space-y-2.5"
                      data-testid="faded-widget-choices"
                    >
                      <p
                        className={`text-xs font-medium ${
                          isSlate ? "text-slate-400" : "text-slate-500"
                        }`}
                      >
                        Select the matching classification:
                      </p>
                      <div
                        role="radiogroup"
                        aria-label="Worked example final step choices"
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2"
                      >
                        {fadedChoiceItems.map((opt, idx) => {
                          const choiceValue = hasStructuredFadedOptions
                            ? opt.option_id
                            : opt.label_sa_latex;
                          const isSelected =
                            fadedInput.trim().toLowerCase() ===
                              choiceValue.trim().toLowerCase() ||
                            fadedInput.trim().toUpperCase() ===
                              opt.option_id.trim().toUpperCase();
                          return (
                            <button
                              key={`${idx}-${opt.option_id}`}
                              type="button"
                              role="radio"
                              aria-checked={isSelected}
                              data-testid="faded-step-choice-btn"
                              onClick={() => {
                                setFadedInput(choiceValue);
                                if (fadedStatus === "INCORRECT") {
                                  setFadedStatus("IDLE");
                                }
                              }}
                              className={`flex w-full min-w-0 min-h-[44px] items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm font-medium leading-snug break-words whitespace-normal transition cursor-pointer ${
                                isSelected
                                  ? isSlate
                                    ? "border-indigo-400 bg-indigo-600/30 text-white ring-2 ring-indigo-400/60"
                                    : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300"
                                  : isSlate
                                  ? "border-slate-700 bg-slate-800/80 text-slate-100 hover:border-indigo-500/70 hover:bg-slate-800"
                                  : "border-slate-200 bg-white text-slate-900 hover:border-indigo-300 hover:bg-indigo-50/40"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition ${
                                  isSelected
                                    ? "border-indigo-600 bg-indigo-600 text-white"
                                    : isSlate
                                    ? "border-slate-600 bg-slate-900 text-slate-300"
                                    : "border-slate-300 bg-slate-50 text-slate-600"
                                }`}
                              >
                                {opt.option_id}
                              </span>
                              <span className="min-w-0 flex-1 break-words not-italic">
                                <SaLatexMath
                                  content={formatMcqOptionLabel(
                                    opt.label_sa_latex
                                  )}
                                />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={!getSerializedFadedInput()}
                        className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        Check Step
                      </button>
                    </div>
                  ) : activeFadedUiInputType === "multi_select_chips" ? (
                    <div
                      className="space-y-2.5"
                      data-testid="faded-widget-multi-select-chips"
                    >
                      <p
                        className={`text-xs font-medium ${
                          isSlate ? "text-slate-400" : "text-slate-500"
                        }`}
                      >
                        Select all number sets that apply for the worked example:
                      </p>
                      <div
                        role="group"
                        aria-label="Worked example number set classifications"
                        className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                      >
                        {NUMBER_SET_CHIPS.map((chip) => {
                          const isSelected = fadedChips.includes(chip.value);
                          return (
                            <button
                              key={chip.value}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => {
                                setFadedChips((prev) => {
                                  const next = prev.includes(chip.value)
                                    ? prev.filter((v) => v !== chip.value)
                                    : [...prev, chip.value];
                                  setFadedInput(
                                    NUMBER_SET_CHIPS.map((c) => c.value)
                                      .filter((v) => next.includes(v))
                                      .join("; ")
                                  );
                                  return next;
                                });
                                if (fadedStatus === "INCORRECT") {
                                  setFadedStatus("IDLE");
                                }
                              }}
                              className={`flex flex-col items-center justify-center rounded-xl border px-2.5 py-2 text-center transition cursor-pointer ${
                                isSelected
                                  ? isSlate
                                    ? "border-indigo-400 bg-indigo-600/30 text-white ring-2 ring-indigo-400/50"
                                    : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300"
                                  : isSlate
                                  ? "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-indigo-500/70"
                                  : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                              }`}
                            >
                              <span className="text-sm font-bold leading-snug">
                                <SaLatexMath content={chip.latex} />
                              </span>
                              <span className="text-[10px] font-medium text-slate-400 mt-0.5">
                                {chip.subtitle}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <button
                        type="submit"
                        disabled={!getSerializedFadedInput()}
                        className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        Check Step
                      </button>
                    </div>
                  ) : activeFadedUiInputType === "two_box_bounds" ? (
                    <div
                      className="space-y-2.5"
                      data-testid="faded-widget-two-box-bounds"
                    >
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        <div className="flex flex-col items-center gap-1">
                          <label
                            htmlFor="faded-bounds-lower"
                            className="text-[11px] font-bold tracking-wider text-slate-400"
                          >
                            Lower
                          </label>
                          <input
                            id="faded-bounds-lower"
                            type="text"
                            inputMode="numeric"
                            value={fadedLowerBound}
                            onChange={(e) => {
                              const v = e.target.value;
                              setFadedLowerBound(v);
                              setFadedInput(
                                v.trim() && fadedUpperBound.trim()
                                  ? `${v.trim()}; ${fadedUpperBound.trim()}`
                                  : v
                              );
                              if (fadedStatus === "INCORRECT") {
                                setFadedStatus("IDLE");
                              }
                            }}
                            placeholder="e.g. 3"
                            className={`w-24 rounded-xl border px-3 py-2 text-center font-mono text-base font-bold focus:outline-hidden focus:ring-2 ${
                              isSlate
                                ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400"
                                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600"
                            }`}
                          />
                        </div>
                        <span className="text-lg font-bold text-slate-400 pt-4">
                          &lt;
                        </span>
                        <div className="mt-4 text-base font-bold">
                          <SaLatexMath
                            content={extractSurdLatexFromPrompt(
                              activeDisplayedWorkedExample.example_prompt_sa_latex
                            )}
                          />
                        </div>
                        <span className="text-lg font-bold text-slate-400 pt-4">
                          &lt;
                        </span>
                        <div className="flex flex-col items-center gap-1">
                          <label
                            htmlFor="faded-bounds-upper"
                            className="text-[11px] font-bold tracking-wider text-slate-400"
                          >
                            Upper
                          </label>
                          <input
                            id="faded-bounds-upper"
                            type="text"
                            inputMode="numeric"
                            value={fadedUpperBound}
                            onChange={(e) => {
                              const v = e.target.value;
                              setFadedUpperBound(v);
                              setFadedInput(
                                fadedLowerBound.trim() && v.trim()
                                  ? `${fadedLowerBound.trim()}; ${v.trim()}`
                                  : v
                              );
                              if (fadedStatus === "INCORRECT") {
                                setFadedStatus("IDLE");
                              }
                            }}
                            placeholder="e.g. 4"
                            className={`w-24 rounded-xl border px-3 py-2 text-center font-mono text-base font-bold focus:outline-hidden focus:ring-2 ${
                              isSlate
                                ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400"
                                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600"
                            }`}
                          />
                        </div>
                      </div>
                      <button
                        type="submit"
                        disabled={!getSerializedFadedInput()}
                        className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        Check Step
                      </button>
                    </div>
                  ) : activeFadedUiInputType === "multi_part_inputs" &&
                    fadedMultiPartCount > 1 ? (
                    <div
                      className="space-y-2"
                      data-testid="faded-widget-multi-part-inputs"
                    >
                      {Array.from(
                        { length: fadedMultiPartCount },
                        (_, idx) => {
                          const letter = String.fromCharCode(97 + idx);
                          const val = fadedMultiPartValues[idx] ?? "";
                          return (
                            <div
                              key={letter}
                              className="flex items-center gap-2"
                            >
                              <label
                                htmlFor={`faded-mp-${letter}`}
                                className="w-8 font-mono text-xs font-bold text-indigo-500"
                              >
                                ({letter})
                              </label>
                              <input
                                id={`faded-mp-${letter}`}
                                type="text"
                                value={val}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setFadedMultiPartValues((prev) => {
                                    const copy = Array.from(
                                      { length: fadedMultiPartCount },
                                      (_, i) => prev[i] ?? ""
                                    );
                                    copy[idx] = nextVal;
                                    setFadedInput(
                                      copy.map((v) => v.trim()).join("; ")
                                    );
                                    return copy;
                                  });
                                  if (fadedStatus === "INCORRECT") {
                                    setFadedStatus("IDLE");
                                  }
                                }}
                                placeholder={`Part (${letter}) value...`}
                                autoComplete="off"
                                spellCheck={false}
                                className={`flex-1 rounded-xl border px-3 py-2 font-mono text-sm placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                                  isSlate
                                    ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400"
                                    : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600"
                                }`}
                              />
                            </div>
                          );
                        }
                      )}
                      <button
                        type="submit"
                        disabled={!getSerializedFadedInput()}
                        className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                      >
                        Check Step
                      </button>
                    </div>
                  ) : (
                    <>
                      <MathInputToolbar
                        disabled={false}
                        dark={isSlate}
                        showEquationTools={
                          bundle.node_id === "gr9_equ_004" ||
                          activeFadedSemanticType === "equation"
                        }
                        equationMode={
                          bundle.node_id === "gr9_equ_004"
                            ? "quadratic_steps"
                            : "equation_x"
                        }
                        targetVar="x"
                        onInsertSnippet={handleFadedToolbarInsert}
                      />

                      <div className="flex flex-col gap-2">
                        <input
                          ref={fadedInputRef}
                          id="faded-step-input"
                          type="text"
                          value={fadedInput}
                          onChange={(e) => {
                            setFadedInput(e.target.value);
                            if (fadedStatus === "INCORRECT") {
                              setFadedStatus("IDLE");
                            }
                          }}
                          placeholder={
                            activeFadedSemanticType === "coordinate"
                              ? "e.g. (-3 ; 2)"
                              : activeFadedSemanticType === "equation"
                              ? "e.g. y = 2x - 3 or x = -2"
                              : bundle.required_ast_form === "FACTORED_PRODUCT" ||
                                ["gr9_alg_006", "gr9_alg_007", "gr9_alg_008", "gr9_alg_009"].includes(
                                  bundle.node_id
                                )
                              ? "e.g. 3x(x + 2)"
                              : ["gr9_alg_010", "gr9_alg_011", "gr9_alg_012", "gr9_alg_013"].includes(
                                  bundle.node_id
                                )
                              ? "e.g. (x + 3)/(x - 2)"
                              : bundle.node_id === "gr9_equ_004"
                              ? "e.g. x = -5/2 or x = 4"
                              : bundle.node_id.startsWith("gr9_equ_")
                              ? "e.g. 4 or -3/2"
                              : "Type your answer..."
                          }
                          autoComplete="off"
                          spellCheck={false}
                          className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                            isSlate
                              ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/25"
                              : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/20"
                          }`}
                        />

                        <LiveMathPreviewBadge
                          rawInput={fadedInput}
                          dark={isSlate}
                        />

                        <button
                          type="submit"
                          disabled={!fadedInput.trim()}
                          className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                        >
                          Check Step
                        </button>
                      </div>
                    </>
                  )}

                  {fadedStatus === "INCORRECT" && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        isSlate
                          ? "bg-amber-950/60 border-amber-700 text-amber-200"
                          : "bg-amber-50 border-amber-200/80 text-amber-900"
                      }`}
                    >
                      <p className="font-medium">
                        {hasFadedChoices
                          ? "Not quite. Check the modelled step on the left, then select the matching classification."
                          : "Not quite. Check the modelled steps on the left and apply the rule to complete the equation."}
                      </p>
                    </div>
                  )}
                </form>
              ) : !isViewingBundleKp ? (
                <div className="space-y-2.5 pt-1">
                  <p
                    className={`text-xs sm:text-sm font-medium ${
                      isSlate ? "text-emerald-200" : "text-emerald-900"
                    }`}
                  >
                    Example {activeExampleKp} complete! Continue to Example{" "}
                    {bundle.cognitive_level} for your active stage, or jump
                    straight into practice.
                  </p>
                  <button
                    ref={startPracticeBtnRef}
                    type="button"
                    onClick={() => {
                      void handleSelectExampleTab(bundle.cognitive_level);
                    }}
                    className="w-full inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs hover:bg-indigo-500 transition cursor-pointer"
                  >
                    Continue to Example {bundle.cognitive_level} &rarr;
                  </button>
                  <button
                    type="button"
                    onClick={handleProceedToPractice}
                    className={`w-full inline-flex items-center justify-center rounded-xl border px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                      isSlate
                        ? "border-emerald-700 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/70"
                        : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                    }`}
                  >
                    Start Practice ({effectiveKpTarget} Questions) &rarr;
                  </button>
                </div>
              ) : (
                <div className="space-y-3 pt-1">
                  <p
                    className={`text-xs sm:text-sm font-medium ${
                      isSlate ? "text-emerald-200" : "text-emerald-900"
                    }`}
                  >
                    Worked example complete! Ready for the {effectiveKpTarget}{" "}
                    practice questions in{" "}
                    {inspector
                      ? `KP ${bundle.cognitive_level}`
                      : STAGE_LABELS[bundle.cognitive_level] ||
                        `Stage ${bundle.cognitive_level}`}
                    .
                  </p>
                  <button
                    ref={startPracticeBtnRef}
                    type="button"
                    onClick={handleProceedToPractice}
                    className="w-full inline-flex items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs hover:bg-emerald-500 transition cursor-pointer"
                  >
                    Start Practice ({effectiveKpTarget} Questions) &rarr;
                  </button>
                </div>
              )}
                </>
              )}
            </div>
          </section>
        )}

        {/* ===================================================================
            MODE B: FOCUSED PRACTICE STAGE OR MASTERY SUMMARY CARD (STAGE 3)
           =================================================================== */}
        {!isLessonMode && isPracticeStage && (
          <div className="space-y-3">
            {isMobilePracticeCollapsible && (
              <div className="lg:hidden">
                <button
                  type="button"
                  data-testid="mobile-notebook-toggle"
                  aria-expanded={isMobilePracticeNotebookOpen}
                  aria-controls="mobile-practice-notebook"
                  onClick={() =>
                    setIsMobilePracticeNotebookOpen((open) => !open)
                  }
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs sm:text-sm font-semibold shadow-2xs transition cursor-pointer ${
                    isSlate
                      ? isMobilePracticeNotebookOpen
                        ? "border-indigo-400 bg-indigo-950/90 text-indigo-100 hover:bg-indigo-900/90"
                        : "border-indigo-500/70 bg-slate-900 text-indigo-200 hover:border-indigo-400 hover:bg-slate-800"
                      : isMobilePracticeNotebookOpen
                      ? "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-500"
                      : "border-indigo-300 bg-indigo-50 text-indigo-900 hover:border-indigo-400 hover:bg-indigo-100/80"
                  }`}
                >
                  <span className="inline-flex min-w-0 items-center gap-2">
                    <svg
                      aria-hidden="true"
                      viewBox="0 0 20 20"
                      fill="currentColor"
                      className="h-4 w-4 shrink-0"
                    >
                      <path d="M2 4.75A.75.75 0 0 1 2.75 4h5.5A2.75 2.75 0 0 1 11 6.75v9.5a.75.75 0 0 1-1.28.53A1.75 1.75 0 0 0 8.25 16h-5.5a.75.75 0 0 1-.75-.75V4.75ZM17.25 4h-5.5A2.75 2.75 0 0 0 9 6.75v9.5a.75.75 0 0 0 1.28.53A1.75 1.75 0 0 1 11.75 16h5.5a.75.75 0 0 0 .75-.75V4.75a.75.75 0 0 0-.75-.75Z" />
                    </svg>
                    <span className="truncate">
                      {isMobilePracticeNotebookOpen
                        ? "Hide Key Rule & Worked Example"
                        : "Show Key Rule & Worked Example"}
                    </span>
                  </span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="currentColor"
                    className={`h-4 w-4 shrink-0 transition-transform duration-200 ${
                      isMobilePracticeNotebookOpen ? "rotate-180" : ""
                    }`}
                  >
                    <path
                      fillRule="evenodd"
                      d="M5.22 8.22a.75.75 0 0 1 1.06 0L10 11.94l3.72-3.72a.75.75 0 1 1 1.06 1.06l-4.25 4.25a.75.75 0 0 1-1.06 0L5.22 9.28a.75.75 0 0 1 0-1.06Z"
                      clipRule="evenodd"
                    />
                  </svg>
                </button>
              </div>
            )}

            <div className={gridClass} style={gridStyle}>
              {/* Left: Teacher's Notebook docked at 42% (We Do / You Do) */}
              {notebookEl}

              {showMasterySummary ? (
                <section
                  aria-label="Node Mastery Summary"
                  className={`min-w-0 rounded-2xl border shadow-xs p-5 sm:p-6 space-y-5 ${
                    isSlate
                      ? "bg-slate-900 border-emerald-700/70 text-slate-100"
                      : "bg-white border-emerald-200 text-slate-900"
                  }`}
                >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                        isSlate
                          ? "bg-emerald-950 text-emerald-300 border border-emerald-700"
                          : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      &#10003; Lesson Mastered
                    </span>
                    <h2 className="text-xl font-extrabold pt-1">{topicTitle}</h2>
                    {inspector && (
                      <span className="inline-block font-mono text-xs text-slate-400">
                        {bundle.node_id}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div
                    className={`rounded-xl border p-3.5 ${
                      isSlate
                        ? "border-slate-700 bg-slate-800/70"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-400">
                      Total XP Earned
                    </div>
                    <div
                      className={`text-xl font-extrabold mt-0.5 ${
                        isSlate ? "text-indigo-300" : "text-indigo-950"
                      }`}
                    >
                      {earnedXpTotal} XP
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-3.5 ${
                      isSlate
                        ? "border-slate-700 bg-slate-800/70"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-400">
                      Completion
                    </div>
                    <div className="text-xl font-extrabold text-emerald-500 mt-0.5">
                      100% ({totalMicroSteps} / {totalMicroSteps})
                    </div>
                  </div>
                  <div
                    className={`rounded-xl border p-3.5 ${
                      isSlate
                        ? "border-slate-700 bg-slate-800/70"
                        : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="text-[11px] font-semibold text-slate-400">
                      Daily Streak
                    </div>
                    <div className="text-xl font-extrabold text-orange-500 mt-0.5">
                      {streakDays !== undefined
                        ? `🔥 ${streakDays} ${streakDays === 1 ? "day" : "days"}`
                        : "4 / 4 Stages"}
                    </div>
                    {streakDays !== undefined && streakFreezeActive && (
                      <div className="text-[11px] text-sky-500 font-medium">
                        ❄ Weekend freeze active
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  {nextUnlockedLesson && onStartNextLesson ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onStartNextLesson(nextUnlockedLesson.node_id)
                        }
                        className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
                      >
                        Start Next Unlocked Lesson &rarr;
                      </button>
                      <button
                        type="button"
                        onClick={() => onReturnToDashboard?.()}
                        className={`inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition cursor-pointer ${
                          isSlate
                            ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                            : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        Return to Learn Dashboard
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onReturnToDashboard?.()}
                      className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
                    >
                      Return to Learn Dashboard
                    </button>
                  )}
                </div>

                {nextUnlockedLesson && (
                  <p className="text-xs text-slate-400">
                    Up next: <span className="font-semibold">{nextUnlockedLesson.topic_title}</span>
                  </p>
                )}

                <div
                  className={`border-t pt-3 ${
                    isSlate ? "border-slate-800" : "border-slate-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setShowMasterySummary(false);
                      setExtraRepsMode(true);
                      onKeepPracticing?.();
                    }}
                    className="text-xs font-medium text-slate-400 hover:text-indigo-500 underline-offset-2 hover:underline cursor-pointer"
                  >
                    Keep Practicing (Extra Reps)
                  </button>
                </div>
              </section>
            ) : (
              /* Primary Active Practice Card */
              <section
                ref={practiceCardRef}
                aria-label="Practice Question"
                className={`min-w-0 scroll-mt-16 rounded-2xl border shadow-xs p-4 sm:p-5 space-y-4 ${
                  isSlate
                    ? "bg-slate-900 border-slate-700 text-slate-100"
                    : "bg-white border-slate-200/90 text-slate-900"
                }`}
              >
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-b pb-3 ${
                    isSlate ? "border-slate-800" : "border-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {(() => {
                      const showTransferLabel = isTransferProblem && inspector;
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                            showTransferLabel
                              ? isSlate
                                ? "bg-indigo-950 border-indigo-700 text-indigo-200"
                                : "bg-indigo-50 border-indigo-200 text-indigo-800"
                              : isSlate
                              ? "bg-emerald-950 border-emerald-700 text-emerald-200"
                              : "bg-emerald-50 border-emerald-200/80 text-emerald-800"
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              showTransferLabel ? "bg-indigo-500" : "bg-emerald-500"
                            }`}
                          />
                          {extraRepsMode
                            ? "Extra Practice Rep"
                            : showTransferLabel
                            ? `Transfer Check (Question ${activeQNum} of ${effectiveKpTarget})`
                            : `Practice Question ${activeQNum} of ${effectiveKpTarget}`}
                        </span>
                      );
                    })()}

                    {submitResult && submitResult.xp_delta > 0 && (
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          isSlate
                            ? "bg-emerald-900 text-emerald-200"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        +{submitResult.xp_delta} XP (Total:{" "}
                        {submitResult.total_xp} XP)
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {isNotebookCollapsed &&
                      hasNotebook &&
                      !isLessonMode &&
                      !hideNotebookForMastery && (
                        <span className="hidden lg:inline-flex">
                          {expandBtn}
                        </span>
                      )}
                    {phase !== "I_DO" && (
                      <span className="text-[11px] font-semibold text-slate-400">
                        {phase === "WE_DO" ? "We Do" : "You Do"}
                      </span>
                    )}
                  </div>
                </div>

                {!isSketchProblem && bundle.diagram_spec ? (
                  <div
                    data-testid="practice-geometry-diagram"
                    className={`w-full max-w-full overflow-hidden rounded-xl border p-3 sm:p-4 ${
                      isSlate
                        ? "border-slate-700 bg-white/95 text-slate-900"
                        : "border-slate-200/90 bg-white text-slate-900"
                    }`}
                  >
                    <GeometryDiagram
                      spec={bundle.diagram_spec}
                      className="w-full max-w-full"
                    />
                  </div>
                ) : !isSketchProblem && !desktopNotebookVisible ? (
                  <GeometryCanvas
                    visualPayload={bundle.visual_payload}
                    dark={isSlate}
                  />
                ) : !isSketchProblem &&
                  isMobilePracticeCollapsible &&
                  !isMobilePracticeNotebookOpen ? (
                  <div className="lg:hidden">
                    <GeometryCanvas
                      visualPayload={bundle.visual_payload}
                      dark={isSlate}
                    />
                  </div>
                ) : null}

                <div className="space-y-4">
                  <div
                    className={`text-lg sm:text-xl font-medium py-1 max-w-full ${
                      isSlate ? "text-slate-100" : "text-slate-900"
                    }`}
                  >
                    <EalPrompt
                      content={sanitizeLatexForSaMath(bundle.prompt_sa_latex)}
                      tokens={proseTokens}
                      dark={isSlate}
                      onSelect={(t) => {
                        setGlossaryToken(t);
                        setIsNotebookCollapsed(false);
                        setIsMobilePracticeNotebookOpen(true);
                      }}
                    />
                  </div>

                  {bundle.proof_line_prompt &&
                    !(
                      uiInputType === "statement_reason_picker" &&
                      bundle.statement_reason_spec
                    ) && (
                      <div
                        className={`space-y-2.5 rounded-xl p-3.5 border ${
                          isSlate
                            ? "bg-slate-800/80 border-slate-700"
                            : "bg-slate-50 border-slate-200/70"
                        }`}
                      >
                        {/* CAPS: statement and formal reason share one horizontal line */}
                        <div
                          className="flex flex-row flex-nowrap items-baseline justify-between gap-3"
                          data-testid="proof-line-row"
                        >
                          <div
                            className={`min-w-0 flex-1 text-sm font-medium ${
                              isSlate ? "text-slate-100" : "text-slate-800"
                            }`}
                          >
                            <SaLatexMath
                              content={
                                bundle.proof_line_prompt.statement_template_latex
                              }
                            />
                          </div>
                          <div className="min-w-0 flex-1 text-right text-sm">
                            {selectedReasonCode ? (
                              <button
                                type="button"
                                onClick={() => setSelectedReasonCode("")}
                                title="Tap to change reason"
                                className="inline-flex items-center gap-1 rounded-full border border-indigo-300 bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-900 cursor-pointer"
                              >
                                {selectedReasonCode} <span aria-hidden>×</span>
                              </button>
                            ) : (
                              <span className="text-xs italic text-slate-400">
                                reason…
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Smart Reason Pill Builder: filter, then tap — no spelling needed */}
                        <div
                          className={`space-y-1.5 border-t pt-2 ${
                            isSlate ? "border-slate-700" : "border-slate-200/70"
                          }`}
                        >
                          <input
                            type="text"
                            value={reasonQuery}
                            onChange={(e) => setReasonQuery(e.target.value)}
                            placeholder="Type a few letters, e.g. co-int, vert…"
                            aria-label="Filter geometry reasons"
                            className={`w-full rounded-lg border px-2.5 py-1.5 text-xs focus:outline-hidden ${
                              isSlate
                                ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400"
                                : "border-slate-300 bg-white text-slate-900 focus:border-slate-900"
                            }`}
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {bundle.proof_line_prompt.allowed_reason_bank
                              .filter((r) =>
                                r
                                  .toLowerCase()
                                  .includes(reasonQuery.trim().toLowerCase())
                              )
                              .map((reason) => (
                                <button
                                  key={reason}
                                  type="button"
                                  onClick={() => {
                                    setSelectedReasonCode(reason);
                                    setReasonQuery("");
                                  }}
                                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition cursor-pointer ${
                                    selectedReasonCode === reason
                                      ? "border-indigo-400 bg-indigo-100 text-indigo-900"
                                      : isSlate
                                      ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                                      : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                                  }`}
                                >
                                  {reason}
                                </button>
                              ))}
                          </div>
                        </div>
                      </div>
                    )}

                  {isSketchProblem && bundle.sketch_prompt ? (
                    <div className="space-y-3 min-w-0 max-w-full">
                      <SketchGateCard
                        key={problemKey}
                        sketchPrompt={bundle.sketch_prompt}
                        values={sketchAnchorValues}
                        onChange={setSketchAnchorValues}
                        onSubmitAnchors={handleSketchAnchorSubmit}
                        onSubmitSelfCheck={handleSketchSelfCheck}
                        onAdvanceNext={
                          submitResult
                            ? () => {
                                if (isNodeMasteredNow) {
                                  onCompleteLesson?.(submitResult);
                                  setShowMasterySummary(true);
                                } else if (extraRepsMode) {
                                  onKeepPracticing?.();
                                } else if (onProblemCompleted) {
                                  onProblemCompleted({
                                    ...submitResult,
                                    next_problem:
                                      sketchSelfCheckResult?.next_problem ??
                                      submitResult.next_problem ??
                                      null,
                                  });
                                }
                              }
                            : undefined
                        }
                        onTrySimilar={
                          submitResult && onProblemCompleted
                            ? () => onProblemCompleted(submitResult)
                            : undefined
                        }
                        onProceedToTwin={() => {
                          if (onSketchTwinTransition) {
                            onSketchTwinTransition(
                              sketchSelfCheckResult?.next_problem ?? null,
                              sketchSelfCheckResult?.recommended_sub_variant ??
                                bundle.sub_variant ??
                                null
                            );
                          } else if (submitResult && onProblemCompleted) {
                            onProblemCompleted({
                              ...submitResult,
                              evaluation_status: "INCORRECT",
                              is_correct: false,
                              counted_for_mastery: false,
                              next_problem:
                                sketchSelfCheckResult?.next_problem ?? null,
                            });
                          }
                        }}
                        advanceButtonLabel={
                          isNodeMasteredNow
                            ? "Complete lesson & view summary"
                            : extraRepsMode
                            ? "Next extra rep"
                            : "Next problem"
                        }
                        submitResult={submitResult}
                        selfCheckResult={sketchSelfCheckResult}
                        fallbackSolutionSteps={bundle.solution_steps_sa_latex}
                        isSubmitting={isSubmitting}
                        isSubmittingSelfCheck={isSubmittingSelfCheck}
                        selfCheckError={sketchSelfCheckError}
                        networkError={networkError}
                        dark={isSlate}
                        firstInputRef={firstSketchInputRef}
                      />

                      {!submitResult?.reveal_sketch && (
                        <div className="space-y-2 pt-0.5">
                          {hintTier > 0 && (
                            <ol className="space-y-1.5">
                              {hintTexts.slice(0, hintTier).map((h, i) => (
                                <li
                                  key={i}
                                  className={`rounded-lg border px-3 py-1.5 text-xs ${
                                    isSlate
                                      ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-100"
                                      : "border-indigo-200/80 bg-indigo-50/60 text-indigo-950"
                                  }`}
                                >
                                  <span className="font-bold mr-1">
                                    Hint {i + 1}:
                                  </span>
                                  <SaLatexMath
                                    content={sanitizeLatexForSaMath(h)}
                                  />
                                </li>
                              ))}
                            </ol>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={handleNextHint}
                              disabled={isSubmitting || hintTier >= 4}
                              className={`inline-flex items-center rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
                                isSlate
                                  ? "border-indigo-700/70 bg-indigo-950/50 text-indigo-200 hover:bg-indigo-900/60"
                                  : "border-indigo-200 bg-indigo-50/60 text-indigo-800 hover:bg-indigo-100"
                              }`}
                            >
                              {hintTier >= 4
                                ? "All 4 hints used"
                                : `Need a nudge? (Hint ${hintTier + 1} of 4)`}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                  <div
                    className={
                      bundle.variable_ledger && bundle.variable_ledger.length > 0
                        ? "grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_16rem] gap-4 items-start"
                        : ""
                    }
                  >
                    <form
                      onSubmit={handlePracticeSubmit}
                      className="space-y-3 min-w-0 order-last xl:order-first"
                    >
                      <div className="space-y-2.5">
                        {/* Calm 1-Slip Retry Active Cue (Path B: single quick final-answer re-entry) */}
                        {isSlipRetryEntryActive && (
                          <div
                            role="status"
                            aria-live="polite"
                            data-testid="slip-retry-entry-banner"
                            className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                              isSlate
                                ? "border-indigo-700/70 bg-indigo-950/45 text-indigo-100"
                                : "border-indigo-200/90 bg-indigo-50/70 text-indigo-950"
                            }`}
                          >
                            <span className="font-medium leading-relaxed">
                              Quick slip retry (1 try) — fix your answer below
                              and submit.
                            </span>
                            <button
                              type="button"
                              disabled={isSubmitting || isChoosingStepByStep}
                              onClick={() => void handleChooseStepByStep()}
                              className={`shrink-0 font-semibold underline underline-offset-2 transition cursor-pointer disabled:opacity-50 ${
                                isSlate
                                  ? "text-indigo-300 hover:text-white"
                                  : "text-indigo-700 hover:text-indigo-900"
                              }`}
                            >
                              {isChoosingStepByStep
                                ? "Opening step by step..."
                                : "Work through it step by step instead"}
                            </button>
                          </div>
                        )}

                        {/* =======================================================
                            WIDGET 1: multi_select_chips (gr9_num_001)
                           ======================================================= */}
                        {uiInputType === "multi_select_chips" && (
                          <div
                            className="space-y-2.5"
                            data-testid="widget-multi-select-chips"
                          >
                            <p
                              className={`text-xs font-medium ${
                                isSlate ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              Select all number sets that apply (tap to toggle):
                            </p>
                            <div
                              role="group"
                              aria-label="Number set classifications"
                              className="grid grid-cols-2 sm:grid-cols-4 gap-2"
                            >
                              {NUMBER_SET_CHIPS.map((chip) => {
                                const isSelected = selectedChips.includes(
                                  chip.value
                                );
                                return (
                                  <button
                                    key={chip.value}
                                    type="button"
                                    disabled={isPracticeInputDisabled}
                                    aria-pressed={isSelected}
                                    onClick={() => {
                                      setSelectedChips((prev) =>
                                        prev.includes(chip.value)
                                          ? prev.filter((v) => v !== chip.value)
                                          : [...prev, chip.value]
                                      );
                                    }}
                                    className={`flex flex-col items-center justify-center rounded-xl border px-3 py-2.5 text-center transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                                      isSelected
                                        ? isSlate
                                          ? "border-indigo-400 bg-indigo-600/30 text-white ring-2 ring-indigo-400/50"
                                          : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300"
                                        : isSlate
                                        ? "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-indigo-500/70 hover:bg-slate-800"
                                        : "border-slate-200 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                                    }`}
                                  >
                                    <span className="text-base font-bold leading-snug">
                                      <SaLatexMath content={chip.latex} />
                                    </span>
                                    <span
                                      className={`text-[11px] font-medium mt-0.5 ${
                                        isSelected
                                          ? isSlate
                                            ? "text-indigo-200"
                                            : "text-indigo-700"
                                          : "text-slate-400"
                                      }`}
                                    >
                                      {chip.subtitle}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                              <span className="text-xs font-medium text-slate-400">
                                {selectedChips.length > 0 ? (
                                  <>
                                    Selected:{" "}
                                    <span
                                      className={`font-mono font-semibold ${
                                        isSlate
                                          ? "text-indigo-300"
                                          : "text-indigo-700"
                                      }`}
                                    >
                                      {getSerializedPracticeInput()}
                                    </span>
                                  </>
                                ) : (
                                  "No sets selected yet"
                                )}
                              </span>
                              <button
                                type="submit"
                                disabled={
                                  !canSubmitPractice || isPracticeInputDisabled
                                }
                                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                {isSubmitting
                                  ? "Grading..."
                                  : isSolutionRevealedAndLocked
                                  ? "Answer Locked"
                                  : isActiveRetryState
                                  ? "Check Retry"
                                  : "Submit Selection"}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* =======================================================
                            WIDGET 2: two_box_bounds (gr9_num_002)
                           ======================================================= */}
                        {uiInputType === "two_box_bounds" && (
                          <div
                            className="space-y-2.5"
                            data-testid="widget-two-box-bounds"
                          >
                            <p
                              className={`text-xs font-medium ${
                                isSlate ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              Enter the two consecutive whole integers directly
                              below and above the surd:
                            </p>
                            <div
                              className={`flex flex-wrap items-center justify-center gap-3 rounded-xl border p-4 ${
                                isSlate
                                  ? "border-slate-700 bg-slate-800/60"
                                  : "border-slate-200 bg-slate-50/70"
                              }`}
                            >
                              <div className="flex flex-col items-center gap-1">
                                <label
                                  htmlFor="bounds-lower-input"
                                  className="text-[11px] font-bold tracking-wider text-slate-400"
                                >
                                  Lower
                                </label>
                                <input
                                  ref={lowerBoundInputRef}
                                  id="bounds-lower-input"
                                  type="text"
                                  inputMode="numeric"
                                  value={lowerBound}
                                  onChange={(e) =>
                                    setLowerBound(e.target.value)
                                  }
                                  disabled={isPracticeInputDisabled}
                                  placeholder="e.g. 3"
                                  autoComplete="off"
                                  className={`w-24 rounded-xl border px-3 py-2 text-center font-mono text-lg font-bold focus:outline-hidden focus:ring-2 ${
                                    isSlate
                                      ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/25 disabled:bg-slate-800"
                                      : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/20 disabled:bg-slate-100"
                                  }`}
                                />
                              </div>

                              <span
                                aria-hidden
                                className="text-xl font-bold text-slate-400 pt-4"
                              >
                                &lt;
                              </span>

                              <div
                                className={`mt-4 rounded-lg border px-3.5 py-2 text-lg font-bold ${
                                  isSlate
                                    ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-200"
                                    : "border-indigo-200 bg-white text-indigo-950"
                                }`}
                              >
                                <SaLatexMath
                                  content={extractSurdLatexFromPrompt(
                                    bundle.prompt_sa_latex
                                  )}
                                />
                              </div>

                              <span
                                aria-hidden
                                className="text-xl font-bold text-slate-400 pt-4"
                              >
                                &lt;
                              </span>

                              <div className="flex flex-col items-center gap-1">
                                <label
                                  htmlFor="bounds-upper-input"
                                  className="text-[11px] font-bold tracking-wider text-slate-400"
                                >
                                  Upper
                                </label>
                                <input
                                  id="bounds-upper-input"
                                  type="text"
                                  inputMode="numeric"
                                  value={upperBound}
                                  onChange={(e) =>
                                    setUpperBound(e.target.value)
                                  }
                                  disabled={isPracticeInputDisabled}
                                  placeholder="e.g. 4"
                                  autoComplete="off"
                                  className={`w-24 rounded-xl border px-3 py-2 text-center font-mono text-lg font-bold focus:outline-hidden focus:ring-2 ${
                                    isSlate
                                      ? "border-slate-600 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/25 disabled:bg-slate-800"
                                      : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/20 disabled:bg-slate-100"
                                  }`}
                                />
                              </div>
                            </div>

                            <div className="flex justify-end">
                              <button
                                type="submit"
                                disabled={
                                  !canSubmitPractice || isPracticeInputDisabled
                                }
                                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                {isSubmitting
                                  ? "Grading..."
                                  : isSolutionRevealedAndLocked
                                  ? "Answer Locked"
                                  : isSlipRetryEntryActive
                                  ? "Submit Slip Retry"
                                  : isActiveRetryState
                                  ? "Check Retry"
                                  : "Submit Bounds"}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* =======================================================
                            WIDGET 3: single_select_mcq
                           ======================================================= */}
                        {uiInputType === "single_select_mcq" && (
                          <div
                            className="space-y-2.5"
                            data-testid="widget-single-select-mcq"
                          >
                            <p
                              className={`text-xs font-medium ${
                                isSlate ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              Select the single best answer:
                            </p>
                            <div
                              role="radiogroup"
                              aria-label="Multiple choice options"
                              className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                            >
                              {(bundle.mc_options || []).map((opt) => {
                                const isSelected =
                                  selectedMcqOptionId === opt.option_id;
                                return (
                                  <button
                                    key={opt.option_id}
                                    type="button"
                                    role="radio"
                                    aria-checked={isSelected}
                                    disabled={isPracticeInputDisabled}
                                    onClick={() => {
                                      setSelectedMcqOptionId(opt.option_id);
                                      setSelectedMcqLabel(opt.label_sa_latex);
                                    }}
                                    className={`flex items-center gap-3 rounded-xl border p-3.5 text-left transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                                      isSelected
                                        ? isSlate
                                          ? "border-indigo-400 bg-indigo-600/30 text-white ring-2 ring-indigo-400/50"
                                          : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300"
                                        : isSlate
                                        ? "border-slate-700 bg-slate-800/80 text-slate-100 hover:border-indigo-500/70 hover:bg-slate-800"
                                        : "border-slate-200 bg-white text-slate-900 hover:border-indigo-300 hover:bg-indigo-50/40"
                                    }`}
                                  >
                                    <span
                                      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                                        isSelected
                                          ? "border-indigo-500 bg-indigo-600 text-white"
                                          : isSlate
                                          ? "border-slate-600 bg-slate-900 text-slate-300"
                                          : "border-slate-300 bg-slate-50 text-slate-600"
                                      }`}
                                    >
                                      {opt.option_id}
                                    </span>
                                    <span className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-0.5 text-sm sm:text-base font-medium leading-snug not-italic">
                                      <SaLatexMath
                                        content={formatMcqOptionLabel(
                                          opt.label_sa_latex
                                        )}
                                      />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            <div className="flex justify-end pt-1">
                              <button
                                type="submit"
                                disabled={
                                  !canSubmitPractice || isPracticeInputDisabled
                                }
                                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                {isSubmitting
                                  ? "Grading..."
                                  : isSolutionRevealedAndLocked
                                  ? "Answer Locked"
                                  : isActiveRetryState
                                  ? "Check Retry"
                                  : "Submit Choice"}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* =======================================================
                            WIDGET 4: multi_part_inputs (rat_001..004, fin_003, fin_006, gr9_equ_005)
                           ======================================================= */}
                        {uiInputType === "multi_part_inputs" && (
                          <div
                            className="space-y-3"
                            data-testid="widget-multi-part-inputs"
                          >
                            <p
                              className={`text-xs font-medium ${
                                isSlate ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              {bundle.node_id === "gr9_equ_005" ? (
                                <>
                                  Complete all {multiPartFields.length} parts in
                                  order (Part (a): set up the equation in{" "}
                                  <code className="font-mono">x</code>; Part (b):{" "}
                                  {!isForkDecisionPending &&
                                  !isSlipRetryEntryActive &&
                                  (isActiveRetryState ||
                                    isBundleMultiLineRetry ||
                                    showAttempt1Steps)
                                    ? "solve step by step, one equation per line"
                                    : "work out the steps in your exercise book and enter your final value"}
                                  ; final part(s): state the contextual answer):
                                </>
                              ) : (
                                <>
                                  Complete every part below (use{" "}
                                  <code className="font-mono">,</code> or{" "}
                                  <code className="font-mono">.</code> for
                                  decimals):
                                </>
                              )}
                            </p>

                            {bundle.node_id === "gr9_equ_005" && (
                              <MathInputToolbar
                                disabled={isPracticeInputDisabled}
                                dark={isSlate}
                                showEquationTools
                                equationMode="equation_x"
                                targetVar="x"
                                onInsertSnippet={handleMultiPartToolbarInsert}
                              />
                            )}

                            <div className="space-y-2.5">
                              {multiPartFields.map((field, idx) => {
                                const val = multiPartValues[idx] ?? "";
                                const showPartMultiline = Boolean(
                                  field.multiline &&
                                    !isForkDecisionPending &&
                                    !isSlipRetryEntryActive &&
                                    (isActiveRetryState ||
                                      isBundleMultiLineRetry ||
                                      showAttempt1Steps)
                                );
                                return (
                                  <div
                                    key={field.letter}
                                    data-testid={`multipart-field-${idx + 1}`}
                                    className={`rounded-xl border p-3 space-y-1.5 ${
                                      isSlate
                                        ? "border-slate-700 bg-slate-800/60"
                                        : "border-slate-200 bg-slate-50/70"
                                    }`}
                                  >
                                    <label
                                      htmlFor={`multipart-input-${field.letter}`}
                                      className={`flex items-baseline gap-2 text-xs sm:text-sm font-semibold ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-800"
                                      }`}
                                    >
                                      <span
                                        className={`inline-flex h-5 min-w-[1.5rem] items-center justify-center rounded-md px-1.5 font-mono text-xs font-bold ${
                                          isSlate
                                            ? "bg-indigo-950 text-indigo-300 border border-indigo-700/70"
                                            : "bg-indigo-100 text-indigo-800"
                                        }`}
                                      >
                                        ({field.letter})
                                      </span>
                                      <span className="min-w-0 flex-1">
                                        <SaLatexMath
                                          content={sanitizeLatexForSaMath(
                                            field.label
                                          )}
                                        />
                                      </span>
                                    </label>
                                    {(field.helperText || field.multiline) && (
                                      <p
                                        className={`text-[11px] font-medium ${
                                          isSlate
                                            ? "text-slate-400"
                                            : "text-slate-500"
                                        }`}
                                      >
                                        {field.multiline && !showPartMultiline
                                          ? "Work out the steps in your exercise book, then enter your final answer below."
                                          : field.helperText}
                                      </p>
                                    )}
                                    {showPartMultiline ? (
                                      <>
                                        <textarea
                                          ref={(node) => {
                                            multiPartInputRefs.current[idx] =
                                              node;
                                            if (idx === 0) {
                                              firstMultiPartRef.current = node;
                                            }
                                          }}
                                          id={`multipart-input-${field.letter}`}
                                          name={`submitted_part_${idx + 1}`}
                                          rows={field.rows ?? 4}
                                          value={val}
                                          onFocus={() =>
                                            setActiveMultiPartIdx(idx)
                                          }
                                          onChange={(e) => {
                                            const nextVal = e.target.value;
                                            setMultiPartValues((prev) => {
                                              const copy = Array.from(
                                                {
                                                  length:
                                                    multiPartFields.length,
                                                },
                                                (_, i) => prev[i] ?? ""
                                              );
                                              copy[idx] = nextVal;
                                              return copy;
                                            });
                                          }}
                                          onKeyDown={(e) => {
                                            if (
                                              (e.ctrlKey || e.metaKey) &&
                                              e.key === "Enter" &&
                                              canSubmitPractice &&
                                              !isPracticeInputDisabled
                                            ) {
                                              e.preventDefault();
                                              e.currentTarget.form?.requestSubmit();
                                            }
                                          }}
                                          disabled={isPracticeInputDisabled}
                                          placeholder={field.placeholder}
                                          autoComplete="off"
                                          spellCheck={false}
                                          className={`w-full rounded-xl border px-3 py-2 font-mono text-sm sm:text-base leading-relaxed placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                                            isSlate
                                              ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20 disabled:bg-slate-800 disabled:text-slate-400"
                                              : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15 disabled:bg-slate-100 disabled:text-slate-500"
                                          }`}
                                        />
                                        {val.trim() && (
                                          <LiveMultiLineMathPreview
                                            rawInput={val}
                                            expectedSteps={
                                              field.expectedSteps ?? 3
                                            }
                                            minSteps={field.minSteps ?? 2}
                                            maxSteps={field.maxSteps ?? 5}
                                            mode="equation_x"
                                            targetVar="x"
                                            acceptBareFinal
                                            dark={isSlate}
                                          />
                                        )}
                                        {!isActiveRetryState &&
                                          !isBundleMultiLineRetry && (
                                            <div className="pt-0.5">
                                              <button
                                                type="button"
                                                disabled={isPracticeInputDisabled}
                                                onClick={() => {
                                                  setShowAttempt1Steps(false);
                                                  if (val.includes("\n")) {
                                                    const nonEmpty = val
                                                      .replace(/\r\n/g, "\n")
                                                      .split("\n")
                                                      .map((l) => l.trim())
                                                      .filter(Boolean);
                                                    const lastLine =
                                                      nonEmpty[
                                                        nonEmpty.length - 1
                                                      ] ?? "";
                                                    setMultiPartValues((prev) => {
                                                      const copy = Array.from(
                                                        {
                                                          length:
                                                            multiPartFields.length,
                                                        },
                                                        (_, i) => prev[i] ?? ""
                                                      );
                                                      copy[idx] = lastLine;
                                                      return copy;
                                                    });
                                                  }
                                                }}
                                                className={`text-xs font-semibold underline underline-offset-2 transition disabled:opacity-40 cursor-pointer ${
                                                  isSlate
                                                    ? "text-slate-400 hover:text-indigo-300"
                                                    : "text-slate-500 hover:text-indigo-700"
                                                }`}
                                              >
                                                Use single-line final answer instead
                                              </button>
                                            </div>
                                          )}
                                      </>
                                    ) : (
                                      <>
                                        <div className="flex items-center gap-2">
                                          {field.currencyPrefix && (
                                            <span
                                              className={`font-mono text-sm font-bold ${
                                                isSlate
                                                  ? "text-slate-300"
                                                  : "text-slate-600"
                                              }`}
                                            >
                                              R
                                            </span>
                                          )}
                                          <input
                                            ref={(node) => {
                                              multiPartInputRefs.current[idx] =
                                                node;
                                              if (idx === 0) {
                                                firstMultiPartRef.current =
                                                  node;
                                              }
                                            }}
                                            id={`multipart-input-${field.letter}`}
                                            name={`submitted_part_${idx + 1}`}
                                            type="text"
                                            value={val}
                                            onFocus={() =>
                                              setActiveMultiPartIdx(idx)
                                            }
                                            onChange={(e) => {
                                              const nextVal = e.target.value;
                                              setMultiPartValues((prev) => {
                                                const copy = Array.from(
                                                  {
                                                    length:
                                                      multiPartFields.length,
                                                  },
                                                  (_, i) => prev[i] ?? ""
                                                );
                                                copy[idx] = nextVal;
                                                return copy;
                                              });
                                            }}
                                            disabled={isPracticeInputDisabled}
                                            placeholder={
                                              field.multiline
                                                ? "Type final answer (e.g. x = 7)"
                                                : field.placeholder
                                            }
                                            autoComplete="off"
                                            spellCheck={false}
                                            className={`flex-1 rounded-xl border px-3 py-2 font-mono text-sm sm:text-base placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                                              isSlate
                                                ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20 disabled:bg-slate-800 disabled:text-slate-400"
                                                : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15 disabled:bg-slate-100 disabled:text-slate-500"
                                            }`}
                                          />
                                          {field.unitHint && (
                                            <span
                                              data-testid={`multipart-unit-hint-${idx + 1}`}
                                              title={`Optional unit: ${field.unitHint}`}
                                              className={`shrink-0 rounded-lg border px-2 py-1.5 text-xs font-semibold ${
                                                isSlate
                                                  ? "border-slate-700 bg-slate-900 text-slate-300"
                                                  : "border-slate-200 bg-white text-slate-600"
                                              }`}
                                            >
                                              {field.unitHint}
                                            </span>
                                          )}
                                        </div>
                                        {(field.showMathPreview ||
                                          field.multiline) &&
                                          val.trim() && (
                                            <LiveMathPreviewBadge
                                              rawInput={val}
                                              dark={isSlate}
                                              compact
                                              testId={`multipart-preview-${field.letter}`}
                                            />
                                          )}
                                        {field.multiline &&
                                          !isSlipRetryEntryActive &&
                                          !isForkDecisionPending && (
                                            <div className="pt-0.5">
                                              <button
                                                type="button"
                                                data-testid="show-attempt1-steps-btn"
                                                disabled={isPracticeInputDisabled}
                                                onClick={() => {
                                                  setShowAttempt1Steps(true);
                                                  setTimeout(() => {
                                                    focusDesktopOnly(
                                                      multiPartInputRefs
                                                        .current[idx]
                                                    );
                                                  }, 30);
                                                }}
                                                className={`inline-flex items-center rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
                                                  isSlate
                                                    ? "border-slate-700 bg-slate-800/90 text-slate-200 hover:border-indigo-400 hover:text-indigo-200"
                                                    : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/70 hover:text-indigo-800"
                                                }`}
                                              >
                                                Show working steps instead
                                              </button>
                                            </div>
                                          )}
                                      </>
                                    )}
                                    {field.quickChoices && (
                                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                        <span className="text-[11px] text-slate-400">
                                          Quick select:
                                        </span>
                                        {field.quickChoices.map((choice) => {
                                          const active =
                                            val.trim().toLowerCase() ===
                                            choice.toLowerCase();
                                          return (
                                            <button
                                              key={choice}
                                              type="button"
                                              disabled={isPracticeInputDisabled}
                                              onClick={() => {
                                                setMultiPartValues((prev) => {
                                                  const copy = Array.from(
                                                    {
                                                      length:
                                                        multiPartFields.length,
                                                    },
                                                    (_, i) => prev[i] ?? ""
                                                  );
                                                  copy[idx] = choice;
                                                  return copy;
                                                });
                                              }}
                                              className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
                                                active
                                                  ? "border-indigo-500 bg-indigo-600 text-white"
                                                  : isSlate
                                                  ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                                                  : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50"
                                              }`}
                                            >
                                              {choice}
                                            </button>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                            <div className="flex justify-end pt-1">
                              <button
                                type="submit"
                                disabled={
                                  !canSubmitPractice || isPracticeInputDisabled
                                }
                                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                {isSubmitting
                                  ? "Grading..."
                                  : isSolutionRevealedAndLocked
                                  ? "Answer Locked"
                                  : isSlipRetryEntryActive
                                  ? "Submit Slip Retry"
                                  : isActiveRetryState
                                  ? "Check Retry"
                                  : "Submit All Parts"}
                              </button>
                            </div>
                          </div>
                        )}

                        {/* =======================================================
                            WIDGET 5 & 6: Paper-First Single-Line + Optional / S1 Multi-Line Steps
                            Covers multi_line_steps and math_input (non-MCQ typed inputs)
                           ======================================================= */}
                        {!isRetryGuidedWorkingActive &&
                          isStepByStepEligibleInput &&
                          multiLineGuide &&
                          (isBookFirstDirectAttempt ? (
                            <div
                              className="space-y-2.5 min-w-0 max-w-full"
                              data-testid={
                                uiInputType === "multi_line_steps"
                                  ? "widget-multi-line-steps"
                                  : "widget-math-input"
                              }
                            >
                              <div
                                data-testid="book-first-direct-answer"
                                className="space-y-2 min-w-0 max-w-full"
                              >
                                <label
                                  htmlFor={
                                    uiInputType === "multi_line_steps"
                                      ? "practice-direct-answer-input"
                                      : "practice-constructed-input"
                                  }
                                  className={`block text-xs font-medium leading-relaxed ${
                                    isSlate ? "text-slate-300" : "text-slate-600"
                                  }`}
                                >
                                  Work out the steps in your exercise book, then
                                  enter your final answer below.
                                </label>

                                {bundle.task_id === "state_restriction_value" ||
                                (bundle.node_id === "gr9_equ_003" &&
                                  bundle.expect_integer) ? (
                                  <p
                                    className={`text-[11px] font-medium ${
                                      isSlate ? "text-slate-400" : "text-slate-500"
                                    }`}
                                  >
                                    Enter the excluded integer value of{" "}
                                    <code
                                      className={`font-mono ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      x
                                    </code>{" "}
                                    where the denominator equals 0.
                                  </p>
                                ) : uiInputType !== "multi_line_steps" ? (
                                  <p
                                    className={`text-[11px] font-medium ${
                                      isSlate ? "text-slate-400" : "text-slate-500"
                                    }`}
                                  >
                                    South African CAPS notation: use{" "}
                                    <code
                                      className={`font-mono ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      ,
                                    </code>{" "}
                                    for decimals and{" "}
                                    <code
                                      className={`font-mono ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      ;
                                    </code>{" "}
                                    to separate multiple values.
                                  </p>
                                ) : null}

                                <MathInputToolbar
                                  disabled={isPracticeInputDisabled}
                                  dark={isSlate}
                                  showEquationTools={
                                    uiInputType === "multi_line_steps"
                                  }
                                  equationMode={multiLineGuide.mode}
                                  targetVar={multiLineGuide.targetVar}
                                  onInsertSnippet={handlePracticeToolbarInsert}
                                />

                                <div className="flex flex-col sm:flex-row gap-2 min-w-0">
                                  <input
                                    ref={practiceInputRef}
                                    id={
                                      uiInputType === "multi_line_steps"
                                        ? "practice-direct-answer-input"
                                        : "practice-constructed-input"
                                    }
                                    type="text"
                                    value={practiceInput}
                                    onChange={(e) =>
                                      setPracticeInput(e.target.value)
                                    }
                                    disabled={isPracticeInputDisabled}
                                    placeholder={
                                      uiInputType === "multi_line_steps"
                                        ? multiLineGuide.mode ===
                                          "quadratic_steps"
                                          ? "e.g. x = -1/2 or x = 3"
                                          : multiLineGuide.mode ===
                                            "factorisation_steps"
                                          ? "Factorised answer..."
                                          : multiLineGuide.mode ===
                                            "algebraic_fraction_steps"
                                          ? "Simplified fraction..."
                                          : multiLineGuide.mode ===
                                            "pattern_rule"
                                          ? "e.g. 4n - 1"
                                          : multiLineGuide.mode ===
                                            "algebraic_steps"
                                          ? "Type your answer..."
                                          : `Type answer (e.g. ${
                                              multiLineGuide.targetVar || "x"
                                            } = 5)`
                                        : submitResult?.sub_step_verified
                                        ? "Final answer..."
                                        : bundle.required_ast_form ===
                                          "FACTORED_PRODUCT"
                                        ? "e.g. 3x(2x + 1)"
                                        : bundle.required_ast_form ===
                                          "SCIENTIFIC_NOTATION"
                                        ? "e.g. 4,5 * 10^5"
                                        : bundle.grading_mode === "ratio_exact"
                                        ? "e.g. 3:5"
                                        : bundle.grading_mode ===
                                          "currency_rounded"
                                        ? "e.g. 1 250,00"
                                        : bundle.task_id ===
                                            "state_restriction_value" ||
                                          (bundle.node_id === "gr9_equ_003" &&
                                            bundle.expect_integer)
                                        ? "e.g. -3 or 4"
                                        : bundle.expect_integer
                                        ? "e.g. -3 or 4"
                                        : [
                                            "gr9_alg_010",
                                            "gr9_alg_011",
                                            "gr9_alg_012",
                                            "gr9_alg_013",
                                          ].includes(bundle.node_id)
                                        ? "e.g. (x + 3)/(x - 2)"
                                        : "Type your answer..."
                                    }
                                    autoComplete="off"
                                    spellCheck={false}
                                    className={`flex-1 min-w-0 rounded-xl border px-3.5 py-2.5 font-mono text-base placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                                      isSlate
                                        ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20 disabled:bg-slate-800 disabled:text-slate-400"
                                        : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15 disabled:bg-slate-50 disabled:text-slate-500"
                                    }`}
                                  />
                                  <button
                                    type="submit"
                                    disabled={
                                      !canSubmitPractice ||
                                      isPracticeInputDisabled
                                    }
                                    className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                                  >
                                    {isSubmitting
                                      ? "Grading..."
                                      : isSolutionRevealedAndLocked
                                      ? "Answer Locked"
                                      : isSlipRetryEntryActive
                                      ? "Submit Slip Retry"
                                      : "Submit Answer"}
                                  </button>
                                </div>

                                <LiveMathPreviewBadge
                                  rawInput={practiceInput}
                                  dark={isSlate}
                                />

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                  {!isSlipRetryEntryActive &&
                                    !isForkDecisionPending && (
                                      <button
                                        type="button"
                                        data-testid="show-attempt1-steps-btn"
                                        disabled={isPracticeInputDisabled}
                                        onClick={() => {
                                          setShowAttempt1Steps(true);
                                          setTimeout(() => {
                                            focusDesktopOnly(
                                              practiceTextareaRef.current
                                            );
                                          }, 30);
                                        }}
                                        className={`inline-flex items-center rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
                                          isSlate
                                            ? "border-slate-700 bg-slate-800/90 text-slate-200 hover:border-indigo-400 hover:text-indigo-200"
                                            : "border-slate-300 bg-white text-slate-700 hover:border-indigo-400 hover:bg-indigo-50/70 hover:text-indigo-800"
                                        }`}
                                      >
                                        Show working steps instead
                                      </button>
                                    )}
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div
                              className="space-y-2.5 min-w-0 max-w-full"
                              data-testid="widget-multi-line-steps"
                            >
                              {isActiveRetryState && (
                                <div
                                  data-testid="multiline-retry-hint"
                                  className={`rounded-xl border px-3 py-2 text-xs font-medium leading-relaxed break-words ${
                                    isSlate
                                      ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-100"
                                      : "border-indigo-200 bg-indigo-50/80 text-indigo-900"
                                  }`}
                                >
                                  {activeMultiLineRetryHint ||
                                    "Let's check your working step by step (one step per line)."}
                                </div>
                              )}
                              <div className="space-y-1">
                                <label
                                  htmlFor="practice-multiline-input"
                                  className={`block text-xs font-medium leading-relaxed break-words ${
                                    isSlate ? "text-slate-300" : "text-slate-600"
                                  }`}
                                >
                                  Show your working step by step —{" "}
                                  <strong
                                    className={
                                      isSlate
                                        ? "text-indigo-300"
                                        : "text-indigo-700"
                                    }
                                  >
                                    {Math.max(
                                      2,
                                      multiLineGuide.minSteps ??
                                        multiLineGuide.expectedSteps
                                    )}
                                    –
                                    {Math.max(
                                      (multiLineGuide.minSteps ??
                                        multiLineGuide.expectedSteps) + 2,
                                      multiLineGuide.maxSteps ??
                                        multiLineGuide.expectedSteps + 2
                                    )}{" "}
                                    lines
                                  </strong>
                                  : {multiLineGuide.instructionLabel}
                                </label>
                                <div className="flex flex-wrap gap-1.5">
                                  {multiLineGuide.hints.map((hint, idx) => (
                                    <span
                                      key={idx}
                                      className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                                        isSlate
                                          ? "border-slate-700 bg-slate-800/80 text-slate-300"
                                          : "border-slate-200 bg-slate-50 text-slate-600"
                                      }`}
                                    >
                                      {hint}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              <MathInputToolbar
                                disabled={isPracticeInputDisabled}
                                dark={isSlate}
                                showEquationTools={
                                  uiInputType === "multi_line_steps" ||
                                  multiLineGuide.mode !== "algebraic_steps"
                                }
                                equationMode={multiLineGuide.mode}
                                targetVar={multiLineGuide.targetVar}
                                onInsertSnippet={handlePracticeToolbarInsert}
                              />

                              <textarea
                                ref={practiceTextareaRef}
                                id="practice-multiline-input"
                                rows={Math.max(
                                  4,
                                  multiLineGuide.expectedSteps,
                                  submitResult?.retry_working_prompt?.min_rows ??
                                    0
                                )}
                                value={practiceInput}
                                onChange={(e) =>
                                  setPracticeInput(e.target.value)
                                }
                                onKeyDown={(e) => {
                                  if (
                                    (e.ctrlKey || e.metaKey) &&
                                    e.key === "Enter" &&
                                    canSubmitPractice &&
                                    !isPracticeInputDisabled
                                  ) {
                                    e.preventDefault();
                                    const serialized =
                                      getSerializedPracticeInput();
                                    if (serialized) {
                                      void submitPracticePayload(serialized);
                                    }
                                  }
                                }}
                                disabled={isPracticeInputDisabled}
                                placeholder={multiLineGuide.placeholder}
                                autoComplete="off"
                                spellCheck={false}
                                className={`w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm sm:text-base leading-relaxed placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                                  isSlate
                                    ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20 disabled:bg-slate-800 disabled:text-slate-400"
                                    : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15 disabled:bg-slate-50 disabled:text-slate-500"
                                }`}
                              />

                              <LiveMultiLineMathPreview
                                rawInput={practiceInput}
                                expectedSteps={multiLineGuide.expectedSteps}
                                minSteps={multiLineGuide.minSteps}
                                maxSteps={multiLineGuide.maxSteps}
                                mode={multiLineGuide.mode}
                                targetVar={multiLineGuide.targetVar}
                                acceptBareFinal={multiLineGuide.acceptBareFinal}
                                dark={isSlate}
                              />

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <span className="text-[11px] text-slate-400">
                                    Press <kbd className="font-mono">Enter</kbd>{" "}
                                    for a new step ·{" "}
                                    <kbd className="font-mono">Ctrl+Enter</kbd>{" "}
                                    to submit
                                  </span>
                                  {!isActiveRetryState &&
                                    !isBundleMultiLineRetry && (
                                      <button
                                        type="button"
                                        disabled={isPracticeInputDisabled}
                                        onClick={() => {
                                          setShowAttempt1Steps(false);
                                          if (practiceInput.includes("\n")) {
                                            const nonEmpty = practiceInput
                                              .replace(/\r\n/g, "\n")
                                              .split("\n")
                                              .map((l) => l.trim())
                                              .filter(Boolean);
                                            setPracticeInput(
                                              nonEmpty[nonEmpty.length - 1] ?? ""
                                            );
                                          }
                                          setTimeout(() => {
                                            focusDesktopOnly(
                                              practiceInputRef.current
                                            );
                                          }, 30);
                                        }}
                                        className={`text-xs font-semibold underline underline-offset-2 transition disabled:opacity-40 cursor-pointer ${
                                          isSlate
                                            ? "text-slate-400 hover:text-indigo-300"
                                            : "text-slate-500 hover:text-indigo-700"
                                        }`}
                                      >
                                        Use single-line final answer
                                      </button>
                                    )}
                                </div>
                                <button
                                  type="submit"
                                  disabled={
                                    !canSubmitPractice ||
                                    isPracticeInputDisabled
                                  }
                                  className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                                >
                                  {isSubmitting
                                    ? "Grading..."
                                    : isSolutionRevealedAndLocked
                                    ? "Answer Locked"
                                    : submitResult?.fsm_state ===
                                      "S2_SOCRATIC_GUIDED"
                                    ? "Check Correction"
                                    : isActiveRetryState
                                    ? "Check Retry"
                                    : "Submit Steps"}
                                </button>
                              </div>
                            </div>
                          ))}

                        {/* =======================================================
                            WIDGET 5B: statement_reason_picker (Wave 5A/5B Geometry)
                            + Retry Guided-Working Mode (S1/S2 when retry_working_prompt present)
                           ======================================================= */}
                        {isRetryGuidedWorkingActive &&
                        activeRetryWorkingPrompt ? (
                          <div className="space-y-3 min-w-0 max-w-full">
                            <StatementReasonPicker
                              key={`${problemKey}__retry`}
                              spec={
                                bundle.statement_reason_spec ?? {
                                  mode: "single_step_reason",
                                  reason_bank:
                                    activeRetryWorkingPrompt.reason_bank ?? [],
                                  rows: [],
                                }
                              }
                              values={statementReasonValues}
                              onChange={setStatementReasonValues}
                              retryPrompt={activeRetryWorkingPrompt}
                              retrySteps={retryWorkingSteps}
                              onRetryStepsChange={setRetryWorkingSteps}
                              disabled={isPracticeInputDisabled}
                              dark={isSlate}
                              firstInputRef={firstStatementReasonInputRef}
                            />
                            <button
                              type="submit"
                              disabled={
                                !canSubmitPractice || isPracticeInputDisabled
                              }
                              className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                            >
                              {isSubmitting
                                ? "Grading..."
                                : isSolutionRevealedAndLocked
                                ? "Answer Locked"
                                : "Check Guided Working"}
                            </button>
                          </div>
                        ) : uiInputType === "statement_reason_picker" &&
                          bundle.statement_reason_spec ? (
                            <div className="space-y-3 min-w-0 max-w-full">
                              <StatementReasonPicker
                                key={problemKey}
                                spec={bundle.statement_reason_spec}
                                values={statementReasonValues}
                                onChange={setStatementReasonValues}
                                disabled={isPracticeInputDisabled}
                                dark={isSlate}
                                firstInputRef={firstStatementReasonInputRef}
                              />
                              <button
                                type="submit"
                                disabled={
                                  !canSubmitPractice || isPracticeInputDisabled
                                }
                                className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
                              >
                                {isSubmitting
                                  ? "Grading..."
                                  : isSolutionRevealedAndLocked
                                  ? "Answer Locked"
                                  : isSlipRetryEntryActive
                                  ? "Submit Slip Retry"
                                  : isActiveRetryState
                                  ? "Check Retry"
                                  : "Submit Answer"}
                              </button>
                            </div>
                          ) : null}

                        {/* Calm, Spoiler-Free Capped 1-Slip Retry Fork (prominently above action buttons) */}
                        {isForkDecisionPending && (
                          <div
                            role="status"
                            aria-live="polite"
                            data-testid="slip-retry-fork-banner"
                            className={`rounded-xl border px-4 py-4 space-y-3.5 transition-all min-w-0 max-w-full ${
                              isSlate
                                ? "border-indigo-700/70 bg-slate-800/90 text-slate-100"
                                : "border-indigo-200/90 bg-slate-50/95 text-slate-900"
                            }`}
                          >
                            <p
                              className={`text-sm font-medium leading-relaxed break-words ${
                                isSlate ? "text-slate-100" : "text-slate-800"
                              }`}
                            >
                              {slipRetryBanner || DEFAULT_SLIP_RETRY_BANNER}
                            </p>
                            <div className="flex flex-col sm:flex-row gap-2.5">
                              <button
                                type="button"
                                data-testid="retry-fork-step-by-step-btn"
                                disabled={isChoosingStepByStep || isSubmitting}
                                onClick={() => void handleChooseStepByStep()}
                                className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-2xs transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                              >
                                {isChoosingStepByStep
                                  ? "Opening step by step..."
                                  : "Work through it step by step"}
                              </button>
                              <button
                                type="button"
                                data-testid="retry-fork-slip-retry-btn"
                                disabled={isChoosingStepByStep || isSubmitting}
                                onClick={handleChooseSlipRetry}
                                className={`w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center rounded-xl border px-4 py-2.5 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer ${
                                  isSlate
                                    ? "border-slate-600 bg-slate-900 text-slate-100 hover:border-indigo-400 hover:bg-slate-800"
                                    : "border-slate-300 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/50"
                                }`}
                              >
                                Fix a typing slip (1 try)
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="space-y-2 pt-0.5">
                          {hintTier > 0 && (
                            <ol className="space-y-1.5">
                              {hintTexts.slice(0, hintTier).map((h, i) => (
                                <li
                                  key={i}
                                  className={`rounded-lg border px-3 py-1.5 text-xs ${
                                    isSlate
                                      ? "border-indigo-700/70 bg-indigo-950/60 text-indigo-100"
                                      : "border-indigo-200/80 bg-indigo-50/60 text-indigo-950"
                                  }`}
                                >
                                  <span className="font-bold mr-1">
                                    Hint {i + 1}:
                                  </span>
                                  <SaLatexMath content={sanitizeLatexForSaMath(h)} />
                                </li>
                              ))}
                            </ol>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={handleNextHint}
                              disabled={
                                isPracticeInputDisabled || hintTier >= 4
                              }
                              className={`inline-flex items-center rounded-lg border px-3 py-1 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
                                isSlate
                                  ? "border-indigo-700/70 bg-indigo-950/50 text-indigo-200 hover:bg-indigo-900/60"
                                  : "border-indigo-200 bg-indigo-50/60 text-indigo-800 hover:bg-indigo-100"
                              }`}
                            >
                              {hintTier >= 4
                                ? "All 4 hints used"
                                : `Need a nudge? (Hint ${hintTier + 1} of 4)`}
                            </button>
                            {hintTier >= 4 && (
                              <button
                                type="button"
                                onClick={handleSkipDiagnostic}
                                disabled={isPracticeInputDisabled}
                                className="text-[11px] font-medium text-slate-400 underline-offset-2 hover:underline disabled:opacity-40 cursor-pointer"
                              >
                                Still stuck? Try an easier step first
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </form>

                    {bundle.variable_ledger &&
                      bundle.variable_ledger.length > 0 && (
                        <VariableLedgerCard
                          entries={bundle.variable_ledger}
                          dark={isSlate}
                          className="order-first xl:order-last"
                        />
                      )}
                  </div>
                  )}
                </div>

                {!isSketchProblem && networkError && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
                    {networkError}
                  </div>
                )}

                {!isSketchProblem &&
                  submitResult &&
                  !isForkDecisionPending &&
                  !hasActiveSlipForkInResult &&
                  (!isSlipRetryEntryActive ||
                    submitResult.evaluation_status === "FORMAT_INTERCEPT") && (() => {
                  const missingDegreeTriggered =
                    isMissingDegreeDiagnostic(submitResult);
                  const workingStepsRequiredTriggered =
                    isWorkingStepsRequiredDiagnostic(submitResult);
                  const trapTriggered = isTrapDiagnosticFeedback(submitResult);
                  const isBracketFormatIntercept =
                    submitResult.evaluation_status === "FORMAT_INTERCEPT" &&
                    /bracket/i.test(submitResult.feedback_sa_latex || "");
                  // Never reveal full worked solution steps while the learner can still
                  // submit a retry on the same question. Only display worked steps once
                  // the question is answered correctly or retries are exhausted and locked.
                  const canShowWorkedSolution =
                    submitResult.evaluation_status === "CORRECT" ||
                    isSolutionRevealedAndLocked;
                  const workedSteps = canShowWorkedSolution
                    ? submitResult.solution_steps_sa_latex ??
                      bundle.solution_steps_sa_latex ??
                      null
                    : null;
                  const lineDiagnostics = submitResult.line_diagnostics ?? null;
                  const hasLineDiagnostics = Boolean(
                    lineDiagnostics && lineDiagnostics.length > 0
                  );
                  const firstIncorrectDiag = hasLineDiagnostics
                    ? lineDiagnostics!.find((d) => d.status === "incorrect") ??
                      lineDiagnostics!.find((d) => d.status === "incomplete") ??
                      null
                    : null;
                  const trimmedSummaryFeedback = (
                    submitResult.feedback_sa_latex || ""
                  ).trim();
                  const isDuplicateLineFeedback = Boolean(
                    hasLineDiagnostics &&
                      trimmedSummaryFeedback &&
                      firstIncorrectDiag &&
                      trimmedSummaryFeedback ===
                        (firstIncorrectDiag.feedback_sa_latex || "").trim()
                  );
                  const flashRingClass = feedbackFlash
                    ? submitResult.evaluation_status === "CORRECT"
                      ? "ring-2 ring-emerald-400/80"
                      : submitResult.evaluation_status === "FORMAT_INTERCEPT"
                      ? "ring-2 ring-sky-400/80"
                      : "ring-2 ring-amber-400/90"
                    : "";

                  return (
                    <div
                      role="status"
                      aria-live="polite"
                      data-attempt-seq={feedbackSeq}
                      data-testid={
                        missingDegreeTriggered
                          ? "missing-degree-diagnostic-banner"
                          : trapTriggered
                          ? "trap-diagnostic-banner"
                          : "submit-feedback-banner"
                      }
                      className={`rounded-xl border px-4 py-3.5 space-y-2.5 transition-all duration-300 ${flashRingClass} ${
                        submitResult.evaluation_status === "CORRECT"
                          ? isSlate
                            ? "bg-emerald-950/50 border-emerald-700 text-emerald-100"
                            : "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                          : submitResult.evaluation_status === "FORMAT_INTERCEPT"
                          ? isSlate
                            ? "bg-sky-950/50 border-sky-700 text-sky-100"
                            : "bg-sky-50/80 border-sky-200 text-sky-950"
                          : trapTriggered
                          ? isSlate
                            ? "bg-amber-950/60 border-amber-500 border-l-4 text-amber-100 shadow-xs"
                            : "bg-amber-50 border-amber-400 border-l-4 text-amber-950 shadow-xs"
                          : isSlate
                          ? "bg-amber-950/50 border-amber-700 text-amber-100"
                          : "bg-amber-50/70 border-amber-200 text-amber-950"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {missingDegreeTriggered ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide ${
                                isSlate
                                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/60"
                                  : "bg-amber-200/80 text-amber-950 border border-amber-400"
                              }`}
                            >
                              Degree Symbol Needed (°)
                            </span>
                          ) : workingStepsRequiredTriggered ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide ${
                                isSlate
                                  ? "bg-indigo-500/20 text-indigo-200 border border-indigo-500/60"
                                  : "bg-indigo-100 text-indigo-900 border border-indigo-300"
                              }`}
                            >
                              Guided Working Steps Required
                            </span>
                          ) : trapTriggered ? (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide ${
                                isSlate
                                  ? "bg-amber-500/20 text-amber-300 border border-amber-500/60"
                                  : "bg-amber-200/80 text-amber-950 border border-amber-400"
                              }`}
                            >
                              <span aria-hidden>⚠</span> Watch Out — Classroom Trap
                            </span>
                          ) : null}
                          <span className="text-xs font-bold tracking-wide">
                            {submitResult.evaluation_status === "CORRECT"
                              ? submitResult.counted_for_mastery
                                ? "Correct (Unassisted Mastery +1)"
                                : "Correct (Guided Completion — Now Try Transfer Check)"
                              : submitResult.sub_step_verified
                              ? "Intermediate Step Verified"
                              : isBracketFormatIntercept
                              ? "Bracket Check — Fix Unmatched Bracket (No Penalty)"
                              : submitResult.evaluation_status ===
                                "FORMAT_INTERCEPT"
                              ? "SA Notation Format Reminder (No Penalty)"
                              : isSolutionRevealedAndLocked
                              ? trapTriggered
                                ? "Classroom Trap — Worked Solution Revealed"
                                : "Worked Solution Revealed — Try a Similar Problem"
                              : missingDegreeTriggered
                              ? "Add Degree Symbol (°) & Retry"
                              : workingStepsRequiredTriggered
                              ? "Complete Step-by-Step Working Above"
                              : trapTriggered
                              ? "Diagnostic Catch"
                              : "Diagnostic Feedback — Correct Your Answer Above"}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {feedbackSeq > 1 &&
                            submitResult.evaluation_status !== "CORRECT" && (
                              <span
                                data-testid="feedback-attempt-badge"
                                className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                                  isSlate
                                    ? "border-slate-600 bg-slate-800/80 text-slate-200"
                                    : "border-current/20 bg-white/80 text-slate-700"
                                }`}
                              >
                                Check #{feedbackSeq}
                              </span>
                            )}
                          <span className="text-[11px] font-medium opacity-80">
                            {formatFsmState(submitResult.fsm_state)}
                          </span>
                        </div>
                      </div>

                      {hasLineDiagnostics && (
                        <div
                          data-testid="line-diagnostics-card"
                          className={`rounded-xl border p-3 space-y-2 min-w-0 max-w-full ${
                            isSlate
                              ? "border-slate-700 bg-slate-900/90 text-slate-100"
                              : "border-slate-200 bg-white/95 text-slate-900"
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                            <h4
                              className={`text-xs font-bold tracking-wide ${
                                isSlate ? "text-indigo-300" : "text-indigo-800"
                              }`}
                            >
                              Line-by-Line Check
                            </h4>
                            <span
                              className={`text-[11px] font-medium ${
                                isSlate ? "text-slate-400" : "text-slate-500"
                              }`}
                            >
                              {lineDiagnostics!.length}{" "}
                              {lineDiagnostics!.length === 1 ? "line" : "lines"}{" "}
                              checked
                            </span>
                          </div>
                          <ol className="space-y-2 min-w-0">
                            {lineDiagnostics!.map((d, idx) => {
                              const isCorrectLine = d.status === "correct";
                              const isCarryThroughLine =
                                d.status === "carry_through";
                              const isIncorrectLine = d.status === "incorrect";
                              const statusLabel = isCorrectLine
                                ? "Correct"
                                : isCarryThroughLine
                                ? "Follows Earlier Line"
                                : "Check This Line";
                              const pillClass = isCorrectLine
                                ? isSlate
                                  ? "border-emerald-700/80 bg-emerald-950/70 text-emerald-300"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : isCarryThroughLine
                                ? isSlate
                                  ? "border-sky-700/80 bg-sky-950/70 text-sky-300"
                                  : "border-sky-200 bg-sky-50 text-sky-800"
                                : isIncorrectLine
                                ? isSlate
                                  ? "border-rose-700/80 bg-rose-950/70 text-rose-200"
                                  : "border-rose-300 bg-rose-50 text-rose-800"
                                : isSlate
                                ? "border-amber-600/80 bg-amber-950/70 text-amber-200"
                                : "border-amber-300 bg-amber-50 text-amber-900";
                              const rowClass = isCorrectLine
                                ? isSlate
                                  ? "border-emerald-800/60 bg-emerald-950/25"
                                  : "border-emerald-200/80 bg-emerald-50/40"
                                : isCarryThroughLine
                                ? isSlate
                                  ? "border-slate-700/80 bg-slate-800/50"
                                  : "border-slate-200 bg-slate-50/70"
                                : isIncorrectLine
                                ? isSlate
                                  ? "border-rose-800/70 bg-rose-950/30"
                                  : "border-rose-200 bg-rose-50/50"
                                : isSlate
                                ? "border-amber-700/70 bg-amber-950/35"
                                : "border-amber-300/90 bg-amber-50/60";
                              return (
                                <li
                                  key={`${d.line_index}-${d.step_number}-${idx}`}
                                  data-testid={`line-diagnostic-row-${d.step_number}`}
                                  className={`rounded-lg border p-2.5 space-y-1.5 min-w-0 max-w-full ${rowClass}`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
                                    <span
                                      className={`text-xs font-bold ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-800"
                                      }`}
                                    >
                                      Line {d.step_number}
                                    </span>
                                    <span
                                      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${pillClass}`}
                                    >
                                      {statusLabel}
                                    </span>
                                  </div>
                                  {d.submitted_line && (
                                    <div
                                      className={`rounded-md px-2 py-1 font-mono text-xs break-words min-w-0 max-w-full ${
                                        isSlate
                                          ? "bg-slate-950/70 text-slate-100"
                                          : "bg-white/90 text-slate-900 border border-slate-200/70"
                                      }`}
                                    >
                                      {d.submitted_line}
                                    </div>
                                  )}
                                  {d.feedback_sa_latex && (
                                    <div
                                      className={`text-xs sm:text-sm leading-relaxed break-words overflow-x-auto max-w-full min-w-0 ${
                                        isSlate
                                          ? "text-slate-200"
                                          : "text-slate-700"
                                      }`}
                                    >
                                      <RichMarkdownPrompt
                                        content={d.feedback_sa_latex}
                                        dark={isSlate}
                                      />
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      )}

                      {!isDuplicateLineFeedback && trimmedSummaryFeedback && (
                        <div
                          className={`leading-relaxed overflow-x-auto max-w-full ${
                            trapTriggered
                              ? "text-sm sm:text-base font-medium"
                              : "text-sm"
                          }`}
                        >
                          <RichMarkdownPrompt
                            content={submitResult.feedback_sa_latex}
                            dark={isSlate}
                          />
                        </div>
                      )}

                      {missingDegreeTriggered && !isSolutionRevealedAndLocked && (
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          <button
                            type="button"
                            data-testid="quick-insert-degree-btn"
                            aria-label="Append degree symbol to answer"
                            title="Append Degree Symbol (°) to Your Answer"
                            onClick={handleQuickInsertDegree}
                            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              isSlate
                                ? "border-indigo-400 bg-indigo-600 text-white hover:bg-indigo-500"
                                : "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-500"
                            }`}
                          >
                            Tap to Insert °
                          </button>
                          <span className="text-xs opacity-85">
                            Your previous answer is preserved above — add ° using this button or the Maths Symbols toolbar.
                          </span>
                        </div>
                      )}

                      {trapTriggered &&
                        !missingDegreeTriggered &&
                        !isSolutionRevealedAndLocked && (
                          <p className="text-xs opacity-80">
                            Your previous input is still above — review this feedback and
                            adjust your answer to retry.
                          </p>
                        )}

                      {submitResult.socratic_prompt &&
                        !isSolutionRevealedAndLocked && (
                          <div
                            className={`mt-1.5 rounded-lg border p-3 text-sm overflow-x-auto max-w-full ${
                              isSlate
                                ? "bg-slate-900/90 border-indigo-700 text-slate-100"
                                : "bg-white/85 border-indigo-200/80 text-slate-800"
                            }`}
                          >
                            <span
                              className={`block text-xs font-semibold tracking-wide mb-0.5 ${
                                isSlate ? "text-indigo-300" : "text-indigo-700"
                              }`}
                            >
                              Guided Step-by-Step Hint
                            </span>
                            <RichMarkdownPrompt
                              content={submitResult.socratic_prompt}
                              dark={isSlate}
                            />
                          </div>
                        )}

                      {workedSteps && workedSteps.length > 0 && (
                        <WorkedSolutionStepsCard
                          steps={workedSteps}
                          dark={isSlate}
                        />
                      )}

                      {/* Post-submission actions */}
                      {submitResult.evaluation_status === "CORRECT" &&
                        !submitResult.awaiting_self_check &&
                        (isNodeMasteredNow ? (
                          <div className="pt-1.5">
                            <button
                              ref={nextProblemBtnRef}
                              type="button"
                              onClick={() => {
                                onCompleteLesson?.(submitResult);
                                setShowMasterySummary(true);
                              }}
                              className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 transition cursor-pointer"
                            >
                              Complete Lesson &amp; View Summary &rarr;
                            </button>
                          </div>
                        ) : extraRepsMode ? (
                          <div className="pt-1.5 flex flex-wrap items-center gap-2">
                            <button
                              ref={nextProblemBtnRef}
                              type="button"
                              onClick={() => onKeepPracticing?.()}
                              className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
                            >
                              Next Extra Rep &rarr;
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowMasterySummary(true)}
                              className={`inline-flex items-center justify-center rounded-lg border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                                isSlate
                                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                              }`}
                            >
                              View Lesson Summary
                            </button>
                          </div>
                        ) : (
                          onProblemCompleted && (
                            <div className="pt-1.5">
                              <button
                                ref={nextProblemBtnRef}
                                type="button"
                                onClick={() => onProblemCompleted(submitResult)}
                                className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold text-white transition cursor-pointer ${
                                  isSlate
                                    ? "bg-indigo-600 hover:bg-indigo-500"
                                    : "bg-slate-900 hover:bg-slate-800"
                                }`}
                              >
                                {submitResult.counted_for_mastery
                                  ? "Continue to Next Question \u2192"
                                  : "Start Transfer Check Question \u2192"}
                              </button>
                            </div>
                          )
                        ))}

                      {isSolutionRevealedAndLocked && onProblemCompleted && (
                        <div
                          data-testid="solution-locked-action-bar"
                          className={`pt-2 flex flex-wrap items-center justify-between gap-2 border-t mt-2 ${
                            isSlate
                              ? "border-amber-700/60"
                              : "border-amber-200/80"
                          }`}
                        >
                          <span className="text-xs opacity-90">
                            This question is now locked so you can study the worked
                            solution, then practise a fresh twin question.
                          </span>
                          <button
                            ref={nextProblemBtnRef}
                            type="button"
                            onClick={() => onProblemCompleted(submitResult)}
                            className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-indigo-500 transition cursor-pointer"
                          >
                            Try a Similar Problem &rarr;
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </section>
            )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LessonPlayer;