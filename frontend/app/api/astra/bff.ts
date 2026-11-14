/**
 * Same-origin BFF for the browser: `/api/astra/<path>` → `${ASTRA_API_URL}/<path>`.
 *
 * The mission API has no CORS and the session token lives in an httpOnly cookie, so client
 * components never call the backend directly. The forwarder:
 *  - only forwards whitelisted API roots (docs/Interface_Donnees_API.md §3), segment by segment,
 *    so a caller cannot point the request (and its token) at another route or host;
 *  - adds `Authorization: Bearer <token>` from the session cookie;
 *  - streams request bodies (JSON or multipart uploads) and responses without buffering;
 *  - times out → 504 `{ code: "upstream_timeout" }`; unreachable server → 502
 *    `{ code: "upstream_unreachable" }` (the client outbox treats both as "offline");
 *  - maps an upstream 401 to 401 `{ code: "unauthorized" }` so the UI can ask to sign in again.
 *
 * Kept out of route.ts (which may only export HTTP handlers) so it can be unit-tested.
 */
import type { NextRequest } from "next/server";
import { OFFLINE_SESSION, SESSION_COOKIE } from "@/lib/server/cookies";

export type BffConfig = {
  apiUrl: string;
  /** Session cookie set by the sign-in Server Action (lib/server/session.ts). */
  sessionCookie: string;
  timeoutMs: number;
  /** Uploads (multipart) and document downloads. */
  longTimeoutMs: number;
};

function positive(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function configFromEnv(env: Record<string, string | undefined> = process.env): BffConfig {
  return {
    apiUrl: (env.ASTRA_API_URL || "http://localhost:3000").replace(/\/+$/, ""),
    sessionCookie: SESSION_COOKIE,
    timeoutMs: positive(env.ASTRA_PROXY_TIMEOUT_MS, 15_000),
    longTimeoutMs: positive(env.ASTRA_PROXY_UPLOAD_TIMEOUT_MS, 120_000),
  };
}

/** First path segment the browser may reach. Everything else (auth, telemetry, docs…) is refused. */
const ALLOWED_ROOTS = new Set(["me", "alerts", "dashboards", "preferences", "missions", "sync", "questionnaires", "health"]);
/** Roots the backend serves without a session (no 401 short-circuit when the cookie is missing). */
const PUBLIC_ROOTS = new Set(["missions", "questionnaires", "health"]);

/** Request headers worth forwarding. Cookies, host, origin… never leave the BFF. */
const FORWARD_REQUEST_HEADERS = ["accept", "accept-language", "content-type", "content-length", "if-match", "if-none-match"];
/** Response headers passed back. content-encoding / length are dropped: fetch already decoded the body. */
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-disposition", "etag", "last-modified", "location", "retry-after"];

export type BffContext = { params: Promise<{ path: string[] }> };

function json(status: number, body: Record<string, unknown>): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** Validates and re-encodes the catch-all segments; null when the path is not allowed. */
export function upstreamPath(segments: string[] | undefined): string | null {
  if (!segments?.length || !ALLOWED_ROOTS.has(segments[0])) return null;
  for (const s of segments) {
    if (!s || s === "." || s === ".." || /[/\\\0]/.test(s)) return null;
  }
  return segments.map(encodeURIComponent).join("/");
}

/**
 * Session token from the httpOnly cookie (raw token, or a JSON value carrying `token`).
 * An offline demo session has no token: writes stay queued until a real sign-in.
 */
export function tokenFromCookie(raw: string | undefined): string | null {
  if (!raw || raw === OFFLINE_SESSION) return null;
  if (raw.startsWith("{")) {
    try {
      const parsed: unknown = JSON.parse(raw);
      const token = (parsed as { token?: unknown } | null)?.token;
      return typeof token === "string" && token ? token : null;
    } catch {
      return null;
    }
  }
  return raw;
}

export function createForwarder(config: BffConfig) {
  return async function forward(request: NextRequest, { params }: BffContext): Promise<Response> {
    const { path: segments } = await params;
    const path = upstreamPath(segments);
    if (!path) return json(404, { error: "Unknown API route", code: "not_proxied" });

    const token = tokenFromCookie(request.cookies.get(config.sessionCookie)?.value);
    if (!token && !PUBLIC_ROOTS.has(segments[0])) {
      return json(401, { error: "Authentication required", code: "unauthorized" });
    }

    const headers = new Headers();
    for (const name of FORWARD_REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (token) headers.set("authorization", `Bearer ${token}`);

    const method = request.method.toUpperCase();
    const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null;
    const long =
      (request.headers.get("content-type") ?? "").startsWith("multipart/") || segments[segments.length - 1] === "document";
    const timeout = AbortSignal.timeout(long ? config.longTimeoutMs : config.timeoutMs);
    const signal = AbortSignal.any([request.signal, timeout]);

    let upstream: Response;
    try {
      upstream = await fetch(`${config.apiUrl}/${path}${request.nextUrl.search}`, {
        method,
        headers,
        body: hasBody ? request.body : undefined,
        // Required by undici to stream a ReadableStream request body.
        ...(hasBody ? { duplex: "half" } : null),
        redirect: "manual",
        cache: "no-store",
        signal,
      } as RequestInit);
    } catch (error) {
      if (timeout.aborted) return json(504, { error: "Mission server timeout", code: "upstream_timeout" });
      if (request.signal.aborted) return new Response(null, { status: 499 });
      console.error("[bff] mission server unreachable:", method, path, error instanceof Error ? error.message : error);
      return json(502, { error: "Mission server unreachable", code: "upstream_unreachable" });
    }

    if (upstream.status === 401) {
      await upstream.body?.cancel().catch(() => {});
      return json(401, { error: "Authentication required", code: "unauthorized" });
    }

    const out = new Headers({ "cache-control": "no-store" });
    for (const name of FORWARD_RESPONSE_HEADERS) {
      const value = upstream.headers.get(name);
      if (value) out.set(name, value);
    }
    const bodyless = method === "HEAD" || [101, 204, 205, 304].includes(upstream.status);
    if (bodyless) await upstream.body?.cancel().catch(() => {});
    return new Response(bodyless ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: out,
    });
  };
}
