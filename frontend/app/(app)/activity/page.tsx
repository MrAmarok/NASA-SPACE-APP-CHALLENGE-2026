import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { selectedPeriod, periodDays, type PeriodSearchParams } from "@/lib/period";
import type { Metadata } from "next";
import { EmptyCard } from "@/app/_ui/empty";
import { BodyMassCard } from "@/components/activity/body-mass-card";
import { BodyMassChart } from "@/components/activity/body-mass-chart";
import { ExerciseCard } from "@/components/activity/exercise-card";
import { ExerciseChart } from "@/components/activity/exercise-chart";
import { HydrationCard } from "@/components/activity/hydration-card";
import { HydrationChart } from "@/components/activity/hydration-chart";
import { RecoveryCard } from "@/components/activity/recovery-card";
import { SessionList } from "@/components/activity/session-list";
import { CategoryHeader } from "@/components/category/category-header";
import { LiveTodoCard } from "@/components/category/live-todo-card";
import { provenanceLine, shortSource } from "@/components/category/format";
import { PeriodTabs } from "@/components/category/period-tabs";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer } from "@/components/layout/page-header";
import { MeasurementEntry } from "@/components/vitals/measurement-entry";
import { getActivity, getBodyMassReadings, getHydration, getHydrationHistory, getMe, getMyAlerts, getMyRequests } from "@/lib/api";
import { clockNow } from "@/lib/format";
import { PAGE_RISKS } from "@/lib/hrp";

export const metadata: Metadata = { title: "Activity & Recovery — OrVitals" };

export default async function ActivityPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["today", "14d", "30d"] as const, "14d");
  const dayCount = periodDays(period);
  const [activity, hydration, massReadings, hydrationHistory, me, alerts, requests] = await Promise.all([
    getActivity(dayCount),
    getHydration(),
    getBodyMassReadings(dayCount),
    // Today's chart uses today's entries (with what was drunk) from getHydration().
    dayCount > 1 ? getHydrationHistory(dayCount) : Promise.resolve([]),
    getMe(),
    getMyAlerts(),
    getMyRequests(),
  ]);
  const now = clockNow();
  const { days, stats, sessions, recovery, bodyMass } = activity;

  // Today’s entry (in progress); no entry today = no data, not zero minutes.
  const today = days.find((d) => d.inProgress);
  const todayMin = today?.minutes ?? null;
  const exercisePct = todayMin != null ? todayMin / stats.goalMin : 0;
  // Exercise minutes come from the (simulated) watch; the daily total is derived from it.
  const watch = sessions[0];
  const watchSource = watch ? shortSource(watch.source) : "watch";
  const lastHydration = hydration.entries[hydration.entries.length - 1] ?? null;

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Activity & Recovery"
        summary={exercisePct >= 1 ? "Exercise goal reached" : exercisePct >= 0.5 ? "Good progress" : "Today’s exercise in progress"}
        attention={hydration.totalMl < hydration.goalMl ? "hydration below goal" : undefined}
        actions={
          <>
            <PeriodTabs
              defaultValue="14d"
              options={[
                { value: "today", label: "Today" },
                { value: "14d", label: "14 days" },
                { value: "30d", label: "30 days" },
              ]}
            />
            {/* TODO(backend): open the manual entry form (exercise, hydration, effort) → offline outbox. */}
            <ExportPdfButton report={{ title: "Activity & Recovery", period, data: { "Activity": activity, "Today’s hydration": hydration } }} />
            <MeasurementEntry metrics={["hydration", "body_mass"]} label="Add an entry" />
          </>
        }
      />

      <LiveTodoCard
        category="activity"
        alerts={alerts}
        requests={requests}
        astronautId={me.id}
        serverNow={now}
        empty="Nothing to log right now."
        hideWhenEmpty
      />

      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-3">
        <ExerciseCard
          todayMin={todayMin}
          goalMin={stats.goalMin}
          nextSession={stats.nextSession}
          provenance={provenanceLine("derived", `simulated ${watchSource}`)}
        />
        <HydrationCard
          initialTotalMl={hydration.totalMl}
          goalMl={hydration.goalMl}
          lastEntryAt={lastHydration?.at ?? null}
        />
        <RecoveryCard
          recovery={recovery}
          // TODO(backend): the recovery payload has no origin/source yet; it comes from the simulated watch.
          provenance={provenanceLine("simulated_device", watchSource, recovery.perceivedExertion != null && "self-reported exertion")}
        />
      </div>

      {days.length > 0 ? (
        <ExerciseChart days={days} goalMin={stats.goalMin} provenance={provenanceLine("derived", `simulated ${watchSource}`)} />
      ) : (
        <EmptyCard title="Exercise minutes" height={160}>
          No exercise sessions received yet.
        </EmptyCard>
      )}

      {/*
        Body mass and hydration over the selected period (today: on a clock axis). Each card
        spans 3 shared rows (header, chart, legend) through a subgrid: same height, and both
        plots start on the same line even when one header wraps.
      */}
      <div className="grid gap-x-4 gap-y-4 @5xl:grid-cols-2">
        <BodyMassChart
          readings={massReadings}
          days={dayCount}
          now={now}
          provenance={provenanceLine("simulated_device", "inertial scale")}
          lastReading={{ valueKg: bodyMass.valueKg, measuredAt: bodyMass.measuredAt }}
          className="row-span-3 grid-rows-subgrid"
        />
        <HydrationChart
          history={hydrationHistory}
          today={hydration.entries}
          goalMl={hydration.goalMl}
          days={dayCount}
          now={now}
          provenance={provenanceLine("manual", "drinks logged")}
          className="row-span-3 grid-rows-subgrid"
        />
      </div>

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_300px]">
        {sessions.length > 0 ? (
          <SessionList sessions={sessions} />
        ) : (
          <EmptyCard title="Recent sessions" height={96}>
            No sessions recorded.
          </EmptyCard>
        )}
        <BodyMassCard
          valueKg={bodyMass.valueKg}
          measuredAt={bodyMass.measuredAt}
          // TODO(backend): body mass has no origin/source in the payload yet.
          provenance={provenanceLine("real_device", "scale")}
        />
      </div>

      <WhyWeTrack riskIds={PAGE_RISKS.activity} />
    </PageContainer>
  );
}
