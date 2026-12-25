"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  type CompiledBlueprintSummary,
  formatStrandLabel,
  resolveBlueprintTitle,
} from "../LearnerDashboard";
import {
  fetchTeacherClassUnlocks,
  fetchTeacherMastery,
  formatSaNumber,
  formatSaPercent,
  type HeatmapCellStatus,
  type TeacherMasteryResponse,
  updateTeacherClassUnlock,
} from "../../lib/teacherApi";

interface MasteryTabProps {
  grade: number;
  theme: WorkspaceTheme;
  blueprints: CompiledBlueprintSummary[];
  onOpenLearner: (learnerId: string) => void;
  onOpenPrintStudio: (nodeId: string, kp?: number) => void;
}

function inferExamPaper(macroStrand?: string | null, nodeId?: string): string {
  const s = (macroStrand || "").toLowerCase();
  const id = (nodeId || "").toLowerCase();
  if (
    s.includes("space") ||
    s.includes("shape") ||
    s.includes("geometry") ||
    s.includes("measurement") ||
    s.includes("data") ||
    id.startsWith("gr9_ssg_") ||
    id.startsWith("gr9_geo_") ||
    id.startsWith("gr9_mea_") ||
    id.startsWith("gr9_dat_")
  ) {
    return "Paper 2";
  }
  return "Paper 1";
}

function normaliseCellStatus(status?: HeatmapCellStatus): string {
  const s = (status || "LOCKED").toUpperCase();
  if (s === "REVIEW_DUE") return "DUE_REVIEW";
  return s;
}

function cellLabel(status?: HeatmapCellStatus): string {
  switch (normaliseCellStatus(status)) {
    case "MASTERED":
      return "Mastered";
    case "DUE_REVIEW":
      return "Due Review";
    case "IN_PROGRESS":
      return "In Progress";
    case "STRUGGLING":
      return "Struggling";
    case "UNLOCKED":
      return "Unlocked";
    default:
      return "Locked";
  }
}

function cellShortCode(status?: HeatmapCellStatus): string {
  switch (normaliseCellStatus(status)) {
    case "MASTERED":
      return "✓";
    case "DUE_REVIEW":
      return "R";
    case "IN_PROGRESS":
      return "◐";
    case "STRUGGLING":
      return "!";
    case "UNLOCKED":
      return "○";
    default:
      return "—";
  }
}

export const MasteryTab: React.FC<MasteryTabProps> = ({
  grade,
  theme,
  blueprints,
  onOpenLearner,
  onOpenPrintStudio,
}) => {
  const isSlate = theme === "slate";
  const [data, setData] = useState<TeacherMasteryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [paperFilter, setPaperFilter] = useState<"ALL" | "Paper 1" | "Paper 2">(
    "ALL"
  );
  const [strandFilter, setStrandFilter] = useState<string>("ALL");
  const [unlockSearch, setUnlockSearch] = useState<string>("");
  const [showUnlockedOnly, setShowUnlockedOnly] = useState<boolean>(false);
  const [classUnlocksByNode, setClassUnlocksByNode] = useState<
    Record<string, boolean>
  >({});
  const [unlockSavingByNode, setUnlockSavingByNode] = useState<
    Record<string, boolean>
  >({});
  const [unlockNotice, setUnlockNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const cohortKey = "default";

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const [masteryRes, classUnlocksRes] = await Promise.all([
          fetchTeacherMastery({
            grade,
            signal: controller.signal,
          }),
          fetchTeacherClassUnlocks({
            grade,
            cohortKey,
            signal: controller.signal,
          }).catch(() => null),
        ]);
        if (!cancelled) {
          const mergedUnlocks: Record<string, boolean> = {};
          for (const n of masteryRes.nodes) {
            mergedUnlocks[n.node_id] = Boolean(n.teacher_unlocked);
          }
          if (classUnlocksRes) {
            for (const [nid, unlocked] of Object.entries(
              classUnlocksRes.unlocks_by_node
            )) {
              mergedUnlocks[nid] = Boolean(unlocked);
            }
          }
          setClassUnlocksByNode(mergedUnlocks);
          setData({
            ...masteryRes,
            nodes: masteryRes.nodes.map((n) => ({
              ...n,
              teacher_unlocked: Boolean(mergedUnlocks[n.node_id]),
            })),
          });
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
            : "Could not load class mastery overview."
        );
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [grade, refreshTick]);

  const handleToggleClassUnlock = async (
    nodeId: string,
    nodeTitle: string,
    nextUnlocked: boolean
  ) => {
    if (unlockSavingByNode[nodeId]) return;
    const prevUnlocked = Boolean(classUnlocksByNode[nodeId]);

    setUnlockSavingByNode((prev) => ({ ...prev, [nodeId]: true }));
    setUnlockNotice(null);
    setClassUnlocksByNode((prev) => ({ ...prev, [nodeId]: nextUnlocked }));
    setData((prev) =>
      prev
        ? {
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.node_id === nodeId
                ? { ...n, teacher_unlocked: nextUnlocked }
                : n
            ),
          }
        : prev
    );

    try {
      const res = await updateTeacherClassUnlock({
        nodeId,
        unlocked: nextUnlocked,
        grade,
        cohortKey,
      });
      const confirmed = Boolean(res.teacher_unlocked);
      setClassUnlocksByNode((prev) => ({ ...prev, [nodeId]: confirmed }));
      setData((prev) =>
        prev
          ? {
              ...prev,
              nodes: prev.nodes.map((n) =>
                n.node_id === nodeId
                  ? { ...n, teacher_unlocked: confirmed }
                  : n
              ),
            }
          : prev
      );
      setUnlockNotice({
        type: "success",
        message:
          res.message ||
          (confirmed
            ? `${nodeTitle} is now unlocked for Grade ${grade}.`
            : `${nodeTitle} has returned to standard prerequisite order for Grade ${grade}.`),
      });
    } catch (err) {
      setClassUnlocksByNode((prev) => ({ ...prev, [nodeId]: prevUnlocked }));
      setData((prev) =>
        prev
          ? {
              ...prev,
              nodes: prev.nodes.map((n) =>
                n.node_id === nodeId
                  ? { ...n, teacher_unlocked: prevUnlocked }
                  : n
              ),
            }
          : prev
      );
      setUnlockNotice({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : `Could not update class unlock for ${nodeTitle}.`,
      });
    } finally {
      setUnlockSavingByNode((prev) => ({ ...prev, [nodeId]: false }));
    }
  };

  const blueprintById = useMemo(() => {
    const map: Record<string, CompiledBlueprintSummary> = {};
    for (const bp of blueprints) {
      map[bp.node_id] = bp;
    }
    return map;
  }, [blueprints]);

  const strandOptions = useMemo(() => {
    const set = new Map<string, string>();
    for (const s of data?.strands ?? []) {
      const label = formatStrandLabel(s.label || s.macro_strand);
      if (label) set.set(s.macro_strand, label);
    }
    for (const n of data?.nodes ?? []) {
      if (n.macro_strand && !set.has(n.macro_strand)) {
        set.set(n.macro_strand, formatStrandLabel(n.macro_strand, n.node_id));
      }
    }
    return Array.from(set.entries()).map(([key, label]) => ({ key, label }));
  }, [data]);

  const filteredStrands = useMemo(() => {
    return (data?.strands ?? []).filter((s) => {
      const paper = s.exam_paper || inferExamPaper(s.macro_strand);
      if (paperFilter !== "ALL" && paper !== paperFilter) return false;
      if (strandFilter !== "ALL" && s.macro_strand !== strandFilter) return false;
      return true;
    });
  }, [data, paperFilter, strandFilter]);

  const filteredTroubleSpots = useMemo(() => {
    return (data?.trouble_spots ?? []).filter((t) => {
      const bp = blueprintById[t.node_id];
      const strand = t.macro_strand || bp?.macro_strand || "";
      const paper = t.exam_paper || inferExamPaper(strand, t.node_id);
      if (paperFilter !== "ALL" && paper !== paperFilter) return false;
      if (strandFilter !== "ALL" && strand !== strandFilter) return false;
      return true;
    });
  }, [data, blueprintById, paperFilter, strandFilter]);

  const filteredNodes = useMemo(() => {
    const sourceNodes =
      data && data.nodes.length > 0
        ? data.nodes
        : blueprints.map((bp) => ({
            node_id: bp.node_id,
            title: resolveBlueprintTitle(bp),
            topic: bp.topic,
            macro_strand: bp.macro_strand,
            term: bp.term,
            exam_paper: inferExamPaper(bp.macro_strand, bp.node_id),
            teacher_unlocked: Boolean(classUnlocksByNode[bp.node_id]),
          }));

    return sourceNodes
      .map((n) => ({
        ...n,
        teacher_unlocked: Boolean(
          classUnlocksByNode[n.node_id] ?? n.teacher_unlocked
        ),
      }))
      .filter((n) => {
        const bp = blueprintById[n.node_id];
        const strand = n.macro_strand || bp?.macro_strand || "";
        const paper = n.exam_paper || inferExamPaper(strand, n.node_id);
        if (paperFilter !== "ALL" && paper !== paperFilter) return false;
        if (strandFilter !== "ALL" && strand !== strandFilter) return false;
        return true;
      });
  }, [data, blueprints, blueprintById, classUnlocksByNode, paperFilter, strandFilter]);

  const unlockedNodesCount = useMemo(
    () => filteredNodes.filter((n) => n.teacher_unlocked).length,
    [filteredNodes]
  );

  const visibleUnlockNodes = useMemo(() => {
    const query = unlockSearch.trim().toLowerCase();
    return filteredNodes.filter((n) => {
      if (showUnlockedOnly && !n.teacher_unlocked) return false;
      if (!query) return true;
      return (
        n.title.toLowerCase().includes(query) ||
        n.node_id.toLowerCase().includes(query) ||
        (n.topic || "").toLowerCase().includes(query)
      );
    });
  }, [filteredNodes, showUnlockedOnly, unlockSearch]);

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";

  const cellColourClass = (status?: HeatmapCellStatus) => {
    switch (normaliseCellStatus(status)) {
      case "MASTERED":
        return isSlate
          ? "bg-emerald-600/85 text-white border-emerald-500"
          : "bg-emerald-500 text-white border-emerald-600/30";
      case "DUE_REVIEW":
        return isSlate
          ? "bg-amber-500/85 text-slate-950 border-amber-400"
          : "bg-amber-400 text-amber-950 border-amber-500/40";
      case "IN_PROGRESS":
        return isSlate
          ? "bg-indigo-600/75 text-white border-indigo-500"
          : "bg-indigo-200 text-indigo-950 border-indigo-300";
      case "STRUGGLING":
        return isSlate
          ? "bg-rose-600/85 text-white border-rose-500"
          : "bg-rose-500 text-white border-rose-600/30";
      case "UNLOCKED":
        return isSlate
          ? "bg-sky-900/70 text-sky-200 border-sky-700"
          : "bg-sky-100 text-sky-900 border-sky-200";
      default:
        return isSlate
          ? "bg-slate-800/70 text-slate-500 border-slate-700"
          : "bg-slate-100 text-slate-400 border-slate-200";
    }
  };

  if (loading) {
    return (
      <div
        className={`rounded-2xl border p-10 text-center text-sm ${cardSurface} ${mutedText}`}
      >
        Loading Grade {grade} CAPS mastery matrix and trouble spots...
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={`rounded-2xl border p-6 text-sm space-y-2 ${
          isSlate
            ? "border-rose-800 bg-rose-950/50 text-rose-200"
            : "border-rose-200 bg-rose-50 text-rose-900"
        }`}
      >
        <p className="font-bold">Could not load Mastery &amp; Trouble Spots</p>
        <p className="text-xs">{error}</p>
        <button
          type="button"
          onClick={() => setRefreshTick((n) => n + 1)}
          className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Strand & Exam Paper Filter Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xs ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-xs font-semibold ${mutedText}`}>
            Exam Paper:
          </span>
          {(["ALL", "Paper 1", "Paper 2"] as const).map((paper) => (
            <button
              key={paper}
              type="button"
              onClick={() => setPaperFilter(paper)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                paperFilter === paper
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
              }`}
            >
              {paper === "ALL" ? "All Papers" : paper}
            </button>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs font-semibold">
          <span className={mutedText}>CAPS Strand:</span>
          <select
            value={strandFilter}
            onChange={(e) => setStrandFilter(e.target.value)}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:border-indigo-500 focus:outline-hidden ${
              isSlate
                ? "border-slate-700 bg-slate-800 text-slate-100"
                : "border-slate-300 bg-white text-slate-900"
            }`}
          >
            <option value="ALL">All CAPS Strands</option>
            {strandOptions.map((opt) => (
              <option key={opt.key} value={opt.key}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* CAPS Strand Progress Bars (ATP Pacing Overview) */}
      <section
        aria-label="CAPS Strand Progress"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${cardSurface}`}
      >
        <div>
          <h2 className="text-base font-bold">
            CAPS Strand Progress (ATP Pacing Overview)
          </h2>
          <p className={`text-xs ${mutedText}`}>
            Class-wide mastery percentage across Grade {grade} CAPS strands
          </p>
        </div>

        {filteredStrands.length === 0 ? (
          <p className={`text-xs ${mutedText}`}>
            No strand pacing records match the selected filters.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredStrands.map((strand) => {
              const pct = Math.min(100, Math.max(0, strand.avg_mastery_pct));
              const paper =
                strand.exam_paper || inferExamPaper(strand.macro_strand);
              return (
                <div
                  key={strand.macro_strand}
                  className={`rounded-xl border p-3.5 space-y-2 ${
                    isSlate
                      ? "border-slate-700 bg-slate-800/60"
                      : "border-slate-200 bg-slate-50/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold">
                        {formatStrandLabel(strand.label || strand.macro_strand)}
                      </p>
                      <p className={`text-[11px] ${mutedText}`}>
                        {paper} · {formatSaNumber(strand.total_nodes)} CAPS
                        topic{strand.total_nodes === 1 ? "" : "s"}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                      {formatSaPercent(pct, 0)}
                    </span>
                  </div>
                  <div
                    className={`relative h-2.5 w-full rounded-full overflow-hidden ${
                      isSlate ? "bg-slate-700" : "bg-slate-200"
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${pct}%` }}
                    />
                    {strand.expected_atp_pct !== null &&
                      strand.expected_atp_pct !== undefined && (
                        <div
                          title={`ATP pacing target: ${formatSaPercent(
                            strand.expected_atp_pct,
                            0
                          )}`}
                          className="absolute top-0 bottom-0 w-0.5 bg-amber-500"
                          style={{
                            left: `${Math.min(
                              100,
                              Math.max(0, strand.expected_atp_pct)
                            )}%`,
                          }}
                        />
                      )}
                  </div>
                  {strand.expected_atp_pct !== null &&
                    strand.expected_atp_pct !== undefined && (
                      <p className={`text-[11px] ${mutedText}`}>
                        ATP pacing marker:{" "}
                        {formatSaPercent(strand.expected_atp_pct, 0)}
                      </p>
                    )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* IXL-Style Trouble Spots Panel */}
      <section
        aria-label="Trouble Spots"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">
              Trouble Spots — Board Reteaching Queue
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Topics with stuck learners and their most common wrong answers for
              next-day board reteaching
            </p>
          </div>
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
              isSlate
                ? "border-rose-700 bg-rose-950/60 text-rose-200"
                : "border-rose-200 bg-rose-50 text-rose-800"
            }`}
          >
            {formatSaNumber(filteredTroubleSpots.length)} active trouble spot
            {filteredTroubleSpots.length === 1 ? "" : "s"}
          </span>
        </div>

        {filteredTroubleSpots.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-5 text-center text-xs ${
              isSlate
                ? "border-slate-700 text-slate-400"
                : "border-slate-200 text-slate-500"
            }`}
          >
            No active trouble spots in this strand filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredTroubleSpots.map((spot) => (
              <div
                key={spot.node_id}
                className={`rounded-xl border p-4 space-y-3 ${
                  isSlate
                    ? "border-rose-800/70 bg-rose-950/20"
                    : "border-rose-200 bg-rose-50/35"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${
                          isSlate
                            ? "border-rose-700 bg-rose-950 text-rose-200"
                            : "border-rose-300 bg-rose-100 text-rose-900"
                        }`}
                      >
                        {formatSaNumber(spot.stuck_learner_count)} stuck learner
                        {spot.stuck_learner_count === 1 ? "" : "s"}
                      </span>
                      {spot.accuracy_pct !== null && (
                        <span className={`text-xs font-semibold ${mutedText}`}>
                          Accuracy: {formatSaPercent(spot.accuracy_pct, 0)}
                        </span>
                      )}
                      <span className="font-mono text-[11px] opacity-70">
                        {spot.node_id}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-bold leading-snug">
                      {spot.title}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      onOpenPrintStudio(spot.node_id, spot.recommended_kp ?? 1)
                    }
                    className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-indigo-500 cursor-pointer"
                  >
                    Board Reteach
                  </button>
                </div>

                {/* Common wrong answers */}
                {spot.common_wrong_answers.length > 0 && (
                  <div className="space-y-1.5">
                    <p className={`text-[11px] font-semibold ${mutedText}`}>
                      Most common wrong answers:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {spot.common_wrong_answers.slice(0, 5).map((wa, idx) => (
                        <span
                          key={`${spot.node_id}-wa-${idx}`}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs ${
                            isSlate
                              ? "border-slate-700 bg-slate-900 text-amber-200"
                              : "border-amber-200 bg-white text-slate-900"
                          }`}
                        >
                          <code className="font-mono font-semibold">
                            {wa.raw_input}
                          </code>
                          <span
                            className={`rounded px-1 text-[10px] font-bold ${
                              isSlate
                                ? "bg-slate-800 text-slate-300"
                                : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            ×{formatSaNumber(wa.count)}
                          </span>
                          {wa.error_category && (
                            <span className={`text-[10px] ${mutedText}`}>
                              ({wa.error_category})
                            </span>
                          )}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* Stuck learners list */}
                {spot.stuck_learners.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className={`text-[11px] font-semibold ${mutedText}`}>
                      Learners:
                    </span>
                    {spot.stuck_learners.map((sl) => (
                      <button
                        key={sl.learner_id}
                        type="button"
                        onClick={() => onOpenLearner(sl.learner_id)}
                        className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                          isSlate
                            ? "border-slate-700 bg-slate-900 text-indigo-300 hover:border-indigo-400"
                            : "border-slate-200 bg-white text-indigo-700 hover:border-indigo-300 hover:bg-indigo-50"
                        }`}
                      >
                        {sl.display_name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Class-Level Teacher Topic Unlocks (Separate from Teacher God Mode) */}
      <section
        aria-label="Class Topic Unlocks"
        data-testid="class-unlocks-section"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold">Class Topic Unlocks</h2>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums ${
                  unlockedNodesCount > 0
                    ? isSlate
                      ? "border-indigo-700 bg-indigo-950/70 text-indigo-200"
                      : "border-indigo-200 bg-indigo-50 text-indigo-800"
                    : isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-300"
                    : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                {formatSaNumber(unlockedNodesCount)} unlocked for Grade {grade}
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              Open any Grade {grade} CAPS topic for your whole class ahead of
              its prerequisites so learners can practise what you are teaching
              this week. Unfinished prerequisites stay visibly In Progress
              (never marked mastered).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="search"
              value={unlockSearch}
              onChange={(e) => setUnlockSearch(e.target.value)}
              placeholder="Filter topics..."
              aria-label="Filter curriculum topics for class unlock"
              className={`flex-1 sm:w-48 rounded-lg border px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-400"
                  : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
              }`}
            />
            <button
              type="button"
              onClick={() => setShowUnlockedOnly((v) => !v)}
              className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                showUnlockedOnly
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
              }`}
            >
              {showUnlockedOnly ? "Showing Unlocked Only" : "Unlocked Only"}
            </button>
          </div>
        </div>

        {unlockNotice && (
          <div
            role="status"
            aria-live="polite"
            className={`rounded-xl border px-3.5 py-2 text-xs font-medium ${
              unlockNotice.type === "error"
                ? isSlate
                  ? "border-rose-800 bg-rose-950/60 text-rose-200"
                  : "border-rose-200 bg-rose-50 text-rose-800"
                : isSlate
                ? "border-indigo-700/70 bg-indigo-950/50 text-indigo-200"
                : "border-indigo-200 bg-indigo-50/80 text-indigo-900"
            }`}
          >
            {unlockNotice.message}
          </div>
        )}

        {visibleUnlockNodes.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-5 text-center text-xs ${
              isSlate
                ? "border-slate-700 text-slate-400"
                : "border-slate-200 text-slate-500"
            }`}
          >
            No curriculum topics match the current filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-96 overflow-y-auto pr-0.5">
            {visibleUnlockNodes.map((node) => {
              const bp = blueprintById[node.node_id];
              const isUnlocked = Boolean(node.teacher_unlocked);
              const isSaving = Boolean(unlockSavingByNode[node.node_id]);
              const termNum = node.term ?? bp?.term ?? null;
              const topicLabel = node.topic || bp?.topic || null;

              return (
                <div
                  key={node.node_id}
                  data-testid={`class-unlock-row-${node.node_id}`}
                  className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 transition ${
                    isUnlocked
                      ? isSlate
                        ? "border-indigo-600/80 bg-indigo-950/30"
                        : "border-indigo-200 bg-indigo-50/45"
                      : isSlate
                      ? "border-slate-700/80 bg-slate-800/45"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-xs sm:text-sm font-semibold leading-snug break-words">
                        {node.title}
                      </p>
                      {isUnlocked && (
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            isSlate
                              ? "border-indigo-600 bg-indigo-950 text-indigo-200"
                              : "border-indigo-200 bg-white text-indigo-700"
                          }`}
                        >
                          Unlocked for Class
                        </span>
                      )}
                    </div>
                    <p className={`text-[11px] truncate ${mutedText}`}>
                      {termNum ? `Term ${termNum} · ` : ""}
                      {topicLabel ? `${topicLabel} · ` : ""}
                      <span className="font-mono">{node.node_id}</span>
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={isUnlocked}
                    aria-label={`Unlock for Class: ${node.title}`}
                    data-testid={`class-unlock-toggle-${node.node_id}`}
                    disabled={isSaving}
                    onClick={() =>
                      void handleToggleClassUnlock(
                        node.node_id,
                        node.title,
                        !isUnlocked
                      )
                    }
                    className={`shrink-0 inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                      isUnlocked
                        ? "border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500"
                        : isSlate
                        ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-indigo-400"
                        : "border-slate-300 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition-colors ${
                        isUnlocked
                          ? "bg-white/30 justify-end"
                          : isSlate
                          ? "bg-slate-700 justify-start"
                          : "bg-slate-200 justify-start"
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full transition-transform ${
                          isUnlocked ? "bg-white" : "bg-slate-500"
                        }`}
                      />
                    </span>
                    <span className="whitespace-nowrap">
                      {isSaving ? "Saving..." : "Unlock for Class"}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Compact Class-by-Node Mastery Heatmap Matrix */}
      <section
        aria-label="Class Mastery Heatmap"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              Class-by-Node Mastery Heatmap
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Select a learner name to open their detail drawer, or select any
              topic header to open it in Print Studio.
            </p>
          </div>

          {/* Legend */}
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {(
              [
                "MASTERED",
                "DUE_REVIEW",
                "IN_PROGRESS",
                "STRUGGLING",
                "UNLOCKED",
                "LOCKED",
              ] as const
            ).map((status) => (
              <span
                key={status}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-semibold ${cellColourClass(
                  status
                )}`}
              >
                <span>{cellShortCode(status)}</span>
                <span>{cellLabel(status)}</span>
              </span>
            ))}
          </div>
        </div>

        {!data || data.matrix.length === 0 || filteredNodes.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-6 text-center text-xs ${
              isSlate
                ? "border-slate-700 text-slate-400"
                : "border-slate-200 text-slate-500"
            }`}
          >
            No mastery matrix records available for the selected filters.
          </div>
        ) : (
          <div className="overflow-x-auto pb-2">
            <table className="border-collapse text-xs">
              <thead>
                <tr>
                  <th
                    className={`sticky left-0 z-10 min-w-[165px] border-b py-2 pr-3 text-left font-semibold ${
                      isSlate
                        ? "border-slate-700 bg-slate-900 text-slate-200"
                        : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    Learner
                  </th>
                  <th
                    className={`border-b px-2 py-2 text-center font-semibold ${
                      isSlate
                        ? "border-slate-700 text-slate-300"
                        : "border-slate-200 text-slate-600"
                    }`}
                  >
                    Mastered
                  </th>
                  {filteredNodes.map((node) => (
                    <th
                      key={node.node_id}
                      className={`border-b px-1 py-2 text-center align-bottom font-medium ${
                        isSlate ? "border-slate-700" : "border-slate-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenPrintStudio(node.node_id, 1)}
                        title={`${node.title} (${node.node_id})${
                          node.teacher_unlocked ? " · Unlocked for Class" : ""
                        } — Open in Print Studio`}
                        className={`mx-auto flex items-center justify-center gap-1 max-w-[82px] truncate rounded px-1 py-0.5 font-mono text-[10px] transition cursor-pointer ${
                          isSlate
                            ? "text-indigo-300 hover:bg-slate-800 hover:text-white"
                            : "text-indigo-700 hover:bg-indigo-50"
                        }`}
                      >
                        {node.teacher_unlocked && (
                          <span
                            aria-label="Unlocked for Class"
                            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500"
                          />
                        )}
                        <span className="truncate">
                          {node.node_id.replace(/^gr9_/, "")}
                        </span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody
                className={`divide-y ${
                  isSlate ? "divide-slate-800" : "divide-slate-100"
                }`}
              >
                {data.matrix.map((row) => (
                  <tr key={row.learner_id}>
                    <td
                      className={`sticky left-0 z-10 py-1.5 pr-3 font-semibold whitespace-nowrap ${
                        isSlate ? "bg-slate-900" : "bg-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onOpenLearner(row.learner_id)}
                        className="text-left hover:underline cursor-pointer"
                      >
                        {row.display_name}
                      </button>
                    </td>
                    <td className="px-2 py-1.5 text-center font-bold tabular-nums">
                      {formatSaNumber(row.mastered_count)}
                    </td>
                    {filteredNodes.map((node) => {
                      const cell = row.cells[node.node_id];
                      const status = cell?.status ?? "LOCKED";
                      return (
                        <td key={node.node_id} className="p-0.5 text-center">
                          <button
                            type="button"
                            onClick={() => onOpenPrintStudio(node.node_id, 1)}
                            title={`${row.display_name} · ${node.title}: ${cellLabel(
                              status
                            )}${
                              cell?.progress_pct !== undefined
                                ? ` (${formatSaPercent(cell.progress_pct, 0)})`
                                : ""
                            }`}
                            className={`inline-flex h-6 w-7 items-center justify-center rounded border text-[11px] font-bold transition hover:scale-105 cursor-pointer ${cellColourClass(
                              status
                            )}`}
                          >
                            {cellShortCode(status)}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};

export default MasteryTab;
