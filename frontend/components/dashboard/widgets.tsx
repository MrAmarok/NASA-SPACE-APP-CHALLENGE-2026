import { PeriodStats, periodStats } from "./period-stats";
import { periodDays, pointsForPeriod } from "@/lib/period";
import type { SeriesPoint } from "@/lib/types";
import type { ReactNode } from "react";
import { LineChart } from "@/components/charts/charts";
import { ProgressBar, SegmentScale } from "@/components/ui/progress";
import type {
  getActivity,
  getEnvironment,
  getHeartRateSeries,
  getHydration,
  getLatestVitals,
  getMyRequests,
  getQuestionnaires,
  getRadiation,
  getSleep,
  getSleepForecast,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { clockNow, formatDuration, formatDurationLong, formatNumber, formatTime } from "@/lib/format";
import type { LatestValue, MetricKey, WidgetId } from "@/lib/types";
import { formatWhen, provenance } from "./format";
import { LiveHabitatWidget } from "./live-habitat";
import { LivePendingRequestsWidget } from "./live-requests";
import { LiveBloodPressureWidget, LiveVitalWidget } from "./live-vitals";
import { WidgetCard, WidgetContext, WidgetMore, WidgetValue } from "./widget-card";
import { WIDGET_META } from "./widget-meta";
import { SleepTrend } from "@/components/sleep/sleep-trend";

/*
 * Bodies of the 13 catalog widgets, rendered on the server and handed to the client grid
 * as ReactNodes (the grid only decides which ones are on the board and where).
 * Vitals, blood pressure, habitat and pending requests are client leaves (`live-*.tsx`)
 * that start from these request-time values and follow the live store (WebSocket).
 */

type Data<F extends (...args: never[]) => unknown> = Awaited<ReturnType<F>>;

export type DashboardWidgetData = {
  period: "24h" | "7d" | "30d";
  series: Partial<Record<MetricKey, SeriesPoint[]>>;
  vitals: Data<typeof getLatestVitals>;
  heartRate7d: Data<typeof getHeartRateSeries>;
  /** Short history for the sparklines (last readings, oldest first). */
  history: Partial<Record<MetricKey, number[]>>;
  sleep: Data<typeof getSleep>;
  forecast: Data<typeof getSleepForecast>;
  questionnaires: Data<typeof getQuestionnaires>;
  activity: Data<typeof getActivity>;
  hydration: Data<typeof getHydration>;
  environment: Data<typeof getEnvironment>;
  radiation: Data<typeof getRadiation>;
  requests: Data<typeof getMyRequests>;
};

const latest = (vitals: LatestValue[], metric: MetricKey) => vitals.find((v) => v.metric === metric);

/* ---------- Vitals ---------- */

function VitalWidget({
  id,
  metric,
  title,
  value,
  unit,
  history,
  within,
  points,
  period,
  now,
}: {
  id: WidgetId;
  metric: MetricKey;
  title: string;
  value: LatestValue | undefined;
  unit: string;
  history: number[] | undefined;
  within: string;
  points: SeriesPoint[];
  period: string;
  now: string;
}) {
  return (
    <LiveVitalWidget
      id={id}
      metric={metric}
      title={title}
      initial={value}
      unit={unit}
      history={history}
      within={within}
      serverNow={now}
      stats={<PeriodStats points={points} unit={unit} changeUnit={unit === "%" ? "pts" : unit} period={period} />}
    />
  );
}

function HeartRateTrendWidget({ series }: { series: DashboardWidgetData["heartRate7d"] }) {
  const ref = series.reference;
  const stats = periodStats(series.points);
  const note = series.annotations?.[0]?.label;
  const levels = [
    ...series.points.flatMap((point) => point.value != null && Number.isFinite(point.value) ? [point.value] : []),
    ...(ref ? [ref.low, ref.high] : []),
  ];
  const domain: [number, number] = levels.length
    ? [Math.max(0, Math.floor((Math.min(...levels) - 2) / 5) * 5), Math.ceil((Math.max(...levels) + 2) / 5) * 5]
    : [0, 100];
  return (
    <WidgetCard icon={WIDGET_META["hr-trend-7d"].icon} title={`Tendance cardiaque ${series.period === "24h" ? "24 h" : series.period === "30d" ? "30 j" : "7 j"}`} tag="simulée · montre">
      <WidgetValue value={series.summary.avg} unit="bpm en moyenne" />
      <WidgetContext dot="neutral" keepWhenEditing hideWhenShort>
        Entre {stats?.min ?? "—"} et {stats?.max ?? "—"} bpm
        {ref ? ` · zone habituelle ${ref.low}–${ref.high}` : ""}
      </WidgetContext>
      <LineChart
        points={series.points}
        domain={domain}
        height={96}
        band={ref ? [ref.low, ref.high] : undefined}
        label={`Fréquence cardiaque, période ${series.period}`}
        unit="bpm"
        className="min-h-0 flex-1 h-auto!"
      />
      {note && <p className="truncate text-caption text-fg-3 [@container(max-height:300px)]:hidden">{note}</p>}
    </WidgetCard>
  );
}

/* ---------- Sleep & mind ---------- */

function SleepWidget({ sleep, period, days }: { sleep: DashboardWidgetData["sleep"]; period: string; days: number }) {
  const ref = sleep.stats.referenceMin;
  const low = sleep.reference?.low ?? 0;
  // The chart always shows at least the current week; the statistics cover the selected period only.
  const inPeriod = sleep.nights.slice(-days);
  const last = sleep.nights.at(-1);
  const lastMin = last?.durationMin ?? null;
  const below = lastMin != null && lastMin < ref;
  let streak = 0;
  for (let i = sleep.nights.length - 1; i >= 0; i--) {
    const d = sleep.nights[i].durationMin;
    if (d == null || d >= ref) break;
    streak++;
  }
  return (
    <WidgetCard
      icon={WIDGET_META.sleep.icon}
      title="Sommeil"
      tag={last ? `${provenance(last.origin)} · montre` : "aucune source"}
    >
      <WidgetValue value={lastMin != null ? formatDuration(lastMin) : null} unit="la nuit dernière" tone={below ? "caution" : undefined} />
      {lastMin == null ? (
        <WidgetContext dot="missing" muted keepWhenEditing>
          Pas de mesure pour la nuit dernière
        </WidgetContext>
      ) : below ? (
        <WidgetContext tone="caution" keepWhenEditing>
          {formatDurationLong(ref - lastMin)} de moins que d’habitude
          {streak > 1 ? `, ${streak} nuits de suite` : ""}
        </WidgetContext>
      ) : (
        <WidgetContext dot="nominal" keepWhenEditing>
          Dans votre durée habituelle
        </WidgetContext>
      )}
      <PeriodStats
        points={inPeriod.map((night) => ({ value: night.durationMin }))}
        unit="min"
        period={period}
        duration
      />
      <SleepTrend
        nights={sleep.nights}
        referenceMin={ref}
        personalLowMin={low}
        label={`Durée de sommeil nuit par nuit sur les ${sleep.nights.length} dernières nuits, dernière nuit ${lastMin != null ? formatDuration(lastMin) : "non reçue"}, habitude ${formatDurationLong(ref)}`}
      />
      <div className="flex items-center justify-between gap-3 text-caption [@container(max-height:300px)]:hidden">
        <span className="flex min-w-0 items-center gap-3 text-fg-3">
          <span className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className="w-3 shrink-0 border-t border-dashed border-fg-3" />
            <span className="truncate">habitude {formatDurationLong(ref)}</span>
          </span>
          {low > 0 && (
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-caution" />
              <span className="truncate">nuit plus courte</span>
            </span>
          )}
        </span>
        <WidgetMore>Voir le détail →</WidgetMore>
      </div>
    </WidgetCard>
  );
}

function ScaleRow({ label, value, high }: { label: string; value: number | null | undefined; high: boolean }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between text-caption">
        <span className="text-fg-2">{label}</span>
        <span className={cn("text-mono-sm", value == null ? "text-fg-3" : "text-fg")}>{value ?? "—"} / 5</span>
      </div>
      <SegmentScale value={value ?? null} tone={high ? "caution" : "info"} label={`${label} : ${value ?? "non renseigné"} sur 5`} />
    </div>
  );
}

function MoodWidget({ q }: { q: DashboardWidgetData["questionnaires"] }) {
  const { fatigue, mood, declaredAt } = q.latest;
  return (
    <WidgetCard icon={WIDGET_META.mood.icon} title="Fatigue et humeur" tag="déclarée">
      <ScaleRow label="Fatigue" value={fatigue} high={fatigue >= 4} />
      <ScaleRow label="Humeur" value={mood} high={mood <= 2} />
      <WidgetContext muted>Répondu {formatWhen(declaredAt)}</WidgetContext>
    </WidgetCard>
  );
}

function SleepForecastWidget({
  forecast,
  nights,
}: {
  forecast: DashboardWidgetData["forecast"];
  nights: DashboardWidgetData["sleep"]["nights"];
}) {
  const end = forecast.points.at(-1);
  const spread = end ? Math.round((end.upper - end.lower) / 2) : null;
  return (
    <WidgetCard icon={WIDGET_META["forecast-sleep"].icon} title="Prévision du sommeil" tag="expérimentale" forecast>
      <div className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <WidgetValue value={end ? `≈${formatDuration(end.value)}` : null} />
          <p className="truncate text-caption text-fg-3">
            d’ici {forecast.horizon} nuits{spread != null ? ` · ± ${spread} min` : ""} · basé sur {forecast.trainingWindow}
          </p>
        </div>
        <div className="w-[220px] shrink-0 @max-[28rem]:hidden">
          <LineChart
            points={nights.slice(-4).map((n) => ({ value: n.durationMin }))}
            forecast={forecast.points}
            duration
            domain={[200, 460]}
            height={64}
            label={`Durée de sommeil : ${Math.min(4, nights.length)} dernières nuits puis prévision expérimentale avec sa marge d’incertitude`}
          />
        </div>
      </div>
      <WidgetContext muted keepWhenEditing>
        Ne remplace pas une observation réelle.
      </WidgetContext>
    </WidgetCard>
  );
}

/* ---------- Activity & recovery ---------- */

function ExerciseWidget({ stats, days, period }: { stats: DashboardWidgetData["activity"]["stats"]; days: DashboardWidgetData["activity"]["days"]; period: string }) {
  const left = Math.max(0, stats.goalMin - stats.todayMin);
  return (
    <WidgetCard icon={WIDGET_META.activity.icon} title="Exercice" tag="calculée">
      <WidgetValue value={stats.todayMin} unit={`/ ${stats.goalMin} min`} />
      <PeriodStats points={days.map((day) => ({ value: day.minutes }))} unit="min" period={period} />
      <ProgressBar value={stats.todayMin} max={stats.goalMin} label="Exercice du jour" />
      <WidgetContext>{left > 0 ? `Il vous reste ${left} min aujourd’hui` : "Objectif du jour atteint"}</WidgetContext>
    </WidgetCard>
  );
}

function HydrationWidget({ day }: { day: DashboardWidgetData["hydration"] }) {
  return (
    <WidgetCard icon={WIDGET_META.hydration.icon} title="Hydratation" tag="déclarée">
      <WidgetValue value={formatNumber(day.totalMl / 1000)} unit={`/ ${formatNumber(day.goalMl / 1000)} L`} />
      <ProgressBar value={day.totalMl} max={day.goalMl} label="Hydratation du jour" />
      <WidgetContext>
        {day.nextRequestAt
          ? `Prochain rappel à ${formatTime(day.nextRequestAt)}`
          : `${day.entries.length} prise${day.entries.length > 1 ? "s" : ""} aujourd’hui`}
      </WidgetContext>
    </WidgetCard>
  );
}

/* ---------- Environment ---------- */

function RadiationWidget({ status, points, period }: { status: DashboardWidgetData["radiation"]["status"]; points: SeriesPoint[]; period: string }) {
  const weak = status.dosimeter.status !== "ok";
  return (
    <WidgetCard icon={WIDGET_META.radiation.icon} title="Radiation" tag="simulée">
      <WidgetValue value={formatNumber(status.cumulativeDoseMGy)} unit="mGy cumulés" />
      <PeriodStats points={points} unit="mGy" period={period} />
      {weak ? (
        <WidgetContext dot="caution" tone="caution">
          Dosimètre : {status.dosimeter.status === "offline" ? "hors ligne" : "signal faible"}
        </WidgetContext>
      ) : (
        <WidgetContext dot="neutral">≈ {formatNumber(status.dailyAvgMGy, 2)} mGy par jour</WidgetContext>
      )}
    </WidgetCard>
  );
}

/* ---------- Suivi ---------- */

/** All catalog widgets, keyed by id. Only the visible ones end up on the board. */
export function renderWidgets(d: DashboardWidgetData): Record<WidgetId, ReactNode> {
  const hr = latest(d.vitals, "heart_rate");
  const now = clockNow();
  const period = d.period === "24h" ? "24 h" : d.period === "7d" ? "7 jours" : "30 jours";
  return {
    "heart-rate": (
      <VitalWidget
        id="heart-rate"
        metric="heart_rate"
        title="Fréquence cardiaque"
        value={hr}
        unit="bpm"
        history={d.history.heart_rate}
        points={d.series.heart_rate ?? []}
        period={period}
        within="Dans votre zone habituelle"
        now={now}
      />
    ),
    spo2: (
      <VitalWidget
        id="spo2"
        metric="spo2"
        title="Oxygène dans le sang"
        value={latest(d.vitals, "spo2")}
        unit="%"
        history={d.history.spo2}
        points={d.series.spo2 ?? []}
        period={period}
        within="Normal pour vous"
        now={now}
      />
    ),
    "blood-pressure": <LiveBloodPressureWidget initial={latest(d.vitals, "blood_pressure")} serverNow={now} />,
    respiration: (
      <VitalWidget
        id="respiration"
        metric="respiratory_rate"
        title="Respiration"
        value={latest(d.vitals, "respiratory_rate")}
        unit="/min"
        history={d.history.respiratory_rate}
        points={d.series.respiratory_rate ?? []}
        period={period}
        within="Dans votre zone habituelle"
        now={now}
      />
    ),
    "hr-trend-7d": <HeartRateTrendWidget series={d.heartRate7d} />,
    sleep: <SleepWidget sleep={d.sleep} period={period} days={periodDays(d.period)} />,
    mood: <MoodWidget q={d.questionnaires} />,
    "forecast-sleep": <SleepForecastWidget forecast={d.forecast} nights={d.sleep.nights} />,
    activity: <ExerciseWidget stats={d.activity.stats} days={d.activity.days} period={period} />,
    hydration: <HydrationWidget day={d.hydration} />,
    habitat: <LiveHabitatWidget readings={d.environment.latest} dosimeter={d.radiation.status.dosimeter.status} />,
    radiation: <RadiationWidget status={d.radiation.status} points={pointsForPeriod(d.radiation.cumulative, d.period)} period={period} />,
    "pending-requests": <LivePendingRequestsWidget requests={d.requests} serverNow={now} />,
  };
}
