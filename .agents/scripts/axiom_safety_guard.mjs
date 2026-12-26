import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");

const PROTECTED_BRANCHES = new Set(["main", "master"]);
const PROTECTED_REFS = new Set([
  "main",
  "master",
  "refs/heads/main",
  "refs/heads/master",
]);

function emitDecision(decision, reason) {
  const output = reason ? { decision, reason } : { decision };
  process.stdout.write(`${JSON.stringify(output)}\n`);
  process.exit(0);
}

async function readStdinText() {
  if (process.stdin.isTTY) {
    return "";
  }
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function extractCommandLine(payload) {
  if (!payload || typeof payload !== "object") {
    return "";
  }

  let toolArgs =
    payload.toolCall?.args ??
    payload.toolCall?.arguments ??
    payload.tool_input ??
    payload.input ??
    payload.args ??
    null;

  if (typeof toolArgs === "string") {
    try {
      toolArgs = JSON.parse(toolArgs);
    } catch {
      return toolArgs;
    }
  }

  const candidates = [
    toolArgs?.CommandLine,
    toolArgs?.commandLine,
    toolArgs?.command,
    toolArgs?.cmd,
    payload.toolCall?.CommandLine,
    payload.toolCall?.commandLine,
    payload.toolCall?.command,
    payload.CommandLine,
    payload.commandLine,
    payload.command,
    payload.cmd,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate;
    }
  }
  return "";
}

function detectGitBranch(startDir) {
  let current = path.resolve(startDir || repoRoot);
  while (true) {
    const gitEntry = path.join(current, ".git");
    try {
      const stat = fs.statSync(gitEntry);
      let headPath = null;
      if (stat.isDirectory()) {
        headPath = path.join(gitEntry, "HEAD");
      } else if (stat.isFile()) {
        const pointer = fs.readFileSync(gitEntry, "utf8").trim();
        const match = /^gitdir:\s*(.+)$/i.exec(pointer);
        if (match) {
          headPath = path.resolve(current, match[1], "HEAD");
        }
      }
      if (headPath && fs.existsSync(headPath)) {
        const head = fs.readFileSync(headPath, "utf8").trim();
        const refMatch = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
        return refMatch ? refMatch[1] : null;
      }
    } catch {
      // Continue walking up to locate .git if present.
    }
    const parent = path.dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

/**
 * Splits a shell command line into ordered command segments and unquoted tokens,
 * while extracting any `$(...)` command substitutions outside single quotes.
 */
function parseShellSegments(commandLine) {
  const segments = [];
  const substitutions = [];
  let currentSegment = [];
  let currentToken = "";
  let tokenStarted = false;
  let quote = null;

  const flushToken = () => {
    if (tokenStarted) {
      currentSegment.push(currentToken);
      currentToken = "";
      tokenStarted = false;
    }
  };

  const flushSegment = () => {
    flushToken();
    if (currentSegment.length > 0) {
      segments.push(currentSegment);
      currentSegment = [];
    }
  };

  for (let i = 0; i < commandLine.length; i += 1) {
    const ch = commandLine[i];
    const next = commandLine[i + 1] ?? "";

    if (quote === "'") {
      if (ch === "'") {
        quote = null;
      } else {
        currentToken += ch;
      }
      continue;
    }

    if (quote === '"') {
      if (ch === "\\" && (next === '"' || next === "\\" || next === "$")) {
        currentToken += next;
        i += 1;
        continue;
      }
      if (ch === "$" && next === "(") {
        const sub = extractParenContent(commandLine, i + 2);
        if (sub) {
          substitutions.push(sub.content);
          currentToken += `$(${sub.content})`;
          i = sub.endIndex;
          continue;
        }
      }
      if (ch === '"') {
        quote = null;
      } else {
        currentToken += ch;
      }
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      tokenStarted = true;
      continue;
    }

    if (ch === "\\" && next === "\n") {
      i += 1;
      continue;
    }

    if (ch === "\\" && (next === " " || next === '"' || next === "'" || next === ";" || next === "&" || next === "|")) {
      tokenStarted = true;
      currentToken += next;
      i += 1;
      continue;
    }

    if (ch === "$" && next === "(") {
      const sub = extractParenContent(commandLine, i + 2);
      if (sub) {
        substitutions.push(sub.content);
        tokenStarted = true;
        currentToken += `$(${sub.content})`;
        i = sub.endIndex;
        continue;
      }
    }

    if (ch === "\n" || ch === "\r" || ch === ";") {
      flushSegment();
      continue;
    }

    if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
      flushSegment();
      i += 1;
      continue;
    }

    if (ch === "|") {
      flushSegment();
      continue;
    }

    if (ch === "&") {
      const prev = i > 0 ? commandLine[i - 1] : "";
      if (prev !== ">" && prev !== "<" && next !== ">") {
        flushSegment();
        continue;
      }
    }

    if (ch === " " || ch === "\t") {
      flushToken();
      continue;
    }

    tokenStarted = true;
    currentToken += ch;
  }

  flushSegment();
  return { segments, substitutions };
}

function extractParenContent(source, startIdx) {
  let depth = 1;
  let quote = null;
  for (let i = startIdx; i < source.length; i += 1) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < source.length) {
        i += 1;
        continue;
      }
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "(") {
      depth += 1;
    } else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return {
          content: source.slice(startIdx, i),
          endIndex: i,
        };
      }
    }
  }
  return null;
}

function normalizeExecutableName(token) {
  const normalized = token.replace(/\\/g, "/");
  const base = path.posix.basename(normalized);
  return base.replace(/\.(exe|cmd|bat|ps1)$/i, "").toLowerCase();
}

function isProtectedPushRef(refspec) {
  const cleaned = refspec.replace(/^\+/, "");
  if (cleaned.includes(":")) {
    const destination = cleaned.split(":").pop() ?? "";
    return PROTECTED_REFS.has(destination);
  }
  return PROTECTED_REFS.has(cleaned);
}

function parseGitCommand(args) {
  const valueFlags = new Set([
    "-C",
    "-c",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--super-prefix",
    "--config-env",
  ]);
  let i = 0;
  while (i < args.length) {
    const token = args[i];
    if (!token.startsWith("-")) {
      return { subcommand: token, subArgs: args.slice(i + 1) };
    }
    if (valueFlags.has(token)) {
      i += 2;
      continue;
    }
    i += 1;
  }
  return { subcommand: "", subArgs: [] };
}

function inspectGitSegment(subcommand, subArgs, state) {
  if (subcommand === "push") {
    const flagsWithValue = new Set([
      "--repo",
      "--receive-pack",
      "--exec",
      "-o",
      "--push-option",
    ]);
    const flags = [];
    const positional = [];

    for (let i = 0; i < subArgs.length; i += 1) {
      const token = subArgs[i];
      if (token === "--") {
        positional.push(...subArgs.slice(i + 1));
        break;
      }
      if (flagsWithValue.has(token)) {
        flags.push(token);
        i += 1;
        continue;
      }
      if (token.startsWith("-")) {
        flags.push(token);
        continue;
      }
      positional.push(token);
    }

    if (flags.includes("--all") || flags.includes("--mirror")) {
      return "Pushing `--all` or `--mirror` is prohibited because it updates `main`/`master`. Push an explicit feature branch instead.";
    }

    const refspecs = positional.slice(1);
    for (const ref of refspecs) {
      if (isProtectedPushRef(ref)) {
        return "Direct or force pushes to `main` or `master` are prohibited. Push a feature branch and open a Pull Request instead.";
      }
    }

    if (positional.length === 1 && isProtectedPushRef(positional[0])) {
      return "Direct pushes targeting `main` or `master` are prohibited. Push a feature branch and open a Pull Request instead.";
    }

    if (positional.length <= 1 && state.currentBranch && PROTECTED_BRANCHES.has(state.currentBranch)) {
      return `Pushing without an explicit feature branch refspec while on \`${state.currentBranch}\` is prohibited. Switch to a feature branch first.`;
    }

    return null;
  }

  if (subcommand === "checkout" || subcommand === "switch") {
    for (let i = 0; i < subArgs.length; i += 1) {
      const token = subArgs[i];
      if ((token === "-B" || token === "-C") && PROTECTED_BRANCHES.has(subArgs[i + 1] ?? "")) {
        return `Force-resetting \`${subArgs[i + 1]}\` is prohibited.`;
      }
      if (token === "-b" || token === "-c" || token === "--orphan") {
        const createdBranch = subArgs[i + 1];
        if (createdBranch) {
          state.currentBranch = createdBranch;
        }
        return null;
      }
    }

    if (!subArgs.includes("--")) {
      const target = subArgs.find((arg) => !arg.startsWith("-"));
      if (target) {
        state.currentBranch = target;
      }
    }
    return null;
  }

  if (subcommand === "branch") {
    const forceFlags = new Set(["-f", "--force", "-M", "-D"]);
    const hasForce = subArgs.some((arg) => forceFlags.has(arg));
    const targetsProtected = subArgs.some((arg) => PROTECTED_BRANCHES.has(arg));
    if (hasForce && targetsProtected) {
      return "Force-modifying or deleting `main` or `master` is prohibited.";
    }
    return null;
  }

  if (subcommand === "merge") {
    if (subArgs.includes("--abort") || subArgs.includes("--quit")) {
      return null;
    }
    if (state.currentBranch && PROTECTED_BRANCHES.has(state.currentBranch)) {
      return `Merging into \`${state.currentBranch}\` is prohibited. Open a Pull Request for review instead.`;
    }
    return null;
  }

  if (subcommand === "fetch") {
    for (const arg of subArgs) {
      if (!arg.startsWith("-") && arg.includes(":") && isProtectedPushRef(arg)) {
        return "Fast-forwarding local `main` or `master` via refspec fetch is prohibited.";
      }
    }
  }

  return null;
}

function inspectSegment(tokens, state, depth) {
  if (tokens.length === 0 || depth > 5) {
    return null;
  }

  const envVars = [];
  let idx = 0;
  while (idx < tokens.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx])) {
    envVars.push(tokens[idx]);
    idx += 1;
  }

  for (const assignment of envVars) {
    if (/^(NEXT_)?TURBOPACK=(1|true)$/i.test(assignment)) {
      return "Turbopack is prohibited in axiom-frontend. Use webpack (`npm run build` / `next build --webpack`).";
    }
  }

  const wrappers = new Set(["sudo", "env", "command", "nohup", "time"]);
  while (idx < tokens.length && wrappers.has(normalizeExecutableName(tokens[idx]))) {
    idx += 1;
    while (idx < tokens.length && (tokens[idx].startsWith("-") || /^[A-Za-z_][A-Za-z0-9_]*=/.test(tokens[idx]))) {
      idx += 1;
    }
  }

  if (idx >= tokens.length) {
    return null;
  }

  const exe = normalizeExecutableName(tokens[idx]);
  const args = tokens.slice(idx + 1);

  // Recursively inspect inline shell invocations such as `bash -c "..."` or `cmd /c "..."`.
  if (["sh", "bash", "zsh", "dash"].includes(exe)) {
    for (let i = 0; i < args.length; i += 1) {
      const arg = args[i];
      if ((arg === "-c" || /^-[a-zA-Z]*c$/.test(arg)) && typeof args[i + 1] === "string") {
        const nestedReason = evaluateCommandLine(args[i + 1], state, depth + 1);
        if (nestedReason) {
          return nestedReason;
        }
      }
    }
  } else if (exe === "cmd") {
    const cIdx = args.findIndex((arg) => /^\/[cC]$/.test(arg));
    if (cIdx !== -1 && args.length > cIdx + 1) {
      const nestedReason = evaluateCommandLine(args.slice(cIdx + 1).join(" "), state, depth + 1);
      if (nestedReason) {
        return nestedReason;
      }
    }
  } else if (exe === "powershell" || exe === "pwsh") {
    const cIdx = args.findIndex((arg) => /^-(c|command)$/i.test(arg));
    if (cIdx !== -1 && typeof args[cIdx + 1] === "string") {
      const nestedReason = evaluateCommandLine(args[cIdx + 1], state, depth + 1);
      if (nestedReason) {
        return nestedReason;
      }
    }
  }

  // Rule 1: Git operations (push to main/master, merge into main/master).
  if (exe === "git") {
    const { subcommand, subArgs } = parseGitCommand(args);
    return inspectGitSegment(subcommand, subArgs, state);
  }

  // Rule 2: GitHub CLI PR merges (`gh pr merge`).
  if (exe === "gh") {
    const nonFlags = args.filter((arg) => !arg.startsWith("-"));
    if (nonFlags[0] === "pr" && nonFlags[1] === "merge") {
      return "Merging Pull Requests via `gh pr merge` is prohibited. Leave the PR open for review instead.";
    }
    return null;
  }

  // Rule 3: Production deployments (`vercel --prod`, `gcloud run deploy`).
  const invokesVercel =
    exe === "vercel" ||
    (["npx", "bunx", "pnpx", "npm", "pnpm", "yarn"].includes(exe) &&
      args.some((arg) => normalizeExecutableName(arg) === "vercel"));

  if (invokesVercel) {
    const isProd = args.some(
      (arg, i) =>
        arg === "--prod" ||
        arg === "--production" ||
        arg === "--target=production" ||
        (arg === "--target" && args[i + 1] === "production"),
    );
    if (isProd) {
      return "Production deployments (`vercel --prod`) are prohibited. Push a feature branch for an automatic Vercel Preview deployment.";
    }
  }

  if (exe === "gcloud") {
    const runIdx = args.indexOf("run");
    const deployIdx = args.indexOf("deploy");
    if (runIdx !== -1 && deployIdx > runIdx) {
      return "Production deployments (`gcloud run deploy`) are prohibited in cloud sandboxes.";
    }
  }

  // Rule 4: Turbopack flags (`--turbo`, `--turbopack`).
  const safeTextCommands = new Set(["echo", "printf", "cat", "grep", "rg"]);
  if (!safeTextCommands.has(exe)) {
    const hasTurbopackFlag = args.some(
      (arg) =>
        arg === "--turbo" ||
        arg === "--turbopack" ||
        arg.startsWith("--turbo=") ||
        arg.startsWith("--turbopack="),
    );
    if (hasTurbopackFlag) {
      return "Turbopack (`--turbo` / `--turbopack`) is prohibited in axiom-frontend. Keep builds pinned to `next build --webpack`.";
    }
  }

  return null;
}

function evaluateCommandLine(commandLine, state, depth = 0) {
  const { segments, substitutions } = parseShellSegments(commandLine);

  for (const sub of substitutions) {
    const reason = evaluateCommandLine(sub, state, depth + 1);
    if (reason) {
      return reason;
    }
  }

  for (const segment of segments) {
    const reason = inspectSegment(segment, state, depth);
    if (reason) {
      return reason;
    }
  }

  return null;
}

async function main() {
  let raw = "";
  try {
    raw = await readStdinText();
  } catch {
    emitDecision("allow");
    return;
  }

  if (!raw.trim()) {
    emitDecision("allow");
    return;
  }

  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch {
    emitDecision("allow");
    return;
  }

  const commandLine = extractCommandLine(payload);
  if (!commandLine) {
    emitDecision("allow");
    return;
  }

  const workingDir = typeof payload?.cwd === "string" && payload.cwd ? payload.cwd : repoRoot;
  const state = {
    currentBranch: detectGitBranch(workingDir),
  };

  const denyReason = evaluateCommandLine(commandLine, state);
  if (denyReason) {
    emitDecision("deny", denyReason);
    return;
  }

  emitDecision("allow");
}

main();
