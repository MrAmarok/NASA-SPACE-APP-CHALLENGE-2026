"use client";

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { clockOf, nightFromClock, normalizeClock, type LoggedNight } from "@/lib/sleep-schedule";
import type { SleepSchedule } from "@/lib/types";
import { ClockInput } from "./clock-input";

/** Inline bed / wake form for one night (24 h, UTC). Starts from the night's times, else the suggestion. */
export function NightEditForm({
  day,
  night,
  suggestion,
  onSave,
  onCancel,
}: {
  day: string;
  night: LoggedNight | null;
  suggestion: SleepSchedule;
  onSave: (night: LoggedNight) => void;
  onCancel: () => void;
}) {
  const field = useId();
  const [draft, setDraft] = useState(
    night ? { bedtime: clockOf(night.bedAt), wakeTime: clockOf(night.wakeAt) } : { ...suggestion },
  );
  const [error, setError] = useState<string | null>(null);

  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const bed = normalizeClock(draft.bedtime);
        const wake = normalizeClock(draft.wakeTime);
        const next = bed && wake ? nightFromClock(day, bed, wake) : null;
        if (!next) {
          setError("Enter a bedtime and a wake-up time that differ (24 h, UTC).");
          return;
        }
        onSave(next);
      }}
    >
      <label className="flex flex-col gap-1.5" htmlFor={`${field}-bed`}>
        <span className="text-caption-strong text-fg-2">Bedtime (UTC)</span>
        <ClockInput id={`${field}-bed`} value={draft.bedtime} onChange={(bedtime) => setDraft((d) => ({ ...d, bedtime }))} />
      </label>
      <label className="flex flex-col gap-1.5" htmlFor={`${field}-wake`}>
        <span className="text-caption-strong text-fg-2">Wake-up (UTC)</span>
        <ClockInput id={`${field}-wake`} value={draft.wakeTime} onChange={(wakeTime) => setDraft((d) => ({ ...d, wakeTime }))} />
      </label>
      <Button type="submit" size="sm">
        Save
      </Button>
      <Button type="button" size="sm" variant="secondary" onClick={onCancel}>
        Cancel
      </Button>
      {error && (
        <p role="alert" className="w-full text-caption text-caution">
          {error}
        </p>
      )}
    </form>
  );
}
