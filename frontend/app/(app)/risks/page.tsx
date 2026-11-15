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
  getCrew,
  getEnvironment,
  getHydration,
  getLatestVitals,
  getMe,
  getMission,
  getQuestionnaires,
  getRadiation,
  getSleep,
  getSyncStatus,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { missionElapsed } from "@/lib/format";
import { isDoctorRole } from "@/lib/roles";
import { HAZARDS, HAZARD_BY_ID, RISKS, RISK_CATEGORIES, SOURCES, isTracked, type Risk, type SourceId } from "@/lib/hrp";
import { MedicalFollowUp } from "@/components/risks/medical-follow-up";

export const metadata: Metadata = { title: "Mission risks — OrVitals" };

/** Measured risks first, then those followed by the medical team, then the operational ones. */
const TRACKING_ORDER = { tracked: 0, partial: 1, medical: 2, out_of_scope: 3 } as const;

const UNTRACKED_LABEL = {
  medical: "Not tracked by OrVitals · followed by the medical team",
  out_of_scope: "Outside the scope of OrVitals",
} as const;

/** Row grid: risk (with its RIDGE letters) · what OrVitals shows · link. */
const ROW_GRID = "@2xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_64px]";

function RiskRow({ risk, live, action }: { risk: Risk; live: LiveStatus | undefined; action?: React.ReactNode }) {
  const tracked = isTracked(risk);
  return (
    <li className={cn("grid gap-x-6 gap-y-3 border-t border-line-subtle py-4 @2xl:items-center", ROW_GRID)}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h3 className={cn("text-body-strong", tracked ? "text-fg" : "text-fg-2")}>{risk.name}</h3>
          <ul className="flex gap-1" aria-label="Related hazards">
            {risk.hazards.map((h) => (
              <li key={h}>
                <HazardLetter hazard={HAZARD_BY_ID[h]} className="size-5" />
              </li>
            ))}
          </ul>
          {risk.lead && (
            <span className="rounded-sm border border-line px-1.5 py-0.5 text-caption text-fg-3">
              NASA’s top health risk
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
              {risk.tracking.kind === "partial" && " · partly tracked"}
            </span>
            {live && (
              <>
                <span className="text-body-strong tabular-nums text-fg">{live.value}</span>
                <StatusLine {...live.status} />
              </>
            )}
          </>
        ) : (
          <>
            <span className="text-caption text-fg-3">
              {UNTRACKED_LABEL[risk.tracking.kind === "out_of_scope" ? "out_of_scope" : "medical"]}
            </span>
            {action}
          </>
        )}
      </div>

      <div className="flex @2xl:justify-end">
        {tracked && (
          <Link
            href={risk.tracking.href}
            className="inline-flex items-center gap-1.5 text-caption-strong text-fg-2 transition-colors hover:text-fg"
          >
            View
            <ArrowRight className="size-3.5" aria-hidden />
            <span className="sr-only"> tracking: {risk.name}</span>
          </Link>
        )}
      </div>
    </li>
  );
}

/**
 * "Mission risks": the five NASA HRP hazards (RIDGE) and the 17 HRP human health risks,
 * each tied to what OrVitals measures right now. Context only: it reuses the category screens'
 * statuses (personal range, absences) and never adds a clinical judgement.
 */
export default async function RisksPage() {
  const [mission, vitals, sleep, questionnaires, activity, hydration, radiation, environment, sync, me] = await Promise.all([
    getMission(),
    getLatestVitals(),
    getSleep(14),
    getQuestionnaires(),
    getActivity(14),
    getHydration(),
    getRadiation(),
    getEnvironment(),
    getSyncStatus(),
    getMe(),
  ]);
  const isDoctor = isDoctorRole(me.role);
  const crew = isDoctor
    ? (await getCrew())
      .filter((member) => member.astronaut.id !== me.id)
      .map((member) => ({
        id: member.astronaut.id,
        name: `${member.astronaut.firstname} ${member.astronaut.lastname}`,
      }))
    : [];
  /** "Followed by the medical team": the onboard doctor records the follow-up in the app. */
  const followUp = (risk: Risk) =>
    isDoctor && risk.tracking.kind === "medical" ? <MedicalFollowUp riskName={risk.name} crew={crew} /> : null;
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
        title="Mission risks"
        summary={`${tracked.length} of ${RISKS.length} risks tracked by OrVitals`}
        attention={attention > 0 ? `${plural(attention, "item")} to watch` : undefined}
      />

      <p className="max-w-[76ch] text-body text-fg-2">
        NASA’s Human Research Program (HRP) groups the risks of human spaceflight around five hazards. This page links
        each one to what you measure in OrVitals. It makes no diagnosis: your values are always compared with your own
        usual range.
      </p>

      <section aria-labelledby="hazards-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="hazards-title" className="text-h2 text-fg">
            The five hazards of spaceflight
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
                  {count} of {risks.length} tracked
                  {/* The NASA name only when it adds something to the (English) category label. */}
                  {category.nasaLabel.toLowerCase() !== category.label.toLowerCase() && ` · ${category.nasaLabel}`}
                </span>
              }
            />
            <div aria-hidden className={cn("hidden gap-x-6 pb-2 text-caption-strong text-fg-3 @2xl:grid", ROW_GRID)}>
              <span>Risk · hazards</span>
              <span>In OrVitals</span>
              <span />
            </div>
            <ul>
              {risks.map((r) => (
                <RiskRow key={r.id} risk={r} live={live[r.id]} action={followUp(r)} />
              ))}
            </ul>
          </Card>
        );
      })}

      <Card className="flex flex-col gap-4">
        <h2 className="text-h2 text-fg">Why this data matters</h2>
        <p className="max-w-[76ch] text-body-sm text-fg-2">
          Experiments on the Space Station help identify and reduce these risks before missions to the Moon and Mars.
          They also benefit health on Earth: the effects of microgravity resemble those of aging and inactivity, and shed
          light on balance disorders, osteoporosis, cardiovascular disease and type 2 diabetes.
        </p>
        <ul className="flex flex-col gap-1.5 border-t border-line-subtle pt-4">
          {sources.map((id) => (
            <li key={id}>
              <SourceLink id={id} />
            </li>
          ))}
        </ul>
        <p className="text-caption text-fg-3">
          General information from the public pages of NASA and the Canadian Space Agency (CSA). It does not replace the
          advice of the medical team.
        </p>
      </Card>
    </PageContainer>
  );
}
