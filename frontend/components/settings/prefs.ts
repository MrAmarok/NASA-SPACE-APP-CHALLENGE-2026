import type { DashboardWidget, ReminderRule, SleepSchedule, UserSettings, WidgetCatalogItem } from "@/lib/types";
import { sizeKeyOf, sizePresets, type SizeKey } from "./widget-sizes";

export type WidgetPref = { visible: boolean; size: SizeKey };

export type PrivacyPrefs = {
  /** questionnaireVisibility === "me_and_medical_team" */
  questionnairesMedicalOnly: boolean;
  shareReadinessWithCommand: boolean;
  /** sessionLockMinutes > 0 */
  sessionLock: boolean;
};

/** Editable copy of the settings screen; compared with the last saved copy to count unsaved changes. */
export type Prefs = {
  widgets: Record<string, WidgetPref>;
  reminders: Record<string, boolean>;
  privacy: PrivacyPrefs;
  /** Usual sleep hours; null while not set. */
  sleepSchedule: SleepSchedule | null;
};

export function initialPrefs({
  catalog,
  layout,
  rules,
  settings,
}: {
  catalog: WidgetCatalogItem[];
  layout: DashboardWidget[];
  rules: ReminderRule[];
  settings: UserSettings;
}): Prefs {
  const widgets: Record<string, WidgetPref> = {};
  for (const item of catalog) {
    const placed = layout.find((w) => w.id === item.id);
    widgets[item.id] = {
      visible: placed?.visible ?? false,
      size: sizeKeyOf(sizePresets(item), placed ?? item.default),
    };
  }
  return {
    widgets,
    reminders: Object.fromEntries(rules.map((r) => [r.id, r.active])),
    privacy: {
      questionnairesMedicalOnly: settings.privacy.questionnaireVisibility === "me_and_medical_team",
      shareReadinessWithCommand: settings.privacy.shareReadinessWithCommand,
      sessionLock: settings.privacy.sessionLockMinutes > 0,
    },
    sleepSchedule: settings.sleepSchedule,
  };
}

/** Number of individual settings that differ from the saved state. */
export function countChanges(saved: Prefs, draft: Prefs): number {
  let n = 0;
  for (const [id, w] of Object.entries(draft.widgets)) {
    const s = saved.widgets[id];
    if (!s || s.visible !== w.visible) n += 1;
    if (!s || s.size !== w.size) n += 1;
  }
  for (const [id, active] of Object.entries(draft.reminders)) {
    if (saved.reminders[id] !== active) n += 1;
  }
  for (const key of Object.keys(draft.privacy) as (keyof PrivacyPrefs)[]) {
    if (saved.privacy[key] !== draft.privacy[key]) n += 1;
  }
  if (saved.sleepSchedule?.bedtime !== draft.sleepSchedule?.bedtime) n += 1;
  if (saved.sleepSchedule?.wakeTime !== draft.sleepSchedule?.wakeTime) n += 1;
  return n;
}
