"use client";

import { Check, Pencil } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { ChartHeader } from "@/components/category/chart";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatusDot, type Tone } from "@/components/ui/status";
import { cn } from "@/lib/cn";
import { formatDayMonth, formatDurationLong, formatWeekday } from "@/lib/format";
import { clockOf, DEFAULT_SLEEP_SCHEDULE, isSleepSchedule, normalizeClock, type LogStatus } from "@/lib/sleep-schedule";
import type { SleepSchedule } from "@/lib/types";
import { ClockInput } from "./clock-input";
import { NightEditForm } from "./night-edit-form";
import { useSleepLog, type LogRow } from "./sleep-log-context";

/*
 * "Log your nights": the last 7 nights, most recent first, each starting from the usual hours
 * (Settings → Sleep schedule). The astronaut confirms a night in one tap, adjusts its bed /
 * wake times, or corrects what the watch measured. A night that is only a suggestion is not
 * data: nothing is recorded, charted or averaged until it is confirmed. The most recent night
 * is also on the "Last night" strip at the top of the page (last-night-log.tsx); both read
 * the same state (sleep-log-context.tsx).
 */

export const SLEEP_LOG_ID = "sleep-log";
export const SCHEDULE_HREF = "/settings#settings-sleep-schedule";

export const LOG_STATUS: Record<LogStatus, { tone: Tone; label: string }> = {
  confirmed: { tone: "nominal", label: "Confirmed" },
  adjusted: { tone: "info", label: "Adjusted" },
  measured: { tone: "neutral", label: "Measured by watch" },
  unconfirmed: { tone: "missing", label: "Not confirmed" },
};

export const dayTitle = (day: string) => `${formatWeekday(`${day}T12:00:00Z`)}, ${formatDayMonth(`${day}T12:00:00Z`)}`;

/** A suggestion or a watch reading can be confirmed as shown (an entry already is the astronaut's). */
export const canConfirm = (row: LogRow) => (row.status === "unconfirmed" || row.status === "measured") && !!row.night;

/** Edit action label: adjust a suggestion, correct the watch, edit an entry. */
export const editLabel = (status: LogStatus) =>
  status === "unconfirmed" ? "Adjust" : status === "measured" ? "Correct" : "Edit";

/** "20:00 → 07:00  11 h 00 min · suggested" */
export function NightTimes({ row }: { row: LogRow }) {
  const suggested = row.status === "unconfirmed";
  if (!row.night) {
    return <span className="text-fg-2">{row.durationMin != null ? formatDurationLong(row.durationMin) : "—"}</span>;
  }
  return (
    <>
      <span className={cn("text-mono", suggested ? "text-fg-3" : "text-fg")}>
        {clockOf(row.night.bedAt)} → {clockOf(row.night.wakeAt)}
      </span>
      <span className={cn("ml-2", suggested ? "text-fg-3" : "text-fg-2")}>
        {formatDurationLong(row.night.durationMin)}
        {suggested && " · suggested"}
      </span>
    </>
  );
}

export function SleepLog() {
  const { rows, unconfirmed, usual, suggestion, record, saveUsual } = useSleepLog();
  const [usualDraft, setUsualDraft] = useState<SleepSchedule>(usual ?? DEFAULT_SLEEP_SCHEDULE);
  const [usualNote, setUsualNote] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  function submitUsual() {
    const next = { bedtime: normalizeClock(usualDraft.bedtime) ?? "", wakeTime: normalizeClock(usualDraft.wakeTime) ?? "" };
    if (!isSleepSchedule(next)) {
      setUsualNote("Enter two different 24 h times (HH:MM).");
      return;
    }
    setUsualNote("Saving…");
    void saveUsual(next).then(setUsualNote);
  }

  return (
    <Card id={SLEEP_LOG_ID} className="flex scroll-mt-8 flex-col gap-4">
      <ChartHeader
        title="Log your nights"
        subtitle={
          usual
            ? `Usual hours ${usual.bedtime} → ${usual.wakeTime} (UTC). Confirm each night or adjust it. Nights you haven't confirmed are not counted.`
            : "Set your usual hours first: every night then starts from them. Nights you haven't confirmed are not counted."
        }
      />

      {usual ? (
        <div className="flex flex-wrap items-center gap-3">
          <Link href={SCHEDULE_HREF} className="text-caption-strong text-accent hover:underline">
            Change your usual hours
          </Link>
          {usualNote && <span className="text-caption text-fg-3">{usualNote}</span>}
          {unconfirmed.length >= 2 && (
            <Button
              variant="secondary"
              size="sm"
              className="ml-auto"
              leadingIcon={<Check aria-hidden />}
              onClick={() => unconfirmed.forEach((r) => r.night && record(r.day, r.night, { confirm: true }))}
            >
              Confirm all {unconfirmed.length}
            </Button>
          )}
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3 rounded-md bg-surface-2 p-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-caption-strong text-fg-2">Usual bedtime</span>
            <ClockInput value={usualDraft.bedtime} onChange={(bedtime) => setUsualDraft((d) => ({ ...d, bedtime }))} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-caption-strong text-fg-2">Usual wake-up</span>
            <ClockInput value={usualDraft.wakeTime} onChange={(wakeTime) => setUsualDraft((d) => ({ ...d, wakeTime }))} />
          </label>
          <Button onClick={submitUsual}>Save usual hours</Button>
          {usualNote && <span className="text-caption text-caution">{usualNote}</span>}
        </div>
      )}

      <ul className="flex flex-col">
        {rows.map((row) => {
          const meta = LOG_STATUS[row.status];
          const isEditing = editing === row.day;
          return (
            <li key={row.day} className="flex flex-col gap-3 border-t border-line-subtle py-3">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="w-28 shrink-0 text-body-strong text-fg">{dayTitle(row.day)}</span>
                <span className="min-w-0 flex-1 text-body">
                  <NightTimes row={row} />
                </span>
                <StatusDot tone={meta.tone} labelClassName="text-caption-strong text-fg-2">
                  {meta.label}
                </StatusDot>
                {!isEditing && (
                  <div className="flex gap-2">
                    {canConfirm(row) && (
                      <Button size="sm" leadingIcon={<Check aria-hidden />} onClick={() => record(row.day, row.night!, { confirm: true })}>
                        Confirm
                      </Button>
                    )}
                    <Button size="sm" variant="secondary" leadingIcon={<Pencil aria-hidden />} onClick={() => setEditing(row.day)}>
                      {editLabel(row.status)}
                    </Button>
                  </div>
                )}
              </div>

              {row.note && !isEditing && <p className="text-caption text-fg-3">{row.note}</p>}

              {isEditing && (
                <NightEditForm
                  day={row.day}
                  night={row.night}
                  suggestion={suggestion}
                  onSave={(night) => {
                    record(row.day, night);
                    setEditing(null);
                  }}
                  onCancel={() => setEditing(null)}
                />
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
