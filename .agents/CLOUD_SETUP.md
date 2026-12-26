# Axiom Frontend Cloud & Mobile Setup

This reference describes how `axiom-frontend` runs autonomously in **Antigravity Cloud** Linux sandboxes while remaining compatible with local Windows PowerShell development and **Antigravity Mobile** oversight.

## 1. Cloud Environment Bootstrap (`.agents/environment.json`)

When a new Antigravity Cloud VM boots for this repository, `.agents/environment.json` runs automatically in the repository root:

- Ensures `/opt/nvm/current/bin` is persisted on `PATH` for non-interactive shells when present.
- Verifies `node` and `npm` versions.
- Runs `npm ci --no-audit --no-fund` so TypeScript, ESLint, and Next.js dependencies are ready before Turn 1.

Preserve `.agents/environment.json` intact across branches so cloud containers start deterministically.

## 2. Cross-Platform Lifecycle Hooks (`.agents/hooks.json`)

All hooks are written using standard-library Node.js (`.mjs`) with zero extra npm dependencies and zero Windows-only shell wrappers (`cmd /c` or `.cmd` paths). They execute identically on Linux cloud VMs and local Windows machines:

- **`PreToolUse` Safety Guard (`.agents/scripts/axiom_safety_guard.mjs`, timeout `15` seconds):**
  - Matches `run_command` tool calls and inspects the command payload from `stdin`.
  - Always exits `0` with strict JSON on `stdout` (`{"decision":"allow"}` or `{"decision":"deny","reason":"..."}`).
  - Blocks direct or force pushes to `main`/`master`, merges into `main`/`master` (including `gh pr merge`), production deployments (`vercel --prod`, `gcloud run deploy`), and Turbopack flags (`--turbo`, `--turbopack`).
- **`Stop` Deterministic Gate (`.agents/scripts/axiom_stop_gate.mjs`, timeout `180` seconds):**
  - Resolves the repository root dynamically via `import.meta.url`.
  - Runs `npx tsc --noEmit`, `npm run lint`, and `npm run build` (`next build --webpack`) sequentially before allowing a run to finalise.
  - Exits non-zero with a concise failure summary if any check fails, and exits `0` when all three gates pass.

To validate the hook infrastructure locally or in CI, run:

```bash
node scripts/test_agent_hooks.mjs
```

## 3. Mobile Review with Vercel Preview URLs

- Every feature branch pushed to GitHub (`feat/...`, `fix/...`, `chore/...`) automatically triggers a **Vercel Preview** build via the GitHub integration.
- Reviewers on **Antigravity Mobile** open the Pull Request link from the **Mobile Checkpoint Card**, follow the Vercel bot's Preview URL on their phone, and verify learner and teacher flows directly at a `360 px` mobile viewport before merging.

## 4. Production Credential Isolation

- **No production tokens in cloud sandboxes:** Do not add `VERCEL_TOKEN`, production service-account keys, or production deployment secrets to Antigravity Cloud environments.
- Cloud agents work strictly on feature branches and Pull Requests; production releases happen only when a reviewed PR is merged into `main` on GitHub.
