import { connect } from "mqtt";
import { deviceFromEnv } from "./catalogue";
import { createSimulator, type DeviceSpec, type Reading } from "./telemetry";

export type DeviceOptions = {
  missionId: string;
  mqttUrl: string;
  /** Delay before the first reading; the fleet staggers its devices. */
  initialDelayMs?: number;
  log?: (line: string) => void;
};

export const formatReading = (data: Reading) =>
  `${data.source} ${data.metric}=${data.value} ${data.unit} #${data.sequence}` +
  ` (${String(data.properties.astronautId ?? data.properties.module ?? "")}${data.properties.signal ? `, ${String(data.properties.signal)} signal` : ""})`;

/**
 * Runs one simulated device on its own MQTT connection, so it keeps its own
 * retained `…/status` (online/offline) and last will.
 */
export function startDevice(spec: DeviceSpec, options: DeviceOptions) {
  const base = `missions/${options.missionId}/devices/${spec.id}`;
  const client = connect(options.mqttUrl, {
    clientId: `device-${options.missionId}-${spec.id}`,
    reconnectPeriod: 1000,
    will: { topic: `${base}/status`, payload: Buffer.from("offline"), qos: 1, retain: true },
  });
  client.on("error", (error) => console.error(`MQTT ${spec.id} error:`, error.message));
  client.on("connect", () => {
    client.publish(`${base}/status`, "online", { qos: 1, retain: true });
  });
  const simulator = createSimulator(spec);
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    if (stopped) return;
    if (client.connected) {
      for (const data of simulator.next(options.missionId)) {
        try {
          await client.publishAsync(`${base}/telemetry`, JSON.stringify(data), { qos: 1 });
          options.log?.(formatReading(data));
        } catch (error) {
          if (!stopped) console.error(`MQTT ${spec.id} publish failed:`, String(error));
        }
      }
    }
    if (!stopped) timer = setTimeout(tick, spec.intervalMs);
  };
  timer = setTimeout(tick, options.initialDelayMs ?? 0);
  return {
    spec,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      if (client.connected) {
        await Promise.race([
          client.publishAsync(`${base}/status`, "offline", { qos: 1, retain: true }).catch(() => {}),
          Bun.sleep(2000),
        ]);
      }
      await client.endAsync(true);
    },
  };
}

if (import.meta.main) {
  const { missionId, spec } = deviceFromEnv(process.env);
  const device = startDevice(spec, {
    missionId,
    mqttUrl: process.env.MQTT_URL ?? "mqtt://localhost:1883",
    log: console.log,
  });
  console.log(`Device ${spec.id} (${spec.kind}) publishing to missions/${missionId}/devices/${spec.id} every ${spec.intervalMs} ms`);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, async () => {
      await device.stop();
      process.exit(0);
    });
  }
}
