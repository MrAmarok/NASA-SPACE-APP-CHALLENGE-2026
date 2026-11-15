import "server-only";
import { cookies, headers } from "next/headers";
import { CREW_PINS_COOKIE, OFFLINE_SESSION, PROFILE_COOKIE, SESSION_COOKIE, SYNC_COOKIE } from "./cookies";
import { openVerifiers, PIN_VERIFIERS_MAX_AGE_S, sealVerifiers, type PinVerifiers } from "./crew-pins";
import { decodeProfile, encodeProfile, type SessionProfile } from "./profile-cookie";
import { openJar, pruneJar, sealJar, SYNC_COOKIE_MAX_AGE_S, type SyncJar } from "./sync-jar";

export type { SessionProfile } from "./profile-cookie";

export type Session =
  | { kind: "none" }
  /** Offline demo login: no token, the screens run on mock data. */
  | { kind: "offline" }
  | { kind: "token"; token: string };

const PROFILE_MAX_AGE_S = 180 * 24 * 3600;
const OFFLINE_SESSION_MAX_AGE_S = 12 * 3600;

/** Current session, from the httpOnly cookie (request-time data: render it inside <Suspense>). */
export async function readSession(): Promise<Session> {
  const value = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!value) return { kind: "none" };
  if (value === OFFLINE_SESSION) return { kind: "offline" };
  return { kind: "token", token: value };
}

/** Profile of the last astronaut who signed in on this station (kept after logout). */
export async function readProfile(): Promise<SessionProfile | null> {
  return decodeProfile((await cookies()).get(PROFILE_COOKIE)?.value);
}

/** Secure cookies only when the page is served over HTTPS (a station on plain HTTP must still work). */
async function isHttps() {
  const h = await headers();
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https";
}

/** Stores the session. Server Actions / Route Handlers only (cookies cannot be set while rendering). */
export async function writeSession(session: { token: string; expiresAt: Date } | { offline: true }, profile: SessionProfile) {
  const store = await cookies();
  const secure = await isHttps();
  const base = { httpOnly: true, sameSite: "lax" as const, secure, path: "/" };
  if ("offline" in session) {
    store.set(SESSION_COOKIE, OFFLINE_SESSION, { ...base, maxAge: OFFLINE_SESSION_MAX_AGE_S });
  } else {
    store.set(SESSION_COOKIE, session.token, { ...base, expires: session.expiresAt });
  }
  store.set(PROFILE_COOKIE, encodeProfile(profile), { ...base, maxAge: PROFILE_MAX_AGE_S });
}

/** Drops the session (the profile cookie stays: "last profile used on this station"). */
export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** PIN verifiers of the astronauts who signed in online on this station (lib/server/crew-pins.ts). */
export async function readPinVerifiers(): Promise<PinVerifiers> {
  return openVerifiers((await cookies()).get(CREW_PINS_COOKIE)?.value);
}

/** Server Actions / Route Handlers only. */
export async function writePinVerifiers(verifiers: PinVerifiers) {
  (await cookies()).set(CREW_PINS_COOKIE, sealVerifiers(verifiers), {
    httpOnly: true,
    sameSite: "lax",
    secure: await isHttps(),
    path: "/",
    maxAge: PIN_VERIFIERS_MAX_AGE_S,
  });
}

/** Device sync credentials (lib/server/sync-jar.ts), expired entries dropped. */
export async function readSyncJar(): Promise<SyncJar> {
  return openJar((await cookies()).get(SYNC_COOKIE)?.value);
}

/** Server Actions / Route Handlers only. An empty jar deletes the cookie. */
export async function writeSyncJar(jar: SyncJar) {
  const store = await cookies();
  const pruned = pruneJar(jar);
  if (!Object.keys(pruned).length) {
    store.delete(SYNC_COOKIE);
    return;
  }
  store.set(SYNC_COOKIE, sealJar(pruned), {
    httpOnly: true,
    sameSite: "lax",
    secure: await isHttps(),
    path: "/",
    maxAge: SYNC_COOKIE_MAX_AGE_S,
  });
}
