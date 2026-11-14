import { expect, test } from "bun:test";
import { HealthObservation } from "./health-observation";

test("health observations restore NATS JSON dates before database insertion", () => {
  const original = new HealthObservation({
    astronautId: "simulation-user", metric: "heart_rate", value: 72,
    unit: "bpm", measuredAt: new Date("2026-11-14T11:00:00Z"),
    receivedAt: new Date("2026-11-14T11:00:01Z"),
    source: "simulated_device", synthetic: true, quality: "valid",
    idempotencyKey: "health-round-trip",
  });
  const restored = HealthObservation.fromJSON(JSON.parse(JSON.stringify(original.toJSON())));
  expect(restored.toDatabase().measuredAt.toISOString()).toBe("2026-11-14T11:00:00.000Z");
  expect(restored.toDatabase().receivedAt?.toISOString()).toBe("2026-11-14T11:00:01.000Z");
});
