"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  type DoorCheckStatus,
  fetchTeacherOverview,
  formatSaDateLabel,
  formatSaNumber,
  formatSaPercent,
  getTodaySastIso,
  getYesterdaySastIso,
  type MorningCheckLearnerRow,
  type TeacherOverviewResponse,
  type TriagePriority,
} from "../../lib/teacherApi";

interface MorningCheckTabProps {
  grade: number;
  theme: WorkspaceTheme;
  onOpenLearner: (learnerId: string) => void;
  onOpenPrintStudio: (nodeId: string, kp?: number) => void;
}

function formatDoorStatusLabel(status: DoorCheckStatus): string {
  switch (status.toUpperCase()) {
    case "COMPLETED":
      return "Completed";
    case "PARTIAL":
      return "Partial";
    case "NOT_STARTED":
      return "Not Started";
    default:
      return status
        .toLowerCase()
        .replace(/_/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
  }
}

function formatPriorityLabel(priority: TriagePriority): string {
  switch (priority.toUpperCase()) {
    case "HIGH":
      return "High";
    case "MEDIUM":
      return "Medium";
    case "LOW":
      return "Low";
    default:
      return "Medium";
  }
}

function formatReasonChip(raw: string): string {
  const map: Record<string, string> = {
    INACTIVE_3_PLUS_DAYS: "Inactive 3+ days",
    INACTIVE: "Inactive 3+ days",
    REPEATED_KP_FAILURES: "Repeated KP failures",
    KP_STUCK: "Repeated KP failures",
    HIGH_HINT_RELIANCE: "High hint reliance",
    SA_CAPS_NOTATION_FRICTION: "SA CAPS notation friction",
    NOTATION_FRICTION: "SA CAPS notation friction",
    OVERDUE_FIRE_REVIEWS: "Overdue FIRe reviews",
    OVERDUE_REVIEWS: "Overdue FIRe reviews",
  };
  const key = raw.trim().toUpperCase().replace(/[\s-]+/g, "_");
  if (map[key]) return map[key];
  return raw;
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export const MorningCheckTab: React.FC<MorningCheckTabProps> = ({
  grade,
  theme,
  onOpenLearner,
  onOpenPrintStudio,
}) => {
  const isSlate = theme === "slate";
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getYesterdaySastIso()
  );
  const [data, setData] = useState<TeacherOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "COMPLETED" | "PARTIAL" | "NOT_STARTED"
  >("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetchTeacherOverview({
          date: selectedDate,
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
            : "Could not load morning check overview."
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
  }, [selectedDate, grade, refreshTick]);

  const filteredRows = useMemo(() => {
    const rows = data?.door_check ?? [];
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (statusFilter !== "ALL" && row.status.toUpperCase() !== statusFilter) {
        return false;
      }
      if (q && !row.display_name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [data, statusFilter, searchQuery]);

  const handleExportCsv = () => {
    const rows = data?.door_check ?? [];
    const headers = [
      "Learner",
      "Status",
      "Questions Answered",
      "Accuracy (%)",
      "Active Minutes",
      "XP Earned",
      "Attention Reasons",
    ];
    const csvLines = [
      headers.map(escapeCsvCell).join(","),
      ...rows.map((r: MorningCheckLearnerRow) =>
        [
          r.display_name,
          formatDoorStatusLabel(r.status),
          String(r.questions_answered),
          r.accuracy_pct !== null ? formatSaNumber(r.accuracy_pct, 1) : "",
          formatSaNumber(r.active_minutes, 1),
          String(r.xp_earned),
          (r.triage_reasons ?? []).map(formatReasonChip).join("; "),
        ]
          .map(escapeCsvCell)
          .join(",")
      ),
    ];
    const blob = new Blob(["\uFEFF" + csvLines.join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `harvest-grade-${grade}-morning-check-${selectedDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handlePrintRoll = () => {
    window.print();
  };

  const cardSurface = isSlate
    ? "border-slate-700 bg-slate-900 text-slate-100"
    : "border-slate-200 bg-white text-slate-900";
  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";

  const statusBadgeClass = (status: DoorCheckStatus) => {
    switch (status.toUpperCase()) {
      case "COMPLETED":
        return isSlate
          ? "border-emerald-700 bg-emerald-950/70 text-emerald-300"
          : "border-emerald-200 bg-emerald-50 text-emerald-800";
      case "PARTIAL":
        return isSlate
          ? "border-amber-700 bg-amber-950/70 text-amber-300"
          : "border-amber-200 bg-amber-50 text-amber-800";
      default:
        return isSlate
          ? "border-rose-800 bg-rose-950/60 text-rose-300"
          : "border-rose-200 bg-rose-50 text-rose-800";
    }
  };

  const priorityBadgeClass = (priority: TriagePriority) => {
    switch (priority.toUpperCase()) {
      case "HIGH":
        return isSlate
          ? "border-rose-700 bg-rose-950/80 text-rose-200"
          : "border-rose-300 bg-rose-100 text-rose-900";
      case "MEDIUM":
        return isSlate
          ? "border-amber-700 bg-amber-950/80 text-amber-200"
          : "border-amber-300 bg-amber-100 text-amber-900";
      default:
        return isSlate
          ? "border-sky-700 bg-sky-950/80 text-sky-200"
          : "border-sky-300 bg-sky-100 text-sky-900";
    }
  };

  return (
    <div className="space-y-5">
      {/* Date Selector & Toolbar */}
      <div
        className={`no-print flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 shadow-2xs ${cardSurface}`}
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <label className="flex items-center gap-2 text-xs font-semibold">
            <span className={mutedText}>Morning Check Date (SAST):</span>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                if (e.target.value) setSelectedDate(e.target.value);
              }}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium focus:border-indigo-500 focus:outline-hidden ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-900"
              }`}
            />
          </label>

          <button
            type="button"
            onClick={() => setSelectedDate(getYesterdaySastIso())}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              selectedDate === getYesterdaySastIso()
                ? "border-indigo-500 bg-indigo-600 text-white"
                : isSlate
                ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-indigo-50"
            }`}
          >
            Yesterday (SAST)
          </button>

          <button
            type="button"
            onClick={() => setSelectedDate(getTodaySastIso())}
            className={`rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
              selectedDate === getTodaySastIso()
                ? "border-indigo-500 bg-indigo-600 text-white"
                : isSlate
                ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-indigo-50"
            }`}
          >
            Today (SAST)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
          <button
            type="button"
            disabled={!data || data.door_check.length === 0}
            onClick={handleExportCsv}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition cursor-pointer disabled:opacity-40 ${
              isSlate
                ? "border-emerald-700 bg-emerald-950/60 text-emerald-200 hover:bg-emerald-900/80"
                : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
            }`}
          >
            Export CSV
          </button>
          <button
            type="button"
            disabled={!data || data.door_check.length === 0}
            onClick={handlePrintRoll}
            className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:opacity-40"
          >
            Print Roll
          </button>
        </div>
      </div>

      {loading ? (
        <div
          className={`rounded-2xl border p-10 text-center text-sm ${cardSurface} ${mutedText}`}
        >
          Loading Morning Check roll for {formatSaDateLabel(selectedDate)}...
        </div>
      ) : error ? (
        <div
          className={`rounded-2xl border p-6 text-sm space-y-2 ${
            isSlate
              ? "border-rose-800 bg-rose-950/50 text-rose-200"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <p className="font-bold">Could not load Morning Check overview</p>
          <p className="text-xs">{error}</p>
          <button
            type="button"
            onClick={() => setRefreshTick((n) => n + 1)}
            className="rounded-lg bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600 cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : data ? (
        <>
          {/* Summary Cards */}
          <div className="no-print grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className={`rounded-2xl border p-4 shadow-2xs ${cardSurface}`}>
              <p className={`text-xs font-semibold ${mutedText}`}>Completed</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatSaNumber(data.summary.completed)}
              </p>
              <p className={`mt-1 text-[11px] ${mutedText}`}>
                {data.summary.class_size > 0
                  ? `${formatSaPercent(
                      (data.summary.completed / data.summary.class_size) * 100,
                      0
                    )} of class met daily target`
                  : "No learners enrolled"}
              </p>
            </div>

            <div className={`rounded-2xl border p-4 shadow-2xs ${cardSurface}`}>
              <p className={`text-xs font-semibold ${mutedText}`}>Partial</p>
              <p className="mt-1 text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                {formatSaNumber(data.summary.partial)}
              </p>
              <p className={`mt-1 text-[11px] ${mutedText}`}>
                Started practice, below daily goal
              </p>
            </div>

            <div className={`rounded-2xl border p-4 shadow-2xs ${cardSurface}`}>
              <p className={`text-xs font-semibold ${mutedText}`}>
                Not Started
              </p>
              <p className="mt-1 text-2xl font-bold text-rose-600 dark:text-rose-400 tabular-nums">
                {formatSaNumber(data.summary.not_started)}
              </p>
              <p className={`mt-1 text-[11px] ${mutedText}`}>
                No recorded attempts on {formatSaDateLabel(data.date)}
              </p>
            </div>

            <div className={`rounded-2xl border p-4 shadow-2xs ${cardSurface}`}>
              <p className={`text-xs font-semibold ${mutedText}`}>Class Size</p>
              <p className="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                {formatSaNumber(data.summary.class_size)}
              </p>
              <p className={`mt-1 text-[11px] ${mutedText}`}>
                Grade {data.grade} active roster
              </p>
            </div>
          </div>

          {/* Top Upstream Prerequisite Bottleneck Callout */}
          {data.top_bottleneck && (
            <section
              aria-label="Top Upstream Prerequisite Bottleneck"
              className={`no-print rounded-2xl border p-4 sm:p-5 shadow-2xs ${
                isSlate
                  ? "border-amber-700/70 bg-amber-950/30 text-amber-100"
                  : "border-amber-300 bg-amber-50/75 text-amber-950"
              }`}
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                        isSlate
                          ? "border-amber-600 bg-amber-900/80 text-amber-200"
                          : "border-amber-300 bg-amber-100 text-amber-900"
                      }`}
                    >
                      Top Prerequisite Bottleneck
                    </span>
                    <span className="font-mono text-xs opacity-75">
                      {data.top_bottleneck.node_id}
                    </span>
                  </div>
                  <h3 className="text-base font-bold">
                    {data.top_bottleneck.title}
                  </h3>
                  <p className="text-xs leading-relaxed opacity-90">
                    <strong>
                      {formatSaNumber(
                        data.top_bottleneck.blocked_learner_count
                      )}{" "}
                      learner
                      {data.top_bottleneck.blocked_learner_count === 1
                        ? ""
                        : "s"}
                    </strong>{" "}
                    cannot unlock downstream topics until this prerequisite is
                    mastered
                    {data.top_bottleneck.downstream_node_count
                      ? ` (${formatSaNumber(
                          data.top_bottleneck.downstream_node_count
                        )} downstream CAPS topic${
                          data.top_bottleneck.downstream_node_count === 1
                            ? ""
                            : "s"
                        } affected).`
                      : "."}
                    {data.top_bottleneck.recommended_action
                      ? ` ${data.top_bottleneck.recommended_action}`
                      : ""}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onOpenPrintStudio(data.top_bottleneck!.node_id, 1)
                  }
                  className="shrink-0 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-2xs transition hover:bg-amber-500 cursor-pointer"
                >
                  Open in Print Studio
                </button>
              </div>
            </section>
          )}

          {/* Main 2-Column Layout: Door-Check Table + Needs Attention Queue */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            {/* 10-Second Morning Door-Check Table (Printable A4 Roll) */}
            <section
              aria-label="Morning Door-Check Roll"
              className={`xl:col-span-8 print-sheet rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-4 ${cardSurface}`}
            >
              {/* Print-Only Header */}
              <div className="print-only border-b border-slate-900 pb-2 mb-3">
                <h1 className="text-lg font-bold">
                  Harvest Combined School — Grade {data.grade} Morning
                  Door-Check Roll
                </h1>
                <p className="text-xs">
                  Date: {formatSaDateLabel(data.date)} (SAST) · Completed:{" "}
                  {formatSaNumber(data.summary.completed)} · Partial:{" "}
                  {formatSaNumber(data.summary.partial)} · Not Started:{" "}
                  {formatSaNumber(data.summary.not_started)} · Class Size:{" "}
                  {formatSaNumber(data.summary.class_size)}
                </p>
              </div>

              <div className="no-print flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="text-base font-bold">
                    Morning Door-Check Roll
                  </h2>
                  <p className={`text-xs ${mutedText}`}>
                    10-second verification for {formatSaDateLabel(data.date)}{" "}
                    (SAST). Select any learner to inspect attempts or draft a
                    parent email.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ["ALL", "All"],
                      ["COMPLETED", "Completed"],
                      ["PARTIAL", "Partial"],
                      ["NOT_STARTED", "Not Started"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setStatusFilter(val)}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
                        statusFilter === val
                          ? "border-indigo-500 bg-indigo-600 text-white"
                          : isSlate
                          ? "border-slate-700 bg-slate-800 text-slate-300 hover:border-indigo-400"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-indigo-50"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="no-print">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter learners by name..."
                  aria-label="Filter learners by name"
                  className={`w-full sm:w-72 rounded-lg border px-3 py-1.5 text-xs focus:border-indigo-500 focus:outline-hidden ${
                    isSlate
                      ? "border-slate-700 bg-slate-800 text-slate-100 placeholder:text-slate-400"
                      : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
                  }`}
                />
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
                      <th className="py-2 pr-3 font-semibold">Learner</th>
                      <th className="py-2 px-2 font-semibold">Status</th>
                      <th className="py-2 px-2 text-right font-semibold">
                        Questions
                      </th>
                      <th className="py-2 px-2 text-right font-semibold">
                        Accuracy
                      </th>
                      <th className="py-2 px-2 text-right font-semibold">
                        Active Min
                      </th>
                      <th className="py-2 pl-2 text-right font-semibold">XP</th>
                    </tr>
                  </thead>
                  <tbody
                    className={`divide-y ${
                      isSlate ? "divide-slate-800" : "divide-slate-100"
                    }`}
                  >
                    {filteredRows.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className={`py-8 text-center text-xs ${mutedText}`}
                        >
                          No learners match the selected filter for this date.
                        </td>
                      </tr>
                    ) : (
                      filteredRows.map((row) => (
                        <tr
                          key={row.learner_id}
                          onClick={() => onOpenLearner(row.learner_id)}
                          className={`transition cursor-pointer ${
                            isSlate
                              ? "hover:bg-slate-800/70"
                              : "hover:bg-indigo-50/50"
                          }`}
                        >
                          <td className="py-2.5 pr-3 font-semibold">
                            <span className="hover:underline">
                              {row.display_name}
                            </span>
                          </td>
                          <td className="py-2.5 px-2">
                            <span
                              className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(
                                row.status
                              )}`}
                            >
                              {formatDoorStatusLabel(row.status)}
                            </span>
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
                            {formatSaNumber(row.active_minutes, 0)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-semibold">
                            {formatSaNumber(row.xp_earned)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Needs Attention Today Triage Queue */}
            <section
              aria-label="Needs Attention Today"
              className={`no-print xl:col-span-4 rounded-2xl border p-4 sm:p-5 shadow-2xs space-y-3.5 ${cardSurface}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold">Needs Attention Today</h2>
                  <p className={`text-xs ${mutedText}`}>
                    Prioritised learner triage queue for classroom follow-up
                  </p>
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                    isSlate
                      ? "border-slate-700 bg-slate-800 text-slate-200"
                      : "border-slate-200 bg-slate-100 text-slate-700"
                  }`}
                >
                  {formatSaNumber(data.triage_queue.length)}
                </span>
              </div>

              {data.triage_queue.length === 0 ? (
                <div
                  className={`rounded-xl border border-dashed p-5 text-center text-xs ${
                    isSlate
                      ? "border-slate-700 text-slate-400"
                      : "border-slate-200 text-slate-500"
                  }`}
                >
                  No learners flagged for immediate attention today.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {data.triage_queue.map((item) => (
                    <button
                      key={item.learner_id}
                      type="button"
                      onClick={() => onOpenLearner(item.learner_id)}
                      className={`w-full text-left rounded-xl border p-3 transition cursor-pointer space-y-2 ${
                        isSlate
                          ? "border-slate-700 bg-slate-800/60 hover:border-indigo-500"
                          : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/40"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold truncate">
                          {item.display_name}
                        </span>
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-bold ${priorityBadgeClass(
                            item.priority
                          )}`}
                        >
                          {formatPriorityLabel(item.priority)} Priority
                        </span>
                      </div>

                      {item.stuck_node_title && (
                        <p className={`text-xs ${mutedText}`}>
                          Current friction:{" "}
                          <span
                            className={
                              isSlate
                                ? "font-semibold text-slate-200"
                                : "font-semibold text-slate-800"
                            }
                          >
                            {item.stuck_node_title}
                          </span>
                        </p>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {item.reasons.map((reason, rIdx) => (
                          <span
                            key={`${item.learner_id}-r-${rIdx}`}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                              isSlate
                                ? "border-slate-600 bg-slate-900 text-slate-200"
                                : "border-slate-200 bg-white text-slate-700"
                            }`}
                          >
                            {formatReasonChip(reason)}
                          </span>
                        ))}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
};

export default MorningCheckTab;
