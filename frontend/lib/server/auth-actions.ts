"use server";

import { redirect } from "next/navigation";
import { astronauts as demoAstronauts } from "../mock/core";
import { API_URL, OFFLINE_LOGIN, TIMEOUTS } from "./config";
import { apiRequest, BackendUnreachableError, isUnauthorized } from "./http";
import type { ApiLoginResponse } from "./mappers";
import { clearFailures, hashPin, lockedUntil, recordFailure, verifyPin } from "./crew-pins";
import type { SessionProfile } from "./profile-cookie";
import {
  clearSession,
  readPinVerifiers,
  readProfile,
  readSession,
  readSyncJar,
  writePinVerifiers,
  writeSession,
  writeSyncJar,
} from "./session";
import { crewLogin, revokeToken, SYNC_PIN_TTL_MS, SYNC_TOKEN_TTL_MS, type SyncJar } from "./sync-jar";

/**
 * Session Server Actions.
 * - `loginWithPin`: identification screen (useActionState) → POST /auth/crew-login →
 *   httpOnly session cookie (expiry = `expiresAt`) → /dashboard.
 * - `logout`: "Se déconnecter" → POST /auth/logout → cookie cleared → /.
 * - `resumeSession` / `pruneSyncCredentials`: device sync credentials (lib/server/sync-jar.ts)
 *   so queued writes reach the server once it is back, signed in or not.
 */

export type LoginState = { status: "idle" } | { status: "error"; message: string; attempt: number };

function profileFromLogin(a: Partial<ApiLoginResponse["astronaut"]>, code: string, fallback?: SessionProfile | null): SessionProfile {
  return {
    code: a.code ?? code,
    role: a.role ?? fallback?.role ?? "",
    missionId: a.missionId ?? fallback?.missionId ?? null,
    userId: a.user?.id ?? a.userId ?? a.id ?? fallback?.userId ?? null,
    firstname: a.user?.firstname ?? a.firstname ?? fallback?.firstname ?? "",
    lastname: a.user?.lastname ?? a.lastname ?? fallback?.lastname ?? "",
  };
}

/** Keeps `token` as `code`'s sync credential (replacing — and revoking — an older one). */
function keepToken(jar: SyncJar, profile: SessionProfile, token: string) {
  const now = Date.now();
  const previous = jar[profile.code];
  if (previous?.token && previous.token !== token) void revokeToken(API_URL, previous.token, TIMEOUTS.auth);
  jar[profile.code] = { ...previous, token, tokenExp: now + SYNC_TOKEN_TTL_MS, userId: profile.userId, updatedAt: now };
}

/**
 * "Changer de profil" without logging out: the previous astronaut's session is kept as their
 * sync credential (their queued writes may still need it); released at the next page load
 * when nothing of theirs is queued (pruneSyncCredentials).
 */
async function stashPreviousSession(jar: SyncJar, nextCode: string): Promise<boolean> {
  const [session, profile] = await Promise.all([readSession(), readProfile()]);
  if (session.kind !== "token" || !profile?.code || profile.code === nextCode) return false;
  keepToken(jar, profile, session.token);
  return true;
}

/** Online sign-in accepted: this station can now check `profile.code`'s PIN offline. */
async function rememberPin(profile: SessionProfile, pin: string) {
  const verifiers = await readPinVerifiers();
  verifiers[profile.code] = {
    ...hashPin(pin),
    at: Date.now(),
    firstname: profile.firstname,
    lastname: profile.lastname,
    role: profile.role,
    missionId: profile.missionId,
    userId: profile.userId,
  };
  await writePinVerifiers(verifiers);
}

/** Removes `code` from the jar; its kept token is revoked unless it is `except` (the live session). */
function dropFromJar(jar: SyncJar, code: string, except?: string): boolean {
  const entry = jar[code];
  if (!entry) return false;
  if (entry.token && entry.token !== except) void revokeToken(API_URL, entry.token, TIMEOUTS.auth);
  delete jar[code];
  return true;
}

export async function loginWithPin(previous: LoginState, formData: FormData): Promise<LoginState> {
  const astronautId = String(formData.get("astronautId") ?? "").trim();
  const pin = String(formData.get("pin") ?? "");
  const attempt = (previous.status === "error" ? previous.attempt : 0) + 1;
  const fail = (message: string): LoginState => ({ status: "error", message, attempt });

  if (!astronautId) return fail("Profil inconnu : revenez à l’équipage et choisissez votre profil.");
  if (!/^\d{6}$/.test(pin)) return fail("Saisissez les 6 chiffres de votre code.");

  let login: ApiLoginResponse;
  try {
    login = await apiRequest<ApiLoginResponse>("/auth/crew-login", {
      method: "POST",
      body: { astronautId, pin },
      timeoutMs: TIMEOUTS.auth,
    });
  } catch (error) {
    if (isUnauthorized(error)) return fail("Code incorrect. Vérifiez vos 6 chiffres et réessayez.");
    if (!(error instanceof BackendUnreachableError)) {
      return fail("Connexion impossible pour le moment. Réessayez dans un instant.");
    }
    // Mission server unreachable: offline session, writes queued until it answers again.
    if (!OFFLINE_LOGIN) return fail("Le serveur de mission ne répond pas : connexion impossible pour le moment.");
    const verifier = (await readPinVerifiers())[astronautId];
    const demo = demoAstronauts.find((a) => a.id === astronautId);
    if (!verifier && !demo) {
      return fail("Le serveur de mission ne répond pas : une première connexion en ligne est nécessaire sur ce poste.");
    }
    if (lockedUntil(astronautId)) return fail("Trop d’essais hors ligne. Réessayez dans quelques minutes.");
    // Known on this station: the PIN must match its last online sign-in.
    if (verifier && !verifyPin(pin, verifier)) {
      recordFailure(astronautId);
      return fail("Code incorrect. Vérifiez vos 6 chiffres et réessayez.");
    }
    clearFailures(astronautId);
    // Keep the PIN (encrypted, httpOnly): POST /auth/crew-login checks it once the server
    // answers, then the writes made meanwhile are sent and the session becomes a real one.
    const jar = await readSyncJar();
    await stashPreviousSession(jar, astronautId);
    const now = Date.now();
    jar[astronautId] = { ...jar[astronautId], pin, pinExp: now + SYNC_PIN_TTL_MS, userId: verifier?.userId ?? null, updatedAt: now };
    await writeSyncJar(jar);
    await writeSession(
      { offline: true },
      verifier
        ? {
            code: astronautId,
            role: verifier.role,
            missionId: verifier.missionId,
            userId: verifier.userId,
            firstname: verifier.firstname,
            lastname: verifier.lastname,
          }
        : { code: astronautId, role: demo!.role, missionId: demo!.missionId, userId: null, firstname: demo!.firstname, lastname: demo!.lastname },
    );
    redirect("/dashboard");
  }

  const expiresAt = new Date(login?.expiresAt);
  if (!login?.token || Number.isNaN(expiresAt.getTime())) {
    return fail("Connexion impossible pour le moment. Réessayez dans un instant.");
  }
  const profile = profileFromLogin(login.astronaut ?? {}, astronautId);
  const jar = await readSyncJar();
  let jarChanged = await stashPreviousSession(jar, profile.code);
  // Signed in for real: the session now sends this astronaut's queued writes.
  jarChanged = dropFromJar(jar, profile.code, login.token) || jarChanged;
  if (jarChanged) await writeSyncJar(jar);
  await writeSession({ token: login.token, expiresAt }, profile);
  await rememberPin(profile, pin);
  redirect("/dashboard");
}

/**
 * "Se déconnecter": invalidates the server session (best effort), clears the cookie, back to the
 * crew screen. With `keepSync` (writes of this astronaut still queued on the device) the token
 * is kept as a sync credential instead of being revoked — released by pruneSyncCredentials once
 * the queue is empty. An offline login keeps its PIN entry for the same reason.
 */
export async function logout(options?: { keepSync?: boolean }): Promise<void> {
  const [session, profile] = await Promise.all([readSession(), readProfile()]);
  const keepSync = options?.keepSync === true && !!profile?.code;
  const jar = await readSyncJar();
  let jarChanged = false;

  if (keepSync && profile) {
    if (session.kind === "token") {
      keepToken(jar, profile, session.token);
      jarChanged = true;
    }
  } else {
    if (session.kind === "token") {
      try {
        await apiRequest("/auth/logout", { method: "POST", token: session.token, timeoutMs: TIMEOUTS.auth });
      } catch {
        // Offline or already expired: the local session is dropped anyway.
      }
    }
    if (profile?.code) jarChanged = dropFromJar(jar, profile.code, session.kind === "token" ? session.token : undefined);
  }

  if (jarChanged) await writeSyncJar(jar);
  await clearSession();
  redirect("/");
}

/**
 * `none`: not an offline session (nothing to do) · `resumed`: now a real session ·
 * `offline`: server still unreachable · `invalid`: PIN refused · `expired`: offline session
 * with nothing to check it with. The last two must sign in again (EXPIRED_URL).
 */
export type ResumeResult = { status: "none" | "resumed" | "invalid" | "offline" | "expired" };

/**
 * Offline login + mission server back: checks the kept PIN (or uses the token the BFF already
 * got with it) and turns the session into a real one, without asking the astronaut to sign in
 * again. A wrong PIN is forgotten (`invalid`).
 */
export async function resumeSession(): Promise<ResumeResult> {
  const [session, profile] = await Promise.all([readSession(), readProfile()]);
  if (session.kind !== "offline" || !profile?.code) return { status: "none" };
  const jar = await readSyncJar();
  const entry = jar[profile.code];
  if (!entry) return { status: "expired" };

  let token = entry.token;
  let expiresAt = entry.tokenExp ?? Date.now() + SYNC_TOKEN_TTL_MS;
  let next = { ...profile, userId: entry.userId ?? profile.userId };
  if (!token) {
    if (!entry.pin) return { status: "expired" };
    const result = await crewLogin(API_URL, profile.code, entry.pin, TIMEOUTS.auth);
    if (result.status === "unreachable") return { status: "offline" };
    if (result.status === "invalid") {
      delete jar[profile.code];
      await writeSyncJar(jar);
      return { status: "invalid" };
    }
    token = result.token;
    expiresAt = result.expiresAt;
    next = profileFromLogin(result.astronaut as Partial<ApiLoginResponse["astronaut"]>, profile.code, profile);
    await rememberPin(next, entry.pin);
  }

  await writeSession({ token, expiresAt: new Date(expiresAt) }, next);
  delete jar[profile.code];
  await writeSyncJar(jar);
  return { status: "resumed" };
}

/**
 * Releases the sync credentials nobody needs any more: every jar entry whose astronaut has no
 * queued write left on this device (`keepOwners`: codes or user ids of the pending entries),
 * except the PIN of the current offline session (still to be resumed). Kept tokens are revoked.
 */
export async function pruneSyncCredentials(keepOwners: string[]): Promise<void> {
  const keep = new Set(Array.isArray(keepOwners) ? keepOwners.filter((o) => typeof o === "string").slice(0, 64) : []);
  const jar = await readSyncJar();
  if (!Object.keys(jar).length) return;
  const [session, profile] = await Promise.all([readSession(), readProfile()]);
  let changed = false;
  for (const [code, entry] of Object.entries(jar)) {
    if (keep.has(code) || (entry.userId && keep.has(entry.userId))) continue;
    if (session.kind === "offline" && profile?.code === code) continue;
    changed = dropFromJar(jar, code, session.kind === "token" ? session.token : undefined) || changed;
  }
  if (changed) await writeSyncJar(jar);
}
