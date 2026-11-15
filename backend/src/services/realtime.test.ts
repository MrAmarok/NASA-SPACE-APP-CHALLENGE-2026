import { describe, expect, test } from "bun:test";
import { scopeFor, typedEventsFor } from "./realtime";
import { matchesSubscription } from "./telemetry-hub";
import type { TelemetryRow } from "./interface-data";

const row = (overrides: Partial<TelemetryRow>): TelemetryRow => ({
  id: "evt-1",
  anonymousId: "device",
  userId: null,
  name: "metric",
  missionId: "artemis-5",
  source: "ENV-HAB-1",
  metric: null,
  value: null,
  unit: null,
  sequence: null,
  occurredAt: new Date("2026-11-14T14:05:00Z"),
  properties: null,
  createdAt: new Date("2026-11-14T14:05:01Z"),
  ...overrides,
});

const elena = { userId: "user-elena", code: "AX-01", missionId: "artemis-5" };

describe("typedEventsFor", () => {
  test("environment metrics become environment.reading with a normalized unit", () => {
    const [event] = typedEventsFor(
      row({
        metric: "cabin_temperature",
        value: 22.1,
        unit: "C",
        properties: { module: "habitat", deviceId: "ENV-HAB-1", origin: "simulated_device" },
      }),
    );
    expect(event.type).toBe("environment.reading");
    expect(event.payload.reading).toMatchObject({
      metric: "cabin_temperature",
      label: "Temperature",
      value: 22.1,
      unit: "°C",
      module: "habitat",
      moduleLabel: "Habitat",
      sensorId: "ENV-HAB-1",
      origin: "simulated_device",
      quality: "valid",
    });
  });

  test("personal readings become measurement.created with the astronaut code", () => {
    const [event] = typedEventsFor(
      row({
        userId: "user-elena",
        name: "measurement",
        metric: "heart_rate",
        value: 74,
        unit: "bpm",
        source: "watch-01",
        properties: { origin: "simulated_device", deviceId: "watch-01", sourceLabel: "Watch (simulated)" },
      }),
      elena,
    );
    expect(event.type).toBe("measurement.created");
    expect(event.payload).toMatchObject({ missionId: "artemis-5", astronautId: "AX-01" });
    expect(event.payload.measurement).toMatchObject({
      astronautId: "AX-01",
      metric: "heart_rate",
      value: 74,
      source: { kind: "device", deviceId: "watch-01", label: "Watch (simulated)" },
    });
  });

  test("an explicit missing value stays null", () => {
    const [event] = typedEventsFor(
      row({
        userId: "user-elena",
        name: "measurement",
        metric: "blood_pressure",
        unit: "mmHg",
        properties: { origin: "manual", quality: "missing", qualityReason: "unanswered request" },
      }),
      elena,
    );
    expect(event.payload.measurement).toMatchObject({
      value: null,
      quality: "missing",
      qualityReason: "unanswered request",
      source: { kind: "manual" },
    });
  });

  test("device.status rows become device.status events", () => {
    const [event] = typedEventsFor(
      row({
        userId: "user-elena",
        name: "device.status",
        source: "DP-01",
        properties: { kind: "dosimeter", label: "Personal dosimeter", status: "weak_signal", simulated: true },
      }),
      elena,
    );
    expect(event).toEqual({
      type: "device.status",
      payload: {
        missionId: "artemis-5",
        device: {
          id: "DP-01",
          kind: "dosimeter",
          label: "Personal dosimeter",
          simulated: true,
          status: "weak_signal",
          lastSeenAt: "2026-11-14T14:05:00.000Z",
          assignedAstronautId: "AX-01",
        },
      },
      scope: { missionId: "artemis-5", astronautIds: ["AX-01"] },
    });
  });

  test("other events produce nothing", () => {
    expect(typedEventsFor(row({ name: "dashboard_opened" }))).toEqual([]);
    expect(typedEventsFor(row({ name: "metric", metric: "heart_rate", value: 70 }))).toEqual([]);
  });
});

describe("event audience", () => {
  // The station's ingestion key belongs to a service user: rows it sends carry that user id.
  const service = { userId: "user-simulation", code: null as unknown as string, missionId: null };
  const elenaSubscription = { missionId: "artemis-5", astronautId: "AX-01" };

  test("cabin readings sent with the ingestion key reach every astronaut of the mission", () => {
    const [event] = typedEventsFor(
      row({ userId: "user-simulation", metric: "co2", value: 2.9, unit: "mmHg", properties: { module: "habitat" } }),
      null,
    );
    expect(event.type).toBe("environment.reading");
    expect(event.scope).toEqual({ missionId: "artemis-5", astronautIds: [] });
    expect(matchesSubscription(elenaSubscription, event.scope!)).toBe(true);
    // Without the mission-wide audience, the sender's scope would hide it from AX-01.
    expect(matchesSubscription(elenaSubscription, scopeFor(null, { missionId: "artemis-5", userId: service.userId }))).toBe(false);
    expect(matchesSubscription({ missionId: "other-mission", astronautId: "AX-01" }, event.scope!)).toBe(false);
  });

  test("a wearable's status goes to its wearer, a station device's to the whole mission", () => {
    const [watch] = typedEventsFor(
      row({ name: "device.status", source: "watch-01", userId: "user-simulation", properties: { kind: "watch", assignedAstronautId: "AX-01" } }),
    );
    expect(watch.scope).toEqual({ missionId: "artemis-5", astronautIds: ["AX-01"] });
    expect(matchesSubscription(elenaSubscription, watch.scope!)).toBe(true);
    expect(matchesSubscription({ missionId: "artemis-5", astronautId: "AX-02" }, watch.scope!)).toBe(false);

    const [sensor] = typedEventsFor(row({ name: "device.status", source: "ENV-HAB-1", properties: { kind: "env_sensor" } }));
    expect(sensor.scope).toEqual({ missionId: "artemis-5", astronautIds: [] });
  });

  test("personal readings keep the sender's (astronaut) scope", () => {
    const [event] = typedEventsFor(
      row({ userId: "user-elena", source: "watch-01", metric: "heart_rate", value: 74, unit: "bpm" }),
      elena,
    );
    expect(event.type).toBe("measurement.created");
    expect(event.scope).toBeUndefined();
  });
});
