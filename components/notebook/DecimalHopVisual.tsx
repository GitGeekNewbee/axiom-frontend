"use client";

import React, { useId } from "react";
import type { DecimalHopSpec, NotebookStep } from "./types";

export interface DecimalHopVisualProps {
  numberStr: string;
  direction?: "left" | "right";
  hops?: number;
  dark?: boolean;
  /** Render the final completed diagram immediately (used for already-finished steps / Show All). */
  instant?: boolean;
  /** Delay before the first hop arc starts drawing (ms). */
  startDelayMs?: number;
  /** Playback speed multiplier synced with the notebook playhead. */
  speed?: 1 | 1.5;
}

interface DigitGlyph {
  char: string;
  x: number;
}

interface HopArc {
  d: string;
  length: number;
  fromX: number;
  toX: number;
}

export interface DecimalHopLayout {
  width: number;
  height: number;
  baselineY: number;
  arcStartY: number;
  direction: "left" | "right";
  digits: DigitGlyph[];
  startX: number;
  targetX: number;
  showStartComma: boolean;
  startCommaX: number;
  startCommaMuted: boolean;
  arcs: HopArc[];
  braceD: string;
  braceLength: number;
  midX: number;
  hopCount: number;
  formattedDisplay: string;
}

const DIGIT_W = 26;
const GROUP_GAP = 10;
const COMMA_GAP = 12;
const PAD_X = 28;
const BASELINE_Y = 54;
const ARC_START_Y = 61;
const ARC_CONTROL_Y = 81;
const SVG_HEIGHT = 124;
const HOP_MS = 350;

function sampleQuadLength(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  steps = 20
): number {
  let len = 0;
  let px = x0;
  let py = y0;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const nx = u * u * x0 + 2 * u * t * cx + t * t * x1;
    const ny = u * u * y0 + 2 * u * t * cy + t * t * y1;
    len += Math.hypot(nx - px, ny - py);
    px = nx;
    py = ny;
  }
  return len;
}

function buildBrace(leftX: number, rightX: number): { d: string; length: number; midX: number } {
  const span = rightX - leftX;
  const midX = (leftX + rightX) / 2;
  const topY = 85;
  const midY = 93;
  const tipY = 100;
  const r = Math.min(8, span / 4);

  const d = [
    `M ${leftX} ${topY}`,
    `Q ${leftX} ${midY} ${leftX + r} ${midY}`,
    `L ${midX - r} ${midY}`,
    `Q ${midX} ${midY} ${midX} ${tipY}`,
    `Q ${midX} ${midY} ${midX + r} ${midY}`,
    `L ${rightX - r} ${midY}`,
    `Q ${rightX} ${midY} ${rightX} ${topY}`,
  ].join(" ");

  const segLeft = Math.max(0, midX - r - (leftX + r));
  const segRight = Math.max(0, rightX - r - (midX + r));
  const q1 = sampleQuadLength(leftX, topY, leftX, midY, leftX + r, midY, 12);
  const q2 = sampleQuadLength(midX - r, midY, midX, midY, midX, tipY, 12);
  const q3 = sampleQuadLength(midX, tipY, midX, midY, midX + r, midY, 12);
  const q4 = sampleQuadLength(rightX - r, midY, rightX, midY, rightX, topY, 12);

  return {
    d,
    length: Math.ceil(q1 + segLeft + q2 + q3 + segRight + q4) + 4,
    midX,
  };
}

function formatCapsDisplay(intDigits: string, fracDigits: string): string {
  const grouped = intDigits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return fracDigits ? `${grouped},${fracDigits}` : grouped;
}

/**
 * Compute deterministic SVG coordinates, hop arcs, and curly-brace path
 * for a South African CAPS ordinary number or small decimal.
 */
export function parseDecimalHopLayout(
  numberStr: string,
  direction?: "left" | "right",
  hopsOverride?: number
): DecimalHopLayout | null {
  if (!numberStr) return null;

  const clean = numberStr
    .replace(/\$/g, "")
    .replace(/\\,/g, "")
    .replace(/\\ /g, "")
    .replace(/[\s\u00a0\u202f]/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/\./g, ",")
    .replace(/^[+-]/, "");

  const parts = clean.split(",");
  if (parts.length > 2) return null;

  const rawInt = parts[0] ?? "";
  const rawFrac = parts[1] ?? "";
  if (!/^\d+$/.test(rawInt)) return null;
  if (parts.length === 2 && !/^\d+$/.test(rawFrac)) return null;

  const strippedInt = rawInt.replace(/^0+/, "") || "0";
  const inferredDir: "left" | "right" =
    direction ?? (strippedInt === "0" && rawFrac.length > 0 ? "right" : "left");

  const digits: DigitGlyph[] = [];
  const boundaryX: number[] = [];
  let cursorX = PAD_X;

  if (inferredDir === "left") {
    const intDigits = strippedInt.split("");
    const n = intDigits.length;
    if (n < 2) return null;

    for (let i = 0; i < n; i++) {
      digits.push({ char: intDigits[i], x: cursorX + DIGIT_W / 2 });
      cursorX += DIGIT_W;
      if (i < n - 1) {
        if (n >= 4 && (n - 1 - i) % 3 === 0) {
          boundaryX[i + 1] = cursorX + GROUP_GAP / 2;
          cursorX += GROUP_GAP;
        } else {
          boundaryX[i + 1] = cursorX;
        }
      }
    }

    const hasExistingComma = parts.length === 2 && rawFrac.length > 0;
    let startCommaX: number;
    if (hasExistingComma) {
      startCommaX = cursorX + COMMA_GAP / 2;
      boundaryX[n] = startCommaX;
      cursorX += COMMA_GAP;
      for (let j = 0; j < rawFrac.length; j++) {
        digits.push({ char: rawFrac[j], x: cursorX + DIGIT_W / 2 });
        cursorX += DIGIT_W;
      }
    } else {
      startCommaX = cursorX + 4;
      boundaryX[n] = startCommaX;
    }

    const startIdx = n;
    const requestedHops =
      typeof hopsOverride === "number" && hopsOverride >= 1 && hopsOverride <= n - 1
        ? Math.round(hopsOverride)
        : n - 1;
    const targetIdx = n - requestedHops;
    const startX = boundaryX[startIdx];
    const targetX = boundaryX[targetIdx];

    const arcs: HopArc[] = [];
    for (let h = startIdx; h >= targetIdx + 1; h--) {
      const fromX = boundaryX[h];
      const toX = boundaryX[h - 1];
      const cx = (fromX + toX) / 2;
      const d = `M ${fromX} ${ARC_START_Y} Q ${cx} ${ARC_CONTROL_Y} ${toX} ${ARC_START_Y}`;
      const length = Math.ceil(sampleQuadLength(fromX, ARC_START_Y, cx, ARC_CONTROL_Y, toX, ARC_START_Y)) + 2;
      arcs.push({ d, length, fromX, toX });
    }

    if (arcs.length === 0) return null;

    const leftX = Math.min(startX, targetX);
    const rightX = Math.max(startX, targetX);
    const brace = buildBrace(leftX, rightX);
    const width = Math.max(cursorX, startX + 8, targetX + 8) + PAD_X;

    return {
      width,
      height: SVG_HEIGHT,
      baselineY: BASELINE_Y,
      arcStartY: ARC_START_Y,
      direction: "left",
      digits,
      startX,
      targetX,
      showStartComma: true,
      startCommaX,
      startCommaMuted: !hasExistingComma,
      arcs,
      braceD: brace.d,
      braceLength: brace.length,
      midX: brace.midX,
      hopCount: arcs.length,
      formattedDisplay: formatCapsDisplay(strippedInt, rawFrac),
    };
  }

  // Case B: Small decimal (0,00042 -> right)
  if (!rawFrac.length) return null;
  const fracDigits = rawFrac.split("");
  const nzIdx = fracDigits.findIndex((ch) => ch !== "0");
  if (nzIdx < 0) return null;

  digits.push({ char: "0", x: cursorX + DIGIT_W / 2 });
  cursorX += DIGIT_W;

  const startCommaX = cursorX + COMMA_GAP / 2;
  boundaryX[0] = startCommaX;
  cursorX += COMMA_GAP;

  const m = fracDigits.length;
  for (let j = 0; j < m; j++) {
    digits.push({ char: fracDigits[j], x: cursorX + DIGIT_W / 2 });
    cursorX += DIGIT_W;
    boundaryX[j + 1] = j === m - 1 ? cursorX + 4 : cursorX;
  }

  const maxHops = m;
  const targetIdx =
    typeof hopsOverride === "number" && hopsOverride >= 1 && hopsOverride <= maxHops
      ? Math.round(hopsOverride)
      : nzIdx + 1;

  const startX = boundaryX[0];
  const targetX = boundaryX[targetIdx];

  const arcs: HopArc[] = [];
  for (let h = 0; h < targetIdx; h++) {
    const fromX = boundaryX[h];
    const toX = boundaryX[h + 1];
    const cx = (fromX + toX) / 2;
    const d = `M ${fromX} ${ARC_START_Y} Q ${cx} ${ARC_CONTROL_Y} ${toX} ${ARC_START_Y}`;
    const length = Math.ceil(sampleQuadLength(fromX, ARC_START_Y, cx, ARC_CONTROL_Y, toX, ARC_START_Y)) + 2;
    arcs.push({ d, length, fromX, toX });
  }

  if (arcs.length === 0) return null;

  const leftX = Math.min(startX, targetX);
  const rightX = Math.max(startX, targetX);
  const brace = buildBrace(leftX, rightX);
  const width = Math.max(cursorX, startX + 8, targetX + 8) + PAD_X;

  return {
    width,
    height: SVG_HEIGHT,
    baselineY: BASELINE_Y,
    arcStartY: ARC_START_Y,
    direction: "right",
    digits,
    startX,
    targetX,
    showStartComma: true,
    startCommaX,
    startCommaMuted: false,
    arcs,
    braceD: brace.d,
    braceLength: brace.length,
    midX: brace.midX,
    hopCount: arcs.length,
    formattedDisplay: formatCapsDisplay("0", rawFrac),
  };
}

/**
 * Automatically detect whether a Teacher's Notebook step represents the
 * comma-hopping step for scientific notation (`gr8_nor_012` / `gr9_nor_009`).
 */
export function detectDecimalHopSpec({
  nodeId,
  promptLatex,
  step,
  isFinalAnswer,
}: {
  nodeId: string;
  promptLatex: string;
  step: NotebookStep;
  isFinalAnswer: boolean;
}): DecimalHopSpec | null {
  if (isFinalAnswer) return null;
  if (step.hop_visual) return step.hop_visual;
  if (nodeId !== "gr8_nor_012" && nodeId !== "gr9_nor_009") return null;

  const badgeText = step.margin_badge?.text ?? "";
  if (/ordinary\s+(whole|decimal)/i.test(promptLatex)) return null;
  if (/\b(expand|divide)\b/i.test(badgeText)) return null;
  if (/same\s+base|add\s+powers/i.test(badgeText)) return null;

  const expShort = step.explanation_short ?? "";
  const hasHopBadge = /move\s+comma\s+\d+\s+(left|right)/i.test(badgeText);
  const hasHopStep =
    /hopped?\s+(left|right)|places?\s+(left|right)/i.test(expShort) &&
    /(?:n\s*=|10\^\{|\\times\s*10)/.test(step.step_latex);

  if (!hasHopBadge && !hasHopStep) return null;

  const mathMatches = [...promptLatex.matchAll(/\$([^$]+)\$/g)];
  for (const match of mathMatches) {
    const tex = match[1].trim();

    const largeMatch = tex.match(/^\s*(\d+(?:\\,\d{3})+|\d{2,})\s*$/);
    if (largeMatch) {
      const candidate: DecimalHopSpec = { numberStr: largeMatch[1], direction: "left" };
      const layout = parseDecimalHopLayout(candidate.numberStr, candidate.direction);
      if (layout && layout.hopCount >= 1 && layout.hopCount <= 12) {
        return candidate;
      }
    }

    const smallMatch = tex.match(/^\s*(0(?:,|\{,\})0*[1-9]\d*)\s*$/);
    if (smallMatch) {
      const candidate: DecimalHopSpec = { numberStr: smallMatch[1], direction: "right" };
      const layout = parseDecimalHopLayout(candidate.numberStr, candidate.direction);
      if (layout && layout.hopCount >= 1 && layout.hopCount <= 12) {
        return candidate;
      }
    }

    const renormMatch = tex.match(/^\s*(\d+(?:(?:,|\{,\})\d+)?)\s*\\times\s*10\^/);
    if (renormMatch) {
      const rawCoeff = renormMatch[1];
      const normCoeff = rawCoeff.replace(/\{,\}/g, ",");
      const dir: "left" | "right" | null = normCoeff.startsWith("0,")
        ? "right"
        : Number(normCoeff.replace(",", ".")) >= 10
        ? "left"
        : null;
      if (dir) {
        const candidate: DecimalHopSpec = { numberStr: rawCoeff, direction: dir };
        const layout = parseDecimalHopLayout(candidate.numberStr, candidate.direction);
        if (layout && layout.hopCount >= 1 && layout.hopCount <= 12) {
          return candidate;
        }
      }
    }
  }

  return null;
}

export const DecimalHopVisual: React.FC<DecimalHopVisualProps> = ({
  numberStr,
  direction,
  hops,
  dark = false,
  instant = false,
  startDelayMs = 250,
  speed = 1,
}) => {
  const rawId = useId();
  const glowId = `hop-dot-glow-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const layout = parseDecimalHopLayout(numberStr, direction, hops);
  if (!layout) return null;

  const digitColor = dark ? "#f8fafc" : "#0f172a";
  const startColor = dark ? "#94a3b8" : "#64748b";
  const redInk = dark ? "#f87171" : "#dc2626";
  const cardSurface = dark
    ? "border-slate-700/80 bg-slate-950/60"
    : "border-slate-200/80 bg-white/85";

  const scale = (ms: number) => Math.round(ms / speed);
  const hopMs = scale(HOP_MS);
  const startDelay = scale(startDelayMs);
  const hopsEndMs = startDelay + layout.arcs.length * hopMs;
  const arrowShaftD = `M ${layout.targetX} 8 L ${layout.targetX} 29`;
  const arrowHeadD = `M ${layout.targetX - 5} 23 L ${layout.targetX} 30 L ${layout.targetX + 5} 23`;

  const placeLabel = layout.hopCount === 1 ? "place" : "places";
  const ariaLabel = `Decimal comma hopping ${layout.hopCount} ${placeLabel} ${layout.direction} on ${layout.formattedDisplay}`;

  return (
    <div className={`rounded-lg border px-2.5 py-2 inline-block max-w-full ${cardSurface}`}>
      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="w-full h-auto block select-none"
        style={{ maxWidth: `${layout.width}px` }}
        role="img"
        aria-label={ariaLabel}
      >
        <defs>
          <radialGradient id={glowId} cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor={redInk} stopOpacity={0.75} />
            <stop offset="45%" stopColor={redInk} stopOpacity={0.32} />
            <stop offset="100%" stopColor={redInk} stopOpacity={0} />
          </radialGradient>
        </defs>

        {/* Digits in clean CAPS spacing */}
        {layout.digits.map((glyph, idx) => (
          <text
            key={idx}
            x={glyph.x}
            y={layout.baselineY}
            textAnchor="middle"
            fill={digitColor}
            fontSize={28}
            fontWeight={700}
            fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          >
            {glyph.char}
          </text>
        ))}

        {/* Starting comma position */}
        {layout.showStartComma && (
          <text
            x={layout.startCommaX}
            y={layout.baselineY + 1}
            textAnchor="middle"
            fill={startColor}
            opacity={layout.startCommaMuted ? 0.72 : 1}
            fontSize={26}
            fontWeight={700}
            fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          >
            ,
          </text>
        )}
        <circle
          cx={layout.startX}
          cy={layout.arcStartY}
          r={2.8}
          fill={startColor}
          opacity={0.85}
        />

        {/* Red hop arcs drawn one-by-one */}
        {layout.arcs.map((arc, idx) => {
          const delay = startDelay + idx * hopMs;
          return (
            <path
              key={idx}
              d={arc.d}
              fill="none"
              stroke={redInk}
              strokeWidth={2.25}
              strokeLinecap="round"
              className={instant ? undefined : "axiom-svg-draw"}
              strokeDasharray={instant ? undefined : arc.length}
              strokeDashoffset={instant ? undefined : arc.length}
              style={
                instant
                  ? undefined
                  : ({
                      "--dash-len": `${arc.length}`,
                      "--draw-ms": `${hopMs}ms`,
                      "--draw-delay": `${delay}ms`,
                    } as React.CSSProperties)
              }
            />
          );
        })}

        {/* Minimal glowing red pen-tip dot tracking each active hop arc */}
        {!instant &&
          layout.arcs.map((arc, idx) => {
            const delay = startDelay + idx * hopMs;
            return (
              <g
                key={`dot-${idx}`}
                transform={`translate(${arc.fromX}, ${layout.arcStartY})`}
              >
                <g
                  className="axiom-svg-hop-dot"
                  style={
                    {
                      "--hop-dx": `${arc.toX - arc.fromX}px`,
                      "--draw-ms": `${hopMs}ms`,
                      "--draw-delay": `${delay}ms`,
                    } as React.CSSProperties
                  }
                >
                  <circle cx={0} cy={0} r={9} fill={`url(#${glowId})`} />
                  <circle cx={0} cy={0} r={3.6} fill={redInk} />
                </g>
              </g>
            );
          })}

        {/* Destination comma + subtle landing dot */}
        <text
          x={layout.targetX}
          y={layout.baselineY + 2}
          textAnchor="middle"
          fill={redInk}
          fontSize={26}
          fontWeight={800}
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          className={instant ? undefined : "axiom-svg-fade"}
          style={
            instant
              ? undefined
              : ({
                  "--fade-ms": `${scale(240)}ms`,
                  "--fade-delay": `${hopsEndMs + scale(160)}ms`,
                } as React.CSSProperties)
          }
        >
          ,
        </text>
        <circle
          cx={layout.targetX}
          cy={layout.arcStartY}
          r={2.8}
          fill={redInk}
          className={instant ? undefined : "axiom-svg-fade"}
          style={
            instant
              ? undefined
              : ({
                  "--fade-ms": `${scale(240)}ms`,
                  "--fade-delay": `${hopsEndMs + scale(160)}ms`,
                } as React.CSSProperties)
          }
        />

        {/* Destination arrow above the new comma position */}
        <path
          d={arrowShaftD}
          fill="none"
          stroke={redInk}
          strokeWidth={2.2}
          strokeLinecap="round"
          className={instant ? undefined : "axiom-svg-draw"}
          strokeDasharray={instant ? undefined : 24}
          strokeDashoffset={instant ? undefined : 24}
          style={
            instant
              ? undefined
              : ({
                  "--dash-len": "24",
                  "--draw-ms": `${scale(240)}ms`,
                  "--draw-delay": `${hopsEndMs + scale(40)}ms`,
                } as React.CSSProperties)
          }
        />
        <path
          d={arrowHeadD}
          fill="none"
          stroke={redInk}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={instant ? undefined : "axiom-svg-draw"}
          strokeDasharray={instant ? undefined : 20}
          strokeDashoffset={instant ? undefined : 20}
          style={
            instant
              ? undefined
              : ({
                  "--dash-len": "20",
                  "--draw-ms": `${scale(180)}ms`,
                  "--draw-delay": `${hopsEndMs + scale(220)}ms`,
                } as React.CSSProperties)
          }
        />

        {/* Curly brace underneath */}
        <path
          d={layout.braceD}
          fill="none"
          stroke={redInk}
          strokeOpacity={0.85}
          strokeWidth={1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          className={instant ? undefined : "axiom-svg-draw"}
          strokeDasharray={instant ? undefined : layout.braceLength}
          strokeDashoffset={instant ? undefined : layout.braceLength}
          style={
            instant
              ? undefined
              : ({
                  "--dash-len": `${layout.braceLength}`,
                  "--draw-ms": `${scale(400)}ms`,
                  "--draw-delay": `${hopsEndMs + scale(160)}ms`,
                } as React.CSSProperties)
          }
        />

        {/* Total hop count underneath brace */}
        <text
          x={layout.midX}
          y={117}
          textAnchor="middle"
          fill={redInk}
          fontSize={16}
          fontWeight={700}
          fontFamily="ui-sans-serif, system-ui, -apple-system, sans-serif"
          className={instant ? undefined : "axiom-svg-fade"}
          style={
            instant
              ? undefined
              : ({
                  "--fade-ms": `${scale(260)}ms`,
                  "--fade-delay": `${hopsEndMs + scale(440)}ms`,
                } as React.CSSProperties)
          }
        >
          {layout.hopCount}
        </text>
      </svg>
    </div>
  );
};

export default DecimalHopVisual;
