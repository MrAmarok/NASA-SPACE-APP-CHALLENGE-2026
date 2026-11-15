/**
 * Same-origin BFF for the browser: `/api/astra/<path>` → `${ASTRA_API_URL}/<path>`.
 *
 * The mission API has no CORS and the session token lives in an httpOnly cookie, so client
 * components never call the backend directly. The forwarder:
 *  - only forwards whitelisted API roots (docs/Data_API_Interface.md §3), segment by segment,
 *    so a caller cannot point the request (and its token) at another route or host;
 *  - adds `Authorization: Bearer <token>` from the session cookie;
 *  - streams request bodies (JSON or multipart uploads) and responses without buffering
 *    (uploads, document downloads and the CSV export get the long timeout);
 *  - times out → 504 `{ code: "upstream_timeout" }`; unreachable server → 502
 *    `{ code: "upstream_unreachable" }` (the client outbox treats both as "offline");
 *  - maps an upstream 401 to 401 `{ code: "unauthorized" }` so the UI can ask to sign in again.
 *
 * Queued writes (lib/outbox.ts) carry `x-astra-owner: <astronaut code>`. When that astronaut is
 * not the one signed in (logged out, someone else on the station, offline login), the request
 * uses the device sync credential (lib/server/sync-jar.ts) instead — only on the outbox routes
 * (SYNC_ROUTES). A kept PIN is checked with POST /auth/crew-login and swapped for a token; the
 * updated jar goes back in a Set-Cookie. Errors: 401 `owner_unavailable` (no credential here),
 * 401 `owner_credential_invalid` (PIN refused / token revoked), 403 `owner_scope`.
 *
 * Kept out of route.ts (which may only export HTTP handlers) so it can be unit-tested.
 */
import type { NextRequest } from "next/server";
import { OFFLINE_SESSION, OWNER_HEADER, PROFILE_COOKIE, SESSION_COOKIE, SYNC_COOKIE } from "@/lib/server/cookies";
import { decodeProfile } from "@/lib/server/profile-cookie";
import { crewLogin, findCredential, openJar, pruneJar, sealJar, SYNC_COOKIE_MAX_AGE_S, type SyncJar } from "@/lib/server/sync-jar";

export type BffConfig = {
  apiUrl: string;
  /** Session cookie set by the sign-in Server Action (lib/server/session.ts). */
  sessionCookie: string;
  /** Signed-in profile (astronaut code), to tell whose queued write a request carries. */
  profileCookie: string;
  /** Device sync credentials (lib/server/sync-jar.ts). */
  syncCookie: string;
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
    apiUrl: (env.ASTRA_API_URL || "http://localhost:3001").replace(/\/+$/, ""),
    sessionCookie: SESSION_COOKIE,
    profileCookie: PROFILE_COOKIE,
    syncCookie: SYNC_COOKIE,
    timeoutMs: positive(env.ASTRA_PROXY_TIMEOUT_MS, 15_000),
    longTimeoutMs: positive(env.ASTRA_PROXY_UPLOAD_TIMEOUT_MS, 120_000),
  };
}

/** First path segment the browser may reach. Everything else (auth, telemetry, docs…) is refused. */
const ALLOWED_ROOTS = new Set(["me", "alerts", "dashboards", "preferences", "missions", "sync", "questionnaires", "health"]);
/** Roots the backend serves without a session (no 401 short-circuit when the cookie is missing). */
const PUBLIC_ROOTS = new Set(["missions", "questionnaires", "health"]);

/**
 * What a sync credential may do: the outbox senders' calls (defaultSenders in lib/outbox.ts) and
 * the reads they need — nothing else, so a kept token cannot be used to browse someone's data.
 */
const SYNC_ROUTES: [string, RegExp][] = [
  ["GET", /^me$/],
  ["GET", /^preferences$/],
  ["PATCH", /^preferences$/],
  ["GET", /^dashboards(\/[^/]+)?$/],
  ["POST", /^dashboards$/],
  ["PUT", /^dashboards\/[^/]+$/],
  ["POST", /^me\/(questionnaires|hydration|measurements|reminder-rules)$/],
  ["POST", /^me\/requests\/[^/]+\/skip$/],
  ["PATCH", /^me\/reminder-rules\/[^/]+$/],
  ["POST", /^alerts\/[^/]+\/(acknowledge|escalate)$/],
  ["POST", /^me\/medical-records\/[^/]+\/(notes|read)$/],
  ["POST", /^me\/exercise\/sessions\/[^/]+\/exertion$/],
];

export function syncRouteAllowed(method: string, path: string): boolean {
  return SYNC_ROUTES.some(([m, re]) => m === method && re.test(path));
}

/** Request headers worth forwarding. Cookies, host, origin… never leave the BFF. */
const FORWARD_REQUEST_HEADERS = ["accept", "accept-language", "content-type", "content-length", "if-match", "if-none-match"];
/** Response headers passed back. content-encoding / length are dropped: fetch already decoded the body. */
const FORWARD_RESPONSE_HEADERS = ["content-type", "content-disposition", "etag", "last-modified", "location", "retry-after"];

export type BffContext = { params: Promise<{ path: string[] }> };

function json(status: number, body: Record<string, unknown>, extra?: HeadersInit): Response {
  const headers = new Headers(extra);
  headers.set("cache-control", "no-store");
  return Response.json(body, { status, headers });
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

/** Set-Cookie value for the updated jar (deleted when empty). */
export function jarSetCookie(name: string, jar: SyncJar, secure: boolean): string {
  const pruned = pruneJar(jar);
  const attrs = `Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  if (!Object.keys(pruned).length) return `${name}=; ${attrs}; Max-Age=0`;
  return `${name}=${sealJar(pruned)}; ${attrs}; Max-Age=${SYNC_COOKIE_MAX_AGE_S}`;
}

export function createForwarder(config: BffConfig) {
  return async function forward(request: NextRequest, { params }: BffContext): Promise<Response> {
    const { path: segments } = await params;
    const path = upstreamPath(segments);
    if (!path) return json(404, { error: "Unknown API route", code: "not_proxied" });

    const method = request.method.toUpperCase();
    const sessionToken = tokenFromCookie(request.cookies.get(config.sessionCookie)?.value);
    const owner = request.headers.get(OWNER_HEADER)?.trim() || null;

    // Whose credential? The session's, unless the request carries a queued write of another
    // astronaut (or of this one while the session has no token: offline login).
    let token = sessionToken;
    let sync: { jar: SyncJar; code: string; changed: boolean } | null = null;
    if (owner) {
      const profile = decodeProfile(request.cookies.get(config.profileCookie)?.value);
      const sessionIsOwner = !!profile && (profile.code === owner || (!!profile.userId && profile.userId === owner));
      if (!(sessionIsOwner && sessionToken)) {
        if (!syncRouteAllowed(method, path)) {
          return json(403, { error: "Route not available to queued writes", code: "owner_scope" });
        }
        const jar = openJar(request.cookies.get(config.syncCookie)?.value);
        const found = findCredential(jar, owner);
        if (!found) {
          return json(401, { error: "No sync credential on this device for this crew member", code: "owner_unavailable" });
        }
        sync = { jar, code: found.code, changed: false };
        token = found.credential.token ?? null;
      }
    }
    if (!token && !sync && !PUBLIC_ROOTS.has(segments[0])) {
      return json(401, { error: "Authentication required", code: "unauthorized" });
    }

    const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? request.nextUrl.protocol.replace(/:$/, "");
    const extraHeaders = (): HeadersInit | undefined =>
      sync?.changed ? { "set-cookie": jarSetCookie(config.syncCookie, sync.jar, proto === "https") } : undefined;

    /** Swaps the kept PIN for a token (POST /auth/crew-login); a Response when that is not possible. */
    const tokenFromPin = async (): Promise<string | Response> => {
      if (!sync) return json(401, { error: "Authentication required", code: "unauthorized" });
      const entry = sync.jar[sync.code];
      if (!entry?.pin) {
        return json(401, { error: "Sync credential refused", code: "owner_credential_invalid" }, extraHeaders());
      }
      const result = await crewLogin(config.apiUrl, sync.code, entry.pin, config.timeoutMs);
      if (result.status === "unreachable") {
        return json(502, { error: "Mission server unreachable", code: "upstream_unreachable" }, extraHeaders());
      }
      sync.changed = true;
      if (result.status === "invalid") {
        delete entry.pin;
        delete entry.pinExp;
        return json(401, { error: "Sync credential refused", code: "owner_credential_invalid" }, extraHeaders());
      }
      // PIN checked: the token replaces it.
      delete entry.pin;
      delete entry.pinExp;
      Object.assign(entry, {
        token: result.token,
        tokenExp: result.expiresAt,
        userId: result.userId ?? entry.userId ?? null,
        updatedAt: Date.now(),
      });
      return result.token;
    };

    if (sync && !token) {
      const got = await tokenFromPin();
      if (got instanceof Response) return got;
      token = got;
    }

    const headers = new Headers();
    for (const name of FORWARD_REQUEST_HEADERS) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }

    const hasBody = method !== "GET" && method !== "HEAD" && request.body !== null;
    const long =
      (request.headers.get("content-type") ?? "").startsWith("multipart/") ||
      segments[segments.length - 1] === "document" ||
      path === "me/export";
    const timeout = AbortSignal.timeout(long ? config.longTimeoutMs : config.timeoutMs);
    const signal = AbortSignal.any([request.signal, timeout]);
    // A sync request may be sent twice (kept token revoked → PIN): buffer its (small JSON) body.
    const buffered = sync && hasBody ? await request.arrayBuffer() : undefined;
    if (buffered) headers.delete("content-length");

    const send = async (bearer: string | null): Promise<Response> => {
      if (bearer) headers.set("authorization", `Bearer ${bearer}`);
      else headers.delete("authorization");
      return fetch(`${config.apiUrl}/${path}${request.nextUrl.search}`, {
        method,
        headers,
        body: !hasBody ? undefined : (buffered ?? request.body),
        // Required by undici to stream a ReadableStream request body.
        ...(hasBody && !buffered ? { duplex: "half" } : null),
        redirect: "manual",
        cache: "no-store",
        signal,
      } as RequestInit);
    };

    let upstream: Response;
    try {
      upstream = await send(token);
      if (upstream.status === 401 && sync) {
        // The kept token was revoked or expired: forget it, then try the kept PIN, if any.
        await upstream.body?.cancel().catch(() => {});
        const entry = sync.jar[sync.code];
        if (entry) {
          delete entry.token;
          delete entry.tokenExp;
        }
        sync.changed = true;
        const got = await tokenFromPin();
        if (got instanceof Response) return got;
        upstream = await send(got);
      }
    } catch (error) {
      if (timeout.aborted) return json(504, { error: "Mission server timeout", code: "upstream_timeout" }, extraHeaders());
      if (request.signal.aborted) return new Response(null, { status: 499 });
      console.error("[bff] mission server unreachable:", method, path, error instanceof Error ? error.message : error);
      return json(502, { error: "Mission server unreachable", code: "upstream_unreachable" }, extraHeaders());
    }

    if (upstream.status === 401) {
      await upstream.body?.cancel().catch(() => {});
      return sync
        ? json(401, { error: "Sync credential refused", code: "owner_credential_invalid" }, extraHeaders())
        : json(401, { error: "Authentication required", code: "unauthorized" });
    }

    const out = new Headers(extraHeaders());
    out.set("cache-control", "no-store");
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
