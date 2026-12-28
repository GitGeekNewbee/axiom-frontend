"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AUTH_UNAUTHORIZED_EVENT,
  type AuthUser,
  clearAuthSession,
  fetchCurrentAuthUser,
  getStoredAuthUser,
  isAuthRequired,
} from "../../lib/auth";
import {
  fetchCurriculumBlueprints,
  isEducatorUser,
  resetTeacherGodModeSelf,
} from "../../lib/teacherApi";
import type { CompiledBlueprintSummary } from "../../components/LearnerDashboard";
import { useWorkspaceTheme } from "../../components/notebook/theme";
import MorningCheckTab from "../../components/teacher/MorningCheckTab";
import MasteryTab from "../../components/teacher/MasteryTab";
import ActivityIntegrityTab from "../../components/teacher/ActivityIntegrityTab";
import LeaderboardTab from "../../components/teacher/LeaderboardTab";
import PrintStudioTab from "../../components/teacher/PrintStudioTab";
import LearnerDetailDrawer from "../../components/teacher/LearnerDetailDrawer";

type TeacherTabId =
  | "MORNING_CHECK"
  | "MASTERY"
  | "ACTIVITY"
  | "LEADERBOARD"
  | "PRINT_STUDIO";

const TEACHER_TABS: { id: TeacherTabId; label: string }[] = [
  { id: "MORNING_CHECK", label: "Morning Check" },
  { id: "MASTERY", label: "Mastery & Trouble Spots" },
  { id: "ACTIVITY", label: "Activity & Integrity" },
  { id: "LEADERBOARD", label: "Leaderboard" },
  { id: "PRINT_STUDIO", label: "Print Studio & Board Presenter" },
];

const LOCAL_DEV_TEACHER_USER: AuthUser = {
  learner_id: "00000000-0000-4000-8000-000000000000",
  email: "local-teacher@localhost",
  display_name: "Local Teacher",
  role: "teacher",
  enrolled_grade: 9,
};

export default function TeacherDashboardPage() {
  const router = useRouter();
  const authRequired = isAuthRequired();
  const [theme, setTheme] = useWorkspaceTheme();
  const isSlate = theme === "slate";

  const [authUser, setAuthUser] = useState<AuthUser | null>(() =>
    authRequired ? null : LOCAL_DEV_TEACHER_USER
  );
  const [authHydrated, setAuthHydrated] = useState<boolean>(
    () => !authRequired
  );

  const [activeTab, setActiveTab] = useState<TeacherTabId>("MORNING_CHECK");
  const [selectedGrade, setSelectedGrade] = useState<number>(9);
  const [blueprints, setBlueprints] = useState<CompiledBlueprintSummary[]>([]);

  // Cross-tab navigation targets
  const [drawerLearnerId, setDrawerLearnerId] = useState<string | null>(null);
  const [printTarget, setPrintTarget] = useState<{
    nodeId: string;
    kp: number;
  } | null>(null);

  // Teacher God Mode self-reset state
  const [resetBusy, setResetBusy] = useState<boolean>(false);
  const [resetNotice, setResetNotice] = useState<string | null>(null);

  const isEducator = isEducatorUser(authUser);

  // Hydrate & verify authenticated educator session
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await Promise.resolve();
      if (cancelled) return;
      const stored = getStoredAuthUser();
      if (stored && (authRequired || isEducatorUser(stored))) {
        setAuthUser(stored);
      }
      const verified = await fetchCurrentAuthUser();
      if (cancelled) return;
      if (verified && (authRequired || isEducatorUser(verified))) {
        setAuthUser(verified);
      } else if (!authRequired) {
        setAuthUser(LOCAL_DEV_TEACHER_USER);
      } else {
        setAuthUser(null);
      }
      setAuthHydrated(true);
    })();

    return () => {
      cancelled = true;
    };
  }, [authRequired]);

  // Listen for 401 session expiry events
  useEffect(() => {
    const onUnauthorized = () => {
      if (!authRequired) {
        setAuthUser(LOCAL_DEV_TEACHER_USER);
        return;
      }
      setAuthUser(null);
      setDrawerLearnerId(null);
      router.replace("/");
    };
    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => {
      window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    };
  }, [authRequired, router]);

  // Redirect non-educators cleanly to "/" after showing the access-restricted notice
  useEffect(() => {
    if (!authRequired || !authHydrated || isEducator) return;
    const timer = setTimeout(() => {
      router.replace("/");
    }, 2200);
    return () => clearTimeout(timer);
  }, [authRequired, authHydrated, isEducator, router]);

  // Load compiled CAPS blueprints once authenticated as an educator
  useEffect(() => {
    if (!authHydrated || !isEducator) return;
    const controller = new AbortController();
    let cancelled = false;

    fetchCurriculumBlueprints(controller.signal)
      .then((list) => {
        if (!cancelled) setBlueprints(list);
      })
      .catch(() => {
        /* fallback gracefully */
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [authHydrated, isEducator]);

  const handleOpenPrintStudio = useCallback(
    (nodeId: string, kp: number = 1) => {
      setPrintTarget({ nodeId, kp });
      setActiveTab("PRINT_STUDIO");
    },
    []
  );

  const handleTeacherResetSelf = async () => {
    if (!isEducator || resetBusy) return;
    if (
      !window.confirm(
        "Reset only your own teacher sandbox progress? No learner progress will be affected."
      )
    ) {
      return;
    }
    setResetBusy(true);
    setResetNotice(null);
    try {
      const res = await resetTeacherGodModeSelf();
      setResetNotice(
        res.message || "Your teacher sandbox progress has been reset."
      );
      setTimeout(() => setResetNotice(null), 4500);
    } catch (err) {
      setResetNotice(
        err instanceof Error
          ? err.message
          : "Could not reset teacher sandbox progress."
      );
    } finally {
      setResetBusy(false);
    }
  };

  const handleSignOut = () => {
    clearAuthSession();
    setAuthUser(null);
    router.replace("/");
  };

  // Loading / verifying state
  if (!authHydrated) {
    return (
      <div
        className={`flex flex-1 items-center justify-center px-4 py-20 text-sm ${
          isSlate
            ? "axiom-slate bg-slate-950 text-slate-300"
            : "bg-[#FAFAFA] text-slate-500"
        }`}
      >
        Verifying your Harvest Combined School teacher credentials...
      </div>
    );
  }

  // Strict role gate: non-educators see an access-restricted notice and redirect cleanly to "/"
  if (!isEducator) {
    return (
      <div
        className={`flex flex-1 items-center justify-center px-4 py-20 ${
          isSlate
            ? "axiom-slate bg-slate-950 text-slate-100"
            : "bg-[#FAFAFA] text-slate-900"
        }`}
      >
        <div
          role="alert"
          className={`w-full max-w-md rounded-2xl border p-6 sm:p-8 text-center shadow-sm space-y-4 ${
            isSlate
              ? "border-rose-800/80 bg-slate-900 text-slate-100"
              : "border-rose-200 bg-white text-slate-900"
          }`}
        >
          <div
            className={`mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full border text-lg font-bold ${
              isSlate
                ? "border-rose-700 bg-rose-950/70 text-rose-300"
                : "border-rose-200 bg-rose-50 text-rose-700"
            }`}
          >
            !
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold">Access Restricted</h1>
            <p
              className={`text-xs sm:text-sm leading-relaxed ${
                isSlate ? "text-slate-300" : "text-slate-600"
              }`}
            >
              The Axiom Teacher Dashboard is restricted to authenticated
              Harvest Combined School teachers and administrators. Redirecting
              you back to the practice workspace...
            </p>
          </div>
          <div className="pt-1">
            <Link
              href="/"
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              Return to Practice Now
            </Link>
          </div>
        </div>
      </div>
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
      {/* Top Teacher Header (Hidden in A4 Print) */}
      <header className="no-print border-b border-slate-800 bg-slate-900 text-slate-100">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Brand & School Title */}
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold tracking-wide text-indigo-400 text-sm">
                    Axiom
                  </span>
                  <span className="text-slate-600">·</span>
                  <h1 className="text-sm sm:text-base font-bold text-white truncate">
                    Harvest Combined School — Teacher Dashboard
                  </h1>
                </div>
                <p className="text-[11px] text-slate-400">
                  CAPS Mathematics Analytics, Print Studio &amp; Board Presenter
                </p>
              </div>
            </div>

            {/* Right Controls */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="flex items-center gap-1.5">
                <span className="text-slate-400">Grade:</span>
                <select
                  aria-label="Select grade"
                  value={selectedGrade}
                  onChange={(e) => setSelectedGrade(Number(e.target.value))}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-semibold text-white focus:border-indigo-500 focus:outline-hidden"
                >
                  <option value={9}>Grade 9</option>
                </select>
              </label>

              <Link
                href="/"
                className="rounded-lg border border-indigo-500/60 bg-indigo-950/70 px-2.5 py-1 font-semibold text-indigo-200 transition hover:bg-indigo-900/80 hover:text-white"
              >
                &larr; Back to Practice
              </Link>

              <button
                type="button"
                disabled={resetBusy}
                onClick={handleTeacherResetSelf}
                title="Reset only your own teacher sandbox progress for testing"
                className="rounded-lg border border-rose-500/60 bg-rose-950/70 px-2.5 py-1 font-semibold text-rose-200 transition hover:bg-rose-900/80 hover:text-white cursor-pointer disabled:opacity-50"
              >
                {resetBusy ? "Resetting..." : "Reset My Sandbox"}
              </button>

              <div
                className="inline-flex rounded-lg bg-slate-800 p-0.5 border border-slate-700"
                role="group"
                aria-label="Workspace theme"
              >
                <button
                  type="button"
                  onClick={() => setTheme("light")}
                  className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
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
                  className={`rounded-md px-2 py-0.5 font-semibold transition cursor-pointer ${
                    theme === "slate"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  Slate
                </button>
              </div>

              {authUser && (
                <div className="inline-flex items-center gap-2 rounded-full border border-slate-700 bg-slate-800/90 px-2.5 py-1">
                  <span className="max-w-[140px] truncate font-semibold text-slate-100">
                    {authUser.display_name}
                  </span>
                  {authUser.learner_id !==
                    LOCAL_DEV_TEACHER_USER.learner_id && (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="rounded-full bg-slate-700 px-2 py-0.5 text-[11px] font-semibold text-slate-200 transition hover:bg-slate-600 hover:text-white cursor-pointer"
                    >
                      Sign Out
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {resetNotice && (
            <div className="rounded-lg border border-emerald-700/70 bg-emerald-950/70 px-3 py-1.5 text-xs font-medium text-emerald-200">
              {resetNotice}
            </div>
          )}

          {/* 5-Tab Navigation */}
          <nav
            aria-label="Teacher dashboard sections"
            className="flex flex-wrap items-center gap-1.5 pt-1"
            role="tablist"
          >
            {TEACHER_TABS.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={`rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition cursor-pointer ${
                    isActive
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : "bg-slate-800/75 text-slate-300 hover:bg-slate-800 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-5">
        {activeTab === "MORNING_CHECK" && (
          <MorningCheckTab
            grade={selectedGrade}
            theme={theme}
            onOpenLearner={(id) => setDrawerLearnerId(id)}
            onOpenPrintStudio={handleOpenPrintStudio}
          />
        )}

        {activeTab === "MASTERY" && (
          <MasteryTab
            grade={selectedGrade}
            theme={theme}
            blueprints={blueprints}
            onOpenLearner={(id) => setDrawerLearnerId(id)}
            onOpenPrintStudio={handleOpenPrintStudio}
          />
        )}

        {activeTab === "ACTIVITY" && (
          <ActivityIntegrityTab
            grade={selectedGrade}
            theme={theme}
            onOpenLearner={(id) => setDrawerLearnerId(id)}
          />
        )}

        {activeTab === "LEADERBOARD" && (
          <LeaderboardTab
            grade={selectedGrade}
            theme={theme}
            onOpenLearner={(id) => setDrawerLearnerId(id)}
          />
        )}

        {activeTab === "PRINT_STUDIO" && (
          <PrintStudioTab
            blueprints={blueprints}
            initialNodeId={printTarget?.nodeId}
            initialKp={printTarget?.kp ?? 1}
            theme={theme}
          />
        )}
      </main>

      {/* Slide-Over Learner Detail Drawer */}
      <LearnerDetailDrawer
        learnerId={drawerLearnerId}
        theme={theme}
        onClose={() => setDrawerLearnerId(null)}
      />
    </div>
  );
}
