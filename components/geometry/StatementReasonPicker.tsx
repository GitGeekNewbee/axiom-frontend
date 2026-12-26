"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  rawInputToPreviewLatex,
  SaLatexMath,
  type RetryWorkingPrompt,
  type StatementReasonRowPrompt,
  type StatementReasonSpec,
} from "../LessonPlayer";
import { sanitizeLatexForSaMath } from "../notebook/LessonMarkdownRenderer";

export interface StatementReasonRowValue {
  row_id: string;
  statement: string;
  reason: string;
}

export type StatementReasonValueMap = Record<
  string,
  { statement: string; reason: string }
>;

export interface RetryWorkingStepItem {
  row_id: string;
  label: string;
  kind: "setup" | "intermediate" | "final";
  statement: string;
  reason: string;
  statement_prefix_latex?: string;
  statement_placeholder?: string;
  require_equation: boolean;
  require_reason: boolean;
  unit_suffix?: string | null;
  removable?: boolean;
}

export interface StatementReasonPickerProps {
  spec: StatementReasonSpec;
  values: StatementReasonValueMap;
  onChange: (nextValues: StatementReasonValueMap) => void;
  retryPrompt?: RetryWorkingPrompt | null;
  retrySteps?: RetryWorkingStepItem[];
  onRetryStepsChange?: (nextSteps: RetryWorkingStepItem[]) => void;
  disabled?: boolean;
  dark?: boolean;
  firstInputRef?: React.RefObject<HTMLInputElement | null>;
}

const LATEX_COMMAND_RE =
  /\\(?:angle|hat|circ|parallel|triangle|perp|equiv|mid|therefore|frac|dfrac|sqrt|text|mathbb|cdot|times|div|neq|le|ge|pm)\b|[\^_]/;

const SIMPLE_ASSIGNMENT_RE =
  /^\s*(?:\\?(?:measured)?angle\s*[A-Za-z]{1,3}(?:_\{?[0-9]+\}?)?|∠\s*[A-Za-z]{1,3}(?:_\{?[0-9]+\}?)?|\\(?:wide)?hat\{[A-Za-z]\}(?:_\{?[0-9]+\}?)?|[A-Z]_[0-9]+|[A-Z]{2}|[a-zA-Z])\s*=\s*-?\d+(?:[.,]\d+)?\s*(?:°|\^?\\circ|cm|mm|m|km)?\s*$/i;

const MAX_RETRY_WORKING_STEPS = 6;

function isDegreeUnitSuffix(suffix?: string | null): boolean {
  return /^(?:°|deg|degree|degrees)$/i.test((suffix ?? "").trim());
}

function retryPromptExpectsDegrees(
  retryPrompt?: RetryWorkingPrompt | null,
  spec?: StatementReasonSpec | null
): boolean {
  const promptSteps = retryPrompt?.steps ?? [];
  if (promptSteps.some((s) => isDegreeUnitSuffix(s.unit_suffix))) {
    return true;
  }
  const promptHasExplicitUnit = promptSteps.some((s) =>
    Boolean((s.unit_suffix ?? "").trim())
  );
  if (promptHasExplicitUnit) {
    return false;
  }
  return Boolean(spec?.rows?.some((r) => isDegreeUnitSuffix(r.unit_suffix)));
}

function toSaMathContent(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (trimmed.includes("$")) {
    return sanitizeLatexForSaMath(trimmed);
  }
  if (LATEX_COMMAND_RE.test(trimmed)) {
    return sanitizeLatexForSaMath(`$${trimmed}$`);
  }
  return trimmed;
}

function normalizeForReasonMatch(raw: string): string {
  let s = raw.trim();
  if (s.startsWith("(") && s.endsWith(")")) {
    s = s.slice(1, -1).trim();
  }
  return s
    .replace(/\$/g, "")
    .replace(/(?:\\parallel|∥|\/\/)\s*\\text\{\s*gram\s*\}/gi, "∥gram")
    .replace(/(?:\\parallel|∥|\/\/)\s*gram\b/gi, "∥gram")
    .replace(/\bparallelogram\b/gi, "∥gram")
    .replace(/\\parallel|∥/g, "//")
    .replace(/\\angle|∠/g, "angle")
    .replace(/\\triangle|△|∆/g, "triangle")
    .replace(/\\perp|⊥/g, "perp")
    .replace(/\\equiv|≡/g, " equiv ")
    .replace(/\\mid\s*\\mid\s*\\mid|∣\s*∣\s*∣|\|\s*\|\s*\|/g, " similar ")
    .replace(/\\dfrac\b/g, "\\frac")
    .replace(/\\text\{([^}]*)\}/g, "$1")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function cleanAutoFillStatement(raw: string): string {
  return raw
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/(\d)\.(?=\d)/g, "$1,")
    .trim();
}

export function getFixedStatementValue(row: StatementReasonRowPrompt): string {
  return (
    row.statement_prefix_latex ||
    row.statement_placeholder ||
    row.statement_options?.[0] ||
    ""
  ).trim();
}

export function buildInitialStatementReasonValues(
  spec?: StatementReasonSpec | null
): StatementReasonValueMap {
  const map: StatementReasonValueMap = {};
  if (!spec?.rows) return map;
  for (const row of spec.rows) {
    map[row.row_id] = {
      statement:
        row.statement_input_type === "fixed_statement"
          ? getFixedStatementValue(row)
          : "",
      reason: "",
    };
  }
  return map;
}

export function serializeStatementReasonValues(
  spec: StatementReasonSpec | null | undefined,
  values: StatementReasonValueMap
): string {
  if (!spec || !spec.rows || spec.rows.length === 0) {
    return "";
  }
  const payload: StatementReasonRowValue[] = [];
  for (const row of spec.rows) {
    const entry = values[row.row_id];
    const isFixed = row.statement_input_type === "fixed_statement";
    const statement = isFixed
      ? (entry?.statement || getFixedStatementValue(row)).trim()
      : (entry?.statement || "").trim();
    const reason = (entry?.reason || "").trim();
    const requiresReason = row.require_reason !== false;

    if (!statement) return "";
    if (requiresReason && !reason) return "";

    payload.push({
      row_id: row.row_id,
      statement,
      reason,
    });
  }
  return JSON.stringify(payload);
}

export function buildFallbackRetryWorkingPrompt(
  spec?: StatementReasonSpec | null
): RetryWorkingPrompt {
  const lastRow =
    spec?.rows && spec.rows.length > 0
      ? spec.rows[spec.rows.length - 1]
      : undefined;
  return {
    mode: "retry_guided_working",
    steps: [
      {
        row_id: "s1",
        step_index: 1,
        label: "Geometric Equation & Reason",
        statement_prefix_latex: "",
        statement_placeholder: "Write geometric equation (e.g. 2x + 20° = 60°)",
        require_equation: true,
        require_reason: true,
        unit_suffix: null,
      },
      {
        row_id: "s2",
        step_index: 2,
        label: "Algebraic Solving Step",
        statement_prefix_latex: "",
        statement_placeholder: "Write solving step (e.g. 2x = 40°)",
        require_equation: true,
        require_reason: false,
        unit_suffix: null,
      },
      {
        row_id: "s3",
        step_index: 3,
        label: "Final Answer",
        statement_prefix_latex: lastRow?.statement_prefix_latex ?? "",
        statement_placeholder:
          lastRow?.statement_placeholder || "Write final answer (e.g. x = 20°)",
        require_equation: false,
        require_reason: false,
        unit_suffix: lastRow?.unit_suffix ?? null,
      },
    ],
    reason_bank: spec?.reason_bank ?? [],
  };
}

export function buildInitialRetryWorkingSteps(
  prompt: RetryWorkingPrompt,
  carryOver?: StatementReasonValueMap,
  attempt1Spec?: StatementReasonSpec | null,
  fallbackMathInput?: string
): RetryWorkingStepItem[] {
  const rawSteps = prompt.steps ?? [];
  const firstStepPrompt = rawSteps[0];
  const reasonBank =
    prompt.reason_bank && prompt.reason_bank.length > 0
      ? prompt.reason_bank
      : attempt1Spec?.reason_bank ?? [];

  const firstAttemptRow = attempt1Spec?.rows?.[0];
  const firstCarry = firstAttemptRow
    ? carryOver?.[firstAttemptRow.row_id]
    : undefined;
  const carriedStatement = (
    firstCarry?.statement ||
    fallbackMathInput ||
    ""
  ).trim();
  const carriedReason = firstCarry?.reason
    ? matchReasonFromBank(firstCarry.reason, reasonBank)
    : "";

  const isCarriedSetupEquation =
    carriedStatement.includes("=") &&
    !SIMPLE_ASSIGNMENT_RE.test(carriedStatement);

  const requireReason =
    (firstStepPrompt?.require_reason ?? true) && reasonBank.length > 0;
  const requireEquation = firstStepPrompt?.require_equation ?? true;

  return [
    {
      row_id: firstStepPrompt?.row_id || "s1",
      label: firstStepPrompt?.label || "Geometric Equation & Reason",
      kind: "setup",
      statement: isCarriedSetupEquation ? carriedStatement : "",
      reason: requireReason ? carriedReason : "",
      statement_prefix_latex: firstStepPrompt?.statement_prefix_latex || "",
      statement_placeholder:
        firstStepPrompt?.statement_placeholder ||
        "Write geometric equation (e.g. 2x + 20° = 60°)",
      require_equation: requireEquation,
      require_reason: requireReason,
      unit_suffix: firstStepPrompt?.unit_suffix ?? null,
      removable: false,
    },
  ];
}

export function serializeRetryWorkingSteps(
  steps: RetryWorkingStepItem[]
): string {
  if (!steps || steps.length === 0) {
    return "";
  }

  const first = steps[0];
  const firstStmt = first.statement.trim();
  const firstReason = first.reason.trim();
  if (!firstStmt) return "";
  if (first.require_reason && !firstReason) return "";

  const payload: StatementReasonRowValue[] = [
    {
      row_id:
        first.row_id && !first.row_id.startsWith("s_extra_")
          ? first.row_id
          : "s1",
      statement: firstStmt,
      reason: firstReason,
    },
  ];

  for (let i = 1; i < steps.length; i++) {
    const step = steps[i];
    const stmt = step.statement.trim();
    const rsn = step.reason.trim();
    // Filter out completely blank added steps
    if (!stmt && !rsn) continue;
    if (!stmt) return "";
    if (step.require_reason && !rsn) return "";
    payload.push({
      row_id: `s${payload.length + 1}`,
      statement: stmt,
      reason: rsn,
    });
  }

  return JSON.stringify(payload);
}

export function matchReasonFromBank(
  candidate: string,
  reasonBank: string[]
): string {
  const trimmed = candidate.trim();
  if (!trimmed) return "";

  const exact = reasonBank.find((r) => r.trim() === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const caseInsensitive = reasonBank.find(
    (r) => r.trim().toLowerCase() === lower
  );
  if (caseInsensitive) return caseInsensitive;

  const normalized = normalizeForReasonMatch(trimmed);
  const normalizedMatch = reasonBank.find(
    (r) => normalizeForReasonMatch(r) === normalized
  );
  if (normalizedMatch) return normalizedMatch;

  return trimmed;
}

function matchStatementOption(
  candidate: string,
  options?: string[] | null
): string {
  const trimmed = candidate.trim();
  if (!trimmed || !options || options.length === 0) {
    return cleanAutoFillStatement(trimmed);
  }
  const exact = options.find((opt) => opt.trim() === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  const ci = options.find((opt) => opt.trim().toLowerCase() === lower);
  if (ci) return ci;

  const norm = normalizeForReasonMatch(trimmed);
  const nm = options.find((opt) => normalizeForReasonMatch(opt) === norm);
  if (nm) return nm;

  return cleanAutoFillStatement(trimmed);
}

function splitStatementReasonPipe(raw: string): [string, string] | null {
  const spacedIdx = raw.lastIndexOf(" | ");
  if (spacedIdx >= 0) {
    return [raw.slice(0, spacedIdx).trim(), raw.slice(spacedIdx + 3).trim()];
  }
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "|" && raw[i - 1] !== "|" && raw[i + 1] !== "|") {
      return [raw.slice(0, i).trim(), raw.slice(i + 1).trim()];
    }
  }
  return null;
}

export function parseCanonicalStatementReasonAnswer(
  spec: StatementReasonSpec,
  data: {
    raw_input?: string | null;
    canonical_answers?: string[] | null;
    expected_reason_code?: string | null;
  }
): { values: StatementReasonValueMap; display: string } {
  const next = buildInitialStatementReasonValues(spec);
  const reasonBank = spec.reason_bank || [];
  const rows = spec.rows || [];
  if (rows.length === 0) {
    return { values: next, display: "" };
  }

  const candidates = [
    data.raw_input ?? "",
    ...(data.canonical_answers ?? []),
  ]
    .map((c) => (c ?? "").trim())
    .filter(Boolean);

  // 1. Try JSON row array format: [{ row_id, statement, reason }, ...]
  let populatedFromJson = false;
  for (const candidate of candidates) {
    if (!candidate.startsWith("[") && !candidate.startsWith("{")) continue;
    try {
      const parsed: unknown = JSON.parse(candidate);
      const parsedRows = Array.isArray(parsed)
        ? parsed
        : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { rows?: unknown }).rows)
        ? (parsed as { rows: unknown[] }).rows
        : null;

      if (parsedRows && parsedRows.length > 0) {
        parsedRows.forEach((item, idx) => {
          if (!item || typeof item !== "object") return;
          const rec = item as {
            row_id?: string;
            statement?: string;
            reason?: string;
          };
          const targetRow =
            (rec.row_id
              ? rows.find((r) => r.row_id === rec.row_id)
              : undefined) ?? rows[idx];
          if (!targetRow) return;

          const stmtRaw =
            typeof rec.statement === "string" ? rec.statement : "";
          const rsnRaw = typeof rec.reason === "string" ? rec.reason : "";

          next[targetRow.row_id] = {
            statement:
              targetRow.statement_input_type === "fixed_statement"
                ? getFixedStatementValue(targetRow)
                : targetRow.statement_input_type === "select_statement"
                ? matchStatementOption(stmtRaw, targetRow.statement_options)
                : cleanAutoFillStatement(stmtRaw),
            reason:
              targetRow.require_reason === false
                ? ""
                : matchReasonFromBank(rsnRaw, reasonBank),
          };
        });
        populatedFromJson = true;
        break;
      }
    } catch {
      // Fall through to pipe format
    }
  }

  // 2. Try "value | reason" format (single-row or per-row canonical_answers)
  if (!populatedFromJson) {
    const pipedCanonicalAnswers = (data.canonical_answers ?? []).filter(
      (c) => splitStatementReasonPipe(c) !== null
    );
    if (rows.length > 1 && pipedCanonicalAnswers.length >= rows.length) {
      rows.forEach((row, idx) => {
        const raw = pipedCanonicalAnswers[idx] ?? "";
        const split = splitStatementReasonPipe(raw);
        const stmtPart = split ? split[0] : raw;
        const rsnPart = split ? split[1] : "";
        next[row.row_id] = {
          statement:
            row.statement_input_type === "fixed_statement"
              ? getFixedStatementValue(row)
              : row.statement_input_type === "select_statement"
              ? matchStatementOption(stmtPart, row.statement_options)
              : cleanAutoFillStatement(stmtPart),
          reason:
            row.require_reason === false
              ? ""
              : matchReasonFromBank(rsnPart, reasonBank),
        };
      });
    } else {
      const pipeCandidate = candidates.find(
        (c) => splitStatementReasonPipe(c) !== null
      );
      const targetRow = rows[0];
      const split = pipeCandidate
        ? splitStatementReasonPipe(pipeCandidate)
        : null;
      if (split) {
        const [stmtPart, rsnPart] = split;
        next[targetRow.row_id] = {
          statement:
            targetRow.statement_input_type === "fixed_statement"
              ? getFixedStatementValue(targetRow)
              : targetRow.statement_input_type === "select_statement"
              ? matchStatementOption(stmtPart, targetRow.statement_options)
              : cleanAutoFillStatement(stmtPart),
          reason:
            targetRow.require_reason === false
              ? ""
              : matchReasonFromBank(
                  rsnPart || data.expected_reason_code || "",
                  reasonBank
                ),
        };
      } else {
        const fallbackStmt = candidates[0] ?? "";
        next[targetRow.row_id] = {
          statement:
            targetRow.statement_input_type === "fixed_statement"
              ? getFixedStatementValue(targetRow)
              : targetRow.statement_input_type === "select_statement"
              ? matchStatementOption(fallbackStmt, targetRow.statement_options)
              : cleanAutoFillStatement(fallbackStmt),
          reason:
            targetRow.require_reason === false
              ? ""
              : matchReasonFromBank(
                  data.expected_reason_code ?? "",
                  reasonBank
                ),
        };
      }
    }
  }

  const display = rows
    .map((row) => {
      const entry = next[row.row_id];
      if (!entry) return "";
      return entry.reason
        ? `${entry.statement} (${entry.reason})`
        : entry.statement;
    })
    .filter(Boolean)
    .join("; ");

  return { values: next, display };
}

function formatBracketedReason(reason: string): string {
  const trimmed = reason.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
    return trimmed;
  }
  return `(${trimmed})`;
}

/**
 * Render the live KaTeX preview for a geometry statement without ever locking
 * or auto-appending `°` to a single trailing term. Every `°` the learner types
 * or inserts anywhere in an expression or equation (e.g. `2x + 20° = 60°`,
 * `3(2x + 20°) = 180°`, `x + 48° + 66° = 180°`, `x = 20°`) is converted cleanly
 * to `^\circ` for KaTeX while the raw `°` string is preserved verbatim on submit.
 */
function renderStatementPreviewContent(
  opts: {
    statement_input_type?: "math_input" | "fixed_statement" | "select_statement";
    statement_prefix_latex?: string;
    unit_suffix?: string | null;
    fixedFallback?: string;
  },
  rawStatement: string
): React.ReactNode {
  const inputType = opts.statement_input_type ?? "math_input";
  const prefix = (opts.statement_prefix_latex ?? "").trim();
  const suffix = (opts.unit_suffix ?? "").trim();
  const isDegreeSuffix = isDegreeUnitSuffix(suffix);
  const stmt = rawStatement.trim();

  if (inputType === "fixed_statement") {
    const fixedText = stmt || opts.fixedFallback || "";
    return <SaLatexMath content={toSaMathContent(fixedText)} />;
  }

  const prefixHasEquals = /=/.test(prefix);
  const stmtHasEquals = /=/.test(stmt);
  const showPrefix = Boolean(prefix) && !(prefixHasEquals && stmtHasEquals);

  // Never fake-append a trailing `°` when the learner has not typed `°`.
  // Non-degree length suffixes (e.g. cm, mm, m) may still display when omitted.
  const showNonDegreeSuffix =
    Boolean(stmt) &&
    Boolean(suffix) &&
    !isDegreeSuffix &&
    !stmt.toLowerCase().endsWith(suffix.toLowerCase());

  let stmtNode: React.ReactNode;
  if (!stmt) {
    stmtNode = <span className="opacity-45 font-mono">___</span>;
  } else if (inputType === "select_statement") {
    stmtNode = <SaLatexMath content={toSaMathContent(stmt)} />;
  } else {
    const isPlainWords =
      !/[0-9=<>+\-*/^_\\{}()[\]|!°]/.test(stmt) &&
      /^[A-Za-z\s,.;:'-]+$/.test(stmt);
    if (isPlainWords) {
      stmtNode = <span>{stmt}</span>;
    } else if (stmt.includes("$")) {
      stmtNode = <SaLatexMath content={sanitizeLatexForSaMath(stmt)} />;
    } else {
      const previewLatex = rawInputToPreviewLatex(stmt);
      stmtNode = previewLatex ? (
        <SaLatexMath content={`$${previewLatex}$`} />
      ) : (
        <span>{stmt}</span>
      );
    }
  }

  return (
    <span className="inline-flex flex-wrap items-baseline gap-1">
      {showPrefix && <SaLatexMath content={toSaMathContent(prefix)} />}
      {stmtNode}
      {showNonDegreeSuffix && <span>{suffix}</span>}
    </span>
  );
}

interface GeometryToolbarButton {
  label: string;
  ariaLabel: string;
  title: string;
  snippet: string;
  offset: number;
  highlight?: boolean;
}

const GEOMETRY_TOOLBAR_BUTTONS: GeometryToolbarButton[] = [
  {
    label: "°",
    ariaLabel: "Insert degree symbol",
    title: "Insert Degree Symbol (°)",
    snippet: "°",
    offset: 1,
    highlight: true,
  },
  {
    label: "=",
    ariaLabel: "Insert equals sign",
    title: "Insert Equals Sign (=)",
    snippet: " = ",
    offset: 3,
  },
  {
    label: "+",
    ariaLabel: "Insert plus sign",
    title: "Insert Plus Sign (+)",
    snippet: " + ",
    offset: 3,
  },
  {
    label: "−",
    ariaLabel: "Insert minus sign",
    title: "Insert Minus Sign (-)",
    snippet: " - ",
    offset: 3,
  },
  {
    label: "( )",
    ariaLabel: "Insert brackets",
    title: "Insert Brackets ( )",
    snippet: "()",
    offset: 1,
  },
  {
    label: "/",
    ariaLabel: "Insert fraction",
    title: "Insert Fraction (/)",
    snippet: "/",
    offset: 1,
  },
];

interface GeometryMathsToolbarProps {
  disabled: boolean;
  dark: boolean;
  onInsert: (snippet: string, offset: number) => void;
}

const GeometryMathsToolbar: React.FC<GeometryMathsToolbarProps> = ({
  disabled,
  dark,
  onInsert,
}) => (
  <div
    data-testid="geometry-maths-toolbar"
    className="flex flex-wrap items-center gap-1.5 w-full max-w-full min-w-0"
  >
    <span
      className={`text-[11px] font-medium mr-0.5 ${
        dark ? "text-slate-400" : "text-slate-500"
      }`}
    >
      Maths Symbols:
    </span>
    {GEOMETRY_TOOLBAR_BUTTONS.map((btn) => (
      <button
        key={btn.ariaLabel}
        type="button"
        disabled={disabled}
        aria-label={btn.ariaLabel}
        title={btn.title}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => onInsert(btn.snippet, btn.offset)}
        className={`inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border px-2 text-xs font-semibold shadow-2xs transition disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer ${
          btn.highlight
            ? dark
              ? "border-indigo-500/80 bg-indigo-950/75 text-indigo-100 hover:border-indigo-400 hover:bg-indigo-900/75 text-sm font-bold"
              : "border-indigo-300 bg-indigo-50/90 text-indigo-900 hover:border-indigo-400 hover:bg-indigo-100 text-sm font-bold"
            : dark
            ? "border-slate-700 bg-slate-800 text-slate-100 hover:border-indigo-400 hover:bg-indigo-950/60 hover:text-indigo-200"
            : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60 hover:text-indigo-900"
        }`}
      >
        {btn.label}
      </button>
    ))}
  </div>
);

interface RowGroup {
  partNumber: number | null;
  rows: StatementReasonRowPrompt[];
}

interface ProofHeaderLineProps {
  latex: string;
  dark: boolean;
  testId: string;
}

const ProofHeaderLine: React.FC<ProofHeaderLineProps> = ({
  latex,
  dark,
  testId,
}) => (
  <div
    data-testid={testId}
    className={`rounded-xl border px-3.5 py-2.5 text-sm sm:text-base font-semibold leading-relaxed w-full max-w-full min-w-0 break-words overflow-x-auto ${
      dark
        ? "border-indigo-700/70 bg-indigo-950/40 text-indigo-100"
        : "border-indigo-200/90 bg-white text-slate-900"
    }`}
  >
    <SaLatexMath content={toSaMathContent(latex)} />
  </div>
);

export const StatementReasonPicker: React.FC<StatementReasonPickerProps> = ({
  spec,
  values,
  onChange,
  retryPrompt = null,
  retrySteps,
  onRetryStepsChange,
  disabled = false,
  dark = false,
  firstInputRef,
}) => {
  const [reasonFilters, setReasonFilters] = useState<Record<string, string>>(
    {}
  );
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const extraStepCounterRef = useRef<number>(1);

  const isRetryMode = Boolean(
    retryPrompt && retrySteps && retrySteps.length >= 1 && onRetryStepsChange
  );

  const proofHeaderLatex =
    spec.mode === "two_part_proof"
      ? (spec.proof_header_latex ?? "").trim()
      : "";

  const groups: RowGroup[] = useMemo(() => {
    const rows = spec.rows ?? [];
    const distinctParts = new Set(
      rows
        .map((r) => r.part)
        .filter((p): p is number => typeof p === "number" && Number.isFinite(p))
    );
    const shouldGroupByPart =
      distinctParts.size > 1 || spec.mode === "two_part_proof";

    if (!shouldGroupByPart) {
      return [{ partNumber: null, rows }];
    }

    const grouped: RowGroup[] = [];
    for (const row of rows) {
      const partNum =
        typeof row.part === "number" && Number.isFinite(row.part)
          ? row.part
          : 1;
      const existing = grouped.find((g) => g.partNumber === partNum);
      if (existing) {
        existing.rows.push(row);
      } else {
        grouped.push({ partNumber: partNum, rows: [row] });
      }
    }
    return grouped;
  }, [spec.rows, spec.mode]);

  const reasonBank = useMemo(() => {
    if (
      isRetryMode &&
      retryPrompt?.reason_bank &&
      retryPrompt.reason_bank.length > 0
    ) {
      return retryPrompt.reason_bank;
    }
    return spec.reason_bank ?? [];
  }, [isRetryMode, retryPrompt, spec.reason_bank]);

  const showReasonFilter = reasonBank.length > 6;
  const totalRows = spec.rows?.length ?? 0;

  const editableAttempt1RowIds = useMemo(
    () =>
      (spec.rows ?? [])
        .filter((r) => (r.statement_input_type ?? "math_input") === "math_input")
        .map((r) => r.row_id),
    [spec.rows]
  );

  const insertSnippetIntoRow = (
    targetRowId: string,
    currentVal: string,
    applyValue: (nextVal: string) => void,
    snippet: string,
    offset: number
  ) => {
    const el = inputRefs.current[targetRowId] ?? null;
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
    } else {
      nextValue =
        currentVal.slice(0, start) + snippet + currentVal.slice(end);
      nextCursorPos = start + offset;
    }

    applyValue(nextValue);
    setActiveRowId(targetRowId);
    if (
      el &&
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(pointer: fine)").matches
    ) {
      setTimeout(() => {
        el.focus();
        el.setSelectionRange(nextCursorPos, nextCursorPos);
      }, 0);
    }
  };

  const updateRow = (
    rowId: string,
    patch: Partial<{ statement: string; reason: string }>
  ) => {
    const existing = values[rowId] ?? { statement: "", reason: "" };
    onChange({
      ...values,
      [rowId]: {
        statement: patch.statement ?? existing.statement,
        reason: patch.reason ?? existing.reason,
      },
    });
  };

  // =========================================================================
  // RETRY PROGRESSIVE GUIDED-WORKING MODE (Stacked, 360 px mobile-safe)
  // =========================================================================
  if (isRetryMode && retrySteps && onRetryStepsChange) {
    const expectsDegrees = retryPromptExpectsDegrees(retryPrompt, spec);
    const isSingleStepRetry = (retryPrompt?.steps?.length ?? 0) === 1;
    const canAddMoreSteps =
      !isSingleStepRetry && retrySteps.length < MAX_RETRY_WORKING_STEPS;

    const updateRetryStep = (
      rowId: string,
      patch: Partial<Pick<RetryWorkingStepItem, "statement" | "reason">>
    ) => {
      onRetryStepsChange(
        retrySteps.map((step) =>
          step.row_id === rowId ? { ...step, ...patch } : step
        )
      );
    };

    const handleAddWorkingStep = () => {
      if (disabled || !canAddMoreSteps) return;
      const nextIndex = retrySteps.length;
      const templateStep = retryPrompt?.steps?.[nextIndex];
      const newId = `s_extra_${extraStepCounterRef.current++}`;
      const newStep: RetryWorkingStepItem = {
        row_id: newId,
        label: "Working Line",
        kind: "intermediate",
        statement: "",
        reason: "",
        statement_prefix_latex: "",
        statement_placeholder: expectsDegrees
          ? "Write your next step or final answer (e.g. 2x = 40° or x = 20°)"
          : "Write your next step or final answer (e.g. 2x = 40 or x = 20)",
        require_equation: false,
        require_reason: Boolean(
          templateStep?.require_reason && reasonBank.length > 0
        ),
        unit_suffix: null,
        removable: true,
      };
      const next = [...retrySteps, newStep];
      onRetryStepsChange(next);
      setActiveRowId(newId);
      if (
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(pointer: fine)").matches
      ) {
        setTimeout(() => {
          inputRefs.current[newId]?.focus();
        }, 20);
      }
    };

    const handleRemoveWorkingStep = (rowId: string) => {
      if (disabled) return;
      if (retrySteps[0]?.row_id === rowId) return;
      const removedIdx = retrySteps.findIndex((s) => s.row_id === rowId);
      const next = retrySteps.filter((s) => s.row_id !== rowId);
      if (next.length < 1) return;
      onRetryStepsChange(next);
      if (activeRowId === rowId) {
        const fallbackIdx = Math.max(0, removedIdx - 1);
        setActiveRowId(next[fallbackIdx]?.row_id ?? next[0].row_id);
      }
    };

    const handleRetryToolbarInsert = (snippet: string, offset: number) => {
      const focusedStep =
        typeof document !== "undefined"
          ? retrySteps.find(
              (s) => inputRefs.current[s.row_id] === document.activeElement
            )
          : undefined;
      const targetStep =
        focusedStep ??
        retrySteps.find((s) => s.row_id === activeRowId) ??
        retrySteps[0];
      if (!targetStep) return;
      insertSnippetIntoRow(
        targetStep.row_id,
        targetStep.statement,
        (nextVal) => updateRetryStep(targetStep.row_id, { statement: nextVal }),
        snippet,
        offset
      );
    };

    return (
      <div
        className="space-y-3.5 w-full max-w-full min-w-0"
        data-testid="widget-retry-guided-working"
      >
        <div
          className={`rounded-xl border px-3 py-2.5 space-y-1.5 w-full max-w-full min-w-0 ${
            dark
              ? "border-indigo-700/70 bg-indigo-950/45 text-indigo-100"
              : "border-indigo-200 bg-indigo-50/70 text-indigo-950"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-1.5 min-w-0">
            <h3 className="text-sm font-bold leading-snug">
              Show Your Working
            </h3>
            {expectsDegrees && (
              <span
                data-testid="retry-degree-helper-badge"
                className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold max-w-full whitespace-normal ${
                  dark
                    ? "border-indigo-600/80 bg-indigo-950/75 text-indigo-200"
                    : "border-indigo-200 bg-white/90 text-indigo-800"
                }`}
              >
                Include ° on your final angle
              </span>
            )}
          </div>
          <p
            className={`text-xs leading-relaxed ${
              dark ? "text-slate-300" : "text-slate-700"
            }`}
          >
            {isSingleStepRetry
              ? "Let me see your full equation and SA CAPS reason on one line."
              : "Let me see how you worked out each step. Show each line of your working out. Click + Add a Step to show me the next line."}
          </p>
        </div>

        <GeometryMathsToolbar
          disabled={disabled}
          dark={dark}
          onInsert={handleRetryToolbarInsert}
        />

        <div className="space-y-3 w-full max-w-full min-w-0">
          {proofHeaderLatex && (
            <ProofHeaderLine
              latex={proofHeaderLatex}
              dark={dark}
              testId="retry-statement-reason-proof-header"
            />
          )}

          {retrySteps.map((step, idx) => {
            const isFirst = idx === 0;
            const stepNumber = idx + 1;
            const inputId = `sr-retry-step-${step.row_id}`;
            const isDegreeTarget = isDegreeUnitSuffix(step.unit_suffix);
            const filterQuery = reasonFilters[step.row_id] ?? "";
            const filteredReasons = filterQuery.trim()
              ? reasonBank.filter((r) =>
                  r.toLowerCase().includes(filterQuery.trim().toLowerCase())
                )
              : reasonBank;

            return (
              <div
                key={step.row_id}
                data-testid={`retry-working-step-${step.row_id}`}
                data-step-index={stepNumber}
                className={`rounded-xl border p-3 sm:p-3.5 space-y-3 w-full max-w-full min-w-0 ${
                  isFirst
                    ? dark
                      ? "border-indigo-600/70 bg-slate-800/75"
                      : "border-indigo-200 bg-slate-50/85"
                    : dark
                    ? "border-slate-700 bg-slate-800/60"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                        isFirst
                          ? dark
                            ? "bg-indigo-950 text-indigo-200 border border-indigo-700/80"
                            : "bg-indigo-100 text-indigo-900"
                          : dark
                          ? "bg-slate-900 text-slate-200 border border-slate-600"
                          : "bg-slate-200/80 text-slate-800"
                      }`}
                    >
                      Step {stepNumber}
                    </span>
                    <label
                      htmlFor={inputId}
                      className={`text-xs font-semibold ${
                        dark ? "text-slate-200" : "text-slate-800"
                      }`}
                    >
                      {step.label}
                    </label>
                  </div>

                  {!isFirst && step.removable && !disabled && (
                    <button
                      type="button"
                      data-testid={`retry-remove-step-${stepNumber}`}
                      onClick={() => handleRemoveWorkingStep(step.row_id)}
                      aria-label={`Remove Step ${stepNumber}`}
                      className={`text-[11px] font-medium underline underline-offset-2 cursor-pointer ${
                        dark
                          ? "text-slate-400 hover:text-rose-300"
                          : "text-slate-500 hover:text-rose-700"
                      }`}
                    >
                      Remove
                    </button>
                  )}
                </div>

                {/* Step Statement Input */}
                <div className="flex flex-wrap items-center gap-2 min-w-0 w-full">
                  {step.statement_prefix_latex && (
                    <span
                      className={`shrink-0 text-sm sm:text-base font-semibold ${
                        dark ? "text-slate-100" : "text-slate-900"
                      }`}
                    >
                      <SaLatexMath
                        content={toSaMathContent(step.statement_prefix_latex)}
                      />
                    </span>
                  )}
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    <input
                      ref={(el) => {
                        inputRefs.current[step.row_id] = el;
                        if (isFirst && firstInputRef) {
                          firstInputRef.current = el;
                        }
                      }}
                      id={inputId}
                      type="text"
                      value={step.statement}
                      onFocus={() => setActiveRowId(step.row_id)}
                      onChange={(e) =>
                        updateRetryStep(step.row_id, {
                          statement: e.target.value,
                        })
                      }
                      disabled={disabled}
                      placeholder={step.statement_placeholder}
                      autoComplete="off"
                      spellCheck={false}
                      className={`min-w-0 w-full flex-1 rounded-xl border px-3 py-2.5 font-mono text-base placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                        dark
                          ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/25 disabled:bg-slate-800 disabled:text-slate-400"
                          : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                      }`}
                    />
                    {step.unit_suffix && !isDegreeTarget && (
                      <span
                        aria-hidden="true"
                        className={`shrink-0 text-sm font-semibold select-none ${
                          dark ? "text-slate-200" : "text-slate-700"
                        }`}
                      >
                        {step.unit_suffix}
                      </span>
                    )}
                  </div>
                </div>

                {/* SA CAPS Geometric Reason Picker (Step 1 or reason-required steps) */}
                {step.require_reason && (
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          dark ? "text-slate-300" : "text-slate-700"
                        }`}
                      >
                        Geometric Reason
                      </span>
                      {step.reason && !disabled && (
                        <button
                          type="button"
                          onClick={() =>
                            updateRetryStep(step.row_id, { reason: "" })
                          }
                          className={`text-[11px] font-medium underline underline-offset-2 cursor-pointer ${
                            dark
                              ? "text-slate-400 hover:text-slate-200"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          Clear Reason
                        </button>
                      )}
                    </div>

                    {showReasonFilter && (
                      <input
                        type="text"
                        value={filterQuery}
                        onChange={(e) =>
                          setReasonFilters((prev) => ({
                            ...prev,
                            [step.row_id]: e.target.value,
                          }))
                        }
                        disabled={disabled}
                        placeholder="Filter reasons (e.g. alt, corr, co-int)..."
                        aria-label="Filter geometric reasons"
                        className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-hidden focus:ring-2 ${
                          dark
                            ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20"
                            : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15"
                        }`}
                      />
                    )}

                    <div
                      role="group"
                      aria-label="Geometric reason bank"
                      className="flex flex-wrap gap-2 min-w-0 w-full"
                    >
                      {filteredReasons.map((reason) => {
                        const isSelected = step.reason === reason;
                        return (
                          <button
                            key={reason}
                            type="button"
                            disabled={disabled}
                            aria-pressed={isSelected}
                            onClick={() =>
                              updateRetryStep(step.row_id, {
                                reason: isSelected ? "" : reason,
                              })
                            }
                            className={`min-h-[40px] max-w-full rounded-xl border px-3 py-2 text-left text-xs sm:text-sm font-medium leading-snug whitespace-normal break-words transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                              isSelected
                                ? dark
                                  ? "border-indigo-400 bg-indigo-600/35 text-white ring-2 ring-indigo-400/50"
                                  : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300/80"
                                : dark
                                ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                                : "border-slate-300 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                            }`}
                          >
                            <SaLatexMath content={toSaMathContent(reason)} />
                          </button>
                        );
                      })}
                      {filteredReasons.length === 0 && (
                        <p className="text-xs italic text-slate-400">
                          No matching reasons found.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Live KaTeX Preview (Same-Line [Statement] (Reason) for Step 1) */}
                <div
                  data-testid={`retry-step-preview-${step.row_id}`}
                  className={`rounded-lg border px-3 py-2 space-y-0.5 max-w-full min-w-0 overflow-x-auto ${
                    dark
                      ? "border-slate-700/80 bg-slate-900/90 text-slate-100"
                      : "border-indigo-100 bg-white text-slate-900"
                  }`}
                >
                  <span
                    className={`block text-[11px] font-semibold ${
                      dark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    {step.require_reason ? "Same-Line Preview" : "Live Preview"}
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm sm:text-base font-medium leading-relaxed break-words">
                    <span
                      className={dark ? "text-indigo-200" : "text-indigo-950"}
                    >
                      {renderStatementPreviewContent(
                        {
                          statement_input_type: "math_input",
                          statement_prefix_latex: step.statement_prefix_latex,
                          unit_suffix: step.unit_suffix,
                        },
                        step.statement
                      )}
                    </span>
                    {step.require_reason && (
                      <span
                        className={
                          step.reason
                            ? dark
                              ? "text-slate-300 text-xs sm:text-sm"
                              : "text-slate-700 text-xs sm:text-sm"
                            : "text-xs italic text-slate-400"
                        }
                      >
                        {step.reason ? (
                          <SaLatexMath
                            content={toSaMathContent(
                              formatBracketedReason(step.reason)
                            )}
                          />
                        ) : (
                          "(Select geometric reason)"
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Proof-Level Same-Line Preview on Retry when proof_header_latex is present */}
          {proofHeaderLatex && retrySteps.length > 0 && (
            <div
              data-testid="retry-statement-reason-proof-preview"
              className={`rounded-xl border px-3.5 py-3 space-y-2 w-full max-w-full min-w-0 break-words overflow-x-auto ${
                dark
                  ? "border-slate-700/80 bg-slate-900/90 text-slate-100"
                  : "border-indigo-100 bg-white text-slate-900"
              }`}
            >
              <span
                className={`block text-[11px] font-semibold ${
                  dark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Same-Line Preview
              </span>
              <div className="space-y-1.5 text-sm sm:text-base font-medium leading-relaxed w-full max-w-full min-w-0 break-words">
                <div
                  data-testid="retry-statement-reason-proof-preview-header"
                  className={`font-semibold w-full max-w-full min-w-0 break-words ${
                    dark ? "text-indigo-100" : "text-slate-900"
                  }`}
                >
                  <SaLatexMath content={toSaMathContent(proofHeaderLatex)} />
                </div>
                {retrySteps.map((step, idx) => (
                  <div
                    key={`retry-proof-preview-${step.row_id}`}
                    className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 w-full max-w-full min-w-0 break-words"
                  >
                    <span
                      className={`shrink-0 font-semibold ${
                        dark ? "text-indigo-300" : "text-indigo-700"
                      }`}
                    >
                      {idx + 1}.
                    </span>
                    <span
                      className={dark ? "text-indigo-200" : "text-indigo-950"}
                    >
                      {renderStatementPreviewContent(
                        {
                          statement_input_type: "math_input",
                          statement_prefix_latex: step.statement_prefix_latex,
                          unit_suffix: step.unit_suffix,
                        },
                        step.statement
                      )}
                    </span>
                    {step.require_reason && (
                      <span
                        className={
                          step.reason
                            ? dark
                              ? "text-slate-300 text-xs sm:text-sm"
                              : "text-slate-700 text-xs sm:text-sm"
                            : "text-xs italic text-slate-400"
                        }
                      >
                        {step.reason ? (
                          <SaLatexMath
                            content={toSaMathContent(
                              formatBracketedReason(step.reason)
                            )}
                          />
                        ) : (
                          "(Select geometric reason)"
                        )}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Progressive "+ Add a Step" Button directly below the last visible step card */}
          {!disabled && !isSingleStepRetry && (
            <div className="flex flex-wrap items-center justify-between gap-2 min-w-0 w-full">
              {canAddMoreSteps ? (
                <button
                  type="button"
                  data-testid="retry-add-step-btn"
                  onClick={handleAddWorkingStep}
                  className={`w-full sm:w-auto inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-dashed px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                    dark
                      ? "border-indigo-500/70 bg-slate-900/70 text-indigo-200 hover:border-indigo-400 hover:bg-indigo-950/60"
                      : "border-indigo-300 bg-white text-indigo-700 hover:border-indigo-500 hover:bg-indigo-50/70"
                  }`}
                >
                  + Add a Step
                </button>
              ) : (
                <p
                  className={`text-xs ${
                    dark ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Maximum of {MAX_RETRY_WORKING_STEPS} working lines reached.
                </p>
              )}
              <span
                className={`text-[11px] ${
                  dark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                {retrySteps.length} of {MAX_RETRY_WORKING_STEPS} steps
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ATTEMPT 1 FLEXIBLE MODE (Pen-and-paper-friendly Answer + SA CAPS Reason)
  // =========================================================================
  const handleAttempt1ToolbarInsert = (snippet: string, offset: number) => {
    const targetRowId =
      (activeRowId && editableAttempt1RowIds.includes(activeRowId)
        ? activeRowId
        : editableAttempt1RowIds[0]) ?? null;
    if (!targetRowId) return;
    const currentVal = values[targetRowId]?.statement ?? "";
    insertSnippetIntoRow(
      targetRowId,
      currentVal,
      (nextVal) => updateRow(targetRowId, { statement: nextVal }),
      snippet,
      offset
    );
  };

  let firstMathInputAssigned = false;

  return (
    <div
      className="space-y-4 w-full max-w-full min-w-0"
      data-testid="widget-statement-reason-picker"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-semibold ${
            dark ? "text-slate-300" : "text-slate-600"
          }`}
        >
          Statement &amp; Geometric Reason
        </span>
        <span
          className={`text-[11px] ${
            dark ? "text-slate-400" : "text-slate-500"
          }`}
        >
          SA CAPS same-line format: Statement (Reason)
        </span>
      </div>

      {editableAttempt1RowIds.length > 0 && (
        <GeometryMathsToolbar
          disabled={disabled}
          dark={dark}
          onInsert={handleAttempt1ToolbarInsert}
        />
      )}

      {groups.map((group, groupIdx) => {
        const isPart1Proof =
          group.partNumber === 1 || (group.partNumber === null && groupIdx === 0);

        return (
        <div
          key={group.partNumber !== null ? `part-${group.partNumber}` : "main"}
          className={
            group.partNumber !== null
              ? `space-y-3 rounded-xl border p-3 sm:p-3.5 w-full max-w-full min-w-0 ${
                  dark
                    ? "border-slate-700/80 bg-slate-900/50"
                    : "border-slate-200/90 bg-slate-50/50"
                }`
              : "space-y-3 w-full max-w-full min-w-0"
          }
        >
          {group.partNumber !== null && (
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  dark
                    ? "bg-indigo-950/80 text-indigo-200 border border-indigo-700/70"
                    : "bg-indigo-50 text-indigo-800 border border-indigo-200"
                }`}
              >
                Part {group.partNumber}
              </span>
            </div>
          )}

          {proofHeaderLatex && isPart1Proof && (
            <ProofHeaderLine
              latex={proofHeaderLatex}
              dark={dark}
              testId="statement-reason-proof-header"
            />
          )}

          {group.rows.map((row, rowIdxInGroup) => {
            const inputType = row.statement_input_type ?? "math_input";
            const requiresReason = row.require_reason !== false;
            const isDegreeTarget = isDegreeUnitSuffix(row.unit_suffix);
            const entry = values[row.row_id] ?? {
              statement:
                inputType === "fixed_statement"
                  ? getFixedStatementValue(row)
                  : "",
              reason: "",
            };
            const statementValue =
              inputType === "fixed_statement"
                ? entry.statement || getFixedStatementValue(row)
                : entry.statement;
            const selectedReason = entry.reason;
            const filterQuery = reasonFilters[row.row_id] ?? "";
            const filteredReasons = filterQuery.trim()
              ? reasonBank.filter((r) =>
                  r.toLowerCase().includes(filterQuery.trim().toLowerCase())
                )
              : reasonBank;

            const shouldAttachFirstRef =
              !firstMathInputAssigned && inputType === "math_input";
            if (shouldAttachFirstRef) {
              firstMathInputAssigned = true;
            }

            const inputId = `sr-statement-${row.row_id}`;

            return (
              <div
                key={row.row_id}
                data-testid={`statement-reason-row-${row.row_id}`}
                className={`rounded-xl border p-3 sm:p-3.5 space-y-3 w-full max-w-full min-w-0 ${
                  dark
                    ? "border-slate-700 bg-slate-800/60"
                    : "border-slate-200 bg-slate-50/70"
                }`}
              >
                {totalRows > 1 && (
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-semibold ${
                        dark ? "text-indigo-300" : "text-indigo-700"
                      }`}
                    >
                      {group.partNumber !== null
                        ? `Step ${rowIdxInGroup + 1}`
                        : `Step ${groupIdx + rowIdxInGroup + 1}`}
                    </span>
                  </div>
                )}

                {/* Statement Input */}
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={inputType === "math_input" ? inputId : undefined}
                      className={`block text-xs font-semibold ${
                        dark ? "text-slate-300" : "text-slate-700"
                      }`}
                    >
                      Statement
                    </label>
                    {inputType === "math_input" && isDegreeTarget && (
                      <span
                        className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          dark
                            ? "border-indigo-700/80 bg-indigo-950/60 text-indigo-200"
                            : "border-indigo-200 bg-indigo-50 text-indigo-800"
                        }`}
                      >
                        Include °
                      </span>
                    )}
                  </div>

                  {inputType === "fixed_statement" ? (
                    <div
                      className={`rounded-xl border px-3 py-2.5 text-sm sm:text-base font-medium break-words max-w-full min-w-0 overflow-x-auto ${
                        dark
                          ? "border-slate-700 bg-slate-900/80 text-slate-100"
                          : "border-slate-200 bg-white text-slate-900"
                      }`}
                    >
                      <SaLatexMath content={toSaMathContent(statementValue)} />
                    </div>
                  ) : inputType === "select_statement" ? (
                    <div className="space-y-2 min-w-0 w-full max-w-full">
                      {row.statement_prefix_latex && (
                        <div
                          className={`text-sm font-medium break-words max-w-full min-w-0 overflow-x-auto ${
                            dark ? "text-slate-200" : "text-slate-800"
                          }`}
                        >
                          <SaLatexMath
                            content={toSaMathContent(row.statement_prefix_latex)}
                          />
                        </div>
                      )}
                      <div
                        role="group"
                        aria-label="Statement options"
                        className="flex flex-wrap gap-2 min-w-0 w-full"
                      >
                        {(row.statement_options ?? []).map((opt) => {
                          const isSelected = statementValue === opt;
                          return (
                            <button
                              key={opt}
                              type="button"
                              disabled={disabled}
                              aria-pressed={isSelected}
                              onClick={() =>
                                updateRow(row.row_id, {
                                  statement: isSelected ? "" : opt,
                                })
                              }
                              className={`min-h-[40px] max-w-full rounded-xl border px-3 py-2 text-left text-xs sm:text-sm font-medium leading-snug whitespace-normal break-words transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                                isSelected
                                  ? dark
                                    ? "border-indigo-400 bg-indigo-600/35 text-white ring-2 ring-indigo-400/50"
                                    : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300/80"
                                  : dark
                                  ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                                  : "border-slate-300 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                              }`}
                            >
                              <SaLatexMath content={toSaMathContent(opt)} />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 min-w-0 w-full">
                      {row.statement_prefix_latex && (
                        <span
                          className={`shrink-0 text-sm sm:text-base font-semibold ${
                            dark ? "text-slate-100" : "text-slate-900"
                          }`}
                        >
                          <SaLatexMath
                            content={toSaMathContent(row.statement_prefix_latex)}
                          />
                        </span>
                      )}
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <input
                          ref={(el) => {
                            inputRefs.current[row.row_id] = el;
                            if (shouldAttachFirstRef && firstInputRef) {
                              firstInputRef.current = el;
                            }
                          }}
                          id={inputId}
                          type="text"
                          value={statementValue}
                          onFocus={() => setActiveRowId(row.row_id)}
                          onChange={(e) =>
                            updateRow(row.row_id, { statement: e.target.value })
                          }
                          disabled={disabled}
                          placeholder={
                            row.statement_placeholder || "Enter value..."
                          }
                          autoComplete="off"
                          spellCheck={false}
                          className={`min-w-0 w-full flex-1 rounded-xl border px-3 py-2.5 font-mono text-base placeholder:text-slate-400 focus:outline-hidden focus:ring-2 ${
                            dark
                              ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/25 disabled:bg-slate-800 disabled:text-slate-400"
                              : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/20 disabled:bg-slate-100 disabled:text-slate-500"
                          }`}
                        />
                        {row.unit_suffix && !isDegreeTarget && (
                          <span
                            aria-hidden="true"
                            className={`shrink-0 text-base font-semibold select-none ${
                              dark ? "text-slate-200" : "text-slate-700"
                            }`}
                          >
                            {row.unit_suffix}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* SA CAPS Geometric Reason Selector */}
                {requiresReason && (
                  <div className="space-y-2 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold ${
                          dark ? "text-slate-300" : "text-slate-700"
                        }`}
                      >
                        Geometric Reason
                      </span>
                      {selectedReason && !disabled && (
                        <button
                          type="button"
                          onClick={() => updateRow(row.row_id, { reason: "" })}
                          className={`text-[11px] font-medium underline underline-offset-2 cursor-pointer ${
                            dark
                              ? "text-slate-400 hover:text-slate-200"
                              : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          Clear Reason
                        </button>
                      )}
                    </div>

                    {showReasonFilter && (
                      <input
                        type="text"
                        value={filterQuery}
                        onChange={(e) =>
                          setReasonFilters((prev) => ({
                            ...prev,
                            [row.row_id]: e.target.value,
                          }))
                        }
                        disabled={disabled}
                        placeholder="Filter reasons (e.g. alt, corr, co-int)..."
                        aria-label="Filter geometric reasons"
                        className={`w-full rounded-lg border px-3 py-2 text-xs focus:outline-hidden focus:ring-2 ${
                          dark
                            ? "border-slate-700 bg-slate-950 text-slate-100 focus:border-indigo-400 focus:ring-indigo-400/20"
                            : "border-slate-300 bg-white text-slate-900 focus:border-indigo-600 focus:ring-indigo-600/15"
                        }`}
                      />
                    )}

                    <div
                      role="group"
                      aria-label="Geometric reason bank"
                      className="flex flex-wrap gap-2 min-w-0 w-full"
                    >
                      {filteredReasons.map((reason) => {
                        const isSelected = selectedReason === reason;
                        return (
                          <button
                            key={reason}
                            type="button"
                            disabled={disabled}
                            aria-pressed={isSelected}
                            onClick={() =>
                              updateRow(row.row_id, {
                                reason: isSelected ? "" : reason,
                              })
                            }
                            className={`min-h-[40px] max-w-full rounded-xl border px-3 py-2 text-left text-xs sm:text-sm font-medium leading-snug whitespace-normal break-words transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${
                              isSelected
                                ? dark
                                  ? "border-indigo-400 bg-indigo-600/35 text-white ring-2 ring-indigo-400/50"
                                  : "border-indigo-600 bg-indigo-50 text-indigo-950 ring-2 ring-indigo-300/80"
                                : dark
                                ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                                : "border-slate-300 bg-white text-slate-800 hover:border-indigo-300 hover:bg-indigo-50/40"
                            }`}
                          >
                            <SaLatexMath content={toSaMathContent(reason)} />
                          </button>
                        );
                      })}
                      {filteredReasons.length === 0 && (
                        <p className="text-xs italic text-slate-400">
                          No matching reasons found.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {/* Live SA CAPS Same-Line Preview */}
                <div
                  data-testid={`statement-reason-preview-${row.row_id}`}
                  className={`rounded-lg border px-3 py-2 space-y-0.5 max-w-full min-w-0 overflow-x-auto ${
                    dark
                      ? "border-slate-700/80 bg-slate-900/90 text-slate-100"
                      : "border-indigo-100 bg-white text-slate-900"
                  }`}
                >
                  <span
                    className={`block text-[11px] font-semibold ${
                      dark ? "text-slate-400" : "text-slate-500"
                    }`}
                  >
                    Same-Line Preview
                  </span>
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-sm sm:text-base font-medium leading-relaxed break-words">
                    <span
                      className={dark ? "text-indigo-200" : "text-indigo-950"}
                    >
                      {renderStatementPreviewContent(
                        {
                          statement_input_type: row.statement_input_type,
                          statement_prefix_latex: row.statement_prefix_latex,
                          unit_suffix: row.unit_suffix,
                          fixedFallback: getFixedStatementValue(row),
                        },
                        statementValue
                      )}
                    </span>
                    {requiresReason && (
                      <span
                        className={
                          selectedReason
                            ? dark
                              ? "text-slate-300 text-xs sm:text-sm"
                              : "text-slate-700 text-xs sm:text-sm"
                            : "text-xs italic text-slate-400"
                        }
                      >
                        {selectedReason ? (
                          <SaLatexMath
                            content={toSaMathContent(
                              formatBracketedReason(selectedReason)
                            )}
                          />
                        ) : (
                          "(Select geometric reason)"
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {proofHeaderLatex && isPart1Proof && group.rows.length > 0 && (
            <div
              data-testid="statement-reason-proof-preview"
              className={`rounded-xl border px-3.5 py-3 space-y-2 w-full max-w-full min-w-0 break-words overflow-x-auto ${
                dark
                  ? "border-slate-700/80 bg-slate-900/90 text-slate-100"
                  : "border-indigo-100 bg-white text-slate-900"
              }`}
            >
              <span
                className={`block text-[11px] font-semibold ${
                  dark ? "text-slate-400" : "text-slate-500"
                }`}
              >
                Same-Line Preview
              </span>
              <div className="space-y-1.5 text-sm sm:text-base font-medium leading-relaxed w-full max-w-full min-w-0 break-words">
                <div
                  data-testid="statement-reason-proof-preview-header"
                  className={`font-semibold w-full max-w-full min-w-0 break-words ${
                    dark ? "text-indigo-100" : "text-slate-900"
                  }`}
                >
                  <SaLatexMath content={toSaMathContent(proofHeaderLatex)} />
                </div>
                {group.rows.map((row, rowIdxInGroup) => {
                  const inputType = row.statement_input_type ?? "math_input";
                  const requiresReason = row.require_reason !== false;
                  const entry = values[row.row_id] ?? {
                    statement:
                      inputType === "fixed_statement"
                        ? getFixedStatementValue(row)
                        : "",
                    reason: "",
                  };
                  const statementValue =
                    inputType === "fixed_statement"
                      ? entry.statement || getFixedStatementValue(row)
                      : entry.statement;
                  const selectedReason = entry.reason;

                  return (
                    <div
                      key={`proof-preview-${row.row_id}`}
                      className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 w-full max-w-full min-w-0 break-words"
                    >
                      <span
                        className={`shrink-0 font-semibold ${
                          dark ? "text-indigo-300" : "text-indigo-700"
                        }`}
                      >
                        {rowIdxInGroup + 1}.
                      </span>
                      <span
                        className={dark ? "text-indigo-200" : "text-indigo-950"}
                      >
                        {renderStatementPreviewContent(
                          {
                            statement_input_type: row.statement_input_type,
                            statement_prefix_latex: row.statement_prefix_latex,
                            unit_suffix: row.unit_suffix,
                            fixedFallback: getFixedStatementValue(row),
                          },
                          statementValue
                        )}
                      </span>
                      {requiresReason && (
                        <span
                          className={
                            selectedReason
                              ? dark
                                ? "text-slate-300 text-xs sm:text-sm"
                                : "text-slate-700 text-xs sm:text-sm"
                              : "text-xs italic text-slate-400"
                          }
                        >
                          {selectedReason ? (
                            <SaLatexMath
                              content={toSaMathContent(
                                formatBracketedReason(selectedReason)
                              )}
                            />
                          ) : (
                            "(Select geometric reason)"
                          )}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
        );
      })}
    </div>
  );
};

export default StatementReasonPicker;
