import { connectAsync } from "mqtt";
import { profiles, reading, topicPart, type Profile } from "./telemetry";

const profile = process.env.DEVICE_PROFILE ?? "oxygen";
if (!(profile in profiles) || !Object.hasOwn(profiles, profile)) throw new Error(`Unknown DEVICE_PROFILE: ${profile}`);
const sensor = profiles[profile as Profile];
const deviceId = topicPart(process.env.DEVICE_ID ?? `${profile}-01`);
const missionId = topicPart(process.env.MISSION_ID ?? "demo-mission");
const interval = Number(process.env.INTERVAL_MS ?? sensor.interval);
if (!Number.isFinite(interval) || interval < 100) throw new Error("INTERVAL_MS must be at least 100");
const base = `missions/${missionId}/devices/${deviceId}`;
const client = await connectAsync(process.env.MQTT_URL ?? "mqtt://localhost:1883", {
  clientId: `device-${deviceId}`,
  reconnectPeriod: 1000,
  will: { topic: `${base}/status`, payload: Buffer.from("offline"), qos: 1, retain: true },
});
client.on("error", (error) => console.error("MQTT device error:", error.message));
const online = () => client.publish(`${base}/status`, "online", { qos: 1, retain: true });
client.on("connect", online);
online();
let stopped = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    stopped = true;
    await client.publishAsync(`${base}/status`, "offline", { qos: 1, retain: true }).catch(() => {});
    await client.endAsync(true);
    process.exit(0);
  });
}
let sequence = 0;
while (!stopped) {
  if (client.connected) {
    const data = reading(deviceId, missionId, profile as Profile, sequence++);
    await client.publishAsync(`${base}/telemetry`, JSON.stringify(data), { qos: 1 });
    console.log(JSON.stringify(data));
  }
  await Bun.sleep(interval);
}
