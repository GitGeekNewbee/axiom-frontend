import { getApiBaseUrl } from "./api";
import {
  type AuthUser,
  getAuthHeaders,
  handleUnauthorizedResponse,
} from "./auth";
import {
  type CompiledBlueprintSummary,
  sortBlueprintsCanonical,
} from "../components/LearnerDashboard";
import type {
  EuclideanProofLinePrompt,
  InteractiveWorkedExample,
  MultipleChoiceOption,
  StatementReasonSpec,
  VisualPayload,
} from "../components/LessonPlayer";
import type { AnyDiagramSpec, CartesianDiagramSpec } from "./geometryTypes";
import { validateCartesianDiagramSpec } from "./cartesianSpec";
import type { CanonicalSketchAnchor } from "./practiceApi";
import { formatCapsStrandLabel } from "./capsStrand";

// ---------------------------------------------------------------------------
// Role Guard Helpers
// ---------------------------------------------------------------------------

export function isEducatorRole(role?: string | null): boolean {
  return role === "teacher" || role === "admin";
}

export function isEducatorUser(user?: AuthUser | null): boolean {
  return Boolean(user && isEducatorRole(user.role));
}

// ---------------------------------------------------------------------------
// South African CAPS Formatting & SAST Date Helpers
// ---------------------------------------------------------------------------

/** Returns yesterday's date in South African Standard Time (UTC+2) as YYYY-MM-DD. */
export function getYesterdaySastIso(): string {
  const now = new Date();
  const sastYesterdayMs =
    now.getTime() + 2 * 60 * 60 * 1000 - 24 * 60 * 60 * 1000;
  const d = new Date(sastYesterdayMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getTodaySastIso(): string {
  const now = new Date();
  const sastMs = now.getTime() + 2 * 60 * 60 * 1000;
  const d = new Date(sastMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Format numbers using South African CAPS conventions:
 * space thousands separators (12 500) and decimal commas (3,5).
 */
export function formatSaNumber(
  value: number | null | undefined,
  decimals?: number
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const fixed =
    decimals !== undefined
      ? value.toFixed(decimals)
      : Number.isInteger(value)
      ? String(value)
      : String(Math.round(value * 10) / 10);
  const [intPart, decPart] = fixed.split(".");
  const neg = intPart.startsWith("-");
  const digits = neg ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const signed = neg ? `-${grouped}` : grouped;
  return decPart !== undefined ? `${signed},${decPart}` : signed;
}

export function formatSaPercent(
  value: number | null | undefined,
  decimals = 0
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return "—";
  }
  const normalised = value > 0 && value <= 1 && decimals === 0 ? value * 100 : value;
  return `${formatSaNumber(normalised, decimals)}%`;
}

export function formatSaDurationSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return "—";
  }
  if (seconds < 60) {
    return `${formatSaNumber(Math.round(seconds))} s`;
  }
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return rem > 0 ? `${formatSaNumber(mins)} min ${rem} s` : `${formatSaNumber(mins)} min`;
}

export function formatSaDateLabel(isoDate?: string | null): string {
  if (!isoDate) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(isoDate)
    ? new Date(`${isoDate}T12:00:00+02:00`)
    : new Date(isoDate);
  if (Number.isNaN(dateOnly.getTime())) return isoDate;
  return dateOnly.toLocaleDateString("en-ZA", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Africa/Johannesburg",
  });
}

export function formatSaDateTimeLabel(isoTs?: string | null): string {
  if (!isoTs) return "—";
  const dt = new Date(isoTs);
  if (Number.isNaN(dt.getTime())) return isoTs;
  return dt.toLocaleString("en-ZA", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Johannesburg",
  });
}

/** Convert decimal points inside numeric tokens to SA decimal commas for printed text. */
export function toSaDecimalText(raw: string): string {
  if (!raw) return "";
  return raw.replace(/(\d)\.(\d)/g, "$1,$2");
}

// ---------------------------------------------------------------------------
// Core Authenticated Request Wrapper
// ---------------------------------------------------------------------------

export class TeacherApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "TeacherApiError";
    this.status = status;
  }
}

async function teacherFetchJson<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PUT";
    body?: unknown;
    signal?: AbortSignal;
  } = {}
): Promise<T> {
  const apiBase = getApiBaseUrl();
  const method = options.method ?? "GET";
  const extraHeaders: Record<string, string> = { Accept: "application/json" };
  if (options.body !== undefined) {
    extraHeaders["Content-Type"] = "application/json";
  }

  const res = await fetch(`${apiBase}${path}`, {
    method,
    headers: getAuthHeaders(extraHeaders),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: "no-store",
    signal: options.signal,
  });

  if (handleUnauthorizedResponse(res.status)) {
    throw new TeacherApiError(
      "Your session has expired. Please sign in again.",
      401
    );
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const detail =
      typeof errBody?.detail === "string" && errBody.detail.trim()
        ? errBody.detail.trim()
        : res.status === 403
        ? "Access restricted to authorised Harvest Combined School teachers."
        : `Request failed (HTTP ${res.status}).`;
    throw new TeacherApiError(detail, res.status);
  }

  return (await res.json()) as T;
}

// ---------------------------------------------------------------------------
// 1. Morning Check / Overview Types
// ---------------------------------------------------------------------------

export type DoorCheckStatus = "COMPLETED" | "PARTIAL" | "NOT_STARTED" | string;
export type TriagePriority = "HIGH" | "MEDIUM" | "LOW" | string;

export interface MorningCheckLearnerRow {
  learner_id: string;
  display_name: string;
  email?: string | null;
  status: DoorCheckStatus;
  questions_answered: number;
  accuracy_pct: number | null;
  active_minutes: number;
  xp_earned: number;
  streak_days?: number;
  last_active_at?: string | null;
  triage_priority?: TriagePriority | null;
  triage_reasons?: string[];
}

export interface TriageQueueItem {
  learner_id: string;
  display_name: string;
  priority: TriagePriority;
  reasons: string[];
  reason_codes?: string[];
  days_inactive?: number | null;
  overdue_reviews?: number | null;
  stuck_node_id?: string | null;
  stuck_node_title?: string | null;
  hint_rate_pct?: number | null;
}

export interface BottleneckSummary {
  node_id: string;
  title: string;
  macro_strand?: string | null;
  blocked_learner_count: number;
  downstream_node_count?: number;
  downstream_titles?: string[];
  recommended_action?: string | null;
}

export interface TeacherOverviewResponse {
  date: string;
  grade: number;
  summary: {
    completed: number;
    partial: number;
    not_started: number;
    class_size: number;
  };
  top_bottleneck: BottleneckSummary | null;
  door_check: MorningCheckLearnerRow[];
  triage_queue: TriageQueueItem[];
}

// ---------------------------------------------------------------------------
// 2. Mastery & Trouble Spots Types
// ---------------------------------------------------------------------------

export interface StrandProgressItem {
  macro_strand: string;
  strand?: string | null;
  label: string;
  exam_paper?: "Paper 1" | "Paper 2" | string | null;
  total_nodes: number;
  avg_mastery_pct: number;
  mastered_learner_nodes?: number;
  expected_atp_pct?: number | null;
}

export interface CommonWrongAnswer {
  raw_input: string;
  count: number;
  error_category?: string | null;
  diagnostic_code?: string | null;
}

export interface TroubleSpotItem {
  node_id: string;
  title: string;
  macro_strand?: string | null;
  macro_strand_label?: string | null;
  strand?: string | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  exam_paper?: string | null;
  stuck_learner_count: number;
  stuck_learners: { learner_id: string; display_name: string; failed_attempts?: number }[];
  accuracy_pct: number | null;
  common_wrong_answers: CommonWrongAnswer[];
  recommended_kp?: number;
}

export type HeatmapCellStatus =
  | "MASTERED"
  | "DUE_REVIEW"
  | "IN_PROGRESS"
  | "STRUGGLING"
  | "UNLOCKED"
  | "LOCKED"
  | string;

export interface MasteryHeatmapNode {
  node_id: string;
  title: string;
  topic?: string | null;
  macro_strand?: string | null;
  macro_strand_label?: string | null;
  strand?: string | null;
  term?: number | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  exam_paper?: string | null;
  teacher_unlocked: boolean;
}

export interface ClassUnlockNodeItem {
  node_id: string;
  title?: string | null;
  grade?: number | null;
  topic?: string | null;
  macro_strand?: string | null;
  strand?: string | null;
  term?: number | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  teacher_unlocked: boolean;
  unlocked_at?: string | null;
  updated_at?: string | null;
  unlocked_by?: string | null;
  unlocked_by_teacher_id?: string | null;
}

export interface TeacherClassUnlocksResponse {
  grade: number;
  cohort_key: string;
  unlocked_node_ids: string[];
  topics: ClassUnlockNodeItem[];
  nodes: ClassUnlockNodeItem[];
  unlocks_by_node: Record<string, boolean>;
}

export interface UpdateClassUnlockPayload {
  unlocked: boolean;
  grade: number;
  cohort_key: string;
}

export interface UpdateClassUnlockResponse {
  node_id: string;
  unlocked: boolean;
  teacher_unlocked: boolean;
  grade: number;
  cohort_key: string;
  message?: string;
}

export interface MasteryHeatmapRow {
  learner_id: string;
  display_name: string;
  mastered_count: number;
  cells: Record<
    string,
    {
      status: HeatmapCellStatus;
      progress_pct?: number;
      accuracy_pct?: number | null;
    }
  >;
}

export interface TeacherMasteryResponse {
  grade: number;
  strands: StrandProgressItem[];
  trouble_spots: TroubleSpotItem[];
  nodes: MasteryHeatmapNode[];
  matrix: MasteryHeatmapRow[];
}

// ---------------------------------------------------------------------------
// 3. Activity & Integrity Types
// ---------------------------------------------------------------------------

export type TimeAccuracyQuadrant =
  | "FLUENT"
  | "METHODICAL"
  | "RUSHING"
  | "STRUGGLING"
  | "INSUFFICIENT_DATA"
  | string;

export interface BookworkSpotCheckItem {
  attempt_id?: string | null;
  node_id: string;
  node_title?: string | null;
  cognitive_level?: number | null;
  prompt_sa_latex?: string | null;
  raw_input?: string | null;
  response_time_ms?: number | null;
  occurred_at?: string | null;
  reason?: string | null;
}

export interface ActivityLearnerRow {
  learner_id: string;
  display_name: string;
  active_minutes: number;
  active_days: number;
  daily_streak: number;
  questions_answered: number;
  accuracy_pct: number | null;
  hints_used: number;
  socratic_retries: number;
  socratic_recoveries: number;
  slip_retries_used: number;
  median_time_seconds: number | null;
  benchmark_time_seconds: number | null;
  quadrant: TimeAccuracyQuadrant;
  soft_integrity_review: boolean;
  integrity_context?: string | null;
  integrity_signals?: string[];
  bookwork_spot_checks: BookworkSpotCheckItem[];
}

export interface TeacherActivityResponse {
  days: number;
  grade: number;
  learners: ActivityLearnerRow[];
}

// ---------------------------------------------------------------------------
// 4. Leaderboard Types
// ---------------------------------------------------------------------------

export type LeaderboardWindow = "weekly" | "term" | "year";
export type LeaderboardSortBy =
  | "mastered_nodes"
  | "socratic_recoveries"
  | "daily_streak"
  | "xp";

export interface LeaderboardRow {
  rank: number;
  learner_id: string;
  display_name: string;
  mastered_nodes: number;
  socratic_recoveries: number;
  daily_streak: number;
  streak_days: number;
  xp: number;
  xp_sa?: string | null;
  accuracy?: number | null;
  accuracy_sa?: string | null;
  accuracy_pct?: number | null;
  active_minutes?: number | null;
  is_current_learner?: boolean;
}

export interface TeacherLeaderboardResponse {
  window: LeaderboardWindow | string;
  window_days?: number;
  sort_by: LeaderboardSortBy | string;
  grade: number;
  roster_label?: string;
  entries: LeaderboardRow[];
}

// ---------------------------------------------------------------------------
// 5. Learner Detail & Grade-Ceiling Override Types
// ---------------------------------------------------------------------------

export type GradeOverrideMacroStrand =
  | "NUMBERS_ALGEBRA"
  | "FUNCTIONS_PATTERNS_CALCULUS"
  | "EUCLIDEAN_GEOMETRY_MEASUREMENT"
  | "TRIGONOMETRY_ANALYTICAL"
  | "FINANCE"
  | "DATA_STATISTICS_PROBABILITY";

export const GRADE_OVERRIDE_STRAND_OPTIONS: {
  value: GradeOverrideMacroStrand;
  label: string;
}[] = [
  { value: "NUMBERS_ALGEBRA", label: "Numbers & Algebra" },
  {
    value: "FUNCTIONS_PATTERNS_CALCULUS",
    label: "Patterns, Functions and Algebra",
  },
  {
    value: "EUCLIDEAN_GEOMETRY_MEASUREMENT",
    label: "Euclidean Geometry & Measurement",
  },
  {
    value: "TRIGONOMETRY_ANALYTICAL",
    label: "Trigonometry & Analytical Geometry",
  },
  { value: "FINANCE", label: "Financial Mathematics" },
  {
    value: "DATA_STATISTICS_PROBABILITY",
    label: "Data, Statistics & Probability",
  },
];

export interface LearnerStrandOverride {
  macro_strand: GradeOverrideMacroStrand | string;
  override_max_grade: number;
  updated_at?: string | null;
}

export interface LearnerAttemptTimelineItem {
  attempt_id?: string;
  occurred_at: string;
  node_id: string;
  node_title?: string | null;
  cognitive_level: number;
  evaluation_status: "CORRECT" | "INCORRECT" | "FORMAT_INTERCEPT" | string;
  raw_input?: string | null;
  response_time_ms?: number | null;
  hints_used?: number;
  socratic_recovered?: boolean;
  used_slip_retry?: boolean;
  error_category?: string | null;
  diagnostic_code?: string | null;
  prompt_sa_latex?: string | null;
}

export interface LearnerMasteredNodeItem {
  node_id: string;
  title: string;
  macro_strand?: string | null;
  mastered_at?: string | null;
  review_due?: boolean;
  accuracy_pct?: number | null;
}

export interface ParentEmailSummary {
  subject: string;
  body: string;
  guardian_email?: string | null;
}

export interface TeacherLearnerDetailResponse {
  learner_id: string;
  display_name: string;
  email?: string | null;
  enrolled_grade: number;
  grade_ceiling_override: number | null;
  grade_override_reason?: string | null;
  strand_overrides: LearnerStrandOverride[];
  days: number;
  summary: {
    mastered_nodes_count: number;
    questions_answered: number;
    accuracy_pct: number | null;
    active_minutes: number;
    active_days: number;
    daily_streak: number;
    total_xp: number;
    socratic_recoveries: number;
    slip_retries_used: number;
    due_reviews_count: number;
    quadrant?: TimeAccuracyQuadrant;
  };
  mastered_nodes: LearnerMasteredNodeItem[];
  focus_nodes?: { node_id: string; title: string; reason?: string }[];
  attempts: LearnerAttemptTimelineItem[];
  soft_integrity_review?: boolean;
  integrity_context?: string | null;
  bookwork_spot_checks?: BookworkSpotCheckItem[];
  parent_email?: ParentEmailSummary | null;
}

export interface GradeOverridePayload {
  macro_strand: GradeOverrideMacroStrand;
  override_max_grade: number;
}

export interface GradeOverrideResponse {
  learner_id: string;
  macro_strand: GradeOverrideMacroStrand | string;
  effective_grade_ceiling: number;
  newly_unlocked_node_ids: string[];
  message?: string;
}

// ---------------------------------------------------------------------------
// 6. Print Studio & Board Presenter Pack Types
// ---------------------------------------------------------------------------

export type KpCountMap = { 1: number; 2: number; 3: number; 4: number };

export interface PackQuestionItem {
  index: number;
  seed: number;
  problem_instance_id?: string | null;
  cognitive_level: number;
  prompt_sa_latex: string;
  ui_input_type?: string | null;
  diagram_spec?: AnyDiagramSpec | null;
  solution_visual_spec?: CartesianDiagramSpec | null;
  visual_payload?: VisualPayload | null;
  mc_options?: MultipleChoiceOption[] | null;
  statement_reason_spec?: StatementReasonSpec | null;
  proof_line_prompt?: EuclideanProofLinePrompt | null;
  canonical_answers: string[];
  final_answer_sa?: string | null;
  canonical_answer_sa_latex?: string | null;
  solution_steps_sa_latex: string[];
  socratic_steps?: string[];
  worked_example?: InteractiveWorkedExample | null;
  calculator_policy?: string | null;
  expected_reason_code?: string | null;
  expected_reason_sa?: string | null;
  correct_option_id?: string | null;
  correct_option_label?: string | null;
}

export interface CurriculumNodePackResponse {
  node_id: string;
  title: string;
  grade: number;
  term?: number | null;
  atp_term?: number | null;
  atp_unit?: string | null;
  atp_order?: number | null;
  topic?: string | null;
  macro_strand?: string | null;
  strand?: string | null;
  kp: number;
  kp_counts?: Record<string, number>;
  seed: number;
  count: number;
  working_mode?: string | null;
  calculator_policy?: string | null;
  lesson_markdown: string | null;
  worked_example?: InteractiveWorkedExample | null;
  questions: PackQuestionItem[];
}

// ---------------------------------------------------------------------------
// 7. Teacher God Mode Types
// ---------------------------------------------------------------------------

export interface TeacherGodModeAnswerResponse {
  problem_instance_id?: string | null;
  ui_input_type?: string;
  canonical_answers: string[];
  raw_input: string;
  correct_option_id?: string | null;
  correct_option_label?: string | null;
  expected_reason_code?: string | null;
  solution_steps_sa_latex?: string[] | null;
  canonical_anchors?: CanonicalSketchAnchor[] | null;
  solution_visual_spec?: CartesianDiagramSpec | null;
}

export interface TeacherGodModeResetResponse {
  status?: string;
  message: string;
  learner_id?: string;
  educator_id?: string;
  cleared_records?: number;
  cleared_active_sessions?: number;
  cleared_review_events?: number;
  cleared_node_states?: number;
  total_xp?: number;
}

// ---------------------------------------------------------------------------
// Defensive Response Normalisers
// ---------------------------------------------------------------------------

type UnknownRecord = Record<string, unknown>;

function asRecord(v: unknown): UnknownRecord {
  return v && typeof v === "object" && !Array.isArray(v)
    ? (v as UnknownRecord)
    : {};
}

function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asString(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const parsed = Number(v);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function asNullableNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function asStringArray(v: unknown): string[] {
  return asArray(v)
    .map((item) => (typeof item === "string" ? item.trim() : ""))
    .filter(Boolean);
}

function normaliseOverview(raw: unknown, fallbackDate: string, grade: number): TeacherOverviewResponse {
  const rec = asRecord(raw);
  const summaryRec = asRecord(rec.summary ?? rec.counts ?? rec);
  const rawRows = asArray(rec.door_check ?? rec.learners ?? rec.roll ?? rec.rows);

  const door_check: MorningCheckLearnerRow[] = rawRows.map((item) => {
    const r = asRecord(item);
    return {
      learner_id: asString(r.learner_id ?? r.id),
      display_name: asString(r.display_name ?? r.name ?? r.email, "Unnamed Learner"),
      email: asString(r.email) || null,
      status: asString(r.status ?? r.completion_status, "NOT_STARTED").toUpperCase(),
      questions_answered: asNumber(r.questions_answered ?? r.attempts ?? r.items_completed, 0),
      accuracy_pct: asNullableNumber(r.accuracy_pct ?? r.accuracy),
      active_minutes: asNumber(r.active_minutes ?? r.minutes_active, 0),
      xp_earned: asNumber(r.xp_earned ?? r.xp, 0),
      streak_days: asNumber(r.streak_days ?? r.daily_streak, 0),
      last_active_at: asString(r.last_active_at) || null,
      triage_priority: asString(r.triage_priority ?? r.priority) || null,
      triage_reasons: asStringArray(r.triage_reasons ?? r.reasons),
    };
  });

  const rawTriage = asArray(
    rec.triage_queue ?? rec.needs_attention ?? rec.attention_queue ?? rec.triage
  );
  const triage_queue: TriageQueueItem[] = rawTriage.map((item) => {
    const r = asRecord(item);
    const rawReasons = r.reasons ?? r.reason_labels ?? r.flags;
    const reasons = asArray(rawReasons).map((reasonItem) => {
      if (typeof reasonItem === "string") return reasonItem;
      const rr = asRecord(reasonItem);
      return asString(rr.label ?? rr.message ?? rr.reason ?? rr.code);
    }).filter(Boolean);
    return {
      learner_id: asString(r.learner_id ?? r.id),
      display_name: asString(r.display_name ?? r.name, "Unnamed Learner"),
      priority: asString(r.priority ?? r.severity, "MEDIUM").toUpperCase(),
      reasons,
      reason_codes: asStringArray(r.reason_codes),
      days_inactive: asNullableNumber(r.days_inactive),
      overdue_reviews: asNullableNumber(r.overdue_reviews ?? r.overdue_fire_reviews),
      stuck_node_id: asString(r.stuck_node_id ?? r.node_id) || null,
      stuck_node_title: asString(r.stuck_node_title ?? r.node_title) || null,
      hint_rate_pct: asNullableNumber(r.hint_rate_pct),
    };
  });

  const rawBottleneck =
    rec.top_bottleneck ??
    rec.prerequisite_bottleneck ??
    rec.bottleneck ??
    asArray(rec.bottlenecks)[0] ??
    null;
  let top_bottleneck: BottleneckSummary | null = null;
  if (rawBottleneck && typeof rawBottleneck === "object") {
    const b = asRecord(rawBottleneck);
    const nodeId = asString(b.node_id);
    if (nodeId) {
      const rawBlockedDownstream = asArray(b.blocked_downstream_nodes);
      const blockedDownstreamTitles = rawBlockedDownstream
        .map((item) => {
          if (typeof item === "string") return item.trim();
          const dr = asRecord(item);
          return asString(dr.title ?? dr.topic_title ?? dr.node_id).trim();
        })
        .filter(Boolean);
      const explicitDownstreamTitles = asStringArray(
        b.downstream_titles ?? b.downstream_node_titles
      );
      const downstream_titles =
        explicitDownstreamTitles.length > 0
          ? explicitDownstreamTitles
          : blockedDownstreamTitles;

      top_bottleneck = {
        node_id: nodeId,
        title: asString(b.title ?? b.topic_title, nodeId),
        macro_strand: asString(b.macro_strand) || null,
        blocked_learner_count: asNumber(
          b.blocked_learner_count ??
            b.blocked_learners ??
            b.learners_blocked ??
            b.learner_count,
          0
        ),
        downstream_node_count: asNumber(
          b.downstream_node_count ?? b.downstream_nodes ?? b.unlocks_count,
          rawBlockedDownstream.length
        ),
        downstream_titles,
        recommended_action: asString(b.recommended_action ?? b.summary) || null,
      };
    }
  }

  const completed = asNumber(
    summaryRec.completed ?? summaryRec.completed_count,
    door_check.filter((r) => r.status === "COMPLETED").length
  );
  const partial = asNumber(
    summaryRec.partial ?? summaryRec.partial_count,
    door_check.filter((r) => r.status === "PARTIAL").length
  );
  const not_started = asNumber(
    summaryRec.not_started ?? summaryRec.not_started_count,
    door_check.filter((r) => r.status === "NOT_STARTED").length
  );
  const class_size = asNumber(
    summaryRec.class_size ?? summaryRec.total_learners,
    door_check.length || completed + partial + not_started
  );

  return {
    date: asString(rec.target_date ?? rec.date, fallbackDate),
    grade: asNumber(rec.grade, grade),
    summary: { completed, partial, not_started, class_size },
    top_bottleneck,
    door_check,
    triage_queue,
  };
}

function normaliseMastery(raw: unknown, grade: number): TeacherMasteryResponse {
  const rec = asRecord(raw);
  const strands: StrandProgressItem[] = asArray(
    rec.strands ?? rec.strand_progress ?? rec.atp_strands
  ).map((item) => {
    const s = asRecord(item);
    const macro = asString(s.macro_strand ?? s.strand ?? s.id, "CAPS");
    const strand = asString(s.strand) || null;
    const rawLabel = asString(s.label ?? s.title ?? s.name, macro);
    return {
      macro_strand: macro,
      strand: strand ? formatCapsStrandLabel(strand, undefined, grade) : null,
      label: formatCapsStrandLabel(rawLabel, undefined, grade) || rawLabel,
      exam_paper: asString(s.exam_paper ?? s.paper) || null,
      total_nodes: asNumber(s.total_nodes ?? s.node_count, 0),
      avg_mastery_pct: asNumber(
        s.avg_mastery_pct ?? s.mastery_pct ?? s.completion_pct,
        0
      ),
      mastered_learner_nodes: asNumber(s.mastered_learner_nodes, 0),
      expected_atp_pct: asNullableNumber(s.expected_atp_pct ?? s.atp_target_pct),
    };
  });

  const trouble_spots: TroubleSpotItem[] = asArray(
    rec.trouble_spots ?? rec.stuck_nodes
  ).map((item) => {
    const t = asRecord(item);
    const rawWrong = asArray(
      t.common_wrong_answers ?? t.top_wrong_inputs ?? t.wrong_answers
    );
    const common_wrong_answers: CommonWrongAnswer[] = rawWrong.map((w) => {
      if (typeof w === "string") {
        return { raw_input: w, count: 1 };
      }
      const wr = asRecord(w);
      return {
        raw_input: asString(wr.raw_input ?? wr.input ?? wr.answer, ""),
        count: asNumber(wr.count ?? wr.occurrences ?? wr.frequency, 1),
        error_category: asString(wr.error_category) || null,
        diagnostic_code: asString(wr.diagnostic_code) || null,
      };
    }).filter((w) => Boolean(w.raw_input));

    const stuck_learners = asArray(t.stuck_learners ?? t.learners).map((l) => {
      if (typeof l === "string") {
        return { learner_id: l, display_name: l };
      }
      const lr = asRecord(l);
      return {
        learner_id: asString(lr.learner_id ?? lr.id),
        display_name: asString(lr.display_name ?? lr.name, "Learner"),
        failed_attempts: asNullableNumber(lr.failed_attempts ?? lr.failures) ?? undefined,
      };
    });

    const nodeId = asString(t.node_id);
    const rawMacroLabel = asString(t.macro_strand_label) || null;
    const rawStrand = asString(t.strand) || null;
    return {
      node_id: nodeId,
      title: asString(t.title ?? t.topic_title, nodeId),
      macro_strand: asString(t.macro_strand) || null,
      macro_strand_label: rawMacroLabel
        ? formatCapsStrandLabel(rawMacroLabel, nodeId, grade)
        : null,
      strand: rawStrand ? formatCapsStrandLabel(rawStrand, nodeId, grade) : null,
      atp_term: asNullableNumber(t.atp_term ?? t.term),
      atp_unit: asString(t.atp_unit) || null,
      atp_order: asNullableNumber(t.atp_order),
      exam_paper: asString(t.exam_paper ?? t.paper) || null,
      stuck_learner_count: asNumber(
        t.stuck_learners_count ?? t.stuck_learner_count ?? t.learner_count,
        stuck_learners.length
      ),
      stuck_learners,
      accuracy_pct: asNullableNumber(t.accuracy_pct ?? t.accuracy),
      common_wrong_answers,
      recommended_kp: asNumber(t.recommended_kp ?? t.kp, 1),
    };
  });

  const topUnlockedSet = new Set(
    asStringArray(rec.unlocked_node_ids ?? rec.teacher_unlocked_node_ids)
  );
  const rawClassUnlocks = rec.class_unlocks ?? rec.unlocks_by_node;
  if (rawClassUnlocks && typeof rawClassUnlocks === "object" && !Array.isArray(rawClassUnlocks)) {
    for (const [nid, val] of Object.entries(rawClassUnlocks as UnknownRecord)) {
      if (Boolean(val)) topUnlockedSet.add(nid);
    }
  }

  const nodes: MasteryHeatmapNode[] = asArray(
    rec.nodes ?? rec.heatmap_nodes ?? rec.columns
  ).map((item) => {
    const n = asRecord(item);
    const nodeId = asString(n.node_id ?? n.id);
    const isUnlocked = Boolean(
      n.teacher_unlocked ??
        n.class_unlocked ??
        n.unlocked_for_class ??
        topUnlockedSet.has(nodeId)
    );
    const rawMacroLabel = asString(n.macro_strand_label) || null;
    const rawStrand = asString(n.strand) || null;
    return {
      node_id: nodeId,
      title: asString(n.title ?? n.topic_title, nodeId),
      topic: asString(n.topic) || null,
      macro_strand: asString(n.macro_strand) || null,
      macro_strand_label: rawMacroLabel
        ? formatCapsStrandLabel(rawMacroLabel, nodeId, grade)
        : null,
      strand: rawStrand ? formatCapsStrandLabel(rawStrand, nodeId, grade) : null,
      term: asNullableNumber(n.term),
      atp_term: asNullableNumber(n.atp_term ?? n.term),
      atp_unit: asString(n.atp_unit) || null,
      atp_order: asNullableNumber(n.atp_order),
      exam_paper: asString(n.exam_paper ?? n.paper) || null,
      teacher_unlocked: isUnlocked,
    };
  });

  if (nodes.some((n) => n.atp_order !== null && n.atp_order !== undefined)) {
    nodes.sort((a, b) => {
      const ao = a.atp_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.atp_order ?? Number.MAX_SAFE_INTEGER;
      return ao - bo;
    });
  }

  const matrix: MasteryHeatmapRow[] = asArray(
    rec.matrix ?? rec.heatmap ?? rec.learner_rows ?? rec.learners
  ).map((item) => {
    const row = asRecord(item);
    const rawCells = row.cells ?? row.nodes ?? row.mastery_by_node;
    const cells: MasteryHeatmapRow["cells"] = {};
    if (Array.isArray(rawCells)) {
      for (const c of rawCells) {
        const cr = asRecord(c);
        const nid = asString(cr.node_id);
        if (nid) {
          cells[nid] = {
            status: asString(cr.status, "LOCKED").toUpperCase(),
            progress_pct: asNumber(cr.progress_pct, 0),
            accuracy_pct: asNullableNumber(cr.accuracy_pct),
          };
        }
      }
    } else if (rawCells && typeof rawCells === "object") {
      for (const [nid, val] of Object.entries(rawCells as UnknownRecord)) {
        if (typeof val === "string") {
          cells[nid] = { status: val.toUpperCase() };
        } else {
          const cr = asRecord(val);
          cells[nid] = {
            status: asString(cr.status, "LOCKED").toUpperCase(),
            progress_pct: asNumber(cr.progress_pct, 0),
            accuracy_pct: asNullableNumber(cr.accuracy_pct),
          };
        }
      }
    }
    const masteredFallback = Object.values(cells).filter(
      (c) => c.status === "MASTERED" || c.status === "DUE_REVIEW"
    ).length;

    return {
      learner_id: asString(row.learner_id ?? row.id),
      display_name: asString(row.display_name ?? row.name, "Unnamed Learner"),
      mastered_count: asNumber(row.mastered_count, masteredFallback),
      cells,
    };
  });

  return {
    grade: asNumber(rec.grade, grade),
    strands,
    trouble_spots,
    nodes,
    matrix,
  };
}

function normaliseSpotChecks(raw: unknown): BookworkSpotCheckItem[] {
  return asArray(raw).map((item) => {
    const r = asRecord(item);
    return {
      attempt_id: asString(r.attempt_id ?? r.event_id ?? r.id) || null,
      node_id: asString(r.node_id),
      node_title: asString(r.node_title ?? r.title) || null,
      cognitive_level: asNullableNumber(r.cognitive_level ?? r.kp),
      prompt_sa_latex: asString(r.prompt_sa_latex ?? r.prompt) || null,
      raw_input: asString(r.raw_input ?? r.answer) || null,
      response_time_ms: asNullableNumber(r.response_time_ms),
      occurred_at: asString(r.occurred_at ?? r.timestamp ?? r.created_at) || null,
      reason: asString(r.reason ?? r.context) || null,
    };
  });
}

function normaliseActivity(raw: unknown, days: number, grade: number): TeacherActivityResponse {
  const rec = asRecord(raw);
  const learners: ActivityLearnerRow[] = asArray(
    rec.learners ?? rec.rows ?? rec.diagnostics
  ).map((item) => {
    const r = asRecord(item);
    const medianMs = asNullableNumber(r.median_time_ms);
    const benchmarkMs = asNullableNumber(r.benchmark_time_ms);
    return {
      learner_id: asString(r.learner_id ?? r.id),
      display_name: asString(r.display_name ?? r.name, "Unnamed Learner"),
      active_minutes: asNumber(r.active_minutes, 0),
      active_days: asNumber(r.active_days, 0),
      daily_streak: asNumber(r.daily_streak ?? r.streak_days, 0),
      questions_answered: asNumber(r.questions_answered ?? r.attempts, 0),
      accuracy_pct: asNullableNumber(r.accuracy_pct ?? r.accuracy),
      hints_used: asNumber(r.hints_used ?? r.hints, 0),
      socratic_retries: asNumber(r.socratic_retries ?? r.retries, 0),
      socratic_recoveries: asNumber(r.socratic_recoveries ?? r.recoveries, 0),
      slip_retries_used: asNumber(r.slip_retries_used, 0),
      median_time_seconds:
        asNullableNumber(r.median_time_seconds ?? r.median_seconds) ??
        (medianMs !== null ? medianMs / 1000 : null),
      benchmark_time_seconds:
        asNullableNumber(r.benchmark_time_seconds ?? r.benchmark_seconds) ??
        (benchmarkMs !== null ? benchmarkMs / 1000 : null),
      quadrant: asString(
        r.quadrant ?? r.time_accuracy_quadrant,
        "INSUFFICIENT_DATA"
      ).toUpperCase(),
      soft_integrity_review: Boolean(r.soft_integrity_review),
      integrity_context: asString(r.integrity_context) || null,
      integrity_signals: asStringArray(r.integrity_signals),
      bookwork_spot_checks: normaliseSpotChecks(
        r.bookwork_spot_checks ?? r.spot_check_items ?? r.spot_checks
      ),
    };
  });

  return {
    days: asNumber(rec.days, days),
    grade: asNumber(rec.grade, grade),
    learners,
  };
}

function normaliseLeaderboard(
  raw: unknown,
  window: LeaderboardWindow,
  sortBy: LeaderboardSortBy,
  grade: number
): TeacherLeaderboardResponse {
  const rec = asRecord(raw);
  const rawEntries = asArray(
    rec.entries ?? rec.leaderboard ?? rec.roster ?? rec.learners
  );
  const entries: LeaderboardRow[] = rawEntries.map((item, idx) => {
    const r = asRecord(item);
    const streakDays = asNumber(r.daily_streak ?? r.streak_days, 0);
    const accVal = asNullableNumber(r.accuracy_pct ?? r.accuracy);
    return {
      rank: asNumber(r.rank, idx + 1),
      learner_id: asString(r.learner_id ?? r.id),
      display_name: asString(r.display_name ?? r.name, "Unnamed Learner"),
      mastered_nodes: asNumber(r.mastered_nodes ?? r.mastered_count, 0),
      socratic_recoveries: asNumber(r.socratic_recoveries ?? r.recoveries, 0),
      daily_streak: streakDays,
      streak_days: streakDays,
      xp: asNumber(r.xp ?? r.total_xp ?? r.window_xp, 0),
      xp_sa: asString(r.xp_sa) || null,
      accuracy: accVal,
      accuracy_sa: asString(r.accuracy_sa) || null,
      accuracy_pct: accVal,
      active_minutes: asNullableNumber(r.active_minutes),
      is_current_learner: Boolean(r.is_current_learner),
    };
  });

  const windowDays = asNullableNumber(rec.window_days);

  return {
    window: asString(rec.window, window),
    ...(windowDays !== null ? { window_days: windowDays } : {}),
    sort_by: asString(rec.sort_by ?? rec.rank_by, sortBy),
    grade: asNumber(rec.grade, grade),
    roster_label: asString(rec.roster_label, "Teacher Roster View"),
    entries,
  };
}

function normaliseStrandOverrides(raw: unknown): LearnerStrandOverride[] {
  if (Array.isArray(raw)) {
    return raw
      .map((item) => {
        const o = asRecord(item);
        const macro_strand = asString(o.macro_strand ?? o.strand).trim();
        const override_max_grade = asNullableNumber(
          o.override_max_grade ?? o.effective_grade_ceiling ?? o.grade_ceiling
        );
        if (!macro_strand || override_max_grade === null) return null;
        return {
          macro_strand,
          override_max_grade,
          updated_at: asString(o.updated_at) || null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw as UnknownRecord)
      .map(([macro_strand, val]) => {
        if (typeof val === "number" || typeof val === "string") {
          const gradeVal = asNullableNumber(val);
          if (gradeVal === null) return null;
          return { macro_strand, override_max_grade: gradeVal, updated_at: null };
        }
        const o = asRecord(val);
        const gradeVal = asNullableNumber(
          o.override_max_grade ?? o.effective_grade_ceiling ?? o.grade_ceiling
        );
        if (gradeVal === null) return null;
        return {
          macro_strand,
          override_max_grade: gradeVal,
          updated_at: asString(o.updated_at) || null,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);
  }
  return [];
}

function normaliseLearnerDetail(
  raw: unknown,
  learnerId: string,
  days: number
): TeacherLearnerDetailResponse {
  const rec = asRecord(raw);
  const learnerRec = asRecord(rec.profile ?? rec.learner ?? rec);
  const summaryRec = asRecord(rec.summary ?? rec.stats ?? rec);

  const strand_overrides = normaliseStrandOverrides(
    rec.strand_overrides ?? learnerRec.strand_overrides
  );

  const mastered_nodes: LearnerMasteredNodeItem[] = asArray(
    rec.mastered_nodes
  ).map((item) => {
    if (typeof item === "string") {
      return { node_id: item, title: item };
    }
    const m = asRecord(item);
    const nid = asString(m.node_id ?? m.id);
    return {
      node_id: nid,
      title: asString(m.title ?? m.topic_title, nid),
      macro_strand: asString(m.macro_strand) || null,
      mastered_at: asString(m.mastered_at) || null,
      review_due: Boolean(m.review_due ?? m.is_review_due),
      accuracy_pct: asNullableNumber(m.accuracy_pct),
    };
  });

  const attempts: LearnerAttemptTimelineItem[] = asArray(
    rec.recent_timeline ??
      rec.attempts ??
      rec.attempt_timeline ??
      rec.recent_attempts
  ).map((item) => {
    const a = asRecord(item);
    return {
      attempt_id: asString(a.attempt_id ?? a.event_id ?? a.id) || undefined,
      occurred_at: asString(a.occurred_at ?? a.timestamp ?? a.created_at),
      node_id: asString(a.node_id),
      node_title: asString(a.node_title ?? a.title) || null,
      cognitive_level: asNumber(a.cognitive_level ?? a.kp, 1),
      evaluation_status: asString(
        a.evaluation_status ?? a.status,
        "INCORRECT"
      ).toUpperCase(),
      raw_input: asString(a.raw_input) || null,
      response_time_ms: asNullableNumber(a.response_time_ms),
      hints_used: asNumber(a.hints_used, 0),
      socratic_recovered: Boolean(a.socratic_recovered),
      used_slip_retry: Boolean(a.used_slip_retry),
      error_category: asString(a.error_category) || null,
      diagnostic_code: asString(a.diagnostic_code) || null,
      prompt_sa_latex: asString(a.prompt_sa_latex) || null,
    };
  });

  const focus_nodes = asArray(rec.focus_nodes ?? rec.struggling_nodes).map((item) => {
    const f = asRecord(item);
    const nid = asString(f.node_id);
    return {
      node_id: nid,
      title: asString(f.title ?? f.topic_title, nid),
      reason: asString(f.reason) || undefined,
    };
  }).filter((f) => Boolean(f.node_id));

  const rawParentEmail = rec.parent_email ?? rec.parent_summary;
  let parent_email: ParentEmailSummary | null = null;
  if (rawParentEmail && typeof rawParentEmail === "object") {
    const pe = asRecord(rawParentEmail);
    const subject = asString(pe.subject ?? pe.email_subject);
    const body = asString(pe.body ?? pe.email_body ?? pe.text);
    if (subject || body) {
      parent_email = {
        subject,
        body,
        guardian_email: asString(pe.guardian_email ?? pe.parent_email) || null,
      };
    }
  } else if (typeof rawParentEmail === "string" && rawParentEmail.trim()) {
    parent_email = {
      subject: `Mathematics Progress Update — ${asString(learnerRec.display_name, "Learner")}`,
      body: rawParentEmail.trim(),
    };
  }

  return {
    learner_id: asString(learnerRec.learner_id ?? learnerRec.id, learnerId),
    display_name: asString(
      learnerRec.display_name ?? learnerRec.name,
      "Unnamed Learner"
    ),
    email: asString(learnerRec.email) || null,
    enrolled_grade: asNumber(learnerRec.enrolled_grade, 9),
    grade_ceiling_override: asNullableNumber(
      learnerRec.grade_ceiling_override ??
        rec.grade_ceiling_override ??
        learnerRec.grade_override ??
        rec.grade_override
    ),
    grade_override_reason:
      asString(
        learnerRec.grade_override_reason ?? rec.grade_override_reason
      ) || null,
    strand_overrides,
    days: asNumber(rec.days, days),
    summary: {
      mastered_nodes_count: asNumber(
        summaryRec.mastered_nodes_count ?? summaryRec.mastered_nodes,
        mastered_nodes.length
      ),
      questions_answered: asNumber(
        summaryRec.questions_answered ?? summaryRec.attempts_count,
        attempts.length
      ),
      accuracy_pct: asNullableNumber(summaryRec.accuracy_pct ?? summaryRec.accuracy),
      active_minutes: asNumber(summaryRec.active_minutes, 0),
      active_days: asNumber(summaryRec.active_days, 0),
      daily_streak: asNumber(
        summaryRec.daily_streak ?? summaryRec.streak_days,
        0
      ),
      total_xp: asNumber(summaryRec.total_xp ?? summaryRec.xp, 0),
      socratic_recoveries: asNumber(summaryRec.socratic_recoveries, 0),
      slip_retries_used: asNumber(
        summaryRec.slip_retries_used ?? rec.slip_retries_used,
        attempts.filter((a) => a.used_slip_retry).length
      ),
      due_reviews_count: asNumber(summaryRec.due_reviews_count, 0),
      quadrant: asString(summaryRec.quadrant) || undefined,
    },
    mastered_nodes,
    focus_nodes,
    attempts,
    soft_integrity_review: Boolean(rec.soft_integrity_review),
    integrity_context: asString(rec.integrity_context) || null,
    bookwork_spot_checks: normaliseSpotChecks(
      rec.bookwork_spot_checks ?? rec.spot_check_items
    ),
    parent_email,
  };
}

function normaliseSocraticSteps(raw: unknown): string[] {
  return asArray(raw)
    .map((item) => {
      if (typeof item === "string") return item.trim();
      const r = asRecord(item);
      return asString(
        r.prompt_sa_latex ?? r.step_latex ?? r.prompt ?? r.text ?? r.hint
      ).trim();
    })
    .filter(Boolean);
}

function normaliseCartesianVisualSpec(
  raw: unknown
): CartesianDiagramSpec | null {
  if (!raw || typeof raw !== "object") return null;
  const validated = validateCartesianDiagramSpec(raw);
  return validated.ok ? validated.spec : null;
}

function normalisePackQuestion(
  ws: UnknownRecord,
  memo: UnknownRecord,
  idx: number,
  kp: number,
  seed: number
): PackQuestionItem {
  const canonArr = asStringArray(
    memo.canonical_answers_sa ??
      memo.canonical_answers ??
      ws.canonical_answers_sa ??
      ws.canonical_answers
  );
  const explicitFinalAnswer =
    asString(memo.final_answer_sa ?? ws.final_answer_sa).trim() || null;
  const singleCanon = asString(
    memo.final_answer_sa ??
      memo.canonical_answer_sa_latex ??
      memo.canonical_answer ??
      ws.final_answer_sa ??
      ws.canonical_answer_sa_latex ??
      ws.canonical_answer ??
      ws.raw_input
  );
  const mergedCanon =
    canonArr.length > 0 ? canonArr : singleCanon ? [singleCanon] : [];

  const solutionSteps = asStringArray(
    memo.worked_steps_sa ??
      memo.solution_steps_sa_latex ??
      memo.solution_steps ??
      memo.worked_steps ??
      ws.worked_steps_sa ??
      ws.solution_steps_sa_latex ??
      ws.solution_steps ??
      ws.worked_steps
  );

  const socraticSteps = normaliseSocraticSteps(
    memo.socratic_steps ?? ws.socratic_steps
  );

  return {
    index: asNumber(ws.item_number ?? ws.index ?? memo.item_number, idx + 1),
    seed: asNumber(ws.seed ?? memo.seed, seed + idx),
    problem_instance_id:
      asString(ws.problem_instance_id ?? memo.problem_instance_id) || null,
    cognitive_level: asNumber(
      ws.kp ?? memo.kp ?? ws.cognitive_level ?? memo.cognitive_level,
      kp
    ),
    prompt_sa_latex: asString(ws.prompt_sa_latex ?? ws.prompt),
    ui_input_type: asString(ws.ui_input_type ?? memo.ui_input_type) || null,
    diagram_spec: (ws.diagram_spec as AnyDiagramSpec | null | undefined) ?? null,
    solution_visual_spec: normaliseCartesianVisualSpec(
      memo.solution_visual_spec
    ),
    visual_payload:
      (ws.visual_payload as VisualPayload | null | undefined) ?? null,
    mc_options:
      (ws.mc_options as MultipleChoiceOption[] | null | undefined) ?? null,
    statement_reason_spec:
      (ws.statement_reason_spec as StatementReasonSpec | null | undefined) ??
      null,
    proof_line_prompt:
      (ws.proof_line_prompt as EuclideanProofLinePrompt | null | undefined) ??
      null,
    canonical_answers: mergedCanon,
    final_answer_sa: explicitFinalAnswer,
    canonical_answer_sa_latex: singleCanon || mergedCanon.join("; ") || null,
    solution_steps_sa_latex: solutionSteps,
    socratic_steps: socraticSteps,
    worked_example:
      (ws.worked_example as InteractiveWorkedExample | null | undefined) ??
      (memo.worked_example as InteractiveWorkedExample | null | undefined) ??
      null,
    calculator_policy:
      asString(ws.calculator_policy ?? memo.calculator_policy) || null,
    expected_reason_code:
      asString(memo.expected_reason_code ?? ws.expected_reason_code) || null,
    expected_reason_sa:
      asString(memo.expected_reason_sa ?? ws.expected_reason_sa) || null,
    correct_option_id:
      asString(memo.correct_option_id ?? ws.correct_option_id) || null,
    correct_option_label:
      asString(memo.correct_option_label ?? ws.correct_option_label) || null,
  };
}

function normaliseNodePack(
  raw: unknown,
  nodeId: string,
  kp: number,
  count: number,
  seed: number
): CurriculumNodePackResponse {
  const rec = asRecord(raw);
  const worksheetItems = asArray(rec.worksheet_items);
  const memoItems = asArray(rec.memo_items);

  let questions: PackQuestionItem[] = [];

  if (worksheetItems.length > 0 || memoItems.length > 0) {
    const memoByItemNumber = new Map<number, UnknownRecord>();
    for (const mRaw of memoItems) {
      const m = asRecord(mRaw);
      const itemNum = asNullableNumber(m.item_number ?? m.index);
      if (itemNum !== null) {
        memoByItemNumber.set(itemNum, m);
      }
    }

    const totalItems = Math.max(worksheetItems.length, memoItems.length);
    for (let idx = 0; idx < totalItems; idx += 1) {
      const ws = asRecord(worksheetItems[idx]);
      const wsItemNum = asNullableNumber(ws.item_number ?? ws.index);
      const memo =
        (wsItemNum !== null ? memoByItemNumber.get(wsItemNum) : undefined) ??
        asRecord(memoItems[idx]);
      questions.push(normalisePackQuestion(ws, memo, idx, kp, seed));
    }
  } else {
    const rawQuestions = asArray(rec.questions ?? rec.items ?? rec.problems);
    questions = rawQuestions.map((item, idx) => {
      const q = asRecord(item);
      return normalisePackQuestion(q, q, idx, kp, seed);
    });
  }

  let kp_counts: Record<string, number> | undefined;
  if (
    rec.kp_counts &&
    typeof rec.kp_counts === "object" &&
    !Array.isArray(rec.kp_counts)
  ) {
    const parsedCounts: Record<string, number> = {};
    for (const [key, val] of Object.entries(rec.kp_counts as UnknownRecord)) {
      const n = asNullableNumber(val);
      if (n !== null) {
        parsedCounts[key] = n;
      }
    }
    if (Object.keys(parsedCounts).length > 0) {
      kp_counts = parsedCounts;
    }
  }
  if (!kp_counts) {
    const derivedCounts: Record<string, number> = {};
    for (const q of questions) {
      const key = String(q.cognitive_level);
      derivedCounts[key] = (derivedCounts[key] ?? 0) + 1;
    }
    kp_counts = derivedCounts;
  }

  const resolvedGrade = asNumber(rec.grade, 9);
  const rawStrand = asString(rec.strand) || null;
  return {
    node_id: asString(rec.node_id, nodeId),
    title: asString(rec.title ?? rec.topic_title, nodeId),
    grade: resolvedGrade,
    term: asNullableNumber(rec.term),
    atp_term: asNullableNumber(rec.atp_term ?? rec.term),
    atp_unit: asString(rec.atp_unit) || null,
    atp_order: asNullableNumber(rec.atp_order),
    topic: asString(rec.topic) || null,
    macro_strand: asString(rec.macro_strand) || null,
    strand: rawStrand
      ? formatCapsStrandLabel(rawStrand, nodeId, resolvedGrade)
      : null,
    kp: asNumber(rec.kp ?? rec.cognitive_level, kp),
    kp_counts,
    seed: asNumber(rec.seed, seed),
    count: asNumber(rec.count, questions.length || count),
    working_mode: asString(rec.working_mode) || null,
    calculator_policy: asString(rec.calculator_policy) || null,
    lesson_markdown: asString(rec.lesson_markdown) || null,
    worked_example:
      (rec.worked_example as InteractiveWorkedExample | null | undefined) ??
      questions[0]?.worked_example ??
      null,
    questions,
  };
}

// ---------------------------------------------------------------------------
// Public API Client Wrappers (All 10 Endpoints)
// ---------------------------------------------------------------------------

/** 1. GET /v1/teacher/overview?date=&grade=9 */
export async function fetchTeacherOverview(params: {
  date?: string;
  grade?: number;
  signal?: AbortSignal;
}): Promise<TeacherOverviewResponse> {
  const date = params.date || getYesterdaySastIso();
  const grade = params.grade ?? 9;
  const qs = new URLSearchParams({ date, grade: String(grade) });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/overview?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseOverview(raw, date, grade);
}

/** 2. GET /v1/teacher/mastery?grade=9 */
export async function fetchTeacherMastery(params: {
  grade?: number;
  signal?: AbortSignal;
} = {}): Promise<TeacherMasteryResponse> {
  const grade = params.grade ?? 9;
  const qs = new URLSearchParams({ grade: String(grade) });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/mastery?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseMastery(raw, grade);
}

/** 3. GET /v1/teacher/activity?days=&grade=9 */
export async function fetchTeacherActivity(params: {
  days?: number;
  grade?: number;
  signal?: AbortSignal;
} = {}): Promise<TeacherActivityResponse> {
  const days = params.days ?? 7;
  const grade = params.grade ?? 9;
  const qs = new URLSearchParams({
    days: String(days),
    grade: String(grade),
  });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/activity?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseActivity(raw, days, grade);
}

/** 4. GET /v1/teacher/leaderboard?window=&sort_by=&grade=9 */
export async function fetchTeacherLeaderboard(params: {
  window?: LeaderboardWindow;
  sort_by?: LeaderboardSortBy;
  grade?: number;
  signal?: AbortSignal;
} = {}): Promise<TeacherLeaderboardResponse> {
  const window: LeaderboardWindow = params.window ?? "weekly";
  const sortBy: LeaderboardSortBy =
    params.sort_by ?? (window === "weekly" ? "xp" : "mastered_nodes");
  const grade = params.grade ?? 9;
  const qs = new URLSearchParams({
    window,
    sort_by: sortBy,
    grade: String(grade),
  });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/leaderboard?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseLeaderboard(raw, window, sortBy, grade);
}

/** 5. GET /v1/teacher/learners/{learner_id}?days= */
export async function fetchTeacherLearnerDetail(params: {
  learnerId: string;
  days?: number;
  signal?: AbortSignal;
}): Promise<TeacherLearnerDetailResponse> {
  const days = params.days ?? 30;
  const qs = new URLSearchParams({ days: String(days) });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/learners/${encodeURIComponent(params.learnerId)}?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseLearnerDetail(raw, params.learnerId, days);
}

/** 6. PUT /v1/teacher/learners/{learner_id}/grade-override */
export async function updateLearnerGradeOverride(params: {
  learnerId: string;
  payload: GradeOverridePayload;
}): Promise<GradeOverrideResponse> {
  const overrideMaxGrade = Math.min(
    12,
    Math.max(4, Math.round(params.payload.override_max_grade))
  );
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/learners/${encodeURIComponent(params.learnerId)}/grade-override`,
    {
      method: "PUT",
      body: {
        macro_strand: params.payload.macro_strand,
        override_max_grade: overrideMaxGrade,
      },
    }
  );
  const rec = asRecord(raw);
  const effectiveGradeCeiling = asNumber(
    rec.effective_grade_ceiling ?? rec.override_max_grade ?? rec.grade_ceiling,
    overrideMaxGrade
  );
  const macroStrand = asString(rec.macro_strand, params.payload.macro_strand);
  const newlyUnlockedNodeIds = asStringArray(rec.newly_unlocked_node_ids);
  return {
    learner_id: asString(rec.learner_id, params.learnerId),
    macro_strand: macroStrand,
    effective_grade_ceiling: effectiveGradeCeiling,
    newly_unlocked_node_ids: newlyUnlockedNodeIds,
    message: asString(rec.message) || undefined,
  };
}

/** 7. GET /v1/teacher/curriculum/nodes/{node_id}/pack?kp=&count=&seed= (or ?kp1=&kp2=&kp3=&kp4=&seed=) */
export async function fetchTeacherCurriculumNodePack(params: {
  nodeId: string;
  kp?: number;
  count?: number;
  kpCounts?: KpCountMap;
  seed?: number;
  signal?: AbortSignal;
}): Promise<CurriculumNodePackResponse> {
  const seed = params.seed ?? 1;
  let kpFallback = Math.min(4, Math.max(1, params.kp ?? 1));
  let countFallback = Math.min(12, Math.max(1, params.count ?? 6));
  let qs: URLSearchParams;

  if (params.kpCounts) {
    const kp1 = Math.min(20, Math.max(0, Math.floor(params.kpCounts[1] || 0)));
    const kp2 = Math.min(20, Math.max(0, Math.floor(params.kpCounts[2] || 0)));
    const kp3 = Math.min(20, Math.max(0, Math.floor(params.kpCounts[3] || 0)));
    const kp4 = Math.min(20, Math.max(0, Math.floor(params.kpCounts[4] || 0)));
    const clampedCounts: KpCountMap = { 1: kp1, 2: kp2, 3: kp3, 4: kp4 };
    kpFallback = ([1, 2, 3, 4] as const).find((k) => clampedCounts[k] > 0) ?? 1;
    countFallback = kp1 + kp2 + kp3 + kp4;
    qs = new URLSearchParams({
      kp1: String(kp1),
      kp2: String(kp2),
      kp3: String(kp3),
      kp4: String(kp4),
      seed: String(seed),
    });
  } else {
    qs = new URLSearchParams({
      kp: String(kpFallback),
      count: String(countFallback),
      seed: String(seed),
    });
  }

  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/curriculum/nodes/${encodeURIComponent(params.nodeId)}/pack?${qs.toString()}`,
    { signal: params.signal }
  );
  const pack = normaliseNodePack(raw, params.nodeId, kpFallback, countFallback, seed);

  // Fallback to /v1/curriculum/nodes/{node_id}/lesson if pack omitted lesson_markdown
  if (!pack.lesson_markdown) {
    try {
      const lessonRaw = await teacherFetchJson<{ lesson_markdown?: string }>(
        `/v1/curriculum/nodes/${encodeURIComponent(params.nodeId)}/lesson`,
        { signal: params.signal }
      );
      if (lessonRaw?.lesson_markdown) {
        pack.lesson_markdown = lessonRaw.lesson_markdown;
      }
    } catch {
      /* ignore fallback error */
    }
  }

  return pack;
}

/** 8. GET /v1/teacher/god-mode/answer?problem_instance_id= */
export async function fetchTeacherGodModeAnswer(params: {
  problemInstanceId: string;
  signal?: AbortSignal;
}): Promise<TeacherGodModeAnswerResponse> {
  const qs = new URLSearchParams({
    problem_instance_id: params.problemInstanceId,
  });
  return teacherFetchJson<TeacherGodModeAnswerResponse>(
    `/v1/teacher/god-mode/answer?${qs.toString()}`,
    { signal: params.signal }
  );
}

/** 9. POST /v1/teacher/god-mode/reset-self */
export async function resetTeacherGodModeSelf(): Promise<TeacherGodModeResetResponse> {
  const raw = await teacherFetchJson<unknown>(
    "/v1/teacher/god-mode/reset-self",
    { method: "POST" }
  );
  const rec = asRecord(raw);
  const educatorId = asString(rec.educator_id) || undefined;
  const clearedActiveSessions = asNullableNumber(rec.cleared_active_sessions);
  const clearedReviewEvents = asNullableNumber(rec.cleared_review_events);
  const clearedNodeStates = asNullableNumber(rec.cleared_node_states);
  const totalXp = asNullableNumber(rec.total_xp);
  const hasBreakdown =
    clearedActiveSessions !== null ||
    clearedReviewEvents !== null ||
    clearedNodeStates !== null ||
    totalXp !== null;

  let message = asString(rec.message);
  if (!message && hasBreakdown) {
    const parts: string[] = [];
    if (clearedActiveSessions !== null) {
      parts.push(
        `${formatSaNumber(clearedActiveSessions)} active session${
          clearedActiveSessions === 1 ? "" : "s"
        }`
      );
    }
    if (clearedReviewEvents !== null) {
      parts.push(
        `${formatSaNumber(clearedReviewEvents)} review event${
          clearedReviewEvents === 1 ? "" : "s"
        }`
      );
    }
    if (clearedNodeStates !== null) {
      parts.push(
        `${formatSaNumber(clearedNodeStates)} node state${
          clearedNodeStates === 1 ? "" : "s"
        }`
      );
    }
    const clearedText =
      parts.length > 0 ? `cleared ${parts.join(", ")}` : "sandbox cleared";
    const xpText =
      totalXp !== null ? `; total XP: ${formatSaNumber(totalXp)}` : "";
    message = `Your teacher sandbox has been reset (${clearedText}${xpText}).`;
  }
  if (!message) {
    message = "Your teacher sandbox progress has been reset.";
  }

  return {
    status: asString(rec.status, "ok"),
    message,
    learner_id: asString(rec.learner_id) || educatorId,
    educator_id: educatorId,
    cleared_records: asNullableNumber(rec.cleared_records) ?? undefined,
    cleared_active_sessions: clearedActiveSessions ?? undefined,
    cleared_review_events: clearedReviewEvents ?? undefined,
    cleared_node_states: clearedNodeStates ?? undefined,
    total_xp: totalXp ?? undefined,
  };
}

function normaliseClassUnlocks(
  raw: unknown,
  grade: number,
  cohortKey: string
): TeacherClassUnlocksResponse {
  const rec = asRecord(raw);
  const unlocksByNode: Record<string, boolean> = {};
  const nodes: ClassUnlockNodeItem[] = [];
  const seenNodeIds = new Set<string>();

  const explicitUnlockedIds = asStringArray(
    rec.unlocked_node_ids ?? rec.teacher_unlocked_node_ids
  );
  for (const nid of explicitUnlockedIds) {
    unlocksByNode[nid] = true;
  }

  // Prefer `topics[]` (all 53 Grade 9 CAPS topics sorted by atp_order), then fallback lists
  const rawList = Array.isArray(raw)
    ? raw
    : asArray(
        rec.topics ?? rec.nodes ?? rec.unlocks ?? rec.class_unlocks ?? rec.items
      );

  for (const item of rawList) {
    if (typeof item === "string" && item.trim()) {
      const nid = item.trim();
      unlocksByNode[nid] = true;
      if (!seenNodeIds.has(nid)) {
        seenNodeIds.add(nid);
        nodes.push({ node_id: nid, teacher_unlocked: true });
      }
      continue;
    }
    const entry = asRecord(item);
    const nid = asString(entry.node_id ?? entry.id).trim();
    if (!nid) continue;
    const isUnlocked =
      entry.teacher_unlocked !== undefined
        ? Boolean(entry.teacher_unlocked)
        : entry.unlocked !== undefined
        ? Boolean(entry.unlocked)
        : Boolean(unlocksByNode[nid]);
    unlocksByNode[nid] = isUnlocked;
    const rawStrand = asString(entry.strand) || null;
    if (!seenNodeIds.has(nid)) {
      seenNodeIds.add(nid);
      nodes.push({
        node_id: nid,
        title: asString(entry.title ?? entry.topic_title) || null,
        grade: asNullableNumber(entry.grade),
        topic: asString(entry.topic) || null,
        macro_strand: asString(entry.macro_strand) || null,
        strand: rawStrand ? formatCapsStrandLabel(rawStrand, nid, grade) : null,
        term: asNullableNumber(entry.term),
        atp_term: asNullableNumber(entry.atp_term ?? entry.term),
        atp_unit: asString(entry.atp_unit) || null,
        atp_order: asNullableNumber(entry.atp_order),
        teacher_unlocked: isUnlocked,
        unlocked_at: asString(entry.unlocked_at ?? entry.updated_at) || null,
        updated_at: asString(entry.updated_at ?? entry.unlocked_at) || null,
        unlocked_by:
          asString(entry.unlocked_by ?? entry.unlocked_by_teacher_id ?? entry.teacher_id) ||
          null,
        unlocked_by_teacher_id:
          asString(entry.unlocked_by_teacher_id ?? entry.unlocked_by ?? entry.teacher_id) ||
          null,
      });
    }
  }

  // Merge secondary `unlocks[]` records when `topics[]` was primary
  if (Array.isArray(rec.topics) && Array.isArray(rec.unlocks)) {
    for (const item of asArray(rec.unlocks)) {
      const entry = asRecord(item);
      const nid = asString(entry.node_id ?? entry.id).trim();
      if (!nid) continue;
      const isUnlocked =
        entry.teacher_unlocked !== undefined
          ? Boolean(entry.teacher_unlocked)
          : entry.unlocked !== undefined
          ? Boolean(entry.unlocked)
          : true;
      unlocksByNode[nid] = isUnlocked;
      const existing = nodes.find((n) => n.node_id === nid);
      if (existing) {
        existing.teacher_unlocked = isUnlocked;
      }
    }
  }

  const rawMap =
    rec.unlocks && typeof rec.unlocks === "object" && !Array.isArray(rec.unlocks)
      ? (rec.unlocks as UnknownRecord)
      : rec.unlocks_by_node &&
        typeof rec.unlocks_by_node === "object" &&
        !Array.isArray(rec.unlocks_by_node)
      ? (rec.unlocks_by_node as UnknownRecord)
      : null;

  if (rawMap) {
    for (const [nid, val] of Object.entries(rawMap)) {
      const isUnlocked =
        typeof val === "boolean"
          ? val
          : Boolean(
              asRecord(val).teacher_unlocked ?? asRecord(val).unlocked ?? val
            );
      unlocksByNode[nid] = isUnlocked;
      const existing = nodes.find((n) => n.node_id === nid);
      if (existing) {
        existing.teacher_unlocked = isUnlocked;
      } else if (!seenNodeIds.has(nid)) {
        seenNodeIds.add(nid);
        nodes.push({ node_id: nid, teacher_unlocked: isUnlocked });
      }
    }
  }

  for (const nid of explicitUnlockedIds) {
    const existing = nodes.find((n) => n.node_id === nid);
    if (existing) {
      existing.teacher_unlocked = true;
    } else if (!seenNodeIds.has(nid)) {
      seenNodeIds.add(nid);
      nodes.push({ node_id: nid, teacher_unlocked: true });
    }
  }

  if (nodes.some((n) => n.atp_order !== null && n.atp_order !== undefined)) {
    nodes.sort((a, b) => {
      const ao = a.atp_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.atp_order ?? Number.MAX_SAFE_INTEGER;
      return ao - bo;
    });
  }

  const unlockedNodeIds = Object.entries(unlocksByNode)
    .filter(([, unlocked]) => unlocked)
    .map(([nid]) => nid);

  return {
    grade: asNumber(rec.grade, grade),
    cohort_key: asString(rec.cohort_key, cohortKey),
    unlocked_node_ids: unlockedNodeIds,
    topics: nodes,
    nodes,
    unlocks_by_node: unlocksByNode,
  };
}

/** 10. GET /v1/curriculum/blueprints */
export async function fetchCurriculumBlueprints(
  signal?: AbortSignal
): Promise<CompiledBlueprintSummary[]> {
  const data = await teacherFetchJson<{
    node_count?: number;
    nodes?: CompiledBlueprintSummary[];
  }>("/v1/curriculum/blueprints", { signal });
  return sortBlueprintsCanonical(data.nodes || []);
}

/** 11. GET /v1/teacher/class-unlocks?grade=9&cohort_key=default */
export async function fetchTeacherClassUnlocks(params: {
  grade?: number;
  cohortKey?: string;
  signal?: AbortSignal;
} = {}): Promise<TeacherClassUnlocksResponse> {
  const grade = params.grade ?? 9;
  const cohortKey = params.cohortKey ?? "default";
  const qs = new URLSearchParams({
    grade: String(grade),
    cohort_key: cohortKey,
  });
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/class-unlocks?${qs.toString()}`,
    { signal: params.signal }
  );
  return normaliseClassUnlocks(raw, grade, cohortKey);
}

/** 12. PUT /v1/teacher/class-unlocks/{node_id} */
export async function updateTeacherClassUnlock(params: {
  nodeId: string;
  unlocked: boolean;
  grade?: number;
  cohortKey?: string;
}): Promise<UpdateClassUnlockResponse> {
  const grade = params.grade ?? 9;
  const cohortKey = params.cohortKey ?? "default";
  const body: UpdateClassUnlockPayload = {
    unlocked: params.unlocked,
    grade,
    cohort_key: cohortKey,
  };
  const raw = await teacherFetchJson<unknown>(
    `/v1/teacher/class-unlocks/${encodeURIComponent(params.nodeId)}`,
    {
      method: "PUT",
      body,
    }
  );
  const rec = asRecord(raw);
  const resolvedUnlocked =
    rec.teacher_unlocked !== undefined
      ? Boolean(rec.teacher_unlocked)
      : rec.unlocked !== undefined
      ? Boolean(rec.unlocked)
      : params.unlocked;
  return {
    node_id: asString(rec.node_id, params.nodeId),
    unlocked: resolvedUnlocked,
    teacher_unlocked: resolvedUnlocked,
    grade: asNumber(rec.grade, grade),
    cohort_key: asString(rec.cohort_key, cohortKey),
    message: asString(rec.message) || undefined,
  };
}
