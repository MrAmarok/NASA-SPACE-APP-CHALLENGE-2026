"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import type { Period } from "@/lib/types";
import { usePeriodNavigation } from "@/lib/use-period";

const PERIODS: { value: Exclude<Period, "custom">; label: string }[] = [
  { value: "24h", label: "24 h" },
  { value: "7d", label: "7 jours" },
  { value: "30d", label: "30 jours" },
];

/** Segmented period selector backed by the page's period query parameter. */
export function PeriodSelector({
  value,
  defaultValue = "7d",
  onChange,
  className,
}: {
  value?: Exclude<Period, "custom">;
  defaultValue?: Exclude<Period, "custom">;
  onChange?: (p: Exclude<Period, "custom">) => void;
  className?: string;
}) {
  const { current: selected, select } = usePeriodNavigation(defaultValue, PERIODS.map((period) => period.value));
  const current = value ?? selected;
  return (
    <div
      role="radiogroup"
      aria-label="Période affichée"
      className={cn("inline-flex items-center gap-0.5 rounded-md border border-line-subtle bg-surface p-[3px]", className)}
    >
      {PERIODS.map((p) => {
        const active = p.value === current;
        return (
          <button
            key={p.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => {
              select(p.value);
              onChange?.(p.value);
            }}
            className={cn(
              "h-8 rounded-sm px-3 text-caption-strong transition-colors",
              active ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg-2",
            )}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

/** Accessible toggle switch. */
export function Switch({
  checked,
  defaultChecked = false,
  onChange,
  label,
  className,
}: {
  checked?: boolean;
  defaultChecked?: boolean;
  onChange?: (v: boolean) => void;
  label: string;
  className?: string;
}) {
  const [internal, setInternal] = useState(defaultChecked);
  const on = checked ?? internal;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        setInternal(!on);
        onChange?.(!on);
      }}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors",
        on ? "bg-accent" : "bg-surface-3",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "inline-block size-4 rounded-full bg-fg transition-transform",
          on ? "translate-x-[18px]" : "translate-x-0.5",
        )}
      />
    </button>
  );
}
