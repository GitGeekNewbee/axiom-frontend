"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { WorkspaceTheme } from "../notebook/theme";
import {
  fetchTeacherLearnerDetail,
  formatSaDateLabel,
  formatSaDateTimeLabel,
  formatSaDurationSeconds,
  formatSaNumber,
  formatSaPercent,
  getTodaySastIso,
  GRADE_OVERRIDE_STRAND_OPTIONS,
  type GradeOverrideMacroStrand,
  type TeacherLearnerDetailResponse,
  updateLearnerGradeOverride,
} from "../../lib/teacherApi";
import { formatCapsStrandLabel } from "../../lib/capsStrand";

const GRADE_CEILING_OPTIONS = [4, 5, 6, 7, 8, 9, 10, 11, 12] as const;

function formatOverrideStrandLabel(macroStrand: string): string {
  const match = GRADE_OVERRIDE_STRAND_OPTIONS.find(
    (opt) => opt.value === macroStrand
  );
  if (match) return match.label;
  return formatCapsStrandLabel(macroStrand, undefined, 9);
}

function isKnownOverrideStrand(val: string): val is GradeOverrideMacroStrand {
  return GRADE_OVERRIDE_STRAND_OPTIONS.some((opt) => opt.value === val);
}

interface LearnerDetailDrawerProps {
  learnerId: string | null;
  theme: WorkspaceTheme;
  onClose: () => void;
  onOverrideSaved?: () => void;
}

function buildFallbackParentEmail(detail: TeacherLearnerDetailResponse): {
  subject: string;
  body: string;
} {
  const firstName = detail.display_name.split(" ")[0] || detail.display_name;
  const accuracyStr =
    detail.summary.accuracy_pct !== null
      ? formatSaPercent(detail.summary.accuracy_pct, 0)
      : "still building initial baseline";
  const masteredList = detail.mastered_nodes
    .slice(0, 4)
    .map((m) => `• ${m.title}`)
    .join("\n");
  const focusList = (detail.focus_nodes ?? [])
    .slice(0, 3)
    .map((f) => `• ${f.title}${f.reason ? ` (${f.reason})` : ""}`)
    .join("\n");

  const subject = `Grade ${detail.enrolled_grade} Mathematics Progress Update — ${detail.display_name}`;
  const body = [
    `Dear Parent / Guardian,`,
    ``,
    `I hope this message finds you well. Here is a brief summary of ${firstName}'s Grade ${detail.enrolled_grade} CAPS Mathematics progress on Axiom over the last ${detail.days} days (as of ${formatSaDateLabel(getTodaySastIso())}):`,
    ``,
    `• Topics mastered: ${formatSaNumber(detail.summary.mastered_nodes_count)}`,
    `• Questions practised: ${formatSaNumber(detail.summary.questions_answered)} (Accuracy: ${accuracyStr})`,
    `• Active study time: ${formatSaNumber(detail.summary.active_minutes, 0)} minutes across ${formatSaNumber(detail.summary.active_days)} active days`,
    `• Guided Socratic recoveries: ${formatSaNumber(detail.summary.socratic_recoveries)}`,
    ``,
    masteredList
      ? `Recent mastered topics:\n${masteredList}\n`
      : `${firstName} is working steadily through the foundational Grade ${detail.enrolled_grade} CAPS pathway.\n`,
    focusList
      ? `Suggested focus areas for home practice:\n${focusList}\n`
      : `Next step: Encouraging 15 minutes of daily written exercise-book practice alongside Axiom will continue to build strong fluency.\n`,
    `Please feel free to reply to this email if you would like to discuss how we can best support ${firstName} in Mathematics.`,
    ``,
    `Warm regards,`,
    `Mathematics Department`,
    `Harvest Combined School`,
  ].join("\n");

  return { subject, body };
}

export const LearnerDetailDrawer: React.FC<LearnerDetailDrawerProps> = ({
  learnerId,
  theme,
  onClose,
  onOverrideSaved,
}) => {
  const isSlate = theme === "slate";
  const [days, setDays] = useState<number>(30);
  const [detail, setDetail] = useState<TeacherLearnerDetailResponse | null>(
    null
  );
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Grade-Ceiling Override form state
  const [overrideStrand, setOverrideStrand] =
    useState<GradeOverrideMacroStrand>("NUMBERS_ALGEBRA");
  const [overrideMaxGrade, setOverrideMaxGrade] = useState<number>(10);
  const [savingOverride, setSavingOverride] = useState<boolean>(false);
  const [overrideFeedback, setOverrideFeedback] = useState<{
    type: "success" | "error";
    message: string;
    effectiveCeiling?: number;
    newlyUnlockedNodeIds?: string[];
  } | null>(null);

  // Email-Ready Parent Summary state (editable)
  const [recipientEmail, setRecipientEmail] = useState<string>("");
  const [emailSubject, setEmailSubject] = useState<string>("");
  const [emailBody, setEmailBody] = useState<string>("");
  const [copiedEmail, setCopiedEmail] = useState<boolean>(false);

  // Close on Escape
  useEffect(() => {
    if (!learnerId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [learnerId, onClose]);

  useEffect(() => {
    if (!learnerId) return;
    const controller = new AbortController();
    let cancelled = false;

    const load = async () => {
      setLoading(true);
      setError(null);
      setOverrideFeedback(null);
      try {
        const res = await fetchTeacherLearnerDetail({
          learnerId,
          days,
          signal: controller.signal,
        });
        if (!cancelled) {
          setDetail(res);
          const firstOverride = res.strand_overrides[0];
          if (
            firstOverride &&
            isKnownOverrideStrand(firstOverride.macro_strand)
          ) {
            setOverrideStrand(firstOverride.macro_strand);
            setOverrideMaxGrade(
              Math.min(12, Math.max(4, Math.round(firstOverride.override_max_grade)))
            );
          } else {
            setOverrideStrand("NUMBERS_ALGEBRA");
            setOverrideMaxGrade(
              Math.min(12, Math.max(4, Math.round(res.enrolled_grade + 1)))
            );
          }

          const fallback = buildFallbackParentEmail(res);
          setEmailSubject(res.parent_email?.subject || fallback.subject);
          setEmailBody(res.parent_email?.body || fallback.body);
          setRecipientEmail(res.parent_email?.guardian_email || "");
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
            : "Could not load learner progress profile."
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
  }, [learnerId, days]);

  const activeDetail =
    learnerId && detail && detail.learner_id === learnerId ? detail : null;

  const timelineItems = useMemo(
    () => (activeDetail?.attempts ?? []).slice(0, 60),
    [activeDetail]
  );

  if (!learnerId) return null;

  const handleSelectOverrideStrand = (nextStrand: GradeOverrideMacroStrand) => {
    setOverrideStrand(nextStrand);
    setOverrideFeedback(null);
    const existing = activeDetail?.strand_overrides.find(
      (o) => o.macro_strand === nextStrand
    );
    if (existing) {
      setOverrideMaxGrade(
        Math.min(12, Math.max(4, Math.round(existing.override_max_grade)))
      );
    } else if (activeDetail) {
      setOverrideMaxGrade(
        Math.min(12, Math.max(4, Math.round(activeDetail.enrolled_grade + 1)))
      );
    }
  };

  const handleSaveOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDetail || savingOverride) return;
    setSavingOverride(true);
    setOverrideFeedback(null);
    try {
      const res = await updateLearnerGradeOverride({
        learnerId: activeDetail.learner_id,
        payload: {
          macro_strand: overrideStrand,
          override_max_grade: overrideMaxGrade,
        },
      });
      setDetail((prev) => {
        if (!prev) return prev;
        const nextOverrides = [...prev.strand_overrides];
        const existingIdx = nextOverrides.findIndex(
          (item) => item.macro_strand === res.macro_strand
        );
        const updatedItem = {
          macro_strand: res.macro_strand,
          override_max_grade: res.effective_grade_ceiling,
          updated_at: new Date().toISOString(),
        };
        if (existingIdx >= 0) {
          nextOverrides[existingIdx] = updatedItem;
        } else {
          nextOverrides.push(updatedItem);
        }
        return {
          ...prev,
          strand_overrides: nextOverrides,
        };
      });
      const strandLabel = formatOverrideStrandLabel(res.macro_strand);
      setOverrideFeedback({
        type: "success",
        message:
          res.message ||
          `${strandLabel} effective ceiling updated to Grade ${res.effective_grade_ceiling}.`,
        effectiveCeiling: res.effective_grade_ceiling,
        newlyUnlockedNodeIds: res.newly_unlocked_node_ids,
      });
      onOverrideSaved?.();
    } catch (err) {
      setOverrideFeedback({
        type: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not update grade ceiling override.",
      });
    } finally {
      setSavingOverride(false);
    }
  };

  const handleCopyEmail = async () => {
    const fullText = `Subject: ${emailSubject}\n\n${emailBody}`;
    try {
      await navigator.clipboard.writeText(fullText);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = fullText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    setCopiedEmail(true);
    setTimeout(() => setCopiedEmail(false), 2500);
  };

  const handleDownloadTxt = () => {
    if (!activeDetail) return;
    const slug = activeDetail.display_name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const content = `Subject: ${emailSubject}\r\n\r\n${emailBody}\r\n`;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `parent-summary-${slug || "learner"}-${getTodaySastIso()}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const mailtoHref = `mailto:${encodeURIComponent(
    recipientEmail.trim()
  )}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(
    emailBody
  )}`;

  const mutedText = isSlate ? "text-slate-400" : "text-slate-500";
  const panelBg = isSlate
    ? "bg-slate-900 text-slate-100 border-slate-700"
    : "bg-white text-slate-900 border-slate-200";
  const sectionBg = isSlate
    ? "border-slate-700 bg-slate-800/60"
    : "border-slate-200 bg-slate-50/70";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Learner Detail Drawer"
      className="no-print fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        data-no-print="true"
        onClick={(e) => e.stopPropagation()}
        className={`relative h-full w-full max-w-2xl overflow-y-auto border-l shadow-2xl p-5 sm:p-6 space-y-6 ${panelBg}`}
      >
        {/* Drawer Header */}
        <div className="flex items-start justify-between gap-3 border-b border-current/10 pb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold truncate">
                {activeDetail?.display_name ?? "Loading Learner Profile..."}
              </h2>
              {activeDetail && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isSlate
                      ? "border-indigo-700 bg-indigo-950/70 text-indigo-200"
                      : "border-indigo-200 bg-indigo-50 text-indigo-800"
                  }`}
                >
                  Grade {activeDetail.enrolled_grade}
                </span>
              )}
              {activeDetail && activeDetail.strand_overrides.length > 0 ? (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isSlate
                      ? "border-amber-700 bg-amber-950/70 text-amber-200"
                      : "border-amber-300 bg-amber-50 text-amber-900"
                  }`}
                >
                  {formatSaNumber(activeDetail.strand_overrides.length)} Strand
                  Override
                  {activeDetail.strand_overrides.length === 1 ? "" : "s"}
                </span>
              ) : (
                activeDetail?.grade_ceiling_override !== null &&
                activeDetail?.grade_ceiling_override !== undefined && (
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      isSlate
                        ? "border-amber-700 bg-amber-950/70 text-amber-200"
                        : "border-amber-300 bg-amber-50 text-amber-900"
                    }`}
                  >
                    Ceiling: Grade {activeDetail.grade_ceiling_override}
                  </span>
                )
              )}
            </div>
            {activeDetail?.email && (
              <p className={`mt-0.5 text-xs ${mutedText}`}>{activeDetail.email}</p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Learner detail window"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
              className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-100"
                  : "border-slate-300 bg-white text-slate-800"
              }`}
            >
              <option value={7}>Last 7 Days</option>
              <option value={30}>Last 30 Days</option>
              <option value={60}>Last 60 Days</option>
            </select>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close learner drawer"
              className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                isSlate
                  ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                  : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
              }`}
            >
              Close
            </button>
          </div>
        </div>

        {loading ? (
          <div className={`py-14 text-center text-sm ${mutedText}`}>
            Loading learner diagnostic timeline...
          </div>
        ) : error ? (
          <div
            className={`rounded-xl border p-4 text-xs ${
              isSlate
                ? "border-rose-800 bg-rose-950/50 text-rose-200"
                : "border-rose-200 bg-rose-50 text-rose-900"
            }`}
          >
            {error}
          </div>
        ) : activeDetail ? (
          <>
            {/* Summary Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Mastered Nodes
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatSaNumber(activeDetail.summary.mastered_nodes_count)}
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Accuracy ({activeDetail.days}d)
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {activeDetail.summary.accuracy_pct !== null
                    ? formatSaPercent(activeDetail.summary.accuracy_pct, 0)
                    : "—"}
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Active Time
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatSaNumber(activeDetail.summary.active_minutes, 0)} min
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Daily Streak
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatSaNumber(activeDetail.summary.daily_streak)} days
                </p>
              </div>
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Socratic Recoveries
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatSaNumber(activeDetail.summary.socratic_recoveries)}
                </p>
                {activeDetail.summary.slip_retries_used > 0 && (
                  <p className={`mt-0.5 text-[11px] ${mutedText}`}>
                    {formatSaNumber(activeDetail.summary.slip_retries_used)}{" "}
                    slip{" "}
                    {activeDetail.summary.slip_retries_used === 1
                      ? "retry"
                      : "retries"}{" "}
                    used
                  </p>
                )}
              </div>
              <div className={`rounded-xl border p-3 ${sectionBg}`}>
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Overdue FIRe Reviews
                </p>
                <p className="mt-0.5 text-lg font-bold tabular-nums">
                  {formatSaNumber(activeDetail.summary.due_reviews_count)}
                </p>
              </div>
            </div>

            {/* Mastered Nodes */}
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">Mastered CAPS Nodes</h3>
                <span className={`text-xs ${mutedText}`}>
                  {formatSaNumber(activeDetail.mastered_nodes.length)} mastered
                </span>
              </div>
              {activeDetail.mastered_nodes.length === 0 ? (
                <p className={`text-xs ${mutedText}`}>
                  No nodes mastered yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {activeDetail.mastered_nodes.map((node) => (
                    <span
                      key={node.node_id}
                      title={
                        node.mastered_at
                          ? `Mastered ${formatSaDateLabel(node.mastered_at)}`
                          : node.node_id
                      }
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                        node.review_due
                          ? isSlate
                            ? "border-amber-700 bg-amber-950/60 text-amber-200"
                            : "border-amber-300 bg-amber-50 text-amber-900"
                          : isSlate
                          ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
                          : "border-emerald-200 bg-emerald-50 text-emerald-800"
                      }`}
                    >
                      <span>✓</span>
                      <span>{node.title}</span>
                      {node.review_due && (
                        <span className="text-[10px] font-bold">
                          (Review Due)
                        </span>
                      )}
                    </span>
                  ))}
                </div>
              )}
            </section>

            {/* DeltaMath-Style 60-Item Attempt Timeline */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold">
                  60-Item Attempt Timeline
                </h3>
                <span className={`text-xs ${mutedText}`}>
                  Showing {formatSaNumber(timelineItems.length)} most recent
                  attempts
                </span>
              </div>

              {timelineItems.length === 0 ? (
                <p className={`text-xs ${mutedText}`}>
                  No recorded attempts during the last {activeDetail.days} days.
                </p>
              ) : (
                <>
                  {/* Compact Visual Strip */}
                  <div
                    className="flex flex-wrap gap-1"
                    aria-label="Recent attempt outcome strip"
                  >
                    {timelineItems.map((att, idx) => {
                      const status = att.evaluation_status.toUpperCase();
                      const tileClass =
                        status === "CORRECT"
                          ? "bg-emerald-500"
                          : status === "FORMAT_INTERCEPT"
                          ? "bg-amber-400"
                          : "bg-rose-500";
                      return (
                        <span
                          key={att.attempt_id || `tile-${idx}`}
                          title={`${att.node_title || att.node_id} (KP ${
                            att.cognitive_level
                          }) · ${status}${
                            att.used_slip_retry ? " · Slip Retry" : ""
                          }${
                            att.raw_input ? ` · Entered: ${att.raw_input}` : ""
                          }`}
                          className={`inline-block h-3.5 w-3.5 rounded-xs ${tileClass}`}
                        />
                      );
                    })}
                  </div>

                  {/* Detailed Scrollable Timeline */}
                  <div
                    className={`max-h-64 overflow-y-auto rounded-xl border divide-y text-xs ${
                      isSlate
                        ? "border-slate-700 divide-slate-800"
                        : "border-slate-200 divide-slate-100"
                    }`}
                  >
                    {timelineItems.map((att, idx) => {
                      const status = att.evaluation_status.toUpperCase();
                      const statusBadge =
                        status === "CORRECT"
                          ? isSlate
                            ? "bg-emerald-950 text-emerald-300 border-emerald-700"
                            : "bg-emerald-50 text-emerald-800 border-emerald-200"
                          : status === "FORMAT_INTERCEPT"
                          ? isSlate
                            ? "bg-amber-950 text-amber-300 border-amber-700"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                          : isSlate
                          ? "bg-rose-950 text-rose-300 border-rose-700"
                          : "bg-rose-50 text-rose-800 border-rose-200";
                      const statusText =
                        status === "CORRECT"
                          ? "Correct"
                          : status === "FORMAT_INTERCEPT"
                          ? "Format Intercept"
                          : "Incorrect";
                      return (
                        <div
                          key={att.attempt_id || `row-${idx}`}
                          className="p-2.5 flex flex-col gap-1"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                              <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${statusBadge}`}
                              >
                                {statusText}
                              </span>
                              <span className="font-semibold truncate">
                                {att.node_title || att.node_id}
                              </span>
                              <span className="font-mono text-[10px] opacity-70">
                                KP {att.cognitive_level}
                              </span>
                              {att.socratic_recovered && (
                                <span className="rounded bg-indigo-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-600 dark:text-indigo-300">
                                  Socratic Recovery
                                </span>
                              )}
                              {att.used_slip_retry && (
                                <span
                                  className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                    isSlate
                                      ? "border-slate-600 bg-slate-800 text-slate-300"
                                      : "border-slate-200 bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  Slip Retry
                                </span>
                              )}
                            </div>
                            <span className={`text-[11px] ${mutedText}`}>
                              {formatSaDateTimeLabel(att.occurred_at)}
                            </span>
                          </div>

                          <div
                            className={`flex flex-wrap items-center gap-3 text-[11px] ${mutedText}`}
                          >
                            {att.raw_input && (
                              <span>
                                Input:{" "}
                                <code className="font-mono font-semibold">
                                  {att.raw_input}
                                </code>
                              </span>
                            )}
                            {att.response_time_ms !== null &&
                              att.response_time_ms !== undefined && (
                                <span>
                                  Time:{" "}
                                  {formatSaDurationSeconds(
                                    att.response_time_ms / 1000
                                  )}
                                </span>
                              )}
                            {att.hints_used !== undefined &&
                              att.hints_used > 0 && (
                                <span>
                                  Hints: {formatSaNumber(att.hints_used)}
                                </span>
                              )}
                            {att.error_category && (
                              <span>Category: {att.error_category}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>

            {/* Grade-Ceiling Override Form */}
            <section
              aria-label="Grade-Ceiling Override"
              className={`rounded-2xl border p-4 space-y-3.5 ${sectionBg}`}
            >
              <div>
                <h3 className="text-sm font-bold">
                  Strand Grade-Ceiling Override
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  Adjust the maximum CAPS grade ceiling for a specific macro
                  strand (Grades 4–12) to support extension or targeted revision.
                </p>
              </div>

              {/* Active Strand Overrides */}
              <div className="space-y-1.5">
                <p className={`text-[11px] font-semibold ${mutedText}`}>
                  Active Strand Overrides:
                </p>
                {activeDetail.strand_overrides.length === 0 ? (
                  <p className={`text-xs ${mutedText}`}>
                    No strand overrides set — currently using enrolled Grade{" "}
                    {activeDetail.enrolled_grade} across all strands.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {activeDetail.strand_overrides.map((ov) => (
                      <button
                        key={ov.macro_strand}
                        type="button"
                        onClick={() => {
                          if (isKnownOverrideStrand(ov.macro_strand)) {
                            handleSelectOverrideStrand(ov.macro_strand);
                          }
                        }}
                        title={
                          ov.updated_at
                            ? `Updated ${formatSaDateTimeLabel(ov.updated_at)} — click to edit`
                            : "Click to edit override"
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                          isSlate
                            ? "border-amber-700 bg-amber-950/60 text-amber-200 hover:border-amber-500"
                            : "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                        }`}
                      >
                        <span>{formatOverrideStrandLabel(ov.macro_strand)}</span>
                        <span className="rounded bg-amber-600/20 px-1.5 py-0.5 text-[10px] font-bold">
                          Grade {ov.override_max_grade}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={handleSaveOverride} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs font-semibold">
                    <span className={mutedText}>CAPS Macro Strand</span>
                    <select
                      value={overrideStrand}
                      onChange={(e) =>
                        handleSelectOverrideStrand(
                          e.target.value as GradeOverrideMacroStrand
                        )
                      }
                      className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium ${
                        isSlate
                          ? "border-slate-700 bg-slate-900 text-slate-100"
                          : "border-slate-300 bg-white text-slate-900"
                      }`}
                    >
                      {GRADE_OVERRIDE_STRAND_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1 text-xs font-semibold">
                    <span className={mutedText}>
                      Override Max Grade (4–12)
                    </span>
                    <select
                      value={overrideMaxGrade}
                      onChange={(e) =>
                        setOverrideMaxGrade(Number(e.target.value))
                      }
                      className={`w-full rounded-lg border px-2.5 py-2 text-xs font-medium ${
                        isSlate
                          ? "border-slate-700 bg-slate-900 text-slate-100"
                          : "border-slate-300 bg-white text-slate-900"
                      }`}
                    >
                      {GRADE_CEILING_OPTIONS.map((g) => (
                        <option key={g} value={g}>
                          Grade {g}
                          {g === activeDetail.enrolled_grade
                            ? " (Enrolled Grade)"
                            : g > activeDetail.enrolled_grade
                            ? " (Extension)"
                            : " (Revision)"}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={savingOverride}
                    className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer disabled:opacity-50"
                  >
                    {savingOverride ? "Saving..." : "Save Grade Override"}
                  </button>
                </div>

                {overrideFeedback && (
                  <div
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      overrideFeedback.type === "error"
                        ? isSlate
                          ? "border-rose-800 bg-rose-950/50 text-rose-200"
                          : "border-rose-200 bg-rose-50 text-rose-900"
                        : isSlate
                        ? "border-emerald-800 bg-emerald-950/50 text-emerald-200"
                        : "border-emerald-200 bg-emerald-50 text-emerald-900"
                    }`}
                  >
                    <p className="font-semibold">{overrideFeedback.message}</p>
                    {overrideFeedback.type === "success" &&
                      overrideFeedback.newlyUnlockedNodeIds &&
                      overrideFeedback.newlyUnlockedNodeIds.length > 0 && (
                        <div className="space-y-1 pt-0.5">
                          <p className="font-medium">
                            Newly unlocked CAPS topics (
                            {formatSaNumber(
                              overrideFeedback.newlyUnlockedNodeIds.length
                            )}
                            ):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {overrideFeedback.newlyUnlockedNodeIds.map(
                              (nid) => (
                                <code
                                  key={nid}
                                  className={`rounded border px-1.5 py-0.5 font-mono text-[11px] ${
                                    isSlate
                                      ? "border-emerald-700 bg-slate-900 text-emerald-200"
                                      : "border-emerald-300 bg-white text-emerald-900"
                                  }`}
                                >
                                  {nid}
                                </code>
                              )
                            )}
                          </div>
                        </div>
                      )}
                  </div>
                )}
              </form>
            </section>

            {/* Email-Ready Parent Summary */}
            <section
              aria-label="Email-Ready Parent Summary"
              className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}
            >
              <div>
                <h3 className="text-sm font-bold">
                  Email-Ready Parent Summary
                </h3>
                <p className={`text-xs ${mutedText}`}>
                  Review or personalise the subject and message below, then copy
                  it, open it in your mail app, or download a plain-text copy.
                </p>
              </div>

              <div className="space-y-2.5">
                <label className="block space-y-1 text-xs font-semibold">
                  <span className={mutedText}>
                    Parent / Guardian Email (Optional for Mail App)
                  </span>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="parent@example.co.za"
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs ${
                      isSlate
                        ? "border-slate-700 bg-slate-900 text-slate-100 placeholder:text-slate-500"
                        : "border-slate-300 bg-white text-slate-900 placeholder:text-slate-400"
                    }`}
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold">
                  <span className={mutedText}>Email Subject</span>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    className={`w-full rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      isSlate
                        ? "border-slate-700 bg-slate-900 text-slate-100"
                        : "border-slate-300 bg-white text-slate-900"
                    }`}
                  />
                </label>

                <label className="block space-y-1 text-xs font-semibold">
                  <span className={mutedText}>Email Body</span>
                  <textarea
                    rows={10}
                    value={emailBody}
                    onChange={(e) => setEmailBody(e.target.value)}
                    className={`w-full rounded-lg border px-3 py-2 text-xs leading-relaxed ${
                      isSlate
                        ? "border-slate-700 bg-slate-900 text-slate-100"
                        : "border-slate-300 bg-white text-slate-900"
                    }`}
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopyEmail}
                  className="rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer"
                >
                  {copiedEmail ? "Copied Email!" : "Copy Email"}
                </button>

                <a
                  href={mailtoHref}
                  className={`inline-flex items-center rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                    isSlate
                      ? "border-emerald-700 bg-emerald-950/70 text-emerald-200 hover:bg-emerald-900/80"
                      : "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  }`}
                >
                  Open in Mail App
                </a>

                <button
                  type="button"
                  onClick={handleDownloadTxt}
                  className={`rounded-lg border px-3.5 py-2 text-xs font-semibold transition cursor-pointer ${
                    isSlate
                      ? "border-slate-700 bg-slate-900 text-slate-200 hover:border-indigo-400"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Download .txt
                </button>
              </div>
            </section>
          </>
        ) : null}
      </aside>
    </div>
  );
};

export default LearnerDetailDrawer;
