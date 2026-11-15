"use client";

import { useMemo, useState, type PointerEvent } from "react";
import { valueY } from "@/components/sleep/sleep-weeks";
import { cn } from "@/lib/cn";
import { formatTime } from "@/lib/format";
import { domainTicks, minutesOfDay, niceDomain, type DomainOptions } from "./daily-series";

/*
 * Today on a clock axis (00:00 → 24:00 UTC, the station clock), for the "Today" period of
 * the history charts:
 * - "readings": each reading as a point joined by a line, with the day's mean as a flat line;
 * - "cumulative": a running total that steps up at each entry (from 0 at midnight to now),
 *   with the goal dashed.
 * Hover / touch snaps to the nearest reading. The values are also in a table.
 */

export type TimelinePoint = {
  at: string;
  /** The reading ("readings") or the running total after this entry ("cumulative"). */
  value: number;
  /** Extra lines of the tooltip and the table view. */
  details?: string[];
};

const DAY_MIN = 1440;
const HOUR_TICKS = [0, 360, 720, 1080, 1440];
const edgeAlign = (pct: number) => (pct < 18 ? "translate-x-0" : pct > 82 ? "-translate-x-full" : "-translate-x-1/2");
const clock = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:00`;

export function DayTimelineChart({
  points,
  mode,
  now,
  format,
  formatTick = format,
  reference,
  average,
  domain: domainOptions,
  valueLabel,
  label,
  height = 200,
}: {
  /** Oldest first, all today. */
  points: TimelinePoint[];
  mode: "readings" | "cumulative";
  now: string;
  format: (value: number) => string;
  formatTick?: (value: number) => string;
  /** Dashed reference line (a goal), labeled at its right end. */
  reference?: { value: number; label: string };
  /** Mean of the day's readings, a flat line ("readings"). */
  average?: number | null;
  domain: DomainOptions;
  /** What a point's value is, for the table: "Weigh-in", "Total so far". */
  valueLabel: string;
  label: string;
  height?: number;
}) {
  const domain = useMemo(() => {
    const values = points.map((p) => p.value);
    if (mode === "cumulative") values.push(0);
    if (reference) values.push(reference.value);
    if (average != null) values.push(average);
    return niceDomain(values, domainOptions);
  }, [points, mode, reference, average, domainOptions]);
  const ticks = domainTicks(domain, domainOptions.step);
  const x = (minutes: number) => (minutes / DAY_MIN) * 100;
  const y = (v: number) => valueY(v, domain);
  const nowMin = minutesOfDay(now);
  const at = points.map((p) => minutesOfDay(p.at));

  const [hover, setHover] = useState<number | null>(null);
  const track = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!points.length || !rect.width) return;
    const minute = ((e.clientX - rect.left) / rect.width) * DAY_MIN;
    let nearest = 0;
    at.forEach((m, i) => {
      if (Math.abs(m - minute) < Math.abs(at[nearest] - minute)) nearest = i;
    });
    setHover(nearest);
  };

  let line = "";
  let area = "";
  if (mode === "cumulative") {
    // From 0 at midnight, flat until each entry, then up by its volume; flat again until now.
    line = `M0 ${y(0).toFixed(2)}`;
    points.forEach((p, i) => {
      line += ` H${x(at[i]).toFixed(2)} V${y(p.value).toFixed(2)}`;
    });
    line += ` H${x(nowMin).toFixed(2)}`;
    area = `${line} V${y(domain[0]).toFixed(2)} H0 Z`;
  } else {
    line = points.map((p, i) => `${i ? "L" : "M"}${x(at[i]).toFixed(2)} ${y(p.value).toFixed(2)}`).join(" ");
  }

  const last = points.length - 1;
  const hovered = hover != null ? points[hover] : null;

  return (
    // pt-5: room for the "now" label above the plot.
    <figure aria-label={label} className="flex flex-col pt-5">
      <div className="flex" style={{ height }}>
        <div aria-hidden className="relative w-14 shrink-0 text-mono-sm text-fg-3">
          {ticks.map((t) => (
            <span key={t} className="absolute right-2 -translate-y-1/2 leading-none whitespace-nowrap" style={{ top: `${y(t)}%` }}>
              {formatTick(t)}
            </span>
          ))}
        </div>

        <div
          aria-hidden
          className="relative mr-3 min-w-0 flex-1 touch-pan-y border-l border-line-strong"
          onPointerMove={track}
          onPointerDown={track}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((t, k) => (
            <div
              key={t}
              className={cn("absolute inset-x-0 border-t", k === 0 ? "border-line-strong" : "border-line-subtle")}
              style={{ top: `${y(t)}%` }}
            />
          ))}
          {HOUR_TICKS.slice(1, -1).map((m) => (
            <div key={m} className="absolute inset-y-0 border-l border-line-subtle" style={{ left: `${x(m)}%` }} />
          ))}

          {/* Now: the rest of the day has not happened yet. */}
          <div className="absolute inset-y-0 right-0 bg-surface-2/50" style={{ left: `${x(nowMin)}%` }} />
          <div className="absolute inset-y-0 w-px bg-fg-3/60" style={{ left: `${x(nowMin)}%` }} />
          <span
            className={cn("absolute -top-5 text-caption leading-4 whitespace-nowrap text-fg-3", edgeAlign(x(nowMin)))}
            style={{ left: `${x(nowMin)}%` }}
          >
            now {formatTime(now)}
          </span>

          {reference && (
            <>
              <div className="absolute inset-x-0 border-t border-dashed border-fg-2/60" style={{ top: `${y(reference.value)}%` }} />
              <span
                className="absolute right-1 -translate-y-[calc(100%+2px)] text-caption leading-4 text-fg-2"
                style={{ top: `${y(reference.value)}%` }}
              >
                {reference.label}
              </span>
            </>
          )}

          {mode === "readings" && average != null && points.length > 1 && (
            <>
              <div className="absolute inset-x-1 h-0.5 -translate-y-1/2 rounded-full bg-fg" style={{ top: `${y(average)}%` }} />
              <span
                className="absolute left-1 translate-y-1.5 text-caption leading-4 text-fg-2"
                style={{ top: `${y(average)}%` }}
              >
                day avg {format(average)}
              </span>
            </>
          )}

          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            {area && <path d={area} fill="var(--accent)" fillOpacity={0.1} stroke="none" />}
            <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
          </svg>

          {hover != null && (
            <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg-3/70" style={{ left: `${x(at[hover])}%` }} />
          )}

          {points.map((p, i) => (
            <span
              key={p.at}
              className={cn(
                "absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent ring-2 ring-surface",
                i === hover || i === last ? "size-3" : "size-2",
              )}
              style={{ left: `${x(at[i])}%`, top: `${y(p.value)}%` }}
            />
          ))}

          {last >= 0 && hover == null && (
            <span
              className={cn(
                "absolute -translate-y-[calc(100%+10px)] rounded-sm bg-accent/12 px-1.5 py-0.5 text-mono-sm leading-4 whitespace-nowrap text-accent",
                edgeAlign(x(at[last])),
              )}
              style={{ left: `${x(at[last])}%`, top: `${y(points[last].value)}%` }}
            >
              {format(points[last].value)}
            </span>
          )}

          {hovered && hover != null && (
            <div
              className={cn(
                "pointer-events-none absolute z-10 flex min-w-36 flex-col gap-0.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-caption text-fg-2 shadow-lg",
                y(hovered.value) < 50 ? "bottom-2" : "top-1",
                edgeAlign(x(at[hover])),
              )}
              style={{ left: `${x(at[hover])}%` }}
            >
              <span className="text-fg-3">Today, {formatTime(hovered.at)}</span>
              <span className="text-body-strong text-fg">{format(hovered.value)}</span>
              {hovered.details?.map((d) => <span key={d}>{d}</span>)}
            </div>
          )}
        </div>
      </div>

      {/* X axis: clock hours */}
      <div aria-hidden className="relative mt-2 mr-3 ml-14 h-4 text-mono-sm text-fg-3">
        {HOUR_TICKS.map((m) => (
          <span
            key={m}
            className={cn("absolute top-0 leading-4", m === 0 ? "translate-x-0" : m === DAY_MIN ? "-translate-x-full" : "-translate-x-1/2")}
            style={{ left: `${x(m)}%` }}
          >
            {clock(m)}
          </span>
        ))}
      </div>

      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Time (UTC)</th>
              <th scope="col">{valueLabel}</th>
              <th scope="col">Details</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.at}>
                <th scope="row">{formatTime(p.at)}</th>
                <td>{format(p.value)}</td>
                <td>{p.details?.join("; ") ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
