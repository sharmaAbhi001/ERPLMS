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
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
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
    } catch {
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

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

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
    throw new ApiError(
      json.message ?? `API ${response.status}`,
      response.status,
      json.details,
    );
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
  const response = await fetch(`${API_URL}${path}`, {
    method: "POST",
    headers,
    body: formData,
    credentials: "include",
  });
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

export { API_URL };
