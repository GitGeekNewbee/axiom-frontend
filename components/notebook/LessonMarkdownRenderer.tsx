"use client";

import React, { useMemo, useState } from "react";
import { SaLatexMath } from "../LessonPlayer";

interface LessonMarkdownRendererProps {
  markdown: string;
  dark?: boolean;
}

/**
 * Normalize escaped USD currency symbols (`\$`), inline `\frac`, and South African
 * decimal commas (including before `\overline` / `\dot`) before passing math chunks
 * to the protected `SaLatexMath` component.
 */
export function sanitizeLatexForSaMath(raw: string): string {
  if (!raw) return "";
  let out = raw.replace(/\\\$(?=\s*\d)/g, "\\text{USD}\\,");
  out = out.replace(/\\\$/g, "\\text{USD}");
  out = out.replace(/(^|[^\\])\\frac\{/g, "$1\\dfrac{");

  // Wrap SA decimal commas as `{,}` inside $...$ / $$...$$ spans so KaTeX
  // renders tight decimal spacing (e.g. 12{,}\overline{23}, 3{,}1415, 0{,}\dots).
  out = out.replace(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g, (mathSpan) =>
    mathSpan.replace(/(\d),(?=\d|\\overline|\\dot|\\dots|\\ldots)/g, "$1{,}")
  );
  return out;
}

type InlineToken =
  | { kind: "math"; text: string }
  | { kind: "bold"; children: InlineToken[] }
  | { kind: "italic"; children: InlineToken[] }
  | { kind: "code"; text: string }
  | { kind: "text"; text: string };

function findClosingDelimiter(
  src: string,
  from: number,
  delim: string
): number {
  let inMath = false;
  let mathDouble = false;
  for (let i = from; i < src.length; i++) {
    if (src[i] === "$" && src[i - 1] !== "\\") {
      if (!inMath) {
        inMath = true;
        mathDouble = src[i + 1] === "$";
        if (mathDouble) i++;
      } else if (mathDouble && src[i + 1] === "$") {
        inMath = false;
        mathDouble = false;
        i++;
      } else if (!mathDouble) {
        inMath = false;
      }
      continue;
    }
    if (!inMath && src.startsWith(delim, i)) {
      // Avoid matching `**` when looking for single `*`
      if (delim === "*" && src[i + 1] === "*") {
        i++;
        continue;
      }
      return i;
    }
  }
  return -1;
}

const MAX_INLINE_DEPTH = 8;

function tokenizeInlineClean(src: string, depth: number): InlineToken[] {
  if (!src) return [];
  if (depth >= MAX_INLINE_DEPTH) {
    return [{ kind: "text", text: src }];
  }
  const tokens: InlineToken[] = [];
  let buf = "";

  const flushText = () => {
    if (buf) {
      tokens.push({ kind: "text", text: buf });
      buf = "";
    }
  };

  let i = 0;
  while (i < src.length) {
    // Display math $$...$$
    if (src.startsWith("$$", i)) {
      const end = src.indexOf("$$", i + 2);
      if (end !== -1) {
        flushText();
        tokens.push({ kind: "math", text: src.slice(i, end + 2) });
        i = end + 2;
        continue;
      }
    }

    // Inline math $...$
    if (src[i] === "$" && src[i - 1] !== "\\") {
      const end = src.indexOf("$", i + 1);
      if (end !== -1) {
        flushText();
        tokens.push({ kind: "math", text: src.slice(i, end + 1) });
        i = end + 1;
        continue;
      }
    }

    // Bold **...**
    if (src.startsWith("**", i)) {
      const end = findClosingDelimiter(src, i + 2, "**");
      if (end !== -1 && end > i + 2) {
        flushText();
        tokens.push({
          kind: "bold",
          children: tokenizeInlineClean(src.slice(i + 2, end), depth + 1),
        });
        i = end + 2;
        continue;
      }
    }

    // Italic *...*
    if (src[i] === "*" && src[i + 1] !== "*" && src[i + 1] !== " ") {
      const end = findClosingDelimiter(src, i + 1, "*");
      if (end !== -1 && end > i + 1) {
        flushText();
        tokens.push({
          kind: "italic",
          children: tokenizeInlineClean(src.slice(i + 1, end), depth + 1),
        });
        i = end + 1;
        continue;
      }
    }

    // Inline code `...`
    if (src[i] === "`") {
      const end = src.indexOf("`", i + 1);
      if (end !== -1 && end > i + 1) {
        flushText();
        tokens.push({ kind: "code", text: src.slice(i + 1, end) });
        i = end + 1;
        continue;
      }
    }

    buf += src[i];
    i++;
  }

  flushText();
  return tokens;
}

function tokenizeInline(input: string): InlineToken[] {
  return tokenizeInlineClean(sanitizeLatexForSaMath(input), 0);
}

function renderInlineTokens(
  tokens: InlineToken[],
  dark: boolean,
  keyPrefix: string
): React.ReactNode {
  return tokens.map((tok, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (tok.kind) {
      case "math":
        return <SaLatexMath key={key} content={tok.text} />;
      case "bold":
        return (
          <strong
            key={key}
            className={`font-semibold ${dark ? "text-white" : "text-slate-900"}`}
          >
            {renderInlineTokens(tok.children, dark, key)}
          </strong>
        );
      case "italic":
        return (
          <em key={key} className="italic">
            {renderInlineTokens(tok.children, dark, key)}
          </em>
        );
      case "code":
        return (
          <code
            key={key}
            className={`rounded px-1 py-0.5 font-mono text-[0.88em] ${
              dark
                ? "bg-slate-800 text-indigo-200"
                : "bg-slate-100 text-indigo-900"
            }`}
          >
            {tok.text}
          </code>
        );
      case "text":
        return <React.Fragment key={key}>{tok.text}</React.Fragment>;
    }
  });
}

export const RichInline: React.FC<{ text: string; dark?: boolean }> = ({
  text,
  dark = false,
}) => {
  const tokens = useMemo(() => tokenizeInline(text), [text]);
  return <>{renderInlineTokens(tokens, dark, "in")}</>;
};

export type TableAlign = "left" | "center" | "right" | "auto";

export interface ParsedMarkdownTable {
  headers: string[];
  alignments: TableAlign[];
  rows: string[][];
}

export type PromptContentBlock =
  | { kind: "text"; text: string }
  | ({ kind: "table" } & ParsedMarkdownTable);

export function splitTableRowCells(line: string): string[] {
  const trimmed = line.trim();
  const stripped = trimmed.replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
  const cells: string[] = [];
  let cur = "";
  let inMath = false;
  let mathDouble = false;
  for (let i = 0; i < stripped.length; i++) {
    const ch = stripped[i];
    if (ch === "$" && stripped[i - 1] !== "\\") {
      if (!inMath) {
        inMath = true;
        mathDouble = stripped[i + 1] === "$";
        if (mathDouble) {
          cur += "$$";
          i++;
          continue;
        }
      } else if (mathDouble && stripped[i + 1] === "$") {
        inMath = false;
        mathDouble = false;
        cur += "$$";
        i++;
        continue;
      } else if (!mathDouble) {
        inMath = false;
      }
      cur += ch;
      continue;
    }
    if (ch === "|" && !inMath && stripped[i - 1] !== "\\") {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function hasUnescapedOuterPipe(line: string): boolean {
  let inMath = false;
  let mathDouble = false;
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
    if (ch === "|" && !inMath && line[i - 1] !== "\\") {
      return true;
    }
  }
  return false;
}

export function isTableHeaderCandidate(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !hasUnescapedOuterPipe(trimmed)) return false;
  const cells = splitTableRowCells(trimmed);
  return cells.length >= 2 || (trimmed.startsWith("|") && trimmed.endsWith("|") && cells.length >= 1);
}

export function isTableSeparatorRow(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || !hasUnescapedOuterPipe(trimmed)) return false;
  const cells = splitTableRowCells(trimmed);
  return (
    cells.length > 0 &&
    cells.every((c) => /^:?-{1,}:?$/.test(c.replace(/\s+/g, "")))
  );
}

export function parseTableAlignments(separatorLine: string): TableAlign[] {
  return splitTableRowCells(separatorLine).map((cell) => {
    const c = cell.replace(/\s+/g, "");
    const left = c.startsWith(":");
    const right = c.endsWith(":");
    if (left && right) return "center";
    if (right) return "right";
    if (left) return "left";
    return "auto";
  });
}

export function splitContentWithMarkdownTables(raw: string): PromptContentBlock[] {
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.includes("|")) {
    return [{ kind: "text", text: normalized }];
  }

  const lines = normalized.split("\n");
  const blocks: PromptContentBlock[] = [];
  let textLines: string[] = [];
  let foundTable = false;

  const flushText = () => {
    const joined = textLines.join("\n").trim();
    if (joined) {
      for (const para of joined.split(/\n[ \t]*\n+/)) {
        const clean = para.trim();
        if (clean) {
          blocks.push({ kind: "text", text: clean });
        }
      }
    }
    textLines = [];
  };

  let i = 0;
  while (i < lines.length) {
    if (
      i + 1 < lines.length &&
      isTableHeaderCandidate(lines[i]) &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      flushText();
      foundTable = true;
      const headers = splitTableRowCells(lines[i]);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2;
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        isTableHeaderCandidate(lines[i])
      ) {
        rows.push(splitTableRowCells(lines[i]));
        i++;
      }
      blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }
    textLines.push(lines[i]);
    i++;
  }

  flushText();

  if (!foundTable) {
    return [{ kind: "text", text: normalized }];
  }
  return blocks;
}

interface MarkdownTableBlockProps {
  headers: string[];
  alignments?: TableAlign[];
  rows: string[][];
  dark?: boolean;
  variant?: "lesson" | "prompt";
}

export const MarkdownTableBlock: React.FC<MarkdownTableBlockProps> = ({
  headers,
  alignments = [],
  rows,
  dark = false,
  variant = "lesson",
}) => {
  const colCount = rows.reduce(
    (maxCols, r) => Math.max(maxCols, r.length),
    headers.length
  );
  const isPrompt = variant === "prompt";

  const alignClass = (ci: number) => {
    const a = alignments[ci] ?? "auto";
    if (a === "center") return "text-center";
    if (a === "right") return "text-right";
    if (a === "left") return "text-left";
    return isPrompt && ci > 0 ? "text-center" : "text-left";
  };

  return (
    <div
      data-testid="markdown-table"
      className={`w-full max-w-full overflow-x-auto rounded-xl border shadow-2xs ${
        dark
          ? "border-indigo-700/60 bg-slate-900/90"
          : "border-indigo-200/90 bg-white"
      }`}
    >
      <table
        className={`w-full border-collapse tabular-nums ${
          isPrompt ? "text-sm sm:text-base" : "text-xs sm:text-sm"
        }`}
      >
        <thead>
          <tr
            className={
              dark
                ? "bg-indigo-950/75 text-indigo-100 border-b border-indigo-700/70"
                : "bg-indigo-50/90 text-indigo-950 border-b border-indigo-200/90"
            }
          >
            {Array.from({ length: colCount }, (_, hi) => {
              const header = headers[hi] ?? "";
              return (
                <th
                  key={hi}
                  className={`px-3 py-2 font-bold ${alignClass(hi)} ${
                    isPrompt ? "whitespace-nowrap" : ""
                  } ${
                    hi > 0
                      ? dark
                        ? "border-l border-indigo-800/70"
                        : "border-l border-indigo-200/80"
                      : ""
                  }`}
                >
                  {header ? <RichInline text={header} dark={dark} /> : null}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody
          className={
            dark
              ? "divide-y divide-slate-800 bg-slate-900/70"
              : "divide-y divide-slate-200/80 bg-white"
          }
        >
          {rows.map((row, ri) => (
            <tr
              key={ri}
              className={
                dark ? "even:bg-slate-800/35" : "even:bg-slate-50/60"
              }
            >
              {Array.from({ length: colCount }, (_, ci) => {
                const cell = row[ci] ?? "";
                const isShortCell = cell.length <= 24;
                return (
                  <td
                    key={ci}
                    className={`px-3 py-2 leading-relaxed ${alignClass(ci)} ${
                      isPrompt ? "align-middle" : "align-top"
                    } ${
                      isPrompt && (ci === 0 || isShortCell)
                        ? "whitespace-nowrap"
                        : ""
                    } ${
                      ci > 0
                        ? dark
                          ? "border-l border-slate-700/80 text-indigo-200"
                          : "border-l border-slate-200/90 text-indigo-950"
                        : isPrompt
                        ? dark
                          ? "bg-slate-800/55 font-semibold text-slate-100"
                          : "bg-slate-50/85 font-semibold text-slate-900"
                        : dark
                        ? "text-slate-100"
                        : "text-slate-900"
                    }`}
                  >
                    {cell ? <RichInline text={cell} dark={dark} /> : null}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

export const RichMarkdownPrompt: React.FC<{
  content: string;
  dark?: boolean;
  className?: string;
}> = ({ content, dark = false, className = "" }) => {
  const blocks = useMemo(
    () => splitContentWithMarkdownTables(sanitizeLatexForSaMath(content)),
    [content]
  );

  if (blocks.length === 0) return null;
  if (blocks.length === 1 && blocks[0].kind === "text") {
    const lines = blocks[0].text.split("\n");
    return (
      <span className={`leading-relaxed ${className}`}>
        {lines.map((line, idx) => (
          <React.Fragment key={idx}>
            {idx > 0 && <br />}
            <RichInline text={line} dark={dark} />
          </React.Fragment>
        ))}
      </span>
    );
  }

  return (
    <div className={`space-y-3 ${className}`}>
      {blocks.map((block, idx) =>
        block.kind === "table" ? (
          <MarkdownTableBlock
            key={idx}
            headers={block.headers}
            alignments={block.alignments}
            rows={block.rows}
            dark={dark}
            variant="prompt"
          />
        ) : (
          <p key={idx} className="leading-relaxed">
            {block.text.split("\n").map((line, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                <RichInline text={line} dark={dark} />
              </React.Fragment>
            ))}
          </p>
        )
      )}
    </div>
  );
};

interface ListItemBlock {
  text: string;
  subBullets: string[];
  mathBlocks: string[];
}

type MdBlock =
  | { kind: "h3"; text: string }
  | { kind: "math"; tex: string }
  | {
      kind: "table";
      headers: string[];
      alignments: TableAlign[];
      rows: string[][];
    }
  | { kind: "ul"; items: ListItemBlock[] }
  | { kind: "ol"; items: ListItemBlock[] }
  | { kind: "hr" }
  | { kind: "paragraph"; lines: string[] };

interface MdSection {
  heading: string | null;
  tone: "default" | "vocab" | "rules" | "example" | "watchout";
  blocks: MdBlock[];
}

interface KeyCardGroup {
  id: string;
  label: string;
  tone: MdSection["tone"];
  sections: MdSection[];
}

function classifySectionTone(heading: string | null): MdSection["tone"] {
  if (!heading) return "default";
  const low = heading.toLowerCase();
  if (low.includes("vocabulary")) return "vocab";
  if (low.includes("watch out") || low.includes("common mistakes")) {
    return "watchout";
  }
  if (low.includes("worked example")) return "example";
  if (low.includes("core rules") || low.includes("method")) return "rules";
  return "default";
}

function parseMarkdownToSections(markdown: string): MdSection[] {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const sections: MdSection[] = [
    { heading: null, tone: "default", blocks: [] },
  ];

  const currentSection = () => sections[sections.length - 1];

  let i = 0;
  while (i < lines.length) {
    const prevI = i;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      currentSection().blocks.push({ kind: "hr" });
      i++;
      continue;
    }

    // Skip top-level H1: TeachersNotebook header already renders the underlined topic title.
    if (trimmed.startsWith("# ") && !trimmed.startsWith("## ")) {
      i++;
      continue;
    }

    // H2 starts a new visual section
    if (trimmed.startsWith("## ") && !trimmed.startsWith("### ")) {
      const headingText = trimmed.slice(3).trim();
      sections.push({
        heading: headingText,
        tone: classifySectionTone(headingText),
        blocks: [],
      });
      i++;
      continue;
    }

    // H3–H6 subheadings
    if (/^#{3,6}\s+/.test(trimmed)) {
      currentSection().blocks.push({
        kind: "h3",
        text: trimmed.replace(/^#{3,6}\s+/, "").trim(),
      });
      i++;
      continue;
    }

    // Standalone display math block $$...$$
    if (trimmed.startsWith("$$")) {
      if (trimmed.endsWith("$$") && trimmed.length > 4) {
        currentSection().blocks.push({ kind: "math", tex: trimmed });
        i++;
        continue;
      }
      const mathLines = [trimmed];
      i++;
      while (i < lines.length) {
        mathLines.push(lines[i]);
        if (lines[i].trim().endsWith("$$")) {
          i++;
          break;
        }
        i++;
      }
      currentSection().blocks.push({
        kind: "math",
        tex: mathLines.join("\n"),
      });
      continue;
    }

    // Markdown table (supports leading/trailing pipes or pipe-less GFM tables)
    if (
      i + 1 < lines.length &&
      isTableHeaderCandidate(rawLine) &&
      isTableSeparatorRow(lines[i + 1])
    ) {
      const headers = splitTableRowCells(rawLine);
      const alignments = parseTableAlignments(lines[i + 1]);
      i += 2; // skip header + separator
      const rows: string[][] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== "" &&
        isTableHeaderCandidate(lines[i])
      ) {
        rows.push(splitTableRowCells(lines[i]));
        i++;
      }
      currentSection().blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }

    // Unordered list (- or *)
    if (/^[-*]\s+\S/.test(trimmed)) {
      const baseIndent = rawLine.length - rawLine.trimStart().length;
      const items: ListItemBlock[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const lt = l.trim();
        if (!lt) break;
        const lIndent = l.length - l.trimStart().length;
        if (lIndent > baseIndent && items.length > 0) {
          const subMatch = lt.match(/^[-*]\s+(.+)$/);
          if (subMatch) {
            items[items.length - 1].subBullets.push(subMatch[1].trim());
            i++;
            continue;
          }
          if (lt.startsWith("$$")) {
            items[items.length - 1].mathBlocks.push(lt);
            i++;
            continue;
          }
          break;
        }
        const topMatch = lt.match(/^[-*]\s+(.+)$/);
        if (topMatch) {
          items.push({
            text: topMatch[1].trim(),
            subBullets: [],
            mathBlocks: [],
          });
          i++;
          continue;
        }
        break;
      }
      if (items.length > 0) {
        currentSection().blocks.push({ kind: "ul", items });
        continue;
      }
    }

    // Ordered list (1. 2. ...)
    if (/^\d+\.\s+\S/.test(trimmed)) {
      const baseIndent = rawLine.length - rawLine.trimStart().length;
      const items: ListItemBlock[] = [];
      while (i < lines.length) {
        const l = lines[i];
        const lt = l.trim();
        if (!lt) break;
        const lIndent = l.length - l.trimStart().length;
        if (lIndent > baseIndent && items.length > 0) {
          const subMatch = lt.match(/^[-*]\s+(.+)$/);
          if (subMatch) {
            items[items.length - 1].subBullets.push(subMatch[1].trim());
            i++;
            continue;
          }
          if (lt.startsWith("$$")) {
            items[items.length - 1].mathBlocks.push(lt);
            i++;
            continue;
          }
          break;
        }
        const topMatch = lt.match(/^\d+\.\s+(.+)$/);
        if (topMatch) {
          items.push({
            text: topMatch[1].trim(),
            subBullets: [],
            mathBlocks: [],
          });
          i++;
          continue;
        }
        break;
      }
      if (items.length > 0) {
        currentSection().blocks.push({ kind: "ol", items });
        continue;
      }
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const l = lines[i];
      const lt = l.trim();
      if (
        !lt ||
        /^#{1,6}\s+/.test(lt) ||
        lt.startsWith("$$") ||
        (i + 1 < lines.length &&
          isTableHeaderCandidate(l) &&
          isTableSeparatorRow(lines[i + 1])) ||
        /^[-*]\s+\S/.test(lt) ||
        /^\d+\.\s+\S/.test(lt) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(lt)
      ) {
        break;
      }
      paraLines.push(lt);
      i++;
    }
    if (paraLines.length > 0) {
      currentSection().blocks.push({ kind: "paragraph", lines: paraLines });
    } else if (i <= prevI) {
      // Safety progress guard: never hang on an unrecognized line shape
      currentSection().blocks.push({ kind: "paragraph", lines: [trimmed] });
      i = prevI + 1;
    }
  }

  return sections.filter((s) => s.heading !== null || s.blocks.length > 0);
}

function buildKeyCardGroups(sections: MdSection[]): KeyCardGroup[] {
  const groups: KeyCardGroup[] = [];
  let introSection: MdSection | null = null;

  for (const sec of sections) {
    if (sec.heading === null) {
      introSection = sec;
      continue;
    }

    if (sec.tone === "vocab") {
      const cardSections = introSection ? [introSection, sec] : [sec];
      introSection = null;
      groups.push({
        id: "key-vocabulary",
        label: "Key Vocabulary",
        tone: "vocab",
        sections: cardSections,
      });
      continue;
    }

    if (sec.tone === "rules") {
      groups.push({
        id: "core-rules",
        label: "Core Rules",
        tone: "rules",
        sections: [sec],
      });
      continue;
    }

    if (sec.tone === "example") {
      const existing = groups.find((g) => g.id === "worked-examples");
      if (existing) {
        existing.sections.push(sec);
      } else {
        groups.push({
          id: "worked-examples",
          label: "Worked Examples",
          tone: "example",
          sections: [sec],
        });
      }
      continue;
    }

    if (sec.tone === "watchout") {
      groups.push({
        id: "watch-out",
        label: "Watch Out",
        tone: "watchout",
        sections: [sec],
      });
      continue;
    }

    groups.push({
      id: `section-${groups.length}`,
      label: sec.heading,
      tone: sec.tone,
      sections: [sec],
    });
  }

  if (introSection) {
    if (groups.length > 0) {
      groups[0].sections.unshift(introSection);
    } else {
      groups.push({
        id: "overview",
        label: "Overview",
        tone: "default",
        sections: [introSection],
      });
    }
  }

  return groups;
}

export const LessonMarkdownRenderer: React.FC<LessonMarkdownRendererProps> = ({
  markdown,
  dark = false,
}) => {
  const sections = useMemo(() => parseMarkdownToSections(markdown), [markdown]);
  const keyCards = useMemo(() => buildKeyCardGroups(sections), [sections]);

  const docKey = markdown.slice(0, 80);
  const [cardState, setCardState] = useState<{
    forDoc: string;
    index: number;
  }>({ forDoc: docKey, index: 0 });
  const [displayMode, setDisplayMode] = useState<"CARDS" | "FULL_PAGE">(
    "CARDS"
  );

  const activeCardIdx =
    cardState.forDoc === docKey
      ? Math.min(Math.max(0, cardState.index), Math.max(0, keyCards.length - 1))
      : 0;

  const setActiveCardIdx = (nextIdx: number) => {
    setCardState({
      forDoc: docKey,
      index: Math.min(Math.max(0, nextIdx), Math.max(0, keyCards.length - 1)),
    });
  };

  const sectionWrapperClass = (tone: MdSection["tone"]) => {
    switch (tone) {
      case "vocab":
        return dark
          ? "rounded-xl border border-indigo-700/60 bg-indigo-950/35 p-3.5 space-y-2"
          : "rounded-xl border border-indigo-200/80 bg-indigo-50/45 p-3.5 space-y-2";
      case "rules":
        return dark
          ? "rounded-xl border border-sky-700/60 bg-sky-950/30 p-3.5 space-y-2"
          : "rounded-xl border border-sky-200/80 bg-sky-50/40 p-3.5 space-y-2";
      case "example":
        return dark
          ? "rounded-xl border border-emerald-800/70 bg-slate-900/75 p-3.5 space-y-2.5"
          : "rounded-xl border border-emerald-200/90 bg-white/90 p-3.5 space-y-2.5";
      case "watchout":
        return dark
          ? "rounded-xl border border-amber-700/70 bg-amber-950/35 p-3.5 space-y-2.5"
          : "rounded-xl border border-amber-300/80 bg-amber-50/60 p-3.5 space-y-2.5";
      default:
        return "space-y-2";
    }
  };

  const sectionHeadingClass = (tone: MdSection["tone"]) => {
    switch (tone) {
      case "vocab":
        return dark ? "text-indigo-200" : "text-indigo-900";
      case "rules":
        return dark ? "text-sky-200" : "text-sky-900";
      case "example":
        return dark ? "text-emerald-300" : "text-emerald-900";
      case "watchout":
        return dark ? "text-amber-300" : "text-amber-900";
      default:
        return dark ? "text-slate-100" : "text-slate-900";
    }
  };

  const renderBlock = (
    block: MdBlock,
    idx: number,
    sectionTone: MdSection["tone"]
  ) => {
    switch (block.kind) {
      case "h3":
        return (
          <h4
            key={idx}
            className={`text-xs sm:text-sm font-bold pt-1 ${
              sectionTone === "watchout"
                ? dark
                  ? "text-amber-200"
                  : "text-amber-900"
                : dark
                ? "text-slate-100"
                : "text-slate-800"
            }`}
          >
            <RichInline text={block.text} dark={dark} />
          </h4>
        );

      case "hr":
        return (
          <hr
            key={idx}
            className={dark ? "border-slate-700/80" : "border-slate-200"}
          />
        );

      case "math":
        return (
          <div
            key={idx}
            className={`overflow-x-auto rounded-lg border px-3 py-2 text-sm sm:text-base ${
              dark
                ? "border-slate-700/80 bg-slate-950/60 text-blue-300"
                : "border-slate-200/80 bg-white/95 text-blue-900"
            }`}
          >
            <SaLatexMath
              content={sanitizeLatexForSaMath(block.tex)}
              displayMode
            />
          </div>
        );

      case "table":
        return (
          <MarkdownTableBlock
            key={idx}
            headers={block.headers}
            alignments={block.alignments}
            rows={block.rows}
            dark={dark}
            variant="lesson"
          />
        );

      case "ul":
        return (
          <ul
            key={idx}
            className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm leading-relaxed"
          >
            {block.items.map((item, li) => (
              <li key={li} className="space-y-1">
                <div>
                  <RichInline text={item.text} dark={dark} />
                </div>
                {item.mathBlocks.map((m, mi) => (
                  <div
                    key={mi}
                    className={`overflow-x-auto rounded-lg border px-2.5 py-1.5 my-1 ${
                      dark
                        ? "border-slate-700/80 bg-slate-950/60 text-blue-300"
                        : "border-slate-200/80 bg-white/95 text-blue-900"
                    }`}
                  >
                    <SaLatexMath
                      content={sanitizeLatexForSaMath(m)}
                      displayMode
                    />
                  </div>
                ))}
                {item.subBullets.length > 0 && (
                  <ul className="list-[circle] pl-4 space-y-1">
                    {item.subBullets.map((sb, si) => (
                      <li key={si}>
                        <RichInline text={sb} dark={dark} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        );

      case "ol":
        return (
          <ol
            key={idx}
            className="list-decimal pl-5 space-y-1.5 text-xs sm:text-sm leading-relaxed"
          >
            {block.items.map((item, li) => (
              <li key={li} className="space-y-1">
                <div>
                  <RichInline text={item.text} dark={dark} />
                </div>
                {item.mathBlocks.map((m, mi) => (
                  <div
                    key={mi}
                    className={`overflow-x-auto rounded-lg border px-2.5 py-1.5 my-1 ${
                      dark
                        ? "border-slate-700/80 bg-slate-950/60 text-blue-300"
                        : "border-slate-200/80 bg-white/95 text-blue-900"
                    }`}
                  >
                    <SaLatexMath
                      content={sanitizeLatexForSaMath(m)}
                      displayMode
                    />
                  </div>
                ))}
                {item.subBullets.length > 0 && (
                  <ul className="list-disc pl-4 space-y-1">
                    {item.subBullets.map((sb, si) => (
                      <li key={si}>
                        <RichInline text={sb} dark={dark} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        );

      case "paragraph":
        return (
          <p
            key={idx}
            className="text-xs sm:text-sm leading-relaxed space-y-1 overflow-x-auto max-w-full"
          >
            {block.lines.map((line, li) => (
              <React.Fragment key={li}>
                {li > 0 && <br />}
                <RichInline text={line} dark={dark} />
              </React.Fragment>
            ))}
          </p>
        );
    }
  };

  const renderSection = (section: MdSection, sIdx: number) => (
    <section
      key={sIdx}
      className={`min-w-0 ${sectionWrapperClass(section.tone)}`}
    >
      {section.heading && (
        <div className="flex items-center gap-2 border-b border-current/10 pb-1.5">
          {section.tone === "watchout" && (
            <span aria-hidden className="text-sm">
              ⚠
            </span>
          )}
          <h3
            className={`text-sm sm:text-base font-bold ${sectionHeadingClass(
              section.tone
            )}`}
          >
            <RichInline text={section.heading} dark={dark} />
          </h3>
        </div>
      )}
      <div className="space-y-2">
        {section.blocks.map((block, bIdx) =>
          renderBlock(block, bIdx, section.tone)
        )}
      </div>
    </section>
  );

  const showKeyCardControls = keyCards.length > 1;
  const activeCard = keyCards[activeCardIdx] ?? keyCards[0];

  return (
    <div className="space-y-3" data-testid="lesson-markdown-content">
      {showKeyCardControls && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Stepped Key Card Pill Tabs */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="tablist"
            aria-label="Lesson key cards"
          >
            {keyCards.map((card, idx) => {
              const isSelected =
                displayMode === "CARDS" && idx === activeCardIdx;
              return (
                <button
                  key={card.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => {
                    setDisplayMode("CARDS");
                    setActiveCardIdx(idx);
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    isSelected
                      ? card.tone === "watchout"
                        ? "border-amber-500 bg-amber-600 text-white shadow-2xs"
                        : "border-indigo-500 bg-indigo-600 text-white shadow-2xs"
                      : dark
                      ? "border-slate-700 bg-slate-800/80 text-slate-300 hover:border-indigo-400 hover:text-white"
                      : "border-slate-300/80 bg-white/90 text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
                  }`}
                >
                  {idx + 1}. {card.label}
                </button>
              );
            })}
          </div>

          {/* Secondary Full Page toggle */}
          <button
            type="button"
            onClick={() =>
              setDisplayMode((m) => (m === "CARDS" ? "FULL_PAGE" : "CARDS"))
            }
            data-testid="lesson-full-page-toggle"
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              displayMode === "FULL_PAGE"
                ? dark
                  ? "border-indigo-500 bg-indigo-950 text-indigo-200"
                  : "border-indigo-300 bg-indigo-50 text-indigo-800"
                : dark
                ? "border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white"
                : "border-slate-300/80 bg-white/80 text-slate-600 hover:bg-slate-100"
            }`}
          >
            {displayMode === "FULL_PAGE" ? "Key Cards View" : "Full Page"}
          </button>
        </div>
      )}

      {displayMode === "CARDS" && showKeyCardControls && activeCard ? (
        <div className="space-y-3" data-testid={`key-card-${activeCard.id}`}>
          <div className="space-y-3">
            {activeCard.sections.map((sec, sIdx) => renderSection(sec, sIdx))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={activeCardIdx <= 0}
              onClick={() => setActiveCardIdx(activeCardIdx - 1)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
                dark
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-400"
                  : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50"
              }`}
            >
              &larr; Previous Card
            </button>
            <span className="text-[11px] font-semibold opacity-70 tabular-nums">
              Card {activeCardIdx + 1} of {keyCards.length}
            </span>
            <button
              type="button"
              disabled={activeCardIdx >= keyCards.length - 1}
              onClick={() => setActiveCardIdx(activeCardIdx + 1)}
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:cursor-not-allowed disabled:opacity-35"
            >
              Next Card &rarr;
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3.5">
          {sections.map((section, sIdx) => renderSection(section, sIdx))}
        </div>
      )}
    </div>
  );
};

export default LessonMarkdownRenderer;
