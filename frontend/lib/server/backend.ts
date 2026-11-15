import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { setLiveClock } from "../format";
import { TIMEOUTS } from "./config";
import { EXPIRED_PARAM, EXPIRED_VALUE } from "./cookies";
import { ApiError, apiRequest, BackendUnreachableError, isUnauthorized } from "./http";
import { readProfile, readSession, readSyncJar } from "./session";

export type BackendStatus = { online: true; serverTime: string } | { online: false };

/**
 * Is the mission server reachable for this request? One GET /health per request
 * (React `cache` = request scope). Waits for the request (`connection()`), so every
 * consumer must sit inside a <Suspense> boundary. When the server answers, the render
 * switches the relative-time helpers of lib/format to the real clock.
 */
export const getBackendStatus = cache(async (): Promise<BackendStatus> => {
  await connection();
  try {
    const health = await apiRequest<{ serverTime?: unknown } | null>("/health", { timeoutMs: TIMEOUTS.probe });
    const now = new Date().toISOString();
    setLiveClock(now);
    return { online: true, serverTime: typeof health?.serverTime === "string" ? health.serverTime : now };
  } catch (error) {
    unstable_rethrow(error);
    if (error instanceof ApiError) {
      // Answered, just not with a /health route: still online.
      const now = new Date().toISOString();
      setLiveClock(now);
      return { online: true, serverTime: now };
    }
    return { online: false };
  }
});

/** URL the UI goes to when the server rejects the token (proxy.ts clears the cookie). */
export const EXPIRED_URL = `/?${EXPIRED_PARAM}=${EXPIRED_VALUE}`;

export type Fallback<T> = {
  /** Demo data, used when the mission server is unreachable. */
  mock: () => T;
  /** Explicit absence, used when the server answers but cannot provide the data (404, 501, bad shape). */
  empty: () => T;
};

function degrade<T>(error: unknown, fallback: Fallback<T>, label: string): T {
  if (error instanceof BackendUnreachableError) return fallback.mock();
  console.error(`[astra] ${label}: falling back to an empty state`, error instanceof Error ? error.message : error);
  return fallback.empty();
}

/** Public mission data (crew screen, environment): no token needed. */
export async function loadPublic<T>(label: string, load: () => Promise<T>, fallback: Fallback<T>): Promise<T> {
  const status = await getBackendStatus();
  if (!status.online) return fallback.mock();
  try {
    return await load();
  } catch (error) {
    unstable_rethrow(error);
    return degrade(error, fallback, label);
  }
}

/**
 * Personal data (/me/*). Requires a session; a 401 from the server leads to the login
 * flow (never to the demo data). Offline, the demo data stands in for the local cache.
 */
export async function loadPersonal<T>(
  label: string,
  load: (token: string) => Promise<T>,
  fallback: Fallback<T>,
): Promise<T> {
  const [session, status] = await Promise.all([readSession(), getBackendStatus()]);
  if (session.kind === "none") redirect("/");
  if (!status.online) return fallback.mock();
  if (session.kind === "offline") {
    // Offline sign-in, server back: components/sync/outbox-runner.tsx resumes it in a moment
    // (PIN checked, session made real, re-render). Until then the offline screens stay; with
    // nothing to check the PIN with, sign in again.
    const [profile, jar] = await Promise.all([readProfile(), readSyncJar()]);
    if (profile?.code && jar[profile.code]) return fallback.mock();
    redirect(EXPIRED_URL);
  }
  try {
    return await load(session.token);
  } catch (error) {
    unstable_rethrow(error);
    if (isUnauthorized(error)) redirect(EXPIRED_URL);
    return degrade(error, fallback, label);
  }
}

/**
 * Runs several reads of one screen section together; a failing optional read resolves to
 * its default instead of failing the section (e.g. GET /me/references while it is a 501).
 */
export async function optional<T>(promise: Promise<T>, fallback: T): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    unstable_rethrow(error);
    // A 401 or an unreachable server must keep failing the whole section.
    if (isUnauthorized(error) || error instanceof BackendUnreachableError) throw error;
    return fallback;
  }
}
