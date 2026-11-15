import { describe, expect, test } from "bun:test";
import { metricCatalog } from "../services/interface-data";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../services/metric-math";
import {
  buildScenario,
  CREW,
  heartRateSlots,
  historyStart,
  ENV_CHANNELS,
  MOCK_NOW,
  scenarioClock,
  SEED_ANONYMOUS_ID,
  SLEEP_NIGHTS_MIN,
} from "./scenario";

const now = new Date("2026-12-01T09:30:42Z");
const userIds = Object.fromEntries(CREW.map((member) => [member.code, `user-${member.code}`]));
const scenario = buildScenario({ now, userIds });
const props = (row: (typeof scenario.rows)[number]) => (row.properties ?? {}) as Record<string, unknown>;
const of = (code: string, name: string, metric?: string) =>
  scenario.rows.filter(
    (row) =>
      row.userId === userIds[code] && row.name === name && (metric === undefined || row.metric === metric),
  );

describe("scenarioClock", () => {
  test("maps the mock instant onto the seed minute", () => {
    const clock = scenarioClock(now);
    expect(clock.now.toISOString()).toBe("2026-12-01T09:30:00.000Z");
    expect(clock.at(MOCK_NOW).toISOString()).toBe("2026-12-01T09:30:00.000Z");
    expect(clock.at("2026-11-14T14:05:30Z").toISOString()).toBe("2026-12-01T09:29:30.000Z");
  });
});

describe("buildScenario", () => {
  test("every crew profile has data for each personal frontend screen", () => {
    for (const { code } of CREW) {
      for (const metric of ["heart_rate", "spo2", "respiratory_rate"]) {
        expect(of(code, "measurement.aggregate", metric)).toHaveLength(56);
      }
      const nights = of(code, "measurement", "sleep_duration");
      expect(nights.length).toBeGreaterThanOrEqual(150);
      expect(new Set(nights.map((row) => props(row).wakeAt)).size).toBe(nights.length);
      for (const row of nights) {
        expect(Date.parse(String(props(row).wakeAt)) - Date.parse(String(props(row).bedAt))).toBe(row.value! * MINUTE_MS);
      }
      expect(of(code, "forecast", "sleep_duration")).toHaveLength(3);
      expect(of(code, "questionnaire.daily_wellbeing").length).toBeGreaterThanOrEqual(4);
      for (const metric of ["hydration", "blood_pressure", "body_mass", "recovery_hr_1min", "perceived_exertion", "sleep_quality"]) {
        expect(of(code, "measurement", metric).length).toBeGreaterThan(0);
      }
      expect(of(code, "measurement", "radiation_dose_cumulative")).toHaveLength(42);
      expect(of(code, "measurement", "radiation_dose_rate").length).toBeGreaterThanOrEqual(47);
    }
  });
  test("mission started 42 d 13 h 22 before the anchor", () => {
    expect(scenario.anchor.getTime() - scenario.startedAt.getTime()).toBe(
      42 * DAY_MS + 13 * HOUR_MS + 22 * MINUTE_MS,
    );
    const mission = scenario.rows.find((row) => row.name === "mission.started");
    expect(props(mission!).name).toBe("ARTEMIS-5");
  });

  test("every row is owned by the seed, typed and never in the future (except forecasts)", () => {
    for (const row of scenario.rows) {
      expect(row.anonymousId).toBe(SEED_ANONYMOUS_ID);
      expect(row.missionId).toBe("artemis-5");
      expect(typeof props(row).origin).toBe("string");
      expect((row.createdAt as Date).getTime()).toBeLessThanOrEqual(scenario.anchor.getTime());
      if (row.name !== "forecast") {
        expect((row.occurredAt as Date).getTime()).toBeLessThanOrEqual(scenario.anchor.getTime());
      }
      if (row.metric) {
        expect(Object.keys(metricCatalog)).toContain(row.metric);
        expect(row.unit).toBe(metricCatalog[row.metric].unit);
      }
    }
  });

  test("Elena's latest vitals mirror the mock", () => {
    const latest = (metric: string) =>
      of("AX-01", "measurement", metric).sort(
        (a, b) => (b.occurredAt as Date).getTime() - (a.occurredAt as Date).getTime(),
      )[0];
    expect(latest("heart_rate").value).toBe(74);
    expect((latest("heart_rate").occurredAt as Date).getTime()).toBe(scenario.anchor.getTime() - 30_000);
    expect(latest("spo2").value).toBe(97);
    expect(latest("respiratory_rate").value).toBe(14);
    const suspect = of("AX-01", "measurement", "heart_rate").find((row) => props(row).quality === "suspect");
    expect(suspect?.value).toBe(112);
    const missing = of("AX-01", "measurement", "blood_pressure").find((row) => props(row).quality === "missing");
    expect(missing?.value).toBeNull();
    const bp = latest("blood_pressure");
    expect(props(bp).quality).toBe("missing");
  });

  test("heart-rate aggregates reproduce the mock 7-day series", () => {
    const aggregates = of("AX-01", "measurement.aggregate", "heart_rate").sort(
      (a, b) => (a.occurredAt as Date).getTime() - (b.occurredAt as Date).getTime(),
    );
    expect(aggregates.map((row) => row.value)).toEqual(heartRateSlots().values);
    expect(aggregates.filter((row) => props(row).annotation)).toHaveLength(1);
    const gaps = aggregates.slice(1).map((row, i) => (row.occurredAt as Date).getTime() - (aggregates[i].occurredAt as Date).getTime());
    expect(new Set(gaps)).toEqual(new Set([3 * HOUR_MS]));
  });

  test("14 nights with the mock statistics", () => {
    const nights = of("AX-01", "measurement", "sleep_duration")
      .filter((row) => !props(row).historicalDemo);
    expect(nights.map((row) => row.value)).toEqual(SLEEP_NIGHTS_MIN);
    const values = SLEEP_NIGHTS_MIN;
    expect(Math.round(values.reduce((a, b) => a + b) / values.length)).toBe(379);
    expect(values.slice(-5).reduce((a, b) => a + b) / 5).toBe(312);
    const last = nights[nights.length - 1];
    expect(Date.parse(String(props(last).wakeAt)) - Date.parse(String(props(last).bedAt))).toBe(312 * MINUTE_MS);
  });

  test("hydration today totals 1.2 L, dose reaches 18.4 mGy", () => {
    const todayFrom = scenarioClock(now).at("2026-11-14T00:00:00Z").getTime();
    const hydration = of("AX-01", "measurement", "hydration").filter(
      (row) => new Date(row.occurredAt!).getTime() >= todayFrom,
    );
    expect(hydration.reduce((sum, row) => sum + (row.value ?? 0), 0)).toBe(1200);
    const dose = of("AX-01", "measurement", "radiation_dose_cumulative");
    expect(dose).toHaveLength(42);
    expect(Math.max(...dose.map((row) => row.value ?? 0))).toBe(18.4);
  });

  test("body mass and hydration histories cover the past days for the Activity charts", () => {
    const clock = scenarioClock(now);
    const todayFrom = clock.at("2026-11-14T00:00:00Z").getTime();
    const dayOf = (row: { occurredAt?: Date | null }) =>
      Math.floor((new Date(row.occurredAt!).getTime() - clock.at("2026-10-03T00:00:00Z").getTime()) / DAY_MS);
    for (const { code } of CREW) {
      const mass = of(code, "measurement", "body_mass");
      // Most days have a weigh-in, several of them twice; none is in the future.
      expect(new Set(mass.map(dayOf)).size).toBeGreaterThanOrEqual(35);
      expect(mass.length).toBeGreaterThan(new Set(mass.map(dayOf)).size + 20);
      expect(mass.every((row) => new Date(row.occurredAt!).getTime() <= clock.now.getTime())).toBe(true);

      const past = of(code, "measurement", "hydration").filter((row) => new Date(row.occurredAt!).getTime() < todayFrom);
      const totals = new Map<number, number>();
      for (const row of past) totals.set(dayOf(row), (totals.get(dayOf(row)) ?? 0) + (row.value ?? 0));
      expect(totals.size).toBe(42);
      const mean = [...totals.values()].reduce((a, b) => a + b, 0) / totals.size;
      expect(mean).toBeGreaterThan(2000);
      expect(mean).toBeLessThan(3000);
      // Real spread around the 2.5 L goal: some days under it, some over.
      expect([...totals.values()].some((ml) => ml < 2500)).toBe(true);
      expect([...totals.values()].some((ml) => ml >= 2500)).toBe(true);
    }
  });

  test("other crew members have latest vitals, status and devices", () => {
    for (const code of ["AX-02", "AX-03", "AX-04", "AX-05", "AX-06"]) {
      expect(of(code, "measurement", "heart_rate").length).toBeGreaterThan(0);
      expect(of(code, "crew.status")).toHaveLength(1);
      expect(of(code, "device.status")).toHaveLength(4);
    }
    expect(props(of("AX-03", "crew.status")[0]).status).toBe("critical");
    expect(of("AX-03", "measurement", "spo2")[0].value).toBe(91);
  });

  test("environment covers 4 modules and the airlock goes silent", () => {
    const env = scenario.rows.filter((row) => row.userId === null && row.name === "measurement");
    expect(new Set(env.map((row) => props(row).module))).toEqual(
      new Set(["laboratory", "habitat", "node_2", "airlock"]),
    );
    const airlockMissing = env.filter(
      (row) => props(row).module === "airlock" && props(row).quality === "missing",
    );
    expect(airlockMissing.map((row) => row.metric).sort()).toEqual(["co2", "humidity"]);
    expect(env.some((row) => row.unit === "C")).toBe(false);
  });

  test("skips crew members without a user id", () => {
    const partial = buildScenario({ now, userIds: { "AX-01": "user-AX-01" } });
    expect(partial.rows.some((row) => row.userId && row.userId !== "user-AX-01")).toBe(false);
    expect(partial.rows.filter((row) => row.name === "crew.status")).toHaveLength(1);
  });

  test("five calendar months are clamped at month ends", () => {
    expect(historyStart(new Date("2026-07-31T12:00:00Z")).toISOString()).toBe("2026-02-28T12:00:00.000Z");
  });

  test("sleep and shared environment histories cover five months without duplicate samples", () => {
    const start = historyStart(scenario.anchor).getTime();
    for (const { code } of CREW) {
      const times = of(code, "measurement", "sleep_duration")
        .map((row) => (row.occurredAt as Date).getTime()).sort((a, b) => a - b);
      expect(times[0]).toBeGreaterThanOrEqual(start);
      expect(times[0] - start).toBeLessThan(DAY_MS);
      for (let i = 1; i < times.length; i++) {
        expect(times[i] - times[i - 1]).toBeGreaterThan(23 * HOUR_MS);
        expect(times[i] - times[i - 1]).toBeLessThan(25 * HOUR_MS);
      }
    }
    for (const channel of ENV_CHANNELS) {
      const rows = scenario.rows.filter((row) => row.name === "measurement"
        && row.metric === channel.metric && props(row).module === channel.module
        && props(row).quality === "valid");
      const times = rows.map((row) => (row.occurredAt as Date).getTime()).sort((a, b) => a - b);
      expect(times[0]).toBeGreaterThanOrEqual(start);
      expect(times[0] - start).toBeLessThan(15 * MINUTE_MS);
      expect(rows.every((row) => row.userId === null && row.missionId === "artemis-5")).toBe(true);
      expect(new Set(times).size).toBe(times.length);
      for (let i = 1; i < times.length; i++) expect(times[i] - times[i - 1]).toBe(15 * MINUTE_MS);
    }
  });
});
