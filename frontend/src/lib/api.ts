import { say } from "@/lib/words";

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000/api";

export type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  data: T;
  details?: unknown;
};

const LEGACY_TOKEN_KEY = "erplms_access_token";

/**
 * The access token lives in memory only.
 *
 * It used to sit in localStorage, which made it readable by any XSS on the page and
 * left it there long after the tab closed. The refresh token is an httpOnly cookie,
 * so a reload re-mints the access token through `silentRefresh()` -- and the session
 * workspace re-establishes its SESSION-level claim from the route (see SessionLayout).
 */
let accessToken: string | null = null;

/** One-shot cleanup of tokens written by an earlier build. */
try {
  localStorage.removeItem(LEGACY_TOKEN_KEY);
} catch {
  // storage unavailable (private mode / SSR) -- nothing to clean up
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  /** Seconds the server asked us to wait. */
  retryAfter?: number;
  /** `status` 0 means the server could not be reached at all. */
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

/** The server gave no real answer (no internet, too busy, broken for a moment), so trying again can help. */
export function isPassing(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 0 || e.status === 429 || e.status >= 500);
}

/** `fetch`, with one clear error when nothing can be reached. */
async function reach(path: string, options: RequestInit): Promise<Response> {
  try {
    return await fetch(`${API_URL}${path}`, { ...options, credentials: "include" });
  } catch {
    throw new ApiError(say("Can't reach the school server. Check your internet and try again."), 0);
  }
}

/** Parse backend Zod details into a dotted-path → message map. */
export function parseZodFieldErrors(details: unknown): Record<string, string> {
  if (!details || typeof details !== "object") return {};

  const record = details as {
    fields?: Record<string, string>;
    issues?: { path?: string; message?: string }[];
  };

  if (record.fields && typeof record.fields === "object") {
    return { ...record.fields };
  }

  const out: Record<string, string> = {};
  if (Array.isArray(record.issues)) {
    for (const issue of record.issues) {
      if (!issue?.path || !issue.message) continue;
      if (!(issue.path in out)) out[issue.path] = issue.message;
    }
  }
  return out;
}

const AUTH_NO_REFRESH = new Set([
  "/auth/login",
  "/auth/refresh",
  "/auth/logout",
  "/auth/forgot-password",
  "/auth/forgot-password/verify",
  "/auth/reset-password",
]);

type RequestMeta = { skipRefresh?: boolean };

let inFlightRefresh: Promise<string | null> | null = null;
let onAuthFailure: (() => void) | null = null;

export function setAuthFailureHandler(handler: (() => void) | null) {
  onAuthFailure = handler;
}

function notifyAuthFailure() {
  onAuthFailure?.();
}

function pathWithoutQuery(path: string): string {
  const q = path.indexOf("?");
  return q === -1 ? path : path.slice(0, q);
}

function shouldAttemptRefresh(path: string, skipRefresh?: boolean): boolean {
  if (skipRefresh) return false;
  return !AUTH_NO_REFRESH.has(pathWithoutQuery(path));
}

/**
 * Asks for a new access token. Returns null only when the server says this sign-in is over.
 * When the server is busy or cannot be reached the person stays signed in, and the error is
 * thrown for the page to show: a weak connection must never sign anyone out.
 */
async function refreshAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;
  inFlightRefresh = (async () => {
    try {
      const data = await request<{ accessToken: string }>(
        "/auth/refresh",
        { method: "POST" },
        { skipRefresh: true },
      );
      setAccessToken(data.accessToken);
      return data.accessToken;
    } catch (e) {
      if (isPassing(e)) throw e;
      setAccessToken(null);
      notifyAuthFailure();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();
  return inFlightRefresh;
}

async function handleUnauthorized<T>(
  path: string,
  retry: () => Promise<T>,
  skipRefresh?: boolean,
): Promise<T | null> {
  if (!shouldAttemptRefresh(path, skipRefresh)) return null;
  const token = await refreshAccessToken();
  if (!token) return null;
  return retry();
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  meta: RequestMeta = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await reach(path, { ...options, headers });

  const json = (await response.json().catch(() => ({}))) as ApiEnvelope<T> & {
    message?: string;
  };

  if (!response.ok || json.success === false) {
    if (response.status === 401) {
      const retried = await handleUnauthorized(
        path,
        () => request<T>(path, options, { skipRefresh: true }),
        meta.skipRefresh,
      );
      if (retried !== null) return retried;
    }
    const error = new ApiError(
      json.message ?? `API ${response.status}`,
      response.status,
      json.details,
    );
    error.retryAfter = Number(response.headers.get("Retry-After")) || undefined;
    throw error;
  }

  return json.data as T;
}

export async function silentRefresh(): Promise<string | null> {
  return refreshAccessToken();
}

export async function apiGet<T>(path: string): Promise<T> {
  return request<T>(path);
}

export async function apiPost<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "POST",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

const TRIES = 3;
const TRY_TIMEOUT_MS = 20_000;
const MAX_PAUSE_MS = 10_000;
/** Longest time three tries can take. */
export const CRITICAL_WAIT_MS = TRIES * TRY_TIMEOUT_MS + 2 * MAX_PAUSE_MS + 10_000;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/**
 * For saves that matter most (attendance, fees): at most three tries, then it fails.
 * Every try carries the same key, so the server saves it once however many arrive.
 * A clear "no" from the server is final and is not tried again.
 */
export async function postCritical<T>(path: string, body: unknown, key: string, wait = pause): Promise<T> {
  for (let n = 1; ; n += 1) {
    try {
      return await request<T>(path, { method: "POST", body: JSON.stringify(body), headers: { "Idempotency-Key": key }, signal: AbortSignal.timeout(TRY_TIMEOUT_MS) });
    } catch (e) {
      // Without any internet the next tries cannot work; the save waits on the device instead.
      if (n >= TRIES || !isPassing(e) || (typeof navigator !== "undefined" && navigator.onLine === false)) throw e;
      const asked = (e as ApiError).retryAfter;
      await wait(asked ? Math.min(asked * 1000, MAX_PAUSE_MS) : n * 1000);
    }
  }
}

export async function apiPatch<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "PATCH",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function apiPut<T>(path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method: "PUT",
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export async function apiDelete<T>(path: string): Promise<T> {
  return request<T>(path, { method: "DELETE" });
}

export async function apiUpload<T>(
  path: string,
  formData: FormData,
  skipRefresh = false,
): Promise<T> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await reach(path, { method: "POST", headers, body: formData });
  const json = (await response.json().catch(() => ({}))) as ApiEnvelope<T> & { message?: string };
  if (!response.ok || json.success === false) {
    if (response.status === 401) {
      const retried = await handleUnauthorized(
        path,
        () => apiUpload<T>(path, formData, true),
        skipRefresh,
      );
      if (retried !== null) return retried;
    }
    throw new ApiError(json.message ?? `API ${response.status}`, response.status, json.details);
  }
  return json.data as T;
}

/** Fetches a protected file and hands it to the browser as a download. */
export async function apiDownload(path: string, fileName: string, skipRefresh = false): Promise<void> {
  const token = getAccessToken();
  const response = await reach(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (response.status === 401 && !skipRefresh && (await silentRefresh())) return apiDownload(path, fileName, true);
  if (!response.ok) {
    const json = (await response.json().catch(() => ({}))) as { message?: string };
    throw new ApiError(json.message ?? "The file could not be opened", response.status);
  }
  const type = response.headers.get("content-type") ?? "";
  const link = document.createElement("a");
  link.href = URL.createObjectURL(await response.blob());
  link.download = `${fileName}.${type.includes("pdf") ? "pdf" : type.includes("png") ? "png" : "jpg"}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

export { API_URL };
