import { PeriodStats, periodStats } from "./period-stats";
import { pointsForPeriod } from "@/lib/period";
import type { SeriesPoint } from "@/lib/types";
import type { ReactNode } from "react";
import { LineChart, Sparkline } from "@/components/charts/charts";
import { ProgressBar, SegmentScale } from "@/components/ui/progress";
import { originToLabel } from "@/components/ui/status";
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
import { formatDayMonth, formatDuration, formatDurationLong, formatNumber, formatTime, relativeTime } from "@/lib/format";
import type { DataOrigin, LatestValue, MetricKey, WidgetId } from "@/lib/types";
import { formatWhen } from "./format";
import { openRequests, progressLabel, requestLabel, requestTiming } from "./requests";
import { WidgetCard, WidgetContext, WidgetMore, WidgetValue } from "./widget-card";
import { WIDGET_META } from "./widget-meta";

/*
 * Bodies of the 13 catalog widgets, rendered on the server and handed to the client grid
 * as ReactNodes (the grid only decides which ones are on the board and where).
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

const provenance = (origin: DataOrigin) => originToLabel(origin).toLowerCase();
const latest = (vitals: LatestValue[], metric: MetricKey) => vitals.find((v) => v.metric === metric);

/** "Dans votre zone habituelle" / above / below — or an explicit absence. */
function ReferenceContext({ value, within }: { value: LatestValue | undefined; within: string }) {
  if (!value || value.value == null || value.quality === "missing") {
    return (
      <WidgetContext dot="missing" muted>
        Aucune mesure récente
      </WidgetContext>
    );
  }
  if (value.quality === "suspect") {
    return (
      <WidgetContext dot="caution" tone="caution">
        Mesure à confirmer
      </WidgetContext>
    );
  }
  if (value.position === "within") return <WidgetContext dot="nominal">{within}</WidgetContext>;
  if (value.position === "above" || value.position === "below") {
    return (
      <WidgetContext dot="caution" tone="caution">
        {value.position === "above" ? "Au-dessus" : "En dessous"} de votre zone habituelle
      </WidgetContext>
    );
  }
  return (
    <WidgetContext dot="neutral" muted>
      Mesurée {relativeTime(value.measuredAt)}
    </WidgetContext>
  );
}

function MiniTrend({ values, label, unit }: { values: number[] | undefined; label: string; unit: string }) {
  if (!values || values.length < 2) return null;
  return (
    <div className="w-[112px] shrink-0 @max-[20rem]:hidden">
      <Sparkline values={values} height={28} label={label} unit={unit} />
    </div>
  );
}

/* ---------- Vitals ---------- */

function VitalWidget({
  id,
  title,
  value,
  unit,
  history,
  within,
  points,
  period,
}: {
  id: WidgetId;
  title: string;
  value: LatestValue | undefined;
  unit: string;
  history: number[] | undefined;
  within: string;
  points: SeriesPoint[];
  period: string;
}) {
  return (
    <WidgetCard icon={WIDGET_META[id].icon} title={title} tag={value ? provenance(value.origin) : "aucune source"}>
      <div className="flex items-center justify-between gap-3">
        <WidgetValue value={value?.value ?? null} unit={unit} />
        <MiniTrend values={history} label={`${title}, dernières mesures`} unit={unit} />
      </div>
      <ReferenceContext value={value} within={within} />
      <PeriodStats points={points} unit={unit} changeUnit={unit === "%" ? "pts" : unit} period={period} />
    </WidgetCard>
  );
}

function BloodPressureWidget({ value }: { value: LatestValue | undefined }) {
  const c = value?.components;
  const reading = value?.value != null && c ? `${c.systolic}/${c.diastolic}` : null;
  return (
    <WidgetCard icon={WIDGET_META["blood-pressure"].icon} title="Tension artérielle" tag={value ? provenance(value.origin) : "aucune source"}>
      {/* A new measure is due: the last reading is shown dimmed, as in the design. */}
      <WidgetValue value={reading} unit="mmHg" tone={value?.nextExpectedAt ? "dim" : undefined} />
      {value?.nextExpectedAt ? (
        <WidgetContext icon={WIDGET_META["pending-requests"].icon} tone="caution">
          Nouvelle mesure à {formatTime(value.nextExpectedAt)}
        </WidgetContext>
      ) : value ? (
        <WidgetContext muted>Mesurée {formatWhen(value.measuredAt)}</WidgetContext>
      ) : (
        <WidgetContext dot="missing" muted>
          Aucune mesure récente
        </WidgetContext>
      )}
    </WidgetCard>
  );
}

function HeartRateTrendWidget({ series }: { series: DashboardWidgetData["heartRate7d"] }) {
  const ref = series.reference;
  const stats = periodStats(series.points);
  const note = series.annotations?.[0]?.label;
  return (
    <WidgetCard icon={WIDGET_META["hr-trend-7d"].icon} title={`Tendance cardiaque ${series.period === "24h" ? "24 h" : series.period === "30d" ? "30 j" : "7 j"}`} tag="simulée · montre">
      <WidgetValue value={series.summary.avg} unit="bpm en moyenne" />
      <WidgetContext dot="neutral" keepWhenEditing hideWhenShort>
        Entre {stats?.min ?? "—"} et {stats?.max ?? "—"} bpm
        {ref ? ` · zone habituelle ${ref.low}–${ref.high}` : ""}
      </WidgetContext>
      <LineChart
        points={series.points}
        domain={[50, 95]}
        height={96}
        band={ref ? [ref.low, ref.high] : undefined}
        label={`Fréquence cardiaque, période ${series.period}`}
          unit="bpm"
        className="shrink-0"
      />
      {note && <p className="truncate text-caption text-fg-3 [@container(max-height:300px)]:hidden">{note}</p>}
    </WidgetCard>
  );
}

/* ---------- Sleep & mind ---------- */

function SleepWidget({ sleep, period }: { sleep: DashboardWidgetData["sleep"]; period: string }) {
  const ref = sleep.stats.referenceMin;
  const week = sleep.nights;
  const last = week.at(-1);
  const lastMin = last?.durationMin ?? null;
  const below = lastMin != null && lastMin < ref;
  let streak = 0;
  for (let i = sleep.nights.length - 1; i >= 0; i--) {
    const d = sleep.nights[i].durationMin;
    if (d == null || d >= ref) break;
    streak++;
  }
  const averages = week.map((night, i) => {
    const values = week.slice(Math.max(0, i - 6), i + 1)
      .map((item) => item.durationMin)
      .filter((value): value is number => value != null);
    return { value: night.durationMin == null || !values.length
      ? null : values.reduce((sum, value) => sum + value, 0) / values.length };
  });
  const levels = [ref, ...averages.flatMap((point) => point.value == null ? [] : [point.value])];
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
      <PeriodStats points={week.map((night) => ({ value: night.durationMin }))} unit="min" period={period} duration />
      <div className="flex min-h-0 flex-1 flex-col gap-2">
        <span className="text-caption text-fg-3">Moyenne mobile sur 7 nuits</span>
        <LineChart
          points={averages}
          domain={[Math.max(0, Math.min(...levels) - 30), Math.max(...levels) + 30]}
          reference={ref}
          duration
          height={120}
          label={`Moyenne mobile sur 7 nuits, période de ${week.length} nuits. Les premiers points utilisent les nuits disponibles.`}
          className="min-h-0 flex-1 h-auto!"
        />
        <div aria-hidden className="flex justify-between text-mono-sm text-fg-3">
          <span>{week[0] ? formatDayMonth(week[0].date) : ""}</span>
          <span>{last ? formatDayMonth(last.date) : ""}</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 text-caption [@container(max-height:300px)]:hidden">
        <span className="flex min-w-0 items-center gap-1.5 text-fg-3">
          <span aria-hidden className="w-3 shrink-0 border-t border-dashed border-fg-3" />
          <span className="truncate">votre habitude : {formatDurationLong(ref)}</span>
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

function HabitatWidget({
  env,
  radiation,
}: {
  env: DashboardWidgetData["environment"];
  radiation: DashboardWidgetData["radiation"]["status"];
}) {
  const reading = (m: MetricKey) => env.latest.find((r) => r.metric === m);
  const co2 = reading("co2");
  const temp = reading("cabin_temperature");
  const hum = reading("humidity");
  const ok = env.latest.length > 0 && env.latest.every((r) => r.quality === "valid");
  const fmt = (v: number | null | undefined, digits = 1) => (v == null ? "—" : formatNumber(v, digits));
  const weak = radiation.dosimeter.status !== "ok";
  return (
    <WidgetCard icon={WIDGET_META.habitat.icon} title="Habitacle" tag={co2 ? provenance(co2.origin) : "aucune source"}>
      <div className="flex items-center gap-2">
        <span aria-hidden className={cn("size-2 shrink-0 rounded-full", ok ? "bg-nominal" : "bg-caution")} />
        <span className="truncate text-h1 text-fg">{ok ? "Tout va bien" : "Données incomplètes"}</span>
      </div>
      <WidgetContext muted>
        CO₂ {fmt(co2?.value)} mmHg · {fmt(temp?.value)} °C · {fmt(hum?.value, 0)} %
      </WidgetContext>
      {weak && (
        <WidgetContext dot="caution" tone="caution">
          Dosimètre personnel : {radiation.dosimeter.status === "offline" ? "hors ligne" : "signal faible"}
        </WidgetContext>
      )}
    </WidgetCard>
  );
}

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

function PendingRequestsWidget({ requests }: { requests: DashboardWidgetData["requests"] }) {
  const open = openRequests(requests);
  return (
    <WidgetCard icon={WIDGET_META["pending-requests"].icon} title="Mesures à saisir" tag="selon vos rappels">
      {open.length === 0 ? (
        <WidgetContext dot="nominal">Rien à saisir pour le moment</WidgetContext>
      ) : (
        <ul className="flex min-h-0 flex-col gap-1">
          {open.map((r) => {
            const t = requestTiming(r);
            return (
              <li key={r.id} className="flex items-center justify-between gap-3">
                <span className="flex min-w-0 items-center gap-2">
                  <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", t.late ? "bg-caution" : "bg-fg-3")} />
                  <span className="truncate text-body-sm text-fg">
                    {requestLabel(r)}
                    {r.progress ? ` · ${progressLabel(r.progress)}` : ""}
                  </span>
                </span>
                <span className={cn("shrink-0 text-mono-sm", t.late ? "text-caution" : "text-fg-3")}>{t.text}</span>
              </li>
            );
          })}
        </ul>
      )}
    </WidgetCard>
  );
}

/** All catalog widgets, keyed by id. Only the visible ones end up on the board. */
export function renderWidgets(d: DashboardWidgetData): Record<WidgetId, ReactNode> {
  const hr = latest(d.vitals, "heart_rate");
  const period = d.period === "24h" ? "24 h" : d.period === "7d" ? "7 jours" : "30 jours";
  return {
    "heart-rate": (
      <VitalWidget
        id="heart-rate"
        title="Fréquence cardiaque"
        value={hr}
        unit="bpm"
        history={d.history.heart_rate}
        points={d.series.heart_rate ?? []}
        period={period}
        within="Dans votre zone habituelle"
      />
    ),
    spo2: (
      <VitalWidget
        id="spo2"
        title="Oxygène dans le sang"
        value={latest(d.vitals, "spo2")}
        unit="%"
        history={d.history.spo2}
        points={d.series.spo2 ?? []}
        period={period}
        within="Normal pour vous"
      />
    ),
    "blood-pressure": <BloodPressureWidget value={latest(d.vitals, "blood_pressure")} />,
    respiration: (
      <VitalWidget
        id="respiration"
        title="Respiration"
        value={latest(d.vitals, "respiratory_rate")}
        unit="/min"
        history={d.history.respiratory_rate}
        points={d.series.respiratory_rate ?? []}
        period={period}
        within="Dans votre zone habituelle"
      />
    ),
    "hr-trend-7d": <HeartRateTrendWidget series={d.heartRate7d} />,
    sleep: <SleepWidget sleep={d.sleep} period={period} />,
    mood: <MoodWidget q={d.questionnaires} />,
    "forecast-sleep": <SleepForecastWidget forecast={d.forecast} nights={d.sleep.nights} />,
    activity: <ExerciseWidget stats={d.activity.stats} days={d.activity.days} period={period} />,
    hydration: <HydrationWidget day={d.hydration} />,
    habitat: <HabitatWidget env={d.environment} radiation={d.radiation.status} />,
    radiation: <RadiationWidget status={d.radiation.status} points={pointsForPeriod(d.radiation.cumulative, d.period)} period={period} />,
    "pending-requests": <PendingRequestsWidget requests={d.requests} />,
  };
}
