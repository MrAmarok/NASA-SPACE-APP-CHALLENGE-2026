import "server-only";
import { API_URL, TIMEOUTS } from "./config";

/** The mission server could not be reached (network error, timeout, gateway error). */
export class BackendUnreachableError extends Error {
  constructor(
    readonly path: string,
    options?: { cause?: unknown },
  ) {
    super(`Mission server unreachable (${path})`, options);
    this.name = "BackendUnreachableError";
  }
}

/** The mission server answered with a non-2xx status (401, 404, 501…). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
    readonly body: unknown,
  ) {
    super(`Mission server answered ${status} (${path})`);
    this.name = "ApiError";
  }
}

export const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

export type ApiRequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** Bearer token (the session cookie value). */
  token?: string | null;
  /** JSON body. */
  body?: unknown;
  query?: Record<string, string | number | boolean | null | undefined>;
  timeoutMs?: number;
};

function buildUrl(path: string, query: ApiRequestOptions["query"]) {
  const url = new URL(`${API_URL}${path.startsWith("/") ? path : `/${path}`}`);
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value != null) url.searchParams.set(key, String(value));
  }
  return url;
}

/**
 * JSON call to the mission server, server side only (Server Components, Server Actions,
 * Route Handlers). Adds the Bearer token, applies a timeout and normalizes failures:
 * `BackendUnreachableError` when the server cannot be reached, `ApiError` otherwise.
 */
export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { method = "GET", token, body, query, timeoutMs = TIMEOUTS.read } = options;
  const headers = new Headers({ accept: "application/json" });
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (body !== undefined) headers.set("content-type", "application/json");

  let response: Response;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw new BackendUnreachableError(path, { cause });
  }

  // A reverse proxy in front of the mission server answers 502–504 when it is down.
  if (response.status >= 502 && response.status <= 504) {
    throw new BackendUnreachableError(path, { cause: response.status });
  }

  let payload: unknown = null;
  try {
    const text = await response.text();
    payload = text ? JSON.parse(text) : null;
  } catch (cause) {
    // The body stream timed out, or the server sent something that is not JSON.
    if (cause instanceof SyntaxError) throw new ApiError(response.status, path, null);
    throw new BackendUnreachableError(path, { cause });
  }

  if (!response.ok) throw new ApiError(response.status, path, payload);
  return payload as T;
}
