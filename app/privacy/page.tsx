import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | Axiom Mathematics",
  description:
    "Privacy and POPIA notice for Harvest Combined School's Axiom Mathematics platform.",
};

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-slate-50 px-4 py-12 text-slate-800">
      <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
        <div className="mb-6">
          <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            Harvest Combined School
          </span>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            Axiom Mathematics Privacy Policy
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Effective date: January 2027
          </p>
        </div>

        <div className="space-y-6 text-sm leading-6 text-slate-700">
          <section>
            <h2 className="text-base font-semibold text-slate-900">
              1. Purpose and Authorised Use
            </h2>
            <p className="mt-1">
              Axiom Mathematics is an internal educational platform provided free
              of charge for Harvest Combined School learners and educators.
              Access is restricted strictly to authorised{" "}
              <span className="font-medium">@harvestschools.org.za</span> Google
              Workspace accounts.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">
              2. Information We Collect
            </h2>
            <p className="mt-1">
              When you sign in with your school Google account, Axiom collects
              only the minimum information needed to run the learning programme:
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                Basic Google Workspace identity details: your name, school email
                address, and Google account identifier.
              </li>
              <li>
                Learning activity: Grade 9 mathematics practice responses,
                mastery progress, review intervals, and practice streaks.
              </li>
            </ul>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">
              3. How Information Is Used
            </h2>
            <p className="mt-1">
              Your information is used solely to authenticate your school
              account, adapt mathematics exercises to your current level, and
              support classroom teaching at Harvest Combined School. Learner
              data is never sold, rented, used for advertising, or shared with
              third-party marketers.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">
              4. Storage and Security
            </h2>
            <p className="mt-1">
              Platform data is transmitted over encrypted HTTPS connections and
              stored in managed cloud infrastructure (Google Cloud Run, Vercel,
              and Neon PostgreSQL) with domain-restricted authentication.
            </p>
          </section>

          <section>
            <h2 className="text-base font-semibold text-slate-900">
              5. POPIA Compliance and Contact
            </h2>
            <p className="mt-1">
              Personal information is processed in accordance with South
              Africa&apos;s Protection of Personal Information Act (POPIA).
              Learners, parents, or educators who wish to request access to,
              correction of, or deletion of stored learning records may contact
              the school&apos;s Information Officer at{" "}
              <a
                href="mailto:principal@harvestschools.org.za"
                className="font-medium text-indigo-700 underline"
              >
                principal@harvestschools.org.za
              </a>
              .
            </p>
          </section>
        </div>

        <div className="mt-8 border-t border-slate-200 pt-6">
          <Link
            href="/"
            className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Return to Axiom Sign-In
          </Link>
        </div>
      </div>
    </main>
  );
}