"use server";

import { redirect } from "next/navigation";
import { astronauts as demoAstronauts } from "../mock/core";
import { OFFLINE_LOGIN, TIMEOUTS } from "./config";
import { apiRequest, BackendUnreachableError, isUnauthorized } from "./http";
import type { ApiLoginResponse } from "./mappers";
import { clearSession, readSession, writeSession } from "./session";

/**
 * Session Server Actions.
 * - `loginWithPin`: identification screen (useActionState) → POST /auth/crew-login →
 *   httpOnly session cookie (expiry = `expiresAt`) → /dashboard.
 * - `logout`: "Se déconnecter" → POST /auth/logout → cookie cleared → /.
 */

export type LoginState = { status: "idle" } | { status: "error"; message: string; attempt: number };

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
    // Mission server unreachable: optional offline demo session (mock data only).
    const demo = demoAstronauts.find((a) => a.id === astronautId);
    if (!OFFLINE_LOGIN || !demo) {
      return fail("Le serveur de mission ne répond pas : connexion impossible pour le moment.");
    }
    await writeSession(
      { offline: true },
      { code: demo.id, role: demo.role, missionId: demo.missionId, userId: null, firstname: demo.firstname, lastname: demo.lastname },
    );
    redirect("/dashboard");
  }

  const expiresAt = new Date(login?.expiresAt);
  if (!login?.token || Number.isNaN(expiresAt.getTime())) {
    return fail("Connexion impossible pour le moment. Réessayez dans un instant.");
  }
  const a = login.astronaut ?? {};
  await writeSession(
    { token: login.token, expiresAt },
    {
      code: a.code ?? astronautId,
      role: a.role ?? "",
      missionId: a.missionId ?? null,
      userId: a.user?.id ?? a.userId ?? a.id ?? null,
      firstname: a.user?.firstname ?? a.firstname ?? "",
      lastname: a.user?.lastname ?? a.lastname ?? "",
    },
  );
  redirect("/dashboard");
}

/** "Se déconnecter": invalidates the server session (best effort), clears the cookie, back to the crew screen. */
export async function logout(): Promise<void> {
  const session = await readSession();
  if (session.kind === "token") {
    try {
      await apiRequest("/auth/logout", { method: "POST", token: session.token, timeoutMs: TIMEOUTS.auth });
    } catch {
      // Offline or already expired: the local session is dropped anyway.
    }
  }
  await clearSession();
  redirect("/");
}
