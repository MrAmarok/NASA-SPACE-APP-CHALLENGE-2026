/**
 * Crew sign-in stub used by the identification screen.
 *
 * TODO(auth): call POST /auth/crew-login { astronautId, pin } → { token, expiresAt, astronaut }
 * (docs/Interface_Donnees_API.md §3.1), store the session, and keep a locally derived key
 * (PBKDF2 / WebCrypto) so the PIN can also be checked offline (§8.2).
 * No real authentication yet: any 6-digit code is accepted.
 */
export async function crewLogin(credentials: { astronautId: string; pin: string }): Promise<{ astronautId: string }> {
  return { astronautId: credentials.astronautId };
}
