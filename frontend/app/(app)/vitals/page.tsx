import { selectedPeriod, type PeriodSearchParams } from "@/lib/period";
import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import { EmptyCard } from "@/app/_ui/empty";
import { CategoryHeader } from "@/components/category/category-header";
import { listTime, lowerFirst, provenanceLine, shortSource } from "@/components/category/format";
import { ListCardHeader, ListRow } from "@/components/category/list";
import { MetricCard, StatusLine } from "@/components/category/metric-card";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PageContainer } from "@/components/layout/page-header";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PeriodSelector } from "@/components/ui/controls";
import { HeartRateChart } from "@/components/vitals/heart-rate-chart";
import { MeasurementEntry } from "@/components/vitals/measurement-entry";
import { TodoCard } from "@/components/vitals/todo-card";
import { VITALS, cardStatus, rowStatus, vitalLabel, vitalValue } from "@/components/vitals/vitals-meta";
import { getHeartRateSeries, getLatestVitals, getMyRequests, getRecentVitals } from "@/lib/api";
import { PAGE_RISKS } from "@/lib/hrp";
import { formatTime, relativeTime } from "@/lib/format";
import type { LatestValue, MetricKey, PersonalReference } from "@/lib/types";

/** The four vitals always have a card: an absent value is shown as such, never hidden. */
const VITAL_ORDER: MetricKey[] = ["heart_rate", "spo2", "blood_pressure", "respiratory_rate"];

export const metadata: Metadata = { title: "Vitals — OrVitals" };

export default async function VitalsPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["24h", "7d", "30d"] as const, "7d");
  const [latest, hrSeries, recent, requests] = await Promise.all([
    getLatestVitals(),
    getHeartRateSeries(period),
    getRecentVitals(),
    getMyRequests(),
  ]);

  const cards: { metric: MetricKey; value: LatestValue | undefined }[] = [
    ...VITAL_ORDER.map((metric) => ({ metric, value: latest.find((v) => v.metric === metric) })),
    ...latest.filter((v) => !VITAL_ORDER.includes(v.metric)).map((v) => ({ metric: v.metric, value: v })),
  ];
  const upToDate = latest.filter((v) => v.quality === "valid" && !v.nextExpectedAt).length;
  const expected = latest.find((v) => v.nextExpectedAt);
  const references = new Map<MetricKey, PersonalReference>(
    latest.flatMap((v) => (v.reference ? [[v.metric, v.reference] as const] : [])),
  );
  const heartRate = latest.find((v) => v.metric === "heart_rate");
  const vitalRequests = requests.filter((r) => r.metric in VITALS);

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Vitals"
        summary={`${upToDate} ${upToDate > 1 ? "mesures" : "mesure"} sur ${cards.length} à jour`}
        attention={
          expected?.nextExpectedAt &&
          `${lowerFirst(vitalLabel(expected.metric))} attendue à ${formatTime(expected.nextExpectedAt)}`
        }
        actions={
          <>
            <PeriodSelector defaultValue="7d" />
            {/* TODO(backend): open the manual entry form → POST /me/measurements (offline outbox). */}
            <MeasurementEntry />
          </>
        }
      />

      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {cards.map(({ metric, value: v }) => {
          const meta = VITALS[metric];
          const Icon = meta?.icon;
          if (!v) {
            return (
              <MetricCard
                key={metric}
                icon={Icon && <Icon aria-hidden />}
                label={vitalLabel(metric)}
                value="—"
                status={{ tone: "missing", label: "Aucune valeur reçue" }}
                provenance="Aucune source n’a encore transmis cette mesure"
              />
            );
          }
          const value = vitalValue(v);
          return (
            <MetricCard
              key={v.id}
              icon={Icon && <Icon aria-hidden />}
              label={vitalLabel(v.metric)}
              value={value ?? "—"}
              unit={value ? v.unit : undefined}
              status={cardStatus(v)}
              provenance={provenanceLine(
                v.origin,
                v.source.kind !== "manual" && shortSource(v.source.label),
                relativeTime(v.measuredAt),
              )}
            />
          );
        })}
      </div>

      {hrSeries.points.length > 0 ? (
        <HeartRateChart
          series={hrSeries}
          provenance={heartRate ? provenanceLine(heartRate.origin, shortSource(heartRate.source.label)) : "Simulée · montre"}
        />
      ) : (
        <EmptyCard title={`Fréquence cardiaque sur ${period === "24h" ? "24 h" : period === "30d" ? "30 jours" : "7 jours"}`} height={200}>
          Aucune mesure de fréquence cardiaque reçue sur la période sélectionnée.
        </EmptyCard>
      )}

      <div className="grid items-start gap-4 @5xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="flex flex-col">
          <ListCardHeader
            title="Dernières mesures"
            action={
              // No dedicated measurements history screen yet: the medical history is the closest one.
              <ButtonLink href="/historique" variant="ghost" size="sm" trailingIcon={<ArrowRight aria-hidden />}>
                Voir tout l’historique
              </ButtonLink>
            }
          />
          <ul>
            {recent.length === 0 && (
              <li className="border-t border-line-subtle py-4 text-body-sm text-fg-3">Aucune mesure reçue pour le moment.</li>
            )}
            {recent.slice(0, 5).map((m) => {
              const value = vitalValue(m);
              return (
                <ListRow
                  key={m.id}
                  time={listTime(m.measuredAt)}
                  item={vitalLabel(m.metric)}
                  value={value ? `${value} ${m.unit}` : "—"}
                  status={<StatusLine {...rowStatus(m, references.get(m.metric))} />}
                />
              );
            })}
          </ul>
        </Card>
        <TodoCard requests={vitalRequests} />
      </div>

      <WhyWeTrack riskIds={PAGE_RISKS.vitals} />
    </PageContainer>
  );
}
