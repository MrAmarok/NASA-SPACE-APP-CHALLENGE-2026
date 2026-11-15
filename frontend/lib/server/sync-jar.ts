/**
 * Device sync credentials ("sync jar"): lets the offline outbox replay an astronaut's queued
 * writes when nobody — or another crew member — is signed in on the station.
 *
 * One encrypted (AES-256-GCM), httpOnly cookie holding one entry per astronaut code:
 *  - `token`: the session token kept at logout because writes were still queued. It is revoked
 *    (POST /auth/logout) once that astronaut's queue is empty (pruneSyncCredentials);
 *  - `pin`: kept after an OFFLINE login (mission server unreachable, PIN never checked). When the
 *    server is back, POST /auth/crew-login checks it and the entry gets a real token; a wrong
 *    PIN is dropped at once (no retry loop).
 * Client JS never sees it: only the BFF (outbox writes, `x-astra-owner`) and the session
 * Server Actions read it. Key: ASTRA_SESSION_SECRET (random per process when unset).
 *
 * No "server-only" import so the BFF stays unit-testable; only server modules import this.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

export type SyncCredential = {
  token?: string;
  /** Epoch ms. */
  tokenExp?: number;
  pin?: string;
  /** Epoch ms. */
  pinExp?: number;
  /** Backend user id (matches outbox entries written before owners were astronaut codes). */
  userId?: string | null;
  updatedAt: number;
};

/** Keyed by astronaut code ("AX-01"). */
export type SyncJar = Record<string, SyncCredential>;

/** An offline login can be checked for as long as the offline session lives (12 h). */
export const SYNC_PIN_TTL_MS = 12 * 3600 * 1000;
/** Backend session TTL (backend/src/services/auth.ts SESSION_TTL_MS). */
export const SYNC_TOKEN_TTL_MS = 30 * 24 * 3600 * 1000;
export const SYNC_COOKIE_MAX_AGE_S = SYNC_TOKEN_TTL_MS / 1000;
const MAX_ENTRIES = 8;

function key(): Buffer {
  const secret = process.env.ASTRA_SESSION_SECRET;
  if (secret) return createHash("sha256").update(secret).digest();
  const g = globalThis as { __astraSyncKey?: Buffer };
  if (!g.__astraSyncKey) {
    g.__astraSyncKey = randomBytes(32);
    console.warn("[sync-jar] ASTRA_SESSION_SECRET is not set: sync credentials will not survive a server restart.");
  }
  return g.__astraSyncKey;
}

/** Drops expired tokens / PINs and empty entries; keeps the most recent MAX_ENTRIES. */
export function pruneJar(jar: SyncJar, now = Date.now()): SyncJar {
  const out: SyncJar = {};
  const entries = Object.entries(jar)
    .map(([code, c]): [string, SyncCredential] => {
      const next: SyncCredential = { ...c };
      if (!next.token || (next.tokenExp && next.tokenExp <= now)) {
        delete next.token;
        delete next.tokenExp;
      }
      if (!next.pin || (next.pinExp && next.pinExp <= now)) {
        delete next.pin;
        delete next.pinExp;
      }
      return [code, next];
    })
    .filter(([, c]) => c.token || c.pin)
    .sort((a, b) => b[1].updatedAt - a[1].updatedAt)
    .slice(0, MAX_ENTRIES);
  for (const [code, c] of entries) out[code] = c;
  return out;
}

/** AES-256-GCM, base64url(iv | tag | ciphertext) of the JSON value. */
export function sealValue(value: unknown): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

/** The sealed JSON object, or null when missing, tampered or not decryptable (never throws). */
export function openValue(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const buf = Buffer.from(raw, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
    decipher.setAuthTag(buf.subarray(12, 28));
    const json = Buffer.concat([decipher.update(buf.subarray(28)), decipher.final()]).toString("utf8");
    const value: unknown = JSON.parse(json);
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function sealJar(jar: SyncJar): string {
  return sealValue(jar);
}

/** Never throws: a missing, tampered or undecryptable cookie is an empty jar. */
export function openJar(raw: string | undefined, now = Date.now()): SyncJar {
  const value = openValue(raw);
  return value ? pruneJar(value as SyncJar, now) : {};
}

/** Entry for an outbox owner: an astronaut code, or a backend user id (older entries). */
export function findCredential(jar: SyncJar, owner: string): { code: string; credential: SyncCredential } | null {
  if (jar[owner]) return { code: owner, credential: jar[owner] };
  for (const [code, credential] of Object.entries(jar)) {
    if (credential.userId && credential.userId === owner) return { code, credential };
  }
  return null;
}

export type CrewLoginResult =
  | { status: "ok"; token: string; expiresAt: number; userId: string | null; astronaut: Record<string, unknown> }
  | { status: "invalid" }
  | { status: "unreachable" };

/** POST /auth/crew-login with a stored PIN (used to check an offline login once the server is back). */
export async function crewLogin(apiUrl: string, code: string, pin: string, timeoutMs: number): Promise<CrewLoginResult> {
  let res: Response;
  try {
    res = await fetch(`${apiUrl}/auth/crew-login`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ astronautId: code, pin }),
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    return { status: "unreachable" };
  }
  if (res.status === 401 || res.status === 400 || res.status === 404 || res.status === 422) {
    await res.body?.cancel().catch(() => {});
    return { status: "invalid" };
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    return { status: "unreachable" };
  }
  try {
    const body = (await res.json()) as {
      token?: unknown;
      expiresAt?: unknown;
      astronaut?: { user?: { id?: unknown }; userId?: unknown; id?: unknown } & Record<string, unknown>;
    };
    const expiresAt = Date.parse(String(body.expiresAt));
    if (typeof body.token !== "string" || !body.token) return { status: "unreachable" };
    const a = body.astronaut ?? {};
    const userId = [a.user?.id, a.userId, a.id].find((v): v is string => typeof v === "string") ?? null;
    return {
      status: "ok",
      token: body.token,
      expiresAt: Number.isFinite(expiresAt) ? expiresAt : Date.now() + SYNC_TOKEN_TTL_MS,
      userId,
      astronaut: a,
    };
  } catch {
    return { status: "unreachable" };
  }
}

/** POST /auth/logout with a kept token — best effort, never throws. */
export async function revokeToken(apiUrl: string, token: string, timeoutMs: number): Promise<void> {
  try {
    const res = await fetch(`${apiUrl}/auth/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel().catch(() => {});
  } catch {
    /* offline or already expired: it expires on its own */
  }
}
