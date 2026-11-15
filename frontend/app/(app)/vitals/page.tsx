import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { selectedPeriod, type PeriodSearchParams } from "@/lib/period";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { EmptyCard } from "@/app/_ui/empty";
import { CategoryHeader } from "@/components/category/category-header";
import { lowerFirst, provenanceLine, shortSource } from "@/components/category/format";
import { ListCardHeader } from "@/components/category/list";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PeriodSelector } from "@/components/ui/controls";
import { HeartRateChart } from "@/components/vitals/heart-rate-chart";
import { LiveRecentList } from "@/components/vitals/live-recent-list";
import { LiveTodoCard } from "@/components/vitals/live-todo-card";
import { LiveVitalCard } from "@/components/vitals/live-vital-card";
import { MeasurementEntry } from "@/components/vitals/measurement-entry";
import { CrewVitalsEditor } from "@/components/vitals/crew-vitals-editor";
import { getMe, getCrew } from "@/lib/api";
import { isDoctorRole } from "@/lib/roles";
import { VITALS, vitalLabel } from "@/components/vitals/vitals-meta";
import { getHeartRateSeries, getLatestVitals, getMyRequests, getRecentVitals, getVitalPeriodSeries } from "@/lib/api";
import { VitalSparklines } from "@/components/vitals/vitals-sparklines";
import { PAGE_RISKS } from "@/lib/hrp";
import { clockNow, formatTime } from "@/lib/format";
import type { LatestValue, MetricKey, PersonalReference } from "@/lib/types";

/** The four vitals always have a card: an absent value is shown as such, never hidden. */
const VITAL_ORDER: MetricKey[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];

export const metadata: Metadata = { title: "Vitals — OrVitals" };

export default async function VitalsPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["24h", "7d", "30d"] as const, "7d");
  const me = await getMe();
  const isDoctor = isDoctorRole(me.role);
  const crew = isDoctor ? (await getCrew()).filter((member) => member.astronaut.id !== me.id).map((member) => ({
    id: member.astronaut.id,
    name: `${member.astronaut.firstname} ${member.astronaut.lastname}`,
  })) : [];
  const [latest, hrSeries, spo2Series, respiratorySeries, bloodSeries, recent, requests] = await Promise.all([
    getLatestVitals(),
    getHeartRateSeries(period),
    getVitalPeriodSeries("spo2", period),
    getVitalPeriodSeries("respiratory_rate", period),
    getVitalPeriodSeries("blood_pressure", period),
    getRecentVitals(),
    getMyRequests(),
  ]);
  const sparklines = {
    heart_rate: hrSeries,
    spo2: spo2Series,
    blood_pressure: bloodSeries,
    respiratory_rate: respiratorySeries,
  };

  const cards: { metric: MetricKey; value: LatestValue | undefined }[] = [
    ...VITAL_ORDER.map((metric) => ({ metric, value: latest.find((v) => v.metric === metric) })),
    ...latest.filter((v) => !VITAL_ORDER.includes(v.metric)).map((v) => ({ metric: v.metric, value: v })),
  ];
  const upToDate = latest.filter((v) => v.quality === "valid" && !v.nextExpectedAt).length;
  const expected = latest.find((v) => v.nextExpectedAt);
  const references: Partial<Record<MetricKey, PersonalReference>> = Object.fromEntries(
    latest.flatMap((v) => (v.reference ? [[v.metric, v.reference] as const] : [])),
  );
  const heartRate = latest.find((v) => v.metric === "heart_rate");
  const vitalRequests = requests.filter((r) => r.metric in VITALS);
  // Request-time "now" for the relative times of the live (client) leaves.
  const now = clockNow();

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Vitals"
        summary={`${upToDate} of ${cards.length} readings up to date`}
        attention={
          expected?.nextExpectedAt &&
          `${lowerFirst(vitalLabel(expected.metric))} due at ${formatTime(expected.nextExpectedAt)}`
        }
        actions={
          <>
            <PeriodSelector defaultValue="7d" />
            <ExportPdfButton report={{ title: "Vitals", period, data: { "Latest values": latest, "Heart rate history": hrSeries, "Recent readings": recent } }} />
            {/* TODO(backend): open the manual entry form → POST /me/measurements (offline outbox). */}
            <MeasurementEntry crew={crew} />
            {isDoctor && <CrewVitalsEditor />}
          </>
        }
      />

      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {cards.map(({ metric, value }) => (
          <LiveVitalCard key={metric} metric={metric} initial={value} serverNow={now} />
        ))}
      </div>

      <VitalSparklines series={sparklines} period={period} />

      {hrSeries.points.length > 0 ? (
        <HeartRateChart
          series={hrSeries}
          provenance={heartRate ? provenanceLine(heartRate.origin, shortSource(heartRate.source.label)) : "Simulated · watch"}
        />
      ) : (
        <EmptyCard title={`Heart rate over ${period === "24h" ? "24 h" : period === "30d" ? "30 days" : "7 days"}`} height={200}>
          No heart rate readings received for the selected period.
        </EmptyCard>
      )}

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="flex flex-col">
          <ListCardHeader
            title="Latest readings"
            action={
              // No dedicated measurements history screen yet: the medical history is the closest one.
              <ButtonLink href="/history" variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
                View full history
              </ButtonLink>
            }
          />
          <LiveRecentList initial={recent} references={references} serverNow={now} />
        </Card>
        <LiveTodoCard initial={vitalRequests} serverNow={now} />
      </div>

      <WhyWeTrack riskIds={PAGE_RISKS.vitals} />
    </PageContainer>
  );
}
