import { describe, expect, test } from "bun:test";
import { DataRequest } from "../models/data-request";
import { metricCatalog } from "../services/interface-data";
import { DAY_MS, HOUR_MS, MINUTE_MS } from "../services/metric-math";
import { sleepForecast } from "../services/sleep-forecast";
import {
  CREW,
  CREW_STATUS,
  DASHBOARDS,
  FINAL_DOSE_MGY,
  OPEN_TODAY,
  PERSONAS,
  PREFERENCES,
  WIDGET_BOUNDS,
} from "./crew";
import { buildDomainPlan } from "./plan";
import { AIRLOCK_SILENT_MS, buildScenario, ENV_CHANNELS, SEED_ANONYMOUS_ID } from "./scenario";

const now = new Date("2026-12-01T09:30:42Z");
const userIds = Object.fromEntries(CREW.map((member) => [member.code, `user-${member.code}`]));
const scenario = buildScenario({ now, userIds });
const plan = buildDomainPlan(scenario, userIds);
const anchor = scenario.anchor.getTime();
const props = (row: (typeof scenario.rows)[number]) => (row.properties ?? {}) as Record<string, unknown>;
const time = (row: { occurredAt?: Date | null }) => new Date(row.occurredAt!).getTime();
const of = (code: string, name: string, metric?: string) =>
  scenario.rows.filter(
    (row) => row.userId === userIds[code] && row.name === name && (metric === undefined || row.metric === metric),
  );
const valid = (rows: typeof scenario.rows) => rows.filter((row) => props(row).quality === "valid");
const latest = (code: string, metric: string) =>
  valid(of(code, "measurement", metric)).sort((a, b) => time(b) - time(a))[0];
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const today = dayKey(anchor);
const dailyTotals = (rows: typeof scenario.rows) => {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(dayKey(time(row)), (totals.get(dayKey(time(row))) ?? 0) + (row.value ?? 0));
  return totals;
};

/** Latest values of the live simulation (simulation/src/catalogue.ts CREW_BASELINES). */
const SIMULATION_BASELINES: Record<string, [number, number, number]> = {
  "AX-01": [74, 97, 14],
  "AX-02": [66, 98, 13],
  "AX-03": [88, 91, 17],
  "AX-04": [70, 98, 14],
  "AX-05": [79, 97, 15],
};

describe("crew", () => {
  test("five astronauts with their roles, emails and badges", () => {
    expect(CREW.map((member) => `${member.code} ${member.firstname} ${member.lastname} ${member.role}`)).toEqual([
      "AX-01 Elena Vasquez Commander",
      "AX-02 Kenji Mori Pilot",
      "AX-03 Amara Okafor Medical officer",
      "AX-04 Lukas Brandt Systems engineer",
      "AX-05 Sofia Lindqvist Mission specialist",
    ]);
    for (const member of CREW) {
      expect(member.email).toBe(`${member.code.toLowerCase()}@artemis-5.astra.local`);
      expect(member.badgeUid).toBe(`ARTEMIS5-${member.code}`);
    }
  });
});

describe("buildScenario", () => {
  test("mission day 120: started exactly 120 days before the anchor", () => {
    expect(scenario.anchor.toISOString()).toBe("2026-12-01T09:30:00.000Z");
    expect(anchor - scenario.startedAt.getTime()).toBe(120 * DAY_MS);
    const mission = scenario.rows.find((row) => row.name === "mission.started");
    expect(props(mission!).name).toBe("ARTEMIS-5");
    expect(time(mission!)).toBe(scenario.startedAt.getTime());
  });

  test("every row is owned by the seed, typed and never in the future (except forecasts)", () => {
    for (const row of scenario.rows) {
      expect(row.anonymousId).toBe(SEED_ANONYMOUS_ID);
      expect(row.missionId).toBe("artemis-5");
      expect(typeof props(row).origin).toBe("string");
      expect((row.createdAt as Date).getTime()).toBeLessThanOrEqual(anchor);
      if (row.name !== "forecast") {
        expect(time(row)).toBeLessThanOrEqual(anchor);
        expect(time(row)).toBeGreaterThanOrEqual(scenario.startedAt.getTime());
      }
      if (row.metric) {
        expect(Object.keys(metricCatalog)).toContain(row.metric);
        expect(row.unit).toBe(metricCatalog[row.metric].unit);
      }
    }
  });

  test("stays within the row budget", () => {
    expect(scenario.rows.length).toBeGreaterThan(60_000);
    expect(scenario.rows.length).toBeLessThan(600_000);
    expect(new Set(scenario.rows.map((row) => `${row.id}|${time(row)}`)).size).toBe(scenario.rows.length);
  });

  test("is deterministic", () => {
    const again = buildScenario({ now, userIds });
    expect(again.rows.length).toBe(scenario.rows.length);
    expect(again.rows).toEqual(scenario.rows);
    expect(buildDomainPlan(again, userIds)).toEqual(plan);
  });

  test("the latest vitals equal the live simulation baselines", () => {
    for (const { code } of CREW) {
      const [heartRate, spo2, respiratoryRate] = SIMULATION_BASELINES[code];
      expect(PERSONAS[code].latest).toEqual({ heartRate, spo2, respiratoryRate });
      expect(latest(code, "heart_rate").value).toBe(heartRate);
      expect(latest(code, "spo2").value).toBe(spo2);
      expect(latest(code, "respiratory_rate").value).toBe(respiratoryRate);
      expect(anchor - time(latest(code, "heart_rate"))).toBeLessThanOrEqual(10 * MINUTE_MS);
    }
  });

  test("vital series cover the 120 days: hourly / 3-hourly aggregates, then raw readings", () => {
    const start = scenario.startedAt.getTime();
    for (const { code } of CREW) {
      const hr = of(code, "measurement.aggregate", "heart_rate").map(time).sort((a, b) => a - b);
      expect(hr[0] - start).toBeLessThan(HOUR_MS);
      expect(new Set(hr.slice(1).map((t, i) => t - hr[i]))).toEqual(new Set([HOUR_MS]));
      for (const metric of ["spo2", "respiratory_rate"]) {
        const rows = of(code, "measurement.aggregate", metric).map(time).sort((a, b) => a - b);
        expect(rows[0] - start).toBeLessThan(3 * HOUR_MS);
        expect(new Set(rows.slice(1).map((t, i) => t - rows[i]))).toEqual(new Set([3 * HOUR_MS]));
      }
      // Raw heart rate every minute over the last 26 h, right after the last aggregate.
      const raw = valid(of(code, "measurement", "heart_rate")).map(time);
      expect(raw.length).toBeGreaterThan(24 * 60);
      const aggregatesEnd = hr[hr.length - 1] + HOUR_MS;
      expect(Math.min(...raw)).toBeGreaterThanOrEqual(aggregatesEnd);
      expect(Math.min(...raw) - aggregatesEnd).toBeLessThan(MINUTE_MS);
      for (const row of of(code, "measurement.aggregate")) {
        const p = props(row);
        expect(p.min as number).toBeLessThanOrEqual(row.value!);
        expect(p.max as number).toBeGreaterThanOrEqual(row.value!);
        expect(p.count as number).toBeGreaterThan(0);
      }
      // Blood pressure a few times a week, a daily body temperature.
      expect(valid(of(code, "measurement", "blood_pressure")).length).toBeGreaterThanOrEqual(45);
      expect(of(code, "measurement", "body_temperature").length).toBeGreaterThanOrEqual(119);
    }
  });

  test("one sleep night per day over the mission, ready for the sleep forecast", () => {
    for (const { code } of CREW) {
      const nights = of(code, "measurement", "sleep_duration").sort((a, b) => time(a) - time(b));
      expect(nights.length).toBeGreaterThanOrEqual(119);
      for (let i = 1; i < nights.length; i += 1) {
        expect(time(nights[i]) - time(nights[i - 1])).toBeGreaterThan(22 * HOUR_MS);
        expect(time(nights[i]) - time(nights[i - 1])).toBeLessThan(26 * HOUR_MS);
      }
      for (const row of nights) {
        expect(Date.parse(String(props(row).wakeAt)) - Date.parse(String(props(row).bedAt))).toBe(row.value! * MINUTE_MS);
      }
      expect(of(code, "measurement", "sleep_quality").length).toBeGreaterThan(105);
      const forecast = sleepForecast(nights.map((row) => ({ at: time(row), value: row.value! })), 3);
      expect(forecast?.points).toHaveLength(3);
      expect(of(code, "forecast", "sleep_duration")).toHaveLength(3);
    }
  });

  test("daily questionnaires with some days skipped", () => {
    for (const { code } of CREW) {
      const responses = of(code, "questionnaire.daily_wellbeing");
      const completed = responses.filter((row) => props(row).status === "completed");
      expect(completed.length).toBeGreaterThan(95);
      expect(responses.some((row) => props(row).status === "skipped")).toBe(true);
      for (const row of completed) {
        const answers = props(row).answers as Record<string, number>;
        for (const key of ["fatigue", "mood", "stress"]) expect(answers[key]).toBeGreaterThanOrEqual(1);
        expect(String(props(row).requestId)).toStartWith("rq-ax0");
      }
    }
  });

  test("hydration today: Elena 1.2 L and Sofia 1.1 L", () => {
    const todayTotal = (code: string) => dailyTotals(of(code, "measurement", "hydration")).get(today) ?? 0;
    expect(todayTotal("AX-01")).toBe(1200);
    expect(todayTotal("AX-05")).toBe(1100);
    // Still on today's UTC day when the seed runs just after midnight.
    const early = buildScenario({ now: new Date("2026-12-01T00:40:00Z"), userIds: { "AX-05": "sofia" } });
    const sofia = early.rows.filter((row) => row.userId === "sofia" && row.metric === "hydration");
    expect(dailyTotals(sofia).get("2026-12-01")).toBe(1100);
  });

  test("body mass and hydration histories fill the 14-day, 30-day and 4-month charts", () => {
    for (const { code } of CREW) {
      const mass = of(code, "measurement", "body_mass");
      const massDays = new Set(mass.map((row) => dayKey(time(row))));
      // A weigh-in most days, often two (morning and evening), a few days without any.
      expect(massDays.size).toBeGreaterThanOrEqual(100);
      expect(massDays.size).toBeLessThan(121);
      expect(mass.length).toBeGreaterThan(massDays.size + 60);
      for (const days of [14, 30]) {
        const from = anchor - days * DAY_MS;
        expect(new Set(mass.filter((row) => time(row) >= from).map((row) => dayKey(time(row)))).size).toBeGreaterThanOrEqual(days - 4);
      }
      const totals = dailyTotals(of(code, "measurement", "hydration"));
      totals.delete(today);
      expect(totals.size).toBe(120);
      const values = [...totals.values()];
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      expect(mean).toBeGreaterThan(1900);
      expect(mean).toBeLessThan(3100);
      expect(values.some((ml) => ml < 2500)).toBe(true);
      expect(values.some((ml) => ml >= 2500)).toBe(true);
    }
    // Sofia is under her 2.5 L goal most days; Lukas loses the most mass.
    const sofia = [...dailyTotals(of("AX-05", "measurement", "hydration")).values()];
    expect(sofia.filter((ml) => ml < 2500).length / sofia.length).toBeGreaterThan(0.6);
    const loss = (code: string) => PERSONAS[code].massStartKg - latest(code, "body_mass").value!;
    for (const code of ["AX-01", "AX-02", "AX-03", "AX-05"]) expect(loss("AX-04")).toBeGreaterThan(loss(code));
  });

  test("the cumulative dose grows with the dose rate up to the dose the live dosimeters start from", () => {
    for (const { code } of CREW) {
      const dose = of(code, "measurement", "radiation_dose_cumulative").sort((a, b) => time(a) - time(b));
      expect(dose.length).toBeGreaterThanOrEqual(120);
      expect(dose[0].value!).toBeLessThan(0.3);
      for (let i = 1; i < dose.length; i += 1) expect(dose[i].value!).toBeGreaterThanOrEqual(dose[i - 1].value!);
      expect(dose[dose.length - 1].value).toBe(FINAL_DOSE_MGY[code]);
      expect(scenario.summary[code].doseMGy).toBe(FINAL_DOSE_MGY[code]);
      // ≈ the integral of the daily rates: mean rate (µGy/h) × 24 h × 120 days.
      const rates = of(code, "measurement", "radiation_dose_rate").filter((row) => time(row) < anchor - 27 * HOUR_MS);
      expect(rates.length).toBeGreaterThanOrEqual(118);
      const mean = rates.reduce((sum, row) => sum + row.value!, 0) / rates.length;
      expect(Math.abs((mean * 24 * 120) / 1000 - FINAL_DOSE_MGY[code])).toBeLessThan(0.4);
      expect(latest(code, "radiation_dose_rate").value).toBe(9.1);
    }
    // AX-01's dosimeter keeps a weak signal: sparse packets over the last 3 hours.
    const recent = (code: string) => of(code, "measurement", "radiation_dose_rate").filter((row) => time(row) > anchor - 3 * HOUR_MS).length;
    expect(recent("AX-01")).toBe(3);
    expect(recent("AX-02")).toBe(6);
    const dosimeter = of("AX-01", "device.status").find((row) => row.source === "DP-01");
    expect(props(dosimeter!).status).toBe("weak_signal");
  });

  test("personal references are computed from the last 30 days of generated data", () => {
    for (const { code } of CREW) {
      const references = of(code, "reference.personal");
      expect(references.map((row) => row.metric).sort()).toEqual(["body_temperature", "heart_rate", "respiratory_rate", "sleep_duration", "spo2"]);
      for (const row of references) {
        expect(props(row).low as number).toBeLessThan(props(row).high as number);
        expect(props(row).samples as number).toBeGreaterThanOrEqual(25);
      }
    }
    // Amara's SpO₂ (91 %) and heart rate (88 bpm) are out of her own ranges; the others are within.
    const ref = (code: string, metric: string) => scenario.summary[code].references[metric];
    expect(91).toBeLessThan(ref("AX-03", "spo2").low);
    expect(88).toBeGreaterThan(ref("AX-03", "heart_rate").high);
    for (const code of ["AX-01", "AX-02", "AX-04", "AX-05"]) {
      const [heartRate, spo2] = SIMULATION_BASELINES[code];
      expect(heartRate).toBeGreaterThanOrEqual(ref(code, "heart_rate").low);
      expect(heartRate).toBeLessThanOrEqual(ref(code, "heart_rate").high);
      expect(spo2).toBeGreaterThanOrEqual(ref(code, "spo2").low);
    }
  });

  test("each astronaut has their own story", () => {
    const nights = (code: string) => of(code, "measurement", "sleep_duration").sort((a, b) => time(a) - time(b)).map((row) => row.value!);
    // Elena: sleep down over the last 5 nights (5 h 12 min on average).
    expect(scenario.summary["AX-01"].last5NightsMin).toBe(312);
    expect(nights("AX-01").slice(-5).every((value) => value < scenario.summary["AX-01"].references.sleep_duration.low + 15)).toBe(true);
    // Elena: stress up during the EVA preparation (month 2).
    const stress = (code: string, from: number, to: number) => {
      const rows = of(code, "questionnaire.daily_wellbeing").filter((row) => {
        const ago = scenario.clock.agoOf(time(row));
        return ago <= from && ago >= to && props(row).status === "completed";
      });
      return rows.reduce((sum, row) => sum + (props(row).answers as Record<string, number>).stress, 0) / rows.length;
    };
    expect(stress("AX-01", 78, 64)).toBeGreaterThan(stress("AX-01", 119, 85) + 1);
    // Kenji: 4-day fever in month 3, then back to normal.
    const fever = valid(of("AX-02", "measurement", "body_temperature")).filter((row) => row.value! >= 38);
    expect(fever.length).toBeGreaterThanOrEqual(3);
    for (const row of fever) {
      const ago = scenario.clock.agoOf(time(row));
      expect(ago).toBeGreaterThanOrEqual(55);
      expect(ago).toBeLessThanOrEqual(58);
    }
    expect(latest("AX-02", "body_temperature").value!).toBeLessThan(37.2);
    // Amara: SpO₂ down to 91 % over the last hours, steady before.
    const amaraSpo2 = valid(of("AX-03", "measurement", "spo2")).sort((a, b) => time(a) - time(b));
    expect(amaraSpo2.filter((row) => time(row) < anchor - 4 * HOUR_MS).every((row) => row.value! >= 95)).toBe(true);
    // Lukas misses many more sessions than Sofia.
    const sessionDays = (code: string) => scenario.stories[code].days.filter((day) => day.sessions.length).length;
    expect(sessionDays("AX-04")).toBeLessThan(sessionDays("AX-05") - 20);
    const minutes = (code: string) => scenario.stories[code].days.reduce((sum, day) => sum + day.sessions.reduce((s, x) => s + x.minutes, 0), 0);
    expect(minutes("AX-05")).toBeGreaterThan(minutes("AX-01"));
    expect(minutes("AX-01")).toBeGreaterThan(minutes("AX-04"));
  });

  test("devices, crew assessments and last syncs", () => {
    for (const { code } of CREW) {
      expect(of(code, "device.status")).toHaveLength(4);
      expect(of(code, "crew.status")).toHaveLength(1);
      expect(props(of(code, "crew.status")[0]).statusLabel).toBe(CREW_STATUS[code].statusLabel);
      expect(of(code, "sync.completed")).toHaveLength(1);
    }
  });

  test("environment: 4 modules over 120 days, habitat on the live baselines, airlock silent", () => {
    const env = scenario.rows.filter((row) => row.userId === null && (row.name === "measurement" || row.name === "measurement.aggregate"));
    expect(new Set(env.map((row) => props(row).module))).toEqual(new Set(["laboratory", "habitat", "node_2", "airlock"]));
    expect(env.some((row) => row.unit === "C")).toBe(false);
    for (const channel of ENV_CHANNELS) {
      const rows = env.filter((row) => row.metric === channel.metric && props(row).module === channel.module);
      const aggregates = rows.filter((row) => row.name === "measurement.aggregate").map(time).sort((a, b) => a - b);
      expect(aggregates[0] - scenario.startedAt.getTime()).toBeLessThan(HOUR_MS);
      expect(new Set(aggregates.slice(1).map((t, i) => t - aggregates[i]))).toEqual(new Set([HOUR_MS]));
      const raw = valid(rows.filter((row) => row.name === "measurement")).sort((a, b) => time(a) - time(b));
      expect(raw.length).toBeGreaterThan(200);
      expect(raw[raw.length - 1].value).toBe(channel.latest);
      const silent = channel.module === "airlock" ? AIRLOCK_SILENT_MS : MINUTE_MS;
      expect(time(raw[raw.length - 1])).toBe(anchor - silent);
    }
    const habitat = Object.fromEntries(ENV_CHANNELS.filter((channel) => channel.module === "habitat").map((channel) => [channel.metric, channel.latest]));
    expect(habitat).toEqual({ co2: 2.9, o2_partial_pressure: 21.3, cabin_pressure: 101.2, cabin_temperature: 22.1, humidity: 45, ambient_radiation_rate: 14.6 });
    const missing = env.filter((row) => props(row).module === "airlock" && props(row).quality === "missing");
    expect(missing.map((row) => row.metric).sort()).toEqual(["co2", "humidity"]);
    const airlock = scenario.rows.find((row) => row.name === "device.status" && row.source === "ENV-SAS-1");
    expect(props(airlock!).status).toBe("offline");
  });

  test("skips crew members without a user id", () => {
    const partial = buildScenario({ now, userIds: { "AX-01": "user-AX-01" } });
    expect(partial.rows.some((row) => row.userId && row.userId !== "user-AX-01")).toBe(false);
    expect(partial.rows.filter((row) => row.name === "crew.status")).toHaveLength(1);
    expect(buildDomainPlan(partial, { "AX-01": "user-AX-01" }).sessions.every((row) => row.userId === "user-AX-01")).toBe(true);
  });
});

describe("buildDomainPlan", () => {
  const openToday = (p: typeof plan, s: typeof scenario, code: string) =>
    p.requests
      .filter((row) => row.userId === userIds[code] && dayKey((row.dueAt as Date).getTime()) === s.clock.today)
      .map((row) => DataRequest.fromDatabase({
        ...row,
        id: row.id!,
        ruleId: row.ruleId ?? null,
        slotKey: row.slotKey ?? null,
        status: row.status ?? "pending",
        completedAt: row.completedAt ?? null,
        completedBy: row.completedBy ?? null,
        skippedAt: row.skippedAt ?? null,
        createdAt: row.createdAt ?? new Date(),
      }))
      .filter((request) => request.isOpen(s.anchor)).length;

  test("today's open requests match the crew cards at any time of day", () => {
    for (const iso of ["2026-12-01T09:30:42Z", "2026-12-02T02:10:00Z", "2026-12-03T14:06:00Z", "2026-12-04T22:45:00Z"]) {
      const s = buildScenario({ now: new Date(iso), userIds });
      const p = buildDomainPlan(s, userIds);
      for (const { code } of CREW) expect(openToday(p, s, code)).toBe(CREW_STATUS[code].pendingRequests);
    }
    expect(OPEN_TODAY["AX-04"]).toEqual(["wellbeing"]);
  });

  test("requests: unique ids and slots, past ones completed, skipped or overdue", () => {
    expect(new Set(plan.requests.map((row) => row.id)).size).toBe(plan.requests.length);
    const slots = plan.requests.filter((row) => row.ruleId).map((row) => `${row.ruleId}|${row.slotKey}`);
    expect(new Set(slots).size).toBe(slots.length);
    const past = plan.requests.filter((row) => (row.dueAt as Date).getTime() < scenario.clock.todayStart);
    expect(new Set(past.map((row) => row.status))).toEqual(new Set(["completed", "skipped", "pending"]));
    for (const row of plan.requests) {
      if (row.completedAt) expect((row.completedAt as Date).getTime()).toBeLessThanOrEqual(anchor);
    }
    const recheck = plan.requests.find((row) => row.id === "rq-ax03-spo2-recheck");
    expect(recheck?.title).toBe("Retake SpO₂");
  });

  test("alerts: today's three stories active, the history resolved", () => {
    const active = plan.alerts.filter((row) => !row.resolvedAt);
    expect(active.map((row) => row.title).sort()).toEqual(["Hydration below today's goal", "Low SpO₂ 91%", "Sleep duration down for 5 nights"]);
    expect(active.find((row) => row.title === "Low SpO₂ 91%")?.severity).toBe("critical");
    expect(active.find((row) => row.title === "Hydration below today's goal")?.summary).toBe("Hydration at 1.1 L of 2.5 L");
    expect(plan.alerts.length).toBeGreaterThan(15);
    const kenji = plan.alerts.filter((row) => row.astronautId === userIds["AX-02"]);
    expect(kenji.some((row) => row.title.startsWith("Body temperature") && row.resolvedAt)).toBe(true);
    for (const row of plan.alerts) {
      expect((row.raisedAt as Date).getTime()).toBeLessThanOrEqual(anchor);
      if (row.resolvedAt) expect((row.resolvedAt as Date).getTime()).toBeLessThanOrEqual(anchor);
    }
  });

  test("exercise sessions most days, a planned rest day a week and the next session", () => {
    for (const { code } of CREW) {
      const sessions = plan.sessions.filter((row) => row.userId === userIds[code]);
      expect(sessions.filter((row) => row.status === "rest").length).toBeGreaterThanOrEqual(15);
      expect(sessions.filter((row) => row.status === "planned")).toHaveLength(1);
      const completed = sessions.filter((row) => row.status === "completed");
      expect(completed.length).toBeGreaterThan(60);
      for (const row of completed) {
        expect(["treadmill", "ared", "cycle"]).toContain(row.type);
        expect((row.startedAt as Date).getTime() + row.durationMin! * MINUTE_MS).toBeLessThanOrEqual(anchor);
      }
    }
  });

  test("medical history: preflight exams, monthly panels, Kenji's illness, Amara's notes", () => {
    for (const { code } of CREW) {
      const records = plan.records.filter((row) => row.code === code);
      expect(records.filter((row) => row.preflight).map((row) => row.title).sort()).toEqual(["Bone densitometry (DXA)", "Preflight medical baseline"]);
      expect(records.filter((row) => row.title === "Blood panel")).toHaveLength(4);
      for (const record of records.filter((row) => row.results)) {
        for (const result of record.results!) {
          if (result.low !== null && result.value < result.low) expect(result.flag).toBe("below");
          if (result.high !== null && result.value > result.high) expect(result.flag).toBe("above");
        }
      }
    }
    expect(plan.records.some((row) => row.code === "AX-02" && row.type === "observation" && row.title.startsWith("Viral illness"))).toBe(true);
    const amaraNotes = plan.records.filter((row) => row.code !== "AX-03").flatMap((row) => row.notes ?? []).filter((note) => note.authorUserId === userIds["AX-03"]);
    expect(amaraNotes.length).toBeGreaterThanOrEqual(6);
    expect(amaraNotes.every((note) => note.author === "A. Okafor")).toBe(true);
    expect(new Set(plan.records.map((row) => row.id)).size).toBe(plan.records.length);
  });
});

describe("dashboards and preferences", () => {
  test("one dashboard per astronaut, all different, inside the widget bounds of the catalog", () => {
    const signatures = new Set<string>();
    for (const { code } of CREW) {
      const board = DASHBOARDS[code];
      signatures.add(board.layout.map((item) => item.id).join(","));
      const cells = new Set<string>();
      for (const item of board.layout) {
        const bounds = WIDGET_BOUNDS[item.id];
        expect(bounds).toBeDefined();
        expect(item.width).toBeGreaterThanOrEqual(bounds.min[0]);
        expect(item.height).toBeGreaterThanOrEqual(bounds.min[1]);
        expect(item.width).toBeLessThanOrEqual(bounds.max[0]);
        expect(item.height).toBeLessThanOrEqual(bounds.max[1]);
        expect(item.x + item.width).toBeLessThanOrEqual(12);
        for (let x = item.x; x < item.x + item.width; x += 1) {
          for (let y = item.y; y < item.y + item.height; y += 1) {
            expect(cells.has(`${x},${y}`)).toBe(false);
            cells.add(`${x},${y}`);
          }
        }
      }
      expect(board.widgets.map((widget) => widget.id)).toEqual(board.layout.map((item) => item.id));
    }
    expect(signatures.size).toBe(CREW.length);
    expect(DASHBOARDS["AX-01"].layout.map((item) => item.id)).toContain("pending-requests");
    expect(DASHBOARDS["AX-03"].layout.map((item) => item.id)).toEqual(expect.arrayContaining(["heart-rate", "spo2", "blood-pressure", "respiration", "hr-trend-7d"]));
  });

  test("preferences differ per astronaut; Sofia keeps the 2.5 L goal of her alert", () => {
    expect(new Set(CREW.map(({ code }) => JSON.stringify(PREFERENCES[code].settings))).size).toBe(CREW.length);
    expect(PREFERENCES["AX-05"].settings.goals.hydration).toBe(2500);
    for (const { code } of CREW) {
      expect(["24h", "7d", "30d"]).toContain(PREFERENCES[code].settings.defaultPeriod);
      expect(PREFERENCES[code].settings.sleepSchedule.wakeTime).toMatch(/^\d{2}:\d{2}$/);
    }
  });
});
