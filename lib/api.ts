const LOCAL_OR_PRIVATE_HOST_RE =
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})$/i;

function isLocalOrPrivateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return LOCAL_OR_PRIVATE_HOST_RE.test(parsed.hostname);
  } catch {
    return false;
  }
}

/**
 * Resolve the Axiom FastAPI backend URL at request time.
 *
 * - Production/staging: honours an explicit non-local NEXT_PUBLIC_API_BASE_URL.
 * - Local / Wi-Fi LAN dev: derives `http://<window.location.hostname>:8000`
 *   dynamically so DHCP IP changes never break host or LAN tester devices.
 * - SSR fallback: returns `http://127.0.0.1:8000`.
 */
export function getApiBaseUrl(): string {
  const envUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");
  if (envUrl && !isLocalOrPrivateUrl(envUrl)) {
    return envUrl;
  }
  if (typeof window !== "undefined" && window.location?.hostname) {
    const host = window.location.hostname.includes(":")
      ? `[${window.location.hostname}]`
      : window.location.hostname;
    return `http://${host}:8000`;
  }
  return "http://127.0.0.1:8000";
}
