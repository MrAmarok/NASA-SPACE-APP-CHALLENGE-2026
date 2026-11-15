/**
 * The onboard doctor astronaut ("Médecin de bord" in the seed, or any English variant).
 * Mirrors the backend check of models/medical-permissions.ts.
 */
export function isDoctorRole(role: string): boolean {
  return /^(medecin|doctor|physician|medical officer)(\s|$)/.test(
    role.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim(),
  );
}
