import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { formatDuration, formatDurationLong } from "@/lib/format";
import type { ForecastPoint, SleepNight } from "@/lib/types";
import { axisX, clockLabel, lastNightModel } from "./sleep-weeks";

/*
 * 24 h view of "Your nights": the last night on a clock axis (bedtime → wake-up), above the
 * usual window (mean bed / wake times of the previous nights, dashed). Without bed / wake
 * times, the same two rows on an axis of hours slept from zero. Tonight's experimental
 * forecast is a line of text under the axis: a duration has no place on a clock.
 */

const ROW = "grid grid-cols-[5.5rem_1fr] items-center gap-3";

function Bar({
  from,
  to,
  tone,
  children,
  title,
}: {
  from: number;
  to: number;
  tone: "night" | "short" | "usual";
  children?: ReactNode;
  title: string;
}) {
  return (
    <div
      title={title}
      className={cn(
        "absolute inset-y-1.5 flex items-center justify-center overflow-hidden rounded-sm px-1.5 text-caption whitespace-nowrap",
        tone === "night" && "bg-accent text-surface",
        tone === "short" && "bg-caution text-surface",
        tone === "usual" && "border-[1.5px] border-dashed border-fg-2/70 text-fg-2",
      )}
      style={{ left: `${from}%`, width: `${Math.max(0.5, to - from)}%` }}
    >
      {children}
    </div>
  );
}

/** Clock time beside a bar end, outside it. */
function EndLabel({ at, side, children }: { at: number; side: "start" | "end"; children: ReactNode }) {
  return (
    <span
      aria-hidden
      className={cn(
        "absolute top-1/2 -translate-y-1/2 text-mono-sm whitespace-nowrap text-fg-2",
        side === "start" ? "-translate-x-[calc(100%+6px)]" : "translate-x-1.5",
      )}
      style={{ left: `${at}%` }}
    >
      {children}
    </span>
  );
}

export function LastNightChart({
  last,
  previous,
  referenceMin,
  personalLowMin,
  tonight,
  label,
}: {
  last: SleepNight;
  /** Earlier nights of the period: the usual bed / wake times. */
  previous: SleepNight[];
  referenceMin: number;
  personalLowMin: number;
  /** First experimental forecast night after `last`, if any. */
  tonight?: ForecastPoint;
  label: string;
}) {
  const model = lastNightModel(last, previous, referenceMin);
  const X = (m: number) => axisX(m, model.domain);
  const dur = last.durationMin;
  const short = dur != null && personalLowMin > 0 && dur < personalLowMin;
  const tone = short ? "short" : "night";

  const nightRow =
    model.kind === "clock" ? (
      <>
        <EndLabel at={X(model.bed)} side="start">
          {clockLabel(model.bed)}
        </EndLabel>
        <Bar
          from={X(model.bed)}
          to={X(model.wake)}
          tone={tone}
          title={`Last night: ${clockLabel(model.bed)} → ${clockLabel(model.wake)}${dur != null ? `, ${formatDurationLong(dur)} asleep` : ""}`}
        >
          {dur != null ? formatDuration(dur) : null}
        </Bar>
        <EndLabel at={X(model.wake)} side="end">
          {clockLabel(model.wake)}
        </EndLabel>
      </>
    ) : dur != null ? (
      <>
        <Bar from={0} to={X(dur)} tone={tone} title={`Last night: ${formatDurationLong(dur)}`} />
        <EndLabel at={X(dur)} side="end">
          {formatDuration(dur)}
        </EndLabel>
      </>
    ) : (
      <span className="absolute inset-y-0 left-0 flex items-center text-caption text-fg-3">No data received for last night</span>
    );

  const usualRow =
    model.kind === "clock" ? (
      model.usual ? (
        <>
          <EndLabel at={X(model.usual.bed)} side="start">
            {clockLabel(model.usual.bed)}
          </EndLabel>
          <Bar
            from={X(model.usual.bed)}
            to={X(model.usual.wake)}
            tone="usual"
            title={`Usual window over ${model.usual.nights} nights: ${clockLabel(model.usual.bed)} → ${clockLabel(model.usual.wake)}`}
          >
            {referenceMin > 0 ? formatDuration(referenceMin) : null}
          </Bar>
          <EndLabel at={X(model.usual.wake)} side="end">
            {clockLabel(model.usual.wake)}
          </EndLabel>
        </>
      ) : null
    ) : referenceMin > 0 ? (
      <>
        <Bar from={0} to={X(referenceMin)} tone="usual" title={`Your usual: ${formatDurationLong(referenceMin)}`} />
        <EndLabel at={X(referenceMin)} side="end">
          {formatDuration(referenceMin)}
        </EndLabel>
      </>
    ) : null;

  const tickLabel = (m: number) => (model.kind === "clock" ? clockLabel(m) : `${m / 60}h`);

  return (
    <figure aria-label={label} className="flex flex-col gap-2">
      <div className="relative flex flex-col">
        {/* Vertical gridlines across both rows */}
        <div aria-hidden className={cn(ROW, "pointer-events-none absolute inset-0")}>
          <span />
          <div className="relative h-full">
            {model.ticks.map((m, k) => (
              <div
                key={m}
                className={cn("absolute inset-y-0 border-l", k === 0 ? "border-line-strong" : "border-line-subtle")}
                style={{ left: `${X(m)}%` }}
              />
            ))}
          </div>
        </div>

        <div className={ROW}>
          <span className="flex flex-col leading-tight">
            <span className="text-caption-strong text-fg">Last night</span>
          </span>
          <div className="relative h-10">{nightRow}</div>
        </div>
        {usualRow && (
          <div className={ROW}>
            <span className="flex flex-col leading-tight">
              <span className="text-caption-strong text-fg-2">Your usual</span>
              {model.kind === "clock" && model.usual && (
                <span className="text-caption text-fg-3">
                  {model.usual.nights} night{model.usual.nights > 1 ? "s" : ""}
                </span>
              )}
            </span>
            <div className="relative h-10">{usualRow}</div>
          </div>
        )}
      </div>

      {/* X axis */}
      <div aria-hidden className={cn(ROW, "border-t border-line-strong pt-1.5")}>
        <span className="text-caption text-fg-3">{model.kind === "clock" ? "UTC" : "Hours slept"}</span>
        <div className="relative h-4 text-mono-sm text-fg-3">
          {model.ticks.map((m) => {
            const pct = X(m);
            return (
              <span
                key={m}
                className={cn(
                  "absolute top-0 leading-4 whitespace-nowrap",
                  pct < 4 ? "translate-x-0" : pct > 96 ? "-translate-x-full" : "-translate-x-1/2",
                )}
                style={{ left: `${pct}%` }}
              >
                {tickLabel(m)}
              </span>
            );
          })}
        </div>
      </div>

      {tonight && (
        <p className="text-caption text-violet">
          Tonight · experimental forecast: {formatDurationLong(tonight.value)} ({formatDuration(tonight.lower)}–
          {formatDuration(tonight.upper)})
        </p>
      )}
    </figure>
  );
}
