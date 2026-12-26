"use client";

import React, { useEffect, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  fetchTeacherLeaderboard,
  formatSaNumber,
  formatSaPercent,
  type LeaderboardSortBy,
  type LeaderboardWindow,
  type TeacherLeaderboardResponse,
} from "../../lib/teacherApi";
import {
  LEADERBOARD_WINDOW_HELPER_COPY,
  LEADERBOARD_WINDOW_LABELS,
} from "../../lib/capsStrand";

interface LeaderboardTabProps {
  grade: number;
  theme: WorkspaceTheme;
  onOpenLearner: (learnerId: string) => void;
}

const WINDOW_OPTIONS: LeaderboardWindow[] = ["weekly", "term", "year"];

const METRIC_OPTIONS: { value: LeaderboardSortBy; label: string }[] = [
  { value: "mastered_nodes", label: "Mastered Nodes" },
  { value: "socratic_recoveries", label: "Socratic Recoveries" },
  { value: "daily_streak", label: "Daily Streak" },
  { value: "xp", label: "XP" },
];

export const LeaderboardTab: React.FC<LeaderboardTabProps> = ({
  grade,
  theme,
  onOpenLearner,
}) => {
  const isSlate = theme === "slate";
  const [windowScope, setWindowScope] = useState<LeaderboardWindow>("weekly");
  const [sortBy, setSortBy] = useState<LeaderboardSortBy>("xp");
  const [data, setData] = useState<TeacherLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const handleSelectWindow = (nextWindow: LeaderboardWindow) => {
    setWindowScope(nextWindow);
    setSortBy(nextWindow === "weekly" ? "xp" : "mastered_nodes");
  };

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTeacherLeaderboard({
          window: windowScope,
          sort_by: sortBy,
          grade,
          signal: controller.signal,
        });
        if (!cancelled) {
          setData(res);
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
            : "Could not load class leaderboard."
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
  }, [windowScope, sortBy, grade, refreshTick]);

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";
  const windowLabel = LEADERBOARD_WINDOW_LABELS[windowScope];

  return (
    <div className="space-y-5">
      {/* Controls Bar */}
      <div
        className={`rounded-2xl border p-4 shadow-2xs space-y-3 ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {/* Weekly / Term / Year Toggle */}
            <div
              className={`inline-flex rounded-xl border p-0.5 ${
                isSlate
                  ? "border-slate-700 bg-slate-800"
                  : "border-slate-200 bg-slate-100"
              }`}
              role="group"
              aria-label="Leaderboard timeframe"
            >
              {WINDOW_OPTIONS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => handleSelectWindow(val)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    windowScope === val
                      ? "bg-indigo-600 text-white shadow-2xs"
                      : isSlate
                      ? "text-slate-300 hover:text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {LEADERBOARD_WINDOW_LABELS[val]}
                </button>
              ))}
            </div>

            {/* Metric Selector */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-xs font-semibold ${mutedText}`}>
                Rank by:
              </span>
              {METRIC_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setSortBy(opt.value)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                    sortBy === opt.value
                      ? "border-indigo-500 bg-indigo-600 text-white"
                      : isSlate
                      ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                      : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
              isSlate
                ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-400"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Refresh
          </button>
        </div>

        {/* Pedagogical Helper Copy directly beneath window selector */}
        <p
          data-testid="leaderboard-window-helper"
          className={`text-xs leading-relaxed ${mutedText}`}
        >
          {LEADERBOARD_WINDOW_HELPER_COPY[windowScope]}
        </p>
      </div>

      {/* Teacher Roster View Notice */}
      <div
        className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-2.5 text-xs ${
          isSlate
            ? "border-indigo-800/70 bg-indigo-950/35 text-indigo-200"
            : "border-indigo-200 bg-indigo-50/70 text-indigo-900"
        }`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-bold text-white">
            Teacher Roster View
          </span>
          <span>
            Full Grade {grade} class roster for internal teacher review only.
            Learners only see an opt-in Top 5 summary plus their own private
            standing.
          </span>
        </div>
      </div>

      {loading ? (
        <div
          className={`rounded-2xl border p-10 text-center text-sm ${cardSurface} ${mutedText}`}
        >
          Loading {windowLabel} Teacher Roster View...
        </div>
      ) : error ? (
        <div
          className={`rounded-2xl border p-6 text-sm space-y-2 ${
            isSlate
              ? "border-rose-800 bg-rose-950/50 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="font-bold">Could not load Teacher Roster View</p>
          <p className="text-xs">{error}</p>
          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : (
        <section
          aria-label="Teacher Roster View Leaderboard"
          className={`rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3 ${cardSurface}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold">
                Teacher Roster View — {windowLabel} Standings
              </h2>
              <p className={`text-xs ${mutedText}`}>
                Sorted by{" "}
                {METRIC_OPTIONS.find((m) => m.value === sortBy)?.label ??
                  "Mastered Nodes"}
                . Select any learner to open their full progress drawer.
              </p>
            </div>
            <span className={`text-xs font-semibold ${mutedText}`}>
              {formatSaNumber(data?.entries.length ?? 0)} learners
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs sm:text-sm tabular-nums">
              <thead>
                <tr
                  className={`border-b text-left ${
                    isSlate
                      ? "border-slate-700 text-slate-300"
                      : "border-slate-200 text-slate-600"
                  }`}
                >
                  <th className="py-2 pr-3 font-semibold w-14">Rank</th>
                  <th className="py-2 px-2 font-semibold">Learner</th>
                  <th
                    className={`py-2 px-2 text-right font-semibold ${
                      sortBy === "mastered_nodes"
                        ? "text-indigo-600 dark:text-indigo-400"
                        : ""
                    }`}
                  >
                    Mastered Nodes
                  </th>
                  <th
                    className={`py-2 px-2 text-right font-semibold ${
                      sortBy === "socratic_recoveries"
                        ? "text-indigo-600 dark:text-indigo-400"
                        : ""
                    }`}
                  >
                    Socratic Recoveries
                  </th>
                  <th
                    className={`py-2 px-2 text-right font-semibold ${
                      sortBy === "daily_streak"
                        ? "text-indigo-600 dark:text-indigo-400"
                        : ""
                    }`}
                  >
                    Daily Streak
                  </th>
                  <th
                    className={`py-2 px-2 text-right font-semibold ${
                      sortBy === "xp"
                        ? "text-indigo-600 dark:text-indigo-400"
                        : ""
                    }`}
                  >
                    XP
                  </th>
                  <th className="py-2 pl-2 text-right font-semibold">
                    Accuracy
                  </th>
                </tr>
              </thead>
              <tbody
                className={`divide-y ${
                  isSlate ? "divide-slate-800" : "divide-slate-100"
                }`}
              >
                {!data || data.entries.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className={`py-8 text-center text-xs ${mutedText}`}
                    >
                      No leaderboard entries recorded for this window yet.
                    </td>
                  </tr>
                ) : (
                  data.entries.map((entry) => {
                    const accDisplay =
                      entry.accuracy_sa ||
                      (entry.accuracy_pct !== null &&
                      entry.accuracy_pct !== undefined
                        ? formatSaPercent(entry.accuracy_pct, 0)
                        : entry.accuracy !== null &&
                          entry.accuracy !== undefined
                        ? formatSaPercent(entry.accuracy, 0)
                        : "—");
                    const xpDisplay = entry.xp_sa || formatSaNumber(entry.xp);
                    return (
                      <tr
                        key={entry.learner_id || `${entry.rank}-${entry.display_name}`}
                        onClick={() =>
                          entry.learner_id && onOpenLearner(entry.learner_id)
                        }
                        className={`transition cursor-pointer ${
                          isSlate
                            ? "hover:bg-slate-800/70"
                            : "hover:bg-indigo-50/50"
                        }`}
                      >
                        <td className="py-2.5 pr-3 font-bold">
                          <span
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                              entry.rank <= 3
                                ? isSlate
                                  ? "bg-indigo-900 text-indigo-200"
                                  : "bg-indigo-100 text-indigo-800"
                                : mutedText
                            }`}
                          >
                            {entry.rank}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 font-semibold">
                          <span className="hover:underline">
                            {entry.display_name}
                          </span>
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right ${
                            sortBy === "mastered_nodes" ? "font-bold" : ""
                          }`}
                        >
                          {formatSaNumber(entry.mastered_nodes)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right ${
                            sortBy === "socratic_recoveries" ? "font-bold" : ""
                          }`}
                        >
                          {formatSaNumber(entry.socratic_recoveries)}
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right ${
                            sortBy === "daily_streak" ? "font-bold" : ""
                          }`}
                        >
                          {formatSaNumber(
                            entry.daily_streak ?? entry.streak_days
                          )}{" "}
                          d
                        </td>
                        <td
                          className={`py-2.5 px-2 text-right ${
                            sortBy === "xp" ? "font-bold" : ""
                          }`}
                        >
                          {xpDisplay}
                        </td>
                        <td className="py-2.5 pl-2 text-right">{accDisplay}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};

export default LeaderboardTab;
