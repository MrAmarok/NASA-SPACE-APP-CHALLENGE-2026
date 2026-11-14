import { ArrowRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import { CategoryHeader } from "@/components/category/category-header";
import { listTime, lowerFirst, provenanceLine, shortSource } from "@/components/category/format";
import { ListCardHeader, ListRow } from "@/components/category/list";
import { MetricCard, StatusLine } from "@/components/category/metric-card";
import { PageContainer } from "@/components/layout/page-header";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PeriodSelector } from "@/components/ui/controls";
import { HeartRateChart } from "@/components/vitals/heart-rate-chart";
import { TodoCard } from "@/components/vitals/todo-card";
import { VITALS, cardStatus, rowStatus, vitalLabel, vitalValue } from "@/components/vitals/vitals-meta";
import { getHeartRateSeries, getLatestVitals, getMyRequests, getRecentVitals } from "@/lib/api";
import { formatTime, relativeTime } from "@/lib/format";
import type { MetricKey, PersonalReference } from "@/lib/types";

export const metadata: Metadata = { title: "Vitals — ASTRA" };

export default async function VitalsPage() {
  const [latest, hrSeries, recent, requests] = await Promise.all([
    getLatestVitals(),
    getHeartRateSeries(),
    getRecentVitals(),
    getMyRequests(),
  ]);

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
        summary={`${upToDate} mesures sur ${latest.length} à jour`}
        attention={
          expected?.nextExpectedAt &&
          `${lowerFirst(vitalLabel(expected.metric))} attendue à ${formatTime(expected.nextExpectedAt)}`
        }
        actions={
          <>
            <PeriodSelector defaultValue="7d" />
            {/* TODO(backend): open the manual entry form → POST /me/measurements (offline outbox). */}
            <Button leadingIcon={<Plus aria-hidden />}>Ajouter une mesure</Button>
          </>
        }
      />

      <div className="grid gap-4 @2xl:grid-cols-2 @5xl:grid-cols-4">
        {latest.map((v) => {
          const meta = VITALS[v.metric];
          const Icon = meta?.icon;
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

      <HeartRateChart
        series={hrSeries}
        provenance={heartRate ? provenanceLine(heartRate.origin, shortSource(heartRate.source.label)) : "Simulée · montre"}
      />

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
    </PageContainer>
  );
}
