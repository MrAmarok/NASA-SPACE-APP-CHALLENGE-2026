import { describe, expect, test } from "bun:test";
import { ReminderRule } from "./reminder-rule";

const activeSince = new Date("2026-11-01T00:00:00Z");
const now = new Date("2026-11-14T14:06:00Z");
const keys = (rule: ReminderRule, day: string, at = now) =>
  rule.slotsToMaterialize(day, at).map((slot) => slot.slotKey);

describe("ReminderRule validation and wording", () => {
  test("requires the fields of each cadence", () => {
    expect(new ReminderRule({ userId: "u", metric: "hydration", cadence: "daily" }).validate()).toContain("time");
    expect(new ReminderRule({ userId: "u", metric: "body_mass", cadence: "weekly", time: "07:00" }).validate()).toContain("weekday");
    expect(new ReminderRule({ userId: "u", metric: "hydration", cadence: "every_n_hours" }).validate()).toContain("everyHours");
    expect(
      new ReminderRule({ userId: "u", metric: "hydration", cadence: "every_n_hours", everyHours: 3, window: { from: "20:00", to: "08:00" } }).validate(),
    ).toContain("window");
    expect(new ReminderRule({ userId: "u", metric: "spo2", cadence: "daily", time: "25:00" }).validate()).toContain("HH:MM");
    expect(new ReminderRule({ userId: "u", metric: "sleep_quality", cadence: "on_wake" }).validate()).toBeNull();
  });

  test("builds the plain-language sentence and default label", () => {
    const hydration = new ReminderRule({ userId: "u", metric: "hydration", cadence: "every_n_hours", everyHours: 3, window: { from: "08:00", to: "20:00" } });
    expect(hydration.sentence()).toBe("Toutes les 3 h, de 08:00 à 20:00");
    expect(hydration.label).toBe("Hydratation");
    expect(new ReminderRule({ userId: "u", metric: "body_mass", cadence: "weekly", weekday: 1, time: "07:00" }).sentence()).toBe("Chaque lundi à 07:00");
    expect(new ReminderRule({ userId: "u", metric: "blood_pressure", cadence: "daily", time: "15:00", isMedicalProtocol: true }).reason()).toBe("Mesure quotidienne à 15:00.");
  });

  test("drops the fields that do not belong to the cadence", () => {
    const rule = new ReminderRule({ userId: "u", metric: "spo2", cadence: "daily", time: "09:00", everyHours: 3, weekday: 2 });
    expect(rule.toJSON()).not.toHaveProperty("everyHours");
    expect(rule.toJSON()).not.toHaveProperty("weekday");
  });
});

describe("ReminderRule.slotsToMaterialize", () => {
  const daily = new ReminderRule({ userId: "u", metric: "blood_pressure", cadence: "daily", time: "15:00", activeSince });
  const hydration = new ReminderRule({
    userId: "u",
    metric: "hydration",
    cadence: "every_n_hours",
    everyHours: 3,
    window: { from: "09:00", to: "21:00" },
    activeSince,
  });

  test("a daily rule yields one slot per day, keyed by the day", () => {
    const slots = daily.slotsToMaterialize("2026-11-14", now);
    expect(slots).toHaveLength(1);
    expect(slots[0].slotKey).toBe("2026-11-14");
    expect(slots[0].dueAt.toISOString()).toBe("2026-11-14T15:00:00.000Z");
  });

  test("every_n_hours yields the elapsed slots plus the next upcoming one today", () => {
    expect(keys(hydration, "2026-11-14")).toEqual([
      "2026-11-14T09:00",
      "2026-11-14T12:00",
      "2026-11-14T15:00",
    ]);
    expect(keys(hydration, "2026-11-13")).toHaveLength(5);
  });

  test("is deterministic, so repeated materialization targets the same keys", () => {
    const later = new Date("2026-11-14T14:30:00Z");
    expect(keys(hydration, "2026-11-14", later)).toEqual(keys(hydration, "2026-11-14"));
  });

  test("never creates slots before the rule was active, for future days or inactive rules", () => {
    const fresh = new ReminderRule({ userId: "u", metric: "blood_pressure", cadence: "daily", time: "12:00", activeSince: new Date("2026-11-14T13:00:00Z") });
    expect(fresh.slotsToMaterialize("2026-11-14", now)).toHaveLength(0);
    expect(daily.slotsToMaterialize("2026-11-15", now)).toHaveLength(0);
    const off = new ReminderRule({ userId: "u", metric: "blood_pressure", cadence: "daily", time: "15:00", activeSince, active: false });
    expect(off.slotsToMaterialize("2026-11-14", now)).toHaveLength(0);
  });

  test("weekly rules only fire on their weekday", () => {
    const monday = new ReminderRule({ userId: "u", metric: "body_mass", cadence: "weekly", weekday: 1, time: "07:00", activeSince });
    expect(keys(monday, "2026-11-09")).toEqual(["2026-11-09"]);
    expect(keys(monday, "2026-11-10")).toEqual([]);
  });
});
