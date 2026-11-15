import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { CategoryHeader } from "@/components/category/category-header";
import { ListCardHeader } from "@/components/category/list";
import { StatusLine } from "@/components/category/metric-card";
import { plural } from "@/components/category/format";
import { hazardLiveStatus, riskLiveStatus, type LiveStatus } from "@/components/hrp/live-status";
import { HazardLetter, SourceLink } from "@/components/hrp/parts";
import { PageContainer } from "@/components/layout/page-header";
import { Card } from "@/components/ui/card";
import {
  getActivity,
  getEnvironment,
  getHydration,
  getLatestVitals,
  getMission,
  getQuestionnaires,
  getRadiation,
  getSleep,
  getSyncStatus,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { missionElapsed } from "@/lib/format";
import { HAZARDS, HAZARD_BY_ID, RISKS, RISK_CATEGORIES, SOURCES, isTracked, type Risk, type SourceId } from "@/lib/hrp";

export const metadata: Metadata = { title: "Risques de mission — OrVitals" };

/** Measured risks first, then those followed by the medical team, then the operational ones. */
const TRACKING_ORDER = { tracked: 0, partial: 1, medical: 2, out_of_scope: 3 } as const;

const UNTRACKED_LABEL = {
  medical: "Non suivi par OrVitals · suivi par l’équipe médicale",
  out_of_scope: "Hors du périmètre d’OrVitals",
} as const;

/** Row grid: risk (with its RIDGE letters) · what OrVitals shows · link. */
const ROW_GRID = "@2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_64px]";

function RiskRow({ risk, live }: { risk: Risk; live: LiveStatus | undefined }) {
  const tracked = isTracked(risk);
  return (
    <li className={cn("grid gap-x-6 gap-y-3 border-t border-line-subtle py-4 @2xl:items-center", ROW_GRID)}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className={cn("text-body-strong", tracked ? "text-fg" : "text-fg-2")}>{risk.name}</h3>
          <ul className="flex gap-1" aria-label="Dangers liés">
            {risk.hazards.map((h) => (
              <li key={h}>
                <HazardLetter hazard={HAZARD_BY_ID[h]} className="size-5" />
              </li>
            ))}
          </ul>
          {risk.lead && (
            <span className="rounded-sm border border-line px-1.5 py-0.5 text-caption text-fg-3">
              Premier risque de santé selon la NASA
            </span>
          )}
        </div>
        <p className="text-caption text-fg-3">{risk.summary}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-1">
        {tracked ? (
          <>
            <span className="text-caption text-fg-3">
              {risk.tracking.metrics.join(" · ")}
              {risk.tracking.kind === "partial" && " · suivi partiel"}
            </span>
            {live && (
              <>
                <span className="text-body-strong tabular-nums text-fg">{live.value}</span>
                <StatusLine {...live.status} />
              </>
            )}
          </>
        ) : (
          <span className="text-caption text-fg-3">
            {UNTRACKED_LABEL[risk.tracking.kind === "out_of_scope" ? "out_of_scope" : "medical"]}
          </span>
        )}
      </div>

      <div className="flex @2xl:justify-end">
        {tracked && (
          <Link
            href={risk.tracking.href}
            className="inline-flex items-center gap-1.5 text-caption-strong text-fg-2 transition-colors hover:text-fg"
          >
            Voir
            <ArrowRight className="size-3.5" aria-hidden />
            <span className="sr-only"> le suivi : {risk.name}</span>
          </Link>
        )}
      </div>
    </li>
  );
}

/**
 * "Risques de mission": the five NASA HRP hazards (RIDGE) and the 17 HRP human health risks,
 * each tied to what OrVitals measures right now. Context only: it reuses the category screens'
 * statuses (personal range, absences) and never adds a clinical judgement.
 */
export default async function RisksPage() {
  const [mission, vitals, sleep, questionnaires, activity, hydration, radiation, environment, sync] = await Promise.all([
    getMission(),
    getLatestVitals(),
    getSleep(14),
    getQuestionnaires(),
    getActivity(14),
    getHydration(),
    getRadiation(),
    getEnvironment(),
    getSyncStatus(),
  ]);
  const input = { vitals, sleep, questionnaires, activity, hydration, radiation, environment };
  const live = riskLiveStatus(input);
  const hazards = hazardLiveStatus({ ...input, missionDay: missionElapsed(mission.startedAt).days, sync });

  const tracked = RISKS.filter(isTracked);
  const attention = tracked.filter((r) => {
    const tone = live[r.id]?.status.tone;
    return tone === "caution" || tone === "critical";
  }).length;
  const sources = Object.keys(SOURCES) as SourceId[];

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Risques de mission"
        summary={`${tracked.length} risques sur ${RISKS.length} suivis par OrVitals`}
        attention={attention > 0 ? `${plural(attention, "point")} à surveiller` : undefined}
      />

      <p className="max-w-[76ch] text-body text-fg-2">
        Le programme de recherche humaine de la NASA (<span lang="en">Human Research Program</span>) regroupe les risques du
        vol spatial habité autour de cinq dangers. Cette page relie chacun à ce que vous mesurez dans OrVitals. Elle ne
        pose aucun diagnostic : vos valeurs sont toujours comparées à votre propre plage habituelle.
      </p>

      <section aria-labelledby="hazards-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="hazards-title" className="text-h2 text-fg">
            Les cinq dangers du vol spatial
          </h2>
          <SourceLink id="hrp-hazards" compact />
        </div>
        <ul className="grid gap-px overflow-hidden rounded-lg border border-line-subtle bg-line-subtle @xl:grid-cols-2 @4xl:grid-cols-5">
          {HAZARDS.map((h) => {
            const reading = hazards[h.id];
            return (
              <li key={h.id} className="flex flex-col gap-3 bg-surface p-5 @xl:last:col-span-2 @4xl:last:col-span-1">
                <div className="flex items-center gap-2.5">
                  <HazardLetter hazard={h} />
                  <h3 className="text-body-strong text-fg">{h.name}</h3>
                </div>
                <p className="flex-1 text-caption text-fg-3">{h.summary}</p>
                <div className="flex flex-col gap-1 border-t border-line-subtle pt-3">
                  <span className="text-body-strong tabular-nums text-fg">{reading.value}</span>
                  <StatusLine {...reading.status} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      {RISK_CATEGORIES.map((category) => {
        const risks = RISKS.filter((r) => r.category === category.id).sort(
          (a, b) => TRACKING_ORDER[a.tracking.kind] - TRACKING_ORDER[b.tracking.kind],
        );
        const count = risks.filter(isTracked).length;
        return (
          <Card key={category.id} className="flex flex-col pb-2">
            <ListCardHeader
              title={category.label}
              action={
                <span className="text-caption text-fg-3">
                  {count} sur {risks.length} suivi{count > 1 ? "s" : ""} · <span lang="en">{category.nasaLabel}</span>
                </span>
              }
            />
            <div aria-hidden className={cn("hidden gap-x-6 pb-2 text-caption-strong text-fg-3 @2xl:grid", ROW_GRID)}>
              <span>Risque · dangers</span>
              <span>Dans OrVitals</span>
              <span />
            </div>
            <ul>
              {risks.map((r) => (
                <RiskRow key={r.id} risk={r} live={live[r.id]} />
              ))}
            </ul>
          </Card>
        );
      })}

      <Card className="flex flex-col gap-4">
        <h2 className="text-h2 text-fg">Pourquoi ces données comptent</h2>
        <p className="max-w-[76ch] text-body-sm text-fg-2">
          Les expériences menées sur la Station spatiale servent à repérer et réduire ces risques avant les missions vers la
          Lune et Mars. Elles profitent aussi à la santé sur Terre : les effets de la microgravité ressemblent à ceux du
          vieillissement et de la sédentarité, et éclairent les troubles de l’équilibre, l’ostéoporose, les maladies
          cardiovasculaires et le diabète de type 2.
        </p>
        <ul className="flex flex-col gap-1.5 border-t border-line-subtle pt-4">
          {sources.map((id) => (
            <li key={id}>
              <SourceLink id={id} />
            </li>
          ))}
        </ul>
        <p className="text-caption text-fg-3">
          Informations générales tirées des pages publiques de la NASA et de l’Agence spatiale canadienne (ASC). Elles ne
          remplacent pas l’avis de l’équipe médicale.
        </p>
      </Card>
    </PageContainer>
  );
}
