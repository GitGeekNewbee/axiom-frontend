import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");

const GATES = [
  {
    name: "TypeScript Check",
    command: "npx tsc --noEmit",
  },
  {
    name: "ESLint Check",
    command: "npm run lint",
  },
  {
    name: "Next.js Webpack Build",
    command: "npm run build",
  },
];

function drainStdinNonBlocking() {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) {
      resolve(null);
      return;
    }

    const chunks = [];
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      process.stdin.removeAllListeners("data");
      process.stdin.removeAllListeners("end");
      process.stdin.removeAllListeners("error");
      if (typeof process.stdin.pause === "function") {
        process.stdin.pause();
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve(null);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve(null);
      }
    };

    const idleTimer = setTimeout(finish, 50);
    process.stdin.on("data", (chunk) => {
      clearTimeout(idleTimer);
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    });
    process.stdin.on("end", () => {
      clearTimeout(idleTimer);
      finish();
    });
    process.stdin.on("error", () => {
      clearTimeout(idleTimer);
      finish();
    });
  });
}

function verifyWebpackBuildScript() {
  const pkgPath = path.join(repoRoot, "package.json");
  const pkgRaw = fs.readFileSync(pkgPath, "utf8");
  const pkg = JSON.parse(pkgRaw);
  const buildScript = String(pkg?.scripts?.build ?? "");
  if (!buildScript.includes("--webpack") || buildScript.includes("--turbo")) {
    return `package.json scripts.build must stay pinned to "next build --webpack" (found "${buildScript}").`;
  }
  return null;
}

function summariseFailureOutput(stdout, stderr) {
  const combined = `${stdout ?? ""}\n${stderr ?? ""}`.trim();
  if (!combined) {
    return "Command exited with no output.";
  }
  const lines = combined.split(/\r?\n/).filter((line) => line.trim().length > 0);
  return lines.slice(-15).join("\n");
}

async function main() {
  await drainStdinNonBlocking();

  const buildPinError = verifyWebpackBuildScript();
  if (buildPinError) {
    const summary = `[Axiom Stop Gate] Failed at Build Pin Check: ${buildPinError}`;
    process.stderr.write(`${summary}\n`);
    process.stdout.write(
      `${JSON.stringify({ decision: "continue", reason: summary })}\n`,
    );
    process.exit(1);
  }

  for (const gate of GATES) {
    process.stderr.write(`[Axiom Stop Gate] Running ${gate.name} (${gate.command})...\n`);
    const result = spawnSync(gate.command, {
      cwd: repoRoot,
      shell: true,
      encoding: "utf8",
      stdio: "pipe",
      env: {
        ...process.env,
        CI: process.env.CI ?? "1",
      },
    });

    if (result.error || result.status !== 0) {
      const code = result.status ?? 1;
      const detail = result.error
        ? result.error.message
        : summariseFailureOutput(result.stdout, result.stderr);
      const summary = `[Axiom Stop Gate] Failed at ${gate.name} (\`${gate.command}\`, exit ${code}):\n${detail}`;
      process.stderr.write(`${summary}\n`);
      process.stdout.write(
        `${JSON.stringify({ decision: "continue", reason: summary })}\n`,
      );
      process.exit(code === 0 ? 1 : code);
    }
  }

  process.stderr.write(
    "[Axiom Stop Gate] All three frontend verification gates passed (tsc --noEmit, npm run lint, npm run build --webpack).\n",
  );
  process.stdout.write(`${JSON.stringify({ decision: "stop" })}\n`);
  process.exit(0);
}

main();
