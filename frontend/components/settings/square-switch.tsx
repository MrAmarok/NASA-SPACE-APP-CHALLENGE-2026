"use client";

import { cn } from "@/lib/cn";

/**
 * Squared, sober toggle from the Figma "Switch" component (34×18, 14 px knob).
 * Local variant: the shared components/ui Switch is pill-shaped.
 */
export function SquareSwitch({
  checked,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "inline-flex h-[18px] w-[34px] shrink-0 items-center rounded-sm border p-px transition-colors",
        checked ? "border-accent bg-accent" : "border-line bg-surface-3 hover:border-line-strong",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "size-3.5 rounded-[1px] transition-transform motion-reduce:transition-none",
          checked ? "translate-x-4 bg-on-accent" : "translate-x-0 bg-fg-3",
        )}
      />
    </button>
  );
}
