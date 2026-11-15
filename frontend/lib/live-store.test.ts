/**
 * Live store: socket messages → state, and the merges with server props.
 * Run with `bun test lib/live-store.test.ts` (node:test API).
 */
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { LiveStore, mergeAlerts, mergeEnvironment, mergeLatest, mergeRecent, mergeRequests, resolveWsUrl, type LiveAlert } from "./live-store";
import type { Alert, DataRequest, EnvironmentReading, LatestValue, Measurement } from "./types";

const rawMeasurement = (over: Record<string, unknown> = {}) => ({
  id: "m-1",
  astronautId: "AX-01",
  metric: "heart_rate",
  value: 72,
  unit: "bpm",
  measuredAt: "2026-11-15T08:00:00.000Z",
  receivedAt: "2026-11-15T08:00:01.000Z",
  origin: "simulated_device",
  quality: "valid",
  source: { kind: "wearable", label: "Watch" },
  ...over,
});

const alert = (over: Partial<Alert> = {}): Alert => ({
  id: "a-1",
  astronautId: "AX-01",
  category: "vitals",
  severity: "caution",
  kind: "validated_rule",
  title: "High heart rate",
  summary: "High heart rate",
  message: "",
  origin: "derived",
  source: "",
  raisedAt: "2026-11-15T07:00:00.000Z",
  acknowledgedAt: null,
  acknowledgedBy: null,
  escalatedAt: null,
  ...over,
});

const request = (over: Partial<DataRequest> = {}): DataRequest => ({
  id: "r-1",
  ruleId: null,
  metric: "blood_pressure",
  title: "Blood pressure",
  dueAt: "2026-11-15T15:00:00.000Z",
  status: "pending",
  completedAt: null,
  skippedAt: null,
  reason: "",
  ...over,
});

describe("LiveStore.handle", () => {
  test("keeps the newest measurement per metric", () => {
    const store = new LiveStore();
    store.setAstronaut("AX-01");
    store.handle({ type: "measurement.created", astronautId: "AX-01", measurement: rawMeasurement() });
    store.handle({
      type: "measurement.created",
      astronautId: "AX-01",
      measurement: rawMeasurement({ id: "m-0", value: 60, measuredAt: "2026-11-15T07:00:00.000Z" }),
    });
    assert.equal(store.getState().latest.get("heart_rate")?.value, 72);
    assert.deepEqual(
      store.getState().recent.map((m) => m.id),
      ["m-1", "m-0"],
    );
  });

  test("ignores another astronaut's personal events", () => {
    const store = new LiveStore();
    store.setAstronaut("AX-01");
    store.handle({ type: "measurement.created", astronautId: "AX-02", measurement: rawMeasurement({ astronautId: "AX-02" }) });
    store.handle({ type: "request.updated", astronautId: "AX-02", request: { id: "r-9", metric: "spo2", dueAt: "2026-11-15T10:00:00Z" } });
    assert.equal(store.getState().latest.size, 0);
    assert.equal(store.getState().requests.size, 0);
  });

  test("a new subscriber starts from an empty state", () => {
    const store = new LiveStore();
    store.setAstronaut("AX-01");
    store.handle({ type: "measurement.created", astronautId: "AX-01", measurement: rawMeasurement() });
    store.setAstronaut("AX-02");
    assert.equal(store.getState().latest.size, 0);
  });

  test("records resolvedAt on alerts and notifies listeners", () => {
    const store = new LiveStore();
    let calls = 0;
    store.subscribe(() => calls++);
    store.handle({ type: "alert.updated", alert: { ...alert(), resolvedAt: "2026-11-15T09:00:00.000Z" } });
    assert.equal(store.getState().alerts.get("a-1")?.resolvedAt, "2026-11-15T09:00:00.000Z");
    assert.equal(calls, 1);
  });

  test("ignores unknown or malformed messages", () => {
    const store = new LiveStore();
    const before = store.getState();
    store.handle({ type: "telemetry", foo: 1 });
    store.handle({ type: "measurement.created", measurement: null });
    assert.equal(store.getState(), before);
  });
});

describe("merges with server props", () => {
  const initial: LatestValue = {
    ...(rawMeasurement({ value: 70 }) as unknown as Measurement),
    reference: { metric: "heart_rate", low: 55, high: 80, unit: "bpm", window: "30d", method: "p10-p90" },
    position: "within",
    nextExpectedAt: "2026-11-15T09:00:00.000Z",
  };

  test("mergeLatest prefers the newer value and recomputes the position", () => {
    const live = { ...(rawMeasurement({ value: 95, measuredAt: "2026-11-15T08:30:00.000Z" }) as unknown as Measurement) };
    const merged = mergeLatest(initial, live);
    assert.equal(merged?.value, 95);
    assert.equal(merged?.position, "above");
    assert.equal(merged?.reference?.high, 80);
    assert.equal(merged?.nextExpectedAt, undefined);
    // An older live value never replaces the server's.
    assert.equal(mergeLatest(initial, { ...live, measuredAt: "2026-11-15T07:00:00.000Z" }), initial);
  });

  test("mergeAlerts drops resolved alerts and only accepts matching new ones", () => {
    const live = new Map<string, LiveAlert>([
      ["a-1", { ...alert(), resolvedAt: "2026-11-15T09:00:00.000Z" }],
      ["a-2", { ...alert({ id: "a-2", severity: "critical" }), resolvedAt: null }],
      ["a-3", { ...alert({ id: "a-3", astronautId: "AX-02" }), resolvedAt: null }],
    ]);
    const merged = mergeAlerts([alert()], live, (a) => a.astronautId === "AX-01");
    assert.deepEqual(
      merged.map((a) => a.id),
      ["a-2"],
    );
    assert.equal("resolvedAt" in merged[0], false);
  });

  test("mergeRequests updates states and orders by due time", () => {
    const live = new Map([
      ["r-1", request({ status: "completed" })],
      ["r-2", request({ id: "r-2", dueAt: "2026-11-15T09:00:00.000Z" })],
    ]);
    const merged = mergeRequests([request()], live);
    assert.deepEqual(
      merged.map((r) => [r.id, r.status]),
      [
        ["r-2", "pending"],
        ["r-1", "completed"],
      ],
    );
  });

  test("mergeEnvironment keeps the 24 h mean of the server reading", () => {
    const base: EnvironmentReading = {
      metric: "co2",
      label: "CO₂",
      value: 800,
      unit: "ppm",
      at: "2026-11-15T08:00:00.000Z",
      avg24h: 750,
      module: "Habitat",
      origin: "simulated_device",
      quality: "valid",
    };
    const live = new Map([["Habitat|co2", { ...base, value: 900, at: "2026-11-15T08:05:00.000Z", avg24h: null }]]);
    const [merged] = mergeEnvironment([base], live);
    assert.equal(merged.value, 900);
    assert.equal(merged.avg24h, 750);
  });

  test("mergeRecent dedupes an optimistic entry against the server echo", () => {
    const server = rawMeasurement() as unknown as Measurement;
    const optimistic = { ...server, id: "client-123" };
    const fresh = { ...server, id: "m-2", measuredAt: "2026-11-15T08:10:00.000Z" };
    assert.deepEqual(
      mergeRecent([server], [fresh, optimistic], 5).map((m) => m.id),
      ["m-2", "m-1"],
    );
  });
});

describe("local writes", () => {
  test("a request completed on this device shows completed before the server confirms", () => {
    const store = new LiveStore();
    store.completeRequest("r-1", "2026-11-15T08:00:00.000Z");
    const [merged] = mergeRequests([request()], store.getState().requests, store.getState().completedRequests);
    assert.equal(merged.status, "completed");
    assert.equal(merged.completedAt, "2026-11-15T08:00:00.000Z");
  });

  test("mergeRecent only lets accepted live measurements in", () => {
    const sleep = { ...(rawMeasurement({ id: "s-1", metric: "sleep_duration", measuredAt: "2026-11-15T09:00:00.000Z" }) as unknown as Measurement) };
    const server = rawMeasurement() as unknown as Measurement;
    const merged = mergeRecent([server], [sleep], 5, (m) => m.metric === "heart_rate");
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, "m-1");
  });
});

describe("store older than the props (it outlives navigations)", () => {
  test("a request state never goes back", () => {
    const live = new Map([["r-1", request({ status: "pending" })]]);
    const [merged] = mergeRequests([request({ status: "completed", completedAt: "2026-11-15T08:00:00.000Z" })], live);
    assert.equal(merged.status, "completed");
  });

  test("an alert missing from newer props does not come back; acknowledgement is kept", () => {
    const old = new Map<string, LiveAlert>([["a-9", { ...alert({ id: "a-9", raisedAt: "2026-11-15T06:00:00.000Z" }), resolvedAt: null }]]);
    assert.equal(mergeAlerts([], old, () => true, "2026-11-15T08:00:00.000Z").length, 0);
    const fresh = new Map<string, LiveAlert>([["a-9", { ...alert({ id: "a-9", raisedAt: "2026-11-15T08:01:00.000Z" }), resolvedAt: null }]]);
    assert.equal(mergeAlerts([], fresh, () => true, "2026-11-15T08:00:00.000Z").length, 1);
    const acked = alert({ acknowledgedAt: "2026-11-15T07:30:00.000Z", acknowledgedBy: "AX-01" });
    const stale = new Map<string, LiveAlert>([["a-1", { ...alert(), resolvedAt: null }]]);
    assert.equal(mergeAlerts([acked], stale)[0].acknowledgedAt, "2026-11-15T07:30:00.000Z");
  });
});

describe("socket URL", () => {
  test("an absolute URL is kept", () => {
    assert.equal(resolveWsUrl("ws://localhost:3001/events", { protocol: "https:", host: "demo.example" }), "ws://localhost:3001/events");
  });

  test("a path resolves against the page origin (behind the demo gateway)", () => {
    assert.equal(resolveWsUrl("/events", { protocol: "http:", host: "192.168.1.20:8080" }), "ws://192.168.1.20:8080/events");
    assert.equal(resolveWsUrl("/events", { protocol: "https:", host: "demo.example" }), "wss://demo.example/events");
  });
});
