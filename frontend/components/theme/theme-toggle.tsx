"use client";

import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/cn";
import { setTheme, useTheme } from "./use-theme";

/**
 * Sun / moon button switching between the dark and light themes. Both icons are rendered
 * and picked by CSS on <html data-theme>, so the server HTML is right before hydration.
 */
export function ThemeToggle({ className }: { className?: string }) {
  const theme = useTheme();
  const next = theme === "light" ? "dark" : "light";
  const label = next === "light" ? "Passer au thème clair" : "Passer au thème sombre";
  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-line-subtle bg-surface-2 text-fg-2 transition-colors hover:bg-surface-3 hover:text-fg [&_svg]:size-4",
        className,
      )}
    >
      <Sun aria-hidden className="light:hidden" />
      <Moon aria-hidden className="hidden light:block" />
    </button>
  );
}
