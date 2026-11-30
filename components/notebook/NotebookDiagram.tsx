"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { GeometryCanvas, type VisualPayload } from "../LessonPlayer";

interface NotebookDiagramProps {
  visualPayload?: VisualPayload | null;
  /** Vertex name to highlight for the active step (JSXGraph anchor point). */
  activeAnchor?: string | null;
  /** Callout text attached to the active anchor point. */
  calloutText?: string | null;
}

function plainLabel(latex: string): string {
  return latex
    .replace(/\$/g, "")
    .replace(/\\circ/g, "°")
    .replace(/\\angle/g, "∠")
    .replace(/\\hat\{?([A-Za-z])\}?/g, "$1̂")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[{}]/g, "")
    .replace(/(\d),(\d)/g, "$1,$2")
    .trim();
}

/**
 * JSXGraph board for Euclidean payloads. Callouts are JSXGraph text elements
 * `anchor`-ed to vertex points, so they follow the vertex on resize/zoom.
 * Falls back to the SVG GeometryCanvas when there are no usable coordinates
 * or when JSXGraph fails to load.
 */
export const NotebookDiagram: React.FC<NotebookDiagramProps> = ({
  visualPayload,
  activeAnchor,
  calloutText,
}) => {
  const rawId = useId();
  const boxId = `jxg-${rawId.replace(/[^a-zA-Z0-9]/g, "")}`;
  const boardRef = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const pointsRef = useRef<Record<string, any>>({}); // eslint-disable-line @typescript-eslint/no-explicit-any
  const calloutRef = useRef<any>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [failed, setFailed] = useState(false);

  const usable =
    visualPayload?.visual_type === "EUCLIDEAN_SVG" &&
    Object.keys(visualPayload.vertices).length >= 2;

  // Build the board (client-only dynamic import — never touches window on SSR).
  useEffect(() => {
    if (!usable || visualPayload?.visual_type !== "EUCLIDEAN_SVG") return;
    let cancelled = false;
    const payload = visualPayload;

    (async () => {
      try {
        const mod = await import("jsxgraph");
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const JXG: any = (mod as any).default ?? mod;
        if (cancelled || !document.getElementById(boxId)) return;

        const entries = Object.entries(payload.vertices);
        const xs = entries.map(([, [x]]) => x);
        const ys = entries.map(([, [, y]]) => -y); // SVG y-down → math y-up
        const padX = Math.max(30, (Math.max(...xs) - Math.min(...xs)) * 0.25);
        const padY = Math.max(30, (Math.max(...ys) - Math.min(...ys)) * 0.25);

        const board = JXG.JSXGraph.initBoard(boxId, {
          boundingbox: [
            Math.min(...xs) - padX,
            Math.max(...ys) + padY,
            Math.max(...xs) + padX,
            Math.min(...ys) - padY,
          ],
          axis: false,
          grid: false,
          showCopyright: false,
          showNavigation: false,
          keepAspectRatio: true,
          pan: { enabled: false },
          zoom: { enabled: false },
        });

        const pts: Record<string, any> = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
        for (const [name, [x, y]] of entries) {
          pts[name] = board.create("point", [x, -y], {
            name,
            fixed: true,
            size: 3,
            strokeColor: "#0f172a",
            fillColor: "#0f172a",
            label: { fontSize: 14, offset: [8, 8] },
          });
        }
        for (const [a, b] of payload.segments) {
          if (pts[a] && pts[b]) {
            board.create("segment", [pts[a], pts[b]], {
              strokeColor: "#0f172a",
              strokeWidth: 2,
              fixed: true,
              highlight: false,
            });
          }
        }
        // Angle labels attached to their vertex (anchor), offset in screen px.
        for (const [key, latex] of Object.entries(payload.angle_labels_sa)) {
          const base = key.replace(/[^A-Za-z]/g, "");
          const p = pts[key] || pts[base];
          if (!p) continue;
          board.create("text", [0, 0, plainLabel(latex)], {
            anchor: p,
            anchorX: "middle",
            anchorY: "middle",
            offset: [18, -18],
            fontSize: 13,
            strokeColor: "#3730a3",
            fixed: true,
            highlight: false,
          });
        }
        boardRef.current = board;
        pointsRef.current = pts;
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();

    return () => {
      cancelled = true;
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        import("jsxgraph").then((m: any) => {
          const JXG = m.default ?? m;
          if (boardRef.current) JXG.JSXGraph.freeBoard(boardRef.current);
          boardRef.current = null;
          pointsRef.current = {};
          calloutRef.current = null;
        });
      } catch {
        /* noop */
      }
    };
  }, [usable, visualPayload, boxId]);

  // Active-step highlight + anchored callout.
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const pts = pointsRef.current;
    for (const [name, p] of Object.entries(pts)) {
      const on = name === activeAnchor;
      p.setAttribute({
        size: on ? 7 : 3,
        fillColor: on ? "#db2777" : "#0f172a",
        strokeColor: on ? "#db2777" : "#0f172a",
      });
    }
    if (calloutRef.current) {
      board.removeObject(calloutRef.current);
      calloutRef.current = null;
    }
    const anchorPt = activeAnchor ? pts[activeAnchor] : null;
    if (anchorPt && calloutText) {
      calloutRef.current = board.create("text", [0, 0, calloutText], {
        anchor: anchorPt,
        anchorX: "left",
        anchorY: "bottom",
        offset: [10, 12],
        fontSize: 12,
        strokeColor: "#9d174d",
        fixed: true,
        highlight: false,
        cssStyle:
          "background:#fce7f3;border:1px solid #f9a8d4;border-radius:6px;padding:1px 6px;",
      });
    }
    board.update();
  }, [activeAnchor, calloutText]);

  if (!visualPayload) return null;
  if (!usable || failed) {
    return <GeometryCanvas visualPayload={visualPayload} />;
  }

  return (
    <div className="rounded-xl border border-slate-300/60 bg-white/70 p-2 dark:bg-slate-900/40">
      <div
        id={boxId}
        className="jxgbox w-full"
        style={{ aspectRatio: "4 / 3", maxHeight: 280 }}
        role="img"
        aria-label={`Diagram ${visualPayload.visual_type}`}
      />
    </div>
  );
};

export default NotebookDiagram;
