---
name: axiom-cloud-factory
description: >-
  Autonomous Antigravity Cloud and Antigravity Mobile workflow for axiom-frontend.
  Use this skill whenever implementing features, fixes, UX refinements, or chores
  in axiom-frontend so branch hygiene, South African CAPS classroom standards,
  360 px mobile-first layout rules, webpack build gates, and the Mobile Checkpoint
  Card are consistently enforced.
---

# Axiom Cloud Factory Workflow

Follow this runbook for every autonomous cloud task and mobile-supervised task in `axiom-frontend`.

## 1. Clean Branch Hygiene

1. Always synchronise with `origin/main` before making any edits:
   ```bash
   git fetch origin
   git checkout main && git pull origin main
   ```
2. Create a scoped feature branch (`feat/<topic>`, `fix/<topic>`, or `chore/<topic>`):
   ```bash
   git checkout -b feat/<short-slug>
   ```
3. Never commit to, merge into, or push directly to `main` or `master`.
4. Leave Pull Requests open against `main` for human review; never merge PRs autonomously.

## 2. Non-Negotiable Frontend & Classroom UX Standards

- **Mobile-First Layout (`360 px`):** Design and verify every learner and teacher screen at a `360 px` viewport width first, with zero horizontal overflow and comfortable touch targets.
- **Calm Title Case Headings:** Use calm Title Case for headings, badges, and labels. Do **not** add Tailwind `uppercase` utility classes, and never write all-caps words in UI copy (only genuine acronyms such as CAPS, UX, API, UI, SA, and PR remain capitalised).
- **South African Language & Number Conventions:**
  - Use South African / British English spelling (`programme`, `analyse`, `finalise`, `categorise`, `normalise`, `colour`, `practise`/`practice`).
  - Format displayed decimals with the South African decimal comma (for example, `12,5%` or `3,75` rather than `12.5%`).
  - Refer to school staff as `teachers` or `educators` (never `colleagues`).
- **Webpack Build Pin:** Keep `package.json` `"build"` pinned to `next build --webpack`. Never invoke Next.js with `--turbo` or `--turbopack`.
- **Preview-Only Cloud Posture:** Never run `vercel --prod` or `gcloud run deploy`, and never store production tokens in cloud sandboxes. Pushing a feature branch to GitHub automatically triggers a Vercel Preview deployment for `360 px` mobile inspection.

## 3. Baseline Contracts (`v0.5-prebeta-classroom-ux`)

Preserve all established classroom UX contracts unless a prompt explicitly scopes an approved update:

- `lib/capsStrand.ts` Grade 9 strand label `"Patterns, Functions and Algebra"`.
- `PrintStudioTab.tsx` Workbook Mode layout and print behaviour.
- `LearnerLeaderboardCard.tsx` 3-window leaderboard presentation.
- `LearnerDashboard.tsx` `360 px` mobile-first layout.
- `GeometryDiagram.tsx` pattern and geometry diagram rendering.
- `LessonPlayer.tsx` and `StatementReasonPicker.tsx` `(pointer: fine)` gating around `.focus()` calls so mobile virtual keyboards do not jump unexpectedly.
- `GoogleSignInGate.tsx` `@harvestschools.org.za` domain restriction.
- `CopyrightFooter.tsx` attribution footer.
- `.agents/environment.json` and `.agents/hooks.json` workspace automation files.

## 4. Deterministic Verification Gates

Before committing or opening a Pull Request, run all three checks from the repository root and confirm zero errors (also enforced automatically by `.agents/scripts/axiom_stop_gate.mjs`):

1. `npx tsc --noEmit`
2. `npm run lint`
3. `npm run build` (`next build --webpack`)

Confirm `git status` is clean of temporary scratch files before staging changes.

## 5. Mandatory Mobile Checkpoint Card

End **every** completed or blocked run with this concise card formatted for rapid review on Antigravity Mobile:

```markdown
### Mobile Checkpoint Card

- **Status:** `Ready for Review` (or `Blocked — Needs Decision`)
- **Branch & Preview:** `<branch-name>` — [PR #<number>](<pr-url>) (Vercel Preview builds automatically on push for `360 px` mobile inspection)
- **Summary:**
  - <Concrete change 1>
  - <Concrete change 2>
  - <Concrete change 3>
- **Gate Scorecard:**

| Gate | Command | Result |
| :--- | :--- | :--- |
| TypeScript | `npx tsc --noEmit` | Pass |
| Lint | `npm run lint` | Pass |
| Webpack Build | `npm run build` (`next build --webpack`) | Pass |

- **Next Decision Needed:**
  1. **Approve & Merge PR:** Inspect the Vercel Preview at `360 px` and merge on GitHub.
  2. **Request Iteration:** Reply with any UI or copy adjustments needed on this branch.
```
