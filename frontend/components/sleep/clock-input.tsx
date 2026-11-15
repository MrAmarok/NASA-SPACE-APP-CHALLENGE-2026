"use client";

import { inputClasses } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { normalizeClock } from "@/lib/sleep-schedule";

/** The shared field look without its full width: 24 h times are short (cn does not merge classes). */
const BASE = inputClasses.replace(/\bw-full\b/, "");

/**
 * 24 h "HH:MM" time field. `<input type="time">` follows the browser locale (AM / PM in
 * en-US); the station clock is always 24 h UTC. Typing "2230" or "7:30" is normalized on blur.
 */
export function ClockInput({
  id,
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
  "aria-label"?: string;
}) {
  const valid = normalizeClock(value) != null;
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      spellCheck={false}
      placeholder="HH:MM"
      maxLength={5}
      data-clock=""
      aria-label={ariaLabel}
      aria-invalid={!valid}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e) => {
        const clock = normalizeClock(e.target.value);
        if (clock && clock !== e.target.value) onChange(clock);
      }}
      className={cn(BASE, "font-mono tabular-nums", !valid && "border-caution", className ?? "w-24")}
    />
  );
}
