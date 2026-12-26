"use client";

import React, { useEffect, useState } from "react";
import type { WorkspaceTheme } from "./notebook/theme";
import {
  fetchPracticeLeaderboard,
  type PracticeLeaderboardPersonalStanding,
  type PracticeLeaderboardResponse,
} from "../lib/practiceApi";
import {
  LEADERBOARD_WINDOW_HELPER_COPY,
  LEADERBOARD_WINDOW_LABELS,
  type SharedLeaderboardWindow,
} from "../lib/capsStrand";
import { formatSaNumber } from "../lib/teacherApi";

interface LearnerLeaderboardCardProps {
  learnerId: string;
  grade?: number;
  theme?: WorkspaceTheme;
}

const WINDOWS: SharedLeaderboardWindow[] = ["weekly", "term", "year"];

function formatPersonalStandingLine(
  ps: PracticeLeaderboardPersonalStanding,
  window: SharedLeaderboardWindow,
  academicYear: number
): string {
  const prefix =
    window === "year"
      ? `Your ${academicYear} standing`
      : window === "term"
      ? "Your term standing"
      : "Your weekly standing";

  if (ps.rank === null) {
    return `${prefix}: Complete a few practice questions to join the standings.`;
  }

  const nodesLabel = `${formatSaNumber(ps.mastered_nodes)} Mastered ${
    ps.mastered_nodes === 1 ? "Node" : "Nodes"
  }`;
  const xpStr = ps.xp_sa || formatSaNumber(ps.xp);

  if (ps.in_top_5) {
    return `${prefix}: #${ps.rank} · ${nodesLabel} · ${xpStr} XP — You're in the Top 5!`;
  }

  let gapText: string;
  if (window !== "weekly" && ps.nodes_behind_top_5 > 0) {
    gapText = `${formatSaNumber(ps.nodes_behind_top_5)} ${
      ps.nodes_behind_top_5 === 1 ? "node" : "nodes"
    } behind Top 5`;
  } else if (ps.xp_behind_top_5 > 0) {
    gapText = `${formatSaNumber(ps.xp_behind_top_5)} XP behind Top 5`;
  } else {
    gapText = "right on the edge of Top 5";
  }

  return `${prefix}: #${ps.rank} · ${nodesLabel} · ${xpStr} XP — ${gapText}`;
}

export const LearnerLeaderboardCard: React.FC<LearnerLeaderboardCardProps> = ({
  learnerId,
  grade = 9,
  theme = "light",
}) => {
  const isSlate = theme === "slate";
  const [windowScope, setWindowScope] =
    useState<SharedLeaderboardWindow>("weekly");
  const [data, setData] = useState<PracticeLeaderboardResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!learnerId) return;
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchPracticeLeaderboard({
          learnerId,
          window: windowScope,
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
  }, [learnerId, windowScope, grade]);

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200/90 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";
  const academicYear = data?.academic_year ?? 2027;

  return (
    <section
      aria-label="Class Leaderboard"
      data-testid="learner-leaderboard-card"
      className={`rounded-2xl border shadow-2xs p-4 sm:p-5 space-y-3.5 ${cardSurface}`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div>
          <h3 className="text-sm sm:text-base font-bold">
            Grade {grade} Top 5 Standings
          </h3>
          <p className={`text-[11px] ${mutedText}`}>
            Opt-in class Top 5 — your personal standing below is visible only to
            you.
          </p>
        </div>

        {/* 3-Window Selector */}
        <div
          role="tablist"
          aria-label="Leaderboard timeframe"
          className={`grid grid-cols-3 sm:inline-flex rounded-xl border p-0.5 ${
            isSlate
              ? "border-slate-700 bg-slate-800"
              : "border-slate-200 bg-slate-100"
          }`}
        >
          {WINDOWS.map((win) => {
            const active = windowScope === win;
            return (
              <button
                key={win}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setWindowScope(win)}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                  active
                    ? "bg-indigo-600 text-white shadow-2xs"
                    : isSlate
                    ? "text-slate-300 hover:text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {LEADERBOARD_WINDOW_LABELS[win]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Exact Pedagogical Helper Line */}
      <p
        data-testid="learner-leaderboard-helper"
        className={`text-xs leading-relaxed ${mutedText}`}
      >
        {LEADERBOARD_WINDOW_HELPER_COPY[windowScope]}
      </p>

      {loading ? (
        <div className={`py-6 text-center text-xs ${mutedText}`}>
          Loading {LEADERBOARD_WINDOW_LABELS[windowScope]} standings...
        </div>
      ) : error ? (
        <div
          className={`rounded-xl border p-3 text-xs ${
            isSlate
              ? "border-slate-700 bg-slate-800/70 text-slate-300"
              : "border-slate-200 bg-slate-50 text-slate-600"
          }`}
        >
          {error}
        </div>
      ) : (
        <>
          {!data || data.entries.length === 0 ? (
            <div
              className={`rounded-xl border border-dashed p-5 text-center text-xs ${
                isSlate
                  ? "border-slate-700 text-slate-400"
                  : "border-slate-200 text-slate-500"
              }`}
            >
              No standings recorded for this timeframe yet. Start practising to
              set the pace!
            </div>
          ) : (
            <ol className="space-y-1.5">
              {data.entries.slice(0, 5).map((entry) => {
                const xpStr = entry.xp_sa || formatSaNumber(entry.xp);
                return (
                  <li
                    key={`${entry.rank}-${entry.display_name}`}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-xs sm:text-sm ${
                      entry.is_current_learner
                        ? isSlate
                          ? "border-indigo-500 bg-indigo-950/50 text-indigo-100"
                          : "border-indigo-300 bg-indigo-50/70 text-indigo-950"
                        : isSlate
                        ? "border-slate-800 bg-slate-800/45 text-slate-100"
                        : "border-slate-200/80 bg-slate-50/60 text-slate-900"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold tabular-nums ${
                          entry.rank === 1
                            ? "bg-amber-400 text-amber-950"
                            : entry.rank <= 3
                            ? isSlate
                              ? "bg-indigo-800 text-indigo-100"
                              : "bg-indigo-100 text-indigo-800"
                            : isSlate
                            ? "bg-slate-700 text-slate-300"
                            : "bg-slate-200 text-slate-700"
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <span className="font-semibold truncate">
                        {entry.display_name}
                      </span>
                      {entry.is_current_learner && (
                        <span className="shrink-0 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] font-bold text-white">
                          You
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 tabular-nums text-xs">
                      <span
                        className={
                          windowScope !== "weekly"
                            ? "font-bold text-indigo-600 dark:text-indigo-300"
                            : mutedText
                        }
                      >
                        {formatSaNumber(entry.mastered_nodes)}{" "}
                        {entry.mastered_nodes === 1 ? "node" : "nodes"}
                      </span>
                      <span
                        className={
                          windowScope === "weekly"
                            ? "font-bold text-indigo-600 dark:text-indigo-300"
                            : mutedText
                        }
                      >
                        {xpStr} XP
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          {/* Private Personal Standing Bar (Visible Only to Logged-In Learner) */}
          {data?.personal_standing && (
            <div
              data-testid="personal-standing-bar"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-semibold leading-relaxed ${
                data.personal_standing.in_top_5
                  ? isSlate
                    ? "border-emerald-700/80 bg-emerald-950/40 text-emerald-200"
                    : "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : isSlate
                  ? "border-indigo-700/70 bg-indigo-950/40 text-indigo-200"
                  : "border-indigo-200 bg-indigo-50/70 text-indigo-900"
              }`}
            >
              {formatPersonalStandingLine(
                data.personal_standing,
                windowScope,
                academicYear
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
};

export default LearnerLeaderboardCard;
