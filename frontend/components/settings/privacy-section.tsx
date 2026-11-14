"use client";

import { Lock } from "lucide-react";
import type { PrivacyPrefs } from "./prefs";
import { SettingsRow, SettingsSection } from "./settings-section";
import { SquareSwitch } from "./square-switch";

/** Three plain-language privacy toggles + the offline encryption note. */
export function PrivacySection({
  id,
  tabId,
  prefs,
  sessionLockMinutes,
  onChange,
}: {
  id: string;
  tabId: string;
  prefs: PrivacyPrefs;
  sessionLockMinutes: number;
  onChange: (key: keyof PrivacyPrefs, value: boolean) => void;
}) {
  const items: { key: keyof PrivacyPrefs; label: string }[] = [
    { key: "questionnairesMedicalOnly", label: "Seule l’équipe médicale peut voir mes questionnaires" },
    { key: "shareReadinessWithCommand", label: "Partager un résumé anonyme avec le commandement" },
    { key: "sessionLock", label: `Verrouiller la session après ${sessionLockMinutes || 5} min sans activité` },
  ];

  return (
    <SettingsSection id={id} tabId={tabId} title="Confidentialité">
      <ul className="flex flex-col">
        {items.map((item) => (
          <SettingsRow key={item.key}>
            <span className="min-w-0 flex-1 text-body text-fg">{item.label}</span>
            <SquareSwitch label={item.label} checked={prefs[item.key]} onChange={(v) => onChange(item.key, v)} />
          </SettingsRow>
        ))}
      </ul>
      <p className="flex items-start gap-1.5 pt-2 text-caption text-fg-3">
        <Lock className="mt-px size-3.5 shrink-0" aria-hidden />
        Les données hors ligne restent chiffrées sur cet appareil jusqu’à leur synchronisation.
      </p>
    </SettingsSection>
  );
}
