// Additive, fully optional notebook contracts (mirror app/generators/base.py).
import type { AnyDiagramSpec } from "../../lib/geometryTypes";

export type BadgeTone = "green" | "pink" | "amber" | "blue";

export interface MarginBadge {
  text: string;
  tone?: BadgeTone;
}

export interface DecimalHopSpec {
  /** Ordinary number string, e.g. "900 000", "2 570 000", "380", or "0,00042". */
  numberStr: string;
  /** Direction the comma hops ("left" for large numbers >= 10, "right" for small decimals 0 < x < 1). */
  direction?: "left" | "right";
  /** Optional explicit hop count override (computed automatically from numberStr when omitted). */
  hops?: number;
}

export interface NotebookStep {
  step_latex: string;
  explanation_short?: string | null;
  margin_badge?: MarginBadge | null;
  /** JSXGraph point name (e.g. "A"). Never pixel coordinates. */
  diagram_anchor?: string | null;
  reveal_ms?: number | null;
  /** Optional SVG decimal-comma hop visual specification. */
  hop_visual?: DecimalHopSpec | null;
  /** Optional GeometryDiagram element IDs to spotlight when this step is active. */
  active_highlight_ids?: string[] | null;
}

export interface EalTokenDef {
  term: string;
  definition: string;
  visual_cue_latex?: string | null;
}

/** Structural subset of InteractiveWorkedExample the notebook needs. */
export interface NotebookSource {
  rule_summary_sa_latex: string;
  example_prompt_sa_latex: string;
  modelled_steps: {
    step_latex: string;
    explanation_short: string;
    active_highlight_ids?: string[] | null;
  }[];
  notebook_title?: string | null;
  notebook_steps?: NotebookStep[] | null;
  faded_step_prompt_latex?: string;
  faded_step_canonical_answer?: string;
  faded_step_choices?: string[] | null;
  faded_step_input_type?: "numeric" | "coordinate" | "equation" | "mcq" | null;
  faded_step_options?: { option_id: string; label_sa_latex: string }[] | null;
  diagram_spec?: AnyDiagramSpec | null;
}

export interface NotebookExample {
  kp: number;
  title?: string | null;
  rule_latex: string;
  prompt_latex: string;
  steps: NotebookStep[];
  /** Faded final step pieces; the notebook reveals the completed line after I Do. */
  faded_prompt_latex?: string;
  faded_answer_raw?: string;
  faded_options?: { option_id: string; label_sa_latex: string }[] | null;
  diagram_spec?: AnyDiagramSpec | null;
}

const KNOWN_BADGES: [RegExp, MarginBadge][] = [
  [/\b(add|adding)\b.*\bexponents?\b/i, { text: "Same base → add powers", tone: "green" }],
  [/\bsubtract\b.*\bexponents?\b/i, { text: "Same base → subtract powers", tone: "pink" }],
  [/\bmultiply\b.*\bexponents?\b/i, { text: "Power of power → ×", tone: "green" }],
  [/\bzero[- ]exponent|\bexponent\s*(?:is|of)\s*\$?0\$?/i, { text: "Zero exponent → 1", tone: "amber" }],
  [/\bnegative\b.*\bexponents?|\breciprocal\b/i, { text: "Negative power → reciprocal", tone: "pink" }],
  [/\b(same|match|equal)\b.*\bbases?\b.*\bequat|\bequat.*\bexponents?/i, { text: "Match bases → equate powers", tone: "blue" }],
  [/\bmultiply\b.*\bfront\b.*\badd\b/i, { text: "Multiply fronts, add powers", tone: "green" }],
  [/\bdivide\b.*\bfront\b.*\bsubtract\b/i, { text: "Divide fronts, subtract powers", tone: "pink" }],
  [/\b10\^\{?\d+\}?.*zeros\b|\bfollowed by\b.*zeros\b/i, { text: "Expand power of 10", tone: "blue" }],
  [/\bdivide by\b.*power of\b/i, { text: "Divide by power of 10", tone: "pink" }],
  [/\brewrite\b.*\bso there is\b.*\badd the exponents\b/i, { text: "Shift comma + add power", tone: "amber" }],
  [/\bmove the comma\b.*\bleft\b|\bplaces left\b/i, { text: "Move comma left", tone: "amber" }],
  [/\bmove the comma\b.*\bright\b|\bplaces right\b|\bfirst non-zero digit\b/i, { text: "Move comma right", tone: "amber" }],
  [/\b(hops?|decimal point|first digit)\b/i, { text: "Count hops to first digit", tone: "amber" }],
];

function deriveConciseBadge(explanationShort?: string | null): MarginBadge | null {
  if (!explanationShort) return null;
  const hit = KNOWN_BADGES.find(([re]) => re.test(explanationShort));
  if (hit) return hit[1];
  const plain = explanationShort
    .replace(/\$[^$]*\$/g, "")
    .replace(/[^a-zA-Z0-9\s,→+\-×÷]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (plain.length === 0) return null;
  const snippet = plain.slice(0, 5).join(" ");
  return { text: snippet, tone: "blue" };
}

/** Graceful fallback: build notebook steps from the legacy modelled_steps. */
export function toNotebookExample(
  src: NotebookSource,
  kp: number,
  fallbackTitle?: string
): NotebookExample {
  const rich = src.notebook_steps && src.notebook_steps.length > 0;
  const steps: NotebookStep[] = rich
    ? (src.notebook_steps as NotebookStep[]).map((s) => ({
        ...s,
        active_highlight_ids: s.active_highlight_ids ?? null,
      }))
    : src.modelled_steps.map((s) => ({
        step_latex: s.step_latex,
        explanation_short: s.explanation_short,
        margin_badge: deriveConciseBadge(s.explanation_short),
        active_highlight_ids: s.active_highlight_ids ?? null,
      }));
  return {
    kp,
    title: src.notebook_title ?? fallbackTitle ?? null,
    rule_latex: src.rule_summary_sa_latex,
    prompt_latex: src.example_prompt_sa_latex,
    steps,
    faded_prompt_latex: src.faded_step_prompt_latex,
    faded_answer_raw: src.faded_step_canonical_answer,
    faded_options: src.faded_step_options ?? null,
    diagram_spec: src.diagram_spec ?? null,
  };
}

export const STAGE_LABELS: Record<number, string> = {
  1: "Stage 1",
  2: "Stage 2",
  3: "Stage 3",
  4: "Stage 4",
};

export type NotebookPhase = "I_DO" | "WE_DO" | "YOU_DO";

/** Split a rule string into short scannable bullets without breaking inside $...$ math. */
export function parseRuleBullets(ruleLatex: string): {
  heading?: string;
  bullets: string[];
} {
  const trimmed = ruleLatex.trim();
  if (!trimmed) return { bullets: [] };

  if (trimmed.includes("\n")) {
    const lines = trimmed
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[•\-]\s+|\*\s+)/, "").trim())
      .filter(Boolean);
    if (lines.length > 0) {
      const firstOnlyTitle = lines[0].match(/^\*\*([^*]+?):?\*\*:?$/);
      if (firstOnlyTitle && lines.length > 1) {
        return {
          heading: firstOnlyTitle[1].replace(/:$/, "").trim(),
          bullets: lines.slice(1),
        };
      }
    }
    return { bullets: lines };
  }

  let heading: string | undefined;
  let body = trimmed;
  const headMatch = body.match(/^\*\*([^*:]+?):?\*\*:?\s*(.+)$/);
  if (headMatch) {
    heading = headMatch[1].trim();
    body = headMatch[2].trim();
  }

  const sentences: string[] = [];
  let buf = "";
  let inMath = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "$" && body[i - 1] !== "\\") {
      inMath = !inMath;
      buf += ch;
      continue;
    }
    if (!inMath && (ch === "." || ch === "!" || ch === "?") && (i === body.length - 1 || body[i + 1] === " ")) {
      buf += ch;
      const clean = buf.trim();
      if (clean) sentences.push(clean);
      buf = "";
      continue;
    }
    if (!inMath && body.slice(i).match(/^Step\s+[23]:/i) && buf.trim()) {
      const clean = buf.trim();
      if (clean) sentences.push(clean);
      buf = ch;
      continue;
    }
    buf += ch;
  }
  if (buf.trim()) sentences.push(buf.trim());

  return {
    heading,
    bullets: sentences.length > 0 ? sentences : [body],
  };
}

const SLATE_COLOR_MAP: Record<string, string> = {
  "#d97706": "#fbbf24",
  "#2563eb": "#60a5fa",
  "#0284c7": "#38bdf8",
  "#db2777": "#f472b6",
  "#047857": "#34d399",
  "#dc2626": "#f87171",
  "#e11d48": "#fb7185",
  "#b91c1c": "#f87171",
};

/** Boost KaTeX \\textcolor{#hex} contrast when rendered on dark slate paper. */
export function adaptLatexColorsForTheme(latex: string, dark: boolean): string {
  if (!dark || !latex) return latex;
  return latex.replace(/#[0-9a-f]{6}/gi, (hex) => {
    const mapped = SLATE_COLOR_MAP[hex.toLowerCase()];
    return mapped ?? hex;
  });
}
