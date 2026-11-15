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
import { fillPeriod, indexX, niceScale, thinTicks, timeTicks } from "@/lib/chart-scale";
import { cn } from "@/lib/cn";
import { clockNow, formatDayMonth, formatDuration, formatDurationLong, formatNumber, formatTime } from "@/lib/format";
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
  const span = series.period === "24h" ? "24-hour" : series.period === "30d" ? "30-day" : "7-day";
  // The whole period (days without readings stay empty), round ticks, dates under the axis.
  const { points } = fillPeriod(series.points, { period: series.period, bucket: series.bucket, now: clockNow() });
  const values = points.flatMap((point) => (point.value != null && Number.isFinite(point.value) ? [point.value] : []));
  const levels = [...values, ...(ref ? [ref.low, ref.high] : [])];
  const { domain, ticks } = levels.length
    ? niceScale(Math.min(...levels), Math.max(...levels), { minStep: 1, intervals: 2 })
    : { domain: [0, 100] as [number, number], ticks: [0, 50, 100] };
  // A small plot: 3 evenly spaced labels at most (every other tick, or just both ends).
  const shown = ticks.length <= 3 ? ticks : ticks.length % 2 ? ticks.filter((_, i) => i % 2 === 0) : [ticks[0], ticks[ticks.length - 1]];
  const top = (v: number) => `${((domain[1] - v) / (domain[1] - domain[0] || 1)) * 100}%`;
  const dates = thinTicks(timeTicks(points, series.period), points.length, 20);
  return (
    <WidgetCard icon={WIDGET_META["hr-trend-7d"].icon} title={`${span} heart rate trend`} tag="simulated · watch">
      <WidgetValue value={series.summary.avg} unit="bpm on average" />
      <WidgetContext dot="neutral" keepWhenEditing hideWhenShort>
        Between {stats?.min ?? "—"} and {stats?.max ?? "—"} bpm
        {ref ? ` · usual range ${ref.low}–${ref.high}` : ""}
      </WidgetContext>
      <figure aria-label={`Heart rate, ${span} period`} className="flex min-h-0 flex-1 flex-col">
        <div className="relative min-h-8 flex-1">
          {shown.map((v, k) => (
            <div key={v} aria-hidden>
              <span
                className={cn("absolute right-0 left-14 h-px", k === 0 ? "bg-line-strong" : "bg-line-subtle")}
                style={{ top: top(v) }}
              />
              {/* Top and bottom labels stay inside the plot. */}
              <span
                className={cn(
                  "absolute left-0 w-14 pr-2 text-right text-mono-sm leading-none whitespace-nowrap text-fg-3",
                  k === 0 ? "-translate-y-full" : k === shown.length - 1 ? "translate-y-0" : "-translate-y-1/2",
                )}
                style={{ top: top(v) }}
              >
                {v}
                {k === shown.length - 1 ? " bpm" : ""}
              </span>
            </div>
          ))}
          <div className="absolute inset-y-0 right-0 left-14">
            <LineChart
              showYAxis={false}
              points={points}
              domain={domain}
              height={96}
              band={ref ? [ref.low, ref.high] : undefined}
              connectGaps
              className="h-full!"
            />
          </div>
        </div>
        <div aria-hidden className="relative mt-1 ml-14 h-4 shrink-0 text-mono-sm text-fg-3">
          {dates.map((t) => {
            const pct = indexX(t.index, points.length);
            return (
              <span
                key={t.at}
                className={cn(
                  "absolute top-0 leading-4 whitespace-nowrap",
                  pct < 8 ? "translate-x-0" : pct > 92 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${pct}%` }}
              >
                {t.kind === "hour" ? formatTime(t.at) : formatDayMonth(t.at)}
              </span>
            );
          })}
        </div>
      </figure>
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
      title="Sleep"
      tag={last ? `${provenance(last.origin)} · watch` : "no source"}
    >
      <WidgetValue value={lastMin != null ? formatDuration(lastMin) : null} unit="last night" tone={below ? "caution" : undefined} />
      {lastMin == null ? (
        <WidgetContext dot="missing" muted keepWhenEditing>
          No reading for last night
        </WidgetContext>
      ) : below ? (
        <WidgetContext tone="caution" keepWhenEditing>
          {formatDurationLong(ref - lastMin)} less than usual
          {streak > 1 ? `, ${streak} nights in a row` : ""}
        </WidgetContext>
      ) : (
        <WidgetContext dot="nominal" keepWhenEditing>
          Within your usual duration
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
        label={`Sleep duration night by night over the last ${sleep.nights.length} nights, last night ${lastMin != null ? formatDuration(lastMin) : "not received"}, usual ${formatDurationLong(ref)}`}
      />
      <div className="flex items-center justify-between gap-3 text-caption [@container(max-height:300px)]:hidden">
        <span className="flex min-w-0 items-center gap-3 text-fg-3">
          <span className="flex min-w-0 items-center gap-1.5">
            <span aria-hidden className="w-3 shrink-0 border-t border-dashed border-fg-3" />
            <span className="truncate">usual {formatDurationLong(ref)}</span>
          </span>
          {low > 0 && (
            <span className="flex min-w-0 items-center gap-1.5">
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-caution" />
              <span className="truncate">shorter night</span>
            </span>
          )}
        </span>
        <WidgetMore>See details →</WidgetMore>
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
      <SegmentScale value={value ?? null} tone={high ? "caution" : "info"} label={`${label}: ${value ?? "not answered"} out of 5`} />
    </div>
  );
}

function MoodWidget({ q }: { q: DashboardWidgetData["questionnaires"] }) {
  const { fatigue, mood, declaredAt } = q.latest;
  return (
    <WidgetCard icon={WIDGET_META.mood.icon} title="Fatigue & mood" tag="self-reported">
      <ScaleRow label="Fatigue" value={fatigue} high={fatigue >= 4} />
      <ScaleRow label="Mood" value={mood} high={mood <= 2} />
      <WidgetContext muted>Answered {formatWhen(declaredAt)}</WidgetContext>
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
    <WidgetCard icon={WIDGET_META["forecast-sleep"].icon} title="Sleep forecast" tag="experimental" forecast>
      <div className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1">
          <WidgetValue value={end ? `≈${formatDuration(end.value)}` : null} />
          <p className="truncate text-caption text-fg-3">
            in {forecast.horizon} nights{spread != null ? ` · ± ${spread} min` : ""} · based on {forecast.trainingWindow}
          </p>
        </div>
        <div className="w-[220px] shrink-0 @max-[28rem]:hidden">
          <LineChart
            points={nights.slice(-4).map((n) => ({ value: n.durationMin }))}
            forecast={forecast.points}
            duration
            domain={[200, 460]}
            height={64}
            label={`Sleep duration: last ${Math.min(4, nights.length)} nights, then the experimental forecast with its uncertainty margin`}
          />
        </div>
      </div>
      <WidgetContext muted keepWhenEditing>
        Does not replace a real observation.
      </WidgetContext>
    </WidgetCard>
  );
}

/* ---------- Activity & recovery ---------- */

function ExerciseWidget({ stats, days, period }: { stats: DashboardWidgetData["activity"]["stats"]; days: DashboardWidgetData["activity"]["days"]; period: string }) {
  const left = Math.max(0, stats.goalMin - stats.todayMin);
  return (
    <WidgetCard icon={WIDGET_META.activity.icon} title="Exercise" tag="calculated">
      <WidgetValue value={stats.todayMin} unit={`/ ${stats.goalMin} min`} />
      <PeriodStats points={days.map((day) => ({ value: day.minutes }))} unit="min" period={period} />
      <ProgressBar value={stats.todayMin} max={stats.goalMin} label="Today’s exercise" />
      <WidgetContext>{left > 0 ? `${left} min left today` : "Daily goal reached"}</WidgetContext>
    </WidgetCard>
  );
}

function HydrationWidget({ day }: { day: DashboardWidgetData["hydration"] }) {
  return (
    <WidgetCard icon={WIDGET_META.hydration.icon} title="Hydration" tag="self-reported">
      <WidgetValue value={formatNumber(day.totalMl / 1000)} unit={`/ ${formatNumber(day.goalMl / 1000)} L`} />
      <ProgressBar value={day.totalMl} max={day.goalMl} label="Today’s hydration" />
      <WidgetContext>
        {day.nextRequestAt
          ? `Next reminder at ${formatTime(day.nextRequestAt)}`
          : `${day.entries.length} drink${day.entries.length === 1 ? "" : "s"} today`}
      </WidgetContext>
    </WidgetCard>
  );
}

/* ---------- Environment ---------- */

function RadiationWidget({ status, points, period }: { status: DashboardWidgetData["radiation"]["status"]; points: SeriesPoint[]; period: string }) {
  const weak = status.dosimeter.status !== "ok";
  return (
    <WidgetCard icon={WIDGET_META.radiation.icon} title="Radiation" tag="simulated">
      <WidgetValue value={formatNumber(status.cumulativeDoseMGy)} unit="mGy cumulative" />
      <PeriodStats points={points} unit="mGy" period={period} />
      {weak ? (
        <WidgetContext dot="caution" tone="caution">
          Dosimeter: {status.dosimeter.status === "offline" ? "offline" : "weak signal"}
        </WidgetContext>
      ) : (
        <WidgetContext dot="neutral">≈ {formatNumber(status.dailyAvgMGy, 2)} mGy per day</WidgetContext>
      )}
    </WidgetCard>
  );
}

/* ---------- Follow-up ---------- */

/** All catalog widgets, keyed by id. Only the visible ones end up on the board. */
export function renderWidgets(d: DashboardWidgetData): Record<WidgetId, ReactNode> {
  const hr = latest(d.vitals, "heart_rate");
  const now = clockNow();
  const period = d.period === "24h" ? "24 h" : d.period === "7d" ? "7 days" : "30 days";
  return {
    "heart-rate": (
      <VitalWidget
        id="heart-rate"
        metric="heart_rate"
        title="Heart rate"
        value={hr}
        unit="bpm"
        history={d.history.heart_rate}
        points={d.series.heart_rate ?? []}
        period={period}
        within="Within your usual range"
        now={now}
      />
    ),
    spo2: (
      <VitalWidget
        id="spo2"
        metric="spo2"
        title="Blood oxygen"
        value={latest(d.vitals, "spo2")}
        unit="%"
        history={d.history.spo2}
        points={d.series.spo2 ?? []}
        period={period}
        within="Normal for you"
        now={now}
      />
    ),
    "blood-pressure": <LiveBloodPressureWidget initial={latest(d.vitals, "blood_pressure")} serverNow={now} />,
    respiration: (
      <VitalWidget
        id="respiration"
        metric="respiratory_rate"
        title="Breathing rate"
        value={latest(d.vitals, "respiratory_rate")}
        unit="/min"
        history={d.history.respiratory_rate}
        points={d.series.respiratory_rate ?? []}
        period={period}
        within="Within your usual range"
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
