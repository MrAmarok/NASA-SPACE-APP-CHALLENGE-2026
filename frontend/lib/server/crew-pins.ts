/**
 * Offline PIN check: lets an astronaut sign in while the mission server is unreachable, with
 * the PIN verified against what this station learned at their last ONLINE sign-in.
 *
 * Each successful POST /auth/crew-login stores, per astronaut code, a scrypt hash of the PIN
 * (random salt) and the profile, in an encrypted httpOnly cookie (sealValue, key
 * ASTRA_SESSION_SECRET). Offline, a known astronaut must type that PIN — after MAX_FAILURES
 * wrong attempts the code is locked for LOCK_MS. An astronaut never seen on this station is
 * let in unverified (demo crew only); the server checks that PIN once it answers again
 * (lib/server/sync-jar.ts).
 *
 * No "server-only" import so it can be unit-tested; only server modules import this.
 */
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { openValue, sealValue } from "./sync-jar";

export type PinVerifier = {
  salt: string;
  hash: string;
  /** Epoch ms of the online sign-in that taught it. */
  at: number;
  firstname: string;
  lastname: string;
  role: string;
  missionId: string | null;
  userId: string | null;
};

/** Keyed by astronaut code. */
export type PinVerifiers = Record<string, PinVerifier>;

export const PIN_VERIFIERS_MAX_AGE_S = 180 * 24 * 3600;
const MAX_ENTRIES = 12;
const MAX_FAILURES = 5;
const LOCK_MS = 5 * 60_000;
/** ~16 MB, ~50 ms: cheap for one sign-in, slow for a 10^6 sweep. */
const SCRYPT = { N: 2 ** 14, r: 8, p: 1 } as const;

const digest = (pin: string, salt: string) => scryptSync(pin, Buffer.from(salt, "base64url"), 32, SCRYPT);

export function hashPin(pin: string): { salt: string; hash: string } {
  const salt = randomBytes(16).toString("base64url");
  return { salt, hash: digest(pin, salt).toString("base64url") };
}

export function verifyPin(pin: string, verifier: Pick<PinVerifier, "salt" | "hash">): boolean {
  try {
    const expected = Buffer.from(verifier.hash, "base64url");
    const actual = digest(pin, verifier.salt);
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** Keeps the most recently learned MAX_ENTRIES astronauts. */
export function sealVerifiers(verifiers: PinVerifiers): string {
  const kept = Object.entries(verifiers)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_ENTRIES);
  return sealValue(Object.fromEntries(kept));
}

/** Never throws: a missing or undecryptable cookie is "no astronaut known here". */
export function openVerifiers(raw: string | undefined): PinVerifiers {
  const value = openValue(raw);
  if (!value) return {};
  const out: PinVerifiers = {};
  for (const [code, v] of Object.entries(value)) {
    const e = v as Partial<PinVerifier> | null;
    if (e && typeof e.salt === "string" && typeof e.hash === "string" && typeof e.at === "number") {
      out[code] = {
        salt: e.salt,
        hash: e.hash,
        at: e.at,
        firstname: typeof e.firstname === "string" ? e.firstname : "",
        lastname: typeof e.lastname === "string" ? e.lastname : "",
        role: typeof e.role === "string" ? e.role : "",
        missionId: typeof e.missionId === "string" ? e.missionId : null,
        userId: typeof e.userId === "string" ? e.userId : null,
      };
    }
  }
  return out;
}

/* ---- Offline attempts (per server process: the station's own Next server) ---- */

type Attempts = { failures: number; lockedUntil: number };
const attempts = ((globalThis as { __astraPinAttempts?: Map<string, Attempts> }).__astraPinAttempts ??= new Map());

/** Epoch ms until which offline attempts for `code` are refused, or 0. */
export function lockedUntil(code: string, now = Date.now()): number {
  const a = attempts.get(code);
  return a && a.lockedUntil > now ? a.lockedUntil : 0;
}

export function recordFailure(code: string, now = Date.now()) {
  const a = attempts.get(code) ?? { failures: 0, lockedUntil: 0 };
  a.failures += 1;
  if (a.failures >= MAX_FAILURES) {
    a.failures = 0;
    a.lockedUntil = now + LOCK_MS;
  }
  attempts.set(code, a);
}

export function clearFailures(code: string) {
  attempts.delete(code);
}
