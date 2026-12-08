"use client";

import React, { useMemo } from "react";
import { SaLatexMath } from "../LessonPlayer";
import {
  MarkdownTableBlock,
  splitContentWithMarkdownTables,
  splitTrailingPromptEquation,
} from "./LessonMarkdownRenderer";
import type { EalTokenDef } from "./types";

/** Default glossary used when the backend sends no eal_tokens. */
export const DEFAULT_GLOSSARY: EalTokenDef[] = [
  {
    term: "scientific notation",
    definition: "A short way to write very big or small numbers as a × 10ⁿ, with 1 ≤ a < 10.",
    visual_cue_latex: "$3\\,200 = 3{,}2 \\times 10^{3}$",
  },
  { term: "co-interior", definition: "Angles between parallel lines on the same side of the transversal; they add up to 180°." },
  { term: "deduce", definition: "Work out a new fact from facts you already know." },
  { term: "evaluate", definition: "Find the number value of an expression." },
  { term: "simplify", definition: "Rewrite in a shorter, neater form with the same value." },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface EalPromptProps {
  content: string;
  tokens?: EalTokenDef[] | null;
  onSelect: (t: EalTokenDef) => void;
  dark?: boolean;
}

/** Renders a prompt with math via KaTeX, Markdown tables, and register words as tap-to-define tokens. */
export const EalPrompt: React.FC<EalPromptProps> = ({
  content,
  tokens,
  onSelect,
  dark = false,
}) => {
  const defs = useMemo(() => {
    const source = tokens && tokens.length > 0 ? tokens : DEFAULT_GLOSSARY;
    return source
      .filter((d) => d && typeof d.term === "string" && d.term.trim().length > 0)
      .sort((a, b) => b.term.trim().length - a.term.trim().length);
  }, [tokens]);

  const defMap = useMemo(() => {
    const map = new Map<string, EalTokenDef>();
    for (const d of defs) {
      map.set(d.term.trim().toLowerCase(), d);
    }
    return map;
  }, [defs]);

  const wordRe = useMemo(() => {
    if (defs.length === 0) return null;
    return new RegExp(
      `\\b(${defs.map((d) => escapeRe(d.term.trim())).join("|")})\\b`,
      "gi"
    );
  }, [defs]);

  const blocks = useMemo(
    () => splitContentWithMarkdownTables(content),
    [content]
  );

  const renderInlineLine = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g);
    return parts.map((part, i) => {
      if (!part) return null;
      if (part.startsWith("$")) {
        return <SaLatexMath key={`${keyPrefix}-${i}`} content={part} />;
      }
      if (!wordRe) {
        return <SaLatexMath key={`${keyPrefix}-${i}`} content={part} />;
      }
      return (
        <span key={`${keyPrefix}-${i}`}>
          {part.split(wordRe).map((chunk, j) => {
            if (!chunk) return null;
            const def = defMap.get(chunk.toLowerCase());
            if (!def) return <SaLatexMath key={j} content={chunk} />;
            return (
              <button
                key={j}
                type="button"
                onClick={() => onSelect(def)}
                title="Tap to see what this means"
                className={`underline decoration-dotted decoration-2 underline-offset-4 rounded-sm cursor-pointer ${
                  dark
                    ? "decoration-indigo-400 text-indigo-300 hover:bg-indigo-950/70"
                    : "decoration-indigo-500 text-indigo-900 hover:bg-indigo-50"
                }`}
              >
                {chunk}
              </button>
            );
          })}
        </span>
      );
    });
  };

  const renderInlineSegment = (segmentText: string, keyPrefix: string) => {
    const lines = segmentText.split("\n");
    return lines.map((line, lineIdx) => {
      const split = splitTrailingPromptEquation(line);
      if (split) {
        return (
          <div
            key={`${keyPrefix}-l${lineIdx}`}
            className={lineIdx > 0 ? "mt-1.5" : ""}
          >
            <div className="leading-relaxed">
              {renderInlineLine(split.lead, `${keyPrefix}-l${lineIdx}-lead`)}
            </div>
            <div
              data-testid="prompt-equation-line"
              className="mt-2 overflow-x-auto overflow-y-hidden py-1.5 leading-normal"
            >
              <span className="inline-block whitespace-nowrap">
                <SaLatexMath content={split.equation} />
              </span>
            </div>
          </div>
        );
      }
      return (
        <div key={`${keyPrefix}-l${lineIdx}`} className="leading-relaxed">
          {renderInlineLine(line, `${keyPrefix}-l${lineIdx}`)}
        </div>
      );
    });
  };

  if (blocks.length === 0) return null;

  if (blocks.length === 1 && blocks[0].kind === "text") {
    return (
      <div className="leading-relaxed">
        {renderInlineSegment(blocks[0].text, "single")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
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
          <div key={idx} className="leading-relaxed">
            {renderInlineSegment(block.text, `b${idx}`)}
          </div>
        )
      )}
    </div>
  );
};
