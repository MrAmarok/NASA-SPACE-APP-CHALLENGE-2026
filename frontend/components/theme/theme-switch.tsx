"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Theme } from "@/lib/theme";
import { setTheme, useTheme } from "./use-theme";

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun; active: string }[] = [
  // Each option can only be the active one in its own theme, so its "selected" look is keyed
  // on <html data-theme> (CSS variants): the server HTML is right before hydration.
  { value: "dark", label: "Sombre", Icon: Moon, active: "dark:bg-surface-3 dark:text-fg" },
  { value: "light", label: "Clair", Icon: Sun, active: "light:bg-surface light:text-fg light:shadow-sm" },
];

/**
 * Dark / light segmented switch. Icon-only in the sidebar footer and the sign-in header,
 * with labels in Paramètres › Apparence.
 */
export function ThemeSwitch({ withLabels = false, className }: { withLabels?: boolean; className?: string }) {
  const theme = useTheme();
  return (
    <div
      role="radiogroup"
      aria-label="Thème"
      className={cn("inline-flex shrink-0 items-center gap-0.5 rounded-md bg-surface-2 p-0.5", className)}
    >
      {OPTIONS.map(({ value, label, Icon, active }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={theme === value}
          aria-label={withLabels ? undefined : `Thème ${label.toLowerCase()}`}
          title={withLabels ? undefined : `Thème ${label.toLowerCase()}`}
          onClick={() => setTheme(value)}
          className={cn(
            "inline-flex items-center justify-center gap-1.5 rounded-sm text-fg-3 transition-colors hover:text-fg",
            withLabels ? "h-8 px-3 text-caption-strong" : "size-7",
            active,
          )}
        >
          <Icon aria-hidden className="size-3.5" strokeWidth={2} />
          {withLabels && label}
        </button>
      ))}
    </div>
  );
}
