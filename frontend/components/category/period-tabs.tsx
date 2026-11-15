"use client";

import { usePeriodNavigation } from "@/lib/use-period";
import { cn } from "@/lib/cn";

export type PeriodOption = { value: string; label: string };

/**
 * Segmented period selector with configurable options ("24 h / 7 days / 14 days",
 * "Today / 14 days / 30 days"). Same look as components/ui PeriodSelector,
 * whose options are fixed to 24 h / 7 days / 30 days.
 *
 * The URL carries the selection so server components reload the selected range.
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
  const { current, select } = usePeriodNavigation(defaultValue, options.map((option) => option.value));
  return (
    <div
      role="radiogroup"
      aria-label="Displayed period"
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
              select(o.value);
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
