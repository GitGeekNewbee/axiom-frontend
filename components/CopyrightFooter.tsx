"use client";

import React, { useEffect, useState } from "react";
import { useWorkspaceTheme } from "./notebook/theme";

export const CopyrightFooter: React.FC = () => {
  const [theme] = useWorkspaceTheme();
  const isSlate = theme === "slate";
  const [modalOpen, setModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!modalOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [modalOpen]);

  return (
    <>
      <footer
        className={`no-print w-full border-t px-4 py-4 text-xs ${
          isSlate
            ? "border-slate-800 bg-slate-950 text-slate-400"
            : "border-slate-200 bg-white text-slate-500"
        }`}
      >
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-2 text-center sm:flex-row sm:text-left">
          <p className="leading-relaxed">
            © 2026–2027 Hagan Nash. All rights reserved. Authorised for free
            internal use at Harvest Combined School only. Strictly not for
            resale, private tutoring, or redistribution.
          </p>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={`shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition cursor-pointer ${
              isSlate
                ? "border-slate-700 bg-slate-900 text-slate-300 hover:border-indigo-500 hover:text-white"
                : "border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300 hover:text-indigo-700"
            }`}
          >
            Copyright &amp; Terms
          </button>
        </div>
      </footer>

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="axiom-copyright-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
        >
          <div
            className={`w-full max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl border p-5 sm:p-6 shadow-xl space-y-4 ${
              isSlate
                ? "border-slate-700 bg-slate-900 text-slate-100"
                : "border-slate-200 bg-white text-slate-900"
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-current/10 pb-3">
              <div>
                <h2
                  id="axiom-copyright-modal-title"
                  className="text-base sm:text-lg font-bold leading-snug"
                >
                  Copyright Notice &amp; Educational Licence
                </h2>
                <p
                  className={`mt-0.5 text-xs ${
                    isSlate ? "text-slate-400" : "text-slate-500"
                  }`}
                >
                  Republic of South Africa · Copyright Act 98 of 1978
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close copyright notice"
                className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  isSlate
                    ? "border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700"
                    : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100"
                }`}
              >
                Close
              </button>
            </div>

            <div
              className={`space-y-3 text-xs sm:text-sm leading-relaxed ${
                isSlate ? "text-slate-300" : "text-slate-700"
              }`}
            >
              <section className="space-y-1">
                <h3
                  className={`font-bold ${
                    isSlate ? "text-slate-100" : "text-slate-900"
                  }`}
                >
                  Intellectual Property &amp; Moral Rights
                </h3>
                <p>
                  All software, problem generators, curriculum blueprints,
                  worked examples, mathematical lesson notes, diagrams,
                  diagnostic rules, and interface designs in this platform are
                  the exclusive intellectual property of{" "}
                  <strong>Hagan Nash</strong> (© 2026–2027), protected under
                  the South African{" "}
                  <strong>Copyright Act 98 of 1978</strong>, as amended,
                  including all moral rights asserted under{" "}
                  <strong>Section 20</strong> of the Act.
                </p>
              </section>

              <section className="space-y-1">
                <h3
                  className={`font-bold ${
                    isSlate ? "text-slate-100" : "text-slate-900"
                  }`}
                >
                  Limited Educational Licence
                </h3>
                <p>
                  Hagan Nash grants a limited, non-exclusive, non-transferable,
                  revocable, royalty-free educational licence strictly to{" "}
                  <strong>Harvest Combined School</strong>, its authorised
                  educators, and its currently enrolled learners solely for
                  internal classroom instruction and personal home study.
                </p>
              </section>

              <section className="space-y-1">
                <h3
                  className={`font-bold ${
                    isSlate ? "text-slate-100" : "text-slate-900"
                  }`}
                >
                  Prohibited Uses
                </h3>
                <p>
                  Without the prior written permission of Hagan Nash, no part of
                  this platform or its educational content may be reproduced,
                  adapted, copied, scraped, re-uploaded, redistributed, sold, or
                  used for paid or private tutoring, commercial coaching, or
                  instruction at any external school or institution.
                </p>
              </section>
            </div>

            <div className="flex justify-end border-t border-current/10 pt-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500 cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default CopyrightFooter;
