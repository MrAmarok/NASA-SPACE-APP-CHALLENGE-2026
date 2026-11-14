"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";

export type PeriodOption = { value: string; label: string };

/**
 * Segmented period selector with configurable options ("24 h / 7 jours / 14 jours",
 * "Aujourd’hui / 14 jours / 30 jours"). Same look as components/ui PeriodSelector,
 * whose options are fixed to 24 h / 7 jours / 30 jours.
 *
 * TODO(backend): the selection is local for now; wire it to the `period` query of the
 * category routes (e.g. GET /me/sleep?nights=14) once the API is plugged.
 */
export function PeriodTabs({
  options,
  defaultValue,
  onChange,
  className,
}: {
  options: PeriodOption[];
  defaultValue: string;
  onChange?: (value: string) => void;
  className?: string;
}) {
  const [current, setCurrent] = useState(defaultValue);
  return (
    <div
      role="radiogroup"
      aria-label="Période affichée"
      className={cn("inline-flex items-center gap-0.5 rounded-md border border-line-subtle bg-surface p-[3px]", className)}
    >
      {options.map((o) => {
        const active = o.value === current;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              setCurrent(o.value);
              onChange?.(o.value);
            }}
            className={cn(
              "h-8 rounded-sm px-3 text-caption-strong transition-colors",
              active ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg-2",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
