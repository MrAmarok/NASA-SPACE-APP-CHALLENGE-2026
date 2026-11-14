import "server-only";
import { cookies, headers } from "next/headers";
import { OFFLINE_SESSION, PROFILE_COOKIE, SESSION_COOKIE } from "./cookies";

/** Astronaut profile remembered on this station (from POST /auth/crew-login). */
export type SessionProfile = {
  /** Astronaut code, e.g. "AX-01" — the id used by the UI and the PIN route. */
  code: string;
  role: string;
  missionId: string | null;
  /** Backend user id (UUID). */
  userId: string | null;
  firstname: string;
  lastname: string;
};

export type Session =
  | { kind: "none" }
  /** Offline demo login: no token, the screens run on mock data. */
  | { kind: "offline" }
  | { kind: "token"; token: string };

const PROFILE_MAX_AGE_S = 180 * 24 * 3600;
const OFFLINE_SESSION_MAX_AGE_S = 12 * 3600;

function decodeProfile(raw: string | undefined): SessionProfile | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<SessionProfile>;
    if (typeof value.code !== "string" || !value.code) return null;
    return {
      code: value.code,
      role: typeof value.role === "string" ? value.role : "",
      missionId: typeof value.missionId === "string" ? value.missionId : null,
      userId: typeof value.userId === "string" ? value.userId : null,
      firstname: typeof value.firstname === "string" ? value.firstname : "",
      lastname: typeof value.lastname === "string" ? value.lastname : "",
    };
  } catch {
    return null;
  }
}

const encodeProfile = (profile: SessionProfile) => Buffer.from(JSON.stringify(profile), "utf8").toString("base64url");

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
