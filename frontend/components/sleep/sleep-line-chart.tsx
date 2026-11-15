"use client";

import { useMemo, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatDuration, formatDurationLong } from "@/lib/format";
import type { ForecastPoint, SleepNight } from "@/lib/types";
import {
  dayLabel,
  sleepLineModel,
  slotX,
  valueY,
  WEEKDAY_LETTERS,
  WEEKDAY_NAMES,
  weekRangeLabel,
  weekday,
} from "./sleep-weeks";

/*
 * "Your nights" as a line: one point per night on a real hour axis (not anchored on zero,
 * so the differences between nights stay readable even over 30 nights) and a day axis that
 * holds exactly the period's nights. Kept from the weekly bars: each week's own mean (a flat
 * solid segment across the week, repeated under the axis — never a moving average), the
 * personal habit (dashed), shorter nights in amber and missing nights as explicit gaps. The
 * experimental forecast sits in its own panel on the right, on the same hour scale. Hover /
 * touch: a crosshair snaps to the nearest night.
 */

type Hover = { area: "nights" | "ahead"; i: number } | null;

/** Nights are dated by the morning they end. */
const nightTitle = (date: string) => `Night ending ${WEEKDAY_NAMES[weekday(date)]}, ${dayLabel(date)}`;
const edgeAlign = (pct: number) => (pct < 18 ? "translate-x-0" : pct > 82 ? "-translate-x-full" : "-translate-x-1/2");
const grow = (n: number): CSSProperties => ({ flex: `${n} 1 0%` });

export function SleepLineChart({
  nights,
  forecast,
  referenceMin,
  personalLowMin,
  height = 220,
  label,
}: {
  nights: SleepNight[];
  forecast: ForecastPoint[];
  /** Personal habit, the dashed line. */
  referenceMin: number;
  /** Nights (and weekly means) under this bound are amber. 0 = no personal range yet. */
  personalLowMin: number;
  /** Plot height in px. */
  height?: number;
  label: string;
}) {
  const model = useMemo(() => sleepLineModel(nights, forecast, referenceMin), [nights, forecast, referenceMin]);
  const { slots, ahead, weeks, weekSpans, domain, ticks, xLabels, lastObserved } = model;
  const n = slots.length;
  const f = ahead.length;
  const x = (i: number) => slotX(i, n);
  const fx = (k: number) => slotX(k, f);
  const y = (v: number) => valueY(v, domain);
  const short = (v: number) => personalLowMin > 0 && v < personalLowMin;

  const [hover, setHover] = useState<Hover>(null);
  const track = (area: "nights" | "ahead", count: number) => (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!count || !rect.width) return;
    const i = Math.floor(((e.clientX - rect.left) / rect.width) * count);
    setHover({ area, i: Math.max(0, Math.min(count - 1, i)) });
  };

  // Observed nights: one path, broken on missing nights.
  let observed = "";
  let open = false;
  for (const s of slots) {
    if (s.kind === "night" && s.durationMin != null) {
      observed += `${open ? "L" : "M"}${x(s.index).toFixed(2)} ${y(s.durationMin).toFixed(2)} `;
      open = true;
    } else open = false;
  }
  const path = (pts: [number, number][]) => pts.map(([px, py], k) => `${k ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)}`).join(" ");
  const forecastLine = f ? path(ahead.map((p, k) => [fx(k), y(p.value)])) : "";
  const band = f
    ? `${path([
        ...ahead.map((p, k): [number, number] => [fx(k), y(p.upper)]),
        ...ahead.map((p, k): [number, number] => [fx(k), y(p.lower)]).reverse(),
      ])} Z`
    : "";

  const lastSlot = lastObserved >= 0 ? slots[lastObserved] : null;
  const lastValue = lastSlot?.kind === "night" ? lastSlot.durationMin : null;
  // The end value goes below its point when that week's mean line runs just above it.
  const lastMean = lastSlot ? weeks[lastSlot.week].meanMin : null;
  const tagBelow = lastValue != null && lastMean != null && lastMean > lastValue && y(lastValue) < 82;

  const hoveredNight = hover?.area === "nights" ? slots[hover.i] : null;
  const hoveredAhead = hover?.area === "ahead" ? ahead[hover.i] : null;
  const hoveredMean = hoveredNight ? weeks[hoveredNight.week].meanMin : null;

  /** Gridlines and habit, shared by both panels. */
  const scaffold = (
    <>
      {ticks.map((m, k) => (
        <div
          key={m}
          className={cn("absolute inset-x-0 border-t", k === 0 ? "border-line-strong" : "border-line-subtle")}
          style={{ top: `${y(m)}%` }}
        />
      ))}
      {referenceMin > 0 && (
        <div className="absolute inset-x-0 border-t border-dashed border-fg-2/60" style={{ top: `${y(referenceMin)}%` }} />
      )}
    </>
  );

  /** Tooltip in a panel, on the half of the plot the hovered value is not in. */
  const tooltip = (pct: number, value: number | null, children: ReactNode) => (
    <div
      className={cn(
        "pointer-events-none absolute z-10 flex min-w-40 flex-col gap-0.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5 text-caption text-fg-2 shadow-lg",
        value != null && y(value) < 50 ? "bottom-2" : "top-1",
        edgeAlign(pct),
      )}
      style={{ left: `${pct}%` }}
    >
      {children}
    </div>
  );

  return (
    <figure aria-label={label} className="flex flex-col">
      <div className="flex" style={{ height }}>
        {/* Y axis: hours */}
        <div aria-hidden className="relative w-10 shrink-0 text-mono-sm text-fg-3">
          {ticks.map((m) => (
            <span key={m} className="absolute right-2 -translate-y-1/2 leading-none" style={{ top: `${y(m)}%` }}>
              {m / 60}h
            </span>
          ))}
        </div>

        <div aria-hidden className="flex min-w-0 flex-1 gap-3 pr-3">
          {/* The period's nights */}
          <div
            className="relative min-w-0 touch-pan-y border-l border-line-strong"
            style={grow(n)}
            onPointerMove={track("nights", n)}
            onPointerDown={track("nights", n)}
            onPointerLeave={() => setHover(null)}
          >
            {scaffold}
            {weekSpans.slice(1).map(({ from }) => (
              <div key={from} className="absolute inset-y-0 border-l border-line-subtle" style={{ left: `${(from / n) * 100}%` }} />
            ))}

            {/* Each week's mean: a flat segment across the week, not a curve. */}
            {weeks.map((w, k) =>
              w.meanMin == null ? null : (
                <div
                  key={w.start}
                  className={cn("absolute h-0.5 -translate-y-1/2 rounded-full", short(w.meanMin) ? "bg-caution" : "bg-fg")}
                  style={{
                    top: `${y(w.meanMin)}%`,
                    left: `calc(${(weekSpans[k].from / n) * 100}% + 4px)`,
                    width: `calc(${((weekSpans[k].to - weekSpans[k].from + 1) / n) * 100}% - 8px)`,
                  }}
                />
              ),
            )}

            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <path
                d={observed}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>

            {hoveredNight && (
              <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg-3/70" style={{ left: `${x(hoveredNight.index)}%` }} />
            )}

            {slots.map((s) => {
              if (s.kind !== "night") return null;
              const left = `${x(s.index)}%`;
              if (s.durationMin == null) {
                // No night received: an explicit gap marker on the X axis, never a zero.
                return (
                  <span
                    key={s.date}
                    className="absolute top-full size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-fg-3 bg-surface"
                    style={{ left }}
                  />
                );
              }
              const lifted = s.index === hoveredNight?.index || s.index === lastObserved;
              return (
                <span
                  key={s.date}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface",
                    lifted ? "size-3" : "size-2",
                    short(s.durationMin) ? "bg-caution" : "bg-accent",
                  )}
                  style={{ left, top: `${y(s.durationMin)}%` }}
                />
              );
            })}

            {/* Last night's value, as on the dashboard widget */}
            {lastValue != null && !hover && (
              <span
                className={cn(
                  "absolute rounded-sm px-1.5 py-0.5 text-mono-sm leading-4 whitespace-nowrap",
                  tagBelow ? "translate-y-2.5" : "-translate-y-[calc(100%+10px)]",
                  edgeAlign(x(lastObserved)),
                  short(lastValue) ? "bg-caution/12 text-caution" : "bg-accent/12 text-accent",
                )}
                style={{ left: `${x(lastObserved)}%`, top: `${y(lastValue)}%` }}
              >
                {formatDuration(lastValue)}
              </span>
            )}

            {hoveredNight?.kind === "night" &&
              tooltip(
                x(hoveredNight.index),
                hoveredNight.durationMin,
                <>
                  <span className="text-fg-3">{nightTitle(hoveredNight.date)}</span>
                  {hoveredNight.durationMin == null ? (
                    <span className="text-fg">No data received</span>
                  ) : (
                    <>
                      <span className="text-body-strong text-fg">{formatDurationLong(hoveredNight.durationMin)}</span>
                      {short(hoveredNight.durationMin) && <span>Shorter than usual</span>}
                    </>
                  )}
                  {hoveredMean != null && <span>Week average · {formatDurationLong(hoveredMean)}</span>}
                </>,
              )}
          </div>

          {/* Experimental forecast: its own panel, same hour scale, outside the period's days. */}
          {f > 0 && (
            <div
              className="relative min-w-0 touch-pan-y rounded-sm bg-violet/4"
              style={grow(f)}
              onPointerMove={track("ahead", f)}
              onPointerDown={track("ahead", f)}
              onPointerLeave={() => setHover(null)}
            >
              {scaffold}
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
                <path d={band} fill="var(--violet)" fillOpacity={0.14} stroke="none" />
                <path
                  d={forecastLine}
                  fill="none"
                  stroke="var(--violet)"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </svg>
              {hoveredAhead && hover && (
                <div className="absolute inset-y-0 w-px -translate-x-1/2 bg-fg-3/70" style={{ left: `${fx(hover.i)}%` }} />
              )}
              {ahead.map((p, k) => (
                <span
                  key={p.at}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-violet bg-surface",
                    hover?.area === "ahead" && hover.i === k ? "size-3" : "size-2.5",
                  )}
                  style={{ left: `${fx(k)}%`, top: `${y(p.value)}%` }}
                />
              ))}
              {hoveredAhead &&
                hover &&
                tooltip(
                  fx(hover.i),
                  hoveredAhead.value,
                  <>
                    <span className="text-fg-3">{nightTitle(hoveredAhead.at)}</span>
                    <span className="text-body-strong text-fg">{formatDurationLong(hoveredAhead.value)}</span>
                    <span>
                      Experimental forecast · {formatDuration(hoveredAhead.lower)}–{formatDuration(hoveredAhead.upper)}
                    </span>
                  </>,
                )}
            </div>
          )}
        </div>
      </div>

      {/* X axis: days */}
      <div aria-hidden className={cn("mt-2 flex gap-3 pr-3 pl-10 text-mono-sm text-fg-3", xLabels === "daily" || f ? "h-8" : "h-4")}>
        <div className="relative min-w-0" style={grow(n)}>
          {slots.map((s) => {
            if (xLabels === "mondays" && weekday(s.date) !== 0) return null;
            const pct = x(s.index);
            return (
              <span
                key={s.date}
                className={cn(
                  "absolute top-0 flex flex-col items-center leading-4 whitespace-nowrap",
                  xLabels === "daily" ? "-translate-x-1/2" : edgeAlign(pct),
                )}
                style={{ left: `${pct}%` }}
              >
                {xLabels === "daily" ? (
                  <>
                    <span>{WEEKDAY_LETTERS[weekday(s.date)]}</span>
                    <span>{new Date(s.date).getUTCDate()}</span>
                  </>
                ) : (
                  dayLabel(s.date)
                )}
              </span>
            );
          })}
        </div>
        {f > 0 && (
          <div className="relative min-w-0 text-violet" style={grow(f)}>
            {ahead.map((p, k) => (
              <span
                key={p.at}
                className="absolute top-0 flex -translate-x-1/2 flex-col items-center leading-4 whitespace-nowrap"
                style={{ left: `${fx(k)}%` }}
              >
                <span>{WEEKDAY_LETTERS[weekday(p.at)]}</span>
                <span>{new Date(p.at).getUTCDate()}</span>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Under each week: its dates and its mean; under the forecast panel: its label. */}
      <div className="mt-1.5 flex h-9 gap-3 pr-3 pl-10">
        <div className="relative min-w-0" style={grow(n)}>
          {weeks.map((w, k) => {
            const { from, to } = weekSpans[k];
            return (
              <div
                key={w.start}
                className="absolute top-0 flex flex-col border-t border-line-subtle px-1 pt-1 [container-type:inline-size]"
                style={{ left: `${(from / n) * 100}%`, width: `${((to - from + 1) / n) * 100}%` }}
              >
                <span aria-hidden className="truncate text-mono-sm text-fg-3 @max-[4rem]:hidden">
                  {weekRangeLabel(w)}
                </span>
                <span
                  aria-hidden
                  className={cn(
                    "truncate text-caption",
                    w.meanMin == null ? "text-fg-3" : short(w.meanMin) ? "text-caution" : "text-fg-2",
                  )}
                >
                  {w.meanMin != null ? (
                    <>
                      <span className="@max-[5.5rem]:hidden">avg </span>
                      {formatDuration(w.meanMin)}
                    </>
                  ) : (
                    "—"
                  )}
                </span>
              </div>
            );
          })}
        </div>
        {f > 0 && (
          <div
            aria-hidden
            className="flex min-w-0 flex-col border-t border-violet/40 px-1 pt-1 [container-type:inline-size]"
            style={grow(f)}
          >
            <span className="truncate text-mono-sm text-fg-3 @max-[4rem]:hidden">
              {weekRangeLabel({ start: ahead[0].at, end: ahead[f - 1].at })}
            </span>
            <span className="truncate text-caption text-violet">forecast</span>
          </div>
        )}
      </div>

      {/* Table view for assistive technologies. The wrapper hides it: a <caption> escapes sr-only on <table>. */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Night ending</th>
              <th scope="col">Length</th>
              <th scope="col">Week average</th>
            </tr>
          </thead>
          <tbody>
            {slots.map((s) => {
              const mean = weeks[s.week].meanMin;
              const value = s.kind === "night" ? s.durationMin : null;
              return (
                <tr key={s.date}>
                  <th scope="row">{`${WEEKDAY_NAMES[weekday(s.date)]}, ${dayLabel(s.date)}`}</th>
                  <td>
                    {value != null
                      ? `${formatDurationLong(value)}${short(value) ? ", shorter than usual" : ""}`
                      : "No data received"}
                  </td>
                  <td>{mean != null ? formatDurationLong(mean) : "—"}</td>
                </tr>
              );
            })}
            {ahead.map((p) => (
              <tr key={p.at}>
                <th scope="row">{`${WEEKDAY_NAMES[weekday(p.at)]}, ${dayLabel(p.at)}`}</th>
                <td>{`Experimental forecast ${formatDurationLong(p.value)} (${formatDuration(p.lower)}–${formatDuration(p.upper)})`}</td>
                <td>—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
