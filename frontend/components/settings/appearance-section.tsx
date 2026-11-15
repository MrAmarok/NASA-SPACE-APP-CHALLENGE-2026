"use client";

import { ThemeSwitch } from "@/components/theme/theme-switch";
import { SettingsRow, SettingsSection } from "./settings-section";

/** Dark / light theme. A device preference applied at once, outside the "Enregistrer" flow. */
export function AppearanceSection({ id }: { id: string }) {
  return (
    <SettingsSection id={id} title="Apparence" description="Appliquée immédiatement, sur cet appareil uniquement.">
      <ul className="flex flex-col">
        <SettingsRow>
          <span className="min-w-0 flex-1 text-body text-fg">Thème</span>
          <ThemeSwitch withLabels />
        </SettingsRow>
      </ul>
    </SettingsSection>
  );
}
