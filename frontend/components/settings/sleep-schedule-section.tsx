"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { ClockInput } from "@/components/sleep/clock-input";
import { Field } from "@/components/ui/dialog";
import { formatDurationLong } from "@/lib/format";
import { DEFAULT_SLEEP_SCHEDULE, normalizeClock, sleepMinutes } from "@/lib/sleep-schedule";
import type { SleepSchedule } from "@/lib/types";
import { SettingsSection } from "./settings-section";

/**
 * Usual sleep hours (UTC): the starting point of every night on the Sleep page, where each
 * night is then confirmed or adjusted. Not set yet → suggested 22:00 → 07:00.
 */
export function SleepScheduleSection({
  id,
  schedule,
  onChange,
}: {
  id: string;
  schedule: SleepSchedule | null;
  onChange: (schedule: SleepSchedule | null) => void;
}) {
  const field = useId();
  const shown = schedule ?? DEFAULT_SLEEP_SCHEDULE;
  const bed = normalizeClock(shown.bedtime);
  const wake = normalizeClock(shown.wakeTime);
  const minutes = bed && wake ? sleepMinutes(bed, wake) : null;

  return (
    <SettingsSection
      id={id}
      title="Sleep schedule"
      description="Your usual hours (UTC). Each night starts from them on the Sleep page, where you confirm or adjust it."
    >
      <div className="flex flex-col gap-3 border-t border-line-subtle pt-3">
        {!schedule && (
          <p className="text-body-sm text-fg-2">Not set yet. Suggested hours below.</p>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Bedtime" htmlFor={`${field}-bed`}>
            <ClockInput id={`${field}-bed`} className="w-full" value={shown.bedtime} onChange={(bedtime) => onChange({ ...shown, bedtime })} />
          </Field>
          <Field label="Wake-up" htmlFor={`${field}-wake`}>
            <ClockInput id={`${field}-wake`} className="w-full" value={shown.wakeTime} onChange={(wakeTime) => onChange({ ...shown, wakeTime })} />
          </Field>
        </div>
        {minutes == null ? (
          <p role="alert" className="text-caption text-caution">
            Enter two different 24 h times (HH:MM).
          </p>
        ) : (
          <p className="text-caption text-fg-3">{formatDurationLong(minutes)} of sleep, applied to every night until you adjust it.</p>
        )}
        {!schedule && (
          <Button variant="secondary" size="sm" className="self-start" onClick={() => onChange(DEFAULT_SLEEP_SCHEDULE)}>
            Use these hours
          </Button>
        )}
      </div>
    </SettingsSection>
  );
}
