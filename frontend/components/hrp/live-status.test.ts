import assert from "node:assert/strict";
import { test } from "node:test";
import { RISKS, RISK_BY_ID, SOURCES, isTracked } from "@/lib/hrp";
import { hazardLiveStatus, riskLiveStatus, type LiveInput } from "./live-status";

const reference = { metric: "sleep_duration" as const, low: 380, high: 440, unit: "min", window: "30d" as const, method: "p10-p90" };

const input = (overrides: Partial<LiveInput> = {}): LiveInput => ({
  vitals: [],
  sleep: {
    nights: [{ date: "2026-11-14", durationMin: 312, bedAt: null, wakeAt: null, perceivedQuality: null, origin: "simulated_device", source: "Montre" }],
    stats: { avgAllMin: 379, avgLast5Min: 312, referenceMin: 410 },
    reference,
  },
  questionnaires: {
    latest: { fatigue: 2, mood: 4, stress: 2, sleepQuality: 4, declaredAt: "2026-11-14T06:00:00Z", sleepQualityAt: null },
    latestKnown: true,
    history: [],
  },
  activity: {
    days: [
      { date: "2026-11-13", minutes: 65, goal: 60, restDay: false, inProgress: false },
      { date: "2026-11-14", minutes: 20, goal: 60, restDay: false, inProgress: true },
    ],
    stats: { todayMin: 20, goalMin: 60, avg14Min: 50, goalReachedDays: 1, countedDays: 1, breakdown: [], nextSession: null },
    sessions: [],
    recovery: { deltaBpm: null, fromBpm: null, toBpm: null, measuredAt: null, perceivedExertion: null, exertionAt: null },
    bodyMass: { valueKg: 68.4, measuredAt: null, previousKg: null, previousAt: null, nextAt: null },
  },
  hydration: { date: "2026-11-14", totalMl: 1200, goalMl: 2500, entries: [], nextRequestAt: null },
  radiation: {
    available: true,
    cumulative: [],
    status: {
      cumulativeDoseMGy: 18.4,
      since: "2026-10-03T00:00:00Z",
      missionDay: 42,
      doseRateUGyH: 9.1,
      dailyAvgMGy: 0.44,
      dosimeter: { id: "dos-1", status: "offline", lastPacketAt: "2026-11-14T13:58:00Z" },
      ambientRateUGyH: 14.6,
    },
  },
  environment: { latest: [], modules: [], co2Series: [], thresholds: [] },
  ...overrides,
});

test("a night under the personal range is the only sleep wording in amber", () => {
  const live = riskLiveStatus(input());
  assert.equal(live.sleep?.status.tone, "caution");
  assert.equal(live.sleep?.value, "5h12 la nuit dernière");
  const noRange = riskLiveStatus(input({ sleep: { ...input().sleep, reference: null } }));
  assert.equal(noRange.sleep?.status.tone, "neutral");
});

test("absences stay absences, never a zero", () => {
  const live = riskLiveStatus(
    input({
      questionnaires: { ...input().questionnaires, latestKnown: false },
      radiation: { ...input().radiation, available: false },
    }),
  );
  assert.equal(live.behavior?.status.tone, "missing");
  assert.equal(live["radiation-cancer"]?.value, "—");
  assert.equal(live.cardiovascular?.status.tone, "missing");
});

test("an offline dosimeter and unfavourable answers are flagged, exercise in progress is not", () => {
  const live = riskLiveStatus(input({ questionnaires: { ...input().questionnaires, latest: { ...input().questionnaires.latest, fatigue: 4, mood: 2 } } }));
  assert.equal(live["radiation-cancer"]?.status.tone, "caution");
  assert.equal(live.behavior?.status.label, "Fatigue élevée, humeur basse déclarées");
  assert.equal(live.fitness?.status.tone, "neutral");
  assert.equal(live.fitness?.status.label, "Objectif atteint 1 jour sur 1");
});

test("every measured risk has a live status and every hazard a reading", () => {
  const live = riskLiveStatus(input());
  for (const risk of RISKS.filter(isTracked)) assert.ok(live[risk.id], risk.id);
  const hazards = hazardLiveStatus({ ...input(), missionDay: 42, sync: { online: true, pendingCount: 0, lastSyncAt: "", sensors: { active: 1, total: 1 } } });
  assert.equal(hazards.distance.value, "Jour 42 de mission");
  assert.equal(hazards.distance.status.tone, "nominal");
});

test("the catalogue covers the 17 NASA HRP risks with valid sources", () => {
  assert.equal(RISKS.length, 17);
  assert.equal(new Set(RISKS.map((r) => r.id)).size, 17);
  assert.ok(RISK_BY_ID.sans.lead);
  for (const r of RISKS) {
    for (const s of [...r.findings, ...r.research]) assert.ok(SOURCES[s.source], `${r.id}: ${s.source}`);
  }
});
