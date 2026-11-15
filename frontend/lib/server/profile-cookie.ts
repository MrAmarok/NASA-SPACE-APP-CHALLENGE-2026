/**
 * Encoding of the `astra_profile` cookie (base64url JSON). Shared by the session helpers and the
 * BFF (which needs the signed-in astronaut code to pick the outbox credential). No
 * "server-only" import so the BFF stays unit-testable.
 */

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

export function decodeProfile(raw: string | undefined): SessionProfile | null {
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

export const encodeProfile = (profile: SessionProfile) => Buffer.from(JSON.stringify(profile), "utf8").toString("base64url");
