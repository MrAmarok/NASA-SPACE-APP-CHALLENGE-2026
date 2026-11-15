import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { selectedPeriod, periodDays, type PeriodSearchParams } from "@/lib/period";
import type { Metadata } from "next";
import { EmptyCard } from "@/app/_ui/empty";
import { BodyMassCard } from "@/components/activity/body-mass-card";
import { ExerciseCard } from "@/components/activity/exercise-card";
import { ExerciseChart } from "@/components/activity/exercise-chart";
import { HydrationCard } from "@/components/activity/hydration-card";
import { RecoveryCard } from "@/components/activity/recovery-card";
import { SessionList } from "@/components/activity/session-list";
import { CategoryHeader } from "@/components/category/category-header";
import { provenanceLine, shortSource } from "@/components/category/format";
import { PeriodTabs } from "@/components/category/period-tabs";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer } from "@/components/layout/page-header";
import { MeasurementEntry } from "@/components/vitals/measurement-entry";
import { getActivity, getHydration } from "@/lib/api";
import { PAGE_RISKS } from "@/lib/hrp";

export const metadata: Metadata = { title: "Activité & Récupération — OrVitals" };

export default async function ActivityPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["today", "14d", "30d"] as const, "14d");
  const [activity, hydration] = await Promise.all([getActivity(periodDays(period)), getHydration()]);
  const { days, stats, sessions, recovery, bodyMass } = activity;

  // Today's entry (in progress); no entry today = no data, not zero minutes.
  const today = days.find((d) => d.inProgress);
  const todayMin = today?.minutes ?? null;
  const exercisePct = todayMin != null ? todayMin / stats.goalMin : 0;
  // Exercise minutes come from the (simulated) watch; the daily total is derived from it.
  const watch = sessions[0];
  const watchSource = watch ? shortSource(watch.source) : "montre";
  const lastHydration = hydration.entries[hydration.entries.length - 1] ?? null;

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Activité & Récupération"
        summary={exercisePct >= 1 ? "Objectif d’exercice atteint" : exercisePct >= 0.5 ? "Bonne progression" : "Exercice du jour en cours"}
        attention={hydration.totalMl < hydration.goalMl ? "hydratation à compléter" : undefined}
        actions={
          <>
            <PeriodTabs
              defaultValue="14d"
              options={[
                { value: "today", label: "Aujourd’hui" },
                { value: "14d", label: "14 jours" },
                { value: "30d", label: "30 jours" },
              ]}
            />
            {/* TODO(backend): open the manual entry form (exercise, hydration, effort) → offline outbox. */}
            <ExportPdfButton report={{ title: "Activité et récupération", period, data: { "Activité": activity, "Hydratation du jour": hydration } }} />
            <MeasurementEntry metrics={["hydration", "body_mass"]} label="Ajouter une saisie" />
          </>
        }
      />

      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        <ExerciseCard
          todayMin={todayMin}
          goalMin={stats.goalMin}
          nextSession={stats.nextSession}
          provenance={provenanceLine("derived", `${watchSource} simulée`)}
        />
        <HydrationCard
          initialTotalMl={hydration.totalMl}
          goalMl={hydration.goalMl}
          lastEntryAt={lastHydration?.at ?? null}
        />
        <RecoveryCard
          recovery={recovery}
          // TODO(backend): the recovery payload has no origin/source yet; it comes from the simulated watch.
          provenance={provenanceLine("simulated_device", watchSource, recovery.perceivedExertion != null && "effort déclaré")}
        />
      </div>

      {days.length > 0 ? (
        <ExerciseChart days={days} goalMin={stats.goalMin} provenance={provenanceLine("derived", `${watchSource} simulée`)} />
      ) : (
        <EmptyCard title="Minutes d’exercice" height={160}>
          Aucune séance d’exercice reçue pour le moment.
        </EmptyCard>
      )}

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_300px]">
        {sessions.length > 0 ? (
          <SessionList sessions={sessions} />
        ) : (
          <EmptyCard title="Dernières séances" height={96}>
            Aucune séance enregistrée.
          </EmptyCard>
        )}
        <BodyMassCard
          valueKg={bodyMass.valueKg}
          measuredAt={bodyMass.measuredAt}
          // TODO(backend): body mass has no origin/source in the payload yet.
          provenance={provenanceLine("real_device", "balance")}
        />
      </div>

      <WhyWeTrack riskIds={PAGE_RISKS.activity} />
    </PageContainer>
  );
}
