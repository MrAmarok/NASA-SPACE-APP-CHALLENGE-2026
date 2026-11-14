"use client";

import { useRef, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { SIZE_KEYS, SIZE_NAMES, type SizeKey, type SizePresets } from "./widget-sizes";

/** S / M / L widget size picker (Figma "SizeSelector"), a radio group with arrow-key navigation. */
export function SizeSelector({
  value,
  presets,
  onChange,
  label,
  disabled = false,
}: {
  value: SizeKey;
  presets: SizePresets;
  onChange: (value: SizeKey) => void;
  label: string;
  disabled?: boolean;
}) {
  const refs = useRef<Partial<Record<SizeKey, HTMLButtonElement | null>>>({});
  const enabled = SIZE_KEYS.filter((k) => presets[k] != null);

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step || disabled) return;
    e.preventDefault();
    const next = enabled[(enabled.indexOf(value) + step + enabled.length) % enabled.length];
    onChange(next);
    refs.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-0.5 rounded-sm border border-line-subtle bg-surface p-0.5",
        disabled && "opacity-40",
      )}
    >
      {SIZE_KEYS.map((key) => {
        const preset = presets[key];
        const checked = key === value;
        const unavailable = preset == null;
        return (
          <button
            key={key}
            ref={(el) => {
              refs.current[key] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            aria-label={preset ? `${SIZE_NAMES[key]} (${preset.w} × ${preset.h})` : `${SIZE_NAMES[key]} (indisponible)`}
            title={preset ? `${SIZE_NAMES[key]} · ${preset.w} × ${preset.h} cases` : "Taille indisponible pour ce widget"}
            tabIndex={checked && !disabled ? 0 : -1}
            disabled={disabled || unavailable}
            onClick={() => onChange(key)}
            onKeyDown={onKeyDown}
            className={cn(
              "flex h-[22px] w-7 items-center justify-center rounded-sm border text-caption-strong transition-colors",
              checked ? "border-line bg-surface-3 text-fg" : "border-transparent text-fg-3",
              !checked && !unavailable && !disabled && "hover:text-fg-2",
              unavailable && "line-through opacity-50",
            )}
          >
            {key}
          </button>
        );
      })}
    </div>
  );
}
