"use client";

import React, { useMemo, useState } from "react";
import type { WorkspaceTheme } from "./notebook/theme";
import type { CurriculumFrontierNode } from "../lib/practiceApi";
import { formatCapsStrandLabel } from "../lib/capsStrand";
import { formatSaNumber } from "../lib/teacherApi";
import LearnerLeaderboardCard from "./LearnerLeaderboardCard";

export interface DailyXPPoint {
  day_short: string;
  date_iso: string;
  xp_earned: number;
  active_minutes: number;
  questions_answered: number;
}

export interface PrerequisiteSummary {
  node_id: string;
  topic_title: string;
  is_mastered: boolean;
}

export interface ModuleLessonCard {
  node_id: string;
  node_uuid?: string | null;
  grade: number;
  topic_title: string;
  macro_strand: string;
  strand?: string | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  status: "MASTERED" | "UNLOCKED" | "LOCKED" | string;
  progress_pct: number;
  consecutive_passes: number;
  passes_target: number;
  xp_reward: number;
  prerequisites: PrerequisiteSummary[];
  teacher_unlocked?: boolean;
  has_incomplete_prerequisites?: boolean;
  incomplete_prerequisite_ids?: string[];
}

export interface CompiledBlueprintSummary {
  node_id: string;
  node_uuid?: string | null;
  title: string;
  grade: number;
  term: number;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  topic: string;
  macro_strand: string;
  strand?: string | null;
  generator_module: string;
  working_mode: string;
  calculator_policy: string;
  mastery_streak_required: number;
  streak_reset_policy: string;
  review_reps_required: number;
  is_diagnostic_anchor: boolean;
  prerequisite_ids: string[];
  prerequisite_weights?: Record<string, number>;
  fire_credit_weights: Record<string, number>;
  unlocks: string[];
  target_seconds_per_item?: number | null;
  display_order?: number | null;
  is_compiled?: boolean;
  has_lesson_markdown: boolean;
}

export const BLUEPRINT_TOPIC_ORDER = [
  "gr9_num_",
  "gr9_int_",
  "gr9_rat_",
  "gr9_fin_",
  "gr9_exp_",
  "gr9_pat_",
  "gr9_fnc_",
  "gr9_alg_",
  "gr9_equ_",
  "gr9_ssg_",
] as const;

const BLUEPRINT_TOPIC_FALLBACKS: Record<string, string> = {
  gr9_num_: "Whole Numbers",
  gr9_int_: "Integers",
  gr9_rat_: "Common Fractions, Ratio & Proportion",
  gr9_fin_: "Financial Mathematics",
  gr9_exp_: "Exponents",
  gr9_pat_: "Numeric and Geometric Patterns",
  gr9_fnc_: "Functions and Relationships",
  gr9_alg_: "Algebraic Expressions",
  gr9_equ_: "Algebraic Equations",
  gr9_ssg_: "Space and Shape (Geometry)",
};

export const BLUEPRINT_NODE_METADATA: Record<
  string,
  { title: string; topic: string; term: number }
> = {
  gr9_alg_006: {
    title: "Factorising by Highest Common Factor (Monomial HCF)",
    topic: "Factorisation",
    term: 2,
  },
  gr9_alg_007: {
    title: "Common Bracket, Sign-Change and Grouping in Pairs",
    topic: "Factorisation",
    term: 2,
  },
  gr9_alg_008: {
    title: "Difference of Two Squares (DOTS)",
    topic: "Factorisation",
    term: 2,
  },
  gr9_alg_009: {
    title: "Factorising Quadratic Trinomials",
    topic: "Factorisation",
    term: 2,
  },
  gr9_alg_010: {
    title: "Simplifying Algebraic Fractions by Factorisation",
    topic: "Algebraic Fractions",
    term: 2,
  },
  gr9_alg_011: {
    title: "Multiplying and Dividing Algebraic Fractions",
    topic: "Algebraic Fractions",
    term: 2,
  },
  gr9_alg_012: {
    title: "Adding and Subtracting Algebraic Fractions: Monomial Denominators",
    topic: "Algebraic Fractions",
    term: 2,
  },
  gr9_alg_013: {
    title:
      "Adding and Subtracting Algebraic Fractions: Simple Binomial Denominators",
    topic: "Algebraic Fractions",
    term: 2,
  },
  gr9_equ_001: {
    title: "Linear Equations with Brackets and Variables on Both Sides",
    topic: "Algebraic Equations",
    term: 2,
  },
  gr9_equ_002: {
    title: "Linear Equations with Numerical Fractions (LCD Method)",
    topic: "Algebraic Equations",
    term: 2,
  },
  gr9_equ_003: {
    title: "Equations with Variables in the Denominator and Domain Restrictions",
    topic: "Algebraic Equations",
    term: 2,
  },
  gr9_equ_004: {
    title: "Solving Quadratic Equations by Factorisation",
    topic: "Algebraic Equations",
    term: 2,
  },
  gr9_equ_005: {
    title: "Modelling and Solving Word Problems Using Algebraic Equations",
    topic: "Algebraic Equations",
    term: 2,
  },
};

export function resolveBlueprintTopic(bp: CompiledBlueprintSummary): string {
  const raw = bp.atp_unit?.trim() || bp.topic?.trim();
  if (raw) return raw;
  const nodeMeta = BLUEPRINT_NODE_METADATA[bp.node_id];
  if (nodeMeta?.topic) return nodeMeta.topic;
  const prefix = BLUEPRINT_TOPIC_ORDER.find((p) => bp.node_id.startsWith(p));
  return (prefix && BLUEPRINT_TOPIC_FALLBACKS[prefix]) || "Grade 9 CAPS";
}

export function resolveBlueprintTerm(bp: CompiledBlueprintSummary): number {
  if (bp.atp_term && bp.atp_term > 0) return bp.atp_term;
  if (bp.term && bp.term > 0) return bp.term;
  return BLUEPRINT_NODE_METADATA[bp.node_id]?.term ?? 0;
}

export function resolveBlueprintTitle(bp: CompiledBlueprintSummary): string {
  const raw = bp.title?.trim();
  if (raw) return raw;
  return BLUEPRINT_NODE_METADATA[bp.node_id]?.title ?? bp.node_id;
}

export function formatStrandLabel(raw?: string | null, nodeId?: string): string {
  return formatCapsStrandLabel(raw, nodeId, 9);
}

/**
 * Preserve the exact pedagogical topological / ATP order returned by the backend.
 */
export function sortBlueprintsCanonical(
  nodes: CompiledBlueprintSummary[]
): CompiledBlueprintSummary[] {
  const copy = [...nodes];
  if (copy.some((n) => n.atp_order !== null && n.atp_order !== undefined)) {
    copy.sort(
      (a, b) =>
        (a.atp_order ?? Number.MAX_SAFE_INTEGER) -
        (b.atp_order ?? Number.MAX_SAFE_INTEGER)
    );
  }
  return copy;
}

export interface BlueprintTopicGroup {
  topic: string;
  macroStrand: string;
  nodes: CompiledBlueprintSummary[];
}

export function groupBlueprintsByTopic(
  nodes: CompiledBlueprintSummary[]
): BlueprintTopicGroup[] {
  const ordered = sortBlueprintsCanonical(nodes);
  const groups: BlueprintTopicGroup[] = [];
  const byTopic = new Map<string, BlueprintTopicGroup>();

  for (const bp of ordered) {
    const topic = resolveBlueprintTopic(bp);
    let group = byTopic.get(topic);
    if (!group) {
      group = {
        topic,
        macroStrand: formatStrandLabel(
          bp.strand || bp.macro_strand,
          bp.node_id
        ),
        nodes: [],
      };
      byTopic.set(topic, group);
      groups.push(group);
    }
    group.nodes.push(bp);
  }

  return groups;
}

export interface LearnerDashboardData {
  learner_id: string;
  display_name: string;
  enrolled_grade: number;
  module_title: string;
  module_completion_pct: number;
  total_xp: number;
  today_xp: number;
  daily_goal_xp: number;
  week_total_xp: number;
  weekly_series: DailyXPPoint[];
  lessons: ModuleLessonCard[];
  /** Optional backend streak data; hidden gracefully when absent. */
  streak_days?: number;
  streak_freeze_active?: boolean;
  /** Batch 3 unified DAG router and spaced review fields. */
  due_reviews_count?: number;
  due_review_node_ids?: string[];
  next_up_node_id?: string | null;
  next_up_task_type?: "LESSON" | "REVIEW" | string;
}

interface LearnerDashboardProps {
  data: LearnerDashboardData;
  localProgressByNode: Record<string, number>;
  blueprints?: CompiledBlueprintSummary[];
  /** Optional node metadata from GET /v1/curriculum/frontier. */
  frontierByNode?: Record<string, CurriculumFrontierNode>;
  onSelectLesson: (nodeId: string, startKp?: number) => void;
  /** Launches the unified DAG router (GET /v1/practice/next without hardcoded node_id). */
  onAutoRoute?: () => void;
  /** Inspector On shows raw node IDs; Off hides them. */
  inspector?: boolean;
  theme?: WorkspaceTheme;
}

interface UnifiedPathLesson {
  node_id: string;
  title: string;
  grade: number;
  atp_term: number;
  atp_unit: string;
  atp_order: number;
  strand_label: string;
  progress_pct: number;
  is_mastered: boolean;
  is_review_due: boolean;
  teacher_unlocked: boolean;
  has_incomplete_prerequisites: boolean;
  incomplete_prerequisite_ids: string[];
  prerequisite_ids: string[];
  is_unlocked: boolean;
}

interface PathUnitGroup {
  unitKey: string;
  term: number;
  unitName: string;
  lessons: UnifiedPathLesson[];
  masteredCount: number;
  hasActiveLesson: boolean;
  hasTeacherUnlock: boolean;
}

type DashboardTab = "MY_PATH" | "PROGRESS_RANKS";

function extractFirstName(displayName?: string | null): string {
  const cleaned = (displayName || "").trim();
  if (!cleaned) return "Learner";
  return cleaned.split(/\s+/)[0] || cleaned;
}

export const LearnerDashboard: React.FC<LearnerDashboardProps> = ({
  data,
  localProgressByNode,
  blueprints = [],
  frontierByNode = {},
  onSelectLesson,
  onAutoRoute,
  inspector = false,
  theme = "light",
}) => {
  const isSlate = theme === "slate";
  const [activeTab, setActiveTab] = useState<DashboardTab>("MY_PATH");
  const [selectedTermOverride, setSelectedTermOverride] = useState<
    number | null
  >(null);
  const [manualUnitToggles, setManualUnitToggles] = useState<
    Record<string, boolean>
  >({});
  const [showStreakInfo, setShowStreakInfo] = useState<boolean>(false);

  const dueReviewCount = data.due_reviews_count ?? 0;
  const dueReviewNodeSet = useMemo(
    () => new Set(data.due_review_node_ids ?? []),
    [data.due_review_node_ids]
  );
  const hasDueReviews = dueReviewCount > 0;

  // Build unified ATP-ordered curriculum items combining data.lessons (which carries atp_term/atp_unit/atp_order/strand)
  // with compiled blueprints metadata.
  const unifiedLessons: UnifiedPathLesson[] = useMemo(() => {
    const bpById = new Map<string, CompiledBlueprintSummary>();
    for (const bp of blueprints) {
      bpById.set(bp.node_id, bp);
    }

    const dashById = new Map<string, ModuleLessonCard>();
    for (const l of data.lessons) {
      dashById.set(l.node_id, l);
    }

    const orderedNodeIds: string[] = [];
    const seen = new Set<string>();
    const addId = (nid: string) => {
      if (!nid || seen.has(nid)) return;
      seen.add(nid);
      orderedNodeIds.push(nid);
    };

    // Prefer data.lessons order first (strictly sorted by atp_order 1..53 from backend),
    // then any additional compiled blueprints not yet in data.lessons.
    for (const l of data.lessons) addId(l.node_id);
    for (const bp of sortBlueprintsCanonical(blueprints)) addId(bp.node_id);

    const rawItems = orderedNodeIds.map((nid, idx) => {
      const lesson = dashById.get(nid);
      const bp = bpById.get(nid);
      const frontierMeta = frontierByNode[nid];

      const localPct = localProgressByNode[nid] || 0;
      const baseMastered = lesson?.status === "MASTERED" || localPct >= 100;
      const effectivePct = baseMastered
        ? 100
        : Math.max(lesson?.progress_pct ?? 0, localPct);

      const teacherUnlocked = Boolean(
        lesson?.teacher_unlocked || frontierMeta?.teacher_unlocked
      );

      const prereqIds =
        bp?.prerequisite_ids && bp.prerequisite_ids.length > 0
          ? bp.prerequisite_ids
          : lesson?.prerequisites.map((p) => p.node_id) ?? [];

      const incompleteFromLesson =
        lesson?.incomplete_prerequisite_ids &&
        lesson.incomplete_prerequisite_ids.length > 0
          ? lesson.incomplete_prerequisite_ids
          : lesson?.prerequisites
              .filter((p) => !p.is_mastered)
              .map((p) => p.node_id) ?? [];

      const incompleteFromFrontier =
        frontierMeta?.incomplete_prerequisite_ids ?? [];

      const incompleteIds =
        incompleteFromLesson.length > 0
          ? incompleteFromLesson
          : incompleteFromFrontier.length > 0
          ? incompleteFromFrontier
          : prereqIds.filter((pid) => {
              const pDash = dashById.get(pid);
              const pPct = Math.max(
                pDash?.status === "MASTERED" ? 100 : pDash?.progress_pct ?? 0,
                localProgressByNode[pid] || 0
              );
              return pPct < 100;
            });

      const hasIncompletePrereqs = Boolean(
        lesson?.has_incomplete_prerequisites ||
          frontierMeta?.has_incomplete_prerequisites ||
          incompleteIds.length > 0
      );

      const prereqsMet =
        !hasIncompletePrereqs &&
        prereqIds.every((pid) => {
          const pDash = dashById.get(pid);
          const pPct = Math.max(
            pDash?.status === "MASTERED" ? 100 : pDash?.progress_pct ?? 0,
            localProgressByNode[pid] || 0
          );
          return pPct >= 100;
        });

      const isUnlocked =
        !baseMastered &&
        (teacherUnlocked ||
          lesson?.status === "UNLOCKED" ||
          prereqIds.length === 0 ||
          prereqsMet);

      const rawTerm =
        lesson?.atp_term ??
        bp?.atp_term ??
        (bp ? resolveBlueprintTerm(bp) : 0) ??
        BLUEPRINT_NODE_METADATA[nid]?.term ??
        1;
      const resolvedTerm = rawTerm >= 1 && rawTerm <= 4 ? rawTerm : 1;

      const resolvedUnit =
        lesson?.atp_unit?.trim() ||
        bp?.atp_unit?.trim() ||
        (bp ? resolveBlueprintTopic(bp) : "") ||
        BLUEPRINT_NODE_METADATA[nid]?.topic ||
        `Term ${resolvedTerm} Topics`;

      const resolvedOrder =
        lesson?.atp_order ?? bp?.atp_order ?? bp?.display_order ?? idx + 1;

      const resolvedTitle =
        lesson?.topic_title?.trim() ||
        (bp ? resolveBlueprintTitle(bp) : "") ||
        BLUEPRINT_NODE_METADATA[nid]?.title ||
        nid;

      const strandLabel = formatCapsStrandLabel(
        lesson?.strand ||
          bp?.strand ||
          lesson?.macro_strand ||
          bp?.macro_strand,
        nid,
        data.enrolled_grade || 9
      );

      return {
        node_id: nid,
        title: resolvedTitle,
        grade: lesson?.grade ?? bp?.grade ?? data.enrolled_grade ?? 9,
        atp_term: resolvedTerm,
        atp_unit: resolvedUnit,
        atp_order: resolvedOrder,
        strand_label: strandLabel,
        progress_pct: effectivePct,
        is_mastered: baseMastered || effectivePct >= 100,
        is_review_due: dueReviewNodeSet.has(nid),
        teacher_unlocked: teacherUnlocked,
        has_incomplete_prerequisites: hasIncompletePrereqs,
        incomplete_prerequisite_ids: incompleteIds,
        prerequisite_ids: prereqIds,
        is_unlocked: isUnlocked,
      };
    });

    return rawItems.sort((a, b) => a.atp_order - b.atp_order);
  }, [
    data.lessons,
    data.enrolled_grade,
    blueprints,
    frontierByNode,
    localProgressByNode,
    dueReviewNodeSet,
  ]);

  // Guardrail 3 (Access ≠ Mastery): track unfinished prerequisites of teacher-unlocked topics
  const unfinishedPrereqOfTeacherUnlockedSet = useMemo(() => {
    const set = new Set<string>();
    for (const item of unifiedLessons) {
      if (item.teacher_unlocked && item.has_incomplete_prerequisites) {
        for (const pid of item.incomplete_prerequisite_ids) {
          set.add(pid);
        }
      }
    }
    return set;
  }, [unifiedLessons]);

  const totalTopicsCount = unifiedLessons.length;
  const masteredTopicsCount = useMemo(
    () => unifiedLessons.filter((l) => l.is_mastered).length,
    [unifiedLessons]
  );

  const overallCompletionPct = useMemo(() => {
    if (totalTopicsCount === 0) return data.module_completion_pct;
    const sum = unifiedLessons.reduce(
      (acc, item) => acc + Math.min(100, item.progress_pct),
      0
    );
    return Math.round(sum / totalTopicsCount);
  }, [unifiedLessons, totalTopicsCount, data.module_completion_pct]);

  // Identify learner's active / next recommended lesson
  const upNextLesson: UnifiedPathLesson | null = useMemo(() => {
    if (data.next_up_node_id) {
      const exact = unifiedLessons.find(
        (l) => l.node_id === data.next_up_node_id
      );
      if (exact) return exact;
    }
    return (
      unifiedLessons.find(
        (l) => !l.is_mastered && l.is_unlocked && l.progress_pct > 0
      ) ??
      unifiedLessons.find((l) => !l.is_mastered && l.is_unlocked) ??
      unifiedLessons.find((l) => !l.is_mastered) ??
      unifiedLessons[0] ??
      null
    );
  }, [data.next_up_node_id, unifiedLessons]);

  const teacherUnlockedActiveLessons = useMemo(
    () =>
      unifiedLessons.filter(
        (l) => l.teacher_unlocked && !l.is_mastered
      ),
    [unifiedLessons]
  );

  // Group all lessons by Term -> CAPS Unit (strictly in atp_order)
  const unitsByTerm: Record<number, PathUnitGroup[]> = useMemo(() => {
    const result: Record<number, PathUnitGroup[]> = { 1: [], 2: [], 3: [], 4: [] };

    for (const term of [1, 2, 3, 4]) {
      const termLessons = unifiedLessons.filter((l) => l.atp_term === term);
      const map = new Map<string, PathUnitGroup>();
      for (const lesson of termLessons) {
        const key = `T${term}__${lesson.atp_unit}`;
        let grp = map.get(key);
        if (!grp) {
          grp = {
            unitKey: key,
            term,
            unitName: lesson.atp_unit,
            lessons: [],
            masteredCount: 0,
            hasActiveLesson: false,
            hasTeacherUnlock: false,
          };
          map.set(key, grp);
          result[term].push(grp);
        }
        grp.lessons.push(lesson);
        if (lesson.is_mastered) grp.masteredCount += 1;
        if (upNextLesson && lesson.node_id === upNextLesson.node_id) {
          grp.hasActiveLesson = true;
        }
        if (lesson.teacher_unlocked && !lesson.is_mastered) {
          grp.hasTeacherUnlock = true;
        }
      }
    }

    return result;
  }, [unifiedLessons, upNextLesson]);

  const activeTerm = upNextLesson?.atp_term ?? 1;
  const displayedTerm = selectedTermOverride ?? activeTerm;

  // Compute "Unit X of Y" in the active term for the Hero subtitle
  const activeTermUnits = unitsByTerm[activeTerm] ?? [];
  const activeUnitIdx = Math.max(
    0,
    activeTermUnits.findIndex((u) => u.hasActiveLesson)
  );
  const activeUnitNumber = activeTermUnits.length > 0 ? activeUnitIdx + 1 : 1;
  const activeTermUnitsCount = Math.max(1, activeTermUnits.length);

  const displayedUnits = unitsByTerm[displayedTerm] ?? [];

  const firstName = extractFirstName(data.display_name);
  const todayPct = Math.min(
    100,
    Math.round((data.today_xp / Math.max(1, data.daily_goal_xp)) * 100)
  );
  const maxChartScale = Math.max(
    100,
    ...data.weekly_series.map((d) => d.xp_earned)
  );

  const handleLaunchUpNext = () => {
    if (onAutoRoute) {
      onAutoRoute();
    } else if (upNextLesson) {
      onSelectLesson(upNextLesson.node_id, 1);
    }
  };

  // Quiet one-line classwork unlock link (show first teacher-unlocked topic if different from upNext, or show if any exists)
  const featuredClassworkUnlock = useMemo(() => {
    if (teacherUnlockedActiveLessons.length === 0) return null;
    const differentFromUpNext = teacherUnlockedActiveLessons.find(
      (l) => l.node_id !== upNextLesson?.node_id
    );
    return differentFromUpNext ?? teacherUnlockedActiveLessons[0];
  }, [teacherUnlockedActiveLessons, upNextLesson]);

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200/90 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";

  return (
    <div className="max-w-4xl mx-auto py-4 px-3.5 sm:px-6 space-y-4">
      {/* =====================================================================
          PERSONALISED HERO STRIP ("Welcome + You Are Here")
         ===================================================================== */}
      <section
        aria-label="Welcome and Current Progress"
        data-testid="up-next-action-card"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${
          hasDueReviews
            ? isSlate
              ? "border-amber-600/80 bg-amber-950/25 text-slate-100"
              : "border-amber-300 bg-amber-50/50 text-slate-900"
            : cardSurface
        }`}
      >
        {/* Welcome Line */}
        <div className="space-y-0.5">
          <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug">
            Welcome back, {firstName}
          </h1>
          <p className={`text-xs font-medium ${mutedText}`}>
            Grade {data.enrolled_grade} · Term {activeTerm} · Unit{" "}
            {activeUnitNumber} of {activeTermUnitsCount}
          </p>
        </div>

        {/* 3 Compact Inline Stat Chips on a Single Horizontal Row (360px-safe) */}
        <div
          className="grid grid-cols-3 gap-1.5 sm:gap-2.5"
          data-testid="hero-stat-chips"
        >
          <div
            className={`rounded-xl border px-2 py-2 sm:px-3 text-center ${
              isSlate
                ? "border-slate-700/90 bg-slate-800/70"
                : "border-slate-200 bg-slate-50/90"
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">
              Daily XP
            </div>
            <div className="text-xs sm:text-sm font-extrabold tabular-nums truncate">
              {formatSaNumber(data.today_xp)}/{formatSaNumber(data.daily_goal_xp)}{" "}
              XP
            </div>
          </div>

          <div
            className={`rounded-xl border px-2 py-2 sm:px-3 text-center ${
              isSlate
                ? "border-slate-700/90 bg-slate-800/70"
                : "border-slate-200 bg-slate-50/90"
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">
              Streak
            </div>
            <div
              data-testid="daily-streak"
              className="text-xs sm:text-sm font-extrabold text-orange-500 tabular-nums truncate"
            >
              🔥 {formatSaNumber(data.streak_days ?? 0)}d
            </div>
          </div>

          <div
            className={`rounded-xl border px-2 py-2 sm:px-3 text-center ${
              isSlate
                ? "border-slate-700/90 bg-slate-800/70"
                : "border-slate-200 bg-slate-50/90"
            }`}
          >
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 truncate">
              Mastery
            </div>
            <div className="text-xs sm:text-sm font-extrabold text-indigo-600 dark:text-indigo-300 tabular-nums truncate">
              {formatSaNumber(masteredTopicsCount)}/
              {formatSaNumber(totalTopicsCount)}
            </div>
          </div>
        </div>

        {/* Clean "You Are Here" Action Block */}
        <div
          className={`rounded-xl border p-3.5 sm:p-4 space-y-3 ${
            isSlate
              ? "border-indigo-500/50 bg-slate-950/70"
              : "border-indigo-200/80 bg-indigo-50/45"
          }`}
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                  hasDueReviews
                    ? isSlate
                      ? "bg-amber-900 text-amber-200"
                      : "bg-amber-200 text-amber-900"
                    : isSlate
                    ? "bg-indigo-900 text-indigo-200"
                    : "bg-indigo-100 text-indigo-800"
                }`}
              >
                {hasDueReviews ? "Review Ready" : "You Are Here"}
              </span>
              {upNextLesson && (
                <span className={`text-[11px] font-medium ${mutedText}`}>
                  Term {upNextLesson.atp_term} · {upNextLesson.atp_unit}
                </span>
              )}
            </div>

            <h2 className="text-sm sm:text-base font-bold leading-snug">
              {hasDueReviews
                ? `Spaced Review Due (${dueReviewCount})`
                : upNextLesson?.title ?? "Your Next Mathematics Lesson"}
            </h2>
          </div>

          <button
            type="button"
            onClick={handleLaunchUpNext}
            className={`w-full min-h-[46px] inline-flex items-center justify-center rounded-xl px-4 py-2.5 text-sm font-bold text-white shadow-2xs transition cursor-pointer ${
              hasDueReviews
                ? "bg-amber-600 hover:bg-amber-500"
                : "bg-indigo-600 hover:bg-indigo-500"
            }`}
          >
            {hasDueReviews
              ? "Start Spaced Review →"
              : "Continue Learning →"}
          </button>

          {/* Quiet One-Line Classwork Unlock Link */}
          {featuredClassworkUnlock && (
            <button
              type="button"
              onClick={() =>
                onSelectLesson(featuredClassworkUnlock.node_id, 1)
              }
              className={`w-full text-left text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 pt-0.5 ${
                isSlate
                  ? "text-indigo-300 hover:text-indigo-200"
                  : "text-indigo-700 hover:text-indigo-900"
              }`}
            >
              <span aria-hidden="true">★</span>
              <span className="min-w-0 flex-1 leading-snug">
                Classwork unlocked by your teacher:{" "}
                <span className="underline underline-offset-2">
                  {featuredClassworkUnlock.title}
                </span>{" "}
                &rarr;
              </span>
            </button>
          )}
        </div>
      </section>

      {/* =====================================================================
          2-TAB SEGMENTED SWITCHER: My Path | Progress & Ranks
         ===================================================================== */}
      <div
        role="tablist"
        aria-label="Learn dashboard sections"
        className={`grid grid-cols-2 gap-1 rounded-2xl border p-1 ${
          isSlate
            ? "border-slate-700 bg-slate-900"
            : "border-slate-200 bg-slate-100"
        }`}
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "MY_PATH"}
          onClick={() => setActiveTab("MY_PATH")}
          className={`min-h-[40px] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === "MY_PATH"
              ? "bg-indigo-600 text-white shadow-2xs"
              : isSlate
              ? "text-slate-300 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          My Path
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "PROGRESS_RANKS"}
          onClick={() => setActiveTab("PROGRESS_RANKS")}
          className={`min-h-[40px] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold transition cursor-pointer ${
            activeTab === "PROGRESS_RANKS"
              ? "bg-indigo-600 text-white shadow-2xs"
              : isSlate
              ? "text-slate-300 hover:text-white"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Progress &amp; Ranks
        </button>
      </div>

      {/* =====================================================================
          TAB 1: MY PATH (Term 1-4 Bar + Collapsible CAPS Unit Accordions)
         ===================================================================== */}
      {activeTab === "MY_PATH" && (
        <section
          aria-label="My Learning Path"
          data-testid="blueprint-curriculum-map"
          className="space-y-3.5"
        >
          {/* Single-Row 4-Column Term Bar */}
          <div
            role="tablist"
            aria-label="Select term"
            className={`grid grid-cols-4 gap-1.5 rounded-xl border p-1 ${
              isSlate
                ? "border-slate-700 bg-slate-900"
                : "border-slate-200 bg-white"
            }`}
          >
            {([1, 2, 3, 4] as const).map((termNum) => {
              const isSelected = displayedTerm === termNum;
              const termHasUnlock = (unitsByTerm[termNum] ?? []).some(
                (u) => u.hasTeacherUnlock
              );
              return (
                <button
                  key={termNum}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedTermOverride(termNum)}
                  className={`relative min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : isSlate
                      ? "text-slate-300 hover:bg-slate-800 hover:text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span>Term {termNum}</span>
                  {termHasUnlock && (
                    <span
                      aria-label="Contains classwork unlock"
                      className={`ml-1 inline-block text-[10px] ${
                        isSelected ? "text-amber-300" : "text-amber-500"
                      }`}
                    >
                      ★
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Collapsible CAPS Unit Accordions */}
          {displayedUnits.length === 0 ? (
            <div
              className={`rounded-2xl border border-dashed p-6 text-center text-xs ${
                isSlate
                  ? "border-slate-700 text-slate-400"
                  : "border-slate-200 text-slate-500"
              }`}
            >
              No lessons scheduled for Term {displayedTerm} yet.
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedUnits.map((unit) => {
                // Auto-expand ONLY the learner's active unit and any unit with a teacher-unlocked classwork topic
                const defaultOpen =
                  unit.hasActiveLesson || unit.hasTeacherUnlock;
                const isExpanded =
                  unit.unitKey in manualUnitToggles
                    ? manualUnitToggles[unit.unitKey]
                    : defaultOpen;
                const unitPct =
                  unit.lessons.length > 0
                    ? Math.round(
                        (unit.masteredCount / unit.lessons.length) * 100
                      )
                    : 0;

                return (
                  <div
                    key={unit.unitKey}
                    data-testid={`path-unit-${unit.unitKey}`}
                    className={`rounded-2xl border transition ${
                      unit.hasActiveLesson
                        ? isSlate
                          ? "border-indigo-500/80 bg-slate-900"
                          : "border-indigo-300 bg-white shadow-2xs"
                        : cardSurface
                    }`}
                  >
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() =>
                        setManualUnitToggles((prev) => ({
                          ...prev,
                          [unit.unitKey]: !isExpanded,
                        }))
                      }
                      className="w-full min-h-[54px] px-4 py-3 text-left flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1 flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold transition-transform ${
                            isSlate
                              ? "bg-slate-800 text-slate-300"
                              : "bg-slate-100 text-slate-600"
                          } ${isExpanded ? "rotate-90" : ""}`}
                        >
                          ▸
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold leading-snug">
                              {unit.unitName}
                            </span>
                            {unit.hasTeacherUnlock && (
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                  isSlate
                                    ? "border-amber-700 bg-amber-950/70 text-amber-200"
                                    : "border-amber-300 bg-amber-50 text-amber-800"
                                }`}
                              >
                                ★ Classwork
                              </span>
                            )}
                          </div>
                          <p className={`text-[11px] ${mutedText}`}>
                            {unit.masteredCount} of {unit.lessons.length}{" "}
                            mastered
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div
                          className={`hidden sm:block h-1.5 w-16 rounded-full overflow-hidden ${
                            isSlate ? "bg-slate-800" : "bg-slate-200"
                          }`}
                        >
                          <div
                            className={`h-full rounded-full ${
                              unitPct === 100
                                ? "bg-emerald-500"
                                : "bg-indigo-600"
                            }`}
                            style={{ width: `${unitPct}%` }}
                          />
                        </div>
                        <span className="text-xs font-bold tabular-nums text-indigo-600 dark:text-indigo-300">
                          {unitPct}%
                        </span>
                      </div>
                    </button>

                    {/* Compact Tappable Lesson Rows (min-h-[48px]) */}
                    {isExpanded && (
                      <div
                        className={`border-t divide-y ${
                          isSlate
                            ? "border-slate-800 divide-slate-800"
                            : "border-slate-100 divide-slate-100"
                        }`}
                      >
                        {unit.lessons.map((lesson, lessonIdxInUnit) => {
                          const isCurrentUpNext =
                            upNextLesson?.node_id === lesson.node_id;
                          const isMastered = lesson.is_mastered;
                          const isClassworkUnlock =
                            !isMastered && lesson.teacher_unlocked;
                          const isUnfinishedPrereq =
                            !isMastered &&
                            unfinishedPrereqOfTeacherUnlockedSet.has(
                              lesson.node_id
                            );
                          const isActiveRow =
                            !isMastered &&
                            !isClassworkUnlock &&
                            (isCurrentUpNext ||
                              lesson.is_unlocked ||
                              lesson.progress_pct > 0 ||
                              isUnfinishedPrereq);
                          const isLocked =
                            !isMastered && !isClassworkUnlock && !isActiveRow;

                          // Build short non-truncating locked helper text
                          let lockedHint = "Complete earlier lesson first";
                          if (isLocked && lesson.incomplete_prerequisite_ids.length > 0) {
                            const firstPrereqId =
                              lesson.incomplete_prerequisite_ids[0];
                            const prereqIdxInUnit = unit.lessons.findIndex(
                              (l) => l.node_id === firstPrereqId
                            );
                            if (prereqIdxInUnit >= 0) {
                              lockedHint = `Complete Lesson ${prereqIdxInUnit + 1} first`;
                            } else if (lessonIdxInUnit > 0) {
                              lockedHint = `Complete Lesson ${lessonIdxInUnit} first`;
                            }
                          }

                          return (
                            <button
                              key={lesson.node_id}
                              type="button"
                              data-testid={`blueprint-card-${lesson.node_id}`}
                              onClick={() => onSelectLesson(lesson.node_id, 1)}
                              className={`w-full min-h-[48px] px-4 py-3 text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                                isCurrentUpNext
                                  ? isSlate
                                    ? "bg-indigo-950/35 hover:bg-indigo-950/55"
                                    : "bg-indigo-50/55 hover:bg-indigo-50"
                                  : isSlate
                                  ? "hover:bg-slate-800/60"
                                  : "hover:bg-slate-50"
                              }`}
                            >
                              <div className="min-w-0 flex-1 flex items-start gap-2.5">
                                {/* 4 Unmistakable Visual State Icons */}
                                <span
                                  aria-hidden="true"
                                  className={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                                    isMastered
                                      ? isSlate
                                        ? "bg-emerald-900/90 text-emerald-300"
                                        : "bg-emerald-100 text-emerald-700"
                                      : isClassworkUnlock
                                      ? isSlate
                                        ? "bg-amber-900/80 text-amber-200"
                                        : "bg-amber-100 text-amber-800"
                                      : isActiveRow
                                      ? "bg-indigo-600 text-white"
                                      : isSlate
                                      ? "bg-slate-800 text-slate-400"
                                      : "bg-slate-100 text-slate-400"
                                  }`}
                                >
                                  {isMastered
                                    ? "✓"
                                    : isClassworkUnlock
                                    ? "★"
                                    : isActiveRow
                                    ? "●"
                                    : "🔒"}
                                </span>

                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={`text-xs sm:text-sm font-semibold leading-snug ${
                                        isLocked ? mutedText : ""
                                      }`}
                                    >
                                      {lessonIdxInUnit + 1}. {lesson.title}
                                    </span>
                                    {inspector && (
                                      <span className="font-mono text-[10px] opacity-65">
                                        {lesson.node_id}
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    {isMastered && (
                                      <span
                                        className={
                                          isSlate
                                            ? "font-semibold text-emerald-300"
                                            : "font-semibold text-emerald-700"
                                        }
                                      >
                                        Mastered
                                      </span>
                                    )}
                                    {isClassworkUnlock && (
                                      <span
                                        data-testid="teacher-unlocked-badge"
                                        className={
                                          isSlate
                                            ? "font-semibold text-amber-300"
                                            : "font-semibold text-amber-800"
                                        }
                                      >
                                        Classwork Unlock
                                      </span>
                                    )}
                                    {!isMastered &&
                                      (isUnfinishedPrereq ||
                                        lesson.progress_pct > 0) && (
                                        <span
                                          data-testid="prerequisite-in-progress-badge"
                                          className={
                                            isSlate
                                              ? "font-semibold text-amber-300"
                                              : "font-semibold text-amber-700"
                                          }
                                        >
                                          In Progress
                                          {lesson.progress_pct > 0
                                            ? ` · ${lesson.progress_pct}%`
                                            : ""}
                                        </span>
                                      )}
                                    {isActiveRow &&
                                      !isUnfinishedPrereq &&
                                      lesson.progress_pct === 0 && (
                                        <span
                                          className={
                                            isSlate
                                              ? "font-semibold text-indigo-300"
                                              : "font-semibold text-indigo-700"
                                          }
                                        >
                                          {isCurrentUpNext
                                            ? "Continue"
                                            : "Ready"}
                                        </span>
                                      )}
                                    {lesson.is_review_due && (
                                      <span
                                        data-testid="review-due-badge"
                                        className={
                                          isSlate
                                            ? "font-semibold text-amber-300"
                                            : "font-semibold text-amber-700"
                                        }
                                      >
                                        · Review Due
                                      </span>
                                    )}
                                    {isLocked && (
                                      <span className={`${mutedText} leading-snug`}>
                                        {lockedHint}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              <span
                                className={`shrink-0 text-xs font-semibold ${
                                  isLocked
                                    ? "text-slate-400"
                                    : isSlate
                                    ? "text-indigo-300"
                                    : "text-indigo-600"
                                }`}
                              >
                                {isMastered
                                  ? "Review"
                                  : isLocked
                                  ? "Preview"
                                  : isCurrentUpNext || lesson.progress_pct > 0
                                  ? "Continue →"
                                  : "Start →"}
                              </span>
                            </button>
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
      )}

      {/* =====================================================================
          TAB 2: PROGRESS & RANKS (XP, Daily Goal, 7-Day Chart & Leaderboard)
         ===================================================================== */}
      {activeTab === "PROGRESS_RANKS" && (
        <div className="space-y-4">
          {/* Course Progress Ring + Total XP / Daily Goal */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Course Progress Card */}
            <div
              className={`rounded-2xl border shadow-2xs p-5 flex items-center justify-between gap-4 ${cardSurface}`}
            >
              <div className="space-y-1">
                <span
                  className={`text-[11px] font-bold tracking-wider uppercase ${
                    isSlate ? "text-indigo-400" : "text-indigo-600"
                  }`}
                >
                  Grade {data.enrolled_grade} Mathematics
                </span>
                <h2 className="text-base font-bold leading-snug">
                  Overall Curriculum Progress
                </h2>
                <p className={`text-xs ${mutedText}`}>
                  {formatSaNumber(masteredTopicsCount)} of{" "}
                  {formatSaNumber(totalTopicsCount)} topics mastered
                </p>
              </div>

              <div
                className={`relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full border-4 border-indigo-500 ${
                  isSlate ? "bg-indigo-950/60" : "bg-indigo-50/60"
                }`}
              >
                <span
                  className={`text-sm font-extrabold tabular-nums ${
                    isSlate ? "text-indigo-200" : "text-indigo-950"
                  }`}
                >
                  {overallCompletionPct}%
                </span>
              </div>
            </div>

            {/* Total XP + Daily Goal + Compact Streak Protector Info Popover */}
            <div
              className={`rounded-2xl border shadow-2xs p-5 space-y-3 ${cardSurface}`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <span className={`text-xs font-semibold ${mutedText}`}>
                    Total Earned
                  </span>
                  <div
                    className={`text-2xl font-extrabold tracking-tight tabular-nums ${
                      isSlate ? "text-indigo-200" : "text-indigo-950"
                    }`}
                  >
                    {formatSaNumber(data.total_xp)} XP
                  </div>
                </div>

                {data.streak_days !== undefined && (
                  <div className="relative flex items-center gap-1.5">
                    <span className="text-xs font-bold text-orange-500">
                      🔥 {formatSaNumber(data.streak_days)}-Day Streak
                    </span>
                    <button
                      type="button"
                      aria-label="Streak Protector information"
                      aria-expanded={showStreakInfo}
                      onClick={() => setShowStreakInfo((v) => !v)}
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full border text-[11px] font-bold transition cursor-pointer ${
                        isSlate
                          ? "border-slate-600 bg-slate-800 text-slate-300 hover:border-indigo-400"
                          : "border-slate-300 bg-slate-50 text-slate-600 hover:border-indigo-400"
                      }`}
                    >
                      i
                    </button>
                    {showStreakInfo && (
                      <div
                        role="tooltip"
                        className={`absolute right-0 top-7 z-20 w-64 rounded-xl border p-3 text-[11px] leading-relaxed shadow-lg ${
                          isSlate
                            ? "border-slate-600 bg-slate-800 text-slate-200"
                            : "border-slate-200 bg-white text-slate-700"
                        }`}
                      >
                        <p className="font-bold mb-1">
                          {data.streak_freeze_active
                            ? "Streak Grace Active"
                            : "6-Day Streak Protector"}
                        </p>
                        <p>
                          Includes automatic weekend grace plus 1 earned weekday
                          grace day for every 6 consecutive active days.
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-semibold ${mutedText}`}>
                    Daily Goal
                  </span>
                  <span className="font-bold tabular-nums">
                    {formatSaNumber(data.today_xp)} /{" "}
                    {formatSaNumber(data.daily_goal_xp)} XP
                  </span>
                </div>
                <div
                  className={`h-2.5 w-full rounded-full overflow-hidden ${
                    isSlate ? "bg-slate-800" : "bg-slate-100"
                  }`}
                >
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    style={{ width: `${todayPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Last 7 Days XP Bar Chart */}
          <div
            className={`rounded-2xl border shadow-2xs p-4 sm:p-5 space-y-3 ${cardSurface}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold">Last 7 Days</span>
              <span
                className={`text-sm font-extrabold tabular-nums ${
                  isSlate ? "text-indigo-300" : "text-indigo-700"
                }`}
              >
                {formatSaNumber(data.week_total_xp)} XP
              </span>
            </div>

            <div className="relative pt-1">
              <div
                className={`flex items-end justify-between gap-2 h-32 border-b pb-2 px-2 ${
                  isSlate ? "border-slate-700" : "border-slate-200"
                }`}
              >
                {data.weekly_series.map((pt, idx) => {
                  const heightPct = Math.min(
                    100,
                    Math.round((pt.xp_earned / maxChartScale) * 100)
                  );
                  return (
                    <div
                      key={idx}
                      title={`${pt.date_iso}: ${pt.xp_earned} XP (${pt.active_minutes} min, ${pt.questions_answered} items)`}
                      className="flex-1 flex flex-col items-center justify-end h-full group"
                    >
                      <span
                        className={`text-[10px] font-semibold mb-1 transition tabular-nums ${
                          isSlate ? "text-slate-300" : "text-slate-600"
                        } ${
                          pt.xp_earned > 0
                            ? "opacity-100"
                            : "opacity-0 group-hover:opacity-100"
                        }`}
                      >
                        {pt.xp_earned > 0 ? pt.xp_earned : "0"}
                      </span>
                      <div
                        className={`w-full max-w-[18px] rounded-t-md h-24 flex items-end overflow-hidden ${
                          isSlate ? "bg-slate-800" : "bg-slate-100"
                        }`}
                      >
                        <div
                          className={`w-full rounded-t-md transition-all duration-300 ${
                            pt.xp_earned > 0
                              ? "bg-amber-400"
                              : "bg-transparent"
                          }`}
                          style={{
                            height:
                              pt.xp_earned > 0
                                ? `${Math.max(10, heightPct)}%`
                                : "0%",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between px-2 pt-2 text-[11px] font-semibold text-slate-400">
                {data.weekly_series.map((pt, idx) => (
                  <span
                    key={idx}
                    className={`flex-1 text-center ${
                      idx === 6
                        ? isSlate
                          ? "text-indigo-400 font-bold"
                          : "text-indigo-700 font-bold"
                        : ""
                    }`}
                  >
                    {pt.day_short}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 3-Window Learner Leaderboard (Top 5 + Private Personal Standing) */}
          <LearnerLeaderboardCard
            learnerId={data.learner_id}
            grade={data.enrolled_grade}
            theme={theme}
          />
        </div>
      )}
    </div>
  );
};

export default LearnerDashboard;
