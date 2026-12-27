import { validateCartesianDiagramSpec } from "@/lib/cartesianSpec";
import {
  getWave6NodeTitle,
  type CartesianWorkbenchItem,
  type Wave6NodeId,
} from "./wave6Fixtures";

function matchFenceOpen(
  trimmedLine: string
): { fenceLen: number; lang: string } | null {
  const m = trimmedLine.match(/^(`{3,})\s*([^\s`]*)\s*$/);
  if (!m) return null;
  return { fenceLen: m[1].length, lang: m[2].toLowerCase() };
}

function isFenceClose(trimmedLine: string, fenceLen: number): boolean {
  const m = trimmedLine.match(/^(`{3,})\s*$/);
  return Boolean(m && m[1].length >= fenceLen);
}

/**
 * Extract every ```cartesian-diagram fenced JSON block from a lesson Markdown document,
 * mirroring the fenced-block rules used in `LessonMarkdownRenderer.tsx` (including
 * blocks nested inside blockquotes) and validating each payload through the exact
 * production `validateCartesianDiagramSpec` validator.
 */
export function extractCartesianDiagramsFromMarkdown(
  nodeId: Wave6NodeId,
  markdown: string
): CartesianWorkbenchItem[] {
  if (!markdown || !markdown.trim()) {
    return [];
  }

  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const rawBlocks: string[] = [];

  let i = 0;
  while (i < lines.length) {
    // Strip optional blockquote prefixes so diagrams inside callout/worked-example
    // blockquotes are also discovered cleanly.
    const trimmed = lines[i].trim().replace(/^(?:>\s*)+/, "");
    const fenceOpen = matchFenceOpen(trimmed);
    if (!fenceOpen) {
      i += 1;
      continue;
    }

    const bodyLines: string[] = [];
    i += 1;
    while (i < lines.length) {
      const innerLine = lines[i].trim().replace(/^(?:>\s*)+/, "");
      if (isFenceClose(innerLine, fenceOpen.fenceLen)) {
        i += 1;
        break;
      }
      bodyLines.push(lines[i].replace(/^\s*(?:>\s?)+/, ""));
      i += 1;
    }

    if (fenceOpen.lang === "cartesian-diagram") {
      rawBlocks.push(bodyLines.join("\n").trim());
    }
  }

  const nodeTitle = getWave6NodeTitle(nodeId);
  const total = rawBlocks.length;

  return rawBlocks.map((rawJson, idx) => {
    const diagramIndex = idx + 1;
    const baseItem = {
      id: `live-${nodeId}-${diagramIndex}`,
      nodeId,
      nodeTitle,
      diagramIndex,
      diagramTotal: total,
      source: "live" as const,
      rawJson,
    };

    if (!rawJson) {
      return {
        ...baseItem,
        title: `${nodeId} · Diagram ${diagramIndex}`,
        spec: null,
        validationError: "Empty cartesian-diagram JSON block.",
      };
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch (err: unknown) {
      const detail = err instanceof Error ? err.message : "Malformed JSON.";
      return {
        ...baseItem,
        title: `${nodeId} · Diagram ${diagramIndex}`,
        spec: null,
        validationError: `Malformed JSON: ${detail}`,
      };
    }

    const result = validateCartesianDiagramSpec(parsed);
    if (!result.ok) {
      return {
        ...baseItem,
        title: `${nodeId} · Diagram ${diagramIndex}`,
        spec: null,
        validationError: result.error,
      };
    }

    const formattedJson = JSON.stringify(result.spec, null, 2);
    return {
      ...baseItem,
      title: result.spec.caption || `${nodeTitle} — Diagram ${diagramIndex}`,
      spec: result.spec,
      rawJson: formattedJson,
      validationError: null,
    };
  });
}
