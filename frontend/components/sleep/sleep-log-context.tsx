"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { queueWrite, useOutboxSynced, writeStatusMessage, type EnqueueResult } from "@/lib/outbox";
import {
  CONFIRMED_SOURCE,
  DEFAULT_SLEEP_SCHEDULE,
  logDays,
  logStatus,
  matchesSchedule,
  nightDay,
  templateNight,
  type LoggedNight,
  type LogStatus,
} from "@/lib/sleep-schedule";
import type { SleepNight, SleepSchedule } from "@/lib/types";

/*
 * Shared state of the sleep log: the nights to log (most recent first), what the astronaut
 * just recorded (optimistic, until the server data is refreshed) and the usual hours. Both
 * the "Last night" strip at the top of the Sleep page and the "Log your nights" card read it,
 * so a night confirmed in one shows up confirmed in the other at once.
 *
 * Writes go through the offline outbox (POST /me/measurements, sleep_duration with bedAt /
 * wakeAt, one coalesced write per night; PATCH /preferences for the usual hours). The page
 * data is refreshed once the server acknowledged a night.
 */

export type LogRow = {
  /** "2026-11-15": the night ending that morning (UTC). */
  day: string;
  /** Bed / wake times: recorded, entered, or the usual hours as a suggestion (`unconfirmed`). */
  night: LoggedNight | null;
  status: LogStatus;
  /** Outbox status of a night entered here ("Saving…", "Saved", "Saved locally…"). */
  note: string | null;
  /** Duration of a recorded night without bed / wake times. */
  durationMin?: number | null;
};

type SleepLogState = {
  rows: LogRow[];
  unconfirmed: LogRow[];
  /** Usual hours; null while the astronaut has not set them. */
  usual: SleepSchedule | null;
  /** Usual hours, or the default suggestion when not set. */
  suggestion: SleepSchedule;
  /** `confirm`: the astronaut confirms the night as shown (usual hours or watch reading); else an edit. */
  record(day: string, night: LoggedNight, opts?: { confirm?: boolean }): void;
  /** Saves the usual hours; resolves with the status line to show. */
  saveUsual(next: SleepSchedule): Promise<string>;
};

const Ctx = createContext<SleepLogState | null>(null);

type Saved = { night: LoggedNight; status: "confirmed" | "adjusted"; note: string | null };

export function SleepLogProvider({
  nights,
  schedule,
  now,
  children,
}: {
  /** Nights recorded by GET /me/sleep (one per night). */
  nights: SleepNight[];
  /** Usual hours from the preferences; null while not set. */
  schedule: SleepSchedule | null;
  /** Current instant (server clock). */
  now: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [usual, setUsual] = useState<SleepSchedule | null>(schedule);
  const [saved, setSaved] = useState<Record<string, Saved>>({});

  // Server data changed: a night written here (or elsewhere) was acknowledged.
  useOutboxSynced((acked) => {
    if (acked.some((e) => e.kind === "measurement" && (e.payload as { metric?: string }).metric === "sleep_duration")) {
      router.refresh();
    }
  });

  const suggestion = usual ?? DEFAULT_SLEEP_SCHEDULE;
  const byDay = useMemo(() => {
    const map = new Map<string, SleepNight>();
    for (const n of nights) if (n.durationMin != null) map.set(nightDay(n.wakeAt ?? n.date), n);
    return map;
  }, [nights]);
  const today = nightDay(now);
  const days = logDays(now, usual, 7, byDay.has(today) || !!saved[today]);

  const rows: LogRow[] = days.map((day) => {
    const local = saved[day];
    if (local) return { day, night: local.night, status: local.status, note: local.note };
    const recorded = byDay.get(day);
    const status = logStatus(recorded, usual);
    if (recorded && status !== "unconfirmed") {
      const night: LoggedNight | null =
        recorded.bedAt && recorded.wakeAt
          ? { bedAt: recorded.bedAt, wakeAt: recorded.wakeAt, durationMin: recorded.durationMin ?? 0 }
          : null;
      return { day, night, status, note: null, durationMin: recorded.durationMin };
    }
    return { day, night: templateNight(day, suggestion), status: "unconfirmed", note: null };
  });

  function record(day: string, night: LoggedNight, { confirm = false }: { confirm?: boolean } = {}) {
    const status = confirm || matchesSchedule(night, usual) ? "confirmed" : "adjusted";
    setSaved((s) => ({ ...s, [day]: { night, status, note: "Saving…" } }));
    void queueWrite(
      "measurement",
      {
        metric: "sleep_duration",
        value: night.durationMin,
        unit: "min",
        measuredAt: night.wakeAt,
        origin: "manual",
        source: { kind: "manual", label: confirm ? CONFIRMED_SOURCE : "Manual entry" },
        bedAt: night.bedAt,
        wakeAt: night.wakeAt,
      },
      { coalesceKey: `sleep:${day}` },
    ).then((result: EnqueueResult) =>
      setSaved((s) => (s[day] ? { ...s, [day]: { ...s[day], note: writeStatusMessage(result, "Saved") } } : s)),
    );
  }

  async function saveUsual(next: SleepSchedule): Promise<string> {
    setUsual(next);
    const result = await queueWrite(
      "preferences",
      { settings: { sleepSchedule: next } },
      { coalesceKey: "preferences.sleepSchedule" },
    );
    return writeStatusMessage(result, "Usual hours saved");
  }

  const value: SleepLogState = {
    rows,
    unconfirmed: rows.filter((r) => r.status === "unconfirmed"),
    usual,
    suggestion,
    record,
    saveUsual,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSleepLog(): SleepLogState {
  const value = useContext(Ctx);
  if (!value) throw new Error("useSleepLog must be used inside <SleepLogProvider>");
  return value;
}
