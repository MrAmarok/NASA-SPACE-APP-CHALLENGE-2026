import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { formatDayMonth, formatDuration, formatDurationLong, formatShortDate } from "@/lib/format";
import type { ForecastPoint, SleepNight } from "@/lib/types";

/*
 * Nights as bars, grouped by calendar week (Monday → Sunday). Each week is its own block
 * with its own mean, so a month reads as 4–5 comparable weeks instead of a smoothed curve.
 * Every bar has the same width: a partial week at either end of the period is simply a
 * narrower block.
 */

const DAY_MS = 86_400_000;
const WEEKDAY_LETTERS = ["L", "M", "M", "J", "V", "S", "D"];
const WEEKDAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

export type WeekSlot =
  /** durationMin null = no night received for that day: drawn as an explicit absence, never as zero. */
  | { kind: "night"; date: string; durationMin: number | null }
  | { kind: "forecast"; date: string; value: number; lower: number; upper: number };

export type SleepWeek = {
  /** First day shown in the block (Monday, unless the period starts mid-week). */
  start: string;
  /** Last day shown in the block (Sunday, unless the data ends mid-week). */
  end: string;
  slots: WeekSlot[];
  /** Mean of the observed nights of the week, null when none was received. Forecasts never count. */
  meanMin: number | null;
  observed: number;
};

const dayKey = (iso: string) => new Date(iso).toISOString().slice(0, 10);
/** Monday-based weekday: 0 = lundi … 6 = dimanche. */
const weekday = (iso: string) => (new Date(iso).getUTCDay() + 6) % 7;

/**
 * Lays the nights (dated by the morning they end) and the forecast nights out on calendar
 * weeks. Days before the first night and after the last night or forecast are left out;
 * a day without any night inside the period becomes an explicit absence.
 */
export function groupNightsByWeek(nights: SleepNight[], forecast: ForecastPoint[] = []): SleepWeek[] {
  const byDay = new Map<string, WeekSlot>();
  for (const n of nights) byDay.set(dayKey(n.date), { kind: "night", date: n.date, durationMin: n.durationMin });
  for (const p of forecast) {
    const key = dayKey(p.at);
    if (!byDay.has(key)) byDay.set(key, { kind: "forecast", date: p.at, value: p.value, lower: p.lower, upper: p.upper });
  }
  if (byDay.size === 0) return [];

  const days = [...byDay.keys()].map((k) => Date.parse(`${k}T00:00:00Z`));
  const first = Math.min(...days);
  const last = Math.max(...days);

  const weeks: SleepWeek[] = [];
  let current: WeekSlot[] = [];
  const close = () => {
    if (!current.length) return;
    const values = current.flatMap((s) => (s.kind === "night" && s.durationMin != null ? [s.durationMin] : []));
    weeks.push({
      start: current[0].date,
      end: current[current.length - 1].date,
      slots: current,
      meanMin: values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null,
      observed: values.length,
    });
    current = [];
  };
  for (let day = first; day <= last; day += DAY_MS) {
    const iso = new Date(day).toISOString();
    if (weekday(iso) === 0) close();
    current.push(byDay.get(iso.slice(0, 10)) ?? { kind: "night", date: iso, durationMin: null });
  }
  close();
  return weeks;
}

/** "9–15 nov.", "26 oct.–1 nov." or "8 nov." */
export function weekRangeLabel(week: Pick<SleepWeek, "start" | "end">): string {
  if (dayKey(week.start) === dayKey(week.end)) return formatDayMonth(week.start);
  const s = new Date(week.start);
  const e = new Date(week.end);
  return s.getUTCMonth() === e.getUTCMonth()
    ? `${s.getUTCDate()}–${formatDayMonth(week.end)}`
    : `${formatDayMonth(week.start)}–${formatDayMonth(week.end)}`;
}

function slotTitle(slot: WeekSlot): string {
  const day = `${WEEKDAY_NAMES[weekday(slot.date)]} ${formatDayMonth(slot.date)}`;
  if (slot.kind === "forecast") {
    return `Prévision expérimentale, nuit finissant ${day} : ${formatDuration(slot.value)} (entre ${formatDuration(slot.lower)} et ${formatDuration(slot.upper)})`;
  }
  return slot.durationMin != null
    ? `Nuit finissant ${day} : ${formatDuration(slot.durationMin)}`
    : `Nuit finissant ${day} : aucune donnée reçue`;
}

/** Top of the plot: at least 8 h, rounded up to the next full hour. */
export function plotMax(weeks: SleepWeek[]): number {
  const values = weeks.flatMap((w) =>
    w.slots.flatMap((s) => (s.kind === "night" ? (s.durationMin != null ? [s.durationMin] : []) : s.kind === "forecast" ? [s.upper] : [])),
  );
  return Math.max(480, Math.ceil(Math.max(0, ...values) / 60) * 60);
}

/** Blocks grow with their number of days, so every bar keeps the same width. */
const blockStyle = (week: SleepWeek): CSSProperties => ({ flex: `${week.slots.length} 1 0%` });

export function SleepWeekBars({
  weeks,
  referenceMin,
  personalLowMin,
  height,
  compact = false,
  label,
  className,
}: {
  weeks: SleepWeek[];
  /** Personal habit, drawn as a dashed line across all weeks. */
  referenceMin: number;
  /** Nights (and weekly means) under this bound are amber. 0 = no personal range yet. */
  personalLowMin: number;
  /** Fixed plot height in px; omit to let the plot fill its container (dashboard widget). */
  height?: number;
  /** Dashboard widget: no weekday row, one "date · mean" line per week, fewer gridlines. */
  compact?: boolean;
  label: string;
  className?: string;
}) {
  const max = plotMax(weeks);
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;
  const short = (v: number) => v < personalLowMin;
  const step = compact ? 240 : 120;
  const gridHours = Array.from({ length: Math.floor(max / step) }, (_, i) => (i + 1) * step);
  const weekGap = compact ? "gap-2" : "gap-4";
  const dayGap = compact ? "gap-0.5" : "gap-1";
  const meanTone = (week: SleepWeek) =>
    week.meanMin == null ? "text-fg-3" : short(week.meanMin) ? "text-caution" : "text-fg-2";

  return (
    <figure aria-label={label} className={cn("flex min-h-0 flex-col", !height && "flex-1", className)}>
      <div className={cn("flex gap-2", height ? "shrink-0" : "min-h-10 flex-1")} style={height ? { height } : undefined}>
        {/* Hour axis */}
        <div aria-hidden className="relative w-6 shrink-0 text-mono-sm text-fg-3">
          {gridHours.map((m) => (
            <span key={m} className="absolute right-0 translate-y-1/2 leading-none" style={{ bottom: pct(m) }}>
              {m / 60}h
            </span>
          ))}
        </div>

        <div className={cn("relative flex min-w-0 flex-1 items-stretch", weekGap)}>
          {gridHours.map((m) => (
            <div
              key={m}
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t border-line-subtle"
              style={{ bottom: pct(m) }}
            />
          ))}

          {weeks.map((week) => (
            <div key={week.start} className={cn("relative flex min-w-0 items-end", dayGap)} style={blockStyle(week)}>
              {week.slots.map((slot) => {
                const title = slotTitle(slot);
                return (
                  <div key={slot.date} className="relative flex h-full min-w-0 flex-1 items-end" title={title}>
                    <span className="sr-only">{title}</span>
                    {slot.kind === "forecast" && (
                      <>
                        <div
                          aria-hidden
                          className="absolute inset-x-0 rounded-sm bg-violet/12"
                          style={{ bottom: pct(slot.lower), height: pct(slot.upper - slot.lower) }}
                        />
                        <div
                          aria-hidden
                          className="relative w-full rounded-t-sm border-[1.5px] border-dashed border-violet bg-violet/8"
                          style={{ height: pct(slot.value) }}
                        />
                      </>
                    )}
                    {slot.kind === "night" &&
                      (slot.durationMin == null ? (
                        <div aria-hidden className="h-1 w-full rounded-sm border border-dashed border-line-strong" />
                      ) : (
                        <div
                          aria-hidden
                          className={cn("relative w-full rounded-t-sm", short(slot.durationMin) ? "bg-caution" : "bg-line-strong")}
                          style={{ height: pct(slot.durationMin) }}
                        />
                      ))}
                  </div>
                );
              })}

              {/* Weekly mean: one short solid tick across the week, not a curve. */}
              {week.meanMin != null && (
                <div
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute -inset-x-0.5 h-0.5 rounded-full",
                    short(week.meanMin) ? "bg-caution" : "bg-fg",
                  )}
                  style={{ bottom: `calc(${pct(week.meanMin)} - 1px)` }}
                />
              )}
            </div>
          ))}

          {referenceMin > 0 && (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 border-t border-dashed border-fg-2/60"
              style={{ bottom: pct(referenceMin) }}
            />
          )}
        </div>
      </div>

      {/* Weekday letters, aligned on the bars. */}
      {!compact && (
        <div aria-hidden className={cn("mt-1.5 flex pl-8", weekGap)}>
          {weeks.map((week) => (
            <div key={week.start} className={cn("flex min-w-0", dayGap)} style={blockStyle(week)}>
              {week.slots.map((slot) => (
                <span
                  key={slot.date}
                  className={cn(
                    "min-w-0 flex-1 text-center text-mono-sm leading-4",
                    slot.kind === "forecast" ? "text-violet" : "text-fg-3",
                  )}
                >
                  {WEEKDAY_LETTERS[weekday(slot.date)]}
                </span>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Under each block: its dates and its mean. */}
      <div className={cn("flex shrink-0 pl-8", weekGap, compact ? "mt-1" : "mt-1.5")}>
        {weeks.map((week) => {
          const forecastOnly = week.meanMin == null && week.slots.some((s) => s.kind === "forecast");
          const mean = week.meanMin != null ? formatDuration(week.meanMin) : forecastOnly ? "prévision" : "—";
          return (
            <div
              key={week.start}
              className={cn(
                "flex min-w-0 border-t border-line-subtle pt-1 [container-type:inline-size]",
                compact ? "items-baseline gap-1.5" : "flex-col",
              )}
              style={blockStyle(week)}
            >
              <span aria-hidden className="truncate text-mono-sm text-fg-3 @max-[3.5rem]:hidden">
                {compact ? formatShortDate(week.start) : weekRangeLabel(week)}
              </span>
              <span aria-hidden className={cn("truncate text-caption", forecastOnly ? "text-violet" : meanTone(week))}>
                {!compact && week.meanMin != null && <span className="@max-[6rem]:hidden">moy. </span>}
                {mean}
              </span>
              <span className="sr-only">
                {`Semaine du ${weekRangeLabel(week)} : ${
                  week.meanMin != null
                    ? `moyenne ${formatDurationLong(week.meanMin)} sur ${week.observed} nuit${week.observed > 1 ? "s" : ""}`
                    : "aucune nuit observée"
                }`}
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
