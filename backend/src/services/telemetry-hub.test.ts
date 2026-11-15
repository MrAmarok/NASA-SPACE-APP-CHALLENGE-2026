import { describe, expect, test } from "bun:test";
import { matchesSubscription, scopeOfEvent, TelemetryHub } from "./telemetry-hub";

const socket = () => {
  const received: Record<string, unknown>[] = [];
  return { received, send: (data: string) => received.push(JSON.parse(data)) };
};

describe("matchesSubscription", () => {
  const elena = { missionId: "artemis-5", astronautIds: ["AX-01", "user-elena"] };
  const habitat = { missionId: "artemis-5", astronautIds: [] };

  test("unfiltered sockets receive everything", () => {
    expect(matchesSubscription(null, elena)).toBe(true);
    expect(matchesSubscription({}, {})).toBe(true);
  });

  test("mission filter drops other missions", () => {
    expect(matchesSubscription({ missionId: "artemis-5" }, elena)).toBe(true);
    expect(matchesSubscription({ missionId: "artemis-5" }, habitat)).toBe(true);
    expect(matchesSubscription({ missionId: "demo-mission" }, elena)).toBe(false);
  });

  test("astronaut filter keeps own and mission-wide events", () => {
    const sub = { missionId: "artemis-5", astronautId: "AX-01" };
    expect(matchesSubscription(sub, elena)).toBe(true);
    expect(matchesSubscription({ astronautId: "user-elena" }, elena)).toBe(true);
    expect(matchesSubscription(sub, habitat)).toBe(true);
    expect(matchesSubscription(sub, { missionId: "artemis-5", astronautIds: ["AX-02"] })).toBe(false);
  });

  test("unscoped events only reach unfiltered sockets", () => {
    expect(matchesSubscription({ missionId: "artemis-5" }, {})).toBe(false);
    expect(matchesSubscription(null, {})).toBe(true);
  });

  test("an astronaut event without mission passes a mission filter", () => {
    expect(matchesSubscription({ missionId: "artemis-5" }, { astronautIds: ["AX-01"] })).toBe(true);
  });
});

describe("scopeOfEvent", () => {
  test("reads top-level domain event fields", () => {
    expect(
      scopeOfEvent({ type: "alert.updated", missionId: "artemis-5", astronautId: "AX-03", alert: {} }),
    ).toEqual({ missionId: "artemis-5", astronautIds: ["AX-03"] });
  });

  test("reads nested telemetry fields", () => {
    expect(
      scopeOfEvent({ type: "telemetry", telemetry: { missionId: "artemis-5", userId: "u1" } }),
    ).toEqual({ missionId: "artemis-5", astronautIds: ["u1"] });
  });
});

describe("TelemetryHub", () => {
  test("delivers according to each socket's subscription", () => {
    const hub = new TelemetryHub();
    const all = socket();
    const ax01 = socket();
    const ax02 = socket();
    hub.subscribe(all);
    hub.subscribe(ax01, { missionId: "artemis-5", astronautId: "AX-01" });
    hub.subscribe(ax02);
    hub.setSubscription(ax02, { missionId: "artemis-5", astronautId: "AX-02" });

    const delivered = hub.publish(
      "measurement.created",
      { measurement: { metric: "heart_rate" } },
      { missionId: "artemis-5", astronautIds: ["AX-01", "u1"] },
    );
    hub.publish("environment.reading", { reading: { metric: "co2" } }, { missionId: "artemis-5" });

    expect(delivered).toBe(2);
    expect(all.received.map((event) => event.type)).toEqual([
      "measurement.created",
      "environment.reading",
    ]);
    expect(ax01.received.map((event) => event.type)).toEqual([
      "measurement.created",
      "environment.reading",
    ]);
    expect(ax02.received.map((event) => event.type)).toEqual(["environment.reading"]);
  });

  test("infers the scope when broadcast without one", () => {
    const hub = new TelemetryHub();
    const ax01 = socket();
    hub.subscribe(ax01, { astronautId: "AX-01" });
    hub.broadcast({ type: "request.updated", astronautId: "AX-01", request: {} });
    hub.broadcast({ type: "request.updated", astronautId: "AX-04", request: {} });
    expect(ax01.received).toHaveLength(1);
  });

  test("drops sockets that fail and stops after unsubscribe", () => {
    const hub = new TelemetryHub();
    const ok = socket();
    const unsubscribe = hub.subscribe(ok);
    hub.subscribe({
      send: () => {
        throw new Error("closed");
      },
    });
    expect(hub.broadcast({ type: "ready" })).toBe(1);
    unsubscribe();
    expect(hub.broadcast({ type: "ready" })).toBe(0);
  });
});
