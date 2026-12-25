"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import { SaLatexMath } from "../LessonPlayer";
import { sanitizeLatexForSaMath } from "../notebook/LessonMarkdownRenderer";
import {
  type ActivityLearnerRow,
  fetchTeacherActivity,
  formatSaDateTimeLabel,
  formatSaDurationSeconds,
  formatSaNumber,
  formatSaPercent,
  type TeacherActivityResponse,
  type TimeAccuracyQuadrant,
} from "../../lib/teacherApi";

interface ActivityIntegrityTabProps {
  grade: number;
  theme: WorkspaceTheme;
  onOpenLearner: (learnerId: string) => void;
}

type SortKey =
  | "display_name"
  | "active_minutes"
  | "active_days"
  | "daily_streak"
  | "questions_answered"
  | "accuracy_pct"
  | "hints_used"
  | "socratic_recoveries"
  | "median_time_seconds";

function formatQuadrantLabel(q: TimeAccuracyQuadrant): string {
  switch (q.toUpperCase()) {
    case "FLUENT":
      return "Fluent";
    case "METHODICAL":
      return "Methodical";
    case "RUSHING":
      return "Rushing";
    case "STRUGGLING":
      return "Struggling";
    default:
      return "Insufficient Data";
  }
}

export const ActivityIntegrityTab: React.FC<ActivityIntegrityTabProps> = ({
  grade,
  theme,
  onOpenLearner,
}) => {
  const isSlate = theme === "slate";
  const [days, setDays] = useState<7 | 30>(7);
  const [data, setData] = useState<TeacherActivityResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("active_minutes");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [expandedReviewIds, setExpandedReviewIds] = useState<
    Record<string, boolean>
  >({});
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTeacherActivity({
          days,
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
            : "Could not load activity and integrity diagnostics."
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
  }, [days, grade, refreshTick]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "display_name" ? "asc" : "desc");
    }
  };

  const sortedLearners = useMemo(() => {
    const rows = [...(data?.learners ?? [])];
    rows.sort((a: ActivityLearnerRow, b: ActivityLearnerRow) => {
      let cmp = 0;
      if (sortKey === "display_name") {
        cmp = a.display_name.localeCompare(b.display_name);
      } else {
        const av = a[sortKey] ?? -1;
        const bv = b[sortKey] ?? -1;
        cmp = Number(av) - Number(bv);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });
    return rows;
  }, [data, sortKey, sortDir]);

  const reviewCount = useMemo(
    () => (data?.learners ?? []).filter((l) => l.soft_integrity_review).length,
    [data]
  );

  const quadrantBadgeClass = (q: TimeAccuracyQuadrant) => {
    switch (q.toUpperCase()) {
      case "FLUENT":
        return isSlate
          ? "border-emerald-700 bg-emerald-950/70 text-emerald-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-800";
      case "METHODICAL":
        return isSlate
          ? "border-sky-700 bg-sky-950/70 text-sky-300"
          : "border-sky-200 bg-sky-50 text-sky-800";
      case "RUSHING":
        return isSlate
          ? "border-amber-700 bg-amber-950/70 text-amber-300"
          : "border-amber-200 bg-amber-50 text-amber-800";
      case "STRUGGLING":
        return isSlate
          ? "border-rose-700 bg-rose-950/70 text-rose-300"
          : "border-rose-200 bg-rose-50 text-rose-800";
      default:
        return isSlate
          ? "border-slate-700 bg-slate-800 text-slate-400"
          : "border-slate-200 bg-slate-100 text-slate-600";
    }
  };

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";

  const renderSortIndicator = (key: SortKey) => {
    if (sortKey !== key) return "";
    return sortDir === "asc" ? " ↑" : " ↓";
  };

  return (
    <div className="space-y-5">
      {/* Window Toggle & Guidance Bar */}
      <div
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xs ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className={`text-xs font-semibold ${mutedText}`}>
            Analysis Window:
          </span>
          {([7, 30] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setDays(w)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition cursor-pointer ${
                days === w
                  ? "border-indigo-500 bg-indigo-600 text-white"
                  : isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
              }`}
            >
              Last {w} Days
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {reviewCount > 0 && (
            <span
              className={`rounded-full border px-3 py-1 font-semibold ${
                isSlate
                  ? "border-amber-700 bg-amber-950/70 text-amber-200"
                  : "border-amber-300 bg-amber-50 text-amber-900"
              }`}
            >
              {formatSaNumber(reviewCount)} learner
              {reviewCount === 1 ? "" : "s"} suggested for bookwork spot-check
            </span>
          )}
          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            className={`rounded-lg border px-3 py-1.5 font-semibold transition cursor-pointer ${
              isSlate
                ? "border-slate-700 bg-slate-800 text-slate-200 hover:border-indigo-400"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Non-Accusatory Guidance Note */}
      <div
        className={`rounded-xl border px-4 py-3 text-xs leading-relaxed ${
          isSlate
            ? "border-slate-700 bg-slate-900/70 text-slate-300"
            : "border-slate-200 bg-slate-50 text-slate-600"
        }`}
      >
        <strong className={isSlate ? "text-slate-100" : "text-slate-800"}>
          About Review Indicators:
        </strong>{" "}
        An amber Review Indicator is strictly a gentle classroom prompt — never
        an accusation. Fast consecutive submissions often happen when a learner
        works neatly in their exercise book first and then enters a batch of
        answers. Expand any indicator to view 2 specific items for a quick
        next-morning bookwork check.
      </div>

      {loading ? (
        <div
          className={`rounded-2xl border p-10 text-center text-sm ${cardSurface} ${mutedText}`}
        >
          Loading {days}-day learner activity and pacing diagnostics...
        </div>
      ) : error ? (
        <div
          className={`rounded-2xl border p-6 text-sm space-y-2 ${
            isSlate
              ? "border-rose-800 bg-rose-950/50 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="font-bold">Could not load Activity &amp; Integrity</p>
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
          aria-label="Learner Activity Diagnostics"
          className={`rounded-2xl border p-4 sm:p-5 shadow-2xs ${cardSurface}`}
        >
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
                  <th className="py-2 pr-3 font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("display_name")}
                      className="hover:underline cursor-pointer"
                    >
                      Learner{renderSortIndicator("display_name")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("active_minutes")}
                      className="hover:underline cursor-pointer"
                    >
                      Active Min{renderSortIndicator("active_minutes")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("active_days")}
                      className="hover:underline cursor-pointer"
                    >
                      Active Days{renderSortIndicator("active_days")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("daily_streak")}
                      className="hover:underline cursor-pointer"
                    >
                      Streak{renderSortIndicator("daily_streak")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("questions_answered")}
                      className="hover:underline cursor-pointer"
                    >
                      Questions{renderSortIndicator("questions_answered")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("accuracy_pct")}
                      className="hover:underline cursor-pointer"
                    >
                      Accuracy{renderSortIndicator("accuracy_pct")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("hints_used")}
                      className="hover:underline cursor-pointer"
                    >
                      Hints{renderSortIndicator("hints_used")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("socratic_recoveries")}
                      className="hover:underline cursor-pointer"
                    >
                      Socratic Retries / Recoveries
                      {renderSortIndicator("socratic_recoveries")}
                    </button>
                  </th>
                  <th className="py-2 px-2 text-right font-semibold">
                    <button
                      type="button"
                      onClick={() => handleSort("median_time_seconds")}
                      className="hover:underline cursor-pointer"
                    >
                      Median vs Benchmark
                      {renderSortIndicator("median_time_seconds")}
                    </button>
                  </th>
                  <th className="py-2 px-2 font-semibold">Time vs Accuracy</th>
                  <th className="py-2 pl-2 font-semibold">Bookwork Check</th>
                </tr>
              </thead>

              <tbody
                className={`divide-y ${
                  isSlate ? "divide-slate-800" : "divide-slate-100"
                }`}
              >
                {sortedLearners.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className={`py-8 text-center text-xs ${mutedText}`}
                    >
                      No activity recorded during the last {days} days.
                    </td>
                  </tr>
                ) : (
                  sortedLearners.map((row) => {
                    const isExpanded = Boolean(
                      expandedReviewIds[row.learner_id]
                    );
                    return (
                      <React.Fragment key={row.learner_id}>
                        <tr
                          className={
                            isSlate
                              ? "hover:bg-slate-800/50"
                              : "hover:bg-slate-50/80"
                          }
                        >
                          <td className="py-2.5 pr-3 font-semibold whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onOpenLearner(row.learner_id)}
                              className="hover:underline text-left cursor-pointer"
                            >
                              {row.display_name}
                            </button>
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatSaNumber(row.active_minutes, 0)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatSaNumber(row.active_days)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatSaNumber(row.daily_streak)} d
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatSaNumber(row.questions_answered)}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {row.accuracy_pct !== null
                              ? formatSaPercent(row.accuracy_pct, 0)
                              : "—"}
                          </td>
                          <td className="py-2.5 px-2 text-right">
                            {formatSaNumber(row.hints_used)}
                          </td>
                          <td
                            className="py-2.5 px-2 text-right whitespace-nowrap"
                            title={`Socratic retries: ${formatSaNumber(
                              row.socratic_retries
                            )}, recoveries: ${formatSaNumber(
                              row.socratic_recoveries
                            )}, slip retries used: ${formatSaNumber(
                              row.slip_retries_used
                            )}`}
                          >
                            <div>
                              {formatSaNumber(row.socratic_retries)} /{" "}
                              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                                {formatSaNumber(row.socratic_recoveries)}
                              </span>
                            </div>
                            {row.slip_retries_used > 0 && (
                              <div className={`text-[10px] font-medium ${mutedText}`}>
                                {formatSaNumber(row.slip_retries_used)} slip{" "}
                                {row.slip_retries_used === 1
                                  ? "retry"
                                  : "retries"}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-2 text-right whitespace-nowrap">
                            {formatSaDurationSeconds(row.median_time_seconds)}
                            {row.benchmark_time_seconds !== null && (
                              <span className={`text-[11px] ${mutedText}`}>
                                {" "}
                                /{" "}
                                {formatSaDurationSeconds(
                                  row.benchmark_time_seconds
                                )}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-2 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${quadrantBadgeClass(
                                row.quadrant
                              )}`}
                            >
                              {formatQuadrantLabel(row.quadrant)}
                            </span>
                          </td>
                          <td className="py-2.5 pl-2 whitespace-nowrap">
                            {row.soft_integrity_review ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedReviewIds((prev) => ({
                                    ...prev,
                                    [row.learner_id]: !prev[row.learner_id],
                                  }))
                                }
                                aria-expanded={isExpanded}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition cursor-pointer ${
                                  isSlate
                                    ? "border-amber-600 bg-amber-950/70 text-amber-200 hover:bg-amber-900/80"
                                    : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                }`}
                              >
                                <span>Review Indicator</span>
                                <span>{isExpanded ? "▴" : "▾"}</span>
                              </button>
                            ) : (
                              <span className={`text-xs ${mutedText}`}>—</span>
                            )}
                          </td>
                        </tr>

                        {row.soft_integrity_review && isExpanded && (
                          <tr
                            className={
                              isSlate ? "bg-amber-950/20" : "bg-amber-50/45"
                            }
                          >
                            <td colSpan={11} className="px-4 py-3.5">
                              <div className="space-y-3">
                                <div className="space-y-1">
                                  <p
                                    className={`text-xs font-bold ${
                                      isSlate
                                        ? "text-amber-200"
                                        : "text-amber-900"
                                    }`}
                                  >
                                    Bookwork Review Context — {row.display_name}
                                  </p>
                                  <p
                                    className={`text-xs leading-relaxed ${
                                      isSlate
                                        ? "text-slate-200"
                                        : "text-slate-700"
                                    }`}
                                  >
                                    {row.integrity_context ||
                                      "Timing patterns suggest a possible paper-first batch-entry burst or rapid sequence of answers. Ask the learner to show their exercise book working for the 2 spot-check items below tomorrow morning."}
                                  </p>
                                  {row.integrity_signals &&
                                    row.integrity_signals.length > 0 && (
                                      <div className="flex flex-wrap gap-1.5 pt-1">
                                        {row.integrity_signals.map(
                                          (sig, idx) => (
                                            <span
                                              key={idx}
                                              className={`rounded-md border px-2 py-0.5 text-[11px] ${
                                                isSlate
                                                  ? "border-amber-700/70 bg-slate-900 text-amber-200"
                                                  : "border-amber-300 bg-white text-amber-900"
                                              }`}
                                            >
                                              {sig}
                                            </span>
                                          )
                                        )}
                                      </div>
                                    )}
                                </div>

                                {row.bookwork_spot_checks.length > 0 && (
                                  <div className="space-y-2">
                                    <p
                                      className={`text-xs font-semibold ${mutedText}`}
                                    >
                                      Bookwork Spot-Check Items (verify in
                                      exercise book):
                                    </p>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                      {row.bookwork_spot_checks
                                        .slice(0, 2)
                                        .map((item, idx) => (
                                          <div
                                            key={
                                              item.attempt_id ||
                                              `${row.learner_id}-sc-${idx}`
                                            }
                                            className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                                              isSlate
                                                ? "border-slate-700 bg-slate-900 text-slate-200"
                                                : "border-amber-200 bg-white text-slate-800"
                                            }`}
                                          >
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="font-bold">
                                                Spot-Check {idx + 1}:{" "}
                                                {item.node_title ||
                                                  item.node_id}
                                              </span>
                                              {item.cognitive_level && (
                                                <span className="font-mono text-[11px] opacity-75">
                                                  KP {item.cognitive_level}
                                                </span>
                                              )}
                                            </div>
                                            {item.prompt_sa_latex && (
                                              <div className="text-xs leading-relaxed">
                                                <SaLatexMath
                                                  content={sanitizeLatexForSaMath(
                                                    item.prompt_sa_latex
                                                  )}
                                                />
                                              </div>
                                            )}
                                            <div
                                              className={`flex flex-wrap items-center gap-3 text-[11px] ${mutedText}`}
                                            >
                                              {item.raw_input && (
                                                <span>
                                                  Entered:{" "}
                                                  <code className="font-mono font-semibold">
                                                    {item.raw_input}
                                                  </code>
                                                </span>
                                              )}
                                              {item.response_time_ms !== null &&
                                                item.response_time_ms !==
                                                  undefined && (
                                                  <span>
                                                    Time:{" "}
                                                    {formatSaDurationSeconds(
                                                      item.response_time_ms /
                                                        1000
                                                    )}
                                                  </span>
                                                )}
                                              {item.occurred_at && (
                                                <span>
                                                  {formatSaDateTimeLabel(
                                                    item.occurred_at
                                                  )}
                                                </span>
                                              )}
                                            </div>
                                          </div>
                                        ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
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

export default ActivityIntegrityTab;
