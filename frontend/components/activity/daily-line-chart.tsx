"use client";

import { useMemo, useState, type PointerEvent } from "react";
import {
  DAILY_LABELS_MAX,
  dayLabel,
  slotX,
  valueY,
  WEEKDAY_LETTERS,
  WEEKDAY_NAMES,
  weekRangeLabel,
  weekday,
} from "@/components/sleep/sleep-weeks";
import { cn } from "@/lib/cn";
import { chartWeeks, domainTicks, niceDomain, type ChartDay, type DomainOptions } from "./daily-series";

/*
 * History of a daily value over the period (body mass, hydration), in the language of the
 * sleep chart: one point per day on a real value axis (not anchored on zero), missing days
 * as explicit gaps, each calendar week's own mean as a flat segment (never a moving
 * average), an optional reference (goal) dashed, today dashed while in progress, the last
 * value as a tag. Optional per-day range (lowest → highest reading). Hover / touch: a
 * crosshair snaps to the nearest day. The values are also in a table for assistive tech.
 */

const edgeAlign = (pct: number) => (pct < 18 ? "translate-x-0" : pct > 82 ? "-translate-x-full" : "-translate-x-1/2");
const dayTitle = (date: string) => `${WEEKDAY_NAMES[weekday(date)]}, ${dayLabel(date)}`;

export function DailyLineChart({
  days,
  format,
  formatTick = format,
  reference,
  isCaution,
  domain: domainOptions,
  valueLabel,
  label,
  height = 200,
}: {
  days: ChartDay[];
  /** A value with its unit: "68.4 kg", "2.4 L". */
  format: (value: number) => string;
  /** Y axis ticks (defaults to `format`). */
  formatTick?: (value: number) => string;
  /** Dashed reference line (a goal); its label goes in the legend (points would hide it). */
  reference?: { value: number; label: string };
  /** Week means in amber when true (e.g. under the goal). */
  isCaution?: (value: number) => boolean;
  domain: DomainOptions;
  /** What a day's value is, for the tooltip and the table: "Daily average", "Total". */
  valueLabel: string;
  label: string;
  /** Plot height in px. */
  height?: number;
}) {
  const weeks = useMemo(() => chartWeeks(days), [days]);
  const domain = useMemo(() => {
    const values: number[] = [];
    for (const d of days) {
      if (d.value != null) values.push(d.value);
      if (d.low != null) values.push(d.low);
      if (d.high != null) values.push(d.high);
    }
    for (const w of weeks) if (w.mean != null) values.push(w.mean);
    if (reference) values.push(reference.value);
    return niceDomain(values, domainOptions);
  }, [days, weeks, reference, domainOptions]);
  const ticks = domainTicks(domain, domainOptions.step);
  const n = days.length;
  const x = (i: number) => slotX(i, n);
  const y = (v: number) => valueY(v, domain);
  const daily = n <= DAILY_LABELS_MAX;

  const [hover, setHover] = useState<number | null>(null);
  const track = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!n || !rect.width) return;
    setHover(Math.max(0, Math.min(n - 1, Math.floor(((e.clientX - rect.left) / rect.width) * n))));
  };

  // Complete days: one path, broken on days without a value. Today joins it dashed.
  let path = "";
  let open = false;
  let todayPath = "";
  days.forEach((d, i) => {
    if (d.value == null) {
      open = false;
      return;
    }
    const point = `${x(i).toFixed(2)} ${y(d.value).toFixed(2)}`;
    if (d.inProgress) {
      const prev = days[i - 1];
      if (prev?.value != null && !prev.inProgress) todayPath = `M${x(i - 1).toFixed(2)} ${y(prev.value).toFixed(2)} L${point}`;
      return;
    }
    path += `${open ? "L" : "M"}${point} `;
    open = true;
  });

  let last = -1;
  days.forEach((d, i) => {
    if (d.value != null) last = i;
  });
  const lastDay = last >= 0 ? days[last] : null;
  const weekOf = (i: number) => weeks.find((w) => i >= w.from && i <= w.to) ?? null;
  const lastMean = last >= 0 ? (weekOf(last)?.mean ?? null) : null;
  // The end value goes under its point when that week's mean runs just above it.
  const tagBelow = lastDay?.value != null && lastMean != null && lastMean > lastDay.value && y(lastDay.value) < 82;
  const hovered = hover != null ? days[hover] : null;
  const hoveredWeek = hover != null ? weekOf(hover) : null;
  const tone = (d: ChartDay) => (d.caution ? "caution" : "accent");

  return (
    <figure aria-label={label} className="flex flex-col">
      <div className="flex" style={{ height }}>
        {/* Y axis */}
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
          {weeks.slice(1).map((w) => (
            <div key={w.start} className="absolute inset-y-0 border-l border-line-subtle" style={{ left: `${(w.from / n) * 100}%` }} />
          ))}

          {reference && (
            <div className="absolute inset-x-0 border-t border-dashed border-fg-2/60" style={{ top: `${y(reference.value)}%` }} />
          )}

          {/* Each week's mean: a flat segment across the week, not a curve. */}
          {weeks.map((w) =>
            w.mean == null ? null : (
              <div
                key={w.start}
                className={cn("absolute h-0.5 -translate-y-1/2 rounded-full", isCaution?.(w.mean) ? "bg-caution" : "bg-fg")}
                style={{
                  top: `${y(w.mean)}%`,
                  left: `calc(${(w.from / n) * 100}% + 4px)`,
                  width: `calc(${((w.to - w.from + 1) / n) * 100}% - 8px)`,
                }}
              />
            ),
          )}

          {/* Lowest → highest reading of the day */}
          {days.map((d, i) =>
            d.low != null && d.high != null && d.high > d.low ? (
              <div
                key={`range-${d.date}`}
                className="absolute w-1 -translate-x-1/2 rounded-full bg-accent/30"
                style={{ left: `${x(i)}%`, top: `${y(d.high)}%`, height: `${y(d.low) - y(d.high)}%` }}
              />
            ) : null,
          )}

          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
            <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
            <path d={todayPath} fill="none" stroke="var(--accent)" strokeWidth={2} strokeDasharray="4 4" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
          </svg>

          {hover != null && (
            <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg-3/70" style={{ left: `${x(hover)}%` }} />
          )}

          {days.map((d, i) => {
            const left = `${x(i)}%`;
            if (d.value == null) {
              // Nothing recorded: an explicit gap marker on the X axis, never a zero.
              return (
                <span
                  key={d.date}
                  className="absolute top-full size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-fg-3 bg-surface"
                  style={{ left }}
                />
              );
            }
            const lifted = i === hover || i === last;
            return (
              <span
                key={d.date}
                className={cn(
                  "absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface",
                  lifted ? "size-3" : "size-2",
                  d.inProgress ? "border-[1.5px] border-dashed border-accent bg-surface" : tone(d) === "caution" ? "bg-caution" : "bg-accent",
                )}
                style={{ left, top: `${y(d.value)}%` }}
              />
            );
          })}

          {/* Last value, as on the dashboard widgets */}
          {lastDay?.value != null && hover == null && (
            <span
              className={cn(
                "absolute rounded-sm px-1.5 py-0.5 text-mono-sm leading-4 whitespace-nowrap",
                tagBelow ? "translate-y-2.5" : "-translate-y-[calc(100%+10px)]",
                edgeAlign(x(last)),
                lastDay.caution ? "bg-caution/12 text-caution" : "bg-accent/12 text-accent",
              )}
              style={{ left: `${x(last)}%`, top: `${y(lastDay.value)}%` }}
            >
              {format(lastDay.value)}
            </span>
          )}

          {hovered && hover != null && (
            <div
              className={cn(
                "pointer-events-none absolute z-10 flex min-w-40 flex-col gap-0.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-caption text-fg-2 shadow-lg",
                hovered.value != null && y(hovered.value) < 50 ? "bottom-2" : "top-1",
                edgeAlign(x(hover)),
              )}
              style={{ left: `${x(hover)}%` }}
            >
              <span className="text-fg-3">
                {hovered.inProgress ? `Today, ${dayLabel(hovered.date)}` : dayTitle(hovered.date)}
              </span>
              {hovered.value == null ? (
                <span className="text-fg">Nothing recorded</span>
              ) : (
                <span className="text-body-strong text-fg">
                  {format(hovered.value)}
                  <span className="text-caption font-normal text-fg-2"> · {valueLabel.toLowerCase()}</span>
                </span>
              )}
              {hovered.details?.map((line) => <span key={line}>{line}</span>)}
              {hoveredWeek?.mean != null && <span>Week average · {format(hoveredWeek.mean)}</span>}
            </div>
          )}
        </div>
      </div>

      {/* X axis: days */}
      <div aria-hidden className={cn("mt-2 mr-3 ml-14 text-mono-sm text-fg-3", daily ? "h-8" : "h-4")}>
        <div className="relative">
          {days.map((d, i) => {
            if (!daily && weekday(d.date) !== 0) return null;
            const pct = x(i);
            return (
              <span
                key={d.date}
                className={cn(
                  "absolute top-0 flex flex-col items-center leading-4 whitespace-nowrap",
                  daily ? "-translate-x-1/2" : edgeAlign(pct),
                  d.inProgress && "text-fg",
                )}
                style={{ left: `${pct}%` }}
              >
                {daily ? (
                  <>
                    <span>{WEEKDAY_LETTERS[weekday(d.date)]}</span>
                    <span>{new Date(d.date).getUTCDate()}</span>
                  </>
                ) : (
                  dayLabel(d.date)
                )}
              </span>
            );
          })}
        </div>
      </div>

      {/* Under each week: its dates and its mean. */}
      <div className="relative mt-1.5 mr-3 ml-14 h-9">
        {weeks.map((w) => (
          <div
            key={w.start}
            className="absolute top-0 flex flex-col border-t border-line-subtle px-1 pt-1 [container-type:inline-size]"
            style={{ left: `${(w.from / n) * 100}%`, width: `${((w.to - w.from + 1) / n) * 100}%` }}
          >
            <span aria-hidden className="truncate text-mono-sm text-fg-3 @max-[4rem]:hidden">
              {weekRangeLabel(w)}
            </span>
            <span
              aria-hidden
              // Too narrow for a value (a 1–3 day week at the period's start): the tooltip and the table carry it.
              className={cn(
                "truncate text-caption @max-[3.5rem]:hidden",
                w.mean == null ? "text-fg-3" : isCaution?.(w.mean) ? "text-caution" : "text-fg-2",
              )}
            >
              {w.mean != null ? (
                <>
                  <span className="@max-[5.5rem]:hidden">avg </span>
                  {format(w.mean)}
                </>
              ) : (
                "—"
              )}
            </span>
          </div>
        ))}
      </div>

      {/* Table view for assistive technologies. The wrapper hides it: a <caption> escapes sr-only on <table>. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">{valueLabel}</th>
              <th scope="col">Details</th>
              <th scope="col">Week average</th>
            </tr>
          </thead>
          <tbody>
            {days.map((d, i) => {
              const week = weekOf(i);
              return (
                <tr key={d.date}>
                  <th scope="row">{d.inProgress ? `Today, ${dayLabel(d.date)} (in progress)` : dayTitle(d.date)}</th>
                  <td>{d.value != null ? format(d.value) : "Nothing recorded"}</td>
                  <td>{d.details?.join("; ") ?? "—"}</td>
                  <td>{week?.mean != null ? format(week.mean) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
