import { Users } from "lucide-react";
import { Suspense } from "react";
import { AppHeaderBones, Bone, CardBones } from "@/app/_ui/skeletons";
import { CrewCard } from "@/components/crew/crew-card";
import { CrewCarousel } from "@/components/crew/crew-carousel";
import { LiveMissionAlertsCard, LiveMissionConnection } from "@/components/crew/live-station";
import { StationLine } from "@/components/crew/station-line";
import { AppHeader } from "@/components/layout/app-header";
import { getCrew, getEnvironment, getLastProfileCode, getMission, getMissionAlerts, getSyncStatus } from "@/lib/api";
import { clockNow } from "@/lib/format";

const INTRO = (
  <div className="flex min-w-0 flex-col gap-2">
    <h1 className="text-display text-fg">Who are you?</h1>
    <p className="text-body text-fg-2">Choose your profile to open your dashboard.</p>
  </div>
);

/**
 * V2 · 01 — Crew selection (public). The crew list is fetched on the server: no token
 * reaches the browser. The static intro is part of the prerendered shell; mission data streams.
 */
export default function CrewSelectionPage() {
  return (
    <div className="relative isolate flex min-h-screen flex-col">
      <div aria-hidden className="page-backdrop pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px]" />
      <Suspense fallback={<AppHeaderBones />}>
        <AppHeader />
      </Suspense>
      <main className="flex flex-col">
        <Suspense fallback={<CrewSkeleton />}>
          <CrewSection />
        </Suspense>
        <div className="flex flex-col gap-4 px-10 pb-10 pt-6">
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
          <p className="text-body-strong text-fg">No crew profile for mission {mission.name}</p>
          <p className="max-w-md text-body-sm text-fg-2">
            The mission server is responding, but no astronaut is assigned to it yet. Profiles will appear here as soon
            as they are registered.
          </p>
        </div>
      </div>
    );
  }

  return (
    <CrewCarousel total={crew.length} intro={INTRO}>
      {crew.map((member) => (
        // Last profile used on this station (remembered after logout).
        <CrewCard key={member.astronaut.id} member={member} lastUsed={member.astronaut.id === lastProfile} />
      ))}
    </CrewCarousel>
  );
}

async function StationSection() {
  const [mission, crew, alerts, sync, environment] = await Promise.all([
    getMission(),
    getCrew(),
    getMissionAlerts(),
    getSyncStatus(),
    getEnvironment(),
  ]);

  // Rows (first name, wording, relative time, severity order) are built in the live card.
  const firstNames = Object.fromEntries(crew.map((c) => [c.astronaut.id, c.astronaut.firstname]));
  const habitat = environment.modules.find((m) => m.module === "habitat") ?? null;

  return (
    <>
      {/* Mission-wide socket: this public screen has no sidebar to open it. */}
      <LiveMissionConnection missionId={mission.id} />
      <LiveMissionAlertsCard alerts={alerts} firstNames={firstNames} serverNow={clockNow()} />
      <StationLine sync={sync} habitat={habitat} />
    </>
  );
}

function CrewSkeleton() {
  return (
    <div role="status" aria-label="Loading crew">
      <div className="flex items-end justify-between gap-6 px-10 pb-6 pt-10">
        {INTRO}
        <div aria-hidden className="flex shrink-0 animate-pulse items-center gap-4">
          <Bone className="h-4 w-16" />
          <Bone className="size-10 rounded-full" />
          <Bone className="size-10 rounded-full" />
        </div>
      </div>
      <div className="flex gap-6 overflow-hidden px-10 pb-6 pt-2">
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
    <div role="status" aria-label="Loading alerts" className="flex flex-col gap-4">
      <CardBones>
        <Bone className="h-5 w-44" />
        <Bone className="h-4 w-full max-w-xl" />
        <Bone className="h-4 w-full max-w-lg" />
      </CardBones>
      <Bone className="ml-1 h-3 w-96 max-w-full animate-pulse" />
    </div>
  );
}
