#!/usr/bin/env node
/**
 * Stage 3 Pre-Pilot QA Pipeline — Mobile UX & Network Data-Usage Audit
 *
 * Audits axiom-frontend on a locked 360 × 800 budget Android phone profile
 * (DPR 2, touch-enabled) against local-only development/production builds:
 *   - Pass 1 (Cold Cache / Day 1): empty HTTP cache, login/cover, Learn
 *     Dashboard, gr9_num_001 lesson card, paper-first input, FORMAT_INTERCEPT
 *     nudge, calm 1-slip retry banner, Socratic recovery, and 1–2 completed
 *     questions through to a session progress/summary screen.
 *   - Pass 2 (Warm Cache / Day 2): same browser context with HTTP cache
 *     preserved, reload Learn Dashboard, and complete 5 returning practice
 *     questions across gr9_num_001 / gr9_num_002 to measure exact over-the-wire
 *     transfer bytes per question and project an honest 8–12 question daily
 *     homework range for parents.
 *
 * Safety:
 *   - Strictly refuses any non-localhost --app-url or --api-url.
 *   - Never targets Vercel, Google Cloud Run, or Neon PostgreSQL.
 *   - Read-only against application code and environment files.
 *
 * Usage:
 *   node qa/mobile_ux_data_audit.mjs \
 *     --app-url http://127.0.0.1:3000 \
 *     --api-url http://127.0.0.1:8000
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, "..");

const ARTIFACT_DIR = path.join(REPO_ROOT, "qa", "mobile_audit_artifacts");
const SCREENSHOT_DIR = path.join(ARTIFACT_DIR, "screenshots");
const REPORT_PATH = path.join(ARTIFACT_DIR, "mobile_audit_report.md");
const SUMMARY_JSON_PATH = path.join(ARTIFACT_DIR, "mobile_audit_summary.json");

const DEFAULT_APP_URL = "http://127.0.0.1:3000";
const DEFAULT_API_URL = "http://127.0.0.1:8000";
const DEFAULT_SANDBOX_LEARNER_QUERY = "3";
const DEFAULT_SANDBOX_LEARNER_UUID = "00000000-0000-4000-8000-000000000003";

const VIEWPORT = { width: 360, height: 800 };
const DEVICE_SCALE_FACTOR = 2;
const BUDGET_ANDROID_UA =
  "Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36";

const RESOURCE_CATEGORIES = [
  "HTML",
  "JS",
  "CSS",
  "Fonts",
  "Images/SVG",
  "API JSON",
  "Other",
];

const SCREENSHOT_CATALOG = [
  {
    file: "01_login_or_cover.png",
    label: "Login / Initial Cover",
    description: "Initial entry state (Google Sign-In gate or local cover hero).",
  },
  {
    file: "02_learn_dashboard.png",
    label: "Learn Dashboard",
    description: "Grade 9 learner dashboard with Hero strip, stat chips, and Term 1–4 path.",
  },
  {
    file: "03_gr9_num_001_lesson_card.png",
    label: "gr9_num_001 Lesson Card",
    description: "Teacher's Notebook guided lesson card view (with visible word-count audit).",
  },
  {
    file: "04_practice_paper_first_input.png",
    label: "Practice Paper-First Input",
    description: "Active practice card showing paper-first direct input and maths toolbar.",
  },
  {
    file: "05_format_intercept_nudge.png",
    label: "FORMAT_INTERCEPT Nudge",
    description: "Non-penalising SA notation / malformed input reminder banner.",
  },
  {
    file: "06_one_slip_calm_banner.png",
    label: "Calm 1-Slip Retry Banner",
    description: "Spoiler-free 1-slip retry fork offering quick retry or step-by-step help.",
  },
  {
    file: "07_socratic_recovery.png",
    label: "Socratic Recovery Turn",
    description: "Guided S1 Socratic hint and step-by-step recovery working view.",
  },
  {
    file: "08_session_summary.png",
    label: "Session Progress / Summary",
    description: "Node Mastery Summary or Learn Dashboard Progress & Ranks summary view.",
  },
];

// ---------------------------------------------------------------------------
// Localhost Safety Guard & CLI Parsing
// ---------------------------------------------------------------------------

const ALLOWED_LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function assertLocalhostUrl(rawUrl, flagName) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`Invalid URL supplied for ${flagName}: "${rawUrl}"`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      `Unsupported protocol for ${flagName}: "${parsed.protocol}". Only http:// or https:// on localhost is permitted.`
    );
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_LOCAL_HOSTS.has(hostname)) {
    throw new Error(
      `SAFETY ABORT: ${flagName} must target localhost or 127.0.0.1 only (received "${rawUrl}"). Live Vercel, Cloud Run, and Neon environments are strictly prohibited.`
    );
  }

  return parsed.origin;
}

function parseCliArgs(argv) {
  const opts = {
    appUrl: DEFAULT_APP_URL,
    apiUrl: DEFAULT_API_URL,
    authToken: process.env.AXIOM_QA_AUTH_TOKEN?.trim() || "",
    learnerId: "",
    learnerParam: DEFAULT_SANDBOX_LEARNER_QUERY,
    headed: false,
    warmQuestions: 5,
    timeoutMs: 20000,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];

    if (arg === "--help" || arg === "-h") {
      opts.help = true;
    } else if (arg === "--app-url" && next) {
      opts.appUrl = next;
      i += 1;
    } else if (arg.startsWith("--app-url=")) {
      opts.appUrl = arg.slice("--app-url=".length);
    } else if (arg === "--api-url" && next) {
      opts.apiUrl = next;
      i += 1;
    } else if (arg.startsWith("--api-url=")) {
      opts.apiUrl = arg.slice("--api-url=".length);
    } else if (arg === "--auth-token" && next) {
      opts.authToken = next.trim();
      i += 1;
    } else if (arg.startsWith("--auth-token=")) {
      opts.authToken = arg.slice("--auth-token=".length).trim();
    } else if (arg === "--learner-id" && next) {
      opts.learnerId = next.trim();
      i += 1;
    } else if (arg.startsWith("--learner-id=")) {
      opts.learnerId = arg.slice("--learner-id=".length).trim();
    } else if (arg === "--learner-slot" && next) {
      opts.learnerParam = next.trim();
      i += 1;
    } else if (arg.startsWith("--learner-slot=")) {
      opts.learnerParam = arg.slice("--learner-slot=".length).trim();
    } else if (arg === "--warm-questions" && next) {
      const parsed = Number.parseInt(next, 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        opts.warmQuestions = parsed;
      }
      i += 1;
    } else if (arg === "--headed") {
      opts.headed = true;
    } else if (arg === "--timeout-ms" && next) {
      const parsed = Number.parseInt(next, 10);
      if (Number.isFinite(parsed) && parsed >= 3000) {
        opts.timeoutMs = parsed;
      }
      i += 1;
    } else {
      throw new Error(`Unrecognised argument: "${arg}". Run with --help for usage.`);
    }
  }

  opts.appUrl = assertLocalhostUrl(opts.appUrl, "--app-url");
  opts.apiUrl = assertLocalhostUrl(opts.apiUrl, "--api-url");
  return opts;
}

function printHelp() {
  console.log(`Axiom Stage 3 Mobile UX & Data-Usage Audit (360 × 800 Budget Android)

Usage:
  node qa/mobile_ux_data_audit.mjs [options]

Options:
  --app-url <url>          Local Next.js app URL (default: ${DEFAULT_APP_URL})
  --api-url <url>          Local FastAPI backend URL (default: ${DEFAULT_API_URL})
  --auth-token <jwt>       Optional local JWT bearer token when auth is enabled
  --learner-id <uuid>      Optional synthetic Grade 9 learner UUID
  --learner-slot <1|2|3>   Local sandbox learner slot when auth is off (default: 3)
  --warm-questions <n>     Number of Pass 2 warm-cache practice questions (default: 5)
  --timeout-ms <ms>        Default UI wait timeout in milliseconds (default: 20000)
  --headed                 Run Chromium with a visible window for local debugging
  -h, --help               Show this help text
`);
}

// ---------------------------------------------------------------------------
// South African Number & Byte Formatting Helpers
// ---------------------------------------------------------------------------

function formatSaNumber(value, decimals = 0) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "—";
  }
  const fixed = value.toFixed(decimals);
  const [intPart, decPart] = fixed.split(".");
  const negative = intPart.startsWith("-");
  const digits = negative ? intPart.slice(1) : intPart;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const signed = negative ? `-${grouped}` : grouped;
  return decPart !== undefined ? `${signed},${decPart}` : signed;
}

function formatKb(bytes) {
  return `${formatSaNumber(bytes / 1024, 1)} KB`;
}

function formatMb(bytes) {
  return `${formatSaNumber(bytes / (1024 * 1024), 2)} MB`;
}

function formatSastTimestamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (t) => parts.find((p) => p.type === t)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}:${get("second")} SAST`;
}

// ---------------------------------------------------------------------------
// CDP Network Byte Meter (Over-the-Wire Compressed encodedDataLength)
// ---------------------------------------------------------------------------

function createEmptyBucket() {
  const categories = {};
  for (const cat of RESOURCE_CATEGORIES) {
    categories[cat] = { bytes: 0, requests: 0, cachedRequests: 0 };
  }
  return {
    categories,
    totalBytes: 0,
    totalRequests: 0,
    cachedRequests: 0,
    failedRequests: 0,
    devIndicators: new Set(),
    urlsSeen: [],
  };
}

function classifyNetworkResource({ url, mimeType, resourceType, apiOrigin }) {
  const cleanUrl = (url || "").toLowerCase();
  const mime = (mimeType || "").toLowerCase();
  const type = (resourceType || "").toLowerCase();

  let urlPath = "";
  let urlOrigin = "";
  try {
    const parsed = new URL(url);
    urlPath = parsed.pathname.toLowerCase();
    urlOrigin = parsed.origin.toLowerCase();
  } catch {
    urlPath = cleanUrl;
  }

  if (
    (apiOrigin && urlOrigin === apiOrigin.toLowerCase()) ||
    urlPath.startsWith("/v1/") ||
    mime.includes("application/json") ||
    mime.includes("+json")
  ) {
    return "API JSON";
  }

  if (
    type === "font" ||
    mime.includes("font") ||
    /\.(woff2?|ttf|otf|eot)$/.test(urlPath)
  ) {
    return "Fonts";
  }

  if (
    type === "stylesheet" ||
    mime.includes("text/css") ||
    urlPath.endsWith(".css")
  ) {
    return "CSS";
  }

  if (
    type === "script" ||
    mime.includes("javascript") ||
    mime.includes("ecmascript") ||
    /\.(m?js|cjs)$/.test(urlPath)
  ) {
    return "JS";
  }

  if (
    type === "image" ||
    mime.startsWith("image/") ||
    /\.(svg|png|jpe?g|gif|webp|avif|ico)$/.test(urlPath)
  ) {
    return "Images/SVG";
  }

  if (
    type === "document" ||
    mime.includes("text/html") ||
    mime.includes("application/xhtml")
  ) {
    return "HTML";
  }

  return "Other";
}

function detectDevBundleIndicator(url) {
  const lower = (url || "").toLowerCase();
  if (lower.includes("/_next/webpack-hmr")) return "webpack-hmr";
  if (lower.includes("/__nextjs_original-stack-frame")) return "nextjs-dev-stack-frame";
  if (lower.includes("react-refresh")) return "react-refresh";
  if (lower.includes("/_next/static/chunks/fallback/")) return "nextjs-dev-fallback";
  if (/\/_next\/static\/chunks\/webpack\.js(\?|$)/.test(lower)) {
    return "unhashed-dev-webpack.js";
  }
  return null;
}

class CdpNetworkMeter {
  constructor(apiOrigin) {
    this.apiOrigin = apiOrigin;
    this.buckets = {
      pass1: createEmptyBucket(),
      pass2: createEmptyBucket(),
    };
    this.activePass = "pass1";
    this.inFlight = new Map();
    this.cdp = null;
  }

  async attach(context, page) {
    this.cdp = await context.newCDPSession(page);
    await this.cdp.send("Network.enable", {
      maxTotalBufferSize: 10 * 1024 * 1024,
      maxResourceBufferSize: 5 * 1024 * 1024,
    });

    this.cdp.on("Network.requestWillBeSent", (evt) => {
      const url = evt.request?.url || "";
      this.inFlight.set(evt.requestId, {
        pass: this.activePass,
        url,
        resourceType: evt.type || "Other",
        mimeType: "",
        fromDiskCache: false,
        fromMemoryCache: false,
        fromServiceWorker: false,
      });

      const indicator = detectDevBundleIndicator(url);
      if (indicator) {
        this.buckets[this.activePass].devIndicators.add(indicator);
      }
    });

    this.cdp.on("Network.requestServedFromCache", (evt) => {
      const existing = this.inFlight.get(evt.requestId);
      if (existing) {
        existing.fromMemoryCache = true;
      }
    });

    this.cdp.on("Network.responseReceived", (evt) => {
      const existing = this.inFlight.get(evt.requestId) || {
        pass: this.activePass,
        url: evt.response?.url || "",
        resourceType: evt.type || "Other",
        mimeType: "",
        fromDiskCache: false,
        fromMemoryCache: false,
        fromServiceWorker: false,
      };
      existing.url = evt.response?.url || existing.url;
      existing.mimeType = evt.response?.mimeType || existing.mimeType;
      existing.resourceType = evt.type || existing.resourceType;
      existing.fromDiskCache = Boolean(evt.response?.fromDiskCache);
      existing.fromServiceWorker = Boolean(evt.response?.fromServiceWorker);
      this.inFlight.set(evt.requestId, existing);
    });

    this.cdp.on("Network.loadingFinished", (evt) => {
      const meta = this.inFlight.get(evt.requestId);
      this.inFlight.delete(evt.requestId);
      if (!meta) return;

      const url = meta.url || "";
      if (
        !url ||
        url.startsWith("data:") ||
        url.startsWith("blob:") ||
        url.startsWith("chrome-extension:")
      ) {
        return;
      }

      const bucket = this.buckets[meta.pass] || this.buckets[this.activePass];
      const category = classifyNetworkResource({
        url,
        mimeType: meta.mimeType,
        resourceType: meta.resourceType,
        apiOrigin: this.apiOrigin,
      });

      const encodedBytes =
        typeof evt.encodedDataLength === "number" &&
        Number.isFinite(evt.encodedDataLength) &&
        evt.encodedDataLength > 0
          ? evt.encodedDataLength
          : 0;

      const isCached =
        meta.fromDiskCache || meta.fromMemoryCache || encodedBytes === 0;
      const entry = bucket.categories[category];
      entry.bytes += encodedBytes;
      entry.requests += 1;
      if (isCached) {
        entry.cachedRequests += 1;
        bucket.cachedRequests += 1;
      }

      bucket.totalBytes += encodedBytes;
      bucket.totalRequests += 1;
    });

    this.cdp.on("Network.loadingFailed", (evt) => {
      const meta = this.inFlight.get(evt.requestId);
      this.inFlight.delete(evt.requestId);
      if (!meta || evt.canceled) return;
      const bucket = this.buckets[meta.pass] || this.buckets[this.activePass];
      bucket.failedRequests += 1;
    });
  }

  setActivePass(passKey) {
    if (!this.buckets[passKey]) {
      this.buckets[passKey] = createEmptyBucket();
    }
    this.activePass = passKey;
  }

  getTotalBytes(passKey = this.activePass) {
    return this.buckets[passKey]?.totalBytes ?? 0;
  }

  getSnapshot(passKey) {
    const bucket = this.buckets[passKey];
    return {
      totalBytes: bucket.totalBytes,
      totalRequests: bucket.totalRequests,
      cachedRequests: bucket.cachedRequests,
      failedRequests: bucket.failedRequests,
      devIndicators: Array.from(bucket.devIndicators),
      categories: Object.fromEntries(
        RESOURCE_CATEGORIES.map((cat) => [cat, { ...bucket.categories[cat] }])
      ),
    };
  }
}

// ---------------------------------------------------------------------------
// Local Backend API Helpers (Executed in Node so Browser CDP Stays Pure)
// ---------------------------------------------------------------------------

async function fetchJsonSafe(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const res = await fetch(url, {
      method: options.method || "GET",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function buildAuthHeaderMap(authToken) {
  return authToken ? { Authorization: `Bearer ${authToken}` } : {};
}

async function resolveLocalSyntheticLearner(opts) {
  const headers = buildAuthHeaderMap(opts.authToken);

  // 1. Verify local API reachability
  const healthProbe = await fetchJsonSafe(`${opts.apiUrl}/v1/curriculum/blueprints`, {
    headers,
  });

  let authUser = null;
  if (opts.authToken) {
    const meRes = await fetchJsonSafe(`${opts.apiUrl}/v1/auth/me`, { headers });
    if (meRes.ok && meRes.data) {
      const candidate = meRes.data.user || meRes.data;
      if (candidate?.learner_id && candidate?.email) {
        authUser = {
          learner_id: candidate.learner_id,
          email: candidate.email,
          display_name: candidate.display_name || candidate.email,
          role: candidate.role || "student",
          enrolled_grade:
            typeof candidate.enrolled_grade === "number"
              ? candidate.enrolled_grade
              : 9,
        };
      }
    }
  }

  // 2. Determine learner UUID & URL query slot
  let learnerSlot = opts.learnerParam;
  if (!["1", "2", "3"].includes(learnerSlot)) {
    learnerSlot = DEFAULT_SANDBOX_LEARNER_QUERY;
  }
  const slotToUuid = {
    "1": "00000000-0000-4000-8000-000000000001",
    "2": "00000000-0000-4000-8000-000000000002",
    "3": DEFAULT_SANDBOX_LEARNER_UUID,
  };

  const learnerId =
    authUser?.learner_id || opts.learnerId || slotToUuid[learnerSlot];

  // 3. Probe local dashboard endpoint to warm/confirm synthetic Grade 9 learner profile
  const dashProbe = await fetchJsonSafe(
    `${opts.apiUrl}/v1/practice/dashboard?learner_id=${encodeURIComponent(learnerId)}`,
    { headers }
  );

  return {
    apiReachable: healthProbe.ok || dashProbe.ok,
    blueprintsCount: Array.isArray(healthProbe.data?.nodes)
      ? healthProbe.data.nodes.length
      : 0,
    authUser,
    authToken: opts.authToken,
    learnerSlot,
    learnerId,
    dashboardStatus: dashProbe.status,
  };
}

async function fetchCanonicalAnswerFromLocalApi(apiUrl, problemInstanceId, authToken) {
  if (!problemInstanceId) return null;
  const headers = buildAuthHeaderMap(authToken);
  const res = await fetchJsonSafe(
    `${apiUrl}/v1/practice/inspector/answer?problem_instance_id=${encodeURIComponent(
      problemInstanceId
    )}`,
    { headers }
  );
  if (res.ok && res.data) {
    return res.data;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Automated 360 × 800 Layout, KaTeX/SVG, Tap-Target & Word-Count Audits
// ---------------------------------------------------------------------------

async function runMobileUxAudit(page, { measureLessonWordCount = false } = {}) {
  return page.evaluate((opts) => {
    const vw = window.innerWidth;
    const scrollWidth = document.documentElement.scrollWidth;
    const horizontalOverflowPx = Math.max(0, Math.round(scrollWidth - vw));

    const describeEl = (el) => {
      const tag = el.tagName.toLowerCase();
      const testId = el.getAttribute("data-testid");
      const id = el.id;
      const aria = el.getAttribute("aria-label");
      const cls =
        typeof el.className === "string"
          ? el.className.trim().split(/\s+/).slice(0, 3).join(".")
          : "";
      const text = (el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 36);
      const parts = [tag];
      if (id) parts.push(`#${id}`);
      if (testId) parts.push(`[data-testid="${testId}"]`);
      if (cls) parts.push(`.${cls}`);
      if (aria) parts.push(`("${aria.slice(0, 30)}")`);
      else if (text) parts.push(`("${text}")`);
      return parts.join("");
    };

    const isVisible = (el) => {
      const style = window.getComputedStyle(el);
      if (
        style.display === "none" ||
        style.visibility === "hidden" ||
        Number.parseFloat(style.opacity) === 0
      ) {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0.5 && rect.height > 0.5;
    };

    const hasHorizontalScrollAncestor = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const style = window.getComputedStyle(cur);
        if (
          (style.overflowX === "auto" || style.overflowX === "scroll") &&
          cur.getBoundingClientRect().right <= vw + 1
        ) {
          return true;
        }
        cur = cur.parentElement;
      }
      return false;
    };

    const hasOverflowHiddenClipAncestor = (el) => {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const style = window.getComputedStyle(cur);
        if (
          (style.overflowX === "hidden" || style.overflowX === "clip") &&
          cur.getBoundingClientRect().right <= vw + 1
        ) {
          return cur.getBoundingClientRect().right;
        }
        cur = cur.parentElement;
      }
      return null;
    };

    // 1. Horizontal overflow culprits
    const overflowOffenders = [];
    if (horizontalOverflowPx > 0) {
      for (const el of document.querySelectorAll("body *")) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.right > vw + 1 && !hasHorizontalScrollAncestor(el)) {
          overflowOffenders.push({
            element: describeEl(el),
            rightPx: Math.round(rect.right),
            overflowPx: Math.round(rect.right - vw),
          });
        }
      }
      overflowOffenders.sort((a, b) => b.overflowPx - a.overflowPx);
    }

    // 2. KaTeX / SVG right-edge clipping audit
    const mathSvgClipped = [];
    for (const el of document.querySelectorAll(".katex-display, .katex, svg")) {
      if (!isVisible(el)) continue;
      // Avoid double-counting nested .katex inside .katex-display or svg inside .katex
      if (
        el.matches(".katex") &&
        el.closest(".katex-display")
      ) {
        continue;
      }
      if (el.matches("svg") && el.closest(".katex")) {
        continue;
      }
      const rect = el.getBoundingClientRect();
      const hiddenClipRight = hasOverflowHiddenClipAncestor(el);
      const effectiveBound = hiddenClipRight !== null ? Math.min(vw, hiddenClipRight) : vw;
      if (rect.right > effectiveBound + 1) {
        mathSvgClipped.push({
          kind: el.matches("svg")
            ? "svg"
            : el.matches(".katex-display")
            ? ".katex-display"
            : ".katex",
          element: describeEl(el),
          rightPx: Math.round(rect.right),
          overflowPx: Math.round(rect.right - effectiveBound),
          inScrollContainer: hasHorizontalScrollAncestor(el),
        });
      }
    }

    // 3. Interactive tap-target audit (< 40 × 40 px)
    const smallTapTargets = [];
    const interactiveSelector =
      'button, a[href], input:not([type="hidden"]), select, textarea, [role="button"], [role="tab"], [role="radio"], [role="checkbox"]';
    for (const el of document.querySelectorAll(interactiveSelector)) {
      if (!isVisible(el)) continue;
      if (el.hasAttribute("disabled") || el.getAttribute("aria-disabled") === "true") {
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) {
        smallTapTargets.push({
          element: describeEl(el),
          widthPx: Math.round(rect.width),
          heightPx: Math.round(rect.height),
        });
      }
    }

    // 4. Optional visible lesson-card word count audit (03_gr9_num_001_lesson_card.png)
    let lessonWordCount = null;
    if (opts.measureLessonWordCount) {
      const queryVisible = (selector) =>
        Array.from(document.querySelectorAll(selector)).find((el) =>
          isVisible(el)
        ) || null;
      const queryAllVisible = (selector) =>
        Array.from(document.querySelectorAll(selector)).filter((el) =>
          isVisible(el)
        );

      const activeKeyCard = queryVisible('[data-testid^="key-card-"]');
      const markdownRoot = queryVisible(
        '[data-testid="lesson-markdown-content"]'
      );
      const notebookAside = queryVisible(
        'aside[aria-label="Teacher\'s Notebook"]'
      );
      const fullPageToggle = queryVisible(
        '[data-testid="lesson-full-page-toggle"]'
      );

      const targetEl = activeKeyCard || markdownRoot || notebookAside;
      const countVisibleWords = (root) => {
        if (!root || !isVisible(root)) return 0;
        const clone = root.cloneNode(true);
        // Strip hidden MathML duplicates, screen-reader-only helpers, and tab/button chrome
        for (const junk of clone.querySelectorAll(
          '.katex-mathml, .sr-only, [aria-hidden="true"], [role="tablist"], button, script, style'
        )) {
          junk.remove();
        }
        const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
        if (!text) return 0;
        return text.split(/\s+/).filter((tok) => /[A-Za-z0-9]/.test(tok)).length;
      };

      const selectedTab = queryVisible(
        '[role="tablist"][aria-label="Lesson key cards"] [role="tab"][aria-selected="true"]'
      );
      const allCardTabs = queryAllVisible(
        '[role="tablist"][aria-label="Lesson key cards"] [role="tab"]'
      );

      lessonWordCount = {
        mode: activeKeyCard
          ? "stepped-key-card"
          : markdownRoot
          ? "full-lesson-markdown"
          : notebookAside
          ? "worked-example-notebook"
          : "unknown",
        activeCardId: activeKeyCard
          ? activeKeyCard.getAttribute("data-testid")
          : null,
        activeCardLabel: selectedTab
          ? (selectedTab.textContent || "").replace(/\s+/g, " ").trim()
          : null,
        totalCards: allCardTabs.length || null,
        hasFullPageToggle: Boolean(fullPageToggle),
        visibleCardWords: countVisibleWords(targetEl),
        notebookTotalVisibleWords: countVisibleWords(notebookAside),
      };
    }

    // 5. Production vs development bundle DOM probe
    const scriptSrcs = Array.from(document.querySelectorAll("script[src]")).map(
      (s) => s.getAttribute("src") || ""
    );
    const hasHashedNextChunks = scriptSrcs.some((src) =>
      /\/_next\/static\/chunks\/.+-[a-f0-9]{8,}\.js/.test(src)
    );
    const nextDataBuildId = window.__NEXT_DATA__?.buildId ?? null;

    return {
      viewportWidth: vw,
      scrollWidth,
      horizontalOverflowPx,
      overflowOffenders: overflowOffenders.slice(0, 5),
      mathSvgClippedCount: mathSvgClipped.length,
      mathSvgHardClippedCount: mathSvgClipped.filter((m) => !m.inScrollContainer)
        .length,
      mathSvgClipped: mathSvgClipped.slice(0, 6),
      smallTapTargetCount: smallTapTargets.length,
      smallTapTargets: smallTapTargets.slice(0, 8),
      lessonWordCount,
      buildProbe: {
        hasHashedNextChunks,
        nextDataBuildId,
        scriptCount: scriptSrcs.length,
      },
    };
  }, { measureLessonWordCount });
}

// ---------------------------------------------------------------------------
// Playwright UI Interaction Helpers (Grounded in Real Axiom DOM Attributes)
// ---------------------------------------------------------------------------

async function settleUi(page, ms = 450) {
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(ms);
}

async function captureAuditedScreenshot({
  page,
  fileName,
  label,
  records,
  measureLessonWordCount = false,
  note = "",
}) {
  await settleUi(page, 350);
  const fullPath = path.join(SCREENSHOT_DIR, fileName);
  await page.screenshot({ path: fullPath, fullPage: false });
  const ux = await runMobileUxAudit(page, { measureLessonWordCount });

  records.set(fileName, {
    file: fileName,
    label,
    status: "Captured",
    note,
    ux,
  });

  const overflowTag =
    ux.horizontalOverflowPx > 0
      ? `OVERFLOW +${ux.horizontalOverflowPx} px`
      : "0 px overflow";
  const wordNote = ux.lessonWordCount
    ? ` | lesson words=${ux.lessonWordCount.visibleCardWords} (${ux.lessonWordCount.mode})`
    : "";
  console.log(
    `[capture] ${fileName} — ${overflowTag}, KaTeX/SVG clipped=${ux.mathSvgHardClippedCount} (${ux.mathSvgClippedCount} incl. scroll), small tap targets=${ux.smallTapTargetCount}${wordNote}`
  );
  return ux;
}

function recordSkippedScreenshot(records, fileName, label, reason) {
  records.set(fileName, {
    file: fileName,
    label,
    status: "Skipped",
    note: reason,
    ux: null,
  });
  console.warn(`[skip] ${fileName} — ${reason}`);
}

async function waitForDashboard(page, timeoutMs) {
  const hero = page
    .locator('[data-testid="up-next-action-card"]:visible')
    .first();
  await hero.waitFor({ state: "visible", timeout: timeoutMs });
  await settleUi(page, 400);
}

async function returnToDashboard(page, timeoutMs) {
  const hero = page
    .locator('[data-testid="up-next-action-card"]:visible')
    .first();
  if (await hero.isVisible().catch(() => false)) {
    return true;
  }

  const returnBtn = page
    .getByRole("button", {
      name: /Return to Learn Dashboard|Return to Dashboard/i,
    })
    .filter({ visible: true })
    .first();
  if (await returnBtn.isVisible().catch(() => false)) {
    await returnBtn.click();
    await waitForDashboard(page, timeoutMs);
    return true;
  }

  const axiomBrandBtn = page
    .locator("header")
    .getByRole("button", {
      name: /^Axiom$/i,
    })
    .filter({ visible: true })
    .first();
  if (await axiomBrandBtn.isVisible().catch(() => false)) {
    await axiomBrandBtn.click();
    await waitForDashboard(page, timeoutMs);
    return true;
  }

  return false;
}

async function openNodeFromDashboard(page, nodeId, timeoutMs) {
  await waitForDashboard(page, timeoutMs);

  // Ensure "My Path" tab is active
  const myPathTab = page
    .getByRole("tab", { name: /My Path/i })
    .filter({ visible: true })
    .first();
  if (await myPathTab.isVisible().catch(() => false)) {
    const selected = await myPathTab.getAttribute("aria-selected");
    if (selected !== "true") {
      await myPathTab.click();
      await page.waitForTimeout(200);
    }
  }

  const cardSelector = `[data-testid="blueprint-card-${nodeId}"]:visible`;
  const card = page.locator(cardSelector).first();

  // Search across Term 1..4 tabs and expand collapsed unit accordions if needed
  const termsToCheck = [1, 2, 3, 4];
  for (const termNum of termsToCheck) {
    if (await card.isVisible().catch(() => false)) break;

    const termTab = page
      .getByRole("tab", { name: new RegExp(`Term ${termNum}`, "i") })
      .filter({ visible: true })
      .first();
    if (await termTab.isVisible().catch(() => false)) {
      await termTab.click();
      await page.waitForTimeout(200);
    }

    if (await card.isVisible().catch(() => false)) break;

    // Expand collapsed unit accordions inside the selected term
    const collapsedUnits = page.locator(
      '[data-testid^="path-unit-"] > button[aria-expanded="false"]:visible'
    );
    const count = await collapsedUnits.count();
    for (let idx = 0; idx < count; idx += 1) {
      if (await card.isVisible().catch(() => false)) break;
      const nextUnitBtn = collapsedUnits.first();
      if (!(await nextUnitBtn.isVisible().catch(() => false))) break;
      await nextUnitBtn.click();
      await page.waitForTimeout(150);
    }
  }

  if (!(await card.isVisible().catch(() => false))) {
    return false;
  }

  await card.scrollIntoViewIfNeeded();
  await card.click();

  // Wait for any visible Guided Lesson, Faded Step, Practice Question, or Mastery Summary
  // panel (using :visible so Playwright never matches the lg:block-hidden mobile notebook aside)
  const lessonOrPractice = page.locator(
    'section[aria-label="Guided Lesson"]:visible, section[aria-label="Concept and Faded Worked Example"]:visible, section[aria-label="Practice Question"]:visible, section[aria-label="Node Mastery Summary"]:visible, aside[aria-label="Teacher\'s Notebook"]:visible'
  );
  await lessonOrPractice.first().waitFor({ state: "visible", timeout: timeoutMs });
  await settleUi(page, 400);
  return true;
}

async function ensureLessonCardView(page, timeoutMs) {
  const guidedLesson = page
    .locator('section[aria-label="Guided Lesson"]:visible')
    .first();
  const visibleNotebook = page
    .locator('aside[aria-label="Teacher\'s Notebook"]:visible')
    .first();

  const selectFullLessonNotesIfAvailable = async () => {
    const notesTab = page
      .getByRole("tab", { name: /Full Lesson Notes/i })
      .filter({ visible: true })
      .first();
    if (await notesTab.isVisible().catch(() => false)) {
      const selected = await notesTab.getAttribute("aria-selected");
      if (selected !== "true") {
        await notesTab.click();
        await settleUi(page, 300);
      }
      await page
        .locator('[data-testid="lesson-markdown-content"]:visible')
        .first()
        .waitFor({ state: "visible", timeout: Math.min(timeoutMs, 5000) })
        .catch(() => {});
    }
  };

  if (await guidedLesson.isVisible().catch(() => false)) {
    await selectFullLessonNotesIfAvailable();
    await guidedLesson.scrollIntoViewIfNeeded().catch(() => {});
    return true;
  }

  // On 360 × 800 Practice Stage, Teacher's Notebook sits inside #mobile-practice-notebook
  // (hidden lg:block) behind [data-testid="mobile-notebook-toggle"]. Open it explicitly.
  const mobileToggle = page
    .locator('[data-testid="mobile-notebook-toggle"]:visible')
    .first();
  if (await mobileToggle.isVisible().catch(() => false)) {
    const expanded = await mobileToggle.getAttribute("aria-expanded");
    if (expanded !== "true") {
      await mobileToggle.click();
      await visibleNotebook
        .waitFor({ state: "visible", timeout: Math.min(timeoutMs, 5000) })
        .catch(() => {});
      await page.waitForTimeout(250);
    }
  }

  // Prefer switching into full-stage Guided Lesson via "← Review Lesson" when available
  const reviewLessonBtn = page
    .getByRole("button", { name: /Review Lesson/i })
    .filter({ visible: true })
    .first();
  if (await reviewLessonBtn.isVisible().catch(() => false)) {
    await reviewLessonBtn.click();
    await guidedLesson
      .waitFor({ state: "visible", timeout: timeoutMs })
      .catch(() => {});
    await settleUi(page, 350);
    await selectFullLessonNotesIfAvailable();
    if (await guidedLesson.isVisible().catch(() => false)) {
      await guidedLesson.scrollIntoViewIfNeeded().catch(() => {});
      return true;
    }
  }

  await selectFullLessonNotesIfAvailable();
  if (await visibleNotebook.isVisible().catch(() => false)) {
    await visibleNotebook.scrollIntoViewIfNeeded().catch(() => {});
    return true;
  }
  return false;
}

async function advanceFromLessonToPractice(page, timeoutMs) {
  const practiceSection = page
    .locator('section[aria-label="Practice Question"]:visible')
    .first();

  const collapseMobileNotebookIfOpen = async () => {
    const mobileToggle = page
      .locator('[data-testid="mobile-notebook-toggle"]:visible')
      .first();
    if (await mobileToggle.isVisible().catch(() => false)) {
      const expanded = await mobileToggle.getAttribute("aria-expanded");
      if (expanded === "true") {
        await mobileToggle.click();
        await page.waitForTimeout(250);
      }
    }
  };

  if (await practiceSection.isVisible().catch(() => false)) {
    await collapseMobileNotebookIfOpen();
    await practiceSection.scrollIntoViewIfNeeded().catch(() => {});
    return true;
  }

  // Step 1: Exit full-stage Guided Lesson if open
  let exitLessonBtn = page
    .getByRole("button", { name: /Start Practice|Try Final Step/i })
    .filter({ visible: true })
    .first();
  if (!(await exitLessonBtn.isVisible().catch(() => false))) {
    // Worked-example-only Guided Lesson reveals its exit button once all steps are shown
    const guidedLesson = page
      .locator('section[aria-label="Guided Lesson"]:visible')
      .first();
    if (await guidedLesson.isVisible().catch(() => false)) {
      const nextStepBtn = guidedLesson
        .getByRole("button", { name: /Next Step/i })
        .filter({ visible: true })
        .first();
      for (let i = 0; i < 10; i += 1) {
        if (await exitLessonBtn.isVisible().catch(() => false)) break;
        if (!(await nextStepBtn.isVisible().catch(() => false))) break;
        await nextStepBtn.click();
        await page.waitForTimeout(150);
      }
    }
  }
  if (await exitLessonBtn.isVisible().catch(() => false)) {
    await exitLessonBtn.click();
    await page.waitForTimeout(300);
  }

  // Step 2: Skip Stage 2 Faded Worked Example if shown
  const skipToPracticeBtn = page
    .getByRole("button", { name: /Skip to Practice/i })
    .filter({ visible: true })
    .first();
  if (await skipToPracticeBtn.isVisible().catch(() => false)) {
    await skipToPracticeBtn.click();
    await page.waitForTimeout(300);
  }

  await practiceSection
    .waitFor({ state: "visible", timeout: timeoutMs })
    .catch(() => {});
  await collapseMobileNotebookIfOpen();
  await settleUi(page, 350);
  if (await practiceSection.isVisible().catch(() => false)) {
    await practiceSection.scrollIntoViewIfNeeded().catch(() => {});
    return true;
  }
  return false;
}

async function detectActivePracticeWidget(page) {
  if (
    await page
      .locator('[data-testid="book-first-direct-answer"]:visible')
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "book_first_text";
  }
  if (
    await page
      .locator("#practice-multiline-input:visible")
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "multiline_steps";
  }
  if (
    await page
      .locator('[data-testid="widget-two-box-bounds"]:visible')
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "two_box_bounds";
  }
  if (
    await page
      .locator('[data-testid="widget-multi-select-chips"]:visible')
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "multi_select_chips";
  }
  if (
    await page
      .locator('[data-testid="widget-single-select-mcq"]:visible')
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "single_select_mcq";
  }
  if (
    await page
      .locator('[data-testid="widget-multi-part-inputs"]:visible')
      .first()
      .isVisible()
      .catch(() => false)
  ) {
    return "multi_part_inputs";
  }
  return "other";
}

function getPracticeSubmitButton(page) {
  return page
    .locator(
      'section[aria-label="Practice Question"]:visible form button[type="submit"]:visible'
    )
    .first();
}

async function fillAndSubmitTextInput(page, rawValue) {
  const widget = await detectActivePracticeWidget(page);
  if (widget === "book_first_text") {
    const input = page
      .locator(
        "#practice-direct-answer-input:visible, #practice-constructed-input:visible"
      )
      .first();
    await input.fill(rawValue);
  } else if (widget === "multiline_steps") {
    await page.locator("#practice-multiline-input:visible").first().fill(rawValue);
  } else if (widget === "two_box_bounds") {
    const parts = rawValue.includes(";")
      ? rawValue.split(";").map((s) => s.trim())
      : [rawValue, rawValue];
    await page
      .locator("#bounds-lower-input:visible")
      .first()
      .fill(parts[0] ?? rawValue);
    await page
      .locator("#bounds-upper-input:visible")
      .first()
      .fill(parts[1] ?? parts[0] ?? rawValue);
  } else if (widget === "multi_part_inputs") {
    const inputs = page.locator(
      '[data-testid^="multipart-field-"] input:visible, [data-testid^="multipart-field-"] textarea:visible'
    );
    const count = await inputs.count();
    const parts = rawValue.split(";").map((s) => s.trim());
    for (let i = 0; i < count; i += 1) {
      await inputs.nth(i).fill(parts[i] ?? parts[0] ?? rawValue);
    }
  } else {
    return false;
  }

  const submitBtn = getPracticeSubmitButton(page);
  if (!(await submitBtn.isVisible().catch(() => false))) return false;
  if (await submitBtn.isDisabled().catch(() => true)) return false;

  const submitResponsePromise = page
    .waitForResponse(
      (res) =>
        res.url().includes("/v1/practice/submit") &&
        res.request().method() === "POST",
      { timeout: 12000 }
    )
    .catch(() => null);

  await submitBtn.click();
  const res = await submitResponsePromise;
  await settleUi(page, 400);
  if (res) {
    return await res.json().catch(() => ({ _httpStatus: res.status() }));
  }
  return null;
}

function normaliseChipToken(raw) {
  const token = String(raw || "")
    .trim()
    .replace(/^\$+|\$+$/g, "")
    .replace(/\\mathbb\{([A-Za-z0-9_]+)\}/g, "$1")
    .toLowerCase();
  if (token === "n" || token.includes("natural")) return "Natural";
  if (token === "n0" || token === "n_0" || token.includes("whole")) return "Whole";
  if (token === "z" || token.includes("integer")) return "Integer";
  if (token === "q'" || token === "q\\prime" || token.includes("irrational")) {
    return "Irrational";
  }
  if (token === "q" || token.includes("rational")) return "Rational";
  if (token === "r" || token.includes("real")) return "Real";
  if (token.includes("non-real") || token.includes("non real")) return "Non-real";
  return "";
}

async function submitCanonicalAnswerForActiveQuestion({
  page,
  apiUrl,
  authToken,
  latestProblem,
}) {
  const widget = await detectActivePracticeWidget(page);
  const problemInstanceId = latestProblem?.problem_instance_id || null;
  const canonical = await fetchCanonicalAnswerFromLocalApi(
    apiUrl,
    problemInstanceId,
    authToken
  );

  if (!canonical) {
    return { submitted: false, reason: "Canonical local inspector answer unavailable." };
  }

  if (widget === "multi_select_chips") {
    const tokens = new Set(
      (canonical.canonical_answers || [canonical.raw_input || ""])
        .join(";")
        .split(/[;,]/)
        .map(normaliseChipToken)
        .filter(Boolean)
    );
    const chipButtons = page.locator(
      '[role="group"][aria-label="Number set classifications"] button:visible'
    );
    const count = await chipButtons.count();
    for (let i = 0; i < count; i += 1) {
      const btn = chipButtons.nth(i);
      const labelText = (await btn.innerText()).replace(/\s+/g, " ");
      const shouldSelect = Array.from(tokens).some((tok) =>
        labelText.toLowerCase().includes(tok.toLowerCase())
      );
      const isPressed = (await btn.getAttribute("aria-pressed")) === "true";
      if (shouldSelect !== isPressed) {
        await btn.click();
      }
    }
    const submitBtn = getPracticeSubmitButton(page);
    if (await submitBtn.isDisabled().catch(() => true)) {
      return { submitted: false, reason: "Chip submit button remained disabled." };
    }
    const respPromise = page
      .waitForResponse(
        (res) =>
          res.url().includes("/v1/practice/submit") &&
          res.request().method() === "POST",
        { timeout: 12000 }
      )
      .catch(() => null);
    await submitBtn.click();
    const res = await respPromise;
    await settleUi(page, 350);
    return {
      submitted: true,
      response: res ? await res.json().catch(() => null) : null,
    };
  }

  if (widget === "single_select_mcq") {
    const radios = page.locator(
      '[role="radiogroup"][aria-label="Multiple choice options"] [role="radio"]:visible'
    );
    const count = await radios.count();
    let clicked = false;
    const targetId = (canonical.correct_option_id || "").trim().toUpperCase();
    for (let i = 0; i < count; i += 1) {
      const radio = radios.nth(i);
      const txt = (await radio.innerText()).trim();
      if (targetId && txt.toUpperCase().startsWith(targetId)) {
        await radio.click();
        clicked = true;
        break;
      }
    }
    if (!clicked && count > 0) {
      await radios.first().click();
    }
    const submitBtn = getPracticeSubmitButton(page);
    const respPromise = page
      .waitForResponse(
        (res) =>
          res.url().includes("/v1/practice/submit") &&
          res.request().method() === "POST",
        { timeout: 12000 }
      )
      .catch(() => null);
    await submitBtn.click();
    const res = await respPromise;
    await settleUi(page, 350);
    return {
      submitted: true,
      response: res ? await res.json().catch(() => null) : null,
    };
  }

  if (widget === "two_box_bounds") {
    const lower = canonical.canonical_answers?.[0] ?? "";
    const upper = canonical.canonical_answers?.[1] ?? "";
    const res = await fillAndSubmitTextInput(page, `${lower}; ${upper}`);
    return { submitted: Boolean(res), response: res };
  }

  if (widget === "multi_part_inputs") {
    const joined =
      canonical.canonical_answers && canonical.canonical_answers.length > 0
        ? canonical.canonical_answers.join("; ")
        : canonical.raw_input || "";
    const res = await fillAndSubmitTextInput(page, joined);
    return { submitted: Boolean(res), response: res };
  }

  if (widget === "book_first_text" || widget === "multiline_steps") {
    const raw =
      widget === "multiline_steps" &&
      Array.isArray(canonical.solution_steps_sa_latex) &&
      canonical.solution_steps_sa_latex.length > 1
        ? canonical.raw_input || canonical.canonical_answers?.[0] || ""
        : canonical.raw_input || canonical.canonical_answers?.[0] || "";
    const cleaned = raw.replace(/^\$+|\$+$/g, "").trim();
    const res = await fillAndSubmitTextInput(page, cleaned);
    return { submitted: Boolean(res), response: res };
  }

  return { submitted: false, reason: `Unsupported widget "${widget}" for auto-answer.` };
}

async function advanceAfterQuestionSubmission(page) {
  const summaryBtn = page
    .getByRole("button", {
      name: /Complete Lesson & View Summary/i,
    })
    .filter({ visible: true })
    .first();
  if (await summaryBtn.isVisible().catch(() => false)) {
    await summaryBtn.click();
    await settleUi(page, 400);
    return "MASTERY_SUMMARY";
  }

  const nextBtn = page
    .getByRole("button", {
      name: /Continue to Next Question|Start Transfer Check Question|Try a Similar Problem|Next Extra Rep/i,
    })
    .filter({ visible: true })
    .first();
  if (await nextBtn.isVisible().catch(() => false)) {
    await nextBtn.click();
    await settleUi(page, 450);
    return "NEXT_QUESTION";
  }

  return "NONE";
}

// ---------------------------------------------------------------------------
// Markdown Report Compiler (South African / British English + Decimal Commas)
// ---------------------------------------------------------------------------

function buildMarkdownReport({
  timestampSast,
  opts,
  learnerContext,
  productionBuildCheck,
  pass1,
  pass2,
  warmReloadBytes,
  questionByteSamples,
  screenshotRecords,
  auditNotes,
}) {
  const lines = [];
  lines.push("# Axiom Stage 3 Mobile UX & Data-Usage Audit Report");
  lines.push("");
  lines.push("## 1. Run Metadata & Environment Verification");
  lines.push("");
  lines.push(`- **Run Timestamp:** ${timestampSast}`);
  lines.push(
    `- **Emulated Device Profile:** Budget Android Smartphone — \`${VIEWPORT.width} × ${VIEWPORT.height} px\`, DPR \`${DEVICE_SCALE_FACTOR}\`, touch enabled (\`isMobile: true\`, \`hasTouch: true\`)`
  );
  lines.push(`- **Local Frontend URL:** \`${opts.appUrl}\``);
  lines.push(`- **Local Backend API URL:** \`${opts.apiUrl}\``);
  lines.push(
    `- **Synthetic Learner Profile:** Grade 9 (\`${learnerContext.learnerId}\`)`
  );
  lines.push(`- **Production Build Check:** ${productionBuildCheck.summary}`);
  if (productionBuildCheck.details) {
    lines.push(`  - *Detail:* ${productionBuildCheck.details}`);
  }
  lines.push("");

  // Section 2: Mobile Data Usage Table
  lines.push("## 2. Mobile Data Usage (Cold Cache vs. Warm Cache)");
  lines.push("");
  lines.push(
    "All transfer figures below are measured via Chrome DevTools Protocol (`Network.loadingFinished` `encodedDataLength`), capturing exact over-the-wire compressed transfer bytes rather than uncompressed payload sizes. Decimal values use South African decimal commas (`1 024 B = 1 KB`, `1 048 576 B = 1 MB`)."
  );
  lines.push("");
  lines.push(
    "| Resource Category | Pass 1 Cold Cache (KB) | Pass 1 Cold Cache (MB) | Pass 2 Warm Cache (KB) | Pass 2 Warm Cache (MB) | Warm Cache Hits |"
  );
  lines.push(
    "| :--- | ---: | ---: | ---: | ---: | ---: |"
  );

  for (const cat of RESOURCE_CATEGORIES) {
    const p1 = pass1.categories[cat];
    const p2 = pass2.categories[cat];
    lines.push(
      `| ${cat} | ${formatKb(p1.bytes)} | ${formatMb(p1.bytes)} | ${formatKb(p2.bytes)} | ${formatMb(p2.bytes)} | ${formatSaNumber(p2.cachedRequests)} / ${formatSaNumber(p2.requests)} |`
    );
  }

  lines.push(
    `| **Total Over-the-Wire** | **${formatKb(pass1.totalBytes)}** | **${formatMb(pass1.totalBytes)}** | **${formatKb(pass2.totalBytes)}** | **${formatMb(pass2.totalBytes)}** | **${formatSaNumber(pass2.cachedRequests)} / ${formatSaNumber(pass2.totalRequests)}** |`
  );
  lines.push("");

  // Parent Daily Homework Projection
  const completedWarmQ = questionByteSamples.length;
  const totalWarmQBytes = questionByteSamples.reduce((acc, q) => acc + q.bytes, 0);
  const avgBytesPerQuestion =
    completedWarmQ > 0 ? totalWarmQBytes / completedWarmQ : 0;
  const sortedSamples = [...questionByteSamples]
    .map((q) => q.bytes)
    .sort((a, b) => a - b);
  const medianBytesPerQuestion =
    sortedSamples.length === 0
      ? 0
      : sortedSamples.length % 2 === 1
      ? sortedSamples[Math.floor(sortedSamples.length / 2)]
      : (sortedSamples[sortedSamples.length / 2 - 1] +
          sortedSamples[sortedSamples.length / 2]) /
        2;

  const proj8 = warmReloadBytes + 8 * avgBytesPerQuestion;
  const proj10 = warmReloadBytes + 10 * avgBytesPerQuestion;
  const proj12 = warmReloadBytes + 12 * avgBytesPerQuestion;
  const monthly20Days10Q = proj10 * 20;

  lines.push("### Parent-Friendly Daily Homework Projection (Warm Cache)");
  lines.push("");
  if (completedWarmQ > 0) {
    lines.push(
      `- **Returning Dashboard Reload (Warm Cache):** ${formatKb(warmReloadBytes)} (${formatMb(warmReloadBytes)})`
    );
    lines.push(
      `- **Measured Returning Practice Sample:** ${formatSaNumber(completedWarmQ)} questions across \`gr9_num_001\` / \`gr9_num_002\``
    );
    lines.push(
      `- **Average Transfer per Question:** ${formatKb(avgBytesPerQuestion)} (median ${formatKb(medianBytesPerQuestion)})`
    );
    lines.push(
      `- **Projected 8–12 Question Daily Homework Range:** **${formatKb(proj8)} – ${formatKb(proj12)}** (**${formatMb(proj8)} – ${formatMb(proj12)}** per day)`
    );
    lines.push(
      `- **Projected 10-Question Daily Homework Midpoint:** **${formatKb(proj10)}** (**${formatMb(proj10)}** per day, or roughly **${formatMb(monthly20Days10Q)}** across 20 school days)`
    );
  } else {
    lines.push(
      "- *No warm-cache practice questions completed during Pass 2; per-question projection unavailable for this run.*"
    );
  }
  lines.push("");
  lines.push(
    "> **Honest Measurement Caveat for Parents:** These figures measure exact compressed HTTP transfer bytes recorded by Chromium on localhost. Real South African mobile cellular connections add a small TCP/TLS handshake and packet-framing overhead (typically 5%–10%), and figures exclude background smartphone apps, operating-system updates, and third-party Google Sign-In script refreshes when school authentication is active."
  );
  lines.push("");

  // Section 3: Automated 360 × 800 Mobile UX Audit Table
  lines.push("## 3. Automated Mobile UX Audit (`360 × 800`)");
  lines.push("");
  lines.push(
    "| Screen | Status | Horizontal Overflow | KaTeX / SVG Clipping | Small Tap Targets (< 40 × 40 px) | Key Notes |"
  );
  lines.push("| :--- | :--- | ---: | ---: | ---: | :--- |");

  let lessonWordAudit = null;
  for (const item of SCREENSHOT_CATALOG) {
    const rec = screenshotRecords.get(item.file);
    if (!rec || rec.status !== "Captured" || !rec.ux) {
      lines.push(
        `| \`${item.file}\` | Skipped | — | — | — | ${rec?.note || "State not reached"} |`
      );
      continue;
    }

    const { ux } = rec;
    if (ux.lessonWordCount) {
      lessonWordAudit = ux.lessonWordCount;
    }

    const overflowText =
      ux.horizontalOverflowPx > 0
        ? `**+${formatSaNumber(ux.horizontalOverflowPx)} px**`
        : "0 px (Pass)";
    const clipText =
      ux.mathSvgHardClippedCount > 0
        ? `**${formatSaNumber(ux.mathSvgHardClippedCount)}** (${formatSaNumber(ux.mathSvgClippedCount)} incl. scroll)`
        : ux.mathSvgClippedCount > 0
        ? `0 hard (${formatSaNumber(ux.mathSvgClippedCount)} scrollable)`
        : "0 (Pass)";
    const tapText =
      ux.smallTapTargetCount > 0
        ? `${formatSaNumber(ux.smallTapTargetCount)} flagged`
        : "0 (Pass)";

    const noteParts = [];
    if (rec.note) noteParts.push(rec.note);
    if (ux.lessonWordCount) {
      noteParts.push(
        `Visible card words: **${formatSaNumber(ux.lessonWordCount.visibleCardWords)}** (${ux.lessonWordCount.mode}${
          ux.lessonWordCount.activeCardLabel
            ? ` — ${ux.lessonWordCount.activeCardLabel}`
            : ""
        })`
      );
    }
    lines.push(
      `| \`${item.file}\` | Captured | ${overflowText} | ${clipText} | ${tapText} | ${noteParts.join("; ") || "Clean"} |`
    );
  }
  lines.push("");

  // Visible Lesson-Card Readability Check Summary
  lines.push("### Lesson-Card Readability Check (`gr9_num_001`)");
  lines.push("");
  if (lessonWordAudit) {
    const isFocusedCard =
      lessonWordAudit.mode === "stepped-key-card" ||
      lessonWordAudit.visibleCardWords < 500;
    lines.push(
      `- **Display Mode:** \`${lessonWordAudit.mode}\`${
        lessonWordAudit.totalCards
          ? ` (${formatSaNumber(lessonWordAudit.totalCards)} stepped cards; active: *${lessonWordAudit.activeCardLabel || "Card 1"}*)`
          : ""
      }`
    );
    lines.push(
      `- **Actually Visible Lesson-Card Word Count:** **${formatSaNumber(lessonWordAudit.visibleCardWords)} words** (total visible notebook words: ${formatSaNumber(lessonWordAudit.notebookTotalVisibleWords)})`
    );
    lines.push(
      `- **Assessment:** ${
        isFocusedCard
          ? "Learner sees a focused single Knowledge Point / Key Card rather than the full 1 358-word `lesson.md` at once."
          : "Full lesson markdown appears expanded at once — verify Key Cards pagination behaviour on mobile."
      }`
    );
  } else {
    lines.push(
      "- *`03_gr9_num_001_lesson_card.png` was not captured during this run.*"
    );
  }
  lines.push("");

  // Detailed UX Findings
  const screensWithFindings = SCREENSHOT_CATALOG.map((c) =>
    screenshotRecords.get(c.file)
  ).filter(
    (rec) =>
      rec?.ux &&
      (rec.ux.horizontalOverflowPx > 0 ||
        rec.ux.mathSvgHardClippedCount > 0 ||
        rec.ux.smallTapTargetCount > 0)
  );

  if (screensWithFindings.length > 0) {
    lines.push("### Flagged Mobile Layout & Tap-Target Details");
    lines.push("");
    for (const rec of screensWithFindings) {
      lines.push(`#### \`${rec.file}\` (${rec.label})`);
      if (rec.ux.horizontalOverflowPx > 0) {
        const offenders = rec.ux.overflowOffenders
          .map((o) => `\`${o.element}\` (+${o.overflowPx} px)`)
          .join(", ");
        lines.push(
          `- **Horizontal Overflow (+${formatSaNumber(rec.ux.horizontalOverflowPx)} px):** ${offenders || "Document scrollWidth exceeded 360 px."}`
        );
      }
      if (rec.ux.mathSvgHardClippedCount > 0) {
        const clipped = rec.ux.mathSvgClipped
          .filter((m) => !m.inScrollContainer)
          .map((m) => `\`${m.kind}\` ${m.element} (+${m.overflowPx} px)`)
          .join(", ");
        lines.push(`- **KaTeX / SVG Clipping:** ${clipped}`);
      }
      if (rec.ux.smallTapTargetCount > 0) {
        const targets = rec.ux.smallTapTargets
          .map((t) => `\`${t.element}\` (${t.widthPx} × ${t.heightPx} px)`)
          .join(", ");
        lines.push(
          `- **Tap Targets Below 40 × 40 px (${formatSaNumber(rec.ux.smallTapTargetCount)} total, first ${rec.ux.smallTapTargets.length} shown):** ${targets}`
        );
      }
      lines.push("");
    }
  }

  // Section 4: Screenshot Inventory
  lines.push("## 4. Screenshot Inventory");
  lines.push("");
  lines.push("| # | File | Status | Description |");
  lines.push("| ---: | :--- | :--- | :--- |");
  SCREENSHOT_CATALOG.forEach((item, idx) => {
    const rec = screenshotRecords.get(item.file);
    const status = rec?.status || "Skipped";
    const relPath = `screenshots/${item.file}`;
    const desc =
      status === "Captured"
        ? item.description
        : `${item.description} *(Skipped: ${rec?.note || "state not reached"})*`;
    lines.push(
      `| ${idx + 1} | \`${relPath}\` | ${status} | ${desc} |`
    );
  });
  lines.push("");

  if (auditNotes.length > 0) {
    lines.push("## 5. Run Notes & Graceful Skips");
    lines.push("");
    for (const note of auditNotes) {
      lines.push(`- ${note}`);
    }
    lines.push("");
  }

  return `${lines.join("\n")}\n`;
}

// ---------------------------------------------------------------------------
// Main Audit Orchestrator
// ---------------------------------------------------------------------------

async function runAudit() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
  const timestampSast = formatSastTimestamp();
  const auditNotes = [];
  const screenshotRecords = new Map();

  console.log("=== Axiom Stage 3 Mobile UX & Data-Usage Audit ===");
  console.log(`Timestamp : ${timestampSast}`);
  console.log(`App URL   : ${opts.appUrl}`);
  console.log(`API URL   : ${opts.apiUrl}`);
  console.log(`Viewport  : ${VIEWPORT.width} × ${VIEWPORT.height} (DPR ${DEVICE_SCALE_FACTOR})`);

  const learnerContext = await resolveLocalSyntheticLearner(opts);
  console.log(
    `Learner   : ${learnerContext.learnerId} (local API reachable: ${learnerContext.apiReachable}, blueprints: ${learnerContext.blueprintsCount})`
  );
  if (!learnerContext.apiReachable) {
    auditNotes.push(
      `Local API at \`${opts.apiUrl}\` did not return a 200 OK health probe before browser launch; results reflect live page behaviour.`
    );
  }

  const meter = new CdpNetworkMeter(opts.apiUrl);
  let latestProblem = null;
  let browser = null;

  try {
    browser = await chromium.launch({ headless: !opts.headed });

    // Single budget Android context preserved from Pass 1 into Pass 2
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: DEVICE_SCALE_FACTOR,
      isMobile: true,
      hasTouch: true,
      locale: "en-ZA",
      timezoneId: "Africa/Johannesburg",
      userAgent: BUDGET_ANDROID_UA,
    });

    const page = await context.newPage();
    page.setDefaultTimeout(opts.timeoutMs);

    // Read-only listener to capture active problem_instance_id from real page responses
    page.on("response", async (res) => {
      const url = res.url();
      if (url.includes("/v1/practice/next") && res.status() === 200) {
        const data = await res.json().catch(() => null);
        if (data && data.node_id) {
          latestProblem = data;
        }
      } else if (url.includes("/v1/practice/submit") && res.status() === 200) {
        const data = await res.json().catch(() => null);
        if (data?.next_problem?.node_id) {
          latestProblem = data.next_problem;
        }
      }
    });

    await meter.attach(context, page);

    // =========================================================================
    // PASS 1 — COLD CACHE (FIRST-TIME VISIT / DAY 1)
    // =========================================================================
    meter.setActivePass("pass1");
    console.log("\n--- Pass 1: Cold Cache (First-Time Visit / Day 1) ---");

    const entryUrl = learnerContext.authToken
      ? `${opts.appUrl}/`
      : `${opts.appUrl}/?learner=${encodeURIComponent(learnerContext.learnerSlot)}`;

    await page.goto(entryUrl, {
      waitUntil: "domcontentloaded",
      timeout: opts.timeoutMs,
    });

    // Wait for either Sign-In Gate or Learn Dashboard hero
    const entryTarget = page.locator(
      '#axiom-signin-heading:visible, [data-testid="up-next-action-card"]:visible'
    );
    await entryTarget.first().waitFor({ state: "visible", timeout: opts.timeoutMs });

    const signInVisible = await page
      .locator("#axiom-signin-heading:visible")
      .first()
      .isVisible()
      .catch(() => false);

    // 01_login_or_cover.png
    const coverUx = await captureAuditedScreenshot({
      page,
      fileName: "01_login_or_cover.png",
      label: "Login / Initial Cover",
      records: screenshotRecords,
      note: signInVisible
        ? "Google Sign-In gate displayed"
        : "Local auth disabled — initial mobile cover hero displayed",
    });

    let authenticatedReady = !signInVisible;
    if (signInVisible) {
      if (learnerContext.authToken && learnerContext.authUser) {
        await page.evaluate(
          ({ token, user }) => {
            window.localStorage.setItem("axiom_access_token", token);
            window.localStorage.setItem("axiom_auth_user", JSON.stringify(user));
          },
          { token: learnerContext.authToken, user: learnerContext.authUser }
        );
        await page.reload({ waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
        await waitForDashboard(page, opts.timeoutMs);
        authenticatedReady = true;
      } else {
        auditNotes.push(
          "Sign-In gate was active and no `--auth-token` was supplied; remaining authenticated learner states were skipped gracefully."
        );
      }
    }

    if (!authenticatedReady) {
      for (const item of SCREENSHOT_CATALOG.slice(1)) {
        recordSkippedScreenshot(
          screenshotRecords,
          item.file,
          item.label,
          "Authentication gate active without --auth-token"
        );
      }
    } else {
      // 02_learn_dashboard.png
      await waitForDashboard(page, opts.timeoutMs);
      await captureAuditedScreenshot({
        page,
        fileName: "02_learn_dashboard.png",
        label: "Learn Dashboard",
        records: screenshotRecords,
        note: "Learn Dashboard hydrated with Term 1–4 CAPS map",
      });

      // 03_gr9_num_001_lesson_card.png
      const openedNum001 = await openNodeFromDashboard(
        page,
        "gr9_num_001",
        opts.timeoutMs
      );
      if (openedNum001) {
        const lessonVisible = await ensureLessonCardView(page, opts.timeoutMs);
        if (lessonVisible) {
          await captureAuditedScreenshot({
            page,
            fileName: "03_gr9_num_001_lesson_card.png",
            label: "gr9_num_001 Lesson Card",
            records: screenshotRecords,
            measureLessonWordCount: true,
            note: "gr9_num_001 guided lesson view",
          });
        } else {
          recordSkippedScreenshot(
            screenshotRecords,
            "03_gr9_num_001_lesson_card.png",
            "gr9_num_001 Lesson Card",
            "Teacher's Notebook lesson view did not open on gr9_num_001"
          );
        }
      } else {
        recordSkippedScreenshot(
          screenshotRecords,
          "03_gr9_num_001_lesson_card.png",
          "gr9_num_001 Lesson Card",
          "Could not locate gr9_num_001 card on Learn Dashboard"
        );
      }

      // 04_practice_paper_first_input.png
      let inPractice = await advanceFromLessonToPractice(page, opts.timeoutMs);
      let activeWidget = inPractice ? await detectActivePracticeWidget(page) : "other";
      let pass1CompletedQuestions = 0;

      // If gr9_num_001 uses multi-select chips/MCQ (not a typed paper-first box),
      // answer 1 question on gr9_num_001 first, then open a constructed-response
      // paper-first node so we genuinely test paper-first input, FORMAT_INTERCEPT,
      // 1-slip retry banner, and Socratic recovery!
      if (
        inPractice &&
        activeWidget !== "book_first_text" &&
        activeWidget !== "two_box_bounds" &&
        activeWidget !== "multi_part_inputs"
      ) {
        const firstAttempt = await submitCanonicalAnswerForActiveQuestion({
          page,
          apiUrl: opts.apiUrl,
          authToken: learnerContext.authToken,
          latestProblem,
        });
        if (firstAttempt.submitted) {
          pass1CompletedQuestions += 1;
          await advanceAfterQuestionSubmission(page);
        }

        const candidatePaperFirstNodes = [
          "gr9_int_001",
          "gr9_num_003",
          "gr9_num_002",
          "gr9_exp_001",
          "gr9_alg_001",
        ];
        for (const candidateNode of candidatePaperFirstNodes) {
          const back = await returnToDashboard(page, opts.timeoutMs);
          if (!back) break;
          const opened = await openNodeFromDashboard(
            page,
            candidateNode,
            opts.timeoutMs
          );
          if (!opened) continue;
          const entered = await advanceFromLessonToPractice(page, opts.timeoutMs);
          if (!entered) continue;
          const w = await detectActivePracticeWidget(page);
          if (
            w === "book_first_text" ||
            w === "two_box_bounds" ||
            w === "multi_part_inputs"
          ) {
            activeWidget = w;
            inPractice = true;
            auditNotes.push(
              `\`gr9_num_001\` rendered a chip/choice widget; paper-first typed input, \`FORMAT_INTERCEPT\`, 1-slip retry, and Socratic recovery checks were executed on \`${candidateNode}\` (\`${w}\`).`
            );
            break;
          }
        }
      }

      if (inPractice) {
        await captureAuditedScreenshot({
          page,
          fileName: "04_practice_paper_first_input.png",
          label: "Practice Paper-First Input",
          records: screenshotRecords,
          note: `Node ${latestProblem?.node_id || "active"} (${activeWidget})`,
        });

        // 05_format_intercept_nudge.png — submit malformed input "???"
        let formatInterceptReached = false;
        if (
          activeWidget === "book_first_text" ||
          activeWidget === "two_box_bounds" ||
          activeWidget === "multi_part_inputs"
        ) {
          const fmtRes = await fillAndSubmitTextInput(page, "???");
          const banner = page
            .locator(
              '[data-testid="submit-feedback-banner"]:visible, [data-testid="trap-diagnostic-banner"]:visible, [data-testid="missing-degree-diagnostic-banner"]:visible'
            )
            .first();
          const bannerText = (await banner.innerText().catch(() => "")) || "";
          if (
            fmtRes?.evaluation_status === "FORMAT_INTERCEPT" ||
            /format|no penalty|bracket|notation/i.test(bannerText)
          ) {
            formatInterceptReached = true;
          } else {
            // Secondary format probe (unmatched bracket) if "???" was treated differently
            const retryFmt = await fillAndSubmitTextInput(page, "(2 + 3");
            const retryText = (await banner.innerText().catch(() => "")) || "";
            if (
              retryFmt?.evaluation_status === "FORMAT_INTERCEPT" ||
              /format|no penalty|bracket|notation/i.test(retryText)
            ) {
              formatInterceptReached = true;
            }
          }
        }

        if (formatInterceptReached) {
          await captureAuditedScreenshot({
            page,
            fileName: "05_format_intercept_nudge.png",
            label: "FORMAT_INTERCEPT Nudge",
            records: screenshotRecords,
            note: "Triggered non-penalising FORMAT_INTERCEPT banner",
          });
        } else {
          recordSkippedScreenshot(
            screenshotRecords,
            "05_format_intercept_nudge.png",
            "FORMAT_INTERCEPT Nudge",
            `Backend did not return FORMAT_INTERCEPT for malformed input on ${latestProblem?.node_id || "active node"}`
          );
        }

        // 06_one_slip_calm_banner.png — trigger calm 1-slip retry banner
        let slipBannerVisible = await page
          .locator('[data-testid="slip-retry-fork-banner"]:visible')
          .first()
          .isVisible()
          .catch(() => false);

        if (
          !slipBannerVisible &&
          (activeWidget === "book_first_text" ||
            activeWidget === "two_box_bounds" ||
            activeWidget === "multi_part_inputs")
        ) {
          const wrongValue =
            activeWidget === "two_box_bounds" ? "999; 1000" : "999999";
          await fillAndSubmitTextInput(page, wrongValue);
          slipBannerVisible = await page
            .locator('[data-testid="slip-retry-fork-banner"]:visible')
            .first()
            .isVisible()
            .catch(() => false);
        }

        if (slipBannerVisible) {
          await captureAuditedScreenshot({
            page,
            fileName: "06_one_slip_calm_banner.png",
            label: "Calm 1-Slip Retry Banner",
            records: screenshotRecords,
            note: "Calm 1-slip retry fork displayed",
          });
        } else {
          recordSkippedScreenshot(
            screenshotRecords,
            "06_one_slip_calm_banner.png",
            "Calm 1-Slip Retry Banner",
            `1-slip retry fork banner was not returned on ${latestProblem?.node_id || "active node"}`
          );
        }

        // 07_socratic_recovery.png — trigger Socratic recovery turn
        let socraticVisible = false;
        const stepByStepBtn = page
          .locator('[data-testid="retry-fork-step-by-step-btn"]:visible')
          .first();
        if (await stepByStepBtn.isVisible().catch(() => false)) {
          const choicePromise = page
            .waitForResponse(
              (res) =>
                res.url().includes("/v1/practice/retry-choice") &&
                res.request().method() === "POST",
              { timeout: 10000 }
            )
            .catch(() => null);
          await stepByStepBtn.click();
          await choicePromise;
          await settleUi(page, 400);
          socraticVisible = true;
        } else {
          const feedbackBanner = page
            .locator(
              '[data-testid="submit-feedback-banner"]:visible, [data-testid="multiline-retry-hint"]:visible'
            )
            .first();
          if (await feedbackBanner.isVisible().catch(() => false)) {
            const text = await feedbackBanner.innerText().catch(() => "");
            if (/guided|step by step|hint|retry|socratic/i.test(text)) {
              socraticVisible = true;
            }
          }
        }

        if (socraticVisible) {
          await captureAuditedScreenshot({
            page,
            fileName: "07_socratic_recovery.png",
            label: "Socratic Recovery Turn",
            records: screenshotRecords,
            note: "S1 Socratic guided recovery state displayed",
          });
        } else {
          recordSkippedScreenshot(
            screenshotRecords,
            "07_socratic_recovery.png",
            "Socratic Recovery Turn",
            "Socratic recovery state was not reached on active question"
          );
        }

        // Complete 1–2 questions through to summary/progress view
        let reachedMasterySummary = false;
        const targetPass1Questions = 2;
        for (let attempt = 0; attempt < 3 && pass1CompletedQuestions < targetPass1Questions; attempt += 1) {
          const submitOutcome = await submitCanonicalAnswerForActiveQuestion({
            page,
            apiUrl: opts.apiUrl,
            authToken: learnerContext.authToken,
            latestProblem,
          });
          if (!submitOutcome.submitted) break;
          pass1CompletedQuestions += 1;
          const navResult = await advanceAfterQuestionSubmission(page);
          if (navResult === "MASTERY_SUMMARY") {
            reachedMasterySummary = true;
            break;
          }
        }

        // 08_session_summary.png
        if (reachedMasterySummary) {
          await captureAuditedScreenshot({
            page,
            fileName: "08_session_summary.png",
            label: "Session Progress / Summary",
            records: screenshotRecords,
            note: "Node Mastery Summary card captured",
          });
        } else {
          const backToDash = await returnToDashboard(page, opts.timeoutMs);
          if (backToDash) {
            const progressTab = page
              .getByRole("tab", {
                name: /Progress & Ranks/i,
              })
              .filter({ visible: true })
              .first();
            if (await progressTab.isVisible().catch(() => false)) {
              await progressTab.click();
              await settleUi(page, 450);
            }
            await captureAuditedScreenshot({
              page,
              fileName: "08_session_summary.png",
              label: "Session Progress / Summary",
              records: screenshotRecords,
              note: `Learn Dashboard Progress & Ranks summary after ${pass1CompletedQuestions} completed question(s)`,
            });
          } else {
            recordSkippedScreenshot(
              screenshotRecords,
              "08_session_summary.png",
              "Session Progress / Summary",
              "Could not reach Node Mastery Summary or Dashboard Progress summary"
            );
          }
        }
      } else {
        for (const file of [
          "04_practice_paper_first_input.png",
          "05_format_intercept_nudge.png",
          "06_one_slip_calm_banner.png",
          "07_socratic_recovery.png",
          "08_session_summary.png",
        ]) {
          const item = SCREENSHOT_CATALOG.find((c) => c.file === file);
          recordSkippedScreenshot(
            screenshotRecords,
            file,
            item?.label || file,
            "Practice stage was not entered during Pass 1"
          );
        }
      }
    }

    const pass1Snapshot = meter.getSnapshot("pass1");
    console.log(
      `[pass1] Cold Cache total: ${formatKb(pass1Snapshot.totalBytes)} (${formatMb(pass1Snapshot.totalBytes)}) across ${pass1Snapshot.totalRequests} requests`
    );

    // =========================================================================
    // PASS 2 — WARM CACHE (RETURNING DAILY HOMEWORK / DAY 2)
    // Same browser context — HTTP cache preserved (do NOT clear cache)
    // =========================================================================
    if (authenticatedReady) {
      // Ensure we are back on the Learn Dashboard before starting Pass 2 reload
      await returnToDashboard(page, opts.timeoutMs).catch(() => {});
    }

    meter.setActivePass("pass2");
    console.log("\n--- Pass 2: Warm Cache (Returning Daily Homework / Day 2) ---");

    const questionByteSamples = [];
    let warmReloadBytes = 0;

    if (authenticatedReady) {
      // Single full reload of Learn Dashboard with warm HTTP cache preserved
      const beforeReloadBytes = meter.getTotalBytes("pass2");
      await page.reload({
        waitUntil: "domcontentloaded",
        timeout: opts.timeoutMs,
      });
      await waitForDashboard(page, opts.timeoutMs);
      warmReloadBytes = meter.getTotalBytes("pass2") - beforeReloadBytes;
      console.log(
        `[pass2] Warm dashboard reload: ${formatKb(warmReloadBytes)}`
      );

      // Complete 5 returning practice questions across gr9_num_001 and gr9_num_002
      const warmNodesPlan = [
        { nodeId: "gr9_num_001", targetCount: Math.ceil(opts.warmQuestions / 2) },
        {
          nodeId: "gr9_num_002",
          targetCount: Math.floor(opts.warmQuestions / 2),
        },
      ];

      for (const plan of warmNodesPlan) {
        if (plan.targetCount <= 0) continue;
        const backOk = await returnToDashboard(page, opts.timeoutMs);
        if (!backOk) break;

        const opened = await openNodeFromDashboard(
          page,
          plan.nodeId,
          opts.timeoutMs
        );
        if (!opened) {
          auditNotes.push(
            `Pass 2 could not open \`${plan.nodeId}\` from the Learn Dashboard.`
          );
          continue;
        }
        const entered = await advanceFromLessonToPractice(page, opts.timeoutMs);
        if (!entered) continue;

        for (let q = 0; q < plan.targetCount; q += 1) {
          const beforeQBytes = meter.getTotalBytes("pass2");
          const outcome = await submitCanonicalAnswerForActiveQuestion({
            page,
            apiUrl: opts.apiUrl,
            authToken: learnerContext.authToken,
            latestProblem,
          });
          if (!outcome.submitted) {
            auditNotes.push(
              `Pass 2 stopped early on \`${plan.nodeId}\` question ${q + 1}: ${outcome.reason || "could not submit"}.`
            );
            break;
          }
          const navState = await advanceAfterQuestionSubmission(page);
          const deltaBytes = meter.getTotalBytes("pass2") - beforeQBytes;
          questionByteSamples.push({
            nodeId: plan.nodeId,
            index: questionByteSamples.length + 1,
            bytes: deltaBytes,
          });
          console.log(
            `[pass2] Question ${questionByteSamples.length} (${plan.nodeId}): ${formatKb(deltaBytes)}`
          );

          if (navState === "MASTERY_SUMMARY") {
            break;
          }
        }
      }
    } else {
      auditNotes.push(
        "Pass 2 warm-cache practice loop was skipped because the Sign-In gate remained active."
      );
    }

    const pass2Snapshot = meter.getSnapshot("pass2");
    console.log(
      `[pass2] Warm Cache total: ${formatKb(pass2Snapshot.totalBytes)} (${formatMb(pass2Snapshot.totalBytes)}) across ${pass2Snapshot.totalRequests} requests (${pass2Snapshot.cachedRequests} cache hits)`
    );

    // Production vs Development bundle verdict
    const devIndicators = Array.from(
      new Set([...pass1Snapshot.devIndicators, ...pass2Snapshot.devIndicators])
    );
    const isDevBuild =
      devIndicators.length > 0 || coverUx?.buildProbe?.nextDataBuildId === "development";
    const productionBuildCheck = isDevBuild
      ? {
          isProduction: false,
          summary:
            "**Warning — Development Next.js Bundle Detected** (not `NODE_ENV=production`)",
          details: `Detected dev indicator(s): ${
            devIndicators.join(", ") || "buildId=development"
          }. Rebuild with \`npm run build\` (\`next build --webpack\`) and serve with \`npm run start\` before sharing parent data figures.`,
        }
      : {
          isProduction: true,
          summary:
            "**Verified Production Build** (no `webpack-hmr` / dev runtime detected)",
          details: coverUx?.buildProbe?.hasHashedNextChunks
            ? `Content-hashed \`/_next/static/chunks/\` production assets confirmed (${coverUx.buildProbe.scriptCount} scripts loaded).`
            : "No development HMR or React Fast Refresh bundles observed.",
        };

    const reportMarkdown = buildMarkdownReport({
      timestampSast,
      opts,
      learnerContext,
      productionBuildCheck,
      pass1: pass1Snapshot,
      pass2: pass2Snapshot,
      warmReloadBytes,
      questionByteSamples,
      screenshotRecords,
      auditNotes,
    });

    fs.writeFileSync(REPORT_PATH, reportMarkdown, "utf8");
    fs.writeFileSync(
      SUMMARY_JSON_PATH,
      JSON.stringify(
        {
          timestampSast,
          appUrl: opts.appUrl,
          apiUrl: opts.apiUrl,
          viewport: VIEWPORT,
          deviceScaleFactor: DEVICE_SCALE_FACTOR,
          learnerId: learnerContext.learnerId,
          productionBuildCheck,
          pass1: pass1Snapshot,
          pass2: pass2Snapshot,
          warmReloadBytes,
          questionByteSamples,
          screenshots: Object.fromEntries(screenshotRecords),
          auditNotes,
        },
        null,
        2
      ),
      "utf8"
    );

    console.log(`\nReport written to : ${REPORT_PATH}`);
    console.log(`JSON summary      : ${SUMMARY_JSON_PATH}`);
  } finally {
    if (browser) {
      await browser.close();
    }
  }
}

runAudit().catch((err) => {
  console.error(
    `[mobile_ux_data_audit] Fatal error: ${err instanceof Error ? err.message : String(err)}`
  );
  process.exit(1);
});
