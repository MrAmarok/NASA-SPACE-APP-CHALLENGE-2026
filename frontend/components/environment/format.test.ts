/** Run with `bun test components/environment/format.test.ts` (node:test API). */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { EnvironmentReading, ModuleStatus } from "@/lib/types";
import { withFreshReadings } from "./format";

const habitat = (over: Partial<ModuleStatus> = {}): ModuleStatus => ({
  module: "habitat",
  label: "Habitat",
  sensorId: "ENV-HAB-1",
  simulated: true,
  status: "nominal",
  lastReadingAt: "2026-11-15T08:00:00.000Z",
  values: { co2: 2.9, temperature: 22.1, humidity: 45 },
  ...over,
});

const reading = (metric: EnvironmentReading["metric"], value: number | null, over: Partial<EnvironmentReading> = {}): EnvironmentReading => ({
  metric,
  label: metric,
  value,
  unit: "",
  at: "2026-11-15T08:05:00.000Z",
  avg24h: null,
  module: "Habitat",
  origin: "simulated_device",
  quality: value == null ? "missing" : "valid",
  ...over,
});

test("no fresh reading keeps the module as rendered", () => {
  const m = habitat();
  assert.equal(withFreshReadings(m, []), m);
});

test("fresh valid readings update the values and the last reading", () => {
  const next = withFreshReadings(habitat(), [reading("co2", 3.4), reading("cabin_temperature", 22.6)]);
  assert.deepEqual(next.values, { co2: 3.4, temperature: 22.6, humidity: 45 });
  assert.equal(next.lastReadingAt, "2026-11-15T08:05:00.000Z");
  assert.equal(next.status, "nominal");
});

test("a channel lost makes a nominal module partial, every channel lost makes it offline", () => {
  assert.equal(withFreshReadings(habitat(), [reading("humidity", null)]).status, "partial");
  const allLost = withFreshReadings(habitat(), [reading("co2", null), reading("cabin_temperature", null), reading("humidity", null)]);
  assert.equal(allLost.status, "offline");
  assert.equal(allLost.lastReadingAt, "2026-11-15T08:00:00.000Z");
});

test("an offline module reporting again comes back (nominal with every channel, partial otherwise)", () => {
  const stale = habitat({ status: "offline", lastReadingAt: "2026-11-14T17:37:00.000Z" });
  assert.equal(withFreshReadings(stale, [reading("o2_partial_pressure", 160)]).status, "nominal");
  const partial = habitat({ status: "offline", values: { co2: null, temperature: 19.6, humidity: null } });
  assert.equal(withFreshReadings(partial, [reading("cabin_temperature", 19.8)]).status, "partial");
  // An invalid reading alone does not mean the module reports again.
  assert.equal(withFreshReadings(stale, [reading("o2_partial_pressure", null)]).status, "offline");
});
