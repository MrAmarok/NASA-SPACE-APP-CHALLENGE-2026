import { CrewCard } from "@/components/crew/crew-card";
import { CrewCarousel } from "@/components/crew/crew-carousel";
import { MissionAlertsCard, type MissionAlertRow } from "@/components/crew/mission-alerts-card";
import { StationLine } from "@/components/crew/station-line";
import { AppHeader } from "@/components/layout/app-header";
import { getCrew, getEnvironment, getMe, getMissionAlerts, getSyncStatus } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import type { Alert } from "@/lib/types";

/** "Sommeil plus court…" → "sommeil plus court…" after the "Prénom —" prefix; keeps "SpO₂", "CO₂"… */
function lowerFirst(sentence: string) {
  const rest = (sentence.split(" ")[0] ?? "").slice(1);
  if (rest !== rest.toLocaleLowerCase("fr-FR")) return sentence;
  return sentence.charAt(0).toLocaleLowerCase("fr-FR") + sentence.slice(1);
}

const severityRank: Record<Alert["severity"], number> = { critical: 0, caution: 1 };

/** V2 · 01 — Sélection équipage. */
export default async function CrewSelectionPage() {
  const [crew, alerts, me, sync, environment] = await Promise.all([
    getCrew(),
    getMissionAlerts(),
    getMe(),
    getSyncStatus(),
    getEnvironment(),
  ]);

  const firstName = new Map(crew.map((c) => [c.astronaut.id, c.astronaut.firstname]));
  const alertRows: MissionAlertRow[] = [...alerts]
    .sort((a, b) => severityRank[a.severity] - severityRank[b.severity] || b.raisedAt.localeCompare(a.raisedAt))
    .map((a) => ({
      id: a.id,
      severity: a.severity,
      member: firstName.get(a.astronautId) ?? a.astronautId,
      summary: lowerFirst(a.summary),
      time: relativeTime(a.raisedAt),
    }));
  const habitat = environment.modules.find((m) => m.module === "habitat") ?? null;

  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader />
      <main className="flex flex-col">
        <CrewCarousel
          total={crew.length}
          intro={
            <div className="flex min-w-0 flex-col gap-2">
              <h1 className="text-display text-fg">Qui êtes-vous ?</h1>
              <p className="text-body text-fg-2">Choisissez votre profil pour ouvrir votre tableau de bord.</p>
            </div>
          }
        >
          {crew.map((member) => (
            // Last profile used on this station (the demo's signed-in astronaut).
            <CrewCard key={member.astronaut.id} member={member} highlighted={member.astronaut.id === me.id} />
          ))}
        </CrewCarousel>

        <div className="flex flex-col gap-4 px-10 pb-10 pt-8">
          <MissionAlertsCard rows={alertRows} />
          <StationLine sync={sync} habitat={habitat} />
        </div>
      </main>
    </div>
  );
}
