"use client";

import React from "react";
import { SaLatexMath } from "../LessonPlayer";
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

/** Renders a prompt with math via KaTeX and register words as tap-to-define tokens. */
export const EalPrompt: React.FC<EalPromptProps> = ({
  content,
  tokens,
  onSelect,
  dark = false,
}) => {
  const defs = tokens && tokens.length > 0 ? tokens : DEFAULT_GLOSSARY;
  const wordRe = new RegExp(`\\b(${defs.map((d) => escapeRe(d.term)).join("|")})\\b`, "gi");
  const parts = content.split(/(\$\$[\s\S]+?\$\$|\$[^$]+?\$)/g);

  return (
    <span className="leading-relaxed">
      {parts.map((part, i) => {
        if (part.startsWith("$")) return <SaLatexMath key={i} content={part} />;
        return (
          <span key={i}>
            {part.split(wordRe).map((chunk, j) => {
              const def = defs.find((d) => d.term.toLowerCase() === chunk.toLowerCase());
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
      })}
    </span>
  );
};
