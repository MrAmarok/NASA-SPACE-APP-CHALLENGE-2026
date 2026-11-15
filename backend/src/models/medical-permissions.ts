export function isDoctor(role: string): boolean {
  const normalized = role.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  return /^(medecin|doctor|physician|medical officer)(\s|$)/.test(normalized);
}

export function canEditCrewVitals(actor: { role: string; missionId: string | null }, targetMissionId: string | null): boolean {
  return isDoctor(actor.role) && !!actor.missionId && actor.missionId === targetMissionId;
}

export function validVitalCorrection(metric: string | null, body: { value: number; reason: string; components?: Record<string, number> }): boolean {
  if (!Number.isFinite(body.value) || !body.reason.trim()) return false;
  if (metric !== "blood_pressure") return body.components === undefined;
  const { systolic, diastolic } = body.components ?? {};
  return Number.isFinite(systolic) && Number.isFinite(diastolic) && systolic === body.value && diastolic > 0 && systolic > diastolic;
}
