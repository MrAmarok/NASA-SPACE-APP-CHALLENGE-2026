import { ExportPdfButton } from "@/components/exports/export-pdf-button";
import { selectedPeriod, periodDays, type PeriodSearchParams } from "@/lib/period";
import { ArrowRight, ClipboardList, Lock, Moon } from "lucide-react";
import type { Metadata } from "next";
import { EmptyCard } from "@/app/_ui/empty";
import { WhyWeTrack } from "@/components/hrp/why-we-track";
import { PAGE_RISKS } from "@/lib/hrp";
import { CategoryHeader } from "@/components/category/category-header";
import { LiveTodoCard } from "@/components/category/live-todo-card";
import { dayMoment, plural, provenanceLine, shortSource } from "@/components/category/format";
import { MetricCard, type StatusInfo } from "@/components/category/metric-card";
import { PeriodTabs } from "@/components/category/period-tabs";
import { PageContainer } from "@/components/layout/page-header";
import { QuestionnaireList } from "@/components/sleep/questionnaire-list";
import { SleepAlert } from "@/components/sleep/sleep-alert";
import { SleepChart } from "@/components/sleep/sleep-chart";
import { LastNightLog } from "@/components/sleep/last-night-log";
import { SleepLog } from "@/components/sleep/sleep-log";
import { SleepLogProvider } from "@/components/sleep/sleep-log-context";
import { WellbeingCard } from "@/components/sleep/wellbeing-card";
import { ButtonLink } from "@/components/ui/button";
import { getMe, getMyAlerts, getMyRequests, getQuestionnaires, getSleep, getSleepForecast, getUserSettings } from "@/lib/api";
import { clockNow, formatDuration, formatDurationLong, formatTime, untilTime } from "@/lib/format";
import type { PersonalReference, SleepNight } from "@/lib/types";

export const metadata: Metadata = { title: "Sleep & Mind — OrVitals" };

const NIGHTS_ANCHOR = "nights";

/** Subjective sleep quality, worded with the questionnaire anchors (1 = very poor … 5 = excellent). */
const QUALITY_LABEL: Record<number, string> = {
  1: "Very poor",
  2: "Fairly poor",
  3: "Average",
  4: "Fairly good",
  5: "Excellent",
};

/**
 * Last night compared with the personal habit and range — never with a generic norm.
 * Without a personal range yet (server still computing it), the night is only reported.
 */
function lastNightStatus(night: SleepNight | undefined, referenceMin: number, range: PersonalReference | null): StatusInfo {
  if (!night || night.durationMin == null) return { tone: "missing", label: "No night received" };
  if (!range) return { tone: "neutral", label: "Your usual range will be calculated after a few nights" };
  const delta = night.durationMin - referenceMin;
  if (night.durationMin < range.low) return { tone: "caution", label: `${formatDurationLong(-delta)} less than usual` };
  if (night.durationMin > range.high) return { tone: "neutral", label: `${formatDurationLong(delta)} more than usual` };
  return { tone: "nominal", label: "Within your usual range" };
}

export default async function SleepPage({ searchParams }: { searchParams: PeriodSearchParams }) {
  const period = selectedPeriod((await searchParams).period, ["24h", "7d", "14d", "30d"] as const, "14d");
  const [sleep, forecast, questionnaires, alerts, requests, settings, me] = await Promise.all([
    // The 24 h view still charts the current week; the other periods chart their own nights.
    getSleep(Math.max(7, periodDays(period))),
    getSleepForecast(),
    getQuestionnaires(),
    getMyAlerts(),
    getMyRequests(),
    getUserSettings(),
    getMe(),
  ]);

  const range = sleep.reference;
  const referenceMin = sleep.stats.referenceMin;
  const lastNight = sleep.nights[sleep.nights.length - 1];
  const nightStatus = lastNightStatus(lastNight, referenceMin, range);
  const sleepAlerts = alerts.filter((a) => a.category === "sleep_mind");
  const questionnaireDue = requests.find(
    (r) => r.metric === "questionnaire.daily_wellbeing" && (r.status === "overdue" || r.status === "pending"),
  );
  const { latest, latestKnown } = questionnaires;
  const quality = latest.sleepQuality;

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Sleep & Mind"
        summary={sleepAlerts.length > 0 ? `${plural(sleepAlerts.length, "item")} to watch` : "Nothing to report"}
        attention={questionnaireDue && `daily questionnaire ${untilTime(questionnaireDue.dueAt)}`}
        actions={
          <>
            <PeriodTabs
              defaultValue="14d"
              options={[
                { value: "24h", label: "24 h" },
                { value: "7d", label: "7 days" },
                { value: "14d", label: "14 days" },
                { value: "30d", label: "30 days" },
              ]}
            />
            <ExportPdfButton report={{ title: "Sleep & Mind", period, data: { "Sleep": { ...sleep, nights: sleep.nights.slice(-periodDays(period)) }, "Experimental forecast": forecast, "Questionnaires": questionnaires.history } }} />
            <ButtonLink href="/questionnaire" trailingIcon={<ArrowRight aria-hidden />}>
              Answer the questionnaire
            </ButtonLink>
          </>
        }
      />

      {/* Requests of the category (sidebar badge); its alerts are the trend banners below. */}
      <LiveTodoCard
        category="sleep_mind"
        alerts={alerts}
        requests={requests}
        astronautId={me.id}
        serverNow={clockNow()}
        empty="Nothing to answer right now."
        includeAlerts={false}
        hideWhenEmpty
      />

      {/* Last night at the top (confirm / correct without scrolling) and the full log below share one state. */}
      <SleepLogProvider nights={sleep.nights} schedule={settings.sleepSchedule} now={clockNow()}>
        <LastNightLog />

        {sleepAlerts.map((alert) => (
          <SleepAlert key={alert.id} alert={alert} actionHref={`#${NIGHTS_ANCHOR}`} />
        ))}

        <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
          <MetricCard
            icon={<Moon aria-hidden />}
            label="Last night"
            value={lastNight?.durationMin != null ? formatDuration(lastNight.durationMin) : "—"}
            valueClassName={nightStatus.tone === "caution" ? "text-caution" : undefined}
            status={nightStatus}
            provenance={
              lastNight &&
              provenanceLine(
                lastNight.origin,
                shortSource(lastNight.source),
                lastNight.wakeAt && `woke at ${formatTime(lastNight.wakeAt)}`,
              )
            }
          />
          <MetricCard
            icon={<ClipboardList aria-hidden />}
            label="Perceived quality"
            value={quality ?? "—"}
            unit={quality != null ? "/ 5" : undefined}
            valueClassName={quality != null && quality <= 2 ? "text-caution" : undefined}
            status={
              quality != null
                ? { tone: quality <= 2 ? "caution" : "nominal", label: QUALITY_LABEL[quality] }
                : { tone: "missing", label: "Not answered" }
            }
            provenance={latest.sleepQualityAt ? provenanceLine("manual", dayMoment(latest.sleepQualityAt)) : "Self-reported · no answer received"}
          />
          {latestKnown ? (
            <WellbeingCard wellbeing={latest} />
          ) : (
            <EmptyCard title="How you feel" height={96}>
              No questionnaire filled in yet.
            </EmptyCard>
          )}
        </div>

        {sleep.nights.length > 0 ? (
          <SleepChart
            id={NIGHTS_ANCHOR}
            nights={sleep.nights}
            forecast={forecast}
            period={period}
            referenceMin={referenceMin}
            // No personal range yet: no night is highlighted as "shorter".
            personalLowMin={range?.low ?? 0}
          />
        ) : (
          <EmptyCard title="Sleep duration" height={180} className="scroll-mt-8">
            <span id={NIGHTS_ANCHOR}>No nights received yet.</span>
          </EmptyCard>
        )}

        <SleepLog />
      </SleepLogProvider>

      {questionnaires.history.length > 0 ? (
        <QuestionnaireList history={questionnaires.history} />
      ) : (
        <EmptyCard title="My questionnaires" height={96}>
          No questionnaires yet.
        </EmptyCard>
      )}

      <WhyWeTrack riskIds={PAGE_RISKS.sleep} />

      <p className="flex items-center gap-2 text-caption text-fg-3">
        <Lock className="size-3.5 shrink-0" aria-hidden />
        Only you and the medical team can see your answers.
      </p>
    </PageContainer>
  );
}
