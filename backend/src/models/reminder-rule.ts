import { reminderRule } from "../schemas";
import {
  atClock,
  formatClock,
  parseClock,
  utcDayKey,
  utcDayStart,
} from "./calendar";

export const reminderCadences = [
  "daily",
  "every_n_hours",
  "on_wake",
  "weekly",
] as const;
export type ReminderCadence = (typeof reminderCadences)[number];

/** on_wake rules use `time` when set, else this default, until wake detection is wired. */
export const DEFAULT_WAKE_TIME = "07:00";

const weekdayNames = [
  "dimanche",
  "lundi",
  "mardi",
  "mercredi",
  "jeudi",
  "vendredi",
  "samedi",
];

const metricLabels: Record<string, string> = {
  "questionnaire.daily_wellbeing": "Questionnaire fatigue & humeur",
  blood_pressure: "Pression artérielle",
  hydration: "Hydratation",
  sleep_quality: "Qualité du sommeil",
  body_mass: "Masse corporelle",
  body_temperature: "Température corporelle",
  heart_rate: "Fréquence cardiaque",
  respiratory_rate: "Fréquence respiratoire",
  spo2: "SpO₂",
  perceived_exertion: "Effort ressenti",
};

export const defaultMetricLabel = (metric: string): string =>
  metricLabels[metric] ?? metric;

export type ReminderRuleData = {
  id?: string;
  userId: string;
  metric: string;
  label?: string;
  cadence: ReminderCadence;
  everyHours?: number | null;
  time?: string | null;
  window?: { from: string; to: string } | null;
  weekday?: number | null;
  condition?: string | null;
  isMedicalProtocol?: boolean;
  active?: boolean;
  activeSince?: Date;
};

export type ReminderRuleJSON = {
  id: string;
  metric: string;
  label: string;
  cadence: ReminderCadence;
  everyHours?: number;
  time?: string;
  window?: { from: string; to: string };
  weekday?: number;
  sentence: string;
  condition?: string;
  isMedicalProtocol: boolean;
  active: boolean;
};

export type RequestSlot = { slotKey: string; dueAt: Date };

export class ReminderRule {
  public readonly id?: string;
  public readonly userId: string;
  public readonly metric: string;
  public readonly label: string;
  public readonly cadence: ReminderCadence;
  public readonly everyHours: number | null;
  public readonly time: string | null;
  public readonly window: { from: string; to: string } | null;
  public readonly weekday: number | null;
  public readonly condition: string | null;
  public readonly isMedicalProtocol: boolean;
  public readonly active: boolean;
  public readonly activeSince: Date;

  constructor(data: ReminderRuleData) {
    this.id = data.id;
    this.userId = data.userId;
    this.metric = data.metric;
    this.label = data.label?.trim() || defaultMetricLabel(data.metric);
    this.cadence = data.cadence;
    // Only keep the fields that are meaningful for the cadence.
    this.everyHours = data.cadence === "every_n_hours" ? (data.everyHours ?? null) : null;
    this.window = data.cadence === "every_n_hours" ? (data.window ?? null) : null;
    this.weekday = data.cadence === "weekly" ? (data.weekday ?? null) : null;
    this.time = data.cadence === "every_n_hours" ? null : (data.time ?? null);
    this.condition = data.condition ?? null;
    this.isMedicalProtocol = data.isMedicalProtocol ?? false;
    this.active = data.active ?? true;
    this.activeSince = data.activeSince ?? new Date();
  }

  public static fromDatabase(row: typeof reminderRule.$inferSelect): ReminderRule {
    return new ReminderRule({
      id: row.id,
      userId: row.userId,
      metric: row.metric,
      label: row.label,
      cadence: row.cadence as ReminderCadence,
      everyHours: row.everyHours,
      time: row.time,
      window:
        row.windowFrom && row.windowTo
          ? { from: row.windowFrom, to: row.windowTo }
          : null,
      weekday: row.weekday,
      condition: row.condition,
      isMedicalProtocol: row.isMedicalProtocol,
      active: row.active,
      activeSince: row.activeSince,
    });
  }

  /** Returns a validation error, or null when the schedule is consistent. */
  public validate(): string | null {
    if (!reminderCadences.includes(this.cadence)) return "Unknown cadence";
    if (this.time !== null && parseClock(this.time) === null) {
      return "time must be HH:MM";
    }
    switch (this.cadence) {
      case "daily":
        return this.time === null ? "daily rules require a time" : null;
      case "weekly":
        if (this.time === null) return "weekly rules require a time";
        return this.weekday === null || !Number.isInteger(this.weekday) || this.weekday < 0 || this.weekday > 6
          ? "weekly rules require a weekday between 0 (Sunday) and 6 (Saturday)"
          : null;
      case "every_n_hours": {
        if (this.everyHours === null || !Number.isInteger(this.everyHours) || this.everyHours < 1 || this.everyHours > 24) {
          return "every_n_hours rules require everyHours between 1 and 24";
        }
        if (this.window) {
          const from = parseClock(this.window.from);
          const to = parseClock(this.window.to);
          if (from === null || to === null) return "window bounds must be HH:MM";
          if (from >= to) return "window.from must be before window.to";
        }
        return null;
      }
      case "on_wake":
        return null;
    }
  }

  /** Plain-language schedule (V2), e.g. "Tous les jours à 12:00". */
  public sentence(): string {
    switch (this.cadence) {
      case "daily":
        return `Tous les jours à ${this.time}`;
      case "weekly":
        return `Chaque ${weekdayNames[this.weekday ?? 0]} à ${this.time}`;
      case "every_n_hours":
        return this.window
          ? `Toutes les ${this.everyHours} h, de ${this.window.from} à ${this.window.to}`
          : `Toutes les ${this.everyHours} h`;
      case "on_wake":
        return "À chaque réveil (détecté par la montre)";
    }
  }

  /** Why a request was created — snapshotted on each materialized request. */
  public reason(): string {
    const protocol = this.isMedicalProtocol;
    switch (this.cadence) {
      case "daily":
        return protocol
          ? `Mesure quotidienne à ${this.time}.`
          : `Rappel quotidien défini dans vos paramètres (${this.time}).`;
      case "weekly": {
        const when = `${weekdayNames[this.weekday ?? 0]} ${this.time}`;
        return protocol
          ? `Mesure hebdomadaire (${when}).`
          : `Rappel hebdomadaire défini dans vos paramètres (${when}).`;
      }
      case "every_n_hours":
        return this.window
          ? `Rappel toutes les ${this.everyHours} h entre ${this.window.from} et ${this.window.to}.`
          : `Rappel toutes les ${this.everyHours} h.`;
      case "on_wake":
        return protocol
          ? "Mesure au réveil."
          : "Rappel au réveil défini dans vos paramètres.";
    }
  }

  /** Every slot the rule defines on a UTC day, ignoring activity and "now". */
  public slotsOnDay(day: string): RequestSlot[] {
    switch (this.cadence) {
      case "daily":
        return [{ slotKey: day, dueAt: atClock(day, parseClock(this.time!)!) }];
      case "weekly":
        return utcDayStart(day).getUTCDay() === this.weekday
          ? [{ slotKey: day, dueAt: atClock(day, parseClock(this.time!)!) }]
          : [];
      case "on_wake":
        return [
          {
            slotKey: day,
            dueAt: atClock(day, parseClock(this.time ?? DEFAULT_WAKE_TIME)!),
          },
        ];
      case "every_n_hours": {
        const from = parseClock(this.window?.from ?? "00:00")!;
        const to = parseClock(this.window?.to ?? "23:59")!;
        const step = (this.everyHours ?? 24) * 60;
        const slots: RequestSlot[] = [];
        for (let minutes = from; minutes <= to; minutes += step) {
          slots.push({
            slotKey: `${day}T${formatClock(minutes)}`,
            dueAt: atClock(day, minutes),
          });
        }
        return slots;
      }
    }
  }

  /**
   * Slots to materialize for `day` as seen at `now`: nothing for inactive rules
   * or future days, only slots after the rule became active, and — for today —
   * the elapsed slots plus the next upcoming one (so an every-3-hours rule shows
   * one open request at a time instead of the whole day's schedule).
   */
  public slotsToMaterialize(day: string, now: Date): RequestSlot[] {
    if (!this.active) return [];
    const today = utcDayKey(now);
    if (day > today) return [];
    const eligible = this.slotsOnDay(day).filter(
      (slot) => slot.dueAt.getTime() >= this.activeSince.getTime(),
    );
    if (day < today) return eligible;
    const elapsed = eligible.filter((slot) => slot.dueAt.getTime() <= now.getTime());
    const next = eligible.find((slot) => slot.dueAt.getTime() > now.getTime());
    return next ? [...elapsed, next] : elapsed;
  }

  /** True when the two rules would produce different request slots. */
  public scheduleDiffers(other: ReminderRule): boolean {
    return (
      this.metric !== other.metric ||
      this.cadence !== other.cadence ||
      this.everyHours !== other.everyHours ||
      this.time !== other.time ||
      this.weekday !== other.weekday ||
      this.window?.from !== other.window?.from ||
      this.window?.to !== other.window?.to
    );
  }

  public toDatabase() {
    return {
      userId: this.userId,
      metric: this.metric,
      label: this.label,
      cadence: this.cadence,
      everyHours: this.everyHours,
      time: this.time,
      windowFrom: this.window?.from ?? null,
      windowTo: this.window?.to ?? null,
      weekday: this.weekday,
      condition: this.condition,
      isMedicalProtocol: this.isMedicalProtocol,
      active: this.active,
      activeSince: this.activeSince,
    };
  }

  public toJSON(): ReminderRuleJSON {
    return {
      id: this.id ?? "",
      metric: this.metric,
      label: this.label,
      cadence: this.cadence,
      ...(this.everyHours !== null ? { everyHours: this.everyHours } : {}),
      ...(this.time !== null ? { time: this.time } : {}),
      ...(this.window ? { window: this.window } : {}),
      ...(this.weekday !== null ? { weekday: this.weekday } : {}),
      sentence: this.sentence(),
      ...(this.condition ? { condition: this.condition } : {}),
      isMedicalProtocol: this.isMedicalProtocol,
      active: this.active,
    };
  }
}
