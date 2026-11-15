"use client";

import { Moon, Sun } from "lucide-react";
import { setTheme, useTheme } from "@/components/theme/use-theme";
import { cn } from "@/lib/cn";
import type { Theme } from "@/lib/theme";
import { SettingsRow, SettingsSection } from "./settings-section";

const OPTIONS: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: "dark", label: "Sombre", Icon: Moon },
  { value: "light", label: "Clair", Icon: Sun },
];

/** Dark / light theme. A device preference applied at once, outside the "Enregistrer" flow. */
export function AppearanceSection({ id, tabId }: { id: string; tabId: string }) {
  const theme = useTheme();
  return (
    <SettingsSection id={id} tabId={tabId} title="Apparence" description="Appliquée immédiatement, sur cet appareil uniquement.">
      <ul className="flex flex-col">
        <SettingsRow>
          <span className="min-w-0 flex-1 text-body text-fg">Thème</span>
          <div
            role="radiogroup"
            aria-label="Thème"
            className="inline-flex items-center gap-0.5 rounded-md border border-line-subtle bg-surface p-[3px]"
          >
            {OPTIONS.map(({ value, label, Icon }) => {
              const active = value === theme;
              return (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setTheme(value)}
                  className={cn(
                    "inline-flex h-8 items-center gap-1.5 rounded-sm px-3 text-caption-strong transition-colors",
                    active ? "bg-surface-3 text-fg" : "text-fg-3 hover:text-fg-2",
                  )}
                >
                  <Icon aria-hidden className="size-3.5" />
                  {label}
                </button>
              );
            })}
          </div>
        </SettingsRow>
      </ul>
    </SettingsSection>
  );
}
