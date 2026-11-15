import { expect, test } from "bun:test";
import { createServer } from "node:net";
import aedes from "aedes";
import { connectAsync } from "mqtt";
import { fleetCatalogue, wearables } from "./catalogue";
import { startMonitor } from "./monitor";
import { createSimulator, reading } from "./telemetry";

test("monitor observes retained status, telemetry, invalid payloads and device shutdown independently of the backend", async () => {
  const broker = new aedes();
  const tcp = createServer(broker.handle);
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const address = tcp.address();
  if (!address || typeof address === "string")
    throw new Error("Missing broker port");
  const mqttUrl = `mqtt://127.0.0.1:${address.port}`;
  const publisher = await connectAsync(mqttUrl);
  const watch = wearables("AX-01")[0];
  const habitat = fleetCatalogue().find((device) => device.id === "ENV-HAB-1")!;
  const topic = "missions/artemis-5/devices/watch-01";
  await publisher.publishAsync(`${topic}/status`, "online", {
    qos: 1,
    retain: true,
  });
  const monitor = startMonitor({ mqttUrl, port: 0 });
  const getState = () =>
    fetch(new URL("/api/state", monitor.server.url)).then((r) => r.json() as Promise<any>);
  const until = async (check: (state: any) => boolean) => {
    const deadline = Date.now() + 4000;
    while (Date.now() < deadline) {
      const state = await getState();
      if (check(state)) return state;
      await Bun.sleep(20);
    }
    throw new Error("Timed out waiting for monitor state");
  };
  try {
    await until(
      (s) =>
        s.broker === "connected" && s.devices["watch-01"]?.status === "online",
    );
    // A status-only device is already grouped under its crew member.
    expect((await getState()).devices["watch-01"]).toMatchObject({
      kind: "watch",
      astronautId: "AX-01",
    });
    await publisher.publishAsync(
      `${topic}/telemetry`,
      JSON.stringify(
        reading(watch, "artemis-5", { metric: "heart_rate", unit: "bpm", value: 74 }, 7),
      ),
      { qos: 1 },
    );
    const state = await until((s) => s.received === 1);
    expect(state.missionId).toBe("artemis-5");
    expect(state.crew["AX-03"]).toBe("Amara Okafor");
    expect(state.events[0].data.sequence).toBe(7);
    expect(state.devices["watch-01"].latest.metric).toBe("heart_rate");
    expect(state.devices["watch-01"].metrics.heart_rate.value).toBe(74);
    for (const data of createSimulator(habitat).next("artemis-5"))
      await publisher.publishAsync(
        "missions/artemis-5/devices/ENV-HAB-1/telemetry",
        JSON.stringify(data),
        { qos: 1 },
      );
    const sensor = (await until((s) => s.received === 7)).devices["ENV-HAB-1"];
    expect(sensor).toMatchObject({ kind: "env_sensor", module: "habitat" });
    expect(Object.keys(sensor.metrics)).toHaveLength(6);
    expect(sensor.history.co2).toHaveLength(1);
    await publisher.publishAsync(`${topic}/telemetry`, "{}", { qos: 1 });
    await until((s) => s.invalid === 1 && s.received === 7);
    await publisher.publishAsync(`${topic}/status`, "offline", {
      qos: 1,
      retain: true,
    });
    await until((s) => s.devices["watch-01"].status === "offline");
    await publisher.publishAsync(
      "missions/other/devices/watch-01/telemetry",
      JSON.stringify(createSimulator(watch).next("other")[0]),
      { qos: 1 },
    );
    const response = await fetch(new URL("/api/events", monitor.server.url));
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const reader = response.body!.getReader();
    const chunk = new TextDecoder().decode((await reader.read()).value);
    const snapshot = JSON.parse(chunk.split("data: ")[1].split("\n\n")[0]);
    expect(snapshot.received).toBe(7);
    expect(snapshot.devices["watch-01"].status).toBe("offline");
    await reader.cancel();
    expect(await (await fetch(monitor.server.url)).text()).toContain(
      "Simulation monitoring",
    );
    expect(
      (await fetch(new URL("/styles.css", monitor.server.url))).status,
    ).toBe(200);
    expect((await fetch(new URL("/app.js", monitor.server.url))).status).toBe(
      200,
    );
    expect((await fetch(new URL("/.env", monitor.server.url))).status).toBe(
      404,
    );
  } finally {
    await monitor.close();
    await publisher.endAsync(true);
    await new Promise<void>((resolve) => broker.close(resolve));
    await new Promise<void>((resolve) => tcp.close(() => resolve()));
  }
}, 10000);
