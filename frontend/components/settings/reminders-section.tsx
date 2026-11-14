"use client";

import { cn } from "@/lib/cn";
import type { ReminderRule } from "@/lib/types";
import { ReminderEditor } from "./reminder-editor";
import { SettingsRow, SettingsSection } from "./settings-section";
import { SquareSwitch } from "./square-switch";

/** Reminder rules written as plain sentences, each with an on/off toggle. */
export function RemindersSection({
  id,
  tabId,
  rules,
  active,
  onChange,
}: {
  id: string;
  tabId: string;
  rules: ReminderRule[];
  active: Record<string, boolean>;
  onChange: (ruleId: string, value: boolean) => void;
}) {
  return (
    <SettingsSection
      id={id}
      tabId={tabId}
      title="Rappels"
      description="OrVitals vous prévient quand une mesure ou un questionnaire est attendu."
    >
      <ul className="flex flex-col">
        {rules.map((rule) => {
          const on = active[rule.id];
          return (
            <SettingsRow key={rule.id}>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className={cn("text-body-strong", on ? "text-fg" : "text-fg-3")}>{rule.label}</span>
                <span className="text-caption text-fg-2">{rule.sentence}</span>
              </div>
              <SquareSwitch label={`Rappel « ${rule.label} »`} checked={on} onChange={(v) => onChange(rule.id, v)} />
            </SettingsRow>
          );
        })}
      </ul>
      <div className="pt-2">
        {/* POST /me/reminder-rules through the offline outbox. */}
        <ReminderEditor />
      </div>
    </SettingsSection>
  );
}
