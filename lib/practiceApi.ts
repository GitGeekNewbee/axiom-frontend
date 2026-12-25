import { getApiBaseUrl } from "./api";
import { getAuthHeaders, handleUnauthorizedResponse } from "./auth";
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

  return {
    ...(rec as unknown as GeneratedProblemBundle),
    ...(uiInputType ? { ui_input_type: uiInputType } : {}),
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

    return {
      ...(l as unknown as ModuleLessonCard),
      prerequisites,
      teacher_unlocked: Boolean(l.teacher_unlocked),
      has_incomplete_prerequisites: hasIncomplete,
      incomplete_prerequisite_ids: incompleteIds,
    };
  });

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
