"use client";

import React, {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import LessonPlayer, {
  GeneratedProblemBundle,
  PracticeSubmitResponse,
} from "../components/LessonPlayer";
import LearnerDashboard, {
  BLUEPRINT_NODE_METADATA,
  CompiledBlueprintSummary,
  groupBlueprintsByTopic,
  LearnerDashboardData,
  resolveBlueprintTitle,
  sortBlueprintsCanonical,
} from "../components/LearnerDashboard";
import { useWorkspaceTheme } from "../components/notebook/theme";
import GoogleSignInGate from "../components/GoogleSignInGate";
import { getApiBaseUrl } from "../lib/api";
import {
  AUTH_UNAUTHORIZED_EVENT,
  type AuthUser,
  clearAuthSession,
  fetchCurrentAuthUser,
  getAuthHeaders,
  getGoogleClientId,
  getStoredAuthUser,
  handleUnauthorizedResponse,
  isAuthRequired,
  isInspectorEnvEnabled,
} from "../lib/auth";
import {
  isEducatorUser,
  resetTeacherGodModeSelf,
} from "../lib/teacherApi";
import {
  type CurriculumFrontierNode,
  type DashboardPayload,
  fetchCurriculumFrontier,
  normaliseDashboardPayload,
  normaliseProblemBundle,
} from "../lib/practiceApi";

function computeNextUnlockedLesson(params: {
  activeNodeId: string;
  blueprintById: Record<string, CompiledBlueprintSummary>;
  blueprints: CompiledBlueprintSummary[];
  dashboardLessons?: LearnerDashboardData["lessons"];
  frontierByNode?: Record<string, CurriculumFrontierNode>;
  localProgressByNode: Record<string, number>;
}): { node_id: string; topic_title: string } | null {
  const {
    activeNodeId,
    blueprintById,
    blueprints,
    dashboardLessons,
    frontierByNode = {},
    localProgressByNode,
  } = params;

  const teacherUnlockedSet = new Set<string>();
  for (const lesson of dashboardLessons ?? []) {
    if (lesson.teacher_unlocked) teacherUnlockedSet.add(lesson.node_id);
  }
  for (const [nid, f] of Object.entries(frontierByNode)) {
    if (f.teacher_unlocked) teacherUnlockedSet.add(nid);
  }

  const currentBp = blueprintById[activeNodeId];
  if (currentBp && blueprints.length > 0) {
    const isBpDone = (nid: string) => (localProgressByNode[nid] || 0) >= 100;
    const readyUnlock = (currentBp.unlocks || [])
      .map((uid) => blueprintById[uid])
      .find(
        (ubp): ubp is CompiledBlueprintSummary =>
          Boolean(ubp) &&
          !isBpDone(ubp.node_id) &&
          (teacherUnlockedSet.has(ubp.node_id) ||
            ubp.prerequisite_ids.every(
              (pid) => pid === activeNodeId || isBpDone(pid)
            ))
      );
    if (readyUnlock) {
      return {
        node_id: readyUnlock.node_id,
        topic_title: resolveBlueprintTitle(readyUnlock),
      };
    }
    for (const unlockId of currentBp.unlocks || []) {
      const unlockedBp = blueprintById[unlockId];
      if (unlockedBp && !isBpDone(unlockedBp.node_id)) {
        return {
          node_id: unlockedBp.node_id,
          topic_title: resolveBlueprintTitle(unlockedBp),
        };
      }
    }
    const bpIdx = blueprints.findIndex((b) => b.node_id === activeNodeId);
    const orderedBps =
      bpIdx >= 0
        ? [...blueprints.slice(bpIdx + 1), ...blueprints.slice(0, bpIdx)]
        : blueprints;
    const eligibleBp = orderedBps.find(
      (b) =>
        !isBpDone(b.node_id) &&
        (teacherUnlockedSet.has(b.node_id) ||
          b.prerequisite_ids.every(
            (pid) => pid === activeNodeId || isBpDone(pid)
          ))
    );
    const fallbackBp = orderedBps.find((b) => !isBpDone(b.node_id));
    const chosenBp = eligibleBp || fallbackBp;
    if (chosenBp) {
      return {
        node_id: chosenBp.node_id,
        topic_title: resolveBlueprintTitle(chosenBp),
      };
    }
  }

  if (!dashboardLessons) return null;
  const idx = dashboardLessons.findIndex((l) => l.node_id === activeNodeId);
  const ordered =
    idx >= 0
      ? [...dashboardLessons.slice(idx + 1), ...dashboardLessons.slice(0, idx)]
      : dashboardLessons;
  const isDone = (l: (typeof dashboardLessons)[number]) =>
    l.status === "MASTERED" ||
    Math.max(l.progress_pct, localProgressByNode[l.node_id] || 0) >= 100;
  const eligible = ordered.find(
    (l) =>
      !isDone(l) &&
      (Boolean(l.teacher_unlocked) ||
        teacherUnlockedSet.has(l.node_id) ||
        l.prerequisites.every(
          (p) => p.is_mastered || p.node_id === activeNodeId
        ))
  );
  const fallback = ordered.find((l) => !isDone(l));
  const chosen = eligible || fallback;
  return chosen
    ? { node_id: chosen.node_id, topic_title: chosen.topic_title }
    : null;
}

const DEFAULT_KP_MASTERY_TARGET = 3;

const LEARNER_PROFILES = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    label: "Learner 1 (Primary)",
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    label: "Learner 2 (LAN Tester)",
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    label: "Learner 3 (Sandbox)",
  },
];

const INSPECTOR_NODES = [
  { id: "gr8_nor_008", label: "gr8_nor_008 (Product Rule of Exponents)" },
  { id: "gr8_nor_009", label: "gr8_nor_009 (Quotient Rule of Exponents)" },
  {
    id: "gr8_nor_010",
    label: "gr8_nor_010 (Power of a Power & Power of a Product)",
  },
  { id: "gr8_nor_011", label: "gr8_nor_011 (Zero-Exponent Rule)" },
  {
    id: "gr8_nor_012",
    label: "gr8_nor_012 (Scientific Notation — Large Numbers)",
  },
  { id: "gr8_pfa_009", label: "gr8_pfa_009 (Grade 8 Exponential Equations)" },
  { id: "gr9_nor_007", label: "gr9_nor_007 (Negative Exponent Law)" },
  {
    id: "gr9_nor_008",
    label: "gr9_nor_008 (Combined Operations with Exponent Laws)",
  },
  {
    id: "gr9_nor_009",
    label: "gr8_nor_009 / gr9_nor_009 (Scientific Notation — Small Decimals)".replace(
      "gr8_nor_009 / ",
      ""
    ),
  },
  {
    id: "gr9_nor_010",
    label: "gr9_nor_010 (Calculations in Scientific Notation)",
  },
  { id: "gr9_pfa_014", label: "gr9_pfa_014 (Grade 9 Exponential Equations)" },
];

async function requestBlueprintsCatalog(
  signal?: AbortSignal
): Promise<CompiledBlueprintSummary[]> {
  try {
    const apiBase = getApiBaseUrl();
    const res = await fetch(`${apiBase}/v1/curriculum/blueprints`, {
      method: "GET",
      headers: getAuthHeaders({ Accept: "application/json" }),
      cache: "no-store",
      signal,
    });
    if (handleUnauthorizedResponse(res.status)) return [];
    if (!res.ok) return [];
    const data: { node_count?: number; nodes?: CompiledBlueprintSummary[] } =
      await res.json();
    return sortBlueprintsCanonical(data.nodes || []);
  } catch {
    return [];
  }
}

async function requestProblemBundle(opts: {
  learnerId: string;
  seed: number;
  nodeId?: string;
  cognitiveLevel?: number;
  subVariant?: string | null;
  signal?: AbortSignal;
}): Promise<{
  bundle: GeneratedProblemBundle | null;
  error: string | null;
  aborted?: boolean;
}> {
  try {
    const params = new URLSearchParams({
      learner_id: opts.learnerId,
      seed: String(opts.seed),
    });
    if (opts.nodeId && opts.nodeId.trim()) {
      params.set("node_id", opts.nodeId.trim());
      if (opts.cognitiveLevel !== undefined) {
        params.set("cognitive_level", String(opts.cognitiveLevel));
      }
      if (opts.subVariant && opts.subVariant.trim()) {
        params.set("sub_variant", opts.subVariant.trim());
      }
    }
    const apiBase = getApiBaseUrl();
    const res = await fetch(
      `${apiBase}/v1/practice/next?${params.toString()}`,
      {
        method: "GET",
        headers: getAuthHeaders({ Accept: "application/json" }),
        cache: "no-store",
        signal: opts.signal,
      }
    );
    if (handleUnauthorizedResponse(res.status)) {
      return {
        bundle: null,
        error: "Your session has expired. Please sign in again.",
      };
    }
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        bundle: null,
        error: errData.detail || `Failed to load problem (HTTP ${res.status})`,
      };
    }
    const data = await res.json();
    const normalisedBundle = normaliseProblemBundle(data);
    if (!normalisedBundle) {
      return { bundle: null, error: null };
    }
    return { bundle: normalisedBundle, error: null };
  } catch (err) {
    if (
      opts.signal?.aborted ||
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      return { bundle: null, error: null, aborted: true };
    }
    return {
      bundle: null,
      error:
        err instanceof Error
          ? err.message
          : "Could not connect to Axiom backend on port 8000.",
    };
  }
}

async function requestDashboardData(
  learnerId: string,
  signal?: AbortSignal
): Promise<DashboardPayload | null> {
  try {
    const params = new URLSearchParams({ learner_id: learnerId });
    const apiBase = getApiBaseUrl();
    const res = await fetch(
      `${apiBase}/v1/practice/dashboard?${params.toString()}`,
      {
        method: "GET",
        headers: getAuthHeaders({ Accept: "application/json" }),
        cache: "no-store",
        signal,
      }
    );
    if (handleUnauthorizedResponse(res.status)) return null;
    if (!res.ok) return null;
    const raw = await res.json();
    return normaliseDashboardPayload(raw);
  } catch {
    return null;
  }
}

function AxiomPracticeContent() {
  const searchParams = useSearchParams();
  const authRequired = isAuthRequired();
  const inspectorEnvEnabled = isInspectorEnvEnabled();
  const googleClientId = getGoogleClientId();

  const initialLearnerId = useMemo(() => {
    const param = searchParams.get("learner");
    if (param === "2") return LEARNER_PROFILES[1].id;
    if (param === "3") return LEARNER_PROFILES[2].id;
    return LEARNER_PROFILES[0].id;
  }, [searchParams]);

  const initialView: "DASHBOARD" | "LESSON" =
    searchParams.get("view") === "lesson" ? "LESSON" : "DASHBOARD";

  const [theme, setTheme] = useWorkspaceTheme();
  const isSlate = theme === "slate";

  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authHydrated, setAuthHydrated] = useState<boolean>(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [showOptionalSignIn, setShowOptionalSignIn] = useState<boolean>(false);

  const [activeView, setActiveView] = useState<"DASHBOARD" | "LESSON">(
    initialView
  );
  const [devLearnerId, setDevLearnerId] = useState<string>(initialLearnerId);
  const [bundle, setBundle] = useState<GeneratedProblemBundle | null>(null);
  const [dashboardData, setDashboardData] =
    useState<DashboardPayload | null>(null);
  const [frontierByNode, setFrontierByNode] = useState<
    Record<string, CurriculumFrontierNode>
  >({});
  const [dashboardLoading, setDashboardLoading] = useState<boolean>(true);
  const [blueprints, setBlueprints] = useState<CompiledBlueprintSummary[]>([]);
  const [loading, setLoading] = useState<boolean>(initialView === "LESSON");
  const [error, setError] = useState<string | null>(null);

  const [inspectorMode, setInspectorMode] = useState<boolean>(false);
  const [teacherGodMode, setTeacherGodMode] = useState<boolean>(false);
  const [headerMenuOpen, setHeaderMenuOpen] = useState<boolean>(false);
  const [teacherResetBusy, setTeacherResetBusy] = useState<boolean>(false);
  const [teacherResetNotice, setTeacherResetNotice] = useState<string | null>(
    null
  );
  const [selectedNodeId, setSelectedNodeId] = useState<string>("gr9_num_001");
  const [selectedKp, setSelectedKp] = useState<number>(1);
  const [seedInput, setSeedInput] = useState<number>(1);

  const learnerId = authUser ? authUser.learner_id : devLearnerId;
  const isAuthenticatedEducator = isEducatorUser(authUser);
  const canUseInspector =
    inspectorEnvEnabled &&
    (authUser ? isAuthenticatedEducator : !authRequired);
  const effectiveTeacherGodMode = isAuthenticatedEducator && teacherGodMode;
  const effectiveInspectorMode =
    (canUseInspector && inspectorMode) || effectiveTeacherGodMode;
  const canFetchAppData = authHydrated && (!authRequired || Boolean(authUser));

  const [kpMasteryProgress, setKpMasteryProgress] = useState<
    Record<string, number>
  >({});
  const [highestKpByNode, setHighestKpByNode] = useState<
    Record<string, number>
  >({});
  const [reviewReturnKp, setReviewReturnKp] = useState<number | null>(null);

  const [lastRawInput, setLastRawInput] = useState<string>("");
  const [lastSubmitResponse, setLastSubmitResponse] =
    useState<PracticeSubmitResponse | null>(null);
  const [copiedSnapshot, setCopiedSnapshot] = useState<boolean>(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setHeaderMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        headerMenuRef.current &&
        !headerMenuRef.current.contains(e.target as Node)
      ) {
        setHeaderMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [headerMenuOpen]);

  const userDisplayName =
    authUser?.display_name || dashboardData?.display_name || "Learner";
  const userInitials = useMemo(() => {
    const parts = userDisplayName.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "AX";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }, [userDisplayName]);

  // Strict in-flight request guards: switching nodes cancels any pending
  // /v1/practice/next call and prevents duplicate concurrent DB collisions.
  const practiceAbortRef = useRef<AbortController | null>(null);
  const practiceReqSeqRef = useRef<number>(0);
  const inFlightPracticeKeyRef = useRef<string | null>(null);
  const initialLoadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dashboardAbortRef = useRef<AbortController | null>(null);
  const dashboardReqSeqRef = useRef<number>(0);
  // Tracks a counted CORRECT submission whose +1 is already displayed by
  // LessonPlayer (via currentRoundCorrect) until the learner advances or
  // completes the lesson, preventing fetchDashboard() from double-counting it.
  const pendingCorrectKeyRef = useRef<string | null>(null);
  // Tracks a recent INCORRECT soft-decrement / hard-reset streak update so an
  // immediately following fetchDashboard() cannot snap the displayed streak back up.
  const pendingResetKeyRef = useRef<string | null>(null);

  const cancelPendingPracticeFetch = useCallback(() => {
    if (initialLoadTimerRef.current !== null) {
      clearTimeout(initialLoadTimerRef.current);
      initialLoadTimerRef.current = null;
    }
    if (practiceAbortRef.current) {
      practiceAbortRef.current.abort();
      practiceAbortRef.current = null;
    }
    inFlightPracticeKeyRef.current = null;
    practiceReqSeqRef.current += 1;
  }, []);

  const applyDashboardPayload = useCallback(
    (dData: DashboardPayload | null, forLearner: string) => {
      if (!dData) return;
      setDashboardData(dData);
      if (dData.kp_passes_by_node) {
        const pendingKey = pendingCorrectKeyRef.current;
        const resetKey = pendingResetKeyRef.current;
        setKpMasteryProgress((prev) => {
          const merged = { ...prev };
          for (const [nid, kpMap] of Object.entries(
            dData.kp_passes_by_node!
          )) {
            for (const [kpStr, cnt] of Object.entries(kpMap)) {
              const key = `${forLearner}__${nid}__kp_${kpStr}`;
              if (
                (pendingKey && key === pendingKey) ||
                (resetKey && key === resetKey)
              ) {
                continue;
              }
              merged[key] = Math.max(merged[key] || 0, Number(cnt));
            }
          }
          return merged;
        });
      }
    },
    []
  );

  // Hydrate Google Workspace auth session on mount via sessionStorage + /v1/auth/me.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      const stored = getStoredAuthUser();
      if (stored) {
        setAuthUser(stored);
      }
      const verified = await fetchCurrentAuthUser();
      if (cancelled) return;
      if (verified) {
        setAuthUser(verified);
      } else {
        setAuthUser(null);
      }
      setAuthHydrated(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Listen for 401 unauthorised events raised by any API call across the app.
  useEffect(() => {
    const handleUnauthorized = () => {
      cancelPendingPracticeFetch();
      if (dashboardAbortRef.current) {
        dashboardAbortRef.current.abort();
        dashboardAbortRef.current = null;
      }
      setAuthUser(null);
      setInspectorMode(false);
      setTeacherGodMode(false);
      setTeacherResetNotice(null);
      setAuthNotice(
        "Your session has expired. Please sign in again with your @harvestschools.org.za Google account."
      );
      if (authRequired) {
        setBundle(null);
        setDashboardData(null);
        setLoading(false);
        setDashboardLoading(false);
      }
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, handleUnauthorized);
    };
  }, [authRequired, cancelPendingPracticeFetch]);

  // Initial load on mount / auth-or-profile change.
  // Deferred by 0ms so React StrictMode's synchronous unmount-remount cancels
  // the first timer before firing any HTTP call, avoiding duplicate concurrent
  // requests on localhost. Never fetches before auth hydration/sign-in when required.
  useEffect(() => {
    if (!canFetchAppData) return;

    let cancelled = false;
    const metaAbort = new AbortController();

    if (initialLoadTimerRef.current !== null) {
      clearTimeout(initialLoadTimerRef.current);
    }

    const timerId = setTimeout(() => {
      initialLoadTimerRef.current = null;
      if (cancelled) return;

      const shouldAutoFetchLesson = initialView === "LESSON";
      setDashboardLoading(true);

      let practiceController: AbortController | null = null;
      let seq = practiceReqSeqRef.current;

      if (shouldAutoFetchLesson) {
        const reqKey = JSON.stringify({
          learnerId,
          seed: 1,
          nodeId: "",
          cognitiveLevel: null,
        });

        if (practiceAbortRef.current) {
          practiceAbortRef.current.abort();
        }
        practiceController = new AbortController();
        practiceAbortRef.current = practiceController;
        inFlightPracticeKeyRef.current = reqKey;
        seq = ++practiceReqSeqRef.current;
        setLoading(true);
      }

      (async () => {
        const [probRes, dashRes, bpList, frontierRes] = await Promise.all([
          shouldAutoFetchLesson && practiceController
            ? requestProblemBundle({
                learnerId,
                seed: 1,
                signal: practiceController.signal,
              })
            : Promise.resolve(null),
          requestDashboardData(learnerId, metaAbort.signal),
          requestBlueprintsCatalog(metaAbort.signal),
          fetchCurriculumFrontier({ learnerId, signal: metaAbort.signal }),
        ]);

        if (!cancelled && !metaAbort.signal.aborted) {
          if (bpList.length > 0) setBlueprints(bpList);
          if (frontierRes) setFrontierByNode(frontierRes.by_node);
          applyDashboardPayload(dashRes, learnerId);
          setDashboardLoading(false);
        }

        if (
          !shouldAutoFetchLesson ||
          !practiceController ||
          !probRes ||
          cancelled ||
          practiceController.signal.aborted ||
          probRes.aborted ||
          seq !== practiceReqSeqRef.current
        ) {
          return;
        }
        if (practiceAbortRef.current === practiceController) {
          practiceAbortRef.current = null;
          inFlightPracticeKeyRef.current = null;
        }
        if (probRes.bundle) {
          setSelectedNodeId(probRes.bundle.node_id);
          setSelectedKp(probRes.bundle.cognitive_level);
        }
        setBundle(probRes.bundle);
        setError(probRes.error);
        setLoading(false);
      })();
    }, 0);

    initialLoadTimerRef.current = timerId;

    return () => {
      cancelled = true;
      clearTimeout(timerId);
      if (initialLoadTimerRef.current === timerId) {
        initialLoadTimerRef.current = null;
      }
      metaAbort.abort();
      if (practiceAbortRef.current) {
        practiceAbortRef.current.abort();
        practiceAbortRef.current = null;
      }
      inFlightPracticeKeyRef.current = null;
      if (dashboardAbortRef.current) {
        dashboardAbortRef.current.abort();
        dashboardAbortRef.current = null;
      }
    };
  }, [canFetchAppData, learnerId, initialView, applyDashboardPayload]);

  const blueprintById = useMemo(() => {
    const map: Record<string, CompiledBlueprintSummary> = {};
    for (const bp of blueprints) {
      map[bp.node_id] = bp;
    }
    return map;
  }, [blueprints]);

  const groupedBlueprints = useMemo(
    () => groupBlueprintsByTopic(blueprints),
    [blueprints]
  );

  const getMasteryTargetForNode = useCallback(
    (nodeId: string, kp?: number): number => {
      const bp = blueprintById[nodeId];
      if (bp?.mastery_streak_required && bp.mastery_streak_required > 0) {
        return bp.mastery_streak_required;
      }
      if (kp !== undefined) {
        const dashTarget =
          dashboardData?.kp_targets_by_node?.[nodeId]?.[String(kp)];
        if (dashTarget && dashTarget > 0) return dashTarget;
      }
      return DEFAULT_KP_MASTERY_TARGET;
    },
    [blueprintById, dashboardData]
  );

  const activeNodeId = bundle?.node_id || selectedNodeId;
  const activeKpValue = bundle?.cognitive_level || selectedKp;
  const activeBlueprint = blueprintById[activeNodeId];
  const activeMasteryTarget =
    bundle?.mastery_streak_required && bundle.mastery_streak_required > 0
      ? bundle.mastery_streak_required
      : getMasteryTargetForNode(activeNodeId, activeKpValue);

  const kpPassesByKp: Record<number, number> = useMemo(
    () => ({
      1: Math.min(
        activeMasteryTarget,
        kpMasteryProgress[`${learnerId}__${activeNodeId}__kp_1`] || 0
      ),
      2: Math.min(
        activeMasteryTarget,
        kpMasteryProgress[`${learnerId}__${activeNodeId}__kp_2`] || 0
      ),
      3: Math.min(
        activeMasteryTarget,
        kpMasteryProgress[`${learnerId}__${activeNodeId}__kp_3`] || 0
      ),
      4: Math.min(
        activeMasteryTarget,
        kpMasteryProgress[`${learnerId}__${activeNodeId}__kp_4`] || 0
      ),
    }),
    [activeMasteryTarget, kpMasteryProgress, learnerId, activeNodeId]
  );

  const currentKpPasses = kpPassesByKp[activeKpValue] || 0;

  const firstIncompleteKp =
    [1, 2, 3, 4].find((kp) => kpPassesByKp[kp] < activeMasteryTarget) ?? 4;
  const highestUnlockedKp = Math.max(
    firstIncompleteKp,
    highestKpByNode[`${learnerId}__${activeNodeId}`] || 1,
    reviewReturnKp ?? 1,
    activeKpValue
  );

  // Compute local percentage per node using each node's mastery_streak_required (4 * target)
  // merged with backend dashboard mastery status (so seeded-UUID mastery persists cleanly).
  const localProgressByNode = useMemo(() => {
    const out: Record<string, number> = {};
    const dashByNode: Record<
      string,
      { status: string; progress_pct: number }
    > = {};
    for (const lesson of dashboardData?.lessons || []) {
      dashByNode[lesson.node_id] = {
        status: lesson.status,
        progress_pct: lesson.progress_pct,
      };
    }
    const nodeIds = Array.from(
      new Set([
        ...INSPECTOR_NODES.map((n) => n.id),
        ...blueprints.map((b) => b.node_id),
        ...(dashboardData?.lessons.map((l) => l.node_id) ?? []),
        activeNodeId,
      ])
    );
    for (const nid of nodeIds) {
      const target = getMasteryTargetForNode(nid);
      const totalTarget = 4 * target;
      let nodePasses = 0;
      for (const kp of [1, 2, 3, 4]) {
        const k = `${learnerId}__${nid}__kp_${kp}`;
        nodePasses += Math.min(target, kpMasteryProgress[k] || 0);
      }
      const localPct =
        nodePasses > 0
          ? Math.min(100, Math.round((nodePasses / totalTarget) * 100))
          : 0;
      const dash = dashByNode[nid];
      const dashPct =
        dash?.status === "MASTERED" ? 100 : dash?.progress_pct || 0;
      const effectivePct = Math.max(localPct, dashPct);
      if (effectivePct > 0) {
        out[nid] = effectivePct;
      }
    }
    return out;
  }, [
    learnerId,
    kpMasteryProgress,
    blueprints,
    dashboardData,
    activeNodeId,
    getMasteryTargetForNode,
  ]);

  const fetchDashboard = useCallback(
    async (overrideLearner?: string) => {
      const useLearner = overrideLearner ?? learnerId;
      if (dashboardAbortRef.current) {
        dashboardAbortRef.current.abort();
      }
      const controller = new AbortController();
      dashboardAbortRef.current = controller;
      const seq = ++dashboardReqSeqRef.current;

      const [dData, frontierRes] = await Promise.all([
        requestDashboardData(useLearner, controller.signal),
        fetchCurriculumFrontier({
          learnerId: useLearner,
          signal: controller.signal,
        }),
      ]);
      if (controller.signal.aborted || seq !== dashboardReqSeqRef.current) {
        return;
      }
      if (dashboardAbortRef.current === controller) {
        dashboardAbortRef.current = null;
      }
      if (frontierRes) {
        setFrontierByNode(frontierRes.by_node);
      }
      applyDashboardPayload(dData, useLearner);
    },
    [learnerId, applyDashboardPayload]
  );

  const fetchProblem = useCallback(
    async (
      overrideNode?: string,
      overrideKp?: number,
      overrideSeed?: number,
      overrideLearner?: string,
      explicitTarget: boolean = false,
      overrideSubVariant?: string | null
    ) => {
      const useNode = (overrideNode ?? selectedNodeId).trim();
      const useKp = overrideKp ?? selectedKp;
      const useSeed = overrideSeed ?? seedInput;
      const useLearner = overrideLearner ?? learnerId;
      const useSubVariant = overrideSubVariant?.trim() || null;

      const sendTarget = explicitTarget && Boolean(useNode);
      const reqKey = JSON.stringify({
        learnerId: useLearner,
        seed: useSeed,
        nodeId: sendTarget ? useNode : "",
        cognitiveLevel: sendTarget ? useKp : null,
        subVariant: sendTarget ? useSubVariant : null,
      });

      // Strict in-flight lock: never fire duplicate concurrent requests for the same target.
      if (
        inFlightPracticeKeyRef.current === reqKey &&
        practiceAbortRef.current &&
        !practiceAbortRef.current.signal.aborted
      ) {
        return;
      }

      // Cancel any pending initial load or earlier node's in-flight request.
      if (initialLoadTimerRef.current !== null) {
        clearTimeout(initialLoadTimerRef.current);
        initialLoadTimerRef.current = null;
      }
      if (practiceAbortRef.current) {
        practiceAbortRef.current.abort();
      }

      const controller = new AbortController();
      practiceAbortRef.current = controller;
      inFlightPracticeKeyRef.current = reqKey;
      const seq = ++practiceReqSeqRef.current;

      setLoading(true);
      setError(null);
      setLastRawInput("");
      setLastSubmitResponse(null);
      pendingCorrectKeyRef.current = null;
      pendingResetKeyRef.current = null;

      const res = await requestProblemBundle({
        learnerId: useLearner,
        seed: useSeed,
        nodeId: sendTarget ? useNode : undefined,
        cognitiveLevel: sendTarget ? useKp : undefined,
        subVariant: sendTarget ? useSubVariant : undefined,
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        res.aborted ||
        seq !== practiceReqSeqRef.current
      ) {
        return;
      }

      if (practiceAbortRef.current === controller) {
        practiceAbortRef.current = null;
        inFlightPracticeKeyRef.current = null;
      }
      if (res.bundle) {
        setSelectedNodeId(res.bundle.node_id);
        setSelectedKp(res.bundle.cognitive_level);
      }
      setBundle(res.bundle);
      setError(res.error);
      setLoading(false);
    },
    [selectedNodeId, selectedKp, seedInput, learnerId]
  );

  const handleSubmissionEvaluated = (
    response: PracticeSubmitResponse,
    rawInput: string
  ) => {
    setLastRawInput(rawInput);
    setLastSubmitResponse(response);
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const key = `${learnerId}__${activeNode}__kp_${activeKp}`;
    if (
      response.evaluation_status === "CORRECT" &&
      response.counted_for_mastery &&
      !response.awaiting_self_check &&
      reviewReturnKp === null
    ) {
      pendingCorrectKeyRef.current = key;
      pendingResetKeyRef.current = null;
    } else if (
      response.evaluation_status === "INCORRECT" &&
      !(
        response.retry_fork_active &&
        (response.slip_retry_available || !response.reveal_sketch)
      ) &&
      reviewReturnKp === null
    ) {
      pendingCorrectKeyRef.current = null;
      pendingResetKeyRef.current = key;
      const resetPolicy =
        bundle?.streak_reset_policy ??
        blueprintById[activeNode]?.streak_reset_policy ??
        "hard_reset";
      setKpMasteryProgress((prev) => {
        const cur = prev[key] || 0;
        const target =
          bundle?.mastery_streak_required ?? getMasteryTargetForNode(activeNode, activeKp);
        if (cur >= target) return prev; // already mastered this KP
        const nextStreak =
          resetPolicy === "soft_decrement" ? Math.max(0, cur - 1) : 0;
        return { ...prev, [key]: nextStreak };
      });
    }
    if (typeof response.total_xp === "number" && Number.isFinite(response.total_xp)) {
      setDashboardData((prev) =>
        prev ? { ...prev, total_xp: response.total_xp } : prev
      );
    }
  };

  const handleProblemCompleted = (response: PracticeSubmitResponse) => {
    pendingCorrectKeyRef.current = null;
    pendingResetKeyRef.current = null;
    setLastSubmitResponse(response);
    if (response?.node_mastered) {
      fetchDashboard();
    }
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const targetForNode =
      bundle?.mastery_streak_required && bundle.mastery_streak_required > 0
        ? bundle.mastery_streak_required
        : getMasteryTargetForNode(activeNode, activeKp);
    const key = `${learnerId}__${activeNode}__kp_${activeKp}`;
    const prevPasses = kpMasteryProgress[key] || 0;
    const nextSeed = seedInput + 1;

    const lockSubVariant =
      response.evaluation_status === "INCORRECT"
        ? bundle?.sub_variant ?? null
        : null;

    if (reviewReturnKp !== null) {
      setSeedInput(nextSeed);
      fetchProblem(activeNode, activeKp, nextSeed, learnerId, true, lockSubVariant);
      return;
    }

    if (response.counted_for_mastery) {
      const updatedPasses = prevPasses + 1;
      setKpMasteryProgress((prev) => ({
        ...prev,
        [key]: updatedPasses,
      }));

      if (updatedPasses >= targetForNode && activeKp < 4) {
        const nextKp = activeKp + 1;
        setHighestKpByNode((prev) => ({
          ...prev,
          [`${learnerId}__${activeNode}`]: Math.max(
            prev[`${learnerId}__${activeNode}`] || 1,
            nextKp
          ),
        }));
        setSelectedKp(nextKp);
        setSeedInput(nextSeed);
        fetchProblem(activeNode, nextKp, nextSeed, learnerId, true);
        return;
      }

      if (
        updatedPasses >= targetForNode &&
        activeKp === 4 &&
        !effectiveInspectorMode
      ) {
        const incompleteEarlierKp = [1, 2, 3].find(
          (kp) =>
            (kpMasteryProgress[`${learnerId}__${activeNode}__kp_${kp}`] || 0) <
            targetForNode
        );
        if (incompleteEarlierKp !== undefined) {
          setSelectedKp(incompleteEarlierKp);
          setSeedInput(nextSeed);
          fetchProblem(activeNode, incompleteEarlierKp, nextSeed, learnerId, true);
          return;
        }
      }

      if (effectiveInspectorMode) {
        setSeedInput(nextSeed);
        fetchProblem(activeNode, activeKp, nextSeed, learnerId, true);
        return;
      }
    }

    if (response.next_problem && response.next_problem.node_id) {
      cancelPendingPracticeFetch();
      setBundle(response.next_problem);
      setSelectedNodeId(response.next_problem.node_id);
      setSelectedKp(response.next_problem.cognitive_level);
      setLoading(false);
      setError(null);
      return;
    }

    if (
      !effectiveInspectorMode &&
      (bundle?.is_spaced_repetition_review || bundle?.task_type === "REVIEW")
    ) {
      setSeedInput(nextSeed);
      fetchProblem("", undefined, nextSeed, learnerId, false);
      return;
    }

    setSeedInput(nextSeed);
    fetchProblem(activeNode, activeKp, nextSeed, learnerId, true, lockSubVariant);
  };

  const handleSketchTwinTransition = (
    nextProblem: GeneratedProblemBundle | null,
    recommendedSubVariant: string | null
  ) => {
    pendingCorrectKeyRef.current = null;
    pendingResetKeyRef.current = null;
    if (nextProblem && nextProblem.node_id) {
      cancelPendingPracticeFetch();
      setBundle(nextProblem);
      setSelectedNodeId(nextProblem.node_id);
      setSelectedKp(nextProblem.cognitive_level);
      setLastRawInput("");
      setLastSubmitResponse(null);
      setLoading(false);
      setError(null);
      return;
    }
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const nextSeed = seedInput + 1;
    setSeedInput(nextSeed);
    fetchProblem(
      activeNode,
      activeKp,
      nextSeed,
      learnerId,
      true,
      recommendedSubVariant ?? bundle?.sub_variant ?? null
    );
  };

  const handleSelectKpForReview = (targetKp: number) => {
    const activeNode = bundle?.node_id || selectedNodeId;
    if (reviewReturnKp !== null && targetKp === reviewReturnKp) {
      setReviewReturnKp(null);
      setSelectedKp(targetKp);
      fetchProblem(activeNode, targetKp, seedInput, learnerId, true);
      return;
    }
    const returnTo = reviewReturnKp ?? highestUnlockedKp;
    setHighestKpByNode((prev) => ({
      ...prev,
      [`${learnerId}__${activeNode}`]: Math.max(
        prev[`${learnerId}__${activeNode}`] || 1,
        returnTo
      ),
    }));
    setReviewReturnKp(targetKp === returnTo ? null : returnTo);
    setSelectedKp(targetKp);
    fetchProblem(activeNode, targetKp, seedInput, learnerId, true);
  };

  const handleExitReviewMode = () => {
    const activeNode = bundle?.node_id || selectedNodeId;
    const target = reviewReturnKp ?? highestUnlockedKp;
    setReviewReturnKp(null);
    setSelectedKp(target);
    fetchProblem(activeNode, target, seedInput, learnerId, true);
  };

  const handleCompleteLesson = (response: PracticeSubmitResponse) => {
    pendingCorrectKeyRef.current = null;
    pendingResetKeyRef.current = null;
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const targetForNode =
      bundle?.mastery_streak_required && bundle.mastery_streak_required > 0
        ? bundle.mastery_streak_required
        : getMasteryTargetForNode(activeNode, activeKp);
    const key = `${learnerId}__${activeNode}__kp_${activeKp}`;
    if (response.counted_for_mastery) {
      setKpMasteryProgress((prev) => ({
        ...prev,
        [key]: Math.max(targetForNode, (prev[key] || 0) + 1),
      }));
    }
    setHighestKpByNode((prev) => ({
      ...prev,
      [`${learnerId}__${activeNode}`]: 4,
    }));
    fetchDashboard();
  };

  const handleKeepPracticing = () => {
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const nextSeed = seedInput + 1;
    setSeedInput(nextSeed);
    fetchProblem(activeNode, activeKp, nextSeed, learnerId, true);
  };

  const handleInspectorSkipQuestion = () => {
    const activeNode = bundle?.node_id || selectedNodeId;
    const activeKp = bundle?.cognitive_level || selectedKp;
    const nextSeed = seedInput + 1;
    setSeedInput(nextSeed);
    fetchProblem(activeNode, activeKp, nextSeed, learnerId, true);
  };

  const handleInspectorJumpToStage = (targetKp: number) => {
    const activeNode = bundle?.node_id || selectedNodeId;
    setReviewReturnKp(null);
    setSelectedNodeId(activeNode);
    setSelectedKp(targetKp);
    setHighestKpByNode((prev) => ({
      ...prev,
      [`${learnerId}__${activeNode}`]: Math.max(
        prev[`${learnerId}__${activeNode}`] || 1,
        targetKp
      ),
    }));
    fetchProblem(activeNode, targetKp, seedInput, learnerId, true);
  };

  const handleInspectorInstantMasterNode = async () => {
    pendingCorrectKeyRef.current = null;
    pendingResetKeyRef.current = null;
    const activeNode = bundle?.node_id || selectedNodeId;
    const targetForNode =
      bundle?.mastery_streak_required && bundle.mastery_streak_required > 0
        ? bundle.mastery_streak_required
        : getMasteryTargetForNode(activeNode);
    const apiBase = getApiBaseUrl();
    const res = await fetch(`${apiBase}/v1/practice/inspector/master`, {
      method: "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({
        learner_id: learnerId,
        node_id: activeNode,
      }),
    });
    if (handleUnauthorizedResponse(res.status)) {
      throw new Error("Your session has expired. Please sign in again.");
    }
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.detail || `HTTP ${res.status}`);
    }
    setKpMasteryProgress((prev) => {
      const next = { ...prev };
      for (const kp of [1, 2, 3, 4]) {
        next[`${learnerId}__${activeNode}__kp_${kp}`] = targetForNode;
      }
      return next;
    });
    setHighestKpByNode((prev) => ({
      ...prev,
      [`${learnerId}__${activeNode}`]: 4,
    }));
    await fetchDashboard();
  };

  const handleTeacherResetSelf = async () => {
    if (!isAuthenticatedEducator || teacherResetBusy) return;
    setTeacherResetBusy(true);
    setTeacherResetNotice(null);
    try {
      const res = await resetTeacherGodModeSelf();
      pendingCorrectKeyRef.current = null;
      pendingResetKeyRef.current = null;
      setKpMasteryProgress((prev) => {
        const next: Record<string, number> = {};
        const prefix = `${learnerId}__`;
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(prefix)) next[k] = v;
        }
        return next;
      });
      setHighestKpByNode((prev) => {
        const next: Record<string, number> = {};
        const prefix = `${learnerId}__`;
        for (const [k, v] of Object.entries(prev)) {
          if (!k.startsWith(prefix)) next[k] = v;
        }
        return next;
      });
      setReviewReturnKp(null);
      await fetchDashboard(learnerId);
      setTeacherResetNotice(
        res.message || "Your teacher sandbox progress has been reset."
      );
      setTimeout(() => setTeacherResetNotice(null), 4000);
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : "Could not reset teacher sandbox.";
      setTeacherResetNotice(msg);
      throw err;
    } finally {
      setTeacherResetBusy(false);
    }
  };

  const handleAutoRoutePractice = () => {
    setReviewReturnKp(null);
    setActiveView("LESSON");
    fetchProblem("", undefined, seedInput, learnerId, false);
  };

  const handleSignedIn = (user: AuthUser) => {
    cancelPendingPracticeFetch();
    setAuthUser(user);
    setAuthNotice(null);
    setShowOptionalSignIn(false);
    setInspectorMode(false);
    setTeacherGodMode(false);
    setTeacherResetNotice(null);
    setBundle(null);
    setDashboardData(null);
    setDashboardLoading(true);
    setError(null);
    setActiveView(searchParams.get("view") === "lesson" ? "LESSON" : "DASHBOARD");
  };

  const handleSignOut = () => {
    clearAuthSession();
    cancelPendingPracticeFetch();
    if (dashboardAbortRef.current) {
      dashboardAbortRef.current.abort();
      dashboardAbortRef.current = null;
    }
    setAuthUser(null);
    setInspectorMode(false);
    setTeacherGodMode(false);
    setTeacherResetNotice(null);
    setBundle(null);
    setDashboardData(null);
    setReviewReturnKp(null);
    setAuthNotice(null);
    setError(null);
    if (!authRequired) {
      setDevLearnerId(initialLearnerId);
    }
  };

  const handleSelectLessonFromDashboard = (
    nodeId: string,
    startKp: number = 1
  ) => {
    setReviewReturnKp(null);
    setSelectedNodeId(nodeId);
    const nodeTarget = getMasteryTargetForNode(nodeId);
    // Start at the first uncompleted KP for this node if available
    let targetKp = startKp;
    for (const kp of [1, 2, 3, 4]) {
      const k = `${learnerId}__${nodeId}__kp_${kp}`;
      if ((kpMasteryProgress[k] || 0) < nodeTarget) {
        targetKp = kp;
        break;
      }
    }
    setSelectedKp(targetKp);
    setActiveView("LESSON");
    fetchProblem(nodeId, targetKp, seedInput, learnerId, true);
  };

  const nextUnlockedLesson = useMemo(
    () =>
      computeNextUnlockedLesson({
        activeNodeId,
        blueprintById,
        blueprints,
        dashboardLessons: dashboardData?.lessons,
        frontierByNode,
        localProgressByNode,
      }),
    [
      activeNodeId,
      blueprintById,
      blueprints,
      dashboardData?.lessons,
      frontierByNode,
      localProgressByNode,
    ]
  );

  const handleCopyBugSnapshot = async () => {
    const snapshot = {
      timestamp: new Date().toISOString(),
      learner_id: learnerId,
      node_id: bundle?.node_id || selectedNodeId,
      cognitive_level: bundle?.cognitive_level || selectedKp,
      seed: seedInput,
      prompt_sa_latex: bundle?.prompt_sa_latex,
      worked_example: bundle?.worked_example
        ? {
            example_prompt_sa_latex:
              bundle.worked_example.example_prompt_sa_latex,
            modelled_steps: bundle.worked_example.modelled_steps,
            faded_step_prompt_latex:
              bundle.worked_example.faded_step_prompt_latex,
            faded_step_canonical_answer:
              bundle.worked_example.faded_step_canonical_answer,
          }
        : null,
      last_raw_input: lastRawInput,
      last_submit_response: lastSubmitResponse,
    };

    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      setCopiedSnapshot(true);
      setTimeout(() => setCopiedSnapshot(false), 2000);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = JSON.stringify(snapshot, null, 2);
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
      setCopiedSnapshot(true);
      setTimeout(() => setCopiedSnapshot(false), 2000);
    }
  };

  if (authRequired && !authHydrated) {
    return (
      <div
        className={
          isSlate
            ? "axiom-slate flex flex-1 items-center justify-center bg-slate-950 px-4 py-16 text-sm text-slate-300"
            : "flex flex-1 items-center justify-center bg-[#FAFAFA] px-4 py-16 text-sm text-slate-500"
        }
      >
        Verifying your Harvest Combined School session...
      </div>
    );
  }

  if ((authRequired && !authUser) || showOptionalSignIn) {
    return (
      <GoogleSignInGate
        onSignedIn={handleSignedIn}
        notice={authNotice}
        theme={theme}
        onCancel={!authRequired ? () => setShowOptionalSignIn(false) : undefined}
      />
    );
  }

  return (
    <div
      className={
        isSlate
          ? "axiom-slate flex-1 bg-slate-950 text-slate-100"
          : "flex-1 bg-[#FAFAFA] text-slate-900"
      }
    >
      {/* Slim Single-Row Mobile & Desktop Header (56px / h-14) */}
      <header className="sticky top-0 z-30 h-14 bg-slate-900 text-slate-100 border-b border-slate-800 px-3.5 sm:px-6 text-xs">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-3">
          {/* Left: Axiom Wordmark (+ desktop view switcher) */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => {
                pendingCorrectKeyRef.current = null;
                pendingResetKeyRef.current = null;
                setActiveView("DASHBOARD");
                setHeaderMenuOpen(false);
                fetchDashboard();
              }}
              className="font-extrabold tracking-wide text-indigo-400 text-base hover:text-indigo-300 transition cursor-pointer"
            >
              Axiom
            </button>

            <div className="hidden md:inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700">
              <button
                type="button"
                onClick={() => {
                  pendingCorrectKeyRef.current = null;
                  pendingResetKeyRef.current = null;
                  setActiveView("DASHBOARD");
                  fetchDashboard();
                }}
                className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                  activeView === "DASHBOARD"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Learn Dashboard
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView("LESSON");
                  if (!bundle && !loading) {
                    handleAutoRoutePractice();
                  }
                }}
                className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                  activeView === "LESSON"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                Active Lesson
              </button>
            </div>
          </div>

          {/* Right: Compact Initials + Hamburger Menu Trigger */}
          <div className="relative flex items-center gap-2" ref={headerMenuRef}>
            <button
              type="button"
              aria-label="Open account and settings menu"
              aria-expanded={headerMenuOpen}
              onClick={() => setHeaderMenuOpen((open) => !open)}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-slate-700 bg-slate-800/95 px-3 text-xs font-bold text-slate-100 transition hover:border-indigo-500/70 hover:bg-slate-800 cursor-pointer"
            >
              <span className="tracking-wide">{userInitials}</span>
              <span aria-hidden="true" className="text-sm leading-none">
                ☰
              </span>
            </button>

            {/* Clean Slide-Down / Popover Menu */}
            {headerMenuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-11 z-40 w-64 rounded-2xl border border-slate-700 bg-slate-900 p-3 text-xs text-slate-100 shadow-2xl space-y-3"
              >
                <div className="border-b border-slate-800 pb-2.5">
                  <p className="font-bold text-sm text-white truncate">
                    {userDisplayName}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {isAuthenticatedEducator
                      ? "Harvest Combined School · Teacher"
                      : "Grade 9 Learner"}
                  </p>
                </div>

                {/* Mobile View Navigation */}
                <div className="grid grid-cols-2 gap-1.5 md:hidden">
                  <button
                    type="button"
                    onClick={() => {
                      pendingCorrectKeyRef.current = null;
                      pendingResetKeyRef.current = null;
                      setActiveView("DASHBOARD");
                      setHeaderMenuOpen(false);
                      fetchDashboard();
                    }}
                    className={`rounded-lg px-2.5 py-2 font-semibold transition cursor-pointer ${
                      activeView === "DASHBOARD"
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    Dashboard
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveView("LESSON");
                      setHeaderMenuOpen(false);
                      if (!bundle && !loading) {
                        handleAutoRoutePractice();
                      }
                    }}
                    className={`rounded-lg px-2.5 py-2 font-semibold transition cursor-pointer ${
                      activeView === "LESSON"
                        ? "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:text-white"
                    }`}
                  >
                    Active Lesson
                  </button>
                </div>

                {/* Theme Toggle */}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-300">Theme</span>
                  <div
                    className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700"
                    role="group"
                    aria-label="Workspace theme"
                  >
                    <button
                      type="button"
                      onClick={() => setTheme("light")}
                      className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                        theme === "light"
                          ? "bg-slate-100 text-slate-900"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      Light
                    </button>
                    <button
                      type="button"
                      onClick={() => setTheme("slate")}
                      className={`rounded-md px-2.5 py-1 font-semibold transition cursor-pointer ${
                        theme === "slate"
                          ? "bg-indigo-600 text-white"
                          : "text-slate-300 hover:text-white"
                      }`}
                    >
                      Slate
                    </button>
                  </div>
                </div>

                {/* Teacher-Only Tools */}
                {isAuthenticatedEducator && (
                  <div className="space-y-1.5 border-t border-slate-800 pt-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Teacher Tools
                    </p>
                    <Link
                      href="/teacher"
                      onClick={() => setHeaderMenuOpen(false)}
                      className="block w-full rounded-lg border border-emerald-500/50 bg-emerald-950/60 px-3 py-2 text-center font-semibold text-emerald-200 transition hover:bg-emerald-900/70 hover:text-white"
                    >
                      Teacher Dashboard
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setTeacherGodMode((prev) => !prev);
                        setHeaderMenuOpen(false);
                      }}
                      className={`w-full rounded-lg px-3 py-2 font-semibold transition cursor-pointer ${
                        effectiveTeacherGodMode
                          ? "bg-amber-600 text-white"
                          : "bg-slate-800 border border-slate-700 text-slate-200 hover:border-amber-500/60"
                      }`}
                    >
                      {effectiveTeacherGodMode
                        ? "Teacher God Mode: On"
                        : "Teacher God Mode: Off"}
                    </button>
                  </div>
                )}

                {/* Dev Inspector Tools */}
                {canUseInspector && !isAuthenticatedEducator && (
                  <div className="space-y-2 border-t border-slate-800 pt-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setInspectorMode((prev) => !prev);
                        setHeaderMenuOpen(false);
                      }}
                      className={`w-full rounded-lg px-3 py-1.5 font-semibold transition cursor-pointer ${
                        effectiveInspectorMode
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-800 text-slate-300 hover:text-white"
                      }`}
                    >
                      {effectiveInspectorMode
                        ? "Inspector: On"
                        : "Inspector: Off"}
                    </button>

                    {!authUser && (
                      <label className="block space-y-1">
                        <span className="text-[11px] text-slate-400">
                          Sandbox Profile
                        </span>
                        <select
                          value={learnerId}
                          onChange={(e) => {
                            const nextLearner = e.target.value;
                            setDevLearnerId(nextLearner);
                            setReviewReturnKp(null);
                            setHeaderMenuOpen(false);
                            if (activeView === "LESSON") {
                              fetchProblem(
                                selectedNodeId,
                                selectedKp,
                                seedInput,
                                nextLearner,
                                effectiveInspectorMode
                              );
                            }
                            fetchDashboard(nextLearner);
                          }}
                          className="w-full rounded-lg bg-slate-800 border border-slate-700 px-2 py-1.5 text-xs text-white focus:border-indigo-500 focus:outline-hidden"
                        >
                          {LEARNER_PROFILES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                )}

                {/* Sign Out / Sign In */}
                <div className="border-t border-slate-800 pt-2.5">
                  {authUser ? (
                    <button
                      type="button"
                      onClick={() => {
                        setHeaderMenuOpen(false);
                        handleSignOut();
                      }}
                      className="w-full rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-3 py-2 font-semibold text-slate-200 transition cursor-pointer"
                    >
                      Sign Out
                    </button>
                  ) : (
                    !authRequired &&
                    Boolean(googleClientId) && (
                      <button
                        type="button"
                        onClick={() => {
                          setHeaderMenuOpen(false);
                          setShowOptionalSignIn(true);
                        }}
                        className="w-full rounded-lg border border-indigo-500/60 bg-indigo-950/70 px-3 py-2 font-semibold text-indigo-200 transition hover:bg-indigo-900/80 cursor-pointer"
                      >
                        Sign In
                      </button>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Thin Single-Line Teacher Preview Banner (Teachers Only) */}
      {isAuthenticatedEducator && (
        <div
          data-testid="teacher-preview-banner"
          className="border-b border-indigo-900/60 bg-indigo-950/90 text-indigo-100 px-3.5 sm:px-6 py-1.5 text-xs"
        >
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 overflow-x-auto whitespace-nowrap">
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-semibold">Teacher Preview</span>
              <span className="text-indigo-400">·</span>
              <button
                type="button"
                onClick={() => setTeacherGodMode((prev) => !prev)}
                className={`rounded px-2 py-0.5 text-[11px] font-bold transition cursor-pointer ${
                  effectiveTeacherGodMode
                    ? "bg-amber-600 text-white"
                    : "bg-indigo-900/90 text-indigo-200 hover:bg-indigo-800"
                }`}
              >
                God Mode: {effectiveTeacherGodMode ? "On" : "Off"}
              </button>
            </div>
            <Link
              href="/teacher"
              className="shrink-0 font-semibold text-indigo-200 hover:text-white underline underline-offset-2"
            >
              &larr; Back to Teacher Dashboard
            </Link>
          </div>
        </div>
      )}

      {/* Teacher God Mode / Inspector Node Controls Bar (Only When Active) */}
      {(effectiveInspectorMode || teacherResetNotice) && (
        <div className="bg-slate-900/95 text-slate-100 border-b border-slate-800 px-3.5 sm:px-6 py-2 text-xs">
          <div className="max-w-7xl mx-auto space-y-1.5">
            {effectiveInspectorMode && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setReviewReturnKp(null);
                  setActiveView("LESSON");
                  fetchProblem(
                    selectedNodeId,
                    selectedKp,
                    seedInput,
                    learnerId,
                    true
                  );
                }}
                className="flex flex-wrap items-center gap-2"
              >
                <label className="flex items-center gap-1">
                  <span className="text-slate-400">Node:</span>
                  <select
                    value={selectedNodeId}
                    onChange={(e) => {
                      const nextNode = e.target.value;
                      setReviewReturnKp(null);
                      setSelectedNodeId(nextNode);
                      setSelectedKp(1);
                      setActiveView("LESSON");
                      fetchProblem(nextNode, 1, seedInput, learnerId, true);
                    }}
                    className="max-w-[260px] rounded bg-slate-800 border border-slate-700 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-hidden"
                  >
                    {groupedBlueprints.map((group) => (
                      <optgroup
                        key={group.topic}
                        label={`Gr 9 — ${group.topic} (${group.nodes.length})`}
                      >
                        {group.nodes.map((bp) => (
                          <option key={bp.node_id} value={bp.node_id}>
                            {bp.node_id} ({resolveBlueprintTitle(bp)})
                          </option>
                        ))}
                      </optgroup>
                    ))}
                    <optgroup label="Legacy Exponents Spine (11)">
                      {INSPECTOR_NODES.map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>

                <label className="flex items-center gap-1">
                  <span className="text-slate-400">KP:</span>
                  <select
                    value={selectedKp}
                    onChange={(e) => {
                      const nextKp = Number(e.target.value);
                      setReviewReturnKp(null);
                      setSelectedKp(nextKp);
                      setActiveView("LESSON");
                      fetchProblem(
                        selectedNodeId,
                        nextKp,
                        seedInput,
                        learnerId,
                        true
                      );
                    }}
                    className="rounded bg-slate-800 border border-slate-700 px-2 py-1 text-xs text-white focus:border-indigo-500 focus:outline-hidden"
                  >
                    <option value={1}>KP 1 (Foundational / Numerical)</option>
                    <option value={2}>KP 2 (Symbolic / Algebraic)</option>
                    <option value={3}>KP 3 (Signed Coefficients / Scope)</option>
                    <option value={4}>KP 4 (Multi-Step Synthesis)</option>
                  </select>
                </label>

                <label className="flex items-center gap-1">
                  <span className="text-slate-400">Seed:</span>
                  <input
                    type="number"
                    value={seedInput}
                    onChange={(e) => setSeedInput(Number(e.target.value) || 1)}
                    className="w-14 rounded bg-slate-800 border border-slate-700 px-2 py-1 text-xs font-mono text-white focus:border-indigo-500 focus:outline-hidden"
                  />
                </label>

                <button
                  type="submit"
                  className="rounded bg-emerald-600 hover:bg-emerald-500 px-2.5 py-1 font-semibold text-white transition cursor-pointer"
                >
                  Load Problem
                </button>

                {effectiveTeacherGodMode && (
                  <button
                    type="button"
                    disabled={teacherResetBusy}
                    onClick={() => {
                      if (
                        window.confirm(
                          "Reset only your own teacher sandbox progress? Learner records are never affected."
                        )
                      ) {
                        handleTeacherResetSelf().catch(() => {});
                      }
                    }}
                    className="rounded bg-rose-700/90 hover:bg-rose-600 border border-rose-500/60 px-2.5 py-1 font-semibold text-white transition cursor-pointer disabled:opacity-50"
                  >
                    {teacherResetBusy ? "Resetting..." : "Reset My Sandbox"}
                  </button>
                )}

                {canUseInspector && (
                  <button
                    type="button"
                    onClick={handleCopyBugSnapshot}
                    title="Copy current problem state to clipboard for debugging"
                    className="rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 font-medium text-slate-200 transition cursor-pointer"
                  >
                    {copiedSnapshot ? "Copied!" : "Copy Snapshot"}
                  </button>
                )}
              </form>
            )}
            {teacherResetNotice && (
              <div className="rounded-md border border-emerald-700/60 bg-emerald-950/70 px-3 py-1 text-[11px] font-medium text-emerald-200">
                {teacherResetNotice}
              </div>
            )}
          </div>
        </div>
      )}

      {activeView === "DASHBOARD" ? (
        dashboardData ? (
          <LearnerDashboard
            data={dashboardData}
            localProgressByNode={localProgressByNode}
            blueprints={blueprints}
            frontierByNode={frontierByNode}
            onSelectLesson={handleSelectLessonFromDashboard}
            onAutoRoute={handleAutoRoutePractice}
            inspector={effectiveInspectorMode}
            theme={theme}
          />
        ) : dashboardLoading ? (
          <div className="max-w-2xl mx-auto py-20 px-4 text-center text-sm text-slate-400">
            Loading your learning dashboard...
          </div>
        ) : (
          <div
            className={`max-w-xl mx-auto my-12 rounded-2xl border p-6 text-center text-sm space-y-3 ${
              isSlate
                ? "border-slate-700 bg-slate-900 text-slate-200"
                : "border-slate-200 bg-white text-slate-800"
            }`}
          >
            <p className="font-bold">Could Not Load Dashboard</p>
            <p className="text-xs text-slate-400">
              Please check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => {
                setDashboardLoading(true);
                fetchDashboard().finally(() => setDashboardLoading(false));
              }}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )
      ) : loading ? (
        <div className="max-w-2xl mx-auto py-20 px-4 text-center text-sm text-slate-400">
          Generating mathematical problem bundle...
        </div>
      ) : error ? (
        <div
          className={`max-w-xl mx-auto my-12 rounded-2xl border p-6 text-sm space-y-3 ${
            isSlate
              ? "border-red-800 bg-red-950/60 text-red-200"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <p className="font-bold">Backend Connection or Generation Error</p>
          <p className="font-mono text-xs">{error}</p>
          <button
            type="button"
            onClick={() =>
              fetchProblem(
                selectedNodeId,
                selectedKp,
                seedInput,
                learnerId,
                effectiveInspectorMode
              )
            }
            className="rounded-lg bg-red-900 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800 cursor-pointer"
          >
            Retry
          </button>
        </div>
      ) : bundle ? (
        <LessonPlayer
          bundle={bundle}
          learnerId={learnerId}
          kpQuestionsCompleted={currentKpPasses}
          kpQuestionsTarget={activeMasteryTarget}
          kpPassesByKp={kpPassesByKp}
          highestUnlockedKp={highestUnlockedKp}
          reviewReturnKp={reviewReturnKp}
          onSelectKpForReview={handleSelectKpForReview}
          onExitReviewMode={handleExitReviewMode}
          onCompleteLesson={handleCompleteLesson}
          onKeepPracticing={handleKeepPracticing}
          onReturnToDashboard={() => {
            pendingCorrectKeyRef.current = null;
            pendingResetKeyRef.current = null;
            setReviewReturnKp(null);
            setActiveView("DASHBOARD");
            fetchDashboard();
          }}
          onStartNextLesson={(nextNodeId) =>
            handleSelectLessonFromDashboard(nextNodeId, 1)
          }
          nextUnlockedLesson={nextUnlockedLesson}
          totalXp={dashboardData?.total_xp}
          streakDays={dashboardData?.streak_days}
          streakFreezeActive={dashboardData?.streak_freeze_active}
          theme={theme}
          onProblemCompleted={handleProblemCompleted}
          onSketchTwinTransition={handleSketchTwinTransition}
          onSubmissionEvaluated={handleSubmissionEvaluated}
          inspector={effectiveInspectorMode}
          teacherGodMode={effectiveTeacherGodMode}
          seed={seedInput}
          onSkipQuestion={handleInspectorSkipQuestion}
          onJumpToStage={handleInspectorJumpToStage}
          onInstantMasterNode={
            canUseInspector ? handleInspectorInstantMasterNode : undefined
          }
          onTeacherResetSelf={
            effectiveTeacherGodMode ? handleTeacherResetSelf : undefined
          }
          calculatorPolicy={
            bundle.calculator_policy ?? activeBlueprint?.calculator_policy
          }
          streakResetPolicy={
            bundle.streak_reset_policy ?? activeBlueprint?.streak_reset_policy
          }
          hasBlueprintLesson={Boolean(
            activeBlueprint?.has_lesson_markdown || bundle.lesson_markdown
          )}
          teacherUnlocked={Boolean(
            bundle.teacher_unlocked ||
              frontierByNode[bundle.node_id]?.teacher_unlocked ||
              dashboardData?.lessons.find((l) => l.node_id === bundle.node_id)
                ?.teacher_unlocked
          )}
          hasIncompletePrerequisites={Boolean(
            bundle.has_incomplete_prerequisites ||
              frontierByNode[bundle.node_id]?.has_incomplete_prerequisites ||
              dashboardData?.lessons.find((l) => l.node_id === bundle.node_id)
                ?.has_incomplete_prerequisites
          )}
          incompletePrerequisiteIds={
            bundle.incomplete_prerequisite_ids &&
            bundle.incomplete_prerequisite_ids.length > 0
              ? bundle.incomplete_prerequisite_ids
              : frontierByNode[bundle.node_id]?.incomplete_prerequisite_ids ??
                dashboardData?.lessons.find((l) => l.node_id === bundle.node_id)
                  ?.incomplete_prerequisite_ids ??
                []
          }
          topicTitle={
            activeBlueprint?.title ||
            BLUEPRINT_NODE_METADATA[bundle.node_id]?.title ||
            dashboardData?.lessons.find((l) => l.node_id === bundle.node_id)
              ?.topic_title ||
            INSPECTOR_NODES.find((n) => n.id === bundle.node_id)
              ?.label.match(/\((.*)\)\s*$/)?.[1]
          }
        />
      ) : (
        <div
          className={`max-w-xl mx-auto my-12 rounded-2xl border p-8 text-center space-y-3 ${
            isSlate
              ? "border-slate-700 bg-slate-900 text-slate-100"
              : "border-slate-200 bg-white text-slate-900"
          }`}
        >
          <p className="text-base font-semibold">
            All Unlocked Curriculum Nodes Completed
          </p>
          <p className="text-xs text-slate-400">
            {canUseInspector
              ? "Switch to Inspector Mode above to test specific CAPS nodes and KPs."
              : "Select a topic from your dashboard or click Continue Learning to begin."}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setActiveView("DASHBOARD");
                fetchDashboard();
              }}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Return to Dashboard
            </button>
            <button
              type="button"
              onClick={handleAutoRoutePractice}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
            >
              Continue Learning &rarr;
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function AxiomPracticePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FAFAFA] py-20 text-center text-sm text-slate-500">
          Loading Axiom...
        </div>
      }
    >
      <AxiomPracticeContent />
    </Suspense>
  );
}
