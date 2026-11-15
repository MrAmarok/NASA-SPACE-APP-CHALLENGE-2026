import { connect } from "mqtt";
import { CREW_BASELINES, DEFAULT_MISSION_ID, HABITAT_SENSORS, MODULES, describeDeviceId } from "./catalogue";
import { parseReading, topicPart, type Reading } from "./telemetry";

/** Telemetry messages kept for the traffic table (the fleet sends ~2 per second). */
export const EVENT_LIMIT = 150;
/** Points kept per device and metric for the card charts. */
export const HISTORY_LIMIT = 40;

export type MonitoredDevice = {
  status: string;
  statusAt?: number;
  lastReceived?: number;
  kind?: string;
  astronautId?: string;
  module?: string;
  label?: string;
  signal?: string;
  latest?: Reading;
  /** Latest value per metric (environment sensors and dosimeters send several). */
  metrics: Record<string, { value: number; unit: string; sequence: number; receivedAt: number }>;
  history: Record<string, { at: number; value: number }[]>;
};

const newDevice = (id: string): MonitoredDevice => ({ status: "unknown", ...describeDeviceId(id), metrics: {}, history: {} });

const text = (value: unknown) => (typeof value === "string" && value.length ? value : undefined);

export function startMonitor(
  options: {
    mqttUrl?: string;
    missionId?: string;
    port?: number;
    hostname?: string;
  } = {},
) {
  const missionId = topicPart(
    options.missionId ?? process.env.MISSION_ID ?? DEFAULT_MISSION_ID,
  );
  const state = {
    missionId,
    broker: "connecting",
    received: 0,
    invalid: 0,
    startedAt: Date.now(),
    eventLimit: EVENT_LIMIT,
    /** Display names for grouping: crew members, then habitat modules. */
    crew: Object.fromEntries(
      Object.entries(CREW_BASELINES).map(([code, member]) => [code, member.name]),
    ) as Record<string, string>,
    modules: Object.fromEntries(
      MODULES.map((module) => [module, HABITAT_SENSORS[module].label.replace(" (simulated)", "")]),
    ) as Record<string, string>,
    devices: Object.create(null) as Record<string, MonitoredDevice>,
    events: [] as { topic: string; receivedAt: number; data: Reading }[],
  };
  const listeners = new Set<(payload: string) => void>();
  // Coalesce snapshots: the fleet publishes dozens of devices.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const publish = () => {
    if (pending) return;
    pending = setTimeout(() => {
      pending = undefined;
      const payload = `data: ${JSON.stringify(state)}\n\n`;
      for (const listener of listeners) listener(payload);
    }, 200);
  };
  const client = connect(
    options.mqttUrl ?? process.env.MQTT_URL ?? "mqtt://localhost:1883",
    { reconnectPeriod: 1000 },
  );
  client.on("connect", () => {
    client.subscribe(
      `missions/${missionId}/devices/+/+`,
      { qos: 1 },
      (error) => {
        state.broker = error ? "subscription failed" : "connected";
        publish();
      },
    );
  });
  const disconnected = () => {
    state.broker = "disconnected";
    publish();
  };
  client.on("offline", disconnected);
  client.on("close", disconnected);
  client.on("error", () => {
    state.broker = "connection error";
    publish();
  });
  client.on("message", (topic, payload) => {
    try {
      const parts = topic.split("/");
      if (parts.length !== 5 || parts[1] !== missionId) return;
      const id = topicPart(parts[3]);
      const receivedAt = Date.now();
      if (parts[4] === "status") {
        const status = payload.toString();
        if (status !== "online" && status !== "offline")
          throw new Error("Invalid status");
        const device = (state.devices[id] ??= newDevice(id));
        device.status = status;
        device.statusAt = receivedAt;
      } else if (parts[4] === "telemetry") {
        const data = parseReading(topic, payload.toString());
        const device = (state.devices[id] ??= newDevice(id));
        const properties = data.properties;
        device.kind = text(properties.kind) ?? device.kind;
        device.astronautId = text(properties.astronautId) ?? device.astronautId;
        device.module = text(properties.module) ?? device.module;
        device.label = text(properties.sourceLabel) ?? device.label;
        device.signal = text(properties.signal);
        device.latest = data;
        device.lastReceived = receivedAt;
        device.metrics[data.metric] = { value: data.value, unit: data.unit, sequence: data.sequence, receivedAt };
        const history = (device.history[data.metric] ??= []);
        history.push({ at: receivedAt, value: data.value });
        if (history.length > HISTORY_LIMIT) history.splice(0, history.length - HISTORY_LIMIT);
        state.events.push({ topic, receivedAt, data });
        state.events = state.events.slice(-EVENT_LIMIT);
        state.received++;
      } else return;
      publish();
    } catch {
      state.invalid++;
      publish();
    }
  });
  const publicFiles: Record<string, [string, string]> = {
    "/": ["index.html", "text/html; charset=utf-8"],
    "/app.js": ["app.js", "text/javascript; charset=utf-8"],
    "/styles.css": ["styles.css", "text/css; charset=utf-8"],
  };
  const server = Bun.serve({
    hostname: options.hostname ?? process.env.MONITOR_HOST ?? "127.0.0.1",
    port: options.port ?? Number(process.env.MONITOR_PORT ?? 3002),
    idleTimeout: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path === "/api/state")
        return Response.json(state, {
          headers: { "cache-control": "no-store" },
        });
      if (path === "/api/events") {
        const encoder = new TextEncoder();
        let cleanup = () => {};
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            const send = (payload: string) => {
              try {
                controller.enqueue(encoder.encode(payload));
              } catch {
                cleanup();
              }
            };
            const heartbeat = setInterval(() => send(": heartbeat\n\n"), 15000);
            cleanup = () => {
              clearInterval(heartbeat);
              listeners.delete(send);
              request.signal.removeEventListener("abort", abort);
            };
            const abort = () => {
              cleanup();
              try {
                controller.close();
              } catch {}
            };
            request.signal.addEventListener("abort", abort, { once: true });
            listeners.add(send);
            send(`data: ${JSON.stringify(state)}\n\n`);
            if (request.signal.aborted) abort();
          },
          cancel() {
            cleanup();
          },
        });
        return new Response(stream, {
          headers: {
            "content-type": "text/event-stream",
            "cache-control": "no-cache",
            "x-accel-buffering": "no",
          },
        });
      }
      const file = publicFiles[path];
      if (!file) return new Response("Not found", { status: 404 });
      return new Response(
        Bun.file(new URL(`../monitor/${file[0]}`, import.meta.url)),
        { headers: { "content-type": file[1] } },
      );
    },
  });
  return {
    server,
    async close() {
      clearTimeout(pending);
      server.stop(true);
      await client.endAsync(true);
    },
  };
}

if (import.meta.main) {
  const monitor = startMonitor();
  console.log(`Simulation monitor: ${monitor.server.url}`);
  for (const signal of ["SIGINT", "SIGTERM"] as const)
    process.once(signal, async () => {
      await monitor.close();
      process.exit(0);
    });
}
