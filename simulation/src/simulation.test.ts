import { expect, test } from "bun:test";
import { createServer } from "node:net";
import aedes from "aedes";
import { connectAsync } from "mqtt";

const cwd = new URL("..", import.meta.url).pathname;
const FAST = Object.fromEntries(
  ["WATCH", "VEST", "OXIMETER", "DOSIMETER", "WEAK_DOSIMETER", "ENV"].map((kind) => [`${kind}_INTERVAL_MS`, "200"]),
);

test("one fleet process and a standalone device publish through MQTT; the bridge routes and retries", async () => {
  const broker = new aedes();
  const tcp = createServer(broker.handle);
  await new Promise<void>((resolve) => tcp.listen(0, "127.0.0.1", resolve));
  const address = tcp.address();
  if (!address || typeof address === "string") throw new Error("Missing broker port");
  const mqttUrl = `mqtt://127.0.0.1:${address.port}`;
  const received: any[] = [];
  let requests = 0;
  const api = Bun.serve({
    port: 0,
    async fetch(request) {
      expect(request.headers.get("x-api-key")).toBe("test-key");
      requests++;
      if (requests === 1) return new Response("Unavailable", { status: 503 });
      const body = (await request.json()) as any;
      received.push({ ...body, device: body.deviceId ?? body.source, path: new URL(request.url).pathname });
      return Response.json({ id: "accepted" }, { status: 201 });
    },
  });
  const observer = await connectAsync(mqttUrl);
  const statuses = new Map<string, string>();
  observer.on("message", (topic, payload) => statuses.set(topic.split("/")[3], payload.toString()));
  await observer.subscribeAsync("missions/artemis-5/devices/+/status");
  const waitFor = async (condition: () => boolean, what: string) => {
    const deadline = Date.now() + 15000;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
      await Bun.sleep(25);
    }
  };
  const fleetIds = ["watch-01", "vest-01", "oxi-01", "DP-01", "watch-03", "vest-03", "oxi-03", "DP-03", "ENV-LAB-1", "ENV-HAB-1", "ENV-N2-1"];
  const children: ReturnType<typeof Bun.spawn>[] = [];
  try {
    const bridge = Bun.spawn([process.execPath, "run", "src/bridge.ts"], {
      cwd,
      env: { ...process.env, MQTT_URL: mqttUrl, API_URL: api.url.toString().replace(/\/$/, ""), TELEMETRY_API_KEY: "test-key" },
      stdout: "pipe", stderr: "ignore",
    });
    children.push(bridge);
    const reader = bridge.stdout.getReader();
    await reader.read(); // The bridge prints readiness after subscribing.
    void (async () => { while (!(await reader.read()).done); })(); // Keep draining its logs.

    const fleet = Bun.spawn([process.execPath, "run", "src/fleet.ts"], {
      cwd,
      env: { ...process.env, ...FAST, MQTT_URL: mqttUrl, MISSION_ID: "", CREW: "AX-01,AX-03" },
      stdout: "ignore", stderr: "inherit",
    });
    children.push(fleet);
    const airlock = Bun.spawn([process.execPath, "run", "src/device.ts"], {
      cwd,
      env: { ...process.env, MQTT_URL: mqttUrl, MISSION_ID: "", DEVICE_KIND: "env_sensor", MODULE: "airlock", INTERVAL_MS: "200" },
      stdout: "ignore", stderr: "inherit",
    });
    children.push(airlock);

    const devices = () => new Set(received.map((data) => data.device));
    await waitFor(() => [...fleetIds, "ENV-SAS-1"].every((id) => devices().has(id)), "every device");
    expect(requests).toBeGreaterThan(received.length);
    expect(fleetIds.every((id) => statuses.get(id) === "online")).toBe(true);

    for (const data of received) {
      expect(data.missionId).toBe("artemis-5");
      if (/^(watch|vest|oxi|DP)-/.test(data.device)) {
        expect(data.path).toBe("/health-observations");
        expect(data).toMatchObject({ source: "simulated_device", synthetic: true, quality: "valid" });
        expect(data.astronautId).toBe(`AX-${data.device.split("-")[1]}`);
        expect(data.provenance).toMatchObject({ deviceId: data.device, astronautId: data.astronautId, observationType: "health" });
      } else {
        expect(data.path).toBe("/telemetry");
        expect(data).toMatchObject({ name: "metric", anonymousId: data.device });
        expect(data.properties).toMatchObject({ deviceId: data.device, simulated: true, origin: "simulated_device" });
        expect(typeof data.properties.module).toBe("string");
      }
    }
    const dose = received.find((data) => data.device === "DP-01" && data.metric === "radiation_dose_cumulative");
    expect(dose.value).toBeGreaterThanOrEqual(26.83);
    expect(dose.value).toBeLessThan(26.84);
    expect(dose.provenance.signal).toBe("weak");

    // Stopping one device leaves the others publishing.
    airlock.kill("SIGTERM");
    await airlock.exited;
    await waitFor(() => statuses.get("ENV-SAS-1") === "offline", "airlock offline status");
    const before = received.filter((data) => data.device === "ENV-HAB-1").length;
    await waitFor(() => received.filter((data) => data.device === "ENV-HAB-1").length > before, "habitat telemetry");

    // Stopping the fleet marks each of its devices offline.
    fleet.kill("SIGTERM");
    await fleet.exited;
    await waitFor(() => fleetIds.every((id) => statuses.get(id) === "offline"), "fleet offline statuses");
  } finally {
    for (const child of children) child.kill("SIGTERM");
    await Promise.all(children.map((child) => child.exited));
    await observer.endAsync(true);
    api.stop(true);
    await new Promise<void>((resolve) => broker.close(resolve));
    await new Promise<void>((resolve) => tcp.close(() => resolve()));
  }
}, 30000);
