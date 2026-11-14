import { Users } from "lucide-react";
import { Suspense } from "react";
import { AppHeaderBones, Bone, CardBones } from "@/app/_ui/skeletons";
import { CrewCard } from "@/components/crew/crew-card";
import { CrewCarousel } from "@/components/crew/crew-carousel";
import { MissionAlertsCard, type MissionAlertRow } from "@/components/crew/mission-alerts-card";
import { StationLine } from "@/components/crew/station-line";
import { AppHeader } from "@/components/layout/app-header";
import { getCrew, getEnvironment, getLastProfileCode, getMission, getMissionAlerts, getSyncStatus } from "@/lib/api";
import { relativeTime } from "@/lib/format";
import type { Alert } from "@/lib/types";

/** "Sommeil plus court…" → "sommeil plus court…" after the "Prénom —" prefix; keeps "SpO₂", "CO₂"… */
function lowerFirst(sentence: string) {
  const rest = (sentence.split(" ")[0] ?? "").slice(1);
  if (rest !== rest.toLocaleLowerCase("fr-FR")) return sentence;
  return sentence.charAt(0).toLocaleLowerCase("fr-FR") + sentence.slice(1);
}

const severityRank: Record<Alert["severity"], number> = { critical: 0, caution: 1 };

const INTRO = (
  <div className="flex min-w-0 flex-col gap-2">
    <h1 className="text-display text-fg">Qui êtes-vous ?</h1>
    <p className="text-body text-fg-2">Choisissez votre profil pour ouvrir votre tableau de bord.</p>
  </div>
);

/**
 * V2 · 01 — Sélection équipage (public). The crew list is fetched on the server: no token
 * reaches the browser. The static intro is part of the prerendered shell; mission data streams.
 */
export default function CrewSelectionPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Suspense fallback={<AppHeaderBones />}>
        <AppHeader />
      </Suspense>
      <main className="flex flex-col">
        <Suspense fallback={<CrewSkeleton />}>
          <CrewSection />
        </Suspense>
        <div className="flex flex-col gap-4 px-10 pb-10 pt-8">
          <Suspense fallback={<StationSkeleton />}>
            <StationSection />
          </Suspense>
        </div>
      </main>
    </div>
  );
}

async function CrewSection() {
  const [crew, lastProfile] = await Promise.all([getCrew(), getLastProfileCode()]);

  if (crew.length === 0) {
    const mission = await getMission();
    return (
      <div className="flex flex-col gap-8 px-10 pb-2 pt-10">
        {INTRO}
        <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed border-line bg-surface px-6 py-12 text-center">
          <Users className="size-6 text-fg-3" aria-hidden />
          <p className="text-body-strong text-fg">Aucun profil d’équipage pour la mission {mission.name}</p>
          <p className="max-w-md text-body-sm text-fg-2">
            Le serveur de mission répond, mais aucun astronaute n’y est encore rattaché. Les profils apparaîtront ici dès
            leur enregistrement.
          </p>
        </div>
      </div>
    );
  }

  return (
    <CrewCarousel total={crew.length} intro={INTRO}>
      {crew.map((member) => (
        // Last profile used on this station (remembered after logout).
        <CrewCard key={member.astronaut.id} member={member} highlighted={member.astronaut.id === lastProfile} />
      ))}
    </CrewCarousel>
  );
}

async function StationSection() {
  const [crew, alerts, sync, environment] = await Promise.all([
    getCrew(),
    getMissionAlerts(),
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
    <>
      <MissionAlertsCard rows={alertRows} />
      <StationLine sync={sync} habitat={habitat} />
    </>
  );
}

function CrewSkeleton() {
  return (
    <div role="status" aria-label="Chargement de l’équipage">
      <div className="flex items-end justify-between gap-6 px-10 pb-8 pt-10">
        {INTRO}
        <div aria-hidden className="flex shrink-0 animate-pulse items-center gap-4">
          <Bone className="h-4 w-16" />
          <Bone className="size-10 rounded-full" />
          <Bone className="size-10 rounded-full" />
        </div>
      </div>
      <div className="flex gap-6 overflow-hidden px-10">
        {Array.from({ length: 4 }, (_, i) => (
          <CardBones key={i} className="w-[300px] shrink-0 gap-5">
            <Bone className="size-[72px] rounded-full" />
            <div className="flex flex-col gap-2">
              <Bone className="h-6 w-40" />
              <Bone className="h-4 w-28" />
            </div>
            <div className="flex flex-col gap-2">
              <Bone className="h-4 w-36" />
              <Bone className="h-3 w-44" />
            </div>
            <Bone className="h-10 w-full rounded-md" />
          </CardBones>
        ))}
      </div>
    </div>
  );
}

function StationSkeleton() {
  return (
    <div role="status" aria-label="Chargement des alertes" className="flex flex-col gap-4">
      <CardBones>
        <Bone className="h-5 w-44" />
        <Bone className="h-4 w-full max-w-xl" />
        <Bone className="h-4 w-full max-w-lg" />
      </CardBones>
      <Bone className="ml-1 h-3 w-96 max-w-full animate-pulse" />
    </div>
  );
}
