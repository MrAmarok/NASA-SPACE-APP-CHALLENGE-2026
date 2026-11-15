"use client";

import { Lock } from "lucide-react";
import type { PrivacyPrefs } from "./prefs";
import { SettingsRow, SettingsSection } from "./settings-section";
import { SquareSwitch } from "./square-switch";

/** Three plain-language privacy toggles + the offline encryption note. */
export function PrivacySection({
  id,
  prefs,
  sessionLockMinutes,
  onChange,
}: {
  id: string;
  prefs: PrivacyPrefs;
  sessionLockMinutes: number;
  onChange: (key: keyof PrivacyPrefs, value: boolean) => void;
}) {
  const items: { key: keyof PrivacyPrefs; label: string }[] = [
    { key: "questionnairesMedicalOnly", label: "Only the medical team can see my questionnaires" },
    { key: "shareReadinessWithCommand", label: "Share an anonymous summary with command" },
    { key: "sessionLock", label: `Lock the session after ${sessionLockMinutes || 5} min of inactivity` },
  ];

  return (
    <SettingsSection id={id} title="Privacy">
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
        Offline data stays encrypted on this device until it syncs.
      </p>
    </SettingsSection>
  );
}
