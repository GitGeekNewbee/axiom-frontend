"use client";

import React, { useState } from "react";
import type { WorkspaceTheme } from "./notebook/theme";
import type { CurriculumFrontierNode } from "../lib/practiceApi";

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
  topic: string;
  macro_strand: string;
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

const BLUEPRINT_STRAND_FALLBACKS: Record<string, string> = {
  gr9_num_: "Numbers, Operations and Relationships",
  gr9_int_: "Numbers, Operations and Relationships",
  gr9_rat_: "Numbers, Operations and Relationships",
  gr9_fin_: "Numbers, Operations and Relationships",
  gr9_exp_: "Numbers, Operations and Relationships",
  gr9_pat_: "Patterns, Functions and Algebra",
  gr9_fnc_: "Patterns, Functions and Algebra",
  gr9_alg_: "Patterns, Functions and Algebra",
  gr9_equ_: "Patterns, Functions and Algebra",
  gr9_ssg_: "Space and Shape (Geometry)",
};

export function resolveBlueprintTopic(bp: CompiledBlueprintSummary): string {
  const raw = bp.topic?.trim();
  if (raw) return raw;
  const nodeMeta = BLUEPRINT_NODE_METADATA[bp.node_id];
  if (nodeMeta?.topic) return nodeMeta.topic;
  const prefix = BLUEPRINT_TOPIC_ORDER.find((p) => bp.node_id.startsWith(p));
  return (prefix && BLUEPRINT_TOPIC_FALLBACKS[prefix]) || "Grade 9 CAPS";
}

export function resolveBlueprintTerm(bp: CompiledBlueprintSummary): number {
  if (bp.term && bp.term > 0) return bp.term;
  return BLUEPRINT_NODE_METADATA[bp.node_id]?.term ?? 0;
}

export function resolveBlueprintTitle(bp: CompiledBlueprintSummary): string {
  const raw = bp.title?.trim();
  if (raw) return raw;
  return BLUEPRINT_NODE_METADATA[bp.node_id]?.title ?? bp.node_id;
}

export function formatStrandLabel(raw?: string | null, nodeId?: string): string {
  const cleaned = raw?.trim();
  if (cleaned) {
    if (cleaned === cleaned.toUpperCase() || cleaned.includes("_")) {
      return cleaned
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase())
        .replace(/\bAnd\b/g, "and")
        .replace(/\bOf\b/g, "of");
    }
    return cleaned;
  }
  if (nodeId) {
    const prefix = BLUEPRINT_TOPIC_ORDER.find((p) => nodeId.startsWith(p));
    if (prefix && BLUEPRINT_STRAND_FALLBACKS[prefix]) {
      return BLUEPRINT_STRAND_FALLBACKS[prefix];
    }
  }
  return "";
}

/**
 * Preserve the exact pedagogical topological order returned by
 * `GET /v1/curriculum/blueprints` (e.g. Space & Shape:
 * `gr9_ssg_008 -> gr9_ssg_009 -> gr9_ssg_010 -> gr9_ssg_001 -> gr9_ssg_005 -> gr9_ssg_002 -> gr9_ssg_014`).
 * Never re-sort alphabetically by `node_id` on the client.
 */
export function sortBlueprintsCanonical(
  nodes: CompiledBlueprintSummary[]
): CompiledBlueprintSummary[] {
  return [...nodes];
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
        macroStrand: formatStrandLabel(bp.macro_strand, bp.node_id),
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
  const [showCompletedLessons, setShowCompletedLessons] =
    useState<boolean>(true);
  const [blueprintTopicFilter, setBlueprintTopicFilter] =
    useState<string>("ALL");

  const sortedBlueprints = sortBlueprintsCanonical(blueprints);
  const allTopicGroups = groupBlueprintsByTopic(sortedBlueprints);
  const blueprintTerms = Array.from(
    new Set(
      sortedBlueprints
        .map((bp) => resolveBlueprintTerm(bp))
        .filter((t) => t > 0)
    )
  ).sort((a, b) => a - b);
  const blueprintTermRangeLabel =
    blueprintTerms.length > 1
      ? `Terms ${blueprintTerms[0]}–${blueprintTerms[blueprintTerms.length - 1]}`
      : blueprintTerms.length === 1
      ? `Term ${blueprintTerms[0]}`
      : "CAPS";
  const blueprintTitleById: Record<string, string> = {};
  for (const bp of sortedBlueprints) {
    blueprintTitleById[bp.node_id] = resolveBlueprintTitle(bp);
  }
  const visibleTopicGroups =
    blueprintTopicFilter === "ALL"
      ? allTopicGroups
      : allTopicGroups.filter((g) => g.topic === blueprintTopicFilter);

  const blueprintMasteredCount = sortedBlueprints.filter(
    (bp) => (localProgressByNode[bp.node_id] || 0) >= 100
  ).length;
  const blueprintCompletionPct =
    sortedBlueprints.length > 0
      ? Math.round(
          sortedBlueprints.reduce(
            (sum, bp) => sum + Math.min(100, localProgressByNode[bp.node_id] || 0),
            0
          ) / sortedBlueprints.length
        )
      : data.module_completion_pct;

  const dueReviewCount = data.due_reviews_count ?? 0;
  const dueReviewNodeSet = new Set(data.due_review_node_ids ?? []);
  const hasDueReviews = dueReviewCount > 0;

  const todayPct = Math.min(
    100,
    Math.round((data.today_xp / Math.max(1, data.daily_goal_xp)) * 100)
  );
  const maxChartScale = Math.max(
    100,
    ...data.weekly_series.map((d) => d.xp_earned)
  );

  // Merge local session KP passes and frontier unlock metadata into lesson progress
  const enrichedLessons = data.lessons.map((lesson) => {
    const localPct = localProgressByNode[lesson.node_id] || 0;
    const effectivePct =
      lesson.status === "MASTERED"
        ? 100
        : Math.max(lesson.progress_pct, localPct);
    const frontierMeta = frontierByNode[lesson.node_id];
    const teacherUnlocked = Boolean(
      lesson.teacher_unlocked || frontierMeta?.teacher_unlocked
    );
    const incompleteIds =
      lesson.incomplete_prerequisite_ids &&
      lesson.incomplete_prerequisite_ids.length > 0
        ? lesson.incomplete_prerequisite_ids
        : frontierMeta?.incomplete_prerequisite_ids ??
          lesson.prerequisites
            .filter((p) => !p.is_mastered)
            .map((p) => p.node_id);
    const hasIncompletePrereqs = Boolean(
      lesson.has_incomplete_prerequisites ||
        frontierMeta?.has_incomplete_prerequisites ||
        incompleteIds.length > 0
    );
    return {
      ...lesson,
      progress_pct: effectivePct,
      teacher_unlocked: teacherUnlocked,
      has_incomplete_prerequisites: hasIncompletePrereqs,
      incomplete_prerequisite_ids: incompleteIds,
    };
  });

  const lessonByNodeId: Record<string, (typeof enrichedLessons)[number]> = {};
  for (const l of enrichedLessons) {
    lessonByNodeId[l.node_id] = l;
  }

  // Track any unfinished prerequisite IDs referenced by teacher-unlocked nodes
  // so those prerequisites stay visibly marked In Progress (never green/mastered).
  const unfinishedPrereqOfTeacherUnlockedSet = new Set<string>();
  for (const l of enrichedLessons) {
    if (l.teacher_unlocked && l.has_incomplete_prerequisites) {
      for (const pid of l.incomplete_prerequisite_ids ?? []) {
        if ((localProgressByNode[pid] || 0) < 100) {
          unfinishedPrereqOfTeacherUnlockedSet.add(pid);
        }
      }
    }
  }
  for (const fn of Object.values(frontierByNode)) {
    if (fn.teacher_unlocked && fn.has_incomplete_prerequisites) {
      for (const pid of fn.incomplete_prerequisite_ids) {
        if ((localProgressByNode[pid] || 0) < 100) {
          unfinishedPrereqOfTeacherUnlockedSet.add(pid);
        }
      }
    }
  }

  // Separate unmastered (Up Next / Locked) from Mastered (100%) lessons
  const activeAndUpcomingLessons = enrichedLessons.filter(
    (l) => l.status !== "MASTERED" && l.progress_pct < 100
  );
  const completedLessons = enrichedLessons.filter(
    (l) => l.status === "MASTERED" || l.progress_pct >= 100
  );

  // Identify the primary active lesson to highlight at the very top
  const primaryActiveNodeId =
    activeAndUpcomingLessons.find(
      (l) =>
        (l.status === "UNLOCKED" || l.teacher_unlocked) && l.progress_pct > 0
    )?.node_id ||
    activeAndUpcomingLessons.find(
      (l) => l.status === "UNLOCKED" || l.teacher_unlocked
    )?.node_id ||
    activeAndUpcomingLessons[0]?.node_id ||
    enrichedLessons[0]?.node_id;

  const fallbackNextNodeId =
    sortedBlueprints.find((bp) => {
      const pct = localProgressByNode[bp.node_id] || 0;
      if (pct >= 100) return false;
      const isTeacherUnlocked = Boolean(
        lessonByNodeId[bp.node_id]?.teacher_unlocked ||
          frontierByNode[bp.node_id]?.teacher_unlocked
      );
      return (
        isTeacherUnlocked ||
        bp.prerequisite_ids.every(
          (pid) => (localProgressByNode[pid] || 0) >= 100
        )
      );
    })?.node_id ||
    sortedBlueprints.find(
      (bp) => (localProgressByNode[bp.node_id] || 0) < 100
    )?.node_id ||
    primaryActiveNodeId ||
    null;

  const upNextNodeId = data.next_up_node_id || fallbackNextNodeId;
  const upNextTopicTitle = upNextNodeId
    ? blueprintTitleById[upNextNodeId] ||
      BLUEPRINT_NODE_METADATA[upNextNodeId]?.title ||
      enrichedLessons.find((l) => l.node_id === upNextNodeId)?.topic_title ||
      "Your Next Mathematics Topic"
    : "Your Next Mathematics Topic";

  const handleLaunchUpNext = () => {
    if (onAutoRoute) {
      onAutoRoute();
    } else if (upNextNodeId) {
      onSelectLesson(upNextNodeId, 1);
    }
  };

  const renderLessonCard = (lesson: ModuleLessonCard) => {
    const isPrimaryActive = lesson.node_id === primaryActiveNodeId;
    const isMastered =
      lesson.status === "MASTERED" || lesson.progress_pct >= 100;
    const isReviewDue = dueReviewNodeSet.has(lesson.node_id);
    const isTeacherUnlocked = Boolean(
      lesson.teacher_unlocked || frontierByNode[lesson.node_id]?.teacher_unlocked
    );
    const isUnfinishedPrereq =
      !isMastered && unfinishedPrereqOfTeacherUnlockedSet.has(lesson.node_id);
    const prereqsMet =
      !lesson.has_incomplete_prerequisites &&
      lesson.prerequisites.every((p) => p.is_mastered);
    const isUnlocked =
      !isMastered &&
      (isTeacherUnlocked || lesson.status === "UNLOCKED" || prereqsMet);
    const isLocked = !isMastered && !isUnlocked;

    return (
      <div
        key={lesson.node_id}
        className={`rounded-2xl border transition-all ${
          isPrimaryActive
            ? isSlate
              ? "bg-slate-900 border-indigo-500 shadow-sm ring-2 ring-indigo-500/20 p-5 sm:p-6"
              : "bg-white border-indigo-400 shadow-sm ring-2 ring-indigo-100 p-5 sm:p-6"
            : isMastered
            ? isSlate
              ? "border-emerald-800/80 bg-emerald-950/25 p-4 sm:p-5"
              : "border-emerald-200/90 bg-emerald-50/15 bg-white p-4 sm:p-5"
            : isUnlocked
            ? isSlate
              ? "bg-slate-900 border-slate-700 hover:border-indigo-500 p-5"
              : "bg-white border-slate-200/90 hover:border-indigo-200 p-5"
            : isSlate
            ? "border-slate-800 bg-slate-900/60 opacity-85 p-5"
            : "border-slate-200/70 bg-slate-50/40 opacity-85 p-5"
        }`}
      >
        {/* Top Row: Status Icon + Lesson Badge + XP Reward */}
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isMastered ? (
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold ${
                  isSlate
                    ? "bg-emerald-900 text-emerald-300"
                    : "bg-emerald-100 text-emerald-700"
                }`}
              >
                ✓
              </span>
            ) : isUnlocked ? (
              <svg
                className={`h-4 w-4 ${
                  isSlate ? "text-indigo-400" : "text-indigo-600"
                }`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"
                />
              </svg>
            ) : (
              <svg
                className="h-4 w-4 text-slate-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2.2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                />
              </svg>
            )}

            <span
              className={`text-xs font-bold ${
                isSlate ? "text-indigo-200" : "text-indigo-950"
              }`}
            >
              Lesson · Grade {lesson.grade}
            </span>
            {!isMastered &&
              (isTeacherUnlocked ? (
                <span
                  data-testid="teacher-unlocked-badge"
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isSlate
                      ? "bg-indigo-950/70 border-indigo-700 text-indigo-200"
                      : "bg-indigo-50 border-indigo-200 text-indigo-800"
                  }`}
                >
                  Unlocked by Teacher
                </span>
              ) : isUnfinishedPrereq ? (
                <span
                  data-testid="prerequisite-in-progress-badge"
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isSlate
                      ? "bg-amber-950/70 border-amber-700 text-amber-200"
                      : "bg-amber-50 border-amber-300 text-amber-800"
                  }`}
                >
                  In Progress
                </span>
              ) : isUnlocked ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    isSlate
                      ? "bg-emerald-950/70 border-emerald-700 text-emerald-300"
                      : "bg-emerald-50 border-emerald-300 text-emerald-700"
                  }`}
                >
                  🔓 Ready
                </span>
              ) : (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    isSlate
                      ? "bg-slate-800 border-slate-700 text-slate-400"
                      : "bg-slate-100 border-slate-300 text-slate-500"
                  }`}
                >
                  🔒 Locked
                </span>
              ))}
            {inspector && (
              <span
                className={`rounded px-2 py-0.5 font-mono text-[11px] font-semibold ${
                  isSlate
                    ? "bg-slate-800 text-slate-300"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {lesson.node_id}
              </span>
            )}
            {isPrimaryActive && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  isSlate
                    ? "bg-indigo-950 border-indigo-700 text-indigo-300"
                    : "bg-indigo-50 border-indigo-200 text-indigo-700"
                }`}
              >
                Up Next
              </span>
            )}
            {isReviewDue && (
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  isSlate
                    ? "bg-amber-950/70 border-amber-700 text-amber-300"
                    : "bg-amber-50 border-amber-300 text-amber-800"
                }`}
              >
                Review Due
              </span>
            )}
          </div>

          <span className="text-xs font-semibold text-slate-400">
            {lesson.xp_reward} XP
          </span>
        </div>

        {/* Specific Lesson Concept Title */}
        <h3
          className={`text-base sm:text-lg font-bold ${
            isSlate ? "text-slate-100" : "text-slate-900"
          }`}
        >
          {lesson.topic_title}
        </h3>

        {/* Progress Bar */}
        {(isPrimaryActive || lesson.progress_pct > 0 || isMastered) && (
          <div className="mt-2.5 flex items-center gap-3">
            <div
              className={`flex-1 h-2 rounded-full overflow-hidden ${
                isSlate ? "bg-slate-800" : "bg-slate-100"
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  isMastered ? "bg-emerald-500" : "bg-indigo-600"
                }`}
                style={{ width: `${lesson.progress_pct}%` }}
              />
            </div>
            <span
              className={`text-xs font-semibold w-10 text-right ${
                isSlate ? "text-slate-400" : "text-slate-500"
              }`}
            >
              {lesson.progress_pct}%
            </span>
          </div>
        )}

        {/* Prerequisites Section */}
        {lesson.prerequisites.length > 0 && (
          <div
            className={`mt-3.5 pt-3 border-t space-y-1.5 ${
              isSlate ? "border-slate-800" : "border-slate-100"
            }`}
          >
            <span
              className={`block text-[11px] font-bold tracking-wider ${
                isSlate ? "text-indigo-300" : "text-indigo-950"
              }`}
            >
              Prerequisites
            </span>
            <ul className="space-y-1">
              {lesson.prerequisites.map((prereq) => (
                <li
                  key={prereq.node_id}
                  className="flex items-center gap-2 text-xs"
                >
                  {prereq.is_mastered ? (
                    <span className="font-bold text-emerald-500">✓</span>
                  ) : (
                    <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400 ml-1 mr-0.5" />
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectLesson(prereq.node_id, 1)}
                    className={`hover:underline font-medium text-left cursor-pointer ${
                      isSlate
                        ? "text-indigo-400 hover:text-indigo-300"
                        : "text-indigo-600 hover:text-indigo-800"
                    }`}
                  >
                    {prereq.topic_title}
                    {inspector && (
                      <>
                        {" "}
                        <span className="text-slate-400 font-mono text-[11px]">
                          ({prereq.node_id})
                        </span>
                      </>
                    )}
                  </button>
                  {!prereq.is_mastered && (
                    <span
                      className={`rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${
                        isSlate
                          ? "border-amber-700/80 bg-amber-950/60 text-amber-300"
                          : "border-amber-300 bg-amber-50 text-amber-800"
                      }`}
                    >
                      In Progress
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Action Button Row */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectLesson(lesson.node_id, 1)}
            className={`inline-flex items-center justify-center rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer ${
              isPrimaryActive
                ? "bg-indigo-600 text-white hover:bg-indigo-500 shadow-2xs"
                : isMastered
                ? isSlate
                  ? "border border-emerald-700 bg-slate-900 text-emerald-300 hover:bg-emerald-950/60"
                  : "border border-emerald-200 bg-white text-emerald-800 hover:bg-emerald-50"
                : isUnlocked
                ? isSlate
                  ? "bg-indigo-600 text-white hover:bg-indigo-500"
                  : "bg-slate-900 text-white hover:bg-slate-800"
                : isSlate
                ? "border border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-400 hover:text-white"
                : "border border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700"
            }`}
          >
            {isMastered
              ? "Review Lesson"
              : lesson.progress_pct > 0
              ? "Resume Lesson"
              : isUnlocked
              ? "Start Lesson"
              : inspector
              ? "Preview in Inspector"
              : "Preview Lesson"}
          </button>

          {isLocked && (
            <span className="text-[11px] font-medium text-slate-400">
              Complete prerequisites to unlock in Adaptive Mode
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-5xl mx-auto py-5 px-4 sm:px-6 space-y-5">
      {/* Top Action Card: Up Next & Spaced Review Delivery */}
      <section
        aria-label="Up Next"
        data-testid="up-next-action-card"
        className={`rounded-2xl border p-4 sm:p-5 shadow-2xs transition-all ${
          hasDueReviews
            ? isSlate
              ? "border-amber-600/80 bg-amber-950/30"
              : "border-amber-300 bg-amber-50/70"
            : isSlate
            ? "border-indigo-500/70 bg-slate-900"
            : "border-indigo-200 bg-white"
        }`}
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                  hasDueReviews
                    ? isSlate
                      ? "border-amber-700 bg-amber-950/70 text-amber-300"
                      : "border-amber-300 bg-amber-100/80 text-amber-900"
                    : isSlate
                    ? "border-indigo-700 bg-indigo-950/70 text-indigo-300"
                    : "border-indigo-200 bg-indigo-50 text-indigo-700"
                }`}
              >
                Up Next
              </span>
              {hasDueReviews && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                    isSlate
                      ? "border-amber-700/80 bg-slate-900 text-amber-200"
                      : "border-amber-200 bg-white text-amber-800"
                  }`}
                >
                  Review Queue
                </span>
              )}
            </div>

            <h2
              className={`text-base sm:text-lg font-bold leading-snug ${
                isSlate ? "text-slate-100" : "text-slate-900"
              }`}
            >
              {hasDueReviews
                ? `Spaced Review Due (${dueReviewCount})`
                : upNextTopicTitle}
            </h2>

            <p
              className={`text-xs leading-relaxed ${
                isSlate ? "text-slate-300" : "text-slate-600"
              }`}
            >
              {hasDueReviews
                ? `Complete your scheduled spaced repetition review to lock in long-term mastery${
                    upNextNodeId && data.next_up_task_type === "REVIEW"
                      ? ` — starting with ${upNextTopicTitle}.`
                      : "."
                  }`
                : "Continue along your personalised Grade 9 CAPS learning pathway."}
            </p>
          </div>

          <button
            type="button"
            onClick={handleLaunchUpNext}
            className={`w-full sm:w-auto shrink-0 rounded-xl px-4 py-2.5 text-xs sm:text-sm font-semibold text-white shadow-2xs transition cursor-pointer ${
              hasDueReviews
                ? "bg-amber-600 hover:bg-amber-500"
                : "bg-indigo-600 hover:bg-indigo-500"
            }`}
          >
            {hasDueReviews
              ? "Start Spaced Review →"
              : "Continue Learning →"}
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* =================================================================
            LEFT COLUMN (4 COLS): COURSE RING & XP VELOCITY CHART
           ================================================================= */}
        <div className="lg:col-span-4 space-y-5">
          {/* 1. Module Progress Ring Card */}
          <div
            className={`rounded-2xl border shadow-2xs p-5 flex items-center justify-between gap-4 ${
              isSlate
                ? "bg-slate-900 border-slate-700"
                : "bg-white border-slate-200/90"
            }`}
          >
            <div className="space-y-1">
              <span
                className={`text-[11px] font-bold tracking-wider ${
                  isSlate ? "text-indigo-400" : "text-indigo-600"
                }`}
              >
                Active CAPS Spine
              </span>
              <h2
                className={`text-sm font-bold leading-snug ${
                  isSlate ? "text-slate-100" : "text-slate-900"
                }`}
              >
                {blueprints.length > 0
                  ? `Grade 9 ${blueprintTermRangeLabel} — Compiled CAPS Spine`
                  : data.module_title}
              </h2>
              <p className="text-xs text-slate-400">
                {blueprints.length > 0
                  ? `${blueprintMasteredCount} of ${blueprints.length} Nodes Mastered`
                  : `${completedLessons.length} of ${enrichedLessons.length} Nodes Mastered`}
              </p>
            </div>

            <div
              className={`relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border-4 border-indigo-500 ${
                isSlate ? "bg-indigo-950/60" : "bg-indigo-50/60"
              }`}
            >
              <span
                className={`text-xs font-extrabold ${
                  isSlate ? "text-indigo-200" : "text-indigo-950"
                }`}
              >
                {blueprints.length > 0
                  ? blueprintCompletionPct
                  : data.module_completion_pct}
                %
              </span>
            </div>
          </div>

          {/* 2. Total Earned XP + Today Meter + Last 7 Days Bar Chart */}
          <div
            className={`rounded-2xl border shadow-2xs divide-y ${
              isSlate
                ? "bg-slate-900 border-slate-700 divide-slate-800"
                : "bg-white border-slate-200/90 divide-slate-100"
            }`}
          >
            <div className="p-5 text-center space-y-1">
              <span className="text-xs font-semibold tracking-wide text-slate-400">
                Total Earned
              </span>
              <div
                className={`text-2xl font-extrabold tracking-tight ${
                  isSlate ? "text-indigo-200" : "text-indigo-950"
                }`}
              >
                {data.total_xp} XP
              </div>
            </div>

            <div className="p-5 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-400">Today</span>
                <span
                  className={`font-bold ${
                    isSlate ? "text-slate-200" : "text-slate-700"
                  }`}
                >
                  {data.today_xp} / {data.daily_goal_xp} XP
                </span>
              </div>
              <div
                className={`h-3 w-full rounded-full overflow-hidden ${
                  isSlate ? "bg-slate-800" : "bg-slate-100"
                }`}
              >
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${todayPct}%` }}
                />
              </div>
              {data.streak_days !== undefined && (
                <div className="space-y-1 pt-1" data-testid="daily-streak">
                  <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs">
                    <span className="font-bold text-orange-500">
                      🔥 {data.streak_days}-Day Streak
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                        data.streak_freeze_active
                          ? isSlate
                            ? "border-sky-700 bg-sky-950/60 text-sky-300"
                            : "border-sky-300 bg-sky-50 text-sky-700"
                          : isSlate
                          ? "border-slate-700 text-slate-300"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      {data.streak_freeze_active
                        ? "Streak Grace Active"
                        : "6-Day Streak Protector"}
                    </span>
                  </div>
                  <p className="text-[11px] leading-snug text-slate-400">
                    Passive weekend grace plus 1 earned weekday grace day per 6
                    consecutive active days.
                  </p>
                </div>
              )}
            </div>

            {/* Rolling 7-Day Bar Chart */}
            <div className="p-5 space-y-4">
              <div className="text-center space-y-0.5">
                <span className="text-xs font-semibold tracking-wide text-slate-400">
                  Last 7 Days
                </span>
                <div
                  className={`text-base font-extrabold ${
                    isSlate ? "text-indigo-200" : "text-indigo-950"
                  }`}
                >
                  {data.week_total_xp} XP
                </div>
              </div>

              <div className="relative pt-2">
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
                          className={`text-[10px] font-semibold mb-1 transition ${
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
                          className={`w-full max-w-[16px] rounded-t-md h-24 flex items-end overflow-hidden ${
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
          </div>
        </div>

        {/* =================================================================
            RIGHT COLUMN (8 COLS): UNIFIED GRADE 9 CURRICULUM MAP
           ================================================================= */}
        <div className="lg:col-span-8 space-y-5">
          {/* Grade 9 Compiled Blueprint Nodes (from /v1/curriculum/blueprints) */}
          {blueprints.length > 0 && (
            <section
              aria-label={`Grade 9 ${blueprintTermRangeLabel} Compiled Curriculum Map`}
              data-testid="blueprint-curriculum-map"
              className="space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div>
                  <h3
                    className={`text-xs font-extrabold tracking-wider ${
                      isSlate ? "text-indigo-300" : "text-indigo-700"
                    }`}
                  >
                    Grade 9 {blueprintTermRangeLabel} Curriculum Map ({blueprints.length} Compiled
                    Nodes)
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    Launch any Grade 9 topic directly for full lesson
                    notes, interactive practice, and trap diagnostics.
                  </p>
                </div>
              </div>

              {/* Topic Filter Pills */}
              <div className="flex flex-wrap gap-1.5 px-0.5">
                <button
                  type="button"
                  onClick={() => setBlueprintTopicFilter("ALL")}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                    blueprintTopicFilter === "ALL"
                      ? "border-indigo-500 bg-indigo-600 text-white"
                      : isSlate
                      ? "border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500"
                      : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"
                  }`}
                >
                  All ({blueprints.length})
                </button>
                {allTopicGroups.map((group) => {
                  const active = blueprintTopicFilter === group.topic;
                  return (
                    <button
                      key={group.topic}
                      type="button"
                      onClick={() => setBlueprintTopicFilter(group.topic)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        active
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : isSlate
                          ? "border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500"
                          : "border-slate-200 bg-white text-slate-600 hover:border-indigo-300"
                      }`}
                    >
                      {group.topic} ({group.nodes.length})
                    </button>
                  );
                })}
              </div>

              <div className="space-y-4">
                {visibleTopicGroups.map((group) => {
                  const groupMastered = group.nodes.filter(
                    (bp) => (localProgressByNode[bp.node_id] || 0) >= 100
                  ).length;
                  return (
                    <div
                      key={group.topic}
                      data-testid={`blueprint-topic-group-${group.topic
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, "-")}`}
                      className="space-y-2.5"
                    >
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 border-b pb-1.5 px-0.5 ${
                          isSlate ? "border-slate-800" : "border-slate-200/80"
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <h4
                            className={`text-xs font-extrabold tracking-wide ${
                              isSlate ? "text-slate-100" : "text-slate-900"
                            }`}
                          >
                            {group.topic}
                          </h4>
                          {group.macroStrand && (
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                isSlate
                                  ? "border-indigo-800/70 bg-indigo-950/60 text-indigo-300"
                                  : "border-indigo-200 bg-indigo-50/70 text-indigo-700"
                              }`}
                            >
                              {group.macroStrand}
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                          {groupMastered} / {group.nodes.length} Mastered
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {group.nodes.map((bp) => {
                          const pct = localProgressByNode[bp.node_id] || 0;
                          const isMastered = pct >= 100;
                          const effectiveTerm = resolveBlueprintTerm(bp);
                          const effectiveTitle = resolveBlueprintTitle(bp);
                          const calcAllowed =
                            bp.calculator_policy?.toLowerCase() === "allowed";
                          const isMultiPart =
                            bp.working_mode === "multi_part_scenario";
                          const isGuidedSteps =
                            bp.working_mode === "guided_steps" ||
                            bp.working_mode === "multi_line_steps";
                          const isSoftDecrement =
                            bp.streak_reset_policy === "soft_decrement";
                          const lessonMeta = lessonByNodeId[bp.node_id];
                          const frontierMeta = frontierByNode[bp.node_id];
                          const isTeacherUnlocked = Boolean(
                            lessonMeta?.teacher_unlocked ||
                              frontierMeta?.teacher_unlocked
                          );
                          const hasIncompletePrereqs = Boolean(
                            lessonMeta?.has_incomplete_prerequisites ||
                              frontierMeta?.has_incomplete_prerequisites ||
                              bp.prerequisite_ids.some(
                                (pid) => (localProgressByNode[pid] || 0) < 100
                              )
                          );
                          const isUnfinishedPrereq =
                            !isMastered &&
                            unfinishedPrereqOfTeacherUnlockedSet.has(bp.node_id);
                          const prereqsMastered =
                            bp.prerequisite_ids.length > 0 &&
                            !hasIncompletePrereqs &&
                            bp.prerequisite_ids.every(
                              (pid) => (localProgressByNode[pid] || 0) >= 100
                            );
                          return (
                            <div
                              key={bp.node_id}
                              data-testid={`blueprint-card-${bp.node_id}`}
                              className={`flex flex-col justify-between rounded-2xl border p-4 transition-all ${
                                isMastered
                                  ? isSlate
                                    ? "border-emerald-700/80 bg-emerald-950/20 hover:border-emerald-500"
                                    : "border-emerald-300/90 bg-emerald-50/20 hover:border-emerald-400 shadow-2xs"
                                  : isSlate
                                  ? "border-slate-700 bg-slate-900 hover:border-indigo-500"
                                  : "border-slate-200/90 bg-white hover:border-indigo-300 shadow-2xs"
                              }`}
                            >
                              <div className="space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {inspector && (
                                      <span
                                        className={`rounded px-2 py-0.5 font-mono text-[11px] font-bold ${
                                          isSlate
                                            ? "bg-indigo-950 text-indigo-300 border border-indigo-800"
                                            : "bg-indigo-50 text-indigo-700 border border-indigo-200/80"
                                        }`}
                                      >
                                        {bp.node_id}
                                      </span>
                                    )}
                                    {dueReviewNodeSet.has(bp.node_id) && (
                                      <span
                                        data-testid="review-due-badge"
                                        className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                          isSlate
                                            ? "border-amber-700 bg-amber-950/70 text-amber-300"
                                            : "border-amber-300 bg-amber-50 text-amber-800"
                                        }`}
                                      >
                                        Review Due
                                      </span>
                                    )}
                                    {bp.is_diagnostic_anchor && (
                                      <span
                                        data-testid="diagnostic-anchor-badge"
                                        title="Diagnostic anchor node used to calibrate prerequisite readiness"
                                        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                          isSlate
                                            ? "border-amber-700/80 bg-amber-950/60 text-amber-300"
                                            : "border-amber-300 bg-amber-50 text-amber-800"
                                        }`}
                                      >
                                        Diagnostic Anchor
                                      </span>
                                    )}
                                    {isMastered && (
                                      <span
                                        className={`inline-flex items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                          isSlate
                                            ? "border-emerald-700 bg-emerald-950 text-emerald-300"
                                            : "border-emerald-300 bg-emerald-50 text-emerald-700"
                                        }`}
                                      >
                                        ✓ Mastered
                                      </span>
                                    )}
                                    {!isMastered && isTeacherUnlocked && (
                                      <span
                                        data-testid="blueprint-teacher-unlocked-badge"
                                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                          isSlate
                                            ? "border-indigo-700 bg-indigo-950/70 text-indigo-200"
                                            : "border-indigo-200 bg-indigo-50 text-indigo-800"
                                        }`}
                                      >
                                        Unlocked by Teacher
                                      </span>
                                    )}
                                    {!isMastered &&
                                      (isUnfinishedPrereq || pct > 0) && (
                                        <span
                                          data-testid="blueprint-in-progress-badge"
                                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                            isSlate
                                              ? "border-amber-700/80 bg-amber-950/60 text-amber-200"
                                              : "border-amber-300 bg-amber-50 text-amber-800"
                                          }`}
                                        >
                                          In Progress
                                        </span>
                                      )}
                                  </div>
                                  <span
                                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                                      calcAllowed
                                        ? isSlate
                                          ? "border-emerald-700/80 bg-emerald-950/60 text-emerald-300"
                                          : "border-emerald-300 bg-emerald-50 text-emerald-800"
                                        : isSlate
                                        ? "border-rose-700/80 bg-rose-950/60 text-rose-300"
                                        : "border-rose-300 bg-rose-50 text-rose-800"
                                    }`}
                                  >
                                    {calcAllowed
                                      ? "Calculator Allowed"
                                      : "No Calculator"}
                                  </span>
                                </div>

                                <h4
                                  className={`text-sm font-bold leading-snug ${
                                    isSlate ? "text-slate-100" : "text-slate-900"
                                  }`}
                                >
                                  {effectiveTitle}
                                </h4>

                                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                                  {effectiveTerm > 0 && (
                                    <>
                                      <span>Term {effectiveTerm}</span>
                                      <span>·</span>
                                    </>
                                  )}
                                  <span>{resolveBlueprintTopic(bp)}</span>
                                  <span>·</span>
                                  <span
                                    className="font-semibold"
                                    title={
                                      isSoftDecrement
                                        ? "Soft decrement: a missed scenario steps the streak back by 1 instead of resetting to 0."
                                        : undefined
                                    }
                                  >
                                    {bp.mastery_streak_required}-streak
                                    {isMultiPart
                                      ? " · Multi-Part"
                                      : isGuidedSteps
                                      ? " · Guided Steps"
                                      : ""}
                                    {isSoftDecrement ? " · Soft Decrement" : ""}
                                  </span>
                                </div>

                                {pct > 0 && (
                                  <div className="flex items-center gap-2 pt-0.5">
                                    <div
                                      className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                                        isSlate ? "bg-slate-800" : "bg-slate-100"
                                      }`}
                                    >
                                      <div
                                        className={`h-full rounded-full ${
                                          isMastered
                                            ? "bg-emerald-500"
                                            : "bg-indigo-600"
                                        }`}
                                        style={{ width: `${pct}%` }}
                                      />
                                    </div>
                                    <span className="text-[11px] font-semibold text-slate-400 tabular-nums">
                                      {pct}%
                                    </span>
                                  </div>
                                )}
                              </div>

                              <div className="mt-3 pt-2.5 border-t border-current/10 flex items-center justify-between gap-2">
                                {bp.prerequisite_ids.length > 0 ? (
                                  <span
                                    className={`text-[11px] truncate ${
                                      prereqsMastered
                                        ? isSlate
                                          ? "text-emerald-400"
                                          : "text-emerald-700"
                                        : isTeacherUnlocked &&
                                          hasIncompletePrereqs
                                        ? isSlate
                                          ? "text-amber-300"
                                          : "text-amber-800"
                                        : "text-slate-400"
                                    }`}
                                    title={`Prerequisites${
                                      prereqsMastered
                                        ? " (Met)"
                                        : " (In Progress)"
                                    }: ${bp.prerequisite_ids
                                      .map(
                                        (pid) =>
                                          blueprintTitleById[pid] ||
                                          BLUEPRINT_NODE_METADATA[pid]?.title ||
                                          pid
                                      )
                                      .join(", ")}`}
                                  >
                                    {prereqsMastered
                                      ? "✓ Prereq: "
                                      : isTeacherUnlocked &&
                                        hasIncompletePrereqs
                                      ? "In Progress: "
                                      : "Prereq (In Progress): "}
                                    {bp.prerequisite_ids
                                      .map(
                                        (pid) =>
                                          blueprintTitleById[pid] ||
                                          BLUEPRINT_NODE_METADATA[pid]?.title ||
                                          pid
                                      )
                                      .join(", ")}
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold text-emerald-500">
                                    Term {effectiveTerm || 1} Entry Node
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onSelectLesson(bp.node_id, 1)}
                                  className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer"
                                >
                                  {isMastered
                                    ? "Review"
                                    : pct > 0
                                    ? "Resume"
                                    : "Launch"}{" "}
                                  &rarr;
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Fallback Legacy Lessons (only shown when compiled blueprints are unavailable) */}
          {blueprints.length === 0 && activeAndUpcomingLessons.length > 0 && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between px-1">
                <h3 className="text-xs font-bold tracking-wider text-slate-400">
                  Up Next & Active Lessons (
                  {activeAndUpcomingLessons.length})
                </h3>
              </div>
              {activeAndUpcomingLessons.map((lesson) =>
                renderLessonCard(lesson)
              )}
            </div>
          )}

          {/* Completed (100% Mastered) Lessons (fallback only when compiled blueprints are unavailable) */}
          {blueprints.length === 0 && completedLessons.length > 0 && (
            <div className="space-y-3.5 pt-2">
              <div className="flex items-center justify-between px-1">
                <h3
                  className={`text-xs font-bold tracking-wider ${
                    isSlate ? "text-emerald-400" : "text-emerald-700"
                  }`}
                >
                  Completed Lessons ({completedLessons.length})
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCompletedLessons(!showCompletedLessons)}
                  className={`text-xs font-semibold cursor-pointer ${
                    isSlate
                      ? "text-indigo-400 hover:text-indigo-300"
                      : "text-indigo-600 hover:text-indigo-800"
                  }`}
                >
                  {showCompletedLessons ? "Hide Completed" : "Show Completed"}
                </button>
              </div>
              {showCompletedLessons &&
                completedLessons.map((lesson) => renderLessonCard(lesson))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default LearnerDashboard;