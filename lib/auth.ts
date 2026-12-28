import { getApiBaseUrl } from "./api";

export interface AuthUser {
  learner_id: string;
  email: string;
  display_name: string;
  role: "student" | "teacher" | "admin" | string;
  enrolled_grade: number;
}

const ACCESS_TOKEN_KEY = "axiom_access_token";
const AUTH_USER_KEY = "axiom_auth_user";
export const AUTH_UNAUTHORIZED_EVENT = "axiom:auth-unauthorized";

export function isAuthRequired(): boolean {
  const flag = process.env.NEXT_PUBLIC_REQUIRE_AUTH?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV === "production";
}

export function isInspectorEnvEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_ENABLE_INSPECTOR?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export function isDevRoutesEnvEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_ENABLE_DEV_ROUTES?.trim().toLowerCase();
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV !== "production";
}

export function getGoogleClientId(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "").trim();
}

function parseStoredAuthUser(raw: string | null): AuthUser | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (
      typeof parsed.learner_id === "string" &&
      typeof parsed.email === "string" &&
      typeof parsed.display_name === "string"
    ) {
      return {
        learner_id: parsed.learner_id,
        email: parsed.email,
        display_name: parsed.display_name,
        role: typeof parsed.role === "string" ? parsed.role : "student",
        enrolled_grade:
          typeof parsed.enrolled_grade === "number" ? parsed.enrolled_grade : 9,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function isStoredSessionRemembered(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const localToken = window.localStorage.getItem(ACCESS_TOKEN_KEY);
    if (localToken && localToken.trim()) return true;
  } catch {
    /* ignore localStorage errors */
  }
  try {
    const sessionToken = window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
    if (sessionToken && sessionToken.trim()) return false;
  } catch {
    /* ignore sessionStorage errors */
  }
  return true;
}

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const localToken = window.localStorage.getItem(ACCESS_TOKEN_KEY);
    if (localToken && localToken.trim()) return localToken.trim();
  } catch {
    /* ignore localStorage errors */
  }
  try {
    const sessionToken = window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
    return sessionToken && sessionToken.trim() ? sessionToken.trim() : null;
  } catch {
    return null;
  }
}

export function getStoredAuthUser(): AuthUser | null {
  if (typeof window === "undefined") return null;
  try {
    const localUser = parseStoredAuthUser(
      window.localStorage.getItem(AUTH_USER_KEY)
    );
    if (localUser) return localUser;
  } catch {
    /* ignore localStorage errors */
  }
  try {
    return parseStoredAuthUser(window.sessionStorage.getItem(AUTH_USER_KEY));
  } catch {
    return null;
  }
}

export function saveAuthSession(
  token: string,
  user: AuthUser,
  rememberMe: boolean = true
): void {
  if (typeof window === "undefined") return;
  const serializedUser = JSON.stringify(user);
  if (rememberMe) {
    try {
      window.localStorage.setItem(ACCESS_TOKEN_KEY, token);
      window.localStorage.setItem(AUTH_USER_KEY, serializedUser);
    } catch {
      /* ignore localStorage errors */
    }
    try {
      window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
      window.sessionStorage.removeItem(AUTH_USER_KEY);
    } catch {
      /* ignore sessionStorage errors */
    }
  } else {
    try {
      window.sessionStorage.setItem(ACCESS_TOKEN_KEY, token);
      window.sessionStorage.setItem(AUTH_USER_KEY, serializedUser);
    } catch {
      /* ignore sessionStorage errors */
    }
    try {
      window.localStorage.removeItem(ACCESS_TOKEN_KEY);
      window.localStorage.removeItem(AUTH_USER_KEY);
    } catch {
      /* ignore localStorage errors */
    }
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(AUTH_USER_KEY);
  } catch {
    /* ignore localStorage errors */
  }
  try {
    window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    window.sessionStorage.removeItem(AUTH_USER_KEY);
  } catch {
    /* ignore sessionStorage errors */
  }
}

export function handleUnauthorizedResponse(status: number): boolean {
  if (status !== 401) return false;
  clearAuthSession();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AUTH_UNAUTHORIZED_EVENT));
  }
  return true;
}

export function getAuthHeaders(
  extra?: Record<string, string>
): Record<string, string> {
  const headers: Record<string, string> = extra ? { ...extra } : {};
  const token = getStoredAccessToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function parseAuthUserPayload(payload: unknown): AuthUser | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const candidate =
    record.user && typeof record.user === "object"
      ? (record.user as Record<string, unknown>)
      : record;
  if (
    typeof candidate.learner_id === "string" &&
    typeof candidate.email === "string"
  ) {
    return {
      learner_id: candidate.learner_id,
      email: candidate.email,
      display_name:
        typeof candidate.display_name === "string" &&
        candidate.display_name.trim()
          ? candidate.display_name
          : candidate.email,
      role: typeof candidate.role === "string" ? candidate.role : "student",
      enrolled_grade:
        typeof candidate.enrolled_grade === "number"
          ? candidate.enrolled_grade
          : 9,
    };
  }
  return null;
}

export async function signInWithGoogleCredential(
  idToken: string,
  rememberMe: boolean = true
): Promise<AuthUser> {
  const apiBase = getApiBaseUrl();
  let res: Response | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 2; attempt++) {
    res = null;
    try {
      res = await fetch(`${apiBase}/v1/auth/google`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ id_token: idToken, remember_me: rememberMe }),
      });

      if (res.status !== 502 && res.status !== 503 && res.status !== 504) {
        break;
      }
    } catch (err) {
      lastError = err;
    }

    if (attempt === 0) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
    }
  }

  if (!res) {
    throw new Error(
      lastError instanceof Error &&
        lastError.message &&
        lastError.message !== "Failed to fetch"
        ? lastError.message
        : "Could not reach the Axiom server while it was waking up. Please try signing in again."
    );
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const detail =
      typeof errBody?.detail === "string" && errBody.detail.trim()
        ? errBody.detail.trim()
        : res.status === 403
        ? "Access is restricted to authorised @harvestschools.org.za Google Workspace accounts."
        : res.status === 503
        ? "Google Sign-In is temporarily unavailable on the server. Please try again shortly or contact your educator."
        : `Sign-in failed (HTTP ${res.status}).`;
    throw new Error(detail);
  }

  const data = (await res.json()) as Record<string, unknown>;
  const token =
    typeof data.access_token === "string" && data.access_token.trim()
      ? data.access_token.trim()
      : typeof data.token === "string" && data.token.trim()
      ? data.token.trim()
      : null;
  const user = parseAuthUserPayload(data);

  if (!token || !user) {
    throw new Error("Invalid authentication response received from server.");
  }

  saveAuthSession(token, user, rememberMe);
  return user;
}

const AUTH_ME_TIMEOUT_MS = 8000;

export async function fetchCurrentAuthUser(): Promise<AuthUser | null> {
  const token = getStoredAccessToken();
  if (!token) return null;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort();
  }, AUTH_ME_TIMEOUT_MS);

  try {
    const apiBase = getApiBaseUrl();
    const res = await fetch(`${apiBase}/v1/auth/me`, {
      method: "GET",
      headers: getAuthHeaders({ Accept: "application/json" }),
      cache: "no-store",
      signal: controller.signal,
    });

    if (res.status === 401) {
      clearAuthSession();
      return null;
    }

    if (!res.ok) {
      return null;
    }

    const data: unknown = await res.json();
    const user = parseAuthUserPayload(data);
    if (!user) return null;
    saveAuthSession(token, user, isStoredSessionRemembered());
    return user;
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
