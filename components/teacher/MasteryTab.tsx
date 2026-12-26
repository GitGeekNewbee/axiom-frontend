"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  type CompiledBlueprintSummary,
  resolveBlueprintTerm,
  resolveBlueprintTitle,
  resolveBlueprintTopic,
} from "../LearnerDashboard";
import {
  type ClassUnlockNodeItem,
  fetchTeacherClassUnlocks,
  fetchTeacherMastery,
  formatSaNumber,
  formatSaPercent,
  type HeatmapCellStatus,
  type MasteryHeatmapNode,
  type TeacherMasteryResponse,
  updateTeacherClassUnlock,
} from "../../lib/teacherApi";
import { formatCapsStrandLabel } from "../../lib/capsStrand";

interface MasteryTabProps {
  grade: number;
  theme: WorkspaceTheme;
  blueprints: CompiledBlueprintSummary[];
  onOpenLearner: (learnerId: string) => void;
  onOpenPrintStudio: (nodeId: string, kp?: number) => void;
}

type AtpTermTab = 1 | 2 | 3 | 4 | "FULL_YEAR";
type UnlockTermFilter = "ALL" | 1 | 2 | 3 | 4;

interface EnrichedNodeItem {
  node_id: string;
  title: string;
  topic: string | null;
  atp_term: number;
  atp_unit: string;
  atp_order: number;
  macro_strand: string | null;
  strand_label: string;
  exam_paper: string;
  teacher_unlocked: boolean;
}

interface AtpUnitGroup {
  unitKey: string;
  term: number;
  unitName: string;
  nodes: EnrichedNodeItem[];
  classMasteryPct: number;
  learnersMasteredUnitCount: number;
  totalLearners: number;
  stuckLearnersCount: number;
  hasStuck: boolean;
  unlockedCount: number;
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

function isMasteredStatus(status?: HeatmapCellStatus): boolean {
  const norm = normaliseCellStatus(status);
  return norm === "MASTERED" || norm === "DUE_REVIEW";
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
  const [unlockTopics, setUnlockTopics] = useState<ClassUnlockNodeItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Workstream A state: Term-by-Term CAPS ATP Pacing View + secondary Paper filter
  const [selectedAtpTab, setSelectedAtpTab] = useState<AtpTermTab>(1);
  const [userPickedAtpTab, setUserPickedAtpTab] = useState<boolean>(false);
  const [paperFilter, setPaperFilter] = useState<"ALL" | "Paper 1" | "Paper 2">(
    "ALL"
  );
  const [expandedPacingUnits, setExpandedPacingUnits] = useState<
    Record<string, boolean>
  >({});

  // Workstream B state: Grouped Class Topic Unlocks
  const [unlockTermFilter, setUnlockTermFilter] =
    useState<UnlockTermFilter>("ALL");
  const [unlockSearch, setUnlockSearch] = useState<string>("");
  const [showUnlockedOnly, setShowUnlockedOnly] = useState<boolean>(false);
  const [expandedUnlockUnits, setExpandedUnlockUnits] = useState<
    Record<string, boolean>
  >({});
  const [classUnlocksByNode, setClassUnlocksByNode] = useState<
    Record<string, boolean>
  >({});
  const [unlockSavingByNode, setUnlockSavingByNode] = useState<
    Record<string, boolean>
  >({});
  const [unlockSavingByUnit, setUnlockSavingByUnit] = useState<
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
            setUnlockTopics(classUnlocksRes.topics ?? classUnlocksRes.nodes ?? []);
          } else {
            setUnlockTopics([]);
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

  const blueprintById = useMemo(() => {
    const map: Record<string, CompiledBlueprintSummary> = {};
    for (const bp of blueprints) {
      map[bp.node_id] = bp;
    }
    return map;
  }, [blueprints]);

  const masteryNodeById = useMemo(() => {
    const map: Record<string, MasteryHeatmapNode> = {};
    for (const n of data?.nodes ?? []) {
      map[n.node_id] = n;
    }
    return map;
  }, [data]);

  const troubleSpotByNode = useMemo(() => {
    const map: Record<string, number> = {};
    for (const spot of data?.trouble_spots ?? []) {
      map[spot.node_id] = Math.max(
        map[spot.node_id] ?? 0,
        spot.stuck_learner_count
      );
    }
    return map;
  }, [data]);

  // Unified ATP-ordered nodes for Mastery Pacing & Heatmap
  const allMasteryNodes: EnrichedNodeItem[] = useMemo(() => {
    const sourceNodes: MasteryHeatmapNode[] =
      data && data.nodes.length > 0
        ? data.nodes
        : blueprints.map((bp, idx) => ({
            node_id: bp.node_id,
            title: resolveBlueprintTitle(bp),
            topic: bp.topic,
            macro_strand: bp.macro_strand,
            strand: formatCapsStrandLabel(bp.macro_strand, bp.node_id, grade),
            term: resolveBlueprintTerm(bp),
            atp_term: bp.atp_term ?? resolveBlueprintTerm(bp),
            atp_unit: bp.atp_unit ?? resolveBlueprintTopic(bp),
            atp_order: bp.atp_order ?? idx + 1,
            exam_paper: inferExamPaper(bp.macro_strand, bp.node_id),
            teacher_unlocked: Boolean(classUnlocksByNode[bp.node_id]),
          }));

    return sourceNodes
      .map((n, idx) => {
        const bp = blueprintById[n.node_id];
        const termVal =
          n.atp_term ??
          n.term ??
          bp?.atp_term ??
          (bp ? resolveBlueprintTerm(bp) : 0);
        const resolvedTerm = termVal >= 1 && termVal <= 4 ? termVal : 1;
        const unitName =
          n.atp_unit?.trim() ||
          bp?.atp_unit?.trim() ||
          n.topic?.trim() ||
          (bp ? resolveBlueprintTopic(bp) : "") ||
          `Term ${resolvedTerm} Topics`;
        const strandLabel =
          formatCapsStrandLabel(
            n.strand || n.macro_strand_label || n.macro_strand || bp?.macro_strand,
            n.node_id,
            grade
          ) || "CAPS Mathematics";
        const paper =
          n.exam_paper || inferExamPaper(strandLabel || n.macro_strand, n.node_id);

        return {
          node_id: n.node_id,
          title: n.title || (bp ? resolveBlueprintTitle(bp) : n.node_id),
          topic: n.topic ?? bp?.topic ?? null,
          atp_term: resolvedTerm,
          atp_unit: unitName,
          atp_order: n.atp_order ?? bp?.atp_order ?? idx + 1,
          macro_strand: n.macro_strand ?? bp?.macro_strand ?? null,
          strand_label: strandLabel,
          exam_paper: paper,
          teacher_unlocked: Boolean(
            classUnlocksByNode[n.node_id] ?? n.teacher_unlocked
          ),
        };
      })
      .sort((a, b) => a.atp_order - b.atp_order);
  }, [data, blueprints, blueprintById, classUnlocksByNode, grade]);

  // Unified ATP-ordered topics for Class Topic Unlocks (consuming `topics[]` from GET /v1/teacher/class-unlocks)
  const allUnlockTopicItems: EnrichedNodeItem[] = useMemo(() => {
    if (unlockTopics.length === 0) {
      return allMasteryNodes;
    }
    return unlockTopics
      .map((t, idx) => {
        const bp = blueprintById[t.node_id];
        const mn = masteryNodeById[t.node_id];
        const termVal =
          t.atp_term ??
          t.term ??
          mn?.atp_term ??
          mn?.term ??
          bp?.atp_term ??
          (bp ? resolveBlueprintTerm(bp) : 0);
        const resolvedTerm = termVal >= 1 && termVal <= 4 ? termVal : 1;
        const unitName =
          t.atp_unit?.trim() ||
          mn?.atp_unit?.trim() ||
          bp?.atp_unit?.trim() ||
          t.topic?.trim() ||
          (bp ? resolveBlueprintTopic(bp) : "") ||
          `Term ${resolvedTerm} Topics`;
        const strandLabel =
          formatCapsStrandLabel(
            t.strand ||
              t.macro_strand ||
              mn?.strand ||
              mn?.macro_strand_label ||
              bp?.macro_strand,
            t.node_id,
            grade
          ) || "CAPS Mathematics";
        const paper =
          mn?.exam_paper || inferExamPaper(strandLabel || t.macro_strand, t.node_id);

        return {
          node_id: t.node_id,
          title:
            t.title?.trim() ||
            mn?.title ||
            (bp ? resolveBlueprintTitle(bp) : t.node_id),
          topic: t.topic ?? mn?.topic ?? bp?.topic ?? null,
          atp_term: resolvedTerm,
          atp_unit: unitName,
          atp_order: t.atp_order ?? mn?.atp_order ?? bp?.atp_order ?? idx + 1,
          macro_strand: t.macro_strand ?? mn?.macro_strand ?? bp?.macro_strand ?? null,
          strand_label: strandLabel,
          exam_paper: paper,
          teacher_unlocked: Boolean(
            classUnlocksByNode[t.node_id] ?? t.teacher_unlocked
          ),
        };
      })
      .sort((a, b) => a.atp_order - b.atp_order);
  }, [unlockTopics, allMasteryNodes, blueprintById, masteryNodeById, classUnlocksByNode, grade]);

  // Auto-select the active term (the term with the most recent / highest class activity, defaulting to Term 1)
  const inferredActiveTerm: 1 | 2 | 3 | 4 = useMemo(() => {
    const matrixRows = data?.matrix ?? [];
    if (allMasteryNodes.length === 0) return 1;
    const activityByTerm: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const node of allMasteryNodes) {
      let activeLearners = 0;
      for (const row of matrixRows) {
        const st = normaliseCellStatus(row.cells[node.node_id]?.status);
        if (
          st === "IN_PROGRESS" ||
          st === "STRUGGLING" ||
          st === "MASTERED" ||
          st === "DUE_REVIEW"
        ) {
          activeLearners += 1;
        }
      }
      if (activeLearners > 0) {
        activityByTerm[node.atp_term] =
          (activityByTerm[node.atp_term] ?? 0) + activeLearners;
      }
    }
    // Prefer the highest term that has active/in-progress learners, else Term 1
    for (const t of [4, 3, 2, 1] as const) {
      if ((activityByTerm[t] ?? 0) > 0) return t;
    }
    return 1;
  }, [data, allMasteryNodes]);

  const effectiveAtpTab: AtpTermTab = userPickedAtpTab
    ? selectedAtpTab
    : inferredActiveTerm;

  // Per-node class mastery metrics from `data.matrix`
  const nodeStatsById = useMemo(() => {
    const matrixRows = data?.matrix ?? [];
    const totalLearners = matrixRows.length;
    const stats: Record<
      string,
      {
        masteredCount: number;
        strugglingCount: number;
        inProgressCount: number;
        masteryPct: number;
        stuckCount: number;
      }
    > = {};

    for (const node of allMasteryNodes) {
      let masteredCount = 0;
      let strugglingCount = 0;
      let inProgressCount = 0;

      for (const row of matrixRows) {
        const st = normaliseCellStatus(row.cells[node.node_id]?.status);
        if (st === "MASTERED" || st === "DUE_REVIEW") {
          masteredCount += 1;
        } else if (st === "STRUGGLING") {
          strugglingCount += 1;
        } else if (st === "IN_PROGRESS") {
          inProgressCount += 1;
        }
      }

      const stuckCount = Math.max(
        troubleSpotByNode[node.node_id] ?? 0,
        strugglingCount
      );
      const masteryPct =
        totalLearners > 0
          ? Math.round((masteredCount / totalLearners) * 100)
          : 0;

      stats[node.node_id] = {
        masteredCount,
        strugglingCount,
        inProgressCount,
        masteryPct,
        stuckCount,
      };
    }

    return stats;
  }, [data, allMasteryNodes, troubleSpotByNode]);

  // Filtered nodes for the active Term tab + secondary Paper 1/2 filter
  const pacingFilteredNodes = useMemo(() => {
    return allMasteryNodes.filter((n) => {
      if (effectiveAtpTab !== "FULL_YEAR" && n.atp_term !== effectiveAtpTab) {
        return false;
      }
      if (paperFilter !== "ALL" && n.exam_paper !== paperFilter) {
        return false;
      }
      return true;
    });
  }, [allMasteryNodes, effectiveAtpTab, paperFilter]);

  // Group pacing nodes into horizontal CAPS Unit Progress Rows in exact atp_order
  const pacingUnitGroups: AtpUnitGroup[] = useMemo(() => {
    const matrixRows = data?.matrix ?? [];
    const totalLearners = matrixRows.length;
    const groups: AtpUnitGroup[] = [];
    const byKey = new Map<string, EnrichedNodeItem[]>();
    const metaByKey = new Map<string, { term: number; unitName: string }>();

    for (const node of pacingFilteredNodes) {
      const key = `T${node.atp_term}__${node.atp_unit}`;
      let list = byKey.get(key);
      if (!list) {
        list = [];
        byKey.set(key, list);
        metaByKey.set(key, { term: node.atp_term, unitName: node.atp_unit });
      }
      list.push(node);
    }

    for (const [unitKey, nodes] of byKey.entries()) {
      const meta = metaByKey.get(unitKey)!;
      const totalCells = totalLearners * nodes.length;
      let masteredCells = 0;
      let learnersMasteredUnitCount = 0;

      if (totalLearners > 0 && nodes.length > 0) {
        for (const row of matrixRows) {
          let learnerMasteredAll = true;
          for (const n of nodes) {
            if (isMasteredStatus(row.cells[n.node_id]?.status)) {
              masteredCells += 1;
            } else {
              learnerMasteredAll = false;
            }
          }
          if (learnerMasteredAll) {
            learnersMasteredUnitCount += 1;
          }
        }
      }

      const classMasteryPct =
        totalCells > 0 ? Math.round((masteredCells / totalCells) * 100) : 0;

      const stuckLearnersCount = nodes.reduce(
        (sum, n) => sum + (nodeStatsById[n.node_id]?.stuckCount ?? 0),
        0
      );
      const unlockedCount = nodes.filter((n) => n.teacher_unlocked).length;

      groups.push({
        unitKey,
        term: meta.term,
        unitName: meta.unitName,
        nodes,
        classMasteryPct,
        learnersMasteredUnitCount,
        totalLearners,
        stuckLearnersCount,
        hasStuck: stuckLearnersCount > 0,
        unlockedCount,
      });
    }

    return groups;
  }, [pacingFilteredNodes, data, nodeStatsById]);

  const filteredTroubleSpots = useMemo(() => {
    return (data?.trouble_spots ?? []).filter((t) => {
      const bp = blueprintById[t.node_id];
      const mn = masteryNodeById[t.node_id];
      const termVal =
        t.atp_term ??
        mn?.atp_term ??
        mn?.term ??
        (bp ? resolveBlueprintTerm(bp) : 1);
      if (effectiveAtpTab !== "FULL_YEAR" && termVal !== effectiveAtpTab) {
        return false;
      }
      const strand =
        t.strand || t.macro_strand_label || t.macro_strand || bp?.macro_strand || "";
      const paper = t.exam_paper || inferExamPaper(strand, t.node_id);
      if (paperFilter !== "ALL" && paper !== paperFilter) return false;
      return true;
    });
  }, [data, blueprintById, masteryNodeById, effectiveAtpTab, paperFilter]);

  // Workstream B: Grouped Class Topic Unlocks filtering & unit accordions
  const totalUnlockedCount = useMemo(
    () => allUnlockTopicItems.filter((n) => n.teacher_unlocked).length,
    [allUnlockTopicItems]
  );

  const unlockUnitGroups = useMemo(() => {
    const query = unlockSearch.trim().toLowerCase();
    const filtered = allUnlockTopicItems.filter((n) => {
      if (unlockTermFilter !== "ALL" && n.atp_term !== unlockTermFilter) {
        return false;
      }
      if (showUnlockedOnly && !n.teacher_unlocked) return false;
      if (!query) return true;
      return (
        n.title.toLowerCase().includes(query) ||
        n.node_id.toLowerCase().includes(query) ||
        n.atp_unit.toLowerCase().includes(query) ||
        (n.topic || "").toLowerCase().includes(query) ||
        n.strand_label.toLowerCase().includes(query)
      );
    });

    const byKey = new Map<
      string,
      {
        unitKey: string;
        term: number;
        unitName: string;
        nodes: EnrichedNodeItem[];
      }
    >();

    for (const node of filtered) {
      const unitKey = `T${node.atp_term}__${node.atp_unit}`;
      let group = byKey.get(unitKey);
      if (!group) {
        group = {
          unitKey,
          term: node.atp_term,
          unitName: node.atp_unit,
          nodes: [],
        };
        byKey.set(unitKey, group);
      }
      group.nodes.push(node);
    }

    return Array.from(byKey.values());
  }, [allUnlockTopicItems, unlockTermFilter, showUnlockedOnly, unlockSearch]);

  // All nodes in a unit (ignoring Unlocked Only/search) for accurate unit-level Unlock/Lock toggle
  const fullNodesByUnlockUnitKey = useMemo(() => {
    const map = new Map<string, EnrichedNodeItem[]>();
    for (const node of allUnlockTopicItems) {
      const unitKey = `T${node.atp_term}__${node.atp_unit}`;
      const list = map.get(unitKey);
      if (list) list.push(node);
      else map.set(unitKey, [node]);
    }
    return map;
  }, [allUnlockTopicItems]);

  const applyUnlockStateLocally = (updates: Record<string, boolean>) => {
    setClassUnlocksByNode((prev) => ({ ...prev, ...updates }));
    setUnlockTopics((prev) =>
      prev.map((t) =>
        t.node_id in updates
          ? { ...t, teacher_unlocked: updates[t.node_id] }
          : t
      )
    );
    setData((prev) =>
      prev
        ? {
            ...prev,
            nodes: prev.nodes.map((n) =>
              n.node_id in updates
                ? { ...n, teacher_unlocked: updates[n.node_id] }
                : n
            ),
          }
        : prev
    );
  };

  const handleToggleClassUnlock = async (
    nodeId: string,
    nodeTitle: string,
    nextUnlocked: boolean
  ) => {
    if (unlockSavingByNode[nodeId]) return;
    const prevUnlocked = Boolean(classUnlocksByNode[nodeId]);

    setUnlockSavingByNode((prev) => ({ ...prev, [nodeId]: true }));
    setUnlockNotice(null);
    applyUnlockStateLocally({ [nodeId]: nextUnlocked });

    try {
      const res = await updateTeacherClassUnlock({
        nodeId,
        unlocked: nextUnlocked,
        grade,
        cohortKey,
      });
      const confirmed = Boolean(res.teacher_unlocked);
      applyUnlockStateLocally({ [nodeId]: confirmed });
      setUnlockNotice({
        type: "success",
        message:
          res.message ||
          (confirmed
            ? `${nodeTitle} is now unlocked for Grade ${grade}.`
            : `${nodeTitle} has returned to standard prerequisite order for Grade ${grade}.`),
      });
    } catch (err) {
      applyUnlockStateLocally({ [nodeId]: prevUnlocked });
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

  const handleToggleUnitUnlock = async (
    unitKey: string,
    unitName: string,
    unitNodes: EnrichedNodeItem[],
    targetUnlocked: boolean
  ) => {
    if (unlockSavingByUnit[unitKey]) return;
    const nodesToChange = unitNodes.filter(
      (n) => Boolean(classUnlocksByNode[n.node_id] ?? n.teacher_unlocked) !== targetUnlocked
    );
    if (nodesToChange.length === 0) return;

    setUnlockSavingByUnit((prev) => ({ ...prev, [unitKey]: true }));
    setUnlockNotice(null);
    const savingPatch: Record<string, boolean> = {};
    const optimisticPatch: Record<string, boolean> = {};
    const prevPatch: Record<string, boolean> = {};
    for (const n of nodesToChange) {
      savingPatch[n.node_id] = true;
      optimisticPatch[n.node_id] = targetUnlocked;
      prevPatch[n.node_id] = Boolean(
        classUnlocksByNode[n.node_id] ?? n.teacher_unlocked
      );
    }
    setUnlockSavingByNode((prev) => ({ ...prev, ...savingPatch }));
    applyUnlockStateLocally(optimisticPatch);

    try {
      const results = await Promise.allSettled(
        nodesToChange.map((n) =>
          updateTeacherClassUnlock({
            nodeId: n.node_id,
            unlocked: targetUnlocked,
            grade,
            cohortKey,
          })
        )
      );

      const confirmedPatch: Record<string, boolean> = {};
      let failedCount = 0;

      results.forEach((result, idx) => {
        const node = nodesToChange[idx];
        if (result.status === "fulfilled") {
          confirmedPatch[node.node_id] = Boolean(result.value.teacher_unlocked);
        } else {
          failedCount += 1;
          confirmedPatch[node.node_id] = prevPatch[node.node_id];
        }
      });

      applyUnlockStateLocally(confirmedPatch);

      if (failedCount === 0) {
        setUnlockNotice({
          type: "success",
          message: targetUnlocked
            ? `Unlocked ${formatSaNumber(nodesToChange.length)} topic${
                nodesToChange.length === 1 ? "" : "s"
              } in "${unitName}" for Grade ${grade}.`
            : `Returned ${formatSaNumber(nodesToChange.length)} topic${
                nodesToChange.length === 1 ? "" : "s"
              } in "${unitName}" to standard prerequisite order.`,
        });
      } else {
        setUnlockNotice({
          type: "error",
          message: `Updated ${formatSaNumber(
            nodesToChange.length - failedCount
          )} of ${formatSaNumber(
            nodesToChange.length
          )} topics in "${unitName}". Please try again for the remaining topics.`,
        });
      }
    } finally {
      const clearSaving: Record<string, boolean> = {};
      for (const n of nodesToChange) {
        clearSaving[n.node_id] = false;
      }
      setUnlockSavingByNode((prev) => ({ ...prev, ...clearSaving }));
      setUnlockSavingByUnit((prev) => ({ ...prev, [unitKey]: false }));
    }
  };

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
        Loading Grade {grade} CAPS ATP pacing roadmap, class unlocks, and trouble
        spots...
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

  const autoExpandUnlocks =
    unlockSearch.trim().length > 0 || showUnlockedOnly;

  return (
    <div className="space-y-5">
      {/* Workstream A: Term-by-Term CAPS ATP Pacing View */}
      <section
        aria-label="CAPS ATP Pacing Roadmap"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              Grade {grade} CAPS ATP Pacing Roadmap
            </h2>
            <p className={`text-xs ${mutedText}`}>
              Term-by-term unit mastery in exact CAPS ATP sequence. Select any
              unit to inspect individual topics.
            </p>
          </div>

          {/* Secondary Revision Filter: Paper 1 / Paper 2 */}
          <div
            className="flex flex-wrap items-center gap-1.5"
            role="group"
            aria-label="Revision exam paper filter"
          >
            <span className={`text-[11px] font-semibold mr-0.5 ${mutedText}`}>
              Revision Filter:
            </span>
            {(["ALL", "Paper 1", "Paper 2"] as const).map((paper) => (
              <button
                key={paper}
                type="button"
                onClick={() => setPaperFilter(paper)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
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
        </div>

        {/* Term Tabs: Term 1 | Term 2 | Term 3 | Term 4 | Full Year */}
        <div
          role="tablist"
          aria-label="CAPS ATP Term tabs"
          className={`flex flex-wrap items-center gap-1 rounded-xl border p-1 ${
            isSlate
              ? "border-slate-700 bg-slate-800/80"
              : "border-slate-200 bg-slate-100/90"
          }`}
        >
          {(
            [
              { id: 1 as const, label: "Term 1" },
              { id: 2 as const, label: "Term 2" },
              { id: 3 as const, label: "Term 3" },
              { id: 4 as const, label: "Term 4" },
              { id: "FULL_YEAR" as const, label: "Full Year" },
            ] as const
          ).map((tab) => {
            const active = effectiveAtpTab === tab.id;
            const termCount =
              tab.id === "FULL_YEAR"
                ? allMasteryNodes.length
                : allMasteryNodes.filter((n) => n.atp_term === tab.id).length;
            return (
              <button
                key={String(tab.id)}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedAtpTab(tab.id);
                  setUserPickedAtpTab(true);
                }}
                className={`flex-1 min-w-[78px] rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : isSlate
                    ? "text-slate-300 hover:bg-slate-800 hover:text-white"
                    : "text-slate-600 hover:bg-white hover:text-slate-900"
                }`}
              >
                {tab.label}
                {termCount > 0 && (
                  <span
                    className={`ml-1.5 text-[10px] font-bold ${
                      active ? "text-indigo-100" : "opacity-65"
                    }`}
                  >
                    ({termCount})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Compact Horizontal CAPS Unit Progress Rows */}
        {pacingUnitGroups.length === 0 ? (
          <div
            className={`rounded-xl border border-dashed p-6 text-center text-xs ${
              isSlate
                ? "border-slate-700 text-slate-400"
                : "border-slate-200 text-slate-500"
            }`}
          >
            No CAPS units match the selected term and paper filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {pacingUnitGroups.map((unit) => {
              const isExpanded = Boolean(expandedPacingUnits[unit.unitKey]);
              const pct = Math.min(100, Math.max(0, unit.classMasteryPct));

              return (
                <div
                  key={unit.unitKey}
                  data-testid={`atp-unit-row-${unit.unitKey}`}
                  className={`rounded-xl border transition ${
                    isSlate
                      ? "border-slate-700/90 bg-slate-800/45"
                      : "border-slate-200 bg-slate-50/60"
                  }`}
                >
                  <button
                    type="button"
                    aria-expanded={isExpanded}
                    onClick={() =>
                      setExpandedPacingUnits((prev) => ({
                        ...prev,
                        [unit.unitKey]: !prev[unit.unitKey],
                      }))
                    }
                    className="w-full px-3.5 py-3 text-left flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4 cursor-pointer"
                  >
                    {/* Left: Chevron + Unit Name + Topic Count + Badges */}
                    <div className="min-w-0 flex-1 flex items-start sm:items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 sm:mt-0 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold transition-transform ${
                          isSlate
                            ? "bg-slate-800 text-slate-300"
                            : "bg-white border border-slate-200 text-slate-600"
                        } ${isExpanded ? "rotate-90" : ""}`}
                      >
                        ▸
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {effectiveAtpTab === "FULL_YEAR" && (
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                isSlate
                                  ? "bg-slate-700 text-slate-200"
                                  : "bg-slate-200/80 text-slate-700"
                              }`}
                            >
                              T{unit.term}
                            </span>
                          )}
                          <span className="text-sm font-bold leading-snug">
                            {unit.unitName}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              isSlate
                                ? "border-slate-700 bg-slate-900 text-slate-300"
                                : "border-slate-200 bg-white text-slate-600"
                            }`}
                          >
                            {formatSaNumber(unit.nodes.length)} topic
                            {unit.nodes.length === 1 ? "" : "s"}
                          </span>
                          {unit.hasStuck && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                isSlate
                                  ? "border-rose-700 bg-rose-950/70 text-rose-200"
                                  : "border-rose-300 bg-rose-50 text-rose-800"
                              }`}
                            >
                              Stuck
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Right: Progress bar + Mastery % + Learners mastered */}
                    <div className="flex items-center gap-3 pl-7 sm:pl-0 sm:w-80 shrink-0">
                      <div className="flex-1 min-w-[90px] space-y-1">
                        <div
                          className={`h-2 w-full rounded-full overflow-hidden ${
                            isSlate ? "bg-slate-700" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              pct >= 80
                                ? "bg-emerald-500"
                                : pct > 0
                                ? "bg-indigo-600"
                                : "bg-transparent"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <span className="w-10 text-right text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-400">
                        {formatSaPercent(pct, 0)}
                      </span>

                      <span
                        className={`w-28 text-right text-[11px] font-medium tabular-nums ${mutedText}`}
                        title="Learners who have mastered every topic in this unit"
                      >
                        {formatSaNumber(unit.learnersMasteredUnitCount)}/
                        {formatSaNumber(unit.totalLearners)} mastered
                      </span>
                    </div>
                  </button>

                  {/* Expanded Accordion: Individual Nodes in atp_order */}
                  {isExpanded && (
                    <div
                      className={`border-t px-3.5 py-2.5 divide-y ${
                        isSlate
                          ? "border-slate-700/80 divide-slate-800"
                          : "border-slate-200 divide-slate-200/70"
                      }`}
                    >
                      {unit.nodes.map((node) => {
                        const ns = nodeStatsById[node.node_id];
                        const totalLearners = data?.matrix.length ?? 0;
                        const masteredCount = ns?.masteredCount ?? 0;
                        const nodePct = ns?.masteryPct ?? 0;
                        const stuckCount = ns?.stuckCount ?? 0;

                        return (
                          <div
                            key={node.node_id}
                            className="py-2 first:pt-1 last:pb-1 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                    isSlate
                                      ? "bg-slate-900 text-slate-400"
                                      : "bg-white border border-slate-200 text-slate-500"
                                  }`}
                                >
                                  #{node.atp_order}
                                </span>
                                <span className="text-xs sm:text-sm font-semibold">
                                  {node.title}
                                </span>
                                {node.teacher_unlocked && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                      isSlate
                                        ? "border-indigo-700 bg-indigo-950/70 text-indigo-200"
                                        : "border-indigo-200 bg-indigo-50 text-indigo-800"
                                    }`}
                                  >
                                    Unlocked for Class
                                  </span>
                                )}
                                {stuckCount > 0 && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                      isSlate
                                        ? "border-rose-700 bg-rose-950 text-rose-200"
                                        : "border-rose-300 bg-rose-50 text-rose-800"
                                    }`}
                                  >
                                    {formatSaNumber(stuckCount)} stuck
                                  </span>
                                )}
                              </div>
                              <p className={`text-[11px] ${mutedText}`}>
                                {node.strand_label} · {node.exam_paper} ·{" "}
                                <span className="font-mono">{node.node_id}</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right tabular-nums">
                                <span className="text-xs font-bold">
                                  {formatSaPercent(nodePct, 0)}
                                </span>
                                <span className={`ml-1.5 text-[11px] ${mutedText}`}>
                                  ({formatSaNumber(masteredCount)}/
                                  {formatSaNumber(totalLearners)})
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => onOpenPrintStudio(node.node_id, 1)}
                                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                                  isSlate
                                    ? "border-slate-600 bg-slate-900 text-indigo-300 hover:border-indigo-400"
                                    : "border-slate-300 bg-white text-indigo-700 hover:bg-indigo-50"
                                }`}
                              >
                                Print Studio
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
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
            No active trouble spots in this term and paper filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {filteredTroubleSpots.map((spot) => {
              const spotStrand = formatCapsStrandLabel(
                spot.strand || spot.macro_strand_label || spot.macro_strand,
                spot.node_id,
                grade
              );
              return (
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
                      {(spot.atp_unit || spotStrand) && (
                        <p className={`text-[11px] ${mutedText}`}>
                          {spot.atp_term ? `Term ${spot.atp_term} · ` : ""}
                          {spot.atp_unit ? `${spot.atp_unit} · ` : ""}
                          {spotStrand}
                        </p>
                      )}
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
              );
            })}
          </div>
        )}
      </section>

      {/* Workstream B: Grouped Class Topic Unlocks (Term Pills + Collapsible CAPS Unit Accordions) */}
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
                  totalUnlockedCount > 0
                    ? isSlate
                      ? "border-indigo-700 bg-indigo-950/70 text-indigo-200"
                      : "border-indigo-200 bg-indigo-50 text-indigo-800"
                    : isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-300"
                    : "border-slate-200 bg-slate-100 text-slate-600"
                }`}
              >
                {formatSaNumber(totalUnlockedCount)} unlocked for Grade {grade}
              </span>
            </div>
            <p className={`text-xs leading-relaxed ${mutedText}`}>
              Open any Grade {grade} CAPS topic or unit for your whole class
              ahead of its prerequisites so learners can practise what you are
              teaching this week. Unfinished prerequisites stay visibly In
              Progress (never marked mastered).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <input
              type="search"
              value={unlockSearch}
              onChange={(e) => setUnlockSearch(e.target.value)}
              placeholder="Search topics or units..."
              aria-label="Filter curriculum topics for class unlock"
              className={`flex-1 sm:w-52 rounded-lg border px-2.5 py-1.5 text-xs focus:border-indigo-500 focus:outline-hidden ${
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

        {/* Term Filter Pills: All Terms, Term 1–4 */}
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Class unlocks term filter"
        >
          {(
            [
              { id: "ALL" as const, label: "All Terms" },
              { id: 1 as const, label: "Term 1" },
              { id: 2 as const, label: "Term 2" },
              { id: 3 as const, label: "Term 3" },
              { id: 4 as const, label: "Term 4" },
            ] as const
          ).map((pill) => {
            const active = unlockTermFilter === pill.id;
            return (
              <button
                key={String(pill.id)}
                type="button"
                onClick={() => setUnlockTermFilter(pill.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                  active
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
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

        {unlockUnitGroups.length === 0 ? (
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
          <div className="space-y-2.5">
            {unlockUnitGroups.map((group) => {
              const fullUnitNodes =
                fullNodesByUnlockUnitKey.get(group.unitKey) ?? group.nodes;
              const unlockedInUnit = fullUnitNodes.filter((n) =>
                Boolean(classUnlocksByNode[n.node_id] ?? n.teacher_unlocked)
              ).length;
              const allUnitUnlocked =
                fullUnitNodes.length > 0 &&
                unlockedInUnit === fullUnitNodes.length;
              const isUnitSaving =
                Boolean(unlockSavingByUnit[group.unitKey]) ||
                fullUnitNodes.some((n) => Boolean(unlockSavingByNode[n.node_id]));
              const isExpanded =
                autoExpandUnlocks || Boolean(expandedUnlockUnits[group.unitKey]);

              return (
                <div
                  key={group.unitKey}
                  data-testid={`class-unlock-unit-${group.unitKey}`}
                  className={`rounded-xl border transition ${
                    unlockedInUnit > 0
                      ? isSlate
                        ? "border-indigo-700/80 bg-indigo-950/15"
                        : "border-indigo-200 bg-indigo-50/25"
                      : isSlate
                      ? "border-slate-700/80 bg-slate-800/40"
                      : "border-slate-200 bg-slate-50/50"
                  }`}
                >
                  {/* Accordion Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setExpandedUnlockUnits((prev) => ({
                          ...prev,
                          [group.unitKey]: !prev[group.unitKey],
                        }))
                      }
                      className="min-w-0 flex-1 flex items-center gap-2.5 text-left cursor-pointer"
                    >
                      <span
                        aria-hidden="true"
                        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold transition-transform ${
                          isSlate
                            ? "bg-slate-800 text-slate-300"
                            : "bg-white border border-slate-200 text-slate-600"
                        } ${isExpanded ? "rotate-90" : ""}`}
                      >
                        ▸
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              isSlate
                                ? "bg-slate-700 text-slate-200"
                                : "bg-slate-200/80 text-slate-700"
                            }`}
                          >
                            Term {group.term}
                          </span>
                          <span className="text-xs sm:text-sm font-bold">
                            {group.unitName}
                          </span>
                          <span
                            className={`text-[11px] font-semibold tabular-nums ${
                              unlockedInUnit > 0
                                ? isSlate
                                  ? "text-indigo-300"
                                  : "text-indigo-700"
                                : mutedText
                            }`}
                          >
                            {formatSaNumber(unlockedInUnit)}/
                            {formatSaNumber(fullUnitNodes.length)} unlocked
                          </span>
                        </div>
                      </div>
                    </button>

                    {/* One-click Unlock Unit / Lock Unit button */}
                    <button
                      type="button"
                      disabled={isUnitSaving}
                      onClick={() =>
                        void handleToggleUnitUnlock(
                          group.unitKey,
                          group.unitName,
                          fullUnitNodes,
                          !allUnitUnlocked
                        )
                      }
                      className={`shrink-0 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer disabled:opacity-50 ${
                        allUnitUnlocked
                          ? isSlate
                            ? "border-slate-600 bg-slate-900 text-slate-200 hover:border-rose-400 hover:text-rose-200"
                            : "border-slate-300 bg-white text-slate-700 hover:border-rose-300 hover:text-rose-700"
                          : "border-indigo-500 bg-indigo-600 text-white hover:bg-indigo-500"
                      }`}
                    >
                      {isUnitSaving
                        ? "Saving..."
                        : allUnitUnlocked
                        ? "Lock Unit"
                        : "Unlock Unit"}
                    </button>
                  </div>

                  {/* Individual Topic Rows Inside Unit */}
                  {isExpanded && (
                    <div
                      className={`border-t px-3.5 py-2.5 space-y-2 ${
                        isSlate ? "border-slate-700/70" : "border-slate-200/80"
                      }`}
                    >
                      {group.nodes.map((node) => {
                        const isUnlocked = Boolean(
                          classUnlocksByNode[node.node_id] ??
                            node.teacher_unlocked
                        );
                        const isSaving = Boolean(
                          unlockSavingByNode[node.node_id]
                        );

                        return (
                          <div
                            key={node.node_id}
                            data-testid={`class-unlock-row-${node.node_id}`}
                            className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 rounded-xl border px-3 py-2 transition ${
                              isUnlocked
                                ? isSlate
                                  ? "border-indigo-600/80 bg-indigo-950/35"
                                  : "border-indigo-200 bg-white"
                                : isSlate
                                ? "border-slate-700/80 bg-slate-900/60"
                                : "border-slate-200/90 bg-white/85"
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`font-mono text-[10px] font-semibold ${mutedText}`}
                                >
                                  #{node.atp_order}
                                </span>
                                <p className="text-xs sm:text-sm font-semibold leading-snug break-words">
                                  {node.title}
                                </p>
                                {isUnlocked && (
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                      isSlate
                                        ? "border-indigo-600 bg-indigo-950 text-indigo-200"
                                        : "border-indigo-200 bg-indigo-50 text-indigo-700"
                                    }`}
                                  >
                                    Unlocked for Class
                                  </span>
                                )}
                              </div>
                              <p className={`text-[11px] truncate ${mutedText}`}>
                                {node.strand_label} ·{" "}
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
              Showing{" "}
              {effectiveAtpTab === "FULL_YEAR"
                ? "Full Year"
                : `Term ${effectiveAtpTab}`}
              {paperFilter !== "ALL" ? ` · ${paperFilter}` : ""} in exact CAPS
              ATP order. Select a learner or topic header to inspect.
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

        {!data || data.matrix.length === 0 || pacingFilteredNodes.length === 0 ? (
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
                  {pacingFilteredNodes.map((node) => (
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
                    {pacingFilteredNodes.map((node) => {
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
