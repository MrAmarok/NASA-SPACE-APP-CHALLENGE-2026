"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

type Scale = { min: number; max: number; minLabel: string; maxLabel: string };

/**
 * Figma "ScaleOption" row: big 1–5 buttons with radio-group semantics
 * (roving tabindex, arrow keys / Home / End select) and word anchors under the ends.
 */
export function ScaleOptions({
  scale,
  value,
  onChange,
  labelledBy,
  describedBy,
}: {
  scale: Scale;
  value: number | undefined;
  onChange: (v: number) => void;
  labelledBy: string;
  describedBy?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const values = Array.from({ length: scale.max - scale.min + 1 }, (_, i) => scale.min + i);
  const tabStop = value ?? scale.min;

  const select = (v: number) => {
    onChange(v);
    refs.current[v - scale.min]?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, v: number) => {
    const moves: Record<string, number> = {
      ArrowRight: v + 1,
      ArrowDown: v + 1,
      ArrowLeft: v - 1,
      ArrowUp: v - 1,
      Home: scale.min,
      End: scale.max,
    };
    if (!(e.key in moves)) return;
    e.preventDefault();
    const next = moves[e.key];
    // Wrap around like native radio groups.
    select(next > scale.max ? scale.min : next < scale.min ? scale.max : next);
  };

  const anchor = (v: number) => (v === scale.min ? scale.minLabel : v === scale.max ? scale.maxLabel : null);

  return (
    <div className="flex flex-col gap-2">
      <div role="radiogroup" aria-labelledby={labelledBy} aria-describedby={describedBy} className="flex gap-3">
        {values.map((v) => {
          const checked = v === value;
          const word = anchor(v);
          return (
            <button
              key={v}
              ref={(el) => {
                refs.current[v - scale.min] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={word ? `${v} · ${word}` : String(v)}
              tabIndex={v === tabStop ? 0 : -1}
              onClick={() => onChange(v)}
              onKeyDown={(e) => onKeyDown(e, v)}
              className={cn(
                "flex h-[72px] min-w-0 flex-1 items-center justify-center rounded-md border text-value-lg transition-colors",
                checked
                  ? "border-accent bg-accent text-on-accent"
                  : "border-line bg-surface-2 text-fg hover:border-line-strong hover:bg-surface-3",
              )}
            >
              {v}
            </button>
          );
        })}
      </div>
      <div aria-hidden className="flex justify-between gap-4 text-caption text-fg-3">
        <span>
          {scale.min} · {scale.minLabel}
        </span>
        <span className="text-right">
          {scale.max} · {scale.maxLabel}
        </span>
      </div>
    </div>
  );
}
