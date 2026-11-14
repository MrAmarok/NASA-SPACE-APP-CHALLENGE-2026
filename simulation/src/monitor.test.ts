import { expect, test } from "bun:test";
import { createServer } from "node:net";
import aedes from "aedes";
import { connectAsync } from "mqtt";
import { startMonitor } from "./monitor";
import { reading } from "./telemetry";

test("monitor observes retained status, telemetry, invalid payloads and device shutdown independently of the backend", async () => {
  const broker = new aedes();
  const tcp = createServer(broker.handle);
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const address = tcp.address();
  if (!address || typeof address === "string")
    throw new Error("Missing broker port");
  const mqttUrl = `mqtt://127.0.0.1:${address.port}`;
  const publisher = await connectAsync(mqttUrl);
  const topic = "missions/demo-mission/devices/oxygen-01";
  await publisher.publishAsync(`${topic}/status`, "online", {
    qos: 1,
    retain: true,
  });
  const monitor = startMonitor({ mqttUrl, port: 0 });
  const getState = () =>
    fetch(new URL("/api/state", monitor.server.url)).then((r) => r.json());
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
        s.broker === "connected" && s.devices["oxygen-01"]?.status === "online",
    );
    await publisher.publishAsync(
      `${topic}/telemetry`,
      JSON.stringify(reading("oxygen-01", "demo-mission", "oxygen", 7)),
      { qos: 1 },
    );
    const state = await until((s) => s.received === 1);
    expect(state.events[0].data.sequence).toBe(7);
    expect(state.devices["oxygen-01"].latest.metric).toBe("oxygen_pressure");
    await publisher.publishAsync(`${topic}/telemetry`, "{}", { qos: 1 });
    await until((s) => s.invalid === 1 && s.received === 1);
    await publisher.publishAsync(`${topic}/status`, "offline", {
      qos: 1,
      retain: true,
    });
    await until((s) => s.devices["oxygen-01"].status === "offline");
    await publisher.publishAsync(
      "missions/other/devices/oxygen-01/telemetry",
      JSON.stringify(reading("oxygen-01", "other", "oxygen", 8)),
      { qos: 1 },
    );
    const response = await fetch(new URL("/api/events", monitor.server.url));
    expect(response.headers.get("content-type")).toBe("text/event-stream");
    const reader = response.body!.getReader();
    const chunk = new TextDecoder().decode((await reader.read()).value);
    const snapshot = JSON.parse(chunk.split("data: ")[1].split("\n\n")[0]);
    expect(snapshot.received).toBe(1);
    expect(snapshot.devices["oxygen-01"].status).toBe("offline");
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
