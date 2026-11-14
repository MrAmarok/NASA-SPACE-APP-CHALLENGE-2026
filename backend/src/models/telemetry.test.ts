import { expect, test } from "bun:test";
import { Telemetry } from "./telemetry";

test("NATS JSON round trip restores dates before database insertion", () => {
  const original = new Telemetry({
    anonymousId: "oxygen-01", name: "metric",
    occurredAt: new Date("2026-11-14T11:00:00Z"),
  });
  const restored = Telemetry.fromJSON(JSON.parse(JSON.stringify(original.toJSON())));
  expect(restored.toDatabase().occurredAt?.toISOString()).toBe("2026-11-14T11:00:00.000Z");
});
