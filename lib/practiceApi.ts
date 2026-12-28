import { getApiBaseUrl } from "./api";
import { getAuthHeaders, handleUnauthorizedResponse } from "./auth";
import {
  formatCapsStrandLabel,
  type SharedLeaderboardWindow,
} from "./capsStrand";
import type {
  LearnerDashboardData,
  ModuleLessonCard,
} from "../components/LearnerDashboard";
import type {
  FSMState,
  GeneratedProblemBundle,
  PracticeSubmitResponse,
  RetryWorkingPrompt,
} from "../components/LessonPlayer";

export type PracticeRetryMode = "default" | "step_by_step" | "slip_retry";

export const DEFAULT_SLIP_RETRY_BANNER =
  "Not quite yet. Did you make a quick slip, or would you like to work through it step by step?";

export interface PracticeSubmitRequest {
  learner_id: string;
  problem_instance_id?: string | null;
  raw_input: string;
  reason_code?: string | null;
  response_time_ms: number;
  event_id: string;
  client_timestamp: string;
  hint_assisted?: boolean;
  is_slip_retry?: boolean;
  retry_mode?: PracticeRetryMode | null;
}

export interface PracticeRetryChoiceRequest {
  learner_id: string;
  problem_instance_id: string;
  choice: "step_by_step";
}

export interface PracticeRetryChoiceResponse {
  problem_instance_id: string;
  fsm_state: FSMState;
  retry_fork_active: boolean;
  slip_retry_available: boolean;
  used_slip_retry: boolean;
  slip_retry_banner: string | null;
  socratic_prompt: string | null;
  retry_working_prompt: RetryWorkingPrompt | null;
}

export interface CurriculumFrontierNode {
  node_id: string;
  status?: string;
  teacher_unlocked: boolean;
  has_incomplete_prerequisites: boolean;
  incomplete_prerequisite_ids: string[];
}

export interface CurriculumFrontierResponse {
  learner_id?: string;
  nodes: CurriculumFrontierNode[];
  by_node: Record<string, CurriculumFrontierNode>;
}

export interface PracticeLeaderboardEntry {
  rank: number;
  learner_id?: string;
  display_name: string;
  mastered_nodes: number;
  xp: number;
  xp_sa?: string | null;
  accuracy: number | null;
  accuracy_sa?: string | null;
  streak_days: number;
  daily_streak: number;
  socratic_recoveries: number;
  is_current_learner: boolean;
}

export interface PracticeLeaderboardPersonalStanding {
  rank: number | null;
  mastered_nodes: number;
  xp: number;
  xp_sa?: string | null;
  accuracy: number | null;
  accuracy_sa?: string | null;
  nodes_behind_top_5: number;
  xp_behind_top_5: number;
  in_top_5: boolean;
}

export interface PracticeLeaderboardResponse {
  window: SharedLeaderboardWindow;
  academic_year: number;
  entries: PracticeLeaderboardEntry[];
  personal_standing: PracticeLeaderboardPersonalStanding | null;
}

export type DashboardPayload = LearnerDashboardData & {
  kp_passes_by_node?: Record<string, Record<string, number>>;
  kp_targets_by_node?: Record<string, Record<string, number>>;
};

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

function asNullableString(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 ? v : null;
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

export function normaliseProblemBundle(
  raw: unknown
): GeneratedProblemBundle | null {
  const rec = asRecord(raw);
  const nodeId = asString(rec.node_id);
  const prompt = asString(rec.prompt_sa_latex);
  if (!nodeId || !prompt) {
    return null;
  }

  const incompletePrereqIds = asStringArray(rec.incomplete_prerequisite_ids);
  const hasIncompletePrereqs =
    rec.has_incomplete_prerequisites !== undefined
      ? Boolean(rec.has_incomplete_prerequisites)
      : incompletePrereqIds.length > 0;

  const uiInputType =
    asNullableString(rec.ui_input_type) ??
    asNullableString(rec.input_mode) ??
    undefined;

  const rawStrand = asNullableString(rec.strand);
  return {
    ...(rec as unknown as GeneratedProblemBundle),
    ...(uiInputType ? { ui_input_type: uiInputType } : {}),
    atp_term: asNullableNumber(rec.atp_term),
    atp_unit: asNullableString(rec.atp_unit),
    atp_order: asNullableNumber(rec.atp_order),
    sub_variant: asNullableString(rec.sub_variant),
    strand: rawStrand ? formatCapsStrandLabel(rawStrand, nodeId, 9) : null,
    allow_direct_final_answer:
      rec.allow_direct_final_answer !== undefined
        ? Boolean(rec.allow_direct_final_answer)
        : undefined,
    teacher_unlocked: Boolean(rec.teacher_unlocked),
    has_incomplete_prerequisites: hasIncompletePrereqs,
    incomplete_prerequisite_ids: incompletePrereqIds,
    retry_fork_active:
      rec.retry_fork_active !== undefined
        ? Boolean(rec.retry_fork_active)
        : undefined,
    slip_retry_available:
      rec.slip_retry_available !== undefined
        ? Boolean(rec.slip_retry_available)
        : undefined,
    used_slip_retry:
      rec.used_slip_retry !== undefined
        ? Boolean(rec.used_slip_retry)
        : undefined,
    slip_retry_banner:
      rec.slip_retry_banner !== undefined
        ? asNullableString(rec.slip_retry_banner)
        : undefined,
  };
}

export function normalisePracticeSubmitResponse(
  raw: unknown
): PracticeSubmitResponse {
  const rec = asRecord(raw);
  const nextProblem =
    rec.next_problem && typeof rec.next_problem === "object"
      ? normaliseProblemBundle(rec.next_problem)
      : null;

  const retryForkActive = Boolean(rec.retry_fork_active);
  const slipRetryAvailable = Boolean(rec.slip_retry_available);
  const usedSlipRetry = Boolean(rec.used_slip_retry);
  const rawSlipBanner = asNullableString(rec.slip_retry_banner);

  return {
    ...(rec as unknown as PracticeSubmitResponse),
    next_problem: nextProblem,
    retry_fork_active: retryForkActive,
    slip_retry_available: slipRetryAvailable,
    used_slip_retry: usedSlipRetry,
    slip_retry_banner:
      rawSlipBanner ??
      (retryForkActive && slipRetryAvailable && !usedSlipRetry
        ? DEFAULT_SLIP_RETRY_BANNER
        : null),
  };
}

export function normalisePracticeRetryChoiceResponse(
  raw: unknown,
  fallbackProblemInstanceId: string
): PracticeRetryChoiceResponse {
  const rec = asRecord(raw);
  return {
    problem_instance_id: asString(
      rec.problem_instance_id,
      fallbackProblemInstanceId
    ),
    fsm_state: asString(rec.fsm_state, "S1_SOCRATIC_RETRY") as FSMState,
    retry_fork_active: Boolean(rec.retry_fork_active),
    slip_retry_available: Boolean(rec.slip_retry_available),
    used_slip_retry: Boolean(rec.used_slip_retry),
    slip_retry_banner: asNullableString(rec.slip_retry_banner),
    socratic_prompt: asNullableString(rec.socratic_prompt),
    retry_working_prompt:
      (rec.retry_working_prompt as RetryWorkingPrompt | null | undefined) ??
      null,
  };
}

export function normaliseDashboardPayload(
  raw: unknown
): DashboardPayload | null {
  const rec = asRecord(raw);
  if (!rec.learner_id && !Array.isArray(rec.lessons)) {
    return null;
  }

  const rawLessons = asArray(rec.lessons);
  const lessons: ModuleLessonCard[] = rawLessons.map((item) => {
    const l = asRecord(item);
    const prerequisites = asArray(l.prerequisites).map((p) => {
      const pr = asRecord(p);
      return {
        node_id: asString(pr.node_id),
        topic_title: asString(pr.topic_title, asString(pr.node_id)),
        is_mastered: Boolean(pr.is_mastered),
      };
    });
    const explicitIncompleteIds = asStringArray(l.incomplete_prerequisite_ids);
    const derivedIncompleteIds = prerequisites
      .filter((p) => !p.is_mastered && p.node_id)
      .map((p) => p.node_id);
    const incompleteIds =
      explicitIncompleteIds.length > 0
        ? explicitIncompleteIds
        : derivedIncompleteIds;
    const hasIncomplete =
      l.has_incomplete_prerequisites !== undefined
        ? Boolean(l.has_incomplete_prerequisites)
        : incompleteIds.length > 0;

    const nodeId = asString(l.node_id);
    const rawStrand = asNullableString(l.strand);
    const rawMacro = asString(l.macro_strand);
    return {
      ...(l as unknown as ModuleLessonCard),
      macro_strand: formatCapsStrandLabel(rawMacro, nodeId, 9) || rawMacro,
      strand: rawStrand ? formatCapsStrandLabel(rawStrand, nodeId, 9) : null,
      atp_term: asNullableNumber(l.atp_term ?? l.term),
      atp_unit: asNullableString(l.atp_unit),
      atp_order: asNullableNumber(l.atp_order),
      prerequisites,
      teacher_unlocked: Boolean(l.teacher_unlocked),
      has_incomplete_prerequisites: hasIncomplete,
      incomplete_prerequisite_ids: incompleteIds,
    };
  });

  if (lessons.some((l) => l.atp_order !== null && l.atp_order !== undefined)) {
    lessons.sort((a, b) => {
      const ao = a.atp_order ?? Number.MAX_SAFE_INTEGER;
      const bo = b.atp_order ?? Number.MAX_SAFE_INTEGER;
      return ao - bo;
    });
  }

  return {
    ...(rec as unknown as DashboardPayload),
    lessons,
  };
}

export function normaliseCurriculumFrontier(
  raw: unknown
): CurriculumFrontierResponse {
  const rec = asRecord(raw);
  const rawList = Array.isArray(raw)
    ? raw
    : asArray(
        rec.nodes ??
          rec.frontier ??
          rec.frontier_nodes ??
          rec.items ??
          rec.unlocked_nodes
      );

  const nodes: CurriculumFrontierNode[] = [];
  const by_node: Record<string, CurriculumFrontierNode> = {};

  for (const item of rawList) {
    if (typeof item === "string" && item.trim()) {
      const node: CurriculumFrontierNode = {
        node_id: item.trim(),
        teacher_unlocked: false,
        has_incomplete_prerequisites: false,
        incomplete_prerequisite_ids: [],
      };
      nodes.push(node);
      by_node[node.node_id] = node;
      continue;
    }
    const n = asRecord(item);
    const nodeId = asString(n.node_id ?? n.id).trim();
    if (!nodeId) continue;
    const incompleteIds = asStringArray(n.incomplete_prerequisite_ids);
    const hasIncomplete =
      n.has_incomplete_prerequisites !== undefined
        ? Boolean(n.has_incomplete_prerequisites)
        : incompleteIds.length > 0;
    const node: CurriculumFrontierNode = {
      node_id: nodeId,
      status: asNullableString(n.status) ?? undefined,
      teacher_unlocked: Boolean(n.teacher_unlocked),
      has_incomplete_prerequisites: hasIncomplete,
      incomplete_prerequisite_ids: incompleteIds,
    };
    nodes.push(node);
    by_node[nodeId] = node;
  }

  return {
    learner_id: asNullableString(rec.learner_id) ?? undefined,
    nodes,
    by_node,
  };
}

export async function fetchCurriculumFrontier(params: {
  learnerId: string;
  signal?: AbortSignal;
}): Promise<CurriculumFrontierResponse | null> {
  try {
    const qs = new URLSearchParams({ learner_id: params.learnerId });
    const apiBase = getApiBaseUrl();
    const res = await fetch(
      `${apiBase}/v1/curriculum/frontier?${qs.toString()}`,
      {
        method: "GET",
        headers: getAuthHeaders({ Accept: "application/json" }),
        cache: "no-store",
        signal: params.signal,
      }
    );
    if (handleUnauthorizedResponse(res.status)) return null;
    if (!res.ok) return null;
    const data = await res.json();
    return normaliseCurriculumFrontier(data);
  } catch {
    return null;
  }
}

export async function submitPracticeRetryChoice(params: {
  learnerId: string;
  problemInstanceId: string;
  choice?: "step_by_step";
  apiBaseUrl?: string;
}): Promise<PracticeRetryChoiceResponse> {
  const resolvedApiBase = params.apiBaseUrl || getApiBaseUrl();
  const payload: PracticeRetryChoiceRequest = {
    learner_id: params.learnerId,
    problem_instance_id: params.problemInstanceId,
    choice: params.choice ?? "step_by_step",
  };
  const res = await fetch(`${resolvedApiBase}/v1/practice/retry-choice`, {
    method: "POST",
    headers: getAuthHeaders({
      "Content-Type": "application/json",
    }),
    body: JSON.stringify(payload),
  });

  if (handleUnauthorizedResponse(res.status)) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      errBody.detail || `Server responded with status ${res.status}`
    );
  }

  const raw = await res.json();
  return normalisePracticeRetryChoiceResponse(raw, params.problemInstanceId);
}

export async function fetchPracticeLeaderboard(params: {
  learnerId: string;
  window: SharedLeaderboardWindow;
  grade?: number;
  signal?: AbortSignal;
}): Promise<PracticeLeaderboardResponse> {
  const qs = new URLSearchParams({
    learner_id: params.learnerId,
    window: params.window,
  });
  if (params.grade !== undefined) {
    qs.set("grade", String(params.grade));
  }
  const apiBase = getApiBaseUrl();
  const res = await fetch(
    `${apiBase}/v1/practice/leaderboard?${qs.toString()}`,
    {
      method: "GET",
      headers: getAuthHeaders({ Accept: "application/json" }),
      cache: "no-store",
      signal: params.signal,
    }
  );
  if (handleUnauthorizedResponse(res.status)) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    throw new Error(
      typeof errBody?.detail === "string" && errBody.detail.trim()
        ? errBody.detail.trim()
        : `Could not load leaderboard (HTTP ${res.status}).`
    );
  }
  const raw = await res.json();
  const rec = asRecord(raw);
  const rawEntries = asArray(
    rec.entries ?? rec.top_5 ?? rec.leaderboard ?? rec.learners
  );
  const entries: PracticeLeaderboardEntry[] = rawEntries.map((item, idx) => {
    const e = asRecord(item);
    const streak = asNumber(e.daily_streak ?? e.streak_days, 0);
    const acc = asNullableNumber(e.accuracy ?? e.accuracy_pct);
    return {
      rank: asNumber(e.rank, idx + 1),
      learner_id: asNullableString(e.learner_id ?? e.id) ?? undefined,
      display_name: asString(e.display_name ?? e.name, "Learner"),
      mastered_nodes: asNumber(e.mastered_nodes ?? e.mastered_count, 0),
      xp: asNumber(e.xp ?? e.total_xp ?? e.window_xp, 0),
      xp_sa: asNullableString(e.xp_sa),
      accuracy: acc,
      accuracy_sa: asNullableString(e.accuracy_sa),
      streak_days: streak,
      daily_streak: streak,
      socratic_recoveries: asNumber(e.socratic_recoveries ?? e.recoveries, 0),
      is_current_learner: Boolean(e.is_current_learner),
    };
  });

  let personal_standing: PracticeLeaderboardPersonalStanding | null = null;
  if (rec.personal_standing && typeof rec.personal_standing === "object") {
    const ps = asRecord(rec.personal_standing);
    personal_standing = {
      rank: asNullableNumber(ps.rank),
      mastered_nodes: asNumber(ps.mastered_nodes, 0),
      xp: asNumber(ps.xp, 0),
      xp_sa: asNullableString(ps.xp_sa),
      accuracy: asNullableNumber(ps.accuracy ?? ps.accuracy_pct),
      accuracy_sa: asNullableString(ps.accuracy_sa),
      nodes_behind_top_5: asNumber(ps.nodes_behind_top_5, 0),
      xp_behind_top_5: asNumber(ps.xp_behind_top_5, 0),
      in_top_5: Boolean(ps.in_top_5),
    };
  }

  const academicYear = asNumber(
    rec.academic_year ?? rec.active_year ?? rec.year,
    2027
  );

  return {
    window: (asString(rec.window, params.window) as SharedLeaderboardWindow) || params.window,
    academic_year: academicYear,
    entries,
    personal_standing,
  };
}
