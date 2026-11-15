import { describe, expect, test } from "bun:test";
import {
  CREW_BASELINES,
  DEFAULT_CREW,
  DEFAULT_START_DOSE_MGY,
  defaultFleetOptions,
  deviceFromEnv,
  fleetCatalogue,
  fleetOptionsFromEnv,
  wearables,
} from "./catalogue";
import {
  createSimulator,
  deliveryOutcome,
  ingestionRequest,
  parseReading,
  type DeviceSpec,
  type Reading,
} from "./telemetry";

const MISSION = "artemis-5";
const T0 = Date.parse("2026-11-14T14:10:00Z");
const topicOf = (data: Reading) => `missions/${data.missionId}/devices/${data.source}/telemetry`;
const readingsOf = (spec: DeviceSpec, random = Math.random) =>
  createSimulator(spec, { startedAt: T0, random }).next(MISSION, T0);

/** Unit of every streamed metric, exactly as the seeded scenario writes it. */
const UNITS: Record<string, string> = {
  heart_rate: "bpm",
  respiratory_rate: "/min",
  spo2: "%",
  radiation_dose_rate: "µGy/h",
  radiation_dose_cumulative: "mGy",
  co2: "mmHg",
  o2_partial_pressure: "kPa",
  cabin_pressure: "kPa",
  cabin_temperature: "°C",
  humidity: "%",
  ambient_radiation_rate: "µGy/h",
};

describe("catalogue", () => {
  test("default fleet: 4 wearables per crew member and 3 habitat sensors, matching the seeded ids", () => {
    const catalogue = fleetCatalogue();
    const ids = catalogue.map((device) => device.id);
    const expected = DEFAULT_CREW.flatMap((code) => {
      const n = code.slice(3);
      return [`watch-${n}`, `vest-${n}`, `oxi-${n}`, `DP-${n}`];
    }).concat(["ENV-LAB-1", "ENV-HAB-1", "ENV-N2-1"]);
    expect(ids).toEqual(expected);
    expect(new Set(ids).size).toBe(ids.length);
    expect(DEFAULT_CREW).toEqual(["AX-01", "AX-02", "AX-03", "AX-04", "AX-05"]);
    expect(catalogue.length).toBe(23);
  });

  test("the airlock sensor is silent unless enabled", () => {
    expect(fleetCatalogue().some((device) => device.id === "ENV-SAS-1")).toBe(false);
    const options = fleetOptionsFromEnv({ ENABLE_AIRLOCK: "true" });
    const airlock = fleetCatalogue(options).find((device) => device.id === "ENV-SAS-1");
    expect(airlock).toMatchObject({ kind: "env_sensor", module: "airlock" });
    expect(airlock!.channels.map((channel) => channel.metric)).toEqual(["co2", "cabin_temperature", "humidity"]);
  });

  test("metrics and intervals per device; nothing declared or manual is streamed", () => {
    const declared = ["sleep_duration", "sleep_quality", "fatigue", "mood", "stress", "hydration", "blood_pressure",
      "body_mass", "perceived_exertion", "exercise_duration", "recovery_hr_1min", "body_temperature",
      "oxygen_pressure", "battery_charge"];
    const byId = Object.fromEntries(fleetCatalogue().map((device) => [device.id, device]));
    const metrics = (id: string) => readingsOf(byId[id]).map((data) => data.metric);
    expect(metrics("watch-01")).toEqual(["heart_rate"]);
    expect(metrics("vest-01")).toEqual(["respiratory_rate"]);
    expect(metrics("oxi-01")).toEqual(["spo2"]);
    expect(metrics("DP-01")).toEqual(["radiation_dose_rate", "radiation_dose_cumulative"]);
    expect(metrics("ENV-LAB-1")).toEqual(["co2", "cabin_temperature", "humidity"]);
    expect(metrics("ENV-HAB-1")).toEqual(["co2", "o2_partial_pressure", "cabin_pressure", "cabin_temperature", "humidity", "ambient_radiation_rate"]);
    expect(metrics("ENV-N2-1")).toEqual(["co2", "cabin_temperature", "humidity"]);
    for (const device of fleetCatalogue(fleetOptionsFromEnv({ ENABLE_AIRLOCK: "1" }))) {
      for (const data of readingsOf(device)) expect(declared).not.toContain(data.metric);
    }
    expect(byId["watch-03"].intervalMs).toBe(60_000);
    expect(byId["vest-03"].intervalMs).toBe(60_000);
    expect(byId["oxi-03"].intervalMs).toBe(60_000);
    expect(byId["DP-03"].intervalMs).toBe(60_000);
    expect(byId["ENV-HAB-1"].intervalMs).toBe(60_000);
  });

  test("AX-01's dosimeter keeps the weak-signal story", () => {
    const dosimeters = fleetCatalogue().filter((device) => device.kind === "dosimeter");
    const weak = dosimeters.filter((device) => device.signal === "weak");
    expect(weak.map((device) => device.id)).toEqual(["DP-01"]);
    expect(weak[0].intervalMs).toBe(300_000);
    expect(readingsOf(weak[0]).every((data) => data.properties.signal === "weak")).toBe(true);
    expect(readingsOf(dosimeters[1]).some((data) => "signal" in data.properties)).toBe(false);
    expect(fleetCatalogue(fleetOptionsFromEnv({ WEAK_SIGNAL_CREW: "" })).some((device) => device.signal)).toBe(false);
  });

  test("units are exactly the scenario's units", () => {
    const environmentUnits = new Set(["mmHg", "kPa", "°C", "%", "µGy/h"]);
    for (const device of fleetCatalogue(fleetOptionsFromEnv({ ENABLE_AIRLOCK: "1" }))) {
      for (const data of readingsOf(device)) {
        expect(data.unit).toBe(UNITS[data.metric]);
        if (device.kind === "env_sensor") expect(environmentUnits.has(data.unit)).toBe(true);
      }
    }
  });

  test("wearable readings are tagged with their crew member, habitat readings with their module", () => {
    for (const device of fleetCatalogue()) {
      for (const data of readingsOf(device)) {
        expect(data).toMatchObject({ anonymousId: device.id, source: device.id, name: "metric", missionId: MISSION });
        expect(data.properties).toMatchObject({ deviceId: device.id, origin: "simulated_device", simulated: true, quality: "valid" });
        if (device.kind === "env_sensor") {
          expect(data.properties.module).toBe(device.module!);
          expect(data.properties).not.toHaveProperty("astronautId");
          expect(data.properties).not.toHaveProperty("observationType");
        } else {
          expect(data.properties.astronautId).toBe(`AX-${device.id.split("-")[1]}`);
          expect(data.properties.observationType).toBe("health");
          expect(data.properties).not.toHaveProperty("module");
        }
      }
    }
  });

  test("vitals continue the seeded latest values with small noise", () => {
    const latest: Record<string, [number, number]> = {
      "AX-01": [74, 97], "AX-02": [66, 98], "AX-03": [88, 91], "AX-04": [70, 98], "AX-05": [79, 97],
    };
    for (const [code, [heartRate, spo2]] of Object.entries(latest)) {
      const [watch, vest, oximeter] = wearables(code);
      // No jitter at start: exactly the seeded value.
      expect(readingsOf(watch, () => 0.5)[0].value).toBe(heartRate);
      expect(readingsOf(oximeter, () => 0.5)[0].value).toBe(spo2);
      expect(readingsOf(vest, () => 0.5)[0].value).toBe(CREW_BASELINES[code].respiratoryRate);
      const watchSim = createSimulator(watch, { startedAt: T0 });
      const oxiSim = createSimulator(oximeter, { startedAt: T0 });
      for (let minute = 0; minute < 120; minute++) {
        const hr = watchSim.next(MISSION, T0 + minute * 60_000)[0].value;
        const sat = oxiSim.next(MISSION, T0 + minute * 60_000)[0].value;
        expect(Number.isInteger(hr) && Number.isInteger(sat)).toBe(true);
        expect(Math.abs(hr - heartRate)).toBeLessThanOrEqual(3);
        expect(Math.abs(sat - spo2)).toBeLessThanOrEqual(1);
        expect(sat).toBeLessThanOrEqual(100);
      }
    }
  });

  test("habitat sensors start on the seeded latest values", () => {
    const options = fleetOptionsFromEnv({ ENABLE_AIRLOCK: "1" });
    const values = Object.fromEntries(
      fleetCatalogue(options)
        .filter((device) => device.kind === "env_sensor")
        .flatMap((device) => readingsOf(device, () => 0.5).map((data) => [`${device.id}:${data.metric}`, data.value])),
    );
    expect(values).toEqual({
      "ENV-LAB-1:co2": 2.9, "ENV-LAB-1:cabin_temperature": 22.4, "ENV-LAB-1:humidity": 44,
      "ENV-HAB-1:co2": 2.9, "ENV-HAB-1:o2_partial_pressure": 21.3, "ENV-HAB-1:cabin_pressure": 101.2,
      "ENV-HAB-1:cabin_temperature": 22.1, "ENV-HAB-1:humidity": 45, "ENV-HAB-1:ambient_radiation_rate": 14.6,
      "ENV-N2-1:co2": 3, "ENV-N2-1:cabin_temperature": 21.8, "ENV-N2-1:humidity": 47,
      "ENV-SAS-1:co2": 3.1, "ENV-SAS-1:cabin_temperature": 19.6, "ENV-SAS-1:humidity": 49,
    });
  });
});

describe("cumulative dose", () => {
  const dose = (readings: Reading[]) => readings.find((data) => data.metric === "radiation_dose_cumulative")!.value;

  test("each dosimeter starts from its astronaut's seeded dose (mission day 120)", () => {
    const seeded: Record<string, number> = { "AX-01": 26.83, "AX-02": 26.71, "AX-03": 26.44, "AX-04": 26.78, "AX-05": 26.86 };
    for (const [code, mGy] of Object.entries(seeded)) {
      expect(CREW_BASELINES[code].startDoseMGy).toBe(mGy);
      const dosimeter = wearables(code).find((device) => device.kind === "dosimeter")!;
      expect(dose(createSimulator(dosimeter, { startedAt: T0 }).next(MISSION, T0))).toBe(mGy);
    }
    expect(DEFAULT_START_DOSE_MGY).toBe(26.83);
  });

  test("continues the mission dose and grows with rate × elapsed time", () => {
    const dosimeter = wearables("AX-02").find((device) => device.kind === "dosimeter")!;
    const simulator = createSimulator(dosimeter, { startedAt: T0, random: () => 0.5 });
    expect(dose(simulator.next(MISSION, T0))).toBe(26.71);
    let previous = 26.71;
    for (let minute = 1; minute <= 60; minute++) {
      const current = dose(simulator.next(MISSION, T0 + minute * 60_000));
      expect(current).toBeGreaterThanOrEqual(previous);
      previous = current;
    }
    // 1 h at 8.9–9.3 µGy/h.
    expect(previous).toBeGreaterThanOrEqual(26.7189);
    expect(previous).toBeLessThanOrEqual(26.7193);
  });

  test("rare weak-signal packets still account for the whole elapsed time", () => {
    const weak = wearables("AX-01").find((device) => device.kind === "dosimeter")!;
    const simulator = createSimulator(weak, { startedAt: T0, random: () => 0.5 });
    let last = 0;
    for (let minutes = 0; minutes <= 60; minutes += 5) last = dose(simulator.next(MISSION, T0 + minutes * 60_000));
    expect(last).toBeGreaterThanOrEqual(26.8389);
    expect(last).toBeLessThanOrEqual(26.8393);
  });

  test("the start dose is configurable", () => {
    const options = fleetOptionsFromEnv({ START_DOSE_MGY: "20.25" });
    for (const code of ["AX-01", "AX-04"]) {
      const dosimeter = wearables(code, options).find((device) => device.kind === "dosimeter")!;
      expect(dose(createSimulator(dosimeter, { startedAt: T0 }).next(MISSION, T0))).toBe(20.25);
    }
    // A crew code the seed does not know starts from the commander's dose.
    const spare = wearables("AX-07").find((device) => device.kind === "dosimeter")!;
    expect(dose(createSimulator(spare, { startedAt: T0 }).next(MISSION, T0))).toBe(26.83);
  });
});

describe("ingestion contract", () => {
  test("health readings become observations of the tagged crew member", () => {
    const [oximeter] = wearables("AX-03").filter((device) => device.kind === "oximeter");
    const [data] = readingsOf(oximeter);
    const request = ingestionRequest(parseReading(topicOf(data), JSON.stringify(data)));
    expect(request.path).toBe("/health-observations");
    expect(request.body).toEqual({
      astronautId: "AX-03",
      missionId: MISSION,
      metric: "spo2",
      value: data.value,
      unit: "%",
      measuredAt: data.timestamp,
      source: "simulated_device",
      synthetic: true,
      quality: "valid",
      deviceId: "oxi-03",
      sequence: data.sequence,
      idempotencyKey: `${MISSION}:oxi-03:spo2:${data.timestamp}:${data.sequence}`,
      provenance: data.properties,
    });
    expect(ingestionRequest(data)).toEqual(request);
  });

  test("the dosimeter's two messages have distinct idempotency keys", () => {
    const dosimeter = wearables("AX-01").find((device) => device.kind === "dosimeter")!;
    const keys = readingsOf(dosimeter).map((data) => {
      const request = ingestionRequest(data);
      if (request.path !== "/health-observations") throw new Error("Expected a health observation");
      expect(request.body.provenance).toMatchObject({ deviceId: "DP-01", astronautId: "AX-01", signal: "weak" });
      return request.body.idempotencyKey;
    });
    expect(new Set(keys).size).toBe(2);
  });

  test("habitat readings stay mission telemetry", () => {
    const habitat = fleetCatalogue().find((device) => device.id === "ENV-HAB-1")!;
    for (const data of readingsOf(habitat)) {
      const request = ingestionRequest(parseReading(topicOf(data), JSON.stringify(data)));
      expect(request).toEqual({ path: "/telemetry", body: data });
      expect(data.properties).toMatchObject({ module: "habitat", deviceId: "ENV-HAB-1" });
    }
  });

  test("API responses: retry outages, drop readings the API rejects", () => {
    expect([200, 201, 202, 409].map(deliveryOutcome)).toEqual(["delivered", "delivered", "delivered", "delivered"]);
    expect([500, 502, 503, 401, 408, 429].map(deliveryOutcome)).toEqual(Array(6).fill("retry"));
    expect([400, 403, 404, 422].map(deliveryOutcome)).toEqual(Array(4).fill("discard"));
  });
});

describe("parseReading", () => {
  const [data] = readingsOf(wearables("AX-01")[0]);
  const topic = topicOf(data);
  const parse = (payload: unknown, at = topic) => parseReading(at, typeof payload === "string" ? payload : JSON.stringify(payload));

  test("accepts a valid reading", () => {
    expect(parse(data)).toEqual(data);
  });

  test("rejects malformed readings and topic/device mismatches", () => {
    expect(() => parse("not json")).toThrow();
    expect(() => parse({})).toThrow();
    expect(() => parse([data])).toThrow();
    expect(() => parse({ ...data, value: null })).toThrow();
    expect(() => parse({ ...data, value: "74" })).toThrow();
    expect(() => parse({ ...data, unit: "" })).toThrow();
    expect(() => parse({ ...data, sequence: -1 })).toThrow();
    expect(() => parse({ ...data, sequence: 1.5 })).toThrow();
    expect(() => parse({ ...data, timestamp: "bad" })).toThrow();
    expect(() => parse({ ...data, name: "measurement" })).toThrow();
    expect(() => parse({ ...data, properties: [] })).toThrow();
    expect(() => parse({ ...data, properties: { ...data.properties, deviceId: "watch-02" } })).toThrow();
    expect(() => parse({ ...data, properties: { ...data.properties, astronautId: undefined } })).toThrow();
    expect(() => parse(data, topic.replace("watch-01", "watch-02"))).toThrow();
    expect(() => parse(data, topic.replace("artemis-5", "demo-mission"))).toThrow();
    expect(() => parse(data, topic.replace("/telemetry", "/status"))).toThrow();
  });
});

describe("environment variables", () => {
  test("fleet defaults to ARTEMIS-5 and accepts overrides", () => {
    expect(fleetOptionsFromEnv({})).toEqual(defaultFleetOptions());
    const options = fleetOptionsFromEnv({ MISSION_ID: "luna-8", CREW: "AX-01, AX-03", WATCH_INTERVAL_MS: "5000", ENV_INTERVAL_MS: "30000" });
    expect(options.missionId).toBe("luna-8");
    expect(fleetCatalogue(options).map((device) => device.id)).toEqual([
      "watch-01", "vest-01", "oxi-01", "DP-01", "watch-03", "vest-03", "oxi-03", "DP-03", "ENV-LAB-1", "ENV-HAB-1", "ENV-N2-1",
    ]);
    expect(fleetCatalogue(options)[0].intervalMs).toBe(5000);
    expect(fleetCatalogue(options).at(-1)!.intervalMs).toBe(30000);
    expect(() => fleetOptionsFromEnv({ WATCH_INTERVAL_MS: "50" })).toThrow();
    expect(() => fleetOptionsFromEnv({ CREW: "Elena" })).toThrow();
    expect(() => fleetOptionsFromEnv({ CREW: "" })).toThrow();
    expect(() => fleetOptionsFromEnv({ START_DOSE_MGY: "-1" })).toThrow();
    expect(() => fleetOptionsFromEnv({ MISSION_ID: "luna 7" })).toThrow();
  });

  test("a standalone device is described by its kind and owner", () => {
    const watch = deviceFromEnv({ DEVICE_KIND: "watch", ASTRONAUT_ID: "AX-02" });
    expect(watch.missionId).toBe(MISSION);
    expect(watch.spec).toMatchObject({ id: "watch-02", astronautId: "AX-02", intervalMs: 60_000 });
    expect(watch.spec.channels[0].baseline).toBe(66);
    const airlock = deviceFromEnv({ DEVICE_KIND: "env_sensor", MODULE: "airlock", INTERVAL_MS: "1000", MISSION_ID: "luna-8" });
    expect(airlock).toMatchObject({ missionId: "luna-8", spec: { id: "ENV-SAS-1", module: "airlock", intervalMs: 1000 } });
    expect(deviceFromEnv({ DEVICE_KIND: "dosimeter", ASTRONAUT_ID: "AX-01", DEVICE_ID: "DP-spare" }).spec).toMatchObject({ id: "DP-spare", signal: "weak" });
    expect(() => deviceFromEnv({ DEVICE_PROFILE: "oxygen" })).toThrow(/DEVICE_KIND/);
    expect(() => deviceFromEnv({})).toThrow(/DEVICE_KIND/);
    expect(() => deviceFromEnv({ DEVICE_KIND: "watch" })).toThrow(/ASTRONAUT_ID/);
    expect(() => deviceFromEnv({ DEVICE_KIND: "env_sensor", MODULE: "garage" })).toThrow(/MODULE/);
  });
});
