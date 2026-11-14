import { ArrowRight, ClipboardList, Lock, Moon } from "lucide-react";
import type { Metadata } from "next";
import { CategoryHeader } from "@/components/category/category-header";
import { dayMoment, plural, provenanceLine, shortSource } from "@/components/category/format";
import { MetricCard, type StatusInfo } from "@/components/category/metric-card";
import { PeriodTabs } from "@/components/category/period-tabs";
import { PageContainer } from "@/components/layout/page-header";
import { QuestionnaireList } from "@/components/sleep/questionnaire-list";
import { SleepAlert } from "@/components/sleep/sleep-alert";
import { SleepChart } from "@/components/sleep/sleep-chart";
import { WellbeingCard } from "@/components/sleep/wellbeing-card";
import { ButtonLink } from "@/components/ui/button";
import { getMyAlerts, getMyRequests, getQuestionnaires, getSleep, getSleepForecast } from "@/lib/api";
import { formatDuration, formatDurationLong, formatTime, untilTime } from "@/lib/format";
// TODO(backend): GET /me/sleep should return the personal range; the demo reads it from the mock.
import { references } from "@/lib/mock/health";
import type { SleepNight } from "@/lib/types";

export const metadata: Metadata = { title: "Sommeil & Mental — ASTRA" };

const NIGHTS_ANCHOR = "nuits";

/** Subjective sleep quality, worded with the questionnaire anchors (1 = très mauvaise … 5 = excellente). */
const QUALITY_LABEL: Record<number, string> = {
  1: "Très mauvaise",
  2: "Plutôt mauvaise",
  3: "Moyenne",
  4: "Plutôt bonne",
  5: "Excellente",
};

/** Last night compared with the personal habit and range — never with a generic norm. */
function lastNightStatus(night: SleepNight | undefined, referenceMin: number, low: number, high: number): StatusInfo {
  if (!night || night.durationMin == null) return { tone: "missing", label: "Aucune nuit reçue" };
  const delta = night.durationMin - referenceMin;
  if (night.durationMin < low) return { tone: "caution", label: `${formatDurationLong(-delta)} de moins que d’habitude` };
  if (night.durationMin > high) return { tone: "neutral", label: `${formatDurationLong(delta)} de plus que d’habitude` };
  return { tone: "nominal", label: "Dans votre plage habituelle" };
}

export default async function SleepPage() {
  const [sleep, forecast, questionnaires, alerts, requests] = await Promise.all([
    getSleep(),
    getSleepForecast(),
    getQuestionnaires(),
    getMyAlerts(),
    getMyRequests(),
  ]);

  const range = references.sleep_duration;
  const referenceMin = sleep.stats.referenceMin;
  const lastNight = sleep.nights[sleep.nights.length - 1];
  const nightStatus = lastNightStatus(lastNight, referenceMin, range.low, range.high);
  const sleepAlerts = alerts.filter((a) => a.category === "sleep_mind");
  const sleepAlert = sleepAlerts[0];
  const questionnaireDue = requests.find(
    (r) => r.metric === "questionnaire.daily_wellbeing" && (r.status === "overdue" || r.status === "pending"),
  );
  const { latest } = questionnaires;
  const quality = latest.sleepQuality;

  return (
    <PageContainer className="@container">
      <CategoryHeader
        title="Sommeil & Mental"
        summary={sleepAlerts.length > 0 ? `${plural(sleepAlerts.length, "point")} à surveiller` : "Rien à signaler"}
        attention={questionnaireDue && `questionnaire du jour ${untilTime(questionnaireDue.dueAt)}`}
        actions={
          <>
            <PeriodTabs
              defaultValue="14d"
              options={[
                { value: "24h", label: "24 h" },
                { value: "7d", label: "7 jours" },
                { value: "14d", label: "14 jours" },
              ]}
            />
            <ButtonLink href="/questionnaire" trailingIcon={<ArrowRight aria-hidden />}>
              Répondre au questionnaire
            </ButtonLink>
          </>
        }
      />

      {sleepAlert && <SleepAlert alert={sleepAlert} actionHref={`#${NIGHTS_ANCHOR}`} />}

      <div className="grid gap-4 @2xl:grid-cols-2 @4xl:grid-cols-3">
        <MetricCard
          icon={<Moon aria-hidden />}
          label="Dernière nuit"
          value={lastNight?.durationMin != null ? formatDuration(lastNight.durationMin) : "—"}
          valueClassName={nightStatus.tone === "caution" ? "text-caution" : undefined}
          status={nightStatus}
          provenance={
            lastNight &&
            provenanceLine(
              lastNight.origin,
              shortSource(lastNight.source),
              lastNight.wakeAt && `réveil ${formatTime(lastNight.wakeAt)}`,
            )
          }
        />
        <MetricCard
          icon={<ClipboardList aria-hidden />}
          label="Qualité ressentie"
          value={quality ?? "—"}
          unit={quality != null ? "/ 5" : undefined}
          valueClassName={quality != null && quality <= 2 ? "text-caution" : undefined}
          status={
            quality != null
              ? { tone: quality <= 2 ? "caution" : "nominal", label: QUALITY_LABEL[quality] }
              : { tone: "missing", label: "Non renseignée" }
          }
          provenance={provenanceLine("manual", dayMoment(latest.sleepQualityAt))}
        />
        <WellbeingCard wellbeing={latest} />
      </div>

      <SleepChart
        id={NIGHTS_ANCHOR}
        nights={sleep.nights}
        forecast={forecast}
        referenceMin={referenceMin}
        personalLowMin={range.low}
      />

      <QuestionnaireList history={questionnaires.history} />

      <p className="flex items-center gap-2 text-caption text-fg-3">
        <Lock className="size-3.5 shrink-0" aria-hidden />
        Vos réponses ne sont visibles que par vous et l’équipe médicale.
      </p>
    </PageContainer>
  );
}
