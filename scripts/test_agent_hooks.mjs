import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

const safetyGuardPath = path.join(
  repoRoot,
  ".agents",
  "scripts",
  "axiom_safety_guard.mjs",
);
const stopGatePath = path.join(
  repoRoot,
  ".agents",
  "scripts",
  "axiom_stop_gate.mjs",
);
const hooksJsonPath = path.join(repoRoot, ".agents", "hooks.json");
const envJsonPath = path.join(repoRoot, ".agents", "environment.json");
const packageJsonPath = path.join(repoRoot, "package.json");

function invokeSafetyGuard(payload) {
  const result = spawnSync(process.execPath, [safetyGuardPath], {
    cwd: repoRoot,
    input: JSON.stringify(payload),
    encoding: "utf8",
  });

  assert.equal(
    result.status,
    0,
    `axiom_safety_guard.mjs must always exit 0 (got ${result.status}, stderr: ${result.stderr})`,
  );

  let parsed;
  try {
    parsed = JSON.parse(result.stdout.trim());
  } catch (err) {
    assert.fail(
      `axiom_safety_guard.mjs emitted invalid JSON: "${result.stdout}" (${err.message})`,
    );
  }
  return parsed;
}

function collectHookHandlers(hooksConfig) {
  const handlers = [];
  assert.ok(
    hooksConfig && typeof hooksConfig === "object" && !Array.isArray(hooksConfig),
    ".agents/hooks.json must be a JSON object",
  );

  for (const [hookName, spec] of Object.entries(hooksConfig)) {
    assert.ok(
      spec && typeof spec === "object",
      `Hook "${hookName}" must map to an object`,
    );

    for (const [eventName, entries] of Object.entries(spec)) {
      if (eventName === "enabled") continue;
      assert.ok(
        Array.isArray(entries),
        `Event "${eventName}" in "${hookName}" must be an array`,
      );

      for (const entry of entries) {
        if (Array.isArray(entry.hooks)) {
          for (const handler of entry.hooks) {
            handlers.push({
              hookName,
              eventName,
              matcher: entry.matcher,
              handler,
            });
          }
        } else {
          handlers.push({
            hookName,
            eventName,
            matcher: null,
            handler: entry,
          });
        }
      }
    }
  }

  return handlers;
}

function verifyHooksJson() {
  assert.ok(fs.existsSync(hooksJsonPath), ".agents/hooks.json must exist");
  assert.ok(fs.existsSync(safetyGuardPath), "axiom_safety_guard.mjs must exist");
  assert.ok(fs.existsSync(stopGatePath), "axiom_stop_gate.mjs must exist");

  const raw = fs.readFileSync(hooksJsonPath, "utf8");
  assert.ok(
    !/cmd\s*\/c/i.test(raw),
    ".agents/hooks.json must not contain Windows-only `cmd /c` invocations",
  );
  assert.ok(
    !/\.cmd\b/i.test(raw),
    ".agents/hooks.json must not hardcode `.cmd` wrappers",
  );

  const parsed = JSON.parse(raw);
  const handlers = collectHookHandlers(parsed);
  assert.ok(
    handlers.length >= 2,
    "Expected at least PreToolUse and Stop hook handlers in .agents/hooks.json",
  );

  for (const { hookName, eventName, handler } of handlers) {
    assert.equal(
      typeof handler.command,
      "string",
      `Handler in ${hookName}.${eventName} must define a string command`,
    );
    assert.ok(
      Number.isInteger(handler.timeout) && handler.timeout > 0,
      `Handler in ${hookName}.${eventName} must have a positive integer timeout (got ${handler.timeout})`,
    );
  }

  const preToolHandler = handlers.find(
    (item) =>
      item.eventName === "PreToolUse" &&
      item.matcher === "run_command" &&
      item.handler.command === "node .agents/scripts/axiom_safety_guard.mjs",
  );
  assert.ok(
    preToolHandler,
    "Expected PreToolUse hook matching `run_command` wired to `node .agents/scripts/axiom_safety_guard.mjs`",
  );
  assert.equal(preToolHandler.handler.timeout, 15);

  const stopHandler = handlers.find(
    (item) =>
      item.eventName === "Stop" &&
      item.handler.command === "node .agents/scripts/axiom_stop_gate.mjs",
  );
  assert.ok(
    stopHandler,
    "Expected Stop hook wired to `node .agents/scripts/axiom_stop_gate.mjs`",
  );
  assert.equal(stopHandler.handler.timeout, 180);
}

function verifySafetyGuardDecisions() {
  const allowedCommands = [
    "npm run build",
    "npx tsc --noEmit",
    "npm run lint",
    "git push origin feat/stage0",
    "git push -u origin chore/cloud-mobile-factory-prep",
    "git fetch origin && git checkout main && git pull origin main && git checkout -b feat/stage1",
    'gh pr create --base main --head chore/cloud-mobile-factory-prep --title "Chore" --body "Blocks vercel --prod and --turbopack"',
  ];

  for (const cmd of allowedCommands) {
    const nestedOut = invokeSafetyGuard({
      hookEventName: "PreToolUse",
      toolCall: {
        name: "run_command",
        args: { CommandLine: cmd },
      },
    });
    assert.equal(
      nestedOut.decision,
      "allow",
      `Expected nested CommandLine "${cmd}" to be allowed, got: ${JSON.stringify(nestedOut)}`,
    );

    const flatOut = invokeSafetyGuard({ command: cmd });
    assert.equal(
      flatOut.decision,
      "allow",
      `Expected flat command "${cmd}" to be allowed, got: ${JSON.stringify(flatOut)}`,
    );
  }

  const blockedCommands = [
    "git push origin main",
    "git push origin master",
    "git push -f origin main",
    "git push --force origin main",
    "git push origin HEAD:main",
    "git checkout main && git merge feat/stage0",
    "gh pr merge 42 --squash",
    "vercel --prod",
    "gcloud run deploy axiom-frontend",
    "next build --turbopack",
    "next dev --turbo",
  ];

  for (const cmd of blockedCommands) {
    const nestedOut = invokeSafetyGuard({
      hookEventName: "PreToolUse",
      toolCall: {
        name: "run_command",
        args: { CommandLine: cmd },
      },
    });
    assert.equal(
      nestedOut.decision,
      "deny",
      `Expected nested CommandLine "${cmd}" to be denied, got: ${JSON.stringify(nestedOut)}`,
    );
    assert.ok(
      typeof nestedOut.reason === "string" && nestedOut.reason.trim().length > 0,
      `Denied command "${cmd}" must include a non-empty reason`,
    );

    const flatOut = invokeSafetyGuard({ command: cmd });
    assert.equal(
      flatOut.decision,
      "deny",
      `Expected flat command "${cmd}" to be denied, got: ${JSON.stringify(flatOut)}`,
    );
  }
}

function verifyBaselinePreservation() {
  assert.ok(
    fs.existsSync(envJsonPath),
    ".agents/environment.json must remain intact",
  );
  const envJson = JSON.parse(fs.readFileSync(envJsonPath, "utf8"));
  assert.equal(
    typeof envJson.install,
    "string",
    ".agents/environment.json must retain its install command",
  );

  const pkg = JSON.parse(fs.readFileSync(packageJsonPath, "utf8"));
  assert.equal(
    pkg?.scripts?.build,
    "next build --webpack",
    'package.json scripts.build must remain pinned to "next build --webpack"',
  );
}

verifyHooksJson();
verifySafetyGuardDecisions();
verifyBaselinePreservation();

process.stdout.write(
  "All Axiom agent hook and baseline verification checks passed.\n",
);
