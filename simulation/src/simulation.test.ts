import { expect, test } from "bun:test";
import { createServer } from "node:net";
import aedes from "aedes";
import { connectAsync } from "mqtt";
import { parseReading, ingestionRequest, profiles, reading, type Profile } from "./telemetry";

test("reject malformed readings and topic/device mismatches", () => {
  const data = reading("oxygen-01", "demo-mission", "oxygen", 1);
  const topic = "missions/demo-mission/devices/oxygen-01/telemetry";
  expect(parseReading(topic, JSON.stringify(data)).metric).toBe("oxygen_pressure");
  expect(() => parseReading(topic, "{}")).toThrow();
  expect(() => parseReading(topic, JSON.stringify({ ...data, value: null }))).toThrow();
  expect(() => parseReading(topic, JSON.stringify({ ...data, timestamp: "bad" }))).toThrow();
  expect(() => parseReading(topic.replace("oxygen-01", "other"), JSON.stringify(data))).toThrow();
});

test("independent devices publish through MQTT and bridge retries API failures", async () => {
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
      const body = await request.json() as any;
      received.push({ ...body, source: body.deviceId ?? body.source, path: new URL(request.url).pathname });
      return Response.json({ id: "accepted" }, { status: 201 });
    },
  });
  const children: ReturnType<typeof Bun.spawn>[] = [];
  const observer = await connectAsync(mqttUrl);
  const statuses: string[] = [];
  observer.on("message", (topic, payload) => statuses.push(`${topic}:${payload}`));
  await observer.subscribeAsync("missions/+/devices/+/status");
  const waitFor = async (condition: () => boolean) => {
    const deadline = Date.now() + 10000;
    while (!condition()) {
      if (Date.now() > deadline) throw new Error("Timed out waiting for telemetry");
      await Bun.sleep(25);
    }
  };
  try {
    const bridge = Bun.spawn([process.execPath, "run", "src/bridge.ts"], {
      cwd: new URL("..", import.meta.url).pathname,
      env: { ...process.env, MQTT_URL: mqttUrl, API_URL: api.url.toString().replace(/\/$/, ""), TELEMETRY_API_KEY: "test-key" },
      stdout: "pipe", stderr: "inherit",
    });
    children.push(bridge);
    const reader = bridge.stdout.getReader();
    await reader.read(); // The bridge prints readiness after subscribing.
    reader.releaseLock();
    for (const profile of ["oxygen", "temperature", "heart_rate"]) {
      children.push(Bun.spawn([process.execPath, "run", "src/device.ts"], {
        cwd: new URL("..", import.meta.url).pathname,
        env: { ...process.env, MQTT_URL: mqttUrl, DEVICE_PROFILE: profile, DEVICE_ID: `${profile}-01`, INTERVAL_MS: "100" },
        stdout: "ignore", stderr: "inherit",
      }));
    }
    await waitFor(() => new Set(received.map((data) => data.source)).size === 3);
    expect(requests).toBeGreaterThan(received.length);
    expect(received.find((data) => data.metric === "heart_rate").path).toBe("/health-observations");
    children[1]!.kill("SIGTERM");
    await children[1]!.exited;
    await waitFor(() => statuses.some((status) => status.endsWith("oxygen-01/status:offline")));
    const before = received.filter((data) => data.source === "temperature-01").length;
    await waitFor(() => received.filter((data) => data.source === "temperature-01").length > before);
    expect(received.every((data) => data.properties?.simulated || data.synthetic)).toBe(true);
  } finally {
    for (const child of children) child.kill("SIGTERM");
    await Promise.all(children.map((child) => child.exited));
    await observer.endAsync(true);
    api.stop(true);
    await new Promise<void>((resolve) => broker.close(resolve));
    await new Promise<void>((resolve) => tcp.close(() => resolve()));
  }
}, 20000);

test("every profile produces valid readings and the correct ingestion contract", () => {
  for (const profile of Object.keys(profiles) as Profile[]) {
    const data = reading(`${profile}-01`, "demo-mission", profile, 1);
    const parsed = parseReading(`missions/demo-mission/devices/${data.source}/telemetry`, JSON.stringify(data));
    const request = ingestionRequest(parsed);
    expect(Number.isFinite(request.body.value)).toBe(true);
    if (request.path === "/health-observations") {
      expect(request.body).toMatchObject({ synthetic: true, deviceId: data.source, measuredAt: data.timestamp });
      expect(ingestionRequest(parsed)).toEqual(request);
      expect(request.body).toHaveProperty("idempotencyKey");
    }
  }
});
