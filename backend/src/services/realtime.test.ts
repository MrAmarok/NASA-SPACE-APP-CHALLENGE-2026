import { describe, expect, test } from "bun:test";
import { typedEventsFor } from "./realtime";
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
      label: "Température",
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
        properties: { origin: "simulated_device", deviceId: "watch-01", sourceLabel: "Montre (simulée)" },
      }),
      elena,
    );
    expect(event.type).toBe("measurement.created");
    expect(event.payload).toMatchObject({ missionId: "artemis-5", astronautId: "AX-01" });
    expect(event.payload.measurement).toMatchObject({
      astronautId: "AX-01",
      metric: "heart_rate",
      value: 74,
      source: { kind: "device", deviceId: "watch-01", label: "Montre (simulée)" },
    });
  });

  test("an explicit missing value stays null", () => {
    const [event] = typedEventsFor(
      row({
        userId: "user-elena",
        name: "measurement",
        metric: "blood_pressure",
        unit: "mmHg",
        properties: { origin: "manual", quality: "missing", qualityReason: "demande sans réponse" },
      }),
      elena,
    );
    expect(event.payload.measurement).toMatchObject({
      value: null,
      quality: "missing",
      qualityReason: "demande sans réponse",
      source: { kind: "manual" },
    });
  });

  test("device.status rows become device.status events", () => {
    const [event] = typedEventsFor(
      row({
        userId: "user-elena",
        name: "device.status",
        source: "DP-01",
        properties: { kind: "dosimeter", label: "Dosimètre personnel", status: "weak_signal", simulated: true },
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
          label: "Dosimètre personnel",
          simulated: true,
          status: "weak_signal",
          lastSeenAt: "2026-11-14T14:05:00.000Z",
          assignedAstronautId: "AX-01",
        },
      },
    });
  });

  test("other events produce nothing", () => {
    expect(typedEventsFor(row({ name: "dashboard_opened" }))).toEqual([]);
    expect(typedEventsFor(row({ name: "metric", metric: "heart_rate", value: 70 }))).toEqual([]);
  });
});
