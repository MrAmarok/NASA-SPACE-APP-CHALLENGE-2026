import { cn } from "@/lib/cn";
import { formatDayMonth, formatDuration, formatShortDate } from "@/lib/format";
import type { SleepNight } from "@/lib/types";

/*
 * Compact night-by-night line for the dashboard "Sommeil" widget, in the style of the
 * vitals sparklines (thin cyan line, round end point), made readable for 7 to 30 nights:
 * hour scale on the left, one small dot per night (amber when shorter than the personal
 * range), the personal habit as a dashed line, Monday dates under the axis and the last
 * night's value as a tag on the right. Raw values only, never a moving average.
 */

/** Plot domain in minutes: every night and the habit, plus a margin, rounded to full hours. */
export function sleepTrendDomain(values: number[], referenceMin: number): [number, number] {
  const levels = referenceMin > 0 ? [...values, referenceMin] : values;
  if (!levels.length) return [0, 480];
  const lo = Math.max(0, Math.floor((Math.min(...levels) - 45) / 60) * 60);
  const hi = Math.ceil((Math.max(...levels) + 45) / 60) * 60;
  return [lo, Math.max(hi, lo + 120)];
}

/** Hour gridlines strictly above the bottom of the plot: every hour, or every 2 h beyond a 4 h range. */
export function sleepTrendTicks([lo, hi]: [number, number]): number[] {
  const step = hi - lo > 240 ? 120 : 60;
  const ticks: number[] = [];
  for (let m = Math.floor(lo / step) * step + step; m <= hi; m += step) ticks.push(m);
  return ticks;
}

export function SleepTrend({
  nights,
  referenceMin,
  personalLowMin,
  label,
  className,
}: {
  nights: SleepNight[];
  /** Personal habit (dashed line). */
  referenceMin: number;
  /** Nights under this bound get an amber dot. 0 = no personal range yet. */
  personalLowMin: number;
  label: string;
  className?: string;
}) {
  const values = nights.map((n) => n.durationMin);
  const known = values.filter((v): v is number => v != null);
  const [lo, hi] = sleepTrendDomain(known, referenceMin);
  const ticks = sleepTrendTicks([lo, hi]);
  const n = nights.length;
  const x = (i: number) => (n === 1 ? 50 : (i / (n - 1)) * 100);
  const y = (v: number) => ((hi - v) / (hi - lo || 1)) * 100;
  const short = (v: number) => v < personalLowMin;

  // Line segments, broken on missing nights.
  let path = "";
  let open = false;
  values.forEach((v, i) => {
    if (v == null) {
      open = false;
      return;
    }
    path += `${open ? "L" : "M"}${x(i).toFixed(2)} ${y(v).toFixed(2)} `;
    open = true;
  });

  const lastIndex = values.findLastIndex((v) => v != null);
  const last = lastIndex >= 0 ? values[lastIndex]! : null;
  const mondays = nights.flatMap((night, i) => (new Date(night.date).getUTCDay() === 1 ? [{ i, date: night.date }] : []));

  return (
    <figure aria-label={label} className={cn("flex min-h-0 flex-1 flex-col gap-1", className)}>
      <div className="relative min-h-16 flex-1">
        {/* Hour scale */}
        <div aria-hidden className="absolute inset-y-0 left-0 w-7 text-mono-sm text-fg-3">
          {ticks.map((m) => (
            <span key={m} className="absolute right-0 -translate-y-1/2 leading-none" style={{ top: `${y(m)}%` }}>
              {m / 60}h
            </span>
          ))}
        </div>

        {/* Plot; the right gutter holds the last night's value. */}
        <div className="absolute inset-y-0 right-14 left-9">
          {ticks.map((m) => (
            <div key={m} aria-hidden className="absolute inset-x-0 border-t border-line-subtle" style={{ top: `${y(m)}%` }} />
          ))}
          {referenceMin > 0 && (
            <div
              aria-hidden
              className="absolute inset-x-0 border-t border-dashed border-fg-3"
              style={{ top: `${y(referenceMin)}%` }}
            />
          )}

          <svg
            aria-hidden
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            <path
              d={path}
              fill="none"
              stroke="var(--accent)"
              strokeWidth={1.5}
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>

          {nights.map((night, i) => {
            const v = night.durationMin;
            const title = `Nuit du ${formatDayMonth(night.date)} : ${v != null ? formatDuration(v) : "aucune donnée reçue"}`;
            const isLast = i === lastIndex;
            return (
              <div
                key={night.date}
                title={title}
                className="absolute inset-y-0 -translate-x-1/2"
                style={{ left: `${x(i)}%`, width: `${100 / Math.max(1, n - 1)}%` }}
              >
                <span className="sr-only">{title}</span>
                {v != null && (
                  <span
                    aria-hidden
                    className={cn(
                      "absolute left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full",
                      isLast ? "size-2.5 ring-2 ring-surface" : "size-1.5",
                      short(v) ? "bg-caution" : "bg-accent",
                    )}
                    style={{ top: `${y(v)}%` }}
                  />
                )}
              </div>
            );
          })}

          {last != null && (
            <span
              aria-hidden
              className={cn(
                "absolute left-full ml-3 -translate-y-1/2 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-mono-sm leading-4",
                short(last) ? "bg-caution/12 text-caution" : "bg-accent/12 text-accent",
              )}
              style={{ top: `${y(last)}%` }}
            >
              {formatDuration(last)}
            </span>
          )}
        </div>
      </div>

      {/* Monday of each week under the axis. */}
      <div aria-hidden className="relative mr-14 ml-9 h-4 shrink-0 text-mono-sm text-fg-3">
        {mondays.map(({ i, date }) => (
          <span
            key={date}
            className={cn(
              "absolute top-0 leading-4 whitespace-nowrap",
              x(i) > 85 ? "-translate-x-full" : x(i) < 15 ? "" : "-translate-x-1/2",
            )}
            style={{ left: `${x(i)}%` }}
          >
            {formatShortDate(date)}
          </span>
        ))}
      </div>
    </figure>
  );
}
