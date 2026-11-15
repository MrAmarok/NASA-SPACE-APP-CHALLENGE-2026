import { describe, expect, test } from "bun:test";
import { eventSocketHandlers, parseClientMessage } from "./events";
import { telemetryHub } from "../services/telemetry-hub";

describe("parseClientMessage", () => {
  test("accepts a mission + astronaut subscription", () => {
    expect(
      parseClientMessage(JSON.stringify({ type: "subscribe", missionId: "artemis-5", astronautId: "AX-01" })),
    ).toEqual({
      message: { type: "subscribe", subscription: { missionId: "artemis-5", astronautId: "AX-01" } },
    });
  });

  test("an empty subscription means everything", () => {
    expect(parseClientMessage(JSON.stringify({ type: "subscribe" }))).toEqual({
      message: { type: "subscribe", subscription: null },
    });
  });

  test("decodes binary frames", () => {
    const raw = new TextEncoder().encode(JSON.stringify({ type: "subscribe", missionId: "artemis-5" }));
    expect(parseClientMessage(raw)).toEqual({
      message: { type: "subscribe", subscription: { missionId: "artemis-5" } },
    });
  });

  test("rejects invalid input", () => {
    expect(parseClientMessage("nope")).toEqual({ error: "Messages must be JSON" });
    expect(parseClientMessage("[]")).toEqual({ error: "Messages must be JSON objects" });
    expect(parseClientMessage(JSON.stringify({ type: "ping" }))).toEqual({
      error: "Unsupported message type: ping",
    });
    expect("error" in parseClientMessage(JSON.stringify({ type: "subscribe", missionId: 7 }))).toBe(true);
  });
});

describe("eventSocketHandlers", () => {
  test("ready on open, subscribed after subscribe, filtered delivery", () => {
    const received: Record<string, unknown>[] = [];
    const ws = { send: (data: string) => received.push(JSON.parse(data)) };
    eventSocketHandlers.open(ws);
    eventSocketHandlers.message(ws, JSON.stringify({ type: "subscribe", astronautId: "AX-01" }));
    telemetryHub.publish("measurement.created", {}, { missionId: "artemis-5", astronautIds: ["AX-02"] });
    telemetryHub.publish("measurement.created", {}, { missionId: "artemis-5", astronautIds: ["AX-01"] });
    eventSocketHandlers.close(ws);
    telemetryHub.publish("measurement.created", {}, { missionId: "artemis-5", astronautIds: ["AX-01"] });
    expect(received.map((event) => event.type)).toEqual(["ready", "subscribed", "measurement.created"]);
    expect(received[1]).toEqual({ type: "subscribed", missionId: null, astronautId: "AX-01" });
  });
});
